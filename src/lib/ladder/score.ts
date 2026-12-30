import type { LadderPuzzle, LadderResult } from './types';

/** Points for solving a puzzle, however long it takes. */
export const COMPLETION_POINTS = 100;
/** Most points for speed, on top of completion. */
export const SPEED_POINTS = 100;
/** Per move to find: the bonus is full up to the first and gone at the second. */
const FULL_MS = 5_000;
const ZERO_MS = 60_000;
/** A wrong move counts as this much extra time, so guessing doesn't pay. */
export const MISTAKE_MS = 10_000;

export const RUNG_SIZE = 10;
export const MAX_POINTS = COMPLETION_POINTS + SPEED_POINTS;

/** Moves the player has to find. */
export const playerMoves = (p: Pick<LadderPuzzle, 'moves'>) => Math.floor(p.moves.length / 2);

export function speedBonus(puzzle: Pick<LadderPuzzle, 'moves'>, timeMs: number, mistakes: number): number {
  const perMove = (timeMs + mistakes * MISTAKE_MS) / playerMoves(puzzle);
  const share = (ZERO_MS - perMove) / (ZERO_MS - FULL_MS);
  return Math.round(SPEED_POINTS * Math.min(1, Math.max(0, share)));
}

export function points(puzzle: Pick<LadderPuzzle, 'moves'>, solved: boolean, timeMs: number, mistakes: number): number {
  return solved ? COMPLETION_POINTS + speedBonus(puzzle, timeMs, mistakes) : 0;
}

export interface Rung {
  /** 1-based. */
  number: number;
  puzzles: LadderPuzzle[];
  results: (LadderResult | null)[];
  points: number;
  done: number;
}

export function rungs(puzzles: readonly LadderPuzzle[], results: ReadonlyMap<string, LadderResult>): Rung[] {
  const out: Rung[] = [];
  for (let i = 0; i < puzzles.length; i += RUNG_SIZE) {
    const own = puzzles.slice(i, i + RUNG_SIZE);
    const res = own.map((p) => results.get(p.id) ?? null);
    out.push({
      number: out.length + 1,
      puzzles: own,
      results: res,
      points: res.reduce((n, r) => n + (r?.points ?? 0), 0),
      done: res.filter(Boolean).length,
    });
  }
  return out;
}

/** The first unfinished puzzle, or null at the top of the ladder. */
export function nextPuzzle(puzzles: readonly LadderPuzzle[], results: ReadonlyMap<string, LadderResult>): LadderPuzzle | null {
  return puzzles.find((p) => !results.has(p.id)) ?? null;
}

/** "0:07", "12:30". */
export function clockText(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
