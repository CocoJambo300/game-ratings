-- A group grows from two people to five.
alter table public.members drop constraint members_slot_check;
alter table public.members add constraint members_slot_check check (slot between 1 and 5);

-- Several people can react to one rating now. ratings.reaction is no longer
-- used; the column is kept as a copy of what was there.
create table public.reactions (
  rating_id bigint not null references public.ratings (id) on delete cascade,
  user_id   bigint not null,
  emoji     text   not null check (char_length(emoji) between 1 and 16),
  primary key (rating_id, user_id)
);
alter table public.reactions enable row level security;
grant select, insert, update, delete on table public.reactions to service_role;

-- There were only two people, so a reaction belongs to the one who did not write the rating.
insert into public.reactions (rating_id, user_id, emoji)
select r.id, who.user_id, r.reaction
from public.ratings r
join public.games g on g.id = r.game_id
cross join lateral (
  select coalesce(
    (select m.user_id from public.members m
       where m.group_id = g.group_id and m.user_id <> r.user_id limit 1),
    (select r2.user_id from public.ratings r2 join public.games g2 on g2.id = r2.game_id
       where g2.group_id = g.group_id and r2.user_id <> r.user_id limit 1)
  ) as user_id
) who
where r.reaction is not null and who.user_id is not null;

-- While there is room, a group always has an invitation ready.
update public.groups set invite_code = replace(gen_random_uuid()::text, '-', '')
  where status = 'approved' and invite_code is null;

-- 'ok' | 'invalid' | 'already' (in this very group) | 'busy' (has another list)
create or replace function public.join_group(p_code text, p_user bigint, p_name text) returns text
language plpgsql set search_path = '' as $$
declare
  v_group bigint;
  v_home  boolean;
  v_own   bigint;
  v_slot  smallint;
  v_free  integer;
begin
  select id, home into v_group, v_home from public.groups
    where invite_code = p_code and status = 'approved'
    for update;
  if v_group is null then
    return 'invalid';
  end if;

  select group_id into v_own from public.members where user_id = p_user;
  if v_own = v_group then
    return 'already';
  end if;

  -- Slots 1 and 2 of the home group are kept for its owners.
  select min(s), count(*) into v_slot, v_free
    from generate_series(case when v_home then 3 else 1 end, 5) s
    where not exists (select 1 from public.members where group_id = v_group and slot = s);
  if v_free = 0 then
    return 'invalid';
  end if;

  if v_own is not null then
    -- An own list that nobody joined and nothing was added to gives way to the invitation.
    if exists (select 1 from public.groups where id = v_own and home)
       or exists (select 1 from public.members where group_id = v_own and user_id <> p_user)
       or exists (select 1 from public.games where group_id = v_own) then
      return 'busy';
    end if;
    delete from public.groups where id = v_own;
  end if;

  insert into public.members (user_id, group_id, slot, name) values (p_user, v_group, v_slot, p_name);
  -- The link works for everyone until the group is full.
  if v_free = 1 then
    update public.groups set invite_code = null where id = v_group;
  end if;
  return 'ok';
exception when unique_violation then
  return 'invalid';
end $$;

-- Leaves a group and removes the person's ratings and reactions. The last one to
-- leave deletes the whole list. Null when there is nothing to leave: the two
-- owners of the home group stay in it, people they have invited may go.
create or replace function public.leave_group(p_user bigint) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_group bigint;
begin
  select g.id into v_group
    from public.groups g join public.members m on m.group_id = g.id
    where m.user_id = p_user and g.status = 'approved' and (not g.home or m.slot > 2)
    for update of g;
  if v_group is null then
    return null;
  end if;

  delete from public.members where user_id = p_user;
  if not exists (select 1 from public.members where group_id = v_group) then
    delete from public.groups where id = v_group;
    return jsonb_build_object('group_id', v_group, 'deleted', true);
  end if;

  delete from public.ratings r using public.games g
    where g.id = r.game_id and g.group_id = v_group and r.user_id = p_user;
  delete from public.reactions x using public.ratings r, public.games g
    where r.id = x.rating_id and g.id = r.game_id and g.group_id = v_group and x.user_id = p_user;
  -- A new code: the one who left knows the old link.
  update public.groups set invite_code = replace(gen_random_uuid()::text, '-', '') where id = v_group;
  return jsonb_build_object('group_id', v_group, 'deleted', false);
end $$;
