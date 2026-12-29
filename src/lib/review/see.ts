import type { Side } from '../types';
import { VALUE, attackersOf, parseBoard, sqIndex, type Board } from './board';

const other = (s: Side): Side => (s === 'w' ? 'b' : 'w');

function leastValuable(board: Board, from: number[]): number {
  let best = -1;
  for (const i of from) if (best < 0 || VALUE[board[i]!.type] < VALUE[board[best]!.type]) best = i;
  return best;
}

/**
 * Static exchange evaluation: the material `side` can win by starting a
 * capture sequence on `target`, with both sides free to stop at any point.
 * Always >= 0 (declining is allowed). X-rays are handled by recomputing
 * attackers after each capture. Pins are ignored, as is usual for SEE.
 */
export function seeSquare(board: Board, target: number, side: Side): number {
  const victim = board[target];
  if (!victim || victim.color === side) return 0;
  const attackers = attackersOf(board, target, side);
  if (attackers.length === 0) return 0;
  const from = leastValuable(board, attackers);
  const mover = board[from]!;
  const next = board.slice();
  next[target] = mover;
  next[from] = null;
  if (mover.type === 'k') {
    // The king may only capture an undefended piece.
    return attackersOf(next, target, other(side)).length ? 0 : VALUE[victim.type];
  }
  return Math.max(0, VALUE[victim.type] - seeSquare(next, target, other(side)));
}

/** SEE on a square of a FEN position. */
export function see(fen: string, square: string, side: Side): number {
  return seeSquare(parseBoard(fen), sqIndex(square), side);
}

export interface Exposure {
  square: number;
  gain: number;
}

/** The most material `side` can win by SEE against any enemy piece (kings excluded). */
export function bestCaptureGain(board: Board, side: Side): Exposure | null {
  let best: Exposure | null = null;
  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (!p || p.color === side || p.type === 'k') continue;
    const gain = seeSquare(board, i, side);
    if (gain > 0 && (!best || gain > best.gain)) best = { square: i, gain };
  }
  return best;
}
