-- Every group has a name. A new one is called «Группа N» until its members rename it.
alter table public.groups add column name text check (char_length(name) between 1 and 30);

update public.groups g set name = 'Группа ' || t.n
  from (select id, row_number() over (partition by created_by order by id) as n from public.groups) t
  where t.id = g.id;
alter table public.groups alter column name set not null;

-- The first number that is free among the groups this person has started.
create function public.default_group_name() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.name is null then
    select 'Группа ' || min(n) into new.name
      from generate_series(1, (select count(*) + 1 from public.groups where created_by = new.created_by)) n
      where not exists
        (select 1 from public.groups g where g.created_by = new.created_by and g.name = 'Группа ' || n);
  end if;
  return new;
end $$;
revoke execute on function public.default_group_name() from public, anon, authenticated;
create trigger groups_default_name before insert on public.groups
  for each row execute function public.default_group_name();

create or replace function public.admin_stats() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc, t.id desc), '[]'::jsonb)
  from (
    select g.id, g.name, g.created_at, g.home, g.sections,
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
