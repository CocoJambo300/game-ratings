-- «Кино»: movies and series live in the same table as games, told apart by `kind`.
alter table public.games
  add column kind text not null default 'game'
  constraint games_kind_check check (kind in ('game', 'movie', 'series'));

-- "Where we watched it" is optional for movies and series; a game still needs a platform.
alter table public.games drop constraint if exists games_platform_check;
alter table public.games
  add constraint games_platform_check
  check (char_length(platform) <= 40 and (kind <> 'game' or char_length(platform) >= 1));

-- The partner's emoji reaction to this rating. There are only two members, so one column is enough.
alter table public.ratings
  add column reaction text check (char_length(reaction) between 1 and 16);
