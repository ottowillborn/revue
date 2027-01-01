import { expect, it } from 'vitest';
import { branchFrame, extendBranch, stepTo } from './useReplay';

it('steps from the position on the board, and stops at both ends', () => {
  const frames = ['a', 'b', 'c'].map((fen) => ({ fen }));
  expect(stepTo(frames, null, 'b', -1)).toBe(0);
  expect(stepTo(frames, null, 'b', 1)).toBe(2);
  expect(stepTo(frames, 0, 'c', -1)).toBe(0);
  expect(stepTo(frames, 2, 'c', 1)).toBe(2);
  // Not one of the frames: the puzzle's end.
  expect(stepTo(frames, null, 'x', -1)).toBe(1);
});

it('branches: extends, follows its own next move, and replaces what came after another', () => {
  const start = { start: { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' }, moves: [], cursor: 0 };
  const one = extendBranch(start, 'e2', 'e4')!;
  const two = extendBranch(one, 'e7', 'e5')!;
  expect(two.moves.map((m) => m.san)).toEqual(['e4', 'e5']);
  expect(branchFrame(two).lastMove).toEqual(['e7', 'e5']);
  const back = { ...two, cursor: 1 };
  expect(extendBranch(back, 'e7', 'e5')).toEqual(two);
  expect(extendBranch(back, 'c7', 'c5')!.moves.map((m) => m.san)).toEqual(['e4', 'c5']);
  expect(extendBranch({ ...two, cursor: 0 }, 'e2', 'e4')).toEqual({ ...two, cursor: 1 });
  expect(extendBranch(two, 'e4', 'e5')).toBeNull();
  expect(branchFrame({ ...two, cursor: 0 })).toBe(start.start);
  const pawn = { start: { fen: '8/P6k/8/8/8/8/8/K7 w - - 0 1' }, moves: [], cursor: 0 };
  expect(extendBranch(pawn, 'a7', 'a8', 'n')!.moves[0]!.san).toBe('a8=N');
});
