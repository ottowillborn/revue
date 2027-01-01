import { Chess, type Square } from 'chess.js';
import type { Side } from '../types';
import { VALUE, attackersOf, attacksFrom, parseBoard, sqIndex, sqName, type Board } from './board';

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

/**
 * The most material the side to move in `fen` can win, starting with a move
 * that is actually legal: answering a check, respecting pins, and with the
 * king only taking undefended pieces. After that first capture the exchange
 * on the square is played out with SEE, so the other side may recapture.
 * 0 when no capture wins anything. Captures of pieces worth less than
 * `minTargetValue` are ignored.
 */
export function bestLegalCaptureGain(fen: string, minTargetValue = 0): number {
  const [, turn, , enPassant] = fen.split(' ');
  const side = turn as Side;
  // Listing legal moves is slow, so only for the pieces that attack something worth taking.
  const board = parseBoard(fen);
  const worth = (i: number) => {
    const p = board[i];
    return !!p && p.color !== side && p.type !== 'k' && VALUE[p.type] >= minTargetValue;
  };
  const from = board.flatMap((p, i) => (p?.color === side && attacksFrom(board, i).some(worth) ? [i] : []));
  const passing = VALUE.p >= minTargetValue && enPassant !== '-';
  if (!from.length && !passing) return 0;
  const chess = new Chess(fen);
  const moves = passing ? chess.moves({ verbose: true }) : from.flatMap((i) => chess.moves({ square: sqName(i) as Square, verbose: true }));
  let best = 0;
  for (const m of moves) {
    if (!m.captured || VALUE[m.captured] < minTargetValue) continue;
    const after = parseBoard(m.after);
    // What the capture took (plus any promotion gain), minus the best recapture sequence.
    const gained = VALUE[m.captured] + (m.promotion ? VALUE[m.promotion] - VALUE.p : 0);
    const net = gained - seeSquare(after, sqIndex(m.to), other(side));
    if (net > best) best = net;
  }
  return best;
}
