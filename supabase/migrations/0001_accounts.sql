-- ReVue accounts: a profile per user (their linked Chess.com username) and a
-- per-game stats row written by the browser after its quick analysis pass.
-- Every row is private to its owner (row level security).
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  chesscom_username text check (chesscom_username ~ '^[a-z0-9_-]{3,25}$'),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles: read own" on public.profiles;
create policy "profiles: read own" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
drop policy if exists "profiles: insert own" on public.profiles;
create policy "profiles: insert own" on public.profiles
  for insert to authenticated with check ((select auth.uid()) = id);
drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own" on public.profiles
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create table if not exists public.game_stats (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Chess.com game id (the number at the end of the game URL).
  game_id text not null,
  -- The Chess.com account the game was played on, so relinking starts fresh.
  chesscom_username text not null,
  played_at timestamptz not null,
  time_class text not null,
  color text not null check (color in ('w', 'b')),
  outcome text not null check (outcome in ('win', 'loss', 'draw')),
  rating integer,
  opponent text not null,
  opponent_rating integer,
  eco text,
  opening text,
  plies integer not null,
  accuracy real,
  opponent_accuracy real,
  -- The player's label counts, e.g. {"best": 12, "blunder": 1}.
  labels jsonb not null,
  -- The player's errors by phase: {"opening": {"mistake": 1}, "middlegame": {...}, "endgame": {...}}.
  phase_errors jsonb not null,
  -- Analysis that produced the row, e.g. "quick-d12".
  engine text not null,
  analyzed_at timestamptz not null default now(),
  primary key (user_id, game_id)
);

create index if not exists game_stats_user_played on public.game_stats (user_id, chesscom_username, played_at desc);

alter table public.game_stats enable row level security;

drop policy if exists "game_stats: read own" on public.game_stats;
create policy "game_stats: read own" on public.game_stats
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "game_stats: insert own" on public.game_stats;
create policy "game_stats: insert own" on public.game_stats
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "game_stats: update own" on public.game_stats;
create policy "game_stats: update own" on public.game_stats
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "game_stats: delete own" on public.game_stats;
create policy "game_stats: delete own" on public.game_stats
  for delete to authenticated using ((select auth.uid()) = user_id);
