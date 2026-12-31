import type { PieceSymbol } from 'chess.js';
import type { Game, Side } from './types';
import { material, parseBoard } from './review/board';

/** Pieces a side has taken, cheapest first. */
export type Taken = Record<Side, PieceSymbol[]>;

const ORDER: PieceSymbol[] = ['p', 'n', 'b', 'r', 'q'];

/** What the move between two consecutive positions captured. */
function capturedBetween(before: string, after: string): PieceSymbol | undefined {
  const them: Side = before.split(' ')[1] === 'b' ? 'w' : 'b';
  const a = parseBoard(before);
  const b = parseBoard(after);
  const count = (board: typeof a, t: PieceSymbol) => board.filter((p) => p?.color === them && p.type === t).length;
  return ORDER.find((t) => count(b, t) < count(a, t));
}

/**
 * Pieces taken in the game up to position `index`, then along `line`: the
 * positions after each further move. Counted from the moves rather than from
 * what is missing on the board, so promotions don't skew it.
 */
export function takenPieces(game: Game, index: number, line: string[] = []): Taken {
  const out: Taken = { w: [], b: [] };
  const played = game.plies.slice(0, index);
  for (const p of played) if (p.captured) out[p.color].push(p.captured);
  let fen = played[played.length - 1]?.after ?? game.startFen;
  for (const after of line) {
    const c = capturedBetween(fen, after);
    if (c) out[fen.split(' ')[1] === 'b' ? 'b' : 'w'].push(c);
    fen = after;
  }
  for (const side of ['w', 'b'] as const) out[side].sort((x, y) => ORDER.indexOf(x) - ORDER.indexOf(y));
  return out;
}

/** White's material minus Black's, in points. */
export function materialLead(fen: string): number {
  const board = parseBoard(fen);
  return material(board, 'w') - material(board, 'b');
}
