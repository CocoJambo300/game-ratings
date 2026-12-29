-- A free own group: counts every group the person has started that still exists,
-- including those they have left.
create or replace function public.request_group(p_user bigint, p_name text, p_sections text[] default '{games,cinema}', p_max integer default 1)
returns bigint
language plpgsql set search_path = '' as $$
declare
  v_group bigint;
begin
  perform pg_advisory_xact_lock(p_user); -- two taps at once: the first one wins
  if (select count(*) from public.groups where created_by = p_user) >= p_max then
    return null;
  end if;
  insert into public.groups (sections, invite_code, created_by)
    values (p_sections, replace(gen_random_uuid()::text, '-', ''), p_user)
    returning id into v_group;
  insert into public.members (user_id, group_id, slot, name) values (p_user, v_group, 1, p_name);
  return v_group;
end $$;
create index groups_created_by_idx on public.groups (created_by);

-- A refunded payment no longer belongs to a group, so it does not raise its limits.
alter table public.payments add column refunded_at timestamptz;

-- How much a person has done today.
create table public.daily_usage (
  user_id bigint  not null,
  kind    text    not null,
  day     date    not null,
  used    integer not null,
  primary key (user_id, kind)
);
alter table public.daily_usage enable row level security;
grant select, insert, update, delete on table public.daily_usage to service_role;

-- Counts one more action; false when the person has already used up the day.
create function public.use_quota(p_user bigint, p_kind text, p_max integer) returns boolean
language plpgsql set search_path = '' as $$
begin
  insert into public.daily_usage as d (user_id, kind, day, used) values (p_user, p_kind, current_date, 1)
    on conflict (user_id, kind) do update
      set used = case when d.day = current_date then d.used + 1 else 1 end, day = current_date
      where d.day <> current_date or d.used < p_max;
  return found;
end $$;
revoke execute on function public.use_quota(bigint, text, integer) from public, anon, authenticated;
grant execute on function public.use_quota(bigint, text, integer) to service_role;

-- The app sends covers of 480 px, a few dozen kilobytes each.
update storage.buckets set file_size_limit = 307200 where id = 'covers';
