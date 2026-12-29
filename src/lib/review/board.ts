import type { PieceSymbol } from 'chess.js';
import type { Side } from '../types';

/** Minimal mailbox board for static analysis (SEE, attacks). Index = rank*8 + file, a1 = 0. */
export interface BPiece {
  type: PieceSymbol;
  color: Side;
}
export type Board = (BPiece | null)[];

export const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
export const NAME: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

export function sqIndex(sq: string): number {
  return (sq.charCodeAt(1) - 49) * 8 + (sq.charCodeAt(0) - 97);
}
export function sqName(i: number): string {
  return String.fromCharCode(97 + (i % 8)) + String.fromCharCode(49 + Math.floor(i / 8));
}

export function parseBoard(fen: string): Board {
  const board: Board = new Array(64).fill(null);
  const rows = fen.split(' ')[0]!.split('/');
  rows.forEach((row, r) => {
    const rank = 7 - r;
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) file += Number(ch);
      else {
        board[rank * 8 + file] = { type: ch.toLowerCase() as PieceSymbol, color: ch === ch.toUpperCase() ? 'w' : 'b' };
        file++;
      }
    }
  });
  return board;
}

const KNIGHT = [
  [1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2],
] as const;
const KING = [
  [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1],
] as const;
const ROOK_DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const BISHOP_DIRS = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

const at = (f: number, r: number) => (f >= 0 && f < 8 && r >= 0 && r < 8 ? r * 8 + f : -1);

/** Squares attacked by the piece standing on `from`. */
export function attacksFrom(board: Board, from: number): number[] {
  const p = board[from];
  if (!p) return [];
  const f = from % 8;
  const r = Math.floor(from / 8);
  const out: number[] = [];
  const steps = (deltas: readonly (readonly [number, number])[]) => {
    for (const [df, dr] of deltas) {
      const i = at(f + df, r + dr);
      if (i >= 0) out.push(i);
    }
  };
  const rays = (dirs: readonly (readonly [number, number])[]) => {
    for (const [df, dr] of dirs) {
      let ff = f + df;
      let rr = r + dr;
      while (at(ff, rr) >= 0) {
        const i = at(ff, rr);
        out.push(i);
        if (board[i]) break;
        ff += df;
        rr += dr;
      }
    }
  };
  switch (p.type) {
    case 'p': {
      const dr = p.color === 'w' ? 1 : -1;
      steps([[1, dr], [-1, dr]]);
      break;
    }
    case 'n':
      steps(KNIGHT);
      break;
    case 'k':
      steps(KING);
      break;
    case 'b':
      rays(BISHOP_DIRS);
      break;
    case 'r':
      rays(ROOK_DIRS);
      break;
    case 'q':
      rays(ROOK_DIRS);
      rays(BISHOP_DIRS);
      break;
  }
  return out;
}

/** Squares of `side`'s pieces that attack `target` with the current occupancy. */
export function attackersOf(board: Board, target: number, side: Side): number[] {
  const out: number[] = [];
  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (p && p.color === side && attacksFrom(board, i).includes(target)) out.push(i);
  }
  return out;
}

export function material(board: Board, side: Side): number {
  let m = 0;
  for (const p of board) if (p && p.color === side && p.type !== 'k') m += VALUE[p.type];
  return m;
}
