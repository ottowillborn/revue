import { expect, it } from 'vitest';
import { stepTo } from './useReplay';

it('steps from the position on the board, and stops at both ends', () => {
  const frames = ['a', 'b', 'c'].map((fen) => ({ fen }));
  expect(stepTo(frames, null, 'b', -1)).toBe(0);
  expect(stepTo(frames, null, 'b', 1)).toBe(2);
  expect(stepTo(frames, 0, 'c', -1)).toBe(0);
  expect(stepTo(frames, 2, 'c', 1)).toBe(2);
  // Not one of the frames: the puzzle's end.
  expect(stepTo(frames, null, 'x', -1)).toBe(1);
});
