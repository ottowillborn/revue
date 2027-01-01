import { Chess, SQUARES, type Square } from 'chess.js';
import type { Dests, Key } from '@lichess-org/chessground/types';

export function turnOf(fen: string): 'white' | 'black' {
  return fen.split(' ')[1] === 'b' ? 'black' : 'white';
}

export function inCheck(fen: string): boolean {
  return new Chess(fen).inCheck();
}

/** Legal destinations in chessground's format. */
export function legalDests(fen: string): Dests {
  const chess = new Chess(fen);
  const dests: Dests = new Map();
  for (const s of SQUARES) {
    const ms = chess.moves({ square: s, verbose: true });
    if (ms.length) dests.set(s as Key, ms.map((m) => m.to as Key));
  }
  return dests;
}

/** King from/to of each castling move, with the rook it castles with. */
const CASTLES: readonly (readonly [king: Key, to: Key, rook: Key])[] = [
  ['e1', 'g1', 'h1'],
  ['e1', 'c1', 'a1'],
  ['e8', 'g8', 'h8'],
  ['e8', 'c8', 'a8'],
];

const isKing = (fen: string, sq: Key) => new Chess(fen).get(sq as Square)?.type === 'k';

/** Adds the rook's square as a destination wherever the king can castle. */
export function withRookCastling(fen: string, dests: Dests): Dests {
  const out: Dests = new Map(dests);
  for (const [king, to, rook] of CASTLES) {
    if (dests.get(king)?.includes(to) && isKing(fen, king)) out.set(king, [...out.get(king)!, rook]);
  }
  return out;
}

/** Where a move really goes: a king put on its own rook castles. */
export function castlingDest(fen: string, orig: Key, dest: Key): Key {
  const c = CASTLES.find(([king, , rook]) => king === orig && rook === dest);
  if (!c || !isKing(fen, orig)) return dest;
  const chess = new Chess(fen);
  const rook = chess.get(dest as Square);
  return rook?.type === 'r' && rook.color === chess.get(orig as Square)?.color ? c[1] : dest;
}

export interface PlayedMove {
  san: string;
  uci: string;
  after: string;
  from: Square;
  to: Square;
}

/** Plays a from/to move (auto-queen on promotion). Returns null if illegal. */
export function playFromTo(fen: string, from: string, to: string, promotion = 'q'): PlayedMove | null {
  const chess = new Chess(fen);
  try {
    const mv = chess.move({ from, to, promotion });
    return { san: mv.san, uci: mv.from + mv.to + (mv.promotion ?? ''), after: mv.after, from: mv.from, to: mv.to };
  } catch {
    return null;
  }
}

export interface LineMove {
  san: string;
  uci: string;
  fenBefore: string;
  after: string;
}

/**
 * Moves played lately, by position and move; null for an illegal one. Playing
 * a move is slow, and explaining one replays the same few lines many times.
 */
const played = new Map<string, LineMove | null>();
const PLAYED_MAX = 2000;

function playUci(fen: string, uci: string): LineMove | null {
  const key = `${fen}|${uci}`;
  const hit = played.get(key);
  if (hit !== undefined) return hit;
  let move: LineMove | null = null;
  try {
    const mv = new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    move = { san: mv.san, uci, fenBefore: mv.before, after: mv.after };
  } catch {
    /* illegal */
  }
  if (played.size >= PLAYED_MAX) played.clear();
  played.set(key, move);
  return move;
}

/** Converts a UCI line to SAN, stopping at the first illegal move. */
export function uciLineToSan(fen: string, line: readonly string[]): LineMove[] {
  const out: LineMove[] = [];
  for (const uci of line) {
    const mv = playUci(out.at(-1)?.after ?? fen, uci);
    if (!mv) break;
    out.push(mv);
  }
  return out;
}

/** "12." for white, "12…" for black. */
export function moveLabel(fen: string): string {
  const parts = fen.split(' ');
  return parts[1] === 'w' ? `${parts[5]}.` : `${parts[5]}…`;
}
