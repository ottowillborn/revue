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

/** Converts a UCI line to SAN, stopping at the first illegal move. */
export function uciLineToSan(fen: string, line: string[]): { san: string; uci: string; fenBefore: string; after: string }[] {
  const chess = new Chess(fen);
  const out: { san: string; uci: string; fenBefore: string; after: string }[] = [];
  for (const uci of line) {
    const before = chess.fen();
    try {
      const mv = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      out.push({ san: mv.san, uci, fenBefore: before, after: mv.after });
    } catch {
      break;
    }
  }
  return out;
}

/** "12." for white, "12…" for black. */
export function moveLabel(fen: string): string {
  const parts = fen.split(' ');
  return parts[1] === 'w' ? `${parts[5]}.` : `${parts[5]}…`;
}
