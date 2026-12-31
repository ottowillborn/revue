import { describe, expect, it } from 'vitest';
import { findKeyMoments, stepMoment, type KeyMoment } from './moments';
import type { MoveReview } from './review';
import type { Label } from './config';
import { buildReview } from './review';
import { EMPTY_BOOK } from './book';
import { parsePgn } from '../pgn';
import { SAMPLE_PGN } from '../sample';
import { morphyEvals } from '../../test/recorded';

/** Moves from a list of White win% per position, labelled by the caller (or 'best'). */
function movesFrom(whiteWins: number[], labels: Record<number, Label> = {}, best: Record<number, number> = {}): MoveReview[] {
  return whiteWins.slice(1).map((w, i) => {
    const color = i % 2 === 0 ? 'w' : 'b';
    const pov = (x: number) => (color === 'w' ? x : 100 - x);
    const winBefore = pov(whiteWins[i]!);
    const winAfter = pov(w);
    const ply = i + 1;
    return {
      ply,
      color,
      san: 'x',
      uci: 'a1a1',
      label: labels[ply] ?? 'best',
      loss: Math.max(0, winBefore - winAfter),
      pointsLost: 0,
      accuracy: 0,
      winBefore,
      winAfter,
      playedBest: !labels[ply],
      bestLine: [],
      bestWin: best[ply] ?? winBefore,
      sacrifice: 0,
    } satisfies MoveReview;
  });
}

describe('key moments', () => {
  it('empty until every move is reviewed', () => {
    const m = movesFrom([50, 50, 30]);
    expect(findKeyMoments([m[0], undefined])).toEqual([]);
    expect(findKeyMoments([])).toEqual([]);
  });

  it('finds the decisive mistake, a missed win and the big swings, in game order, at most 5', () => {
    // ply 2: Black drops to 30 (swing 20); ply 3: White gives it back (missed win: best kept 80);
    // ply 6: Black blunders for good; later small inaccuracies.
    const wins = [50, 50, 70, 45, 45, 45, 90, 88, 92, 85, 95, 93, 97];
    const labels: Record<number, Label> = { 2: 'mistake', 3: 'miss', 6: 'blunder', 8: 'inaccuracy', 10: 'inaccuracy', 12: 'inaccuracy' };
    const moves = movesFrom(wins, labels, { 3: 80 });
    const km = findKeyMoments(moves);
    expect(km.map((k) => k.ply)).toEqual([2, 3, 6, 8, 10].filter((p) => km.some((k) => k.ply === p)));
    expect(km.find((k) => k.ply === 6)?.kind).toBe('decisive');
    expect(km.find((k) => k.ply === 3)?.kind).toBe('missed-win');
    expect(km.find((k) => k.ply === 2)?.kind).toBe('swing');
    // Swings under 8 points don't count.
    expect(km.some((k) => k.ply === 12)).toBe(false);
    expect(km.length).toBeLessThanOrEqual(5);
  });

  it('a lost position that comes back is not decisive', () => {
    // Black blunders (back to 20%), then White hands it back for good.
    const wins = [50, 50, 80, 20, 20];
    const km = findKeyMoments(movesFrom(wins, { 2: 'blunder', 3: 'blunder' }));
    expect(km.find((k) => k.ply === 2)?.kind).toBe('swing');
    expect(km.find((k) => k.ply === 3)?.kind).toBe('decisive');
  });

  it('tops up to three with smaller swings, never with tiny ones', () => {
    // One big swing (ply 2), then bad moves costing 5, 4 and 2 points.
    const wins = [50, 50, 70, 65, 69, 67, 69];
    const km = findKeyMoments(movesFrom(wins, { 2: 'mistake', 3: 'inaccuracy', 4: 'inaccuracy', 5: 'inaccuracy' }));
    expect(km.map((k) => k.ply)).toEqual([2, 3, 4]);
  });

  it('keeps the five biggest when there are more', () => {
    const wins = [50, 50, 60, 40, 60, 40, 60, 40, 60, 40, 60, 40, 60, 40];
    const labels: Record<number, Label> = {};
    for (let p = 2; p <= 13; p++) labels[p] = 'mistake';
    const km = findKeyMoments(movesFrom(wins, labels));
    expect(km).toHaveLength(5);
    expect(km.map((k) => k.ply)).toEqual([...km.map((k) => k.ply)].sort((a, b) => a - b));
  });

  it('the sample game has a few, each a bad move', () => {
    const game = parsePgn(SAMPLE_PGN);
    const r = buildReview(game, morphyEvals(), EMPTY_BOOK);
    expect(r.moments.length).toBeGreaterThan(0);
    expect(r.moments.length).toBeLessThanOrEqual(5);
    for (const m of r.moments) expect(['inaccuracy', 'mistake', 'miss', 'blunder']).toContain(r.moves[m.ply - 1]!.label);
  });

  it('hard-to-find moves only fill the space left by findable ones', () => {
    // Swings of 20, 25, 20 and 12; the biggest was hard to find.
    const wins = [50, 50, 70, 45, 65, 65, 77];
    const moves = movesFrom(wins, { 2: 'mistake', 3: 'blunder', 4: 'mistake', 6: 'mistake' });
    moves[2]!.hard = true;
    expect(findKeyMoments(moves, { max: 3 }).map((k) => k.ply)).toEqual([2, 4, 6]);
    // With room to spare it's listed, and says so.
    const few = movesFrom([50, 50, 50, 25], { 3: 'blunder' });
    few[2]!.hard = true;
    expect(findKeyMoments(few)).toMatchObject([{ ply: 3, hard: true }]);
  });

  it('stepMoment walks forward and back', () => {
    const km = [{ ply: 4 }, { ply: 9 }, { ply: 15 }] as KeyMoment[];
    expect(stepMoment(km, 0, 1)).toBe(4);
    expect(stepMoment(km, 4, 1)).toBe(9);
    expect(stepMoment(km, 15, 1)).toBeUndefined();
    expect(stepMoment(km, 15, -1)).toBe(9);
    expect(stepMoment(km, 4, -1)).toBeUndefined();
  });
});
