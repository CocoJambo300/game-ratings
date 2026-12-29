-- The creator of a group removes a member. The creator is the one who has been in
-- it longest, so the right passes on when the creator leaves. Everything else is
-- as if the person had left. The two owners of the home group cannot be removed.
-- Returns the group, or null when it is not allowed.
create function public.remove_member(p_creator bigint, p_user bigint) returns bigint
language plpgsql set search_path = '' as $$
declare
  v_group bigint;
begin
  select g.id into v_group
    from public.groups g join public.members m on m.group_id = g.id
    where m.user_id = p_creator and g.status = 'approved'
    for update of g;
  if v_group is null
     or p_user = p_creator
     or not exists (select 1 from public.members where user_id = p_user and group_id = v_group)
     or p_creator <> (select user_id from public.members where group_id = v_group order by joined_at, slot limit 1) then
    return null;
  end if;
  if public.leave_group(p_user) is null then
    return null;
  end if;
  return v_group;
end $$;

revoke execute on function public.remove_member(bigint, bigint) from public, anon, authenticated;
grant execute on function public.remove_member(bigint, bigint) to service_role;
