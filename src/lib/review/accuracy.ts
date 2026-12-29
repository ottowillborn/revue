import type { Side } from '../types';

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** Per-move accuracy from win% loss (mover POV). */
export function moveAccuracy(loss: number): number {
  return clamp(103.1668 * Math.exp(-0.04354 * loss) - 3.1669, 0, 100);
}

/** Win-percent loss for the mover; 0 when the engine's first choice was played. */
export function winLoss(winBefore: number, winAfter: number, playedBest: boolean): number {
  return playedBest ? 0 : Math.max(0, winBefore - winAfter);
}

function stdev(xs: number[]): number {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
}

/** Floors so that neither mean ever divides by zero. */
const MIN_WEIGHT = 0.5;
const MAX_WEIGHT = 12;
const MIN_ACC = 1;

export interface AccuracyMove {
  color: Side;
  accuracy: number;
}

/**
 * Game accuracy per player: the average of (a) the mean of move accuracies
 * weighted by local win% volatility and (b) their harmonic mean.
 * `whiteWins` holds White's win% for every position (moves.length + 1 values).
 */
export function gameAccuracy(whiteWins: number[], moves: AccuracyMove[]): Record<Side, number | null> {
  const n = whiteWins.length;
  const size = clamp(Math.floor(n / 10), 2, 8);
  const windows: number[][] = [];
  const first = whiteWins.slice(0, Math.min(size, n));
  for (let i = 0; i < Math.min(size, n) - 2; i++) windows.push(first);
  for (let i = 0; i + size <= n; i++) windows.push(whiteWins.slice(i, i + size));
  // One weight per move; pad if the game is shorter than a window.
  const weights = moves.map((_, i) => clamp(stdev(windows[i] ?? first), MIN_WEIGHT, MAX_WEIGHT));

  const out: Record<Side, number | null> = { w: null, b: null };
  for (const side of ['w', 'b'] as const) {
    let wsum = 0;
    let wacc = 0;
    let inv = 0;
    let count = 0;
    moves.forEach((m, i) => {
      if (m.color !== side) return;
      const w = weights[i]!;
      wsum += w;
      wacc += m.accuracy * w;
      inv += 1 / Math.max(MIN_ACC, m.accuracy);
      count++;
    });
    if (count === 0) continue;
    const weighted = wacc / wsum;
    const harmonic = count / inv;
    out[side] = (weighted + harmonic) / 2;
  }
  return out;
}
