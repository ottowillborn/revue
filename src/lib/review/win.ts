import type { Side } from '../types';
import type { Score } from '../../engine/types';
import { scoreToCp } from '../../engine/score';
import { LABEL_CONFIG } from './config';

/** Win chance (0–100) for White given White-POV centipawns (already clamped). */
export function winPercent(cp: number): number {
  return 100 / (1 + Math.exp(-0.00368208 * cp));
}

/** Win chance for `side` from a White-POV score. */
export function winFor(score: Score, side: Side): number {
  const w = winPercent(scoreToCp(score));
  return side === 'w' ? w : 100 - w;
}

/**
 * Expected points (0–100) for `side`: the flatter curve labels are graded on.
 * At club level a 200 cp edge is worth less than win% suggests.
 */
export function pointsFor(score: Score, side: Side): number {
  const p = 100 / (1 + Math.exp(-LABEL_CONFIG.pointsK * scoreToCp(score)));
  return side === 'w' ? p : 100 - p;
}
