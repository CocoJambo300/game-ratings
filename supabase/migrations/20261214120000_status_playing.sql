-- Status "100%" is replaced by "playing" («Проходим»).
alter table public.games drop constraint if exists games_status_check;
update public.games set status = 'completed' where status = 'hundred';
alter table public.games
  add constraint games_status_check check (status in ('completed', 'playing', 'dropped'));
