import type { PieceSymbol, Square } from 'chess.js';

export type Side = 'w' | 'b';

/** One half-move of the game's main line. */
export interface Ply {
  /** 1-based index into the game; position index `ply` is the position after this move. */
  ply: number;
  moveNumber: number;
  color: Side;
  san: string;
  /** Long algebraic in UCI form, e.g. e2e4, e7e8q. */
  uci: string;
  from: Square;
  to: Square;
  piece: PieceSymbol;
  captured?: PieceSymbol;
  promotion?: PieceSymbol;
  before: string;
  after: string;
  /** Remaining clock after the move, if the PGN had [%clk]. */
  clockMs?: number;
}

export interface Game {
  headers: Record<string, string>;
  startFen: string;
  plies: Ply[];
  result: string;
  white: string;
  black: string;
  /** Stable identity: start FEN + UCI moves. */
  key: string;
}

/** FEN of position `i` (0 = start, i = after ply i). */
export function fenAt(game: Game, i: number): string {
  if (i <= 0) return game.startFen;
  return game.plies[Math.min(i, game.plies.length) - 1]!.after;
}
