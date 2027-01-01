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

describe('PGN as other programs write it', () => {
  const sans = (text: string) => parsePgn(text).plies.map((p) => p.san).join(' ');

  it('comments wrapped over lines keep their clocks and never look like tags', () => {
    const text = '[White "A"]\n\n1. e4 { [%eval 0.2]\n[%clk 0:03:00] } 1... e5 {\n[%clk 0:02:58]\n} 2. Nf3 { [White "x"] } *';
    expect(splitPgnGames(text)).toHaveLength(1);
    expect(parsePgn(text).plies.map((p) => p.clockMs)).toEqual([180_000, 178_000, undefined]);
    expect(parsePgn(text).white).toBe('A');
  });

  it('a stray "}" is an error, not an endless loop', () => {
    expect(() => parsePgn('1. e4 } e5')).toThrow(/Unbalanced "}"/);
    expect(summarizeGames('1. e4 } e5')).toHaveLength(1);
  });

  it('reads typeset moves, results, evaluation signs and lower-case pieces', () => {
    expect(sans('1. e4 e5 2. ♘f3 2…♞c6 3. Bb5 1–0')).toBe('e4 e5 Nf3 Nc6 Bb5');
    expect(parsePgn('1. e4 e5 ½-½').result).toBe('1/2-1/2');
    expect(sans('1. e4! e5?! 2. Nf3+- Nc6 = 3. Bb5 ± a6 N 4. Ba4')).toBe('e4 e5 Nf3 Nc6 Bb5 a6 Ba4');
    expect(sans('1. e4 e5 2. nf3 nc6 3. bb5 a6 4. o-o')).toBe('e4 e5 Nf3 Nc6 Bb5 a6 O-O');
    expect(sans('1. f3 e5 2 . g4 Qh4++')).toBe('f3 e5 g4 Qh4#');
    // A pawn move that is legal stays one.
    expect(sans('1. b4 a5 2. bxa5')).toBe('b4 a5 bxa5');
  });

  it('reads clocks with days, without hours and with decimals', () => {
    expect(parseClock('[%clk 167:59:59.9]')).toBe(604_799_900);
    expect(parseClock('[%clk 1:02:03:04]')).toBe(93_784_000);
    expect(parseClock('[%clk 23:01]')).toBe(1_381_000);
  });

  it('accepts a FEN without move counters, and quotes inside tags', () => {
    expect(sans('[FEN "4k3/8/8/8/8/8/4P3/4K3 b - -"]\n\n1... Kd7 2. e4')).toBe('Kd7 e4');
    expect(parsePgn('[White "The "Rook" Man"] [Black "B"]\n1. e4').white).toBe('The "Rook" Man');
  });

  it('names what it can’t review', () => {
    const c960 = '[Variant "Chess960"]\n[FEN "bqnbnrkr/pppppppp/8/8/8/8/PPPPPPPP/BQNBNRKR w HFhf - 0 1"]\n\n1. e4';
    expect(() => parsePgn(c960)).toThrow('This is a Chess960 game. ReVue reviews standard chess only.');
    expect(() => parsePgn('1. e4 -- 2. d4')).toThrow(/null move/);
  });

  it('splits games without tags, and keeps the tags of a game without moves to itself', () => {
    expect(summarizeGames('1. e4 e5 1-0 {good}\n\n1. d4 d5 0-1').map((g) => g.result)).toEqual(['1-0', '0-1']);
    const s = summarizeGames('[White "A"]\n[Result "1-0"]\n\n[White "B"]\n\n1. e4 *');
    expect(s.map((g) => `${g.white} ${g.result}`)).toEqual(['A 1-0', 'B *']);
  });
});
