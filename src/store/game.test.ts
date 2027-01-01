import { beforeEach, expect, it } from 'vitest';
import { useGame } from './game';

const GOOD = '[White "a"]\n\n1. e4 e5 *';
const BAD = '[White "b"]\n\n1. e4 e5 2. Ke3 *';

beforeEach(() => useGame.getState().closeGame());

it('a game that can’t be read leaves the file’s others to pick', () => {
  const { importText, pickGame } = useGame.getState();
  importText(`${BAD}\n\n${GOOD}`);
  pickGame(useGame.getState().picker![0]!);
  expect(useGame.getState()).toMatchObject({ game: null, importError: expect.stringContaining('Ke3') });
  pickGame(useGame.getState().picker![1]!);
  expect(useGame.getState()).toMatchObject({ game: { white: 'a' }, picker: null, importError: null });
});

it('text that can’t be read replaces an earlier file’s games', () => {
  const { importText } = useGame.getState();
  importText(`${GOOD}\n\n${GOOD}`);
  importText(BAD);
  expect(useGame.getState()).toMatchObject({ picker: null, importError: expect.stringContaining('Ke3') });
});
