import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { NAME, parseBoard, sqName } from './review/board';
import type { Side } from './types';

const ORDER: PieceSymbol[] = ['k', 'q', 'r', 'b', 'n', 'p'];

/** The position in words, for screen readers: "White to move. White: king e1, pawns a2 b2. Black: …". */
export function describeBoard(fen: string): string {
  const at: Record<Side, Map<PieceSymbol, string[]>> = { w: new Map(), b: new Map() };
  parseBoard(fen).forEach((p, i) => p && at[p.color].set(p.type, [...(at[p.color].get(p.type) ?? []), sqName(i)]));
  const side = (s: Side) =>
    ORDER.flatMap((t) => {
      const squares = at[s].get(t)?.sort();
      return squares ? [`${NAME[t]}${squares.length > 1 ? 's' : ''} ${squares.join(' ')}`] : [];
    }).join(', ');
  return `${fen.split(' ')[1] === 'b' ? 'Black' : 'White'} to move. White: ${side('w')}. Black: ${side('b')}.`;
}

/** True when a pawn goes to the last rank, so the piece has to be chosen. */
export function isPromotion(fen: string, orig: string, dest: string): boolean {
  return (dest[1] === '8' || dest[1] === '1') && new Chess(fen).get(orig as Square)?.type === 'p';
}
