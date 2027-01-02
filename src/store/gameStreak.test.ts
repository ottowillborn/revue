import { expect, it } from 'vitest';
import type { Outcome, RecentGame } from '../lib/chesscom';
import { useAccount } from './account';
import { useGameStreak } from './gameStreak';
import { useRecent, type RecentEntry } from './recent';

const entry = (outcome: Outcome, i: number, username: string) =>
  ({ info: { id: `${username}${i}`, userColor: 'w', outcome, white: { username }, black: { username: 'x' } } as RecentGame }) as RecentEntry;
const show = (username: string, ...outcomes: Outcome[]) =>
  useRecent.setState({ listedFor: username, status: 'ready', entries: outcomes.map((o, i) => entry(o, i, username)) });
const streak = () => useGameStreak.getState().streak;

it('follows the linked player’s list only', () => {
  show('me', 'win', 'win');
  expect(streak()).toBeNull();
  useAccount.setState({ chesscom: 'me' });
  expect(streak()).toMatchObject({ outcome: 'win', games: 2 });

  // Someone else listed on Analyze, or a list still loading, leaves it.
  show('other', 'loss', 'loss', 'loss');
  expect(streak()).toMatchObject({ outcome: 'win', games: 2 });
  useRecent.setState({ listedFor: 'me', status: 'loading', entries: [] });
  expect(streak()).toMatchObject({ outcome: 'win', games: 2 });

  show('me', 'loss', 'win', 'win');
  expect(streak()).toBeNull();
  show('me', 'loss', 'loss', 'win');
  expect(streak()).toMatchObject({ outcome: 'loss', games: 2 });

  useAccount.setState({ chesscom: null });
  expect(streak()).toBeNull();
});
