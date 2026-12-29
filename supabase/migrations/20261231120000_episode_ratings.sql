-- Scores of single episodes, for those who want them. The overall score of a series does not depend on them.

-- Number of episodes in each season: {10,8} is two seasons.
alter table public.games add column seasons smallint[] not null default '{}'
  check (cardinality(seasons) <= 50 and 1 <= all (seasons) and 300 >= all (seasons));

-- One row for a person and a season; scores[n] belongs to episode n, null is "not scored".
create table public.episode_ratings (
  game_id bigint     not null references public.games (id) on delete cascade,
  user_id bigint     not null,
  season  smallint   not null check (season between 1 and 50),
  scores  smallint[] not null check (cardinality(scores) <= 300 and 1 <= all (scores) and 10 >= all (scores)),
  primary key (game_id, user_id, season)
);
alter table public.episode_ratings enable row level security;
grant select, insert, update, delete on table public.episode_ratings to service_role;

-- One statement, so that quick taps on different episodes do not overwrite each other.
create function public.rate_episode(p_game bigint, p_user bigint, p_season integer, p_episode integer, p_score integer)
returns void
language sql set search_path = '' as $$
  insert into public.episode_ratings as e (game_id, user_id, season, scores)
    values (p_game, p_user, p_season, array_fill(null::smallint, array[p_episode - 1]) || p_score::smallint)
    on conflict (game_id, user_id, season) do update set scores[p_episode] = p_score::smallint;
$$;
revoke execute on function public.rate_episode(bigint, bigint, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.rate_episode(bigint, bigint, integer, integer, integer) to service_role;

-- Same as before, plus the scores of episodes.
create or replace function public.leave_group(p_user bigint, p_group bigint) returns jsonb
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
  delete from public.episode_ratings e using public.games g
    where g.id = e.game_id and g.group_id = v_group and e.user_id = p_user;
  delete from public.reactions x using public.ratings r, public.games g
    where r.id = x.rating_id and g.id = r.game_id and g.group_id = v_group and x.user_id = p_user;
  -- A new code: the one who left knows the old link.
  update public.groups set invite_code = replace(gen_random_uuid()::text, '-', '') where id = v_group;
  return jsonb_build_object('group_id', v_group, 'deleted', false);
end $$;
