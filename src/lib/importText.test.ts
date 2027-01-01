import { describe, expect, it } from 'vitest';
import { pgnFromText } from './importText';
import { parsePgn } from './pgn';

describe('pgnFromText', () => {
  it('leaves a PGN as it is', () => {
    const pgn = '[White "a"]\n\n1. e4 e5 *';
    expect(pgnFromText(pgn)).toBe(pgn);
  });
  it('turns a bare FEN into a game that starts there', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
    expect(parsePgn(pgnFromText(`  ${fen}\n`))).toMatchObject({ startFen: fen, plies: [] });
  });
  it('fills in the counters a FEN leaves out', () => {
    expect(parsePgn(pgnFromText('4k3/8/8/8/8/8/4P3/4K3 b - -')).startFen).toBe('4k3/8/8/8/8/8/4P3/4K3 b - - 0 1');
  });
  it('says what is wrong with a bad FEN or a link', () => {
    expect(() => pgnFromText('8/8/8/8/8/8/8/8 w - - 0 1')).toThrow(/not a valid position/);
    expect(() => pgnFromText('https://www.chess.com/game/live/123')).toThrow(/link/);
  });
});
