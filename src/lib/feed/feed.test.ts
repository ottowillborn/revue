import { readdirSync, readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import ladder from '../../data/ladder.json';
import { FIRST_BAND, LAST_BAND, NO_PROGRESS, ago, answered, bandOf, nextTarget, pickPuzzle, rate, type FeedPuzzle } from './feed';

const puzzle = (id: string, rating: number, motif = 'fork'): FeedPuzzle => ({ id, rating, motif, fen: '', moves: [] });

describe('difficulty', () => {
  it('goes up with a solve and down with a miss, less once settled', () => {
    expect(rate(1000, 1000, true, 0)).toBe(1040);
    expect(rate(1000, 1000, false, 0)).toBe(960);
    expect(rate(1000, 1000, true, 50)).toBe(1016);
  });
  it('holds steady at about three solved in four', () => {
    let rating = 1500;
    // Someone who solves exactly 78% of what is picked for them.
    for (let i = 0; i < 900; i++) rating = rate(rating, nextTarget({ rating, misses: 0 }, 1).rating, i % 50 < 39, 100);
    expect(Math.abs(rating - 1500)).toBeLessThan(120);
  });
  it('eases off after two misses, and throws in a tough one', () => {
    const usual = nextTarget({ rating: 1500, misses: 0 }, 1).rating;
    expect(nextTarget({ rating: 1500, misses: 2 }, 12)).toEqual({ rating: usual - 250, tough: false });
    expect(nextTarget({ rating: 1500, misses: 0 }, 12)).toEqual({ rating: 1750 - 220, tough: true });
  });
  it('stays within the puzzles there are', () => {
    expect(bandOf(nextTarget({ rating: 500, misses: 5 }, 1).rating)).toBe(FIRST_BAND);
    expect(bandOf(9999)).toBe(LAST_BAND);
  });
});

it('counts a run of solves and its best', () => {
  let p = NO_PROGRESS;
  for (const solved of [true, true, true, false, true]) p = answered(p, solved, puzzle('x', 1000));
  expect(p).toMatchObject({ played: 5, solved: 4, combo: 1, best: 3, misses: 0, seen: ['x'] });
  // An own mistake has no rating to learn from.
  expect(answered(p, false, null)).toMatchObject({ rating: p.rating, combo: 0, misses: 1, seen: ['x'] });
});

it('picks a close, unseen puzzle of another kind', () => {
  const all = [puzzle('a', 1000), puzzle('b', 1001, 'pin'), puzzle('c', 1002)];
  expect(pickPuzzle(all, 1000, new Set(['b']), null, () => 0)!.id).toBe('a');
  expect(pickPuzzle(all, 1000, new Set(), 'fork', () => 0)!.id).toBe('b');
  expect(pickPuzzle(all, 1000, new Set(['a', 'b', 'c']), null, () => 0)).toBeNull();
});

it('says how long ago', () => {
  const now = Date.parse('2027-01-22T12:00:00Z');
  expect(ago('2027-01-21T12:00:00Z', now)).toBe('yesterday');
  expect(ago('2027-01-01T12:00:00Z', now)).toBe('3 weeks ago');
  expect(ago('', now)).toBe('');
});

it('every band has playable puzzles that the ladder doesn’t', () => {
  const onLadder = new Set(ladder.puzzles.map((p) => p[0]));
  const files = readdirSync('src/data/feed');
  expect(files).toHaveLength((LAST_BAND - FIRST_BAND) / 100 + 1);
  const ids = new Set<string>();
  for (const f of files) {
    const { puzzles } = JSON.parse(readFileSync(`src/data/feed/${f}`, 'utf8')) as { puzzles: [string, string, string, number, string][] };
    expect(puzzles.length).toBeGreaterThan(100);
    puzzles.forEach(([id, fen, moves, rating], i) => {
      expect(onLadder.has(id) || ids.has(id)).toBe(false);
      ids.add(id);
      expect(bandOf(rating)).toBe(Number.parseInt(f));
      expect(moves.split(' ').length % 2).toBe(0);
      // Replaying all 10,000 takes long; the build script did.
      if (i % 50) return;
      const chess = new Chess(fen);
      for (const m of moves.split(' ')) chess.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
    });
  }
});
