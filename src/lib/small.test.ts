import { describe, expect, it } from 'vitest';
import { soundFor } from './sound';
import { NO_STREAK, currentStreak, trained } from './streak';
import { isNewGame, markOpened } from './newGames';
import { ratingChanges } from './stats';
import { addDays } from './train/schedule';
import { dueOpenings } from './learn/progress';
import { lineId, linesFor, parseLines } from './learn/lines';
import data from '../data/lines.json';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

describe('move sounds', () => {
  it('play for a move, not for stepping back or jumping', () => {
    expect(soundFor(START, E4, ['e2', 'e4'])).toBe('move');
    expect(soundFor(E4, START, ['e2', 'e4'])).toBeNull();
    expect(soundFor(E4, START)).toBeNull();
    expect(soundFor(START, 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', ['e7', 'e5'])).toBeNull();
  });
  it('tell captures and checks apart', () => {
    expect(soundFor('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', '4k3/8/8/3P4/8/8/8/4K3 b - - 0 1', ['e4', 'd5'])).toBe('capture');
    expect(soundFor('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'R3k3/8/8/8/8/8/8/4K3 b - - 1 1', ['a1', 'a8'])).toBe('check');
    expect(soundFor('4k3/7R/8/8/8/8/8/R3K3 w - - 0 1', 'R3k3/7R/8/8/8/8/8/4K3 b - - 1 1', ['a1', 'a8'])).toBe('mate');
  });
});

describe('day streak', () => {
  const day = (n: number) => addDays(new Date(2026, 2, 27, 12).getTime(), n) + 15 * 3_600_000;
  it('counts days in a row, once a day, across a clock change', () => {
    let s = NO_STREAK;
    for (const d of [0, 0, 1, 2, 3]) s = trained(s, day(d));
    expect(currentStreak(s, day(3))).toBe(4);
    expect(currentStreak(s, day(4))).toBe(4);
    expect(currentStreak(s, day(5))).toBe(0);
    expect(trained(s, day(5)).days).toBe(1);
  });

  it('goes on after flying west', () => {
    const tz = process.env.TZ;
    try {
      process.env.TZ = 'Asia/Tokyo';
      const s = trained(trained(NO_STREAK, Date.parse('2026-06-01T12:00+09:00')), Date.parse('2026-06-02T12:00+09:00'));
      process.env.TZ = 'America/Los_Angeles';
      expect(new Date(0).getHours()).toBe(16);
      // Still June 2 there, then June 3.
      expect(trained(s, Date.parse('2026-06-02T18:00-07:00'))).toBe(s);
      expect(trained(s, Date.parse('2026-06-03T12:00-07:00')).days).toBe(3);
    } finally {
      if (tz === undefined) delete process.env.TZ;
      else process.env.TZ = tz;
    }
  });
});

it('new games: played since the first visit and not opened', () => {
  const seen = { since: 100, opened: [] };
  expect(isNewGame(seen, { id: 'a', endTime: 90 })).toBe(false);
  expect(isNewGame(seen, { id: 'b', endTime: 110 })).toBe(true);
  expect(isNewGame(markOpened(seen, 'b'), { id: 'b', endTime: 110 })).toBe(false);
  expect(isNewGame(null, { id: 'b', endTime: 110 })).toBe(false);
});

it('rating change: from the last game before 30 days ago, else the first since', () => {
  const now = Date.UTC(2026, 5, 30);
  const g = (timeClass: string, rating: number | null, daysAgo: number) => ({ timeClass, rating, playedAt: new Date(now - daysAgo * 86_400_000).toISOString() });
  const out = ratingChanges([g('blitz', 1524, 1), g('blitz', 1490, 20), g('blitz', 1500, 40), g('blitz', 1400, 90), g('rapid', 1600, 2), g('rapid', 1610, 9), g('bullet', 1200, 80), g('bullet', null, 1)], now);
  expect(out.map((r) => [r.timeClass, r.rating, r.change])).toEqual([
    ['blitz', 1524, 24],
    ['bullet', 1200, 0],
    ['rapid', 1600, -10],
  ]);
});

it('due lines are listed once, under their most specific opening', () => {
  const book = parseLines(data as unknown as Parameters<typeof parseLines>[0]);
  const italian = book.find((o) => o.name === 'Italian Game')!;
  const now = Date.now();
  const at = (due: number) => ({ box: 1, due, seen: 1, correct: 1 });
  const [a, b] = linesFor(italian, 'w');
  const due = dueOpenings(book, { [lineId('w', a!)]: at(now), [lineId('w', b!)]: at(addDays(now, 3)) }, now);
  expect(due.map((d) => [d.opening.name, d.side, d.due])).toEqual([['Italian Game', 'w', 1]]);
});
