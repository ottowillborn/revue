import { RECENT_LIMIT, normalizeUsername, type RecentGame } from './chesscom';

/** Games won, or lost, in a row up to the latest one. */
export interface GameStreak {
  outcome: 'win' | 'loss';
  games: number;
  /** Every game looked at belongs to it: it may be longer. */
  more: boolean;
}

/** One game isn't a streak. */
export const MIN_STREAK = 2;

/**
 * The streak `username` is on, from their listed games, newest first. A draw ends it.
 * Only the latest games count: flagged and opened ones listed after them leave gaps.
 */
export function gameStreak(listed: readonly RecentGame[], username: string): GameStreak | null {
  const me = normalizeUsername(username);
  const games = listed
    .slice(0, RECENT_LIMIT)
    .filter((g) => !g.id.startsWith('local:') && normalizeUsername((g.userColor === 'w' ? g.white : g.black).username) === me);
  const outcome = games[0]?.outcome;
  if (!outcome || outcome === 'draw') return null;
  const end = games.findIndex((g) => g.outcome !== outcome);
  const n = end < 0 ? games.length : end;
  return n < MIN_STREAK ? null : { outcome, games: n, more: n === RECENT_LIMIT };
}

/** "W3", "L2", "W20+". */
export const streakShort = (s: GameStreak) => `${s.outcome === 'win' ? 'W' : 'L'}${s.games}${s.more ? '+' : ''}`;

/** "3 wins in a row". */
export const streakLong = (s: GameStreak) => `${s.games}${s.more ? ' or more' : ''} ${s.outcome === 'win' ? 'wins' : 'losses'} in a row`;
