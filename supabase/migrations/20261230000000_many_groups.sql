-- A person can be in several groups. Joining by invitation is free; starting one
-- more group of one's own can be paid in Telegram Stars.
alter table public.members drop constraint members_pkey;
alter table public.members add primary key (user_id, group_id);
-- The group opened last is the one the app starts with.
alter table public.members add column opened_at timestamptz not null default now();

-- Who started the group: tells whether the next own group is free.
alter table public.groups add column created_by bigint;
update public.groups g set created_by =
  (select m.user_id from public.members m where m.group_id = g.id order by m.joined_at, m.slot limit 1);

-- A free own group. Null when the person is already in `p_max` groups they have started.
drop function public.request_group(bigint, text, text[]);
create function public.request_group(p_user bigint, p_name text, p_sections text[] default '{games,cinema}', p_max integer default 1)
returns bigint
language plpgsql set search_path = '' as $$
declare
  v_group bigint;
begin
  perform pg_advisory_xact_lock(p_user); -- two taps at once: the first one wins
  if (select count(*) from public.members m join public.groups g on g.id = m.group_id
      where m.user_id = p_user and g.created_by = p_user) >= p_max then
    return null;
  end if;
  insert into public.groups (sections, invite_code, created_by)
    values (p_sections, replace(gen_random_uuid()::text, '-', ''), p_user)
    returning id into v_group;
  insert into public.members (user_id, group_id, slot, name) values (p_user, v_group, 1, p_name);
  return v_group;
end $$;

-- One more group, already paid for. The payment counts as the support of the new
-- group, which raises its limits. Null if this payment has already been counted.
create function public.create_paid_group(p_charge text, p_user bigint, p_name text, p_stars integer, p_sections text[])
returns bigint
language plpgsql set search_path = '' as $$
declare
  v_group bigint;
begin
  insert into public.groups (sections, invite_code, created_by)
    values (p_sections, replace(gen_random_uuid()::text, '-', ''), p_user)
    returning id into v_group;
  insert into public.payments (charge_id, user_id, group_id, stars) values (p_charge, p_user, v_group, p_stars);
  insert into public.members (user_id, group_id, slot, name) values (p_user, v_group, 1, p_name);
  return v_group;
exception when unique_violation then
  return null; -- Telegram delivered the same payment again: the group is rolled back
end $$;

-- 'ok' | 'invalid' | 'already'
create or replace function public.join_group(p_code text, p_user bigint, p_name text) returns text
language plpgsql set search_path = '' as $$
declare
  v_group bigint;
  v_home  boolean;
  v_slot  smallint;
  v_free  integer;
begin
  select id, home into v_group, v_home from public.groups
    where invite_code = p_code and status = 'approved'
    for update;
  if v_group is null then
    return 'invalid';
  end if;
  if exists (select 1 from public.members where user_id = p_user and group_id = v_group) then
    return 'already';
  end if;

  -- Slots 1 and 2 of the home group are kept for its owners.
  select min(s), count(*) into v_slot, v_free
    from generate_series(case when v_home then 3 else 1 end, 5) s
    where not exists (select 1 from public.members where group_id = v_group and slot = s);
  if v_free = 0 then
    return 'invalid';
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

-- The functions below now need to know which of the person's groups is meant.
drop function public.leave_group(bigint);
create function public.leave_group(p_user bigint, p_group bigint) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_group bigint;
begin
  select g.id into v_group
    from public.groups g join public.members m on m.group_id = g.id
    where g.id = p_group and m.user_id = p_user and g.status = 'approved' and (not g.home or m.slot > 2)
    for update of g;
  if v_group is null then
    return null;
  end if;

  delete from public.members where user_id = p_user and group_id = v_group;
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

drop function public.remove_member(bigint, bigint);
create function public.remove_member(p_creator bigint, p_user bigint, p_group bigint) returns boolean
language plpgsql set search_path = '' as $$
begin
  perform 1 from public.groups where id = p_group and status = 'approved' for update;
  if not found
     or p_user = p_creator
     or p_creator is distinct from
        (select user_id from public.members where group_id = p_group order by joined_at, slot limit 1) then
    return false;
  end if;
  -- Null when the person is not in the group or is one of the owners of the home group.
  return public.leave_group(p_user, p_group) is not null;
end $$;

-- Support goes to the group it was sent from; without one, to the group opened last.
drop function public.record_payment(text, bigint, integer);
create function public.record_payment(p_charge text, p_user bigint, p_stars integer, p_group bigint default null)
returns boolean
language plpgsql set search_path = '' as $$
begin
  insert into public.payments (charge_id, user_id, group_id, stars)
    values (p_charge, p_user, coalesce(
      (select id from public.groups where id = p_group),
      (select group_id from public.members where user_id = p_user order by opened_at desc limit 1)), p_stars)
    on conflict (charge_id) do nothing;
  return found;
end $$;

revoke execute on function public.request_group(bigint, text, text[], integer),
  public.create_paid_group(text, bigint, text, integer, text[]),
  public.leave_group(bigint, bigint), public.remove_member(bigint, bigint, bigint),
  public.record_payment(text, bigint, integer, bigint) from public, anon, authenticated;
grant execute on function public.request_group(bigint, text, text[], integer),
  public.create_paid_group(text, bigint, text, integer, text[]),
  public.leave_group(bigint, bigint), public.remove_member(bigint, bigint, bigint),
  public.record_payment(text, bigint, integer, bigint) to service_role;
