import { addDays, startOfDay } from './train/schedule';

/** Days in a row with at least one puzzle, drill, line or ladder puzzle done. Kept in this browser. */
export interface Streak {
  days: number;
  /** Local midnight of the last day trained (ms). */
  last: number;
}
export const NO_STREAK: Streak = { days: 0, last: 0 };

/** Calendar days between two times (DST-safe). */
const daysApart = (a: number, b: number) => Math.round((startOfDay(b) - startOfDay(a)) / 86_400_000);

export function trained(s: Streak, now: number): Streak {
  if (s.days && daysApart(s.last, now) === 0) return s;
  return { days: currentStreak(s, now) + 1, last: startOfDay(now) };
}

/** Still alive today: trained today or yesterday. */
export function currentStreak(s: Streak, now: number): number {
  return s.days && s.last >= addDays(now, -1) ? s.days : 0;
}

const key = (player: string | null) => `revue:streak:${player ?? 'guest'}`;

export function loadStreak(player: string | null): Streak {
  try {
    const v = JSON.parse(localStorage.getItem(key(player)) ?? 'null') as Partial<Streak> | null;
    return typeof v?.days === 'number' && typeof v.last === 'number' ? { days: v.days, last: v.last } : NO_STREAK;
  } catch {
    return NO_STREAK;
  }
}
export function saveStreak(player: string | null, s: Streak) {
  try {
    localStorage.setItem(key(player), JSON.stringify(s));
  } catch {
    // Storage blocked: the streak lasts for this visit.
  }
}
