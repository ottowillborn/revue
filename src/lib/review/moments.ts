import type { MoveReview } from './review';
import type { Label } from './config';
import type { Side } from '../types';

/**
 * Turning points: the few plies where the game changed hands. Picked from the
 * win% swings of the move review, so they need no extra engine work.
 */
export type MomentKind = 'decisive' | 'missed-win' | 'swing' | 'good';

export interface KeyMoment {
  ply: number;
  kind: MomentKind;
  label: Label;
  /** Win% the mover gave up (for a missed win: what the best move would have kept). */
  swing: number;
  /** The better move was hard to see. */
  hard?: boolean;
}

const BAD: ReadonlySet<Label> = new Set<Label>(['inaccuracy', 'mistake', 'miss', 'blunder']);

export const MOMENT_CONFIG = {
  max: 5,
  /** A swing must cost at least this much win% to count… */
  minSwing: 8,
  /** …unless that leaves fewer than `min` moments: then bad moves down to `fillSwing` top it up. */
  min: 3,
  fillSwing: 3,
  /** Missed win: the best move kept at least this win%… */
  missedWinBest: 70,
  /** …and the move played left at most this. */
  missedWinAfter: 55,
  /** Decisive: the mover was at least this well off before… */
  decisiveBefore: 35,
  /** …at most this after, and never got back above 50 for the rest of the game. */
  decisiveAfter: 25,
} as const;

/**
 * The 0–5 key moments, in game order. Needs every move reviewed (returns []
 * otherwise, so the list doesn't reshuffle while the engine streams).
 */
export function findKeyMoments(
  moves: readonly (MoveReview | undefined)[],
  { side = null, max = MOMENT_CONFIG.max }: { side?: Side | null; max?: number } = {},
): KeyMoment[] {
  const cfg = MOMENT_CONFIG;
  if (moves.length === 0 || !moves.every(Boolean)) return [];
  const all = moves as MoveReview[];

  // First decisive mistake: from fine to lost, with no way back.
  let decisive: KeyMoment | null = null;
  for (let i = 0; i < all.length && !decisive; i++) {
    const m = all[i]!;
    if (side && m.color !== side) continue;
    if (!BAD.has(m.label) || m.winBefore < cfg.decisiveBefore || m.winAfter > cfg.decisiveAfter) continue;
    // Every later position, from the mover's side.
    const recovers = all.slice(i + 1).some((n) => (n.color === m.color ? n.winAfter : 100 - n.winAfter) > 50);
    if (!recovers) decisive = { ply: m.ply, kind: 'decisive', label: m.label, swing: m.loss, ...(m.hard && { hard: true }) };
  }

  const candidates: KeyMoment[] = [];
  for (const m of all) {
    if (!BAD.has(m.label) || m.ply === decisive?.ply || (side && m.color !== side)) continue;
    const missedWin = m.bestWin >= cfg.missedWinBest && m.winAfter <= cfg.missedWinAfter;
    const swing = missedWin ? Math.max(m.loss, m.bestWin - m.winAfter) : m.loss;
    if (swing < cfg.fillSwing) continue;
    candidates.push({ ply: m.ply, kind: missedWin ? 'missed-win' : 'swing', label: m.label, swing, ...(m.hard && { hard: true }) });
  }
  if (decisive?.hard) candidates.push(decisive);
  // Moves that were hard to find only fill the space left by ones the player could have found.
  candidates.sort((a, b) => Number(!!a.hard) - Number(!!b.hard) || b.swing - a.swing || a.ply - b.ply);
  const head = decisive && !decisive.hard ? [decisive] : [];
  const isBig = (c: KeyMoment) => c.swing >= cfg.minSwing && !c.hard;
  const big = candidates.filter(isBig);
  const fill = candidates.filter((c) => !isBig(c)).slice(0, Math.max(0, cfg.min - head.length - big.length));
  const picked = [...head, ...big, ...fill].slice(0, max);
  return picked.sort((a, b) => a.ply - b.ply);
}

/** Mistakes shown first in a review. */
export const HIGHLIGHT_MAX = 3;

/**
 * The move most worth praising: a brilliant or great one, else the engine's
 * choice, preferring the one where the alternatives were worst. Null when there is none.
 */
export function bestMoment(moves: readonly (MoveReview | undefined)[], side: Side | null = null): KeyMoment | null {
  let best: { m: MoveReview; score: number } | null = null;
  for (const m of moves) {
    if (!m || (side && m.color !== side)) continue;
    const gap = m.secondWin === undefined ? 0 : m.bestWin - m.secondWin;
    const rank = m.label === 'brilliant' ? 200 : m.label === 'great' ? 100 : m.label === 'best' ? 0 : -1;
    if (rank < 0) continue;
    const score = rank + gap;
    if (!best || score > best.score) best = { m, score };
  }
  return best && { ply: best.m.ply, kind: 'good', label: best.m.label, swing: 0 };
}

/** What a review opens with: the biggest mistakes (of `side`, or of both) and one thing done well, in game order. */
export function highlights(moves: readonly (MoveReview | undefined)[], side: Side | null): KeyMoment[] {
  if (moves.length === 0 || !moves.every(Boolean)) return [];
  const good = bestMoment(moves, side);
  return [...findKeyMoments(moves, { side, max: HIGHLIGHT_MAX }), ...(good ? [good] : [])].sort((a, b) => a.ply - b.ply);
}

export const MOMENT_TITLE: Record<MomentKind, string> = {
  decisive: 'Decisive mistake',
  'missed-win': 'Missed win',
  swing: 'Turning point',
  good: 'Well played',
};

/** The next (dir 1) or previous (dir −1) moment's ply from position `index`, if any. */
export function stepMoment(moments: readonly KeyMoment[], index: number, dir: 1 | -1): number | undefined {
  if (dir === 1) return moments.find((m) => m.ply > index)?.ply;
  return moments.findLast((m) => m.ply < index)?.ply;
}
