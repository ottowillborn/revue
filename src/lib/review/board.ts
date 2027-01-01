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
      if (ch >= '1' && ch <= '8') file += Number(ch);
      else {
        board[rank * 8 + file] = { type: ch.toLowerCase() as PieceSymbol, color: ch === ch.toUpperCase() ? 'w' : 'b' };
        file++;
      }
    }
  });
  return board;
}

type Step = readonly [number, number];
const KNIGHT: readonly Step[] = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING: readonly Step[] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const ROOK_DIRS: readonly Step[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BISHOP_DIRS: readonly Step[] = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

/** The square `n` steps of (df, dr) away from `i`, or −1 off the board. */
const offset = (i: number, [df, dr]: Step, n = 1): number => {
  const f = (i % 8) + df * n;
  const r = (i >> 3) + dr * n;
  return f >= 0 && f < 8 && r >= 0 && r < 8 ? r * 8 + f : -1;
};
const SQUARES = Array.from({ length: 64 }, (_, i) => i);
const stepsFrom = (steps: readonly Step[]) => SQUARES.map((i) => steps.map((s) => offset(i, s)).filter((to) => to >= 0));
const raysFrom = (dirs: readonly Step[]) =>
  SQUARES.map((i) => dirs.map((d) => [1, 2, 3, 4, 5, 6, 7].map((n) => offset(i, d, n)).filter((to) => to >= 0)).filter((ray) => ray.length));
// Worked out once: these are looked up thousands of times per game.
const KNIGHT_TO = stepsFrom(KNIGHT);
const KING_TO = stepsFrom(KING);
const PAWN_TO = { w: stepsFrom([[1, 1], [-1, 1]]), b: stepsFrom([[1, -1], [-1, -1]]) };
const ROOK_RAYS = raysFrom(ROOK_DIRS);
const BISHOP_RAYS = raysFrom(BISHOP_DIRS);

/** Squares attacked by the piece standing on `from`. */
export function attacksFrom(board: Board, from: number): readonly number[] {
  const p = board[from];
  if (!p) return [];
  if (p.type === 'p') return PAWN_TO[p.color][from]!;
  if (p.type === 'n') return KNIGHT_TO[from]!;
  if (p.type === 'k') return KING_TO[from]!;
  const out: number[] = [];
  const along = (rays: readonly number[][]) => {
    for (const ray of rays) {
      for (const i of ray) {
        out.push(i);
        if (board[i]) break;
      }
    }
  };
  if (p.type !== 'b') along(ROOK_RAYS[from]!);
  if (p.type !== 'r') along(BISHOP_RAYS[from]!);
  return out;
}

/** Calls `hit` with each square of `side`'s pieces attacking `target`, until it returns true. */
function eachAttacker(board: Board, target: number, side: Side, hit: (from: number) => boolean | void): boolean {
  const step = (squares: readonly number[], type: PieceSymbol) =>
    squares.some((i) => board[i]?.type === type && board[i]!.color === side && hit(i));
  if (step(KNIGHT_TO[target]!, 'n') || step(KING_TO[target]!, 'k')) return true;
  // A pawn attacks the target from where an enemy pawn on the target would attack.
  if (step(PAWN_TO[side === 'w' ? 'b' : 'w'][target]!, 'p')) return true;
  const slide = (rays: readonly number[][], type: PieceSymbol) =>
    rays.some((ray) => {
      const i = ray.find((sq) => board[sq]);
      const p = i === undefined ? null : board[i];
      return !!p && p.color === side && (p.type === type || p.type === 'q') && hit(i!);
    });
  return slide(ROOK_RAYS[target]!, 'r') || slide(BISHOP_RAYS[target]!, 'b');
}

/** Squares of `side`'s pieces that attack `target` with the current occupancy, in board order. */
export function attackersOf(board: Board, target: number, side: Side): number[] {
  const out: number[] = [];
  eachAttacker(board, target, side, (i) => void out.push(i));
  return out.sort((a, b) => a - b);
}

/** `side`'s king is attacked. */
export function inCheck(board: Board, side: Side): boolean {
  const king = board.findIndex((p) => p?.type === 'k' && p.color === side);
  return king >= 0 && eachAttacker(board, king, side === 'w' ? 'b' : 'w', () => true);
}

export interface BoardMove {
  from: number;
  to: number;
  promotion?: PieceSymbol;
  captured?: PieceSymbol;
  after: Board;
}

const PROMOTIONS: readonly PieceSymbol[] = ['n', 'b', 'r', 'q'];

/**
 * The legal moves in `fen`, or only the captures. Castling is left out: it
 * takes nothing and is never the only move. Much faster than chess.js, which
 * also writes out every move and the position after it.
 */
export function* legalMoves(fen: string, capturesOnly = false): Generator<BoardMove> {
  const [, turn, , ep] = fen.split(' ');
  const side = turn as Side;
  const board = parseBoard(fen);
  const passant = ep && ep !== '-' ? sqIndex(ep) : -1;
  const up = side === 'w' ? 8 : -8;
  const home = side === 'w' ? 1 : 6;
  // From the eighth rank down, as chess.js lists them.
  for (let k = 0; k < 64; k++) {
    const from = (7 - (k >> 3)) * 8 + (k % 8);
    const p = board[from];
    if (!p || p.color !== side) continue;
    const targets: number[] = [];
    if (p.type === 'p') {
      if (!capturesOnly && !board[from + up]) {
        targets.push(from + up);
        if (from >> 3 === home && !board[from + 2 * up]) targets.push(from + 2 * up);
      }
      for (const to of attacksFrom(board, from)) if (to === passant ? !board[to] : board[to] && board[to]!.color !== side) targets.push(to);
    } else {
      for (const to of attacksFrom(board, from)) if (board[to] ? board[to]!.color !== side : !capturesOnly) targets.push(to);
    }
    for (const to of targets) {
      const passing = p.type === 'p' && to === passant;
      const after = board.slice();
      after[to] = p;
      after[from] = null;
      if (passing) after[to - up] = null;
      if (inCheck(after, side)) continue;
      const captured = passing ? 'p' : board[to]?.type;
      if (p.type === 'p' && (to < 8 || to >= 56)) {
        for (const promotion of PROMOTIONS) {
          const promoted = after.slice();
          promoted[to] = { type: promotion, color: side };
          yield { from, to, promotion, captured, after: promoted };
        }
      } else yield { from, to, captured, after };
    }
  }
}

/** What a move gains on the spot: the piece taken, and what a pawn is worth more as a new piece. */
export const moveGain = (m: { captured?: PieceSymbol; promotion?: PieceSymbol }): number =>
  (m.captured ? VALUE[m.captured] : 0) + (m.promotion ? VALUE[m.promotion] - VALUE.p : 0);

export function material(board: Board, side: Side): number {
  let m = 0;
  for (const p of board) if (p && p.color === side && p.type !== 'k') m += VALUE[p.type];
  return m;
}
