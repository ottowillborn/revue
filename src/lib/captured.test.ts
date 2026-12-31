import { describe, expect, it } from 'vitest';
import type { Key } from '@lichess-org/chessground/types';
import { castlingDest, legalDests, playFromTo, withRookCastling } from './chessutil';
import { materialLead, takenPieces } from './captured';
import { parsePgn } from './pgn';

describe('captured pieces', () => {
  const game = parsePgn('1. e4 d5 2. exd5 Qxd5 3. Nc3 Qxg2 4. Bxg2 *');
  it('counts what each side took up to a position', () => {
    expect(takenPieces(game, 0)).toEqual({ w: [], b: [] });
    expect(takenPieces(game, 4)).toEqual({ w: ['p'], b: ['p'] });
    expect(takenPieces(game, 7)).toEqual({ w: ['p', 'q'], b: ['p', 'p'] });
    expect(materialLead(game.plies[6]!.after)).toBe(8);
  });
  it('follows a line, ignoring a repeated position', () => {
    const at = game.plies[5]!.after;
    expect(takenPieces(game, 6, [at])).toEqual({ w: ['p'], b: ['p', 'p'] });
    expect(takenPieces(game, 6, [playFromTo(at, 'f1', 'g2')!.after]).w).toEqual(['p', 'q']);
  });
  it('sees en passant, and a promotion is not a lost pawn', () => {
    const ep = parsePgn('1. e4 a6 2. e5 d5 *');
    expect(takenPieces(ep, 4, [playFromTo(ep.plies[3]!.after, 'e5', 'd6')!.after]).w).toEqual(['p']);
    const start = '4k3/P7/8/8/8/8/8/4K3 w - - 0 1';
    expect(takenPieces({ ...game, startFen: start, plies: [] }, 0, [playFromTo(start, 'a7', 'a8')!.after])).toEqual({ w: [], b: [] });
  });
});

describe('castling onto the rook', () => {
  const fen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
  it('offers the rook squares only when castling is legal', () => {
    const d = withRookCastling(fen, legalDests(fen)).get('e1' as Key)!;
    expect(d).toEqual(expect.arrayContaining(['g1', 'h1', 'c1', 'a1']));
    const none = 'r3k2r/8/8/8/8/8/8/R3K2R w - - 0 1';
    expect(withRookCastling(none, legalDests(none))).toEqual(legalDests(none));
    const rook = '4k3/8/8/8/8/8/8/K3R2R w - - 0 1';
    expect(withRookCastling(rook, legalDests(rook))).toEqual(legalDests(rook));
  });
  it('turns the move into castling, and leaves others alone', () => {
    expect(castlingDest(fen, 'e1', 'h1')).toBe('g1');
    expect(castlingDest(fen, 'e1', 'a1')).toBe('c1');
    expect(castlingDest(fen.replace(' w ', ' b '), 'e8', 'a8')).toBe('c8');
    expect(castlingDest(fen, 'e1', 'e2')).toBe('e2');
    expect(castlingDest('4k3/8/8/8/8/8/8/K3R2r w - - 0 1', 'e1', 'h1')).toBe('h1');
  });
});
