import { expect, it } from 'vitest';
import type { PositionEval } from '../../engine/types';
import { EMPTY_BOOK, OpeningBook, bookKey } from './book';
import { lineGame, moveFeedback, whyWrong } from './feedback';

const cp = (fen: string, score: number, pv: string[]): PositionEval => ({
  fen,
  lines: [{ score: { type: 'cp', cp: score }, pv, depth: 16 }],
  score: { type: 'cp', cp: score },
  depth: 16,
});
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

it('grades the last move of a tried line and says what it loses', async () => {
  // 1. e4 e5 2. Qh5 Nc6 3. Qxe5+ drops the queen.
  const line = lineGame(START, ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'h5e5']);
  const ply = line.plies.at(-1)!;
  expect([ply.san, ply.moveNumber, ply.captured]).toEqual(['Qxe5+', 3, 'p']);
  const f = await moveFeedback(line, cp(ply.before, 0, ['g1f3']), cp(ply.after, -800, ['c6e5']), EMPTY_BOOK);
  expect(f.review.label).toBe('blunder');
  expect(f.explanation.kind).toBe('hanging-piece');
  expect(whyWrong(f)).toBe(f.explanation.text);
});

it('never names the answer of an unsolved puzzle', async () => {
  const line = lineGame(START, ['a2a3']);
  const ply = line.plies[0]!;
  const bad = await moveFeedback(line, cp(ply.before, 300, ['e2e4']), cp(ply.after, 0, ['e7e5']), EMPTY_BOOK);
  expect(bad.explanation.text).toContain('e4');
  expect(whyWrong(bad)).toBe('Win chance drops from 75% to 50%.');
  const fine = await moveFeedback(line, cp(ply.before, 20, ['e2e4']), cp(ply.after, 10, ['e7e5']), EMPTY_BOOK);
  expect(whyWrong(fine)).toBe('It’s playable, but not the move to find.');
});

it('knows book moves', async () => {
  const line = lineGame(START, ['e2e4']);
  const ply = line.plies[0]!;
  const book = new OpeningBook({ names: [['B00', "King's Pawn"]], positions: { [bookKey(ply.after)]: 0 } });
  const f = await moveFeedback(line, cp(ply.before, 20, ['d2d4']), cp(ply.after, 20, ['e7e5']), book);
  expect(f.review.label).toBe('book');
  expect(f.explanation.text).toContain("King's Pawn");
});
