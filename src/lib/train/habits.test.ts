import { expect, it } from 'vitest';
import { morphyEvals } from '../../test/recorded';
import { sampleInfo } from '../../test/trainFixtures';
import { parsePgn } from '../pgn';
import { EMPTY_BOOK } from '../review/book';
import { buildReview } from '../review/review';
import { SAMPLE_PGN } from '../sample';
import { extractPuzzles } from './extract';
import { habitSentence, habits } from './habits';
import type { TrainItem } from './types';

const game = parsePgn(SAMPLE_PGN);
const base = extractPuzzles(sampleInfo(), 'duke', game, buildReview(game, morphyEvals(), EMPTY_BOOK), 0);
const item = (gameId: string, ply: number, cause?: TrainItem['cause']): TrainItem => ({
  ...base[0]!,
  id: `p:${gameId}:${ply}`,
  ply,
  cause,
  meta: { ...base[0]!.meta, gameId },
});

it('puzzles carry what went wrong', () => {
  expect(base.length).toBeGreaterThan(0);
  expect(base.some((i) => i.cause)).toBe(true);
});

it('counts a mistake as repeated from three different games', () => {
  const two = [item('a', 1, 'hung-piece'), item('a', 3, 'hung-piece'), item('b', 1, 'hung-piece')];
  expect(habits(two)).toEqual([]);
  const items = [...two, item('c', 1, 'hung-piece'), item('d', 1), ...['a', 'b', 'c', 'd'].map((g) => item(g, 9, 'missed-win'))];
  const found = habits(items);
  expect(found.map((h) => [h.cause, h.items.length, h.games])).toEqual([
    ['missed-win', 4, 4],
    ['hung-piece', 4, 3],
  ]);
  expect(habitSentence(found[1]!)).toBe('You left a piece where it could be taken 4 times in 3 games.');
});
