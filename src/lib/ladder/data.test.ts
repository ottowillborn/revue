import { describe, expect, it } from 'vitest';
import { ladderDeps } from '../../store/ladder';
import { uciLineToSan } from '../chessutil';
import { RUNG_SIZE } from './score';

describe('ladder.json', () => {
  it('has full rungs of unique, legal puzzles that get harder', async () => {
    const puzzles = await ladderDeps.puzzles();
    expect(puzzles.length).toBeGreaterThan(0);
    expect(puzzles.length % RUNG_SIZE).toBe(0);
    expect(new Set(puzzles.map((p) => p.id)).size).toBe(puzzles.length);
    puzzles.forEach((p, i) => {
      // The opponent's move, then a solution that ends on the player's move.
      expect(p.moves.length % 2, p.id).toBe(0);
      expect(uciLineToSan(p.fen, p.moves), p.id).toHaveLength(p.moves.length);
      if (i) expect(p.rating).toBeGreaterThanOrEqual(puzzles[i - 1]!.rating);
    });
  });
});
