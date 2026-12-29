-- A new couple no longer waits for approval: the list and the partner's
-- invitation are ready at once. Requests that were still waiting are opened.
update public.groups
  set status = 'approved', invite_code = replace(gen_random_uuid()::text, '-', '')
  where status = 'pending';
alter table public.groups alter column status set default 'approved';

create or replace function public.request_group(p_user bigint, p_name text, p_sections text[] default '{games,cinema}')
returns bigint
language plpgsql set search_path = '' as $$
declare
  v_group bigint;
begin
  if exists (select 1 from public.members where user_id = p_user) then
    return null;
  end if;
  insert into public.groups (sections, invite_code)
    values (p_sections, replace(gen_random_uuid()::text, '-', ''))
    returning id into v_group;
  insert into public.members (user_id, group_id, slot, name) values (p_user, v_group, 1, p_name);
  return v_group;
exception when unique_violation then
  return null; -- two taps at once: the first one wins
end $$;

-- Numbers for the owner's panel: who registered and how much they use.
-- Titles, scores and comments are deliberately not here.
create function public.admin_stats() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc, t.id desc), '[]'::jsonb)
  from (
    select g.id, g.created_at, g.home, g.sections,
      (select coalesce(jsonb_agg(m.name order by m.slot), '[]'::jsonb)
         from public.members m where m.group_id = g.id) as members,
      (select count(*) from public.games x where x.group_id = g.id and x.kind = 'game') as games,
      (select count(*) from public.games x where x.group_id = g.id and x.kind <> 'game') as cinema,
      (select count(*) from public.games x where x.group_id = g.id and x.cover_file_id is not null) as covers,
      (select coalesce(sum(p.stars), 0) from public.payments p where p.group_id = g.id) as stars,
      (select max(x.updated_at) from public.games x where x.group_id = g.id) as last_activity
    from public.groups g
  ) t
$$;

revoke execute on function public.admin_stats() from public, anon, authenticated;
grant execute on function public.admin_stats() to service_role;
