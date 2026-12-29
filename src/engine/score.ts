import type { Side } from '../lib/types';
import type { RawScore, Score } from './types';

/**
 * THE one place where UCI's side-to-move scores become White's POV.
 * Everything downstream of the engine wrapper sees White-POV scores only.
 */
export function toWhitePov(raw: RawScore, sideToMove: Side): Score {
  const sign = sideToMove === 'w' ? 1 : -1;
  if (raw.kind === 'cp') return { type: 'cp', cp: raw.value * sign };
  // "mate n": n > 0 means the side to move mates; n < 0 means it gets mated.
  const moverWins = raw.value > 0;
  const winner: Side = moverWins === (sideToMove === 'w') ? 'w' : 'b';
  return { type: 'mate', moves: Math.abs(raw.value), winner };
}

export const CP_CAP = 1000;

/** White-POV centipawns, clamped to ±1000; mate counts as ±1000. */
export function scoreToCp(s: Score): number {
  if (s.type === 'mate') return s.winner === 'w' ? CP_CAP : -CP_CAP;
  return Math.max(-CP_CAP, Math.min(CP_CAP, s.cp));
}

export function formatScore(s: Score): string {
  if (s.type === 'mate') {
    if (s.moves === 0) return s.winner === 'w' ? '1-0' : '0-1';
    return `${s.winner === 'w' ? '' : '-'}M${s.moves}`;
  }
  const v = s.cp / 100;
  return `${v > 0 ? '+' : ''}${v.toFixed(1)}`;
}
