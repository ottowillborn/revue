import { CAUSE_TEXT, type Cause } from '../review/causes';
import type { TrainItem } from './types';

/** Games a kind of mistake must show up in before it is called a habit. */
export const HABIT_MIN_GAMES = 3;

export interface Habit {
  cause: Cause;
  /** The mistakes, newest first. */
  items: TrainItem[];
  /** Different games they come from. */
  games: number;
}

/** Kinds of mistake that keep coming back, the most widespread first. */
export function habits(items: readonly TrainItem[], minGames = HABIT_MIN_GAMES): Habit[] {
  const by = new Map<Cause, TrainItem[]>();
  for (const i of items) if (i.cause) by.set(i.cause, [...(by.get(i.cause) ?? []), i]);
  return [...by]
    .map(([cause, own]) => ({
      cause,
      items: own.sort((a, b) => b.meta.date.localeCompare(a.meta.date) || a.ply - b.ply),
      games: new Set(own.map((i) => i.meta.gameId)).size,
    }))
    .filter((h) => h.games >= minGames)
    .sort((a, b) => b.games - a.games || b.items.length - a.items.length);
}

export const habitCount = (h: Habit) => {
  const n = h.items.length;
  return `${n} time${n === 1 ? '' : 's'} in ${h.games} game${h.games === 1 ? '' : 's'}`;
};

/** "You left a piece where it could be taken 9 times in 6 games." */
export const habitSentence = (h: Habit) => `You ${CAUSE_TEXT[h.cause].habit} ${habitCount(h)}.`;
