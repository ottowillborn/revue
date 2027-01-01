import { describe, expect, it } from 'vitest';
import { addDays, dueItems, dueText, isDue, newSchedule, pickSession, practise, review, startOfDay } from './schedule';
import type { TrainItem } from './types';

const NOW = new Date(2026, 5, 10, 15, 30).getTime();
const day = (n: number) => new Date(2026, 5, 10 + n).getTime();

function item(id: string, srs = newSchedule(NOW), kind: TrainItem['kind'] = 'puzzle', createdAt = NOW): TrainItem {
  const m = { san: 'e4', uci: 'e2e4' };
  return {
    id,
    kind,
    username: 'duke',
    ply: 1,
    fen: '',
    side: 'w',
    played: m,
    best: m,
    line: [m],
    accept: [m.uci],
    label: 'mistake',
    meta: { gameId: 'g', url: '', opponent: 'x', date: '', timeClass: 'blitz', eco: null, opening: null, family: null },
    createdAt,
    srs,
  };
}

describe('schedule', () => {
  it('a new item is due now', () => {
    expect(newSchedule(NOW)).toEqual({ box: 0, due: NOW, seen: 0, correct: 0 });
    expect(isDue(newSchedule(NOW), NOW)).toBe(true);
  });

  it('right answers climb 1, 3, 7, 21 days, then stay at 21', () => {
    let s = newSchedule(NOW);
    const gaps: number[] = [];
    let t = NOW;
    for (let k = 0; k < 6; k++) {
      s = review(s, true, t);
      gaps.push(Math.round((s.due - startOfDay(t)) / 86_400_000));
      t = s.due + 3600_000;
    }
    expect(gaps).toEqual([1, 3, 7, 21, 21, 21]);
    expect(s.box).toBe(4);
    expect(s.seen).toBe(6);
    expect(s.correct).toBe(6);
  });

  it('a wrong answer goes back to box 0, due tomorrow at midnight', () => {
    const s = review(review(review(newSchedule(NOW), true, NOW), true, NOW), false, NOW);
    expect(s).toMatchObject({ box: 0, due: day(1), seen: 3, correct: 2, lastRight: false, lastAt: NOW });
    expect(isDue(s, NOW)).toBe(false);
    expect(isDue(s, day(1) + 1)).toBe(true);
  });

  it('due today means by the end of the calendar day', () => {
    expect(isDue({ ...newSchedule(NOW), due: day(0) + 23 * 3600_000 }, NOW)).toBe(true);
    expect(isDue({ ...newSchedule(NOW), due: day(1) }, NOW)).toBe(false);
    expect(addDays(NOW, 3)).toBe(day(3));
  });

  it('dueText', () => {
    expect(dueText(newSchedule(NOW), NOW)).toBe('due today');
    expect(dueText({ ...newSchedule(NOW), due: day(1) }, NOW)).toBe('tomorrow');
    expect(dueText({ ...newSchedule(NOW), due: day(7) }, NOW)).toBe('in 7 days');
  });
});

describe('sessions', () => {
  const reviewed = (id: string, due: number) => item(id, { box: 1, due, seen: 1, correct: 1 });
  const items = [
    item('new-old', newSchedule(NOW), 'puzzle', NOW - 1000),
    item('new-new', newSchedule(NOW), 'puzzle', NOW),
    reviewed('late', day(-3)),
    reviewed('today', day(0)),
    reviewed('future', day(2)),
    item('drill', newSchedule(NOW), 'opening'),
  ];

  it('orders reviews (earliest first) before new items (newest first)', () => {
    expect(dueItems(items, NOW, 'puzzle').map((i) => i.id)).toEqual(['late', 'today', 'new-new', 'new-old']);
    expect(dueItems(items, NOW).length).toBe(5);
    expect(dueItems(items, NOW, 'opening').map((i) => i.id)).toEqual(['drill']);
  });

  it('takes at most 10 due items of one kind', () => {
    const many = Array.from({ length: 14 }, (_, k) => item(`p${k}`));
    expect(pickSession(many, NOW, 'puzzle')).toHaveLength(10);
    expect(pickSession(many, NOW, 'opening')).toHaveLength(0);
    expect(pickSession(items, NOW, 'puzzle', 2).map((i) => i.id)).toEqual(['late', 'today']);
  });
});

it('practising early leaves the schedule alone unless missed', () => {
  const now = Date.UTC(2026, 0, 10, 12);
  const known = review(newSchedule(now), true, now);
  const early = practise(known, true, now);
  expect(early).toMatchObject({ box: known.box, due: known.due, seen: 2 });
  expect(practise(known, false, now)).toMatchObject({ box: 0, due: addDays(now, 1) });
  // On the day it is due it counts as usual.
  expect(practise(known, true, known.due).box).toBe(2);
});

it('on the day the clocks go forward, tomorrow is not due yet', () => {
  const tz = process.env.TZ;
  try {
    process.env.TZ = 'America/New_York';
    const now = Date.parse('2026-03-08T12:00-04:00');
    const s = review(newSchedule(now), true, now);
    expect(new Date(s.due).getHours()).toBe(0);
    expect(isDue(s, now)).toBe(false);
    expect(dueText(s, now)).toBe('tomorrow');
  } finally {
    if (tz === undefined) delete process.env.TZ;
    else process.env.TZ = tz;
  }
});
