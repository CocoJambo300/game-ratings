-- Games, ratings and the private bucket for uploaded covers.
-- All access goes through the `api` Edge Function (service role). RLS is on
-- with no policies, so the public anon key can read or write nothing directly.

create table public.games (
  id                  bigint generated always as identity primary key,
  title               text   not null check (char_length(title) between 1 and 200),
  platform            text   not null check (char_length(platform) between 1 and 40),
  finished_at         date,
  status              text   not null check (status in ('completed', 'hundred', 'dropped')),
  hours               double precision check (hours >= 0 and hours <= 10000),
  cover_url           text   check (char_length(cover_url) <= 2000),
  cover_file_id       text,
  cover_thumb_file_id text,
  created_by          bigint not null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index games_finished_at_idx on public.games (finished_at);

create table public.ratings (
  id         bigint generated always as identity primary key,
  -- Unlike Telegram Serverless, Postgres has real foreign keys: deleting a game deletes its ratings.
  game_id    bigint not null references public.games (id) on delete cascade,
  user_id    bigint not null,
  score      smallint check (score between 1 and 10),
  comment    text check (char_length(comment) <= 2000),
  updated_at timestamptz not null default now(),
  unique (game_id, user_id)
);

alter table public.games enable row level security;
alter table public.ratings enable row level security;

-- Only the Edge Function (service_role) talks to the tables. Granted explicitly,
-- so it works even when the project does not auto-grant API access to new tables.
grant usage on schema public to service_role;
grant select, insert, update, delete on table public.games, public.ratings to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Private bucket: covers are served through short-lived signed URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('covers', 'covers', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
