import { Chess } from 'chess.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Score } from '../../engine/types';
import { MATES, endingOf, kingMove, loadRecords, mateById, saveRecords, startFen, trickiness, trickyMove, withWin } from './mates';

afterEach(() => vi.unstubAllGlobals());
const mateIn = (moves: number): Score => ({ type: 'mate', moves, winner: 'w' });
const line = (uci: string, score: Score) => ({ pv: [uci], score, depth: 20 });

describe('positions', () => {
  it.each(MATES.map((m) => [m.title, m] as const))('%s starts winnable and ends as shown', (_, mate) => {
    expect(new Chess(mate.example).isCheckmate()).toBe(true);
    for (let i = 0; i < 200; i++) {
      const fen = startFen(mate, Math.random);
      const chess = new Chess(fen);
      const white = chess.board().flat().filter((p) => p?.color === 'w' && p.type !== 'k').map((p) => p!.type);
      expect(white.sort()).toEqual([...mate.pieces].sort());
      expect(endingOf([fen])).toBeNull();
      // Black to move would take nothing and not be in check.
      const black = new Chess(fen.replace(' w ', ' b '));
      expect(black.inCheck()).toBe(false);
      expect(black.moves({ verbose: true }).some((m) => m.captured)).toBe(false);
      const bishops = chess.board().flat().filter((p) => p?.type === 'b').map((p) => chess.squareColor(p!.square));
      if (bishops.length === 2) expect(bishops[0]).not.toBe(bishops[1]);
    }
    expect(endingOf([startFen(mate, () => 0)])).toBeNull();
  });
});

it('knows how it ended', () => {
  expect(endingOf([mateById('queen').example])).toBe('mate');
  expect(endingOf(['k7/2Q5/8/8/8/8/8/4K3 b - - 0 1'])).toBe('stalemate');
  expect(endingOf(['8/8/8/4k3/8/8/8/2B1K3 w - - 0 1'])).toBe('taken');
  expect(endingOf(['8/8/8/4k3/8/8/8/R3K3 w - - 0 1'])).toBeNull(); // one rook left of two still mates
  expect(endingOf(['8/8/8/4k3/8/8/8/R3K3 w - - 100 60'])).toBe('fifty');
  const at = (n: number) => `8/8/8/4k3/8/8/8/R3K3 w - - ${n} ${n}`;
  expect(endingOf([at(0), at(4)])).toBeNull();
  expect(endingOf([at(0), at(4), at(8)])).toBe('repetition');
});

describe('the lone king', () => {
  const fen = '8/8/8/4k3/8/8/1R6/K7 b - - 0 1';
  it('takes what it can', () => {
    const hanging = '8/8/8/4k3/4R3/8/8/K7 b - - 0 1';
    expect(kingMove(hanging)).toBe('e5e4');
    expect(trickyMove(hanging, { lines: [line('e5d5', mateIn(20)), line('e5e4', { type: 'cp', cp: 0 })] }, () => 0.9)).toBe('e5e4');
  });
  it('varies, among moves that hold out about as long', () => {
    const ev = { lines: [line('e5d5', mateIn(14)), line('e5e4', mateIn(13)), line('e5f6', mateIn(9))] };
    const seen = new Set<string | null>();
    for (let i = 0; i < 100; i++) seen.add(trickyMove(fen, ev, Math.random));
    expect(seen).toEqual(new Set(['e5d5', 'e5e4']));
  });
  it('prefers to attack a loose piece', () => {
    expect(trickiness('8/8/8/8/8/2k5/1R6/7K w - - 0 1')).toBeGreaterThan(trickiness('8/8/8/8/3k4/8/1R6/7K w - - 0 1'));
    const near = '8/8/8/8/3k4/8/1R6/7K b - - 0 1';
    expect(trickyMove(near, { lines: [line('d4d5', mateIn(14)), line('d4c3', mateIn(13))] }, () => 0.5)).toBe('d4c3');
  });
  it('sets stalemate traps', () => {
    // In the corner a queen on c7 or b6 would be stalemate; on b8 there is less to fear.
    expect(trickiness('k7/3Q4/8/8/8/8/8/4K3 w - - 0 1')).toBeGreaterThan(trickiness('1k6/3Q4/8/8/8/8/8/4K3 w - - 0 1'));
  });
  it('still moves without the engine', () => {
    expect(trickyMove(fen, null, () => 0.5)).toBe(kingMove(fen));
    expect(kingMove(fen)).not.toBeNull();
  });
});

it('keeps the best without help, and every win', () => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) });
  let r = withWin({}, 'queen', 5, false);
  expect(r).toEqual({ queen: { won: 1, best: null } });
  r = withWin(withWin(r, 'queen', 9, true), 'queen', 12, true);
  saveRecords(r);
  expect(loadRecords()).toEqual({ queen: { won: 3, best: 9 } });
});
