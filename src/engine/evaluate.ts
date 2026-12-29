import { Chess } from 'chess.js';
import type { Side } from '../lib/types';
import { toWhitePov } from './score';
import type { InfoLine, PositionEval } from './types';

/** Checkmate/draw positions are never searched; their result is assigned. */
export function terminalEval(fen: string): PositionEval | null {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) {
    const loser = chess.turn();
    return {
      fen,
      lines: [],
      score: { type: 'mate', moves: 0, winner: loser === 'w' ? 'b' : 'w' },
      terminal: 'checkmate',
      depth: 0,
    };
  }
  if (chess.isStalemate()) return { fen, lines: [], score: { type: 'cp', cp: 0 }, terminal: 'stalemate', depth: 0 };
  if (chess.isInsufficientMaterial() || chess.isDrawByFiftyMoves()) {
    return { fen, lines: [], score: { type: 'cp', cp: 0 }, terminal: 'draw', depth: 0 };
  }
  return null;
}

/** Converts raw engine lines (side-to-move POV) into a White-POV evaluation. */
export function toPositionEval(fen: string, lines: InfoLine[]): PositionEval {
  const stm = (fen.split(' ')[1] ?? 'w') as Side;
  const out = lines.map((l) => ({ score: toWhitePov(l.score, stm), pv: l.pv, depth: l.depth }));
  if (out.length === 0) throw new Error(`engine returned no lines for ${fen}`);
  return { fen, lines: out, score: out[0]!.score, depth: Math.max(...out.map((l) => l.depth)) };
}
