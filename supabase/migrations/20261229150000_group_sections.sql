-- What a couple keeps track of. The set of names is checked by the `api`
-- function, so a new category needs no migration.
alter table public.groups
  add column sections text[] not null default '{games,cinema}'
  check (cardinality(sections) between 1 and 20);

-- The default keeps calls without p_sections working.
drop function public.request_group(bigint, text);
create function public.request_group(p_user bigint, p_name text, p_sections text[] default '{games,cinema}')
returns bigint
language plpgsql set search_path = '' as $$
declare
  v_group bigint;
begin
  if exists (select 1 from public.members where user_id = p_user) then
    return null;
  end if;
  insert into public.groups (sections) values (p_sections) returning id into v_group;
  insert into public.members (user_id, group_id, slot, name) values (p_user, v_group, 1, p_name);
  return v_group;
exception when unique_violation then
  return null; -- two requests at once: the first one wins
end $$;

revoke execute on function public.request_group(bigint, text, text[]) from public, anon, authenticated;
grant execute on function public.request_group(bigint, text, text[]) to service_role;
