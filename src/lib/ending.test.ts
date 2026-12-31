import { expect, it } from 'vitest';
import { endingOf } from './ending';
import { parsePgn } from './pgn';
import { localRecentGame } from './saved';

const info = (white: string, black: string) => ({
  white: { username: 'a', rating: 1, result: white },
  black: { username: 'b', rating: 1, result: black },
});
const pasted = (result: string, termination = '', moves = '1. e4 e5') => {
  const game = parsePgn(`[Result "${result}"]\n[Termination "${termination}"]\n\n${moves} ${result}`);
  return endingOf(localRecentGame(game), game);
};

it('names Chess.com endings, whichever side won', () => {
  expect(endingOf(info('win', 'resigned'), null)).toBe('Resignation');
  expect(endingOf(info('timeout', 'win'), null)).toBe('Timeout');
  expect(endingOf(info('win', 'checkmated'), null)).toBe('Checkmate');
  expect(endingOf(info('win', 'abandoned'), null)).toBe('Abandoned');
  expect(endingOf(info('agreed', 'agreed'), null)).toBe('Agreement');
  expect(endingOf(info('win', 'some-new-code'), null)).toBeNull();
});

it('reads pasted games from the final position or the Termination header', () => {
  expect(pasted('0-1', 'Normal', '1. f3 e5 2. g4 Qh4#')).toBe('Checkmate');
  expect(pasted('1-0', 'Time forfeit')).toBe('Timeout');
  expect(pasted('1-0', 'resignKing won on time')).toBe('Timeout');
  expect(pasted('1/2-1/2', 'Game drawn by timeout vs insufficient material')).toBe('Timeout vs insufficient material');
  expect(pasted('1/2-1/2', 'Game drawn by repetition')).toBe('Repetition');
  expect(pasted('*')).toBe('Unfinished');
});

it('does not guess when nothing says how it ended', () => {
  expect(pasted('1-0', 'Normal')).toBeNull();
});
