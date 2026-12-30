import { describe, expect, it } from 'vitest';
import { clockText, nextPuzzle, points, rungs, speedBonus } from './score';
import type { LadderPuzzle, LadderResult } from './types';

const one = { moves: ['a', 'b'] };
const two = { moves: ['a', 'b', 'c', 'd'] };
const list = (n: number): LadderPuzzle[] => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, fen: '', moves: ['a', 'b'], rating: 600 + i }));
const result = (puzzleId: string, pts: number): [string, LadderResult] => [
  puzzleId,
  { puzzleId, solved: pts > 0, timeMs: 0, mistakes: 0, points: pts, finishedAt: '' },
];

describe('ladder points', () => {
  it('gives completion points plus a speed bonus that runs out', () => {
    expect(points(one, true, 3_000, 0)).toBe(200);
    expect(points(one, true, 32_500, 0)).toBe(150);
    expect(points(one, true, 60_000, 0)).toBe(100);
    expect(points(one, true, 3_600_000, 0)).toBe(100);
    expect(points(one, false, 1_000, 0)).toBe(0);
  });

  it('allows more time for longer solutions', () => {
    expect(speedBonus(two, 65_000, 0)).toBe(speedBonus(one, 32_500, 0));
  });

  it('charges a wrong move as time', () => {
    expect(speedBonus(one, 10_000, 2)).toBe(speedBonus(one, 30_000, 0));
  });

  it('groups puzzles into rungs and finds the next one', () => {
    const puzzles = list(20);
    const results = new Map([result('p0', 180), result('p1', 0)]);
    const all = rungs(puzzles, results);
    expect(all.map((r) => [r.number, r.done, r.points])).toEqual([
      [1, 2, 180],
      [2, 0, 0],
    ]);
    expect(nextPuzzle(puzzles, results)?.id).toBe('p2');
    expect(nextPuzzle(puzzles, new Map(puzzles.map((p) => result(p.id, 1))))).toBeNull();
  });

  it('formats the clock', () => {
    expect([0, 7_900, 750_000].map(clockText)).toEqual(['0:00', '0:07', '12:30']);
  });
});
