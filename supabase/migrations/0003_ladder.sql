-- ReVue puzzle ladder: one row per puzzle a user has finished. A result is
-- final (insert and read only, no update or delete), so points can't be
-- re-earned by solving a puzzle again.
-- Run once after 0002_stats_detail.sql: SQL Editor → New query → paste → Run.

create table if not exists public.ladder_results (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Lichess puzzle id, as in src/data/ladder.json.
  puzzle_id text not null check (char_length(puzzle_id) <= 16),
  -- False when the player asked for the solution.
  solved boolean not null,
  -- Time on the puzzle, without the penalty for wrong moves.
  time_ms integer not null check (time_ms >= 0),
  mistakes integer not null default 0 check (mistakes >= 0),
  -- Points when it was finished (src/lib/ladder/score.ts).
  points integer not null check (points between 0 and 200 and (solved or points = 0)),
  finished_at timestamptz not null default now(),
  primary key (user_id, puzzle_id)
);

alter table public.ladder_results enable row level security;

drop policy if exists "ladder_results: read own" on public.ladder_results;
create policy "ladder_results: read own" on public.ladder_results
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "ladder_results: insert own" on public.ladder_results;
create policy "ladder_results: insert own" on public.ladder_results
  for insert to authenticated with check ((select auth.uid()) = user_id);

grant select, insert on public.ladder_results to authenticated;
