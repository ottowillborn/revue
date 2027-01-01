import { startOfDay } from './train/schedule';

/** Days in a row with at least one puzzle, drill, line or ladder puzzle done. Kept in this browser. */
export interface Streak {
  days: number;
  /** Local midnight of the last day trained (ms). */
  last: number;
  /** That calendar day, whatever the time zone is now. Missing on streaks saved before it existed. */
  day?: number;
}
export const NO_STREAK: Streak = { days: 0, last: 0 };

/** The local calendar day as a number, one more each day. */
function dayNumber(t: number): number {
  const d = new Date(t);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
}
/** Calendar days since the last one trained; below 0 just after flying west over midnight. */
const daysSince = (s: Streak, now: number) => dayNumber(now) - (s.day ?? dayNumber(s.last));

export const trainedToday = (s: Streak, now: number) => s.days > 0 && daysSince(s, now) <= 0;

export function trained(s: Streak, now: number): Streak {
  if (trainedToday(s, now)) return s;
  return { days: currentStreak(s, now) + 1, last: startOfDay(now), day: dayNumber(now) };
}

/** Still alive today: trained today or yesterday. */
export function currentStreak(s: Streak, now: number): number {
  return s.days && daysSince(s, now) <= 1 ? s.days : 0;
}

export const streakKey = (player: string | null) => `revue:streak:${player ?? 'guest'}`;

export function loadStreak(player: string | null): Streak {
  try {
    const v = JSON.parse(localStorage.getItem(streakKey(player)) ?? 'null') as Partial<Streak> | null;
    return typeof v?.days === 'number' && typeof v.last === 'number' ? { days: v.days, last: v.last, ...(typeof v.day === 'number' ? { day: v.day } : {}) } : NO_STREAK;
  } catch {
    return NO_STREAK;
  }
}
export function saveStreak(player: string | null, s: Streak) {
  try {
    localStorage.setItem(streakKey(player), JSON.stringify(s));
  } catch {
    // Storage blocked: the streak lasts for this visit.
  }
}
