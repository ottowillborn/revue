import { afterEach, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';
import { parsePgn } from '../lib/pgn';
import { SAMPLE_PGN } from '../lib/sample';
import { morphyEvals } from '../test/recorded';
import { buildReview } from '../lib/review/review';
import { EMPTY_BOOK } from '../lib/review/book';
import { useAnalysis } from './analysis';
import { useGame } from './game';
import { playerSide, sideByName } from './player';
import { useRecent } from './recent';
import { useRetry } from './retry';
import { useReview } from './review';
import { AUTOPLAY_MS, useShortcuts } from './shortcuts';
import { useUi } from './ui';

const game = parsePgn(SAMPLE_PGN);
afterEach(() => {
  vi.useRealTimers();
  useRecent.setState({ username: '' });
});

it('knows whose game it is', () => {
  expect(sideByName({ white: 'Me', black: 'You' }, ['you'])).toBe('b');
  expect(sideByName({ white: 'Me', black: 'You' }, [null, 'other'])).toBeNull();
  useGame.setState({ game, player: 'b' });
  expect(playerSide()).toBe('b');
  useGame.setState({ player: null });
  expect(playerSide()).toBeNull();
  useRecent.setState({ username: 'paul morphy' });
  expect(playerSide()).toBe('w');
});

it('a wrong retry says why without giving the answer', () => {
  const evals = morphyEvals();
  const review = buildReview(game, evals, EMPTY_BOOK);
  useGame.setState({ game, player: 'b' });
  useAnalysis.setState({ evals, gameKey: game.key });
  useReview.setState({ review });
  useRetry.getState().start('b');
  const { queue } = useRetry.getState();
  expect(queue.length).toBeGreaterThan(0);
  const ply = game.plies[queue[0]! - 1]!;
  useRetry.getState().play(ply.from, ply.to);
  const { status, attempt } = useRetry.getState();
  expect(status).toBe('wrong');
  expect(attempt!.why).toBeTruthy();
  expect(attempt!.why).not.toContain(review.moves[queue[0]! - 1]!.best!.san);
  useRetry.setState({ active: false });
});

it('a line plays by itself, and leaving it does not start playing the game', () => {
  vi.useFakeTimers();
  useGame.setState({ game, index: 3 });
  const moves = game.plies.slice(3, 5).map((p) => ({ san: p.san, uci: p.uci, after: p.after }));
  const open = () => {
    useUi.getState().startLine({ baseIndex: 3, startFen: game.plies[2]!.after, moves, source: 'engine', title: '' }, 0);
    useShortcuts.getState().playLine();
  };
  open();
  expect(useUi.getState().sideline!.cursor).toBe(0);
  vi.advanceTimersByTime(AUTOPLAY_MS * 4);
  expect(useUi.getState().sideline!.cursor).toBe(2);
  expect(useShortcuts.getState().autoplay).toBe(false);
  open();
  vi.advanceTimersByTime(AUTOPLAY_MS);
  useUi.getState().exitLine();
  vi.advanceTimersByTime(AUTOPLAY_MS * 3);
  expect(useGame.getState().index).toBe(3);
});
