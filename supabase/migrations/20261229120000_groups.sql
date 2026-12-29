-- The app is opened to other couples: every list belongs to a group of two.
-- Everything stored so far becomes the "home" group; its members are added by
-- the `api` function from the ALLOWED_USERS secret (this repository is public).

create table public.groups (
  id          bigint generated always as identity primary key,
  status      text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  home        boolean not null default false,
  -- One-time code of the partner's invitation; null while there is nobody to invite.
  invite_code text unique,
  created_at  timestamptz not null default now()
);
create unique index groups_one_home_idx on public.groups (home) where home;

-- One group per person; `slot` makes a third member impossible even in a race.
create table public.members (
  user_id   bigint primary key,
  group_id  bigint not null references public.groups (id) on delete cascade,
  slot      smallint not null check (slot in (1, 2)),
  name      text not null check (char_length(name) between 1 and 64),
  joined_at timestamptz not null default now(),
  unique (group_id, slot)
);

insert into public.groups (status, home) values ('approved', true);

alter table public.games add column group_id bigint references public.groups (id) on delete cascade;
update public.games set group_id = (select id from public.groups where home);
alter table public.games alter column group_id set not null;
create index games_group_id_idx on public.games (group_id);

-- Support in Telegram Stars. The total of a group raises its limits.
create table public.payments (
  charge_id  text primary key,
  user_id    bigint not null,
  group_id   bigint references public.groups (id) on delete set null,
  stars      integer not null check (stars > 0),
  created_at timestamptz not null default now()
);
create index payments_group_id_idx on public.payments (group_id);

alter table public.payments enable row level security;
grant select, insert, update, delete on table public.payments to service_role;
alter table public.groups enable row level security;
alter table public.members enable row level security;
grant select, insert, update, delete on table public.groups, public.members to service_role;
grant usage, select on all sequences in schema public to service_role;

-- A new request for access. Null when the person already has a group or a request.
create function public.request_group(p_user bigint, p_name text) returns bigint
language plpgsql set search_path = '' as $$
declare
  v_group bigint;
begin
  if exists (select 1 from public.members where user_id = p_user) then
    return null;
  end if;
  insert into public.groups default values returning id into v_group;
  insert into public.members (user_id, group_id, slot, name) values (p_user, v_group, 1, p_name);
  return v_group;
exception when unique_violation then
  return null; -- two requests at once: the first one wins
end $$;

-- 'ok' | 'invalid' | 'already' (in this very group) | 'busy' (has another list)
create function public.join_group(p_code text, p_user bigint, p_name text) returns text
language plpgsql set search_path = '' as $$
declare
  v_group bigint;
  v_own   bigint;
  v_slot  smallint;
begin
  select id into v_group from public.groups
    where invite_code = p_code and status = 'approved' and not home
    for update;
  if v_group is null then
    return 'invalid';
  end if;

  select group_id into v_own from public.members where user_id = p_user;
  if v_own = v_group then
    return 'already';
  end if;
  if v_own is not null then
    -- An own request that never turned into a list gives way to the invitation.
    if exists (select 1 from public.groups where id = v_own and home)
       or exists (select 1 from public.members where group_id = v_own and user_id <> p_user)
       or exists (select 1 from public.games where group_id = v_own) then
      return 'busy';
    end if;
    delete from public.groups where id = v_own;
  end if;

  select case when exists (select 1 from public.members where group_id = v_group and slot = 1) then 2 else 1 end
    into v_slot;
  insert into public.members (user_id, group_id, slot, name) values (p_user, v_group, v_slot, p_name);
  update public.groups set invite_code = null where id = v_group;
  return 'ok';
exception when unique_violation then
  return 'invalid';
end $$;

-- Leaves an approved group and removes the person's ratings. The last one to
-- leave deletes the whole list. Null when there is nothing to leave.
create function public.leave_group(p_user bigint) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_group bigint;
begin
  select g.id into v_group
    from public.groups g join public.members m on m.group_id = g.id
    where m.user_id = p_user and g.status = 'approved' and not g.home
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
  -- Reactions on the ratings that stay were left by the person who is leaving.
  update public.ratings r set reaction = null from public.games g
    where g.id = r.game_id and g.group_id = v_group;
  update public.groups set invite_code = replace(gen_random_uuid()::text, '-', '') where id = v_group;
  return jsonb_build_object('group_id', v_group, 'deleted', false);
end $$;

-- Counts a payment for the payer's current group. False if it is already counted:
-- Telegram may deliver the same update twice.
create function public.record_payment(p_charge text, p_user bigint, p_stars integer) returns boolean
language plpgsql set search_path = '' as $$
begin
  insert into public.payments (charge_id, user_id, group_id, stars)
    values (p_charge, p_user, (select group_id from public.members where user_id = p_user), p_stars)
    on conflict (charge_id) do nothing;
  return found;
end $$;

revoke execute on function public.record_payment(text, bigint, integer) from public, anon, authenticated;
grant execute on function public.record_payment(text, bigint, integer) to service_role;
revoke execute on function public.request_group(bigint, text), public.join_group(text, bigint, text),
  public.leave_group(bigint) from public, anon, authenticated;
grant execute on function public.request_group(bigint, text), public.join_group(text, bigint, text),
  public.leave_group(bigint) to service_role;
