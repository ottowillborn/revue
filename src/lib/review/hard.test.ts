import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import type { EngineLine, PositionEval, Score } from '../../engine/types';
import type { Ply } from '../types';
import { isHardToFind } from './hard';

const cp = (n: number): Score => ({ type: 'cp', cp: n });
const line = (n: number, ...pv: string[]): EngineLine => ({ score: cp(n), pv, depth: 16 });
const evalOf = (fen: string, lines: EngineLine[]): PositionEval => ({ fen, lines, score: lines[0]!.score, depth: 16 });

function plyOf(fen: string, uci: string): Ply {
  const m = new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4) });
  return { ply: 1, moveNumber: 1, color: m.color, san: m.san, uci, from: m.from, to: m.to, piece: m.piece, captured: m.captured, before: fen, after: m.after } as Ply;
}

// A quiet middlegame: 1.a3 is the only good move by decree, 1.h3 was played.
const FEN = 'r4rk1/ppp2ppp/2n2n2/3p4/3P4/2N2N2/PPP2PPP/R4RK1 w - - 0 14';
const played = plyOf(FEN, 'h2h3');
const calm = evalOf(played.after, [line(-150, 'h7h6', 'a2a3')]);
const best = (second: number) => evalOf(FEN, [line(0, 'a2a3', 'a7a6', 'f1e1', 'f8e8'), line(second, 'g2g3', 'a7a6')]);
const hard = (o: Partial<Parameters<typeof isHardToFind>[0]>) =>
  isHardToFind({ ply: played, label: 'mistake', playedBest: false, before: best(-150), after: calm, ...o });

describe('hard to find', () => {
  it('a quiet only move with no point in sight', () => {
    expect(hard({})).toBe(true);
  });
  it('only for bad moves', () => {
    expect(hard({ label: 'good' })).toBe(false);
    expect(hard({ playedBest: true })).toBe(false);
  });
  it('not when a second move was fine too', () => {
    expect(hard({ before: best(-40) })).toBe(false);
  });
  it('no verdict without a second line', () => {
    expect(hard({ before: evalOf(FEN, [line(0, 'a2a3', 'a7a6')]) })).toBeUndefined();
  });
  it('not when the better move is a capture', () => {
    const before = evalOf(FEN, [line(0, 'c3d5', 'f6d5'), line(-150, 'g2g3')]);
    expect(hard({ before })).toBe(false);
  });
  it('not when the move played allows a short mate or loses material at once', () => {
    const mate = evalOf(played.after, [{ score: { type: 'mate', moves: 2, winner: 'b' }, pv: ['h7h6'], depth: 16 }]);
    expect(hard({ after: mate })).toBe(false);
    // Ne4 leaves the knight to the d5 pawn, even if the engine line hasn't taken it yet.
    const hangs = plyOf(FEN, 'c3e4');
    expect(hard({ ply: hangs, after: evalOf(hangs.after, [line(-400, 'd5e4', 'f3e5')]) })).toBe(false);
    expect(hard({ ply: hangs, after: evalOf(hangs.after, [line(-400, 'h7h6')]) })).toBe(false);
  });
  it('not when the move played loses material by force, even a few moves in', () => {
    // From a real game: 18.e6 Bxe6 19.Bxe6 Rxf4 20.Rxf4 loses two points of material.
    const fen = 'r2q1r1k/ppp2Bpp/7n/4P3/3P1Qb1/2N5/PPP3PP/R4RK1 w - - 1 18';
    const e6 = plyOf(fen, 'e5e6');
    const before = evalOf(fen, [line(0, 'f4e4', 'c7c5', 'f7d5', 'g4f5', 'e4e3', 'f5g4'), line(-150, 'g2g3')]);
    const after = evalOf(e6.after, [line(-400, 'g4e6', 'f7e6', 'f8f4', 'f1f4', 'd8d6', 'f4e4')]);
    expect(hard({ ply: e6, label: 'blunder', before, after })).toBe(false);
  });
});
