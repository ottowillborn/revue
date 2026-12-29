import { describe, expect, it } from 'vitest';
import { parsePgn, parseClock, splitPgnGames, summarizeGames, PgnError } from './pgn';
import { SAMPLE_PGN } from './sample';

describe('parsePgn', () => {
  it('parses the sample game', () => {
    const g = parsePgn(SAMPLE_PGN);
    expect(g.plies).toHaveLength(33);
    expect(g.white).toBe('Paul Morphy');
    expect(g.result).toBe('1-0');
    expect(g.plies[30]!.san).toBe('Qb8+');
    // The spec quotes this FEN with halfmove clock 1, but 15...Nxd7 was a
    // capture, so the clock is 0. Position fields must match exactly.
    expect(g.plies[30]!.before).toBe('4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16');
    expect(g.plies[32]!.san).toBe('Rd8#');
    expect(g.plies[22]!.uci).toBe('e1c1'); // O-O-O
  });

  it('reads clock comments', () => {
    const g = parsePgn('1. e4 { [%clk 0:05:00] } 1... e5 { [%clk 0:04:58.5] } 2. Nf3 {[%clk 1:00:03]} *');
    expect(g.plies.map((p) => p.clockMs)).toEqual([300_000, 298_500, 3_603_000]);
    expect(parseClock('[%emt 0:00:01]')).toBeUndefined();
  });

  it('skips nested variations, NAGs and annotation glyphs', () => {
    const g = parsePgn('1. e4 (1. d4 d5 (1... Nf6 2. c4)) 1... e5!? $1 2. Nf3?! {good} (2. f4 exf4) Nc6 3. Bb5!! a6 *');
    expect(g.plies.map((p) => p.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']);
  });

  it('supports a custom start FEN', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 b - - 0 40';
    const g = parsePgn(`[SetUp "1"]\n[FEN "${fen}"]\n\n40... Kd7 41. e4 *`);
    expect(g.startFen).toBe(fen);
    expect(g.plies[0]!.color).toBe('b');
    expect(g.plies[0]!.moveNumber).toBe(40);
    expect(g.plies[1]!.moveNumber).toBe(41);
  });

  it('accepts zero-castling, glued move numbers and Windows newlines', () => {
    const g = parsePgn('1.e4 e5\r\n2.Nf3 Nc6\r\n3.Bc4 Bc5 4.0-0 Nf6 *');
    expect(g.plies[6]!.san).toBe('O-O');
  });

  it('gives useful errors', () => {
    expect(() => parsePgn('')).toThrow(PgnError);
    expect(() => parsePgn('1. e4 e5 2. Nf9')).toThrow(/2\. Nf9/);
    expect(() => parsePgn('1. e4 e5 2. Ke3')).toThrow(/Illegal/);
    expect(() => parsePgn('1. e4 {unclosed')).toThrow(/never closed/);
    expect(() => parsePgn('1. e4 (1. d4')).toThrow(/never closed/);
    expect(() => parsePgn('[FEN "not a fen"]\n\n1. e4')).toThrow(/FEN/);
    expect(() => parsePgn('[White "x"]\n\n')).toThrow(/No moves/);
  });
});

describe('multi-game files', () => {
  it('splits games and summarizes them', () => {
    const text = `[White "A"]\n[Black "B"]\n[Result "1-0"]\n\n1. e4 e5 1-0\n\n[White "C"]\n[Black "D"]\n[Result "0-1"]\n\n1. d4 d5 0-1\n`;
    expect(splitPgnGames(text)).toHaveLength(2);
    const s = summarizeGames(text);
    expect(s.map((g) => `${g.white}-${g.black} ${g.result}`)).toEqual(['A-B 1-0', 'C-D 0-1']);
    expect(parsePgn(s[1]!.text).plies[0]!.san).toBe('d4');
  });
  it('takes the result from the movetext when there is no Result tag', () => {
    const s = summarizeGames('[White "A"]\n\n1. e4 e5 1-0\n\n[White "C"]\n\n1. d4 d5 1/2-1/2\n');
    expect(s.map((g) => g.result)).toEqual(['1-0', '1/2-1/2']);
    expect(parsePgn(s[0]!.text).result).toBe('1-0');
  });
});
