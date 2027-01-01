import type { Schedule, TrainItem, TrainKind } from './types';

/**
 * Leitner boxes. A right answer moves the item up a box and schedules it
 * 1, 3, 7, then 21 days out (the top box repeats every 21 days). A wrong
 * answer (or showing the solution) sends it back to box 0, due tomorrow.
 * Due dates fall on local midnight so "due today" means the calendar day.
 */
export const INTERVAL_DAYS = [1, 3, 7, 21] as const;
export const TOP_BOX = INTERVAL_DAYS.length;
export const SESSION_SIZE = 10;

const DAY = 86_400_000;

/** Local midnight at the start of `now`'s day. */
export function startOfDay(now: number): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Local midnight `days` calendar days after `now`'s day (DST-safe). */
export function addDays(now: number, days: number): number {
  const d = new Date(startOfDay(now));
  d.setDate(d.getDate() + days);
  return d.getTime();
}

/** A fresh item is due right away. */
export function newSchedule(now: number): Schedule {
  return { box: 0, due: now, seen: 0, correct: 0 };
}

export function review(s: Schedule, right: boolean, now: number): Schedule {
  const box = right ? Math.min(s.box + 1, TOP_BOX) : 0;
  const days = right ? INTERVAL_DAYS[box - 1]! : 1;
  return {
    box,
    due: addDays(now, days),
    seen: s.seen + 1,
    correct: s.correct + (right ? 1 : 0),
    lastAt: now,
    lastRight: right,
  };
}

/**
 * As `review`, but playing an item again before it is due doesn't push it
 * further out: only a miss changes its schedule.
 */
export function practise(s: Schedule, right: boolean, now: number): Schedule {
  return right && !isDue(s, now) ? { ...s, seen: s.seen + 1, correct: s.correct + 1, lastAt: now, lastRight: true } : review(s, right, now);
}

/** Due by the end of today. */
export function isDue(s: Schedule, now: number): boolean {
  return s.due < addDays(now, 1);
}

export function dueItems(items: readonly TrainItem[], now: number, kind?: TrainKind): TrainItem[] {
  const end = addDays(now, 1);
  return items
    .filter((i) => (!kind || i.kind === kind) && i.srs.due < end)
    .sort((a, b) => {
      // Reviews before new items, earliest due first; newest new items first.
      const an = a.srs.seen === 0;
      const bn = b.srs.seen === 0;
      if (an !== bn) return an ? 1 : -1;
      if (an) return b.createdAt - a.createdAt;
      return a.srs.due - b.srs.due || a.srs.box - b.srs.box;
    });
}

/** The copy whose schedule was answered last: another tab may have trained the item since this one read it. */
export const withLatestSchedule = (item: TrainItem, other: TrainItem | undefined): TrainItem =>
  other && (other.srs.lastAt ?? 0) > (item.srs.lastAt ?? 0) ? { ...item, srs: other.srs, createdAt: other.createdAt } : item;

/** The items for one session: up to SESSION_SIZE due ones. */
export function pickSession(items: readonly TrainItem[], now: number, kind: TrainKind, size = SESSION_SIZE): TrainItem[] {
  return dueItems(items, now, kind).slice(0, size);
}

/** "today", "tomorrow", "in 3 days". */
export function dueText(s: Schedule, now: number): string {
  if (isDue(s, now)) return 'due today';
  const days = Math.round((startOfDay(s.due) - startOfDay(now)) / DAY);
  return days === 1 ? 'tomorrow' : `in ${days} days`;
}
