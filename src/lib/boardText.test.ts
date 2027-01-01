import { expect, it } from 'vitest';
import { describeBoard, isPromotion } from './boardText';

it('puts a position in words', () => {
  expect(describeBoard('4k3/P6p/8/8/8/8/P7/R3K2R b KQ - 0 1')).toBe('Black to move. White: king e1, rooks a1 h1, pawns a2 a7. Black: king e8, pawn h7.');
});

it('only a pawn reaching the last rank promotes', () => {
  const fen = '4k3/P6R/8/8/8/8/p7/4K3 w - - 0 1';
  expect(isPromotion(fen, 'a7', 'a8')).toBe(true);
  expect(isPromotion(fen, 'h7', 'h8')).toBe(false);
  expect(isPromotion(fen, 'a2', 'a1')).toBe(true);
});
