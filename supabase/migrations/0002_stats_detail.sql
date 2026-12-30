-- ReVue stats detail: clock use, accuracy per phase and blunder move numbers
-- per game, for the dashboard's time management, phase accuracy and
-- "What you keep doing" sections. All nullable: rows saved before this stay
-- valid and are re-saved with the new fields when their game is listed again.
-- Run once after 0001_accounts.sql: SQL Editor → New query → paste → Run.

alter table public.game_stats
  -- Version of the browser's summary that wrote the row (2 adds the columns below).
  add column if not exists stats_version smallint,
  -- The player's accuracy per phase: {"opening": 88.1, "middlegame": 74.3, "endgame": 69.0}.
  add column if not exists phase_accuracy jsonb,
  -- Clock use, null without [%clk] in the PGN: {"base": 180, "increment": 0,
  -- "troubleMoves": 4, "calmMoves": 30, "troubleErrors": 2, "calmErrors": 3,
  -- "troubleAccuracy": 61.2, "calmAccuracy": 83.0,
  -- "phaseTime": {"opening": {"sec": 31.5, "moves": 10}, ...}}.
  add column if not exists clock jsonb,
  -- Move numbers of the player's blunders, e.g. [23, 41].
  add column if not exists blunder_moves jsonb;
