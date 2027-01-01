import 'fake-indexeddb/auto';
import { afterEach, expect, it, vi } from 'vitest';
import { parsePgn } from '../lib/pgn';
import { SAMPLE_PGN } from '../lib/sample';
import { explainAt } from '../lib/review/explain';
import { EMPTY_BOOK } from '../lib/review/book';
import { buildReview } from '../lib/review/review';
import { morphyEvals } from '../test/recorded';
import { explained } from './explained';
import { useAnalysis } from './analysis';
import { useGame } from './game';
import { useRetry } from './retry';
import { useReview } from './review';
import { AUTOPLAY_MS, showMove, useShortcuts } from './shortcuts';

const game = parsePgn(SAMPLE_PGN);
const evals = morphyEvals();
const review = buildReview(game, evals, EMPTY_BOOK);
afterEach(() => {
  useRetry.setState({ active: false });
  vi.useRealTimers();
});

it('picking a move stops auto-play', () => {
  vi.useFakeTimers();
  useGame.setState({ game, index: 0 });
  useShortcuts.getState().toggleAutoplay();
  showMove(10);
  vi.advanceTimersByTime(AUTOPLAY_MS * 3);
  expect(useShortcuts.getState().autoplay).toBe(false);
  expect(useGame.getState().index).toBe(10);
});

it('picking a move leaves retry mode', () => {
  useGame.setState({ game });
  useAnalysis.setState({ evals, gameKey: game.key });
  useReview.setState({ review });
  useRetry.getState().start('b');
  showMove(3);
  expect(useRetry.getState().active).toBe(false);
  expect(useGame.getState().index).toBe(3);
});

it('explanations are worked out once and match explainAt', () => {
  const again = buildReview(game, evals, EMPTY_BOOK, new Map(review.moves.map((m, i) => [i, { prevBefore: evals[i - 1], before: evals[i]!, after: evals[i + 1]!, inBook: false, review: m! }])));
  game.plies.forEach((_, i) => {
    const e = explained(game, review, i);
    expect(e).toEqual(explainAt(game, review, i));
    expect(explained(game, again, i)).toBe(e);
  });
});
