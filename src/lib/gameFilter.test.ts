import type { GameStat } from './stats';
import { describe, expect, it } from 'vitest';
import { NO_FILTER, activeFilters, filterGames, filterStats, type GameFilter, type GameSort } from './gameFilter';

const NOW = 1_000 * 86_400_000;
const game = (
  id: string,
  daysAgo: number,
  outcome: 'win' | 'loss' | 'draw',
  timeClass: string,
  userColor: 'w' | 'b',
  opponent: number,
  accuracy: number | null,
) => {
  const me = { username: 'me', rating: 1500 };
  const opp = { username: 'opp', rating: opponent };
  return {
    id,
    info: {
      id,
      endTime: NOW / 1000 - daysAgo * 86_400,
      outcome,
      timeClass,
      userColor,
      white: userColor === 'w' ? me : opp,
      black: userColor === 'w' ? opp : me,
    },
    // The other side's accuracy must never be used.
    accuracy: (accuracy === null ? null : userColor === 'w' ? { w: accuracy, b: 1 } : { w: 1, b: accuracy }) as Record<'w' | 'b', number> | null,
  };
};
const GAMES = [
  game('a', 1, 'win', 'blitz', 'w', 1400, 79.96),
  game('b', 5, 'loss', 'rapid', 'b', 1600, 55),
  game('c', 20, 'draw', 'blitz', 'b', 0, null),
  game('d', 60, 'win', 'rapid', 'w', 1500, 70),
];
const FLAGGED = new Set(['b', 'd']);
const ids = (f: Partial<GameFilter>, sort: GameSort = 'newest') =>
  filterGames(GAMES, { ...NO_FILTER, ...f }, sort, NOW, FLAGGED)
    .map((g) => g.id)
    .join('');

describe('game filter', () => {
  it('filters by each field and combines them', () => {
    expect(ids({})).toBe('abcd');
    expect(ids({ outcome: 'win' })).toBe('ad');
    expect(ids({ timeClass: 'blitz' })).toBe('ac');
    expect(ids({ color: 'b' })).toBe('bc');
    expect(ids({ days: '7' })).toBe('ab');
    expect(ids({ days: '30' })).toBe('abc');
    expect(ids({ outcome: 'win', timeClass: 'rapid' })).toBe('d');
    expect(ids({ flagged: 'yes' })).toBe('bd');
    expect(activeFilters({ ...NO_FILTER, outcome: 'win', days: '7' })).toBe(2);
  });

  it('bands the player’s own accuracy as displayed, leaving out games not analyzed yet', () => {
    expect(ids({ accuracy: 'high' })).toBe('a');
    expect(ids({ accuracy: 'mid' })).toBe('d');
    expect(ids({ accuracy: 'low' })).toBe('b');
  });

  it('sorts, with missing values last both ways', () => {
    expect(ids({}, 'oldest')).toBe('dcba');
    expect(ids({}, 'accuracy-high')).toBe('adbc');
    expect(ids({}, 'accuracy-low')).toBe('bdac');
    expect(ids({}, 'opponent-high')).toBe('bdac');
    expect(ids({}, 'opponent-low')).toBe('adbc');
  });

  it('keeps the same games in the stats as in the list', () => {
    const rows = GAMES.map((g) => ({
      gameId: g.id,
      outcome: g.info.outcome,
      timeClass: g.info.timeClass,
      color: g.info.userColor,
      playedAt: new Date(g.info.endTime * 1000).toISOString(),
      accuracy: g.accuracy?.[g.info.userColor] ?? null,
    })) as GameStat[];
    const filters: Partial<GameFilter>[] = [{}, { outcome: 'win' }, { timeClass: 'blitz' }, { color: 'b' }, { days: '30' }, { accuracy: 'high' }, { accuracy: 'low' }, { flagged: 'yes' }];
    for (const f of filters) {
      const kept = filterStats(rows, { ...NO_FILTER, ...f }, NOW, FLAGGED).map((r) => r.gameId).join('');
      expect(kept).toBe(ids(f));
    }
  });
});
