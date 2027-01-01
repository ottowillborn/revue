import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import type { PositionEval } from '../engine/types';
import { parsePgn } from '../lib/pgn';
import { EMPTY_BOOK } from '../lib/review/book';
import { buildReview } from '../lib/review/review';
import { useAnalysis } from './analysis';
import { useGame } from './game';
import { useRetry } from './retry';
import { useReview } from './review';

it('a mistake whose better move is an underpromotion can be solved', () => {
  // Made-up scores: the knight is best, the game queened.
  const game = parsePgn('[FEN "8/5P1k/8/8/8/8/8/K7 w - - 0 1"]\n[SetUp "1"]\n\n1. f8=Q *');
  const ev = (cp: number, uci: string): PositionEval =>
    ({ score: { type: 'cp', cp }, depth: 10, lines: [{ score: { type: 'cp', cp }, pv: [uci] }] }) as unknown as PositionEval;
  const evals = [ev(900, 'f7f8n'), ev(-300, 'h7g6')];
  useGame.setState({ game, player: 'w' });
  useAnalysis.setState({ evals, gameKey: game.key });
  useReview.setState({ review: buildReview(game, evals, EMPTY_BOOK) });
  useRetry.getState().start('w');
  useRetry.getState().play('f7', 'f8', 'n');
  expect(useRetry.getState().status).toBe('correct');
  useRetry.setState({ active: false });
});
