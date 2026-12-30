import type { Outcome, RecentGame } from './chesscom';
import type { Side } from './types';

/** Filtering and sorting of the recent games list. Everything is from the listed player's side. */
export interface GameFilter {
  outcome: 'all' | Outcome;
  timeClass: string;
  color: 'all' | Side;
  /** Played within this many days. */
  days: 'all' | '7' | '30' | '90';
  accuracy: 'all' | 'high' | 'mid' | 'low';
}
export type GameSort = 'newest' | 'oldest' | 'accuracy-high' | 'accuracy-low' | 'opponent-high' | 'opponent-low';

export const NO_FILTER: GameFilter = { outcome: 'all', timeClass: 'all', color: 'all', days: 'all', accuracy: 'all' };

interface Entry {
  info: Pick<RecentGame, 'endTime' | 'timeClass' | 'userColor' | 'outcome'> & Record<'white' | 'black', { rating: number }>;
  accuracy: Record<Side, number | null> | null;
}

/** Rounded as the list shows it, so a game reading 80.0 counts as 80. Null until analyzed. */
function accuracyOf(e: Entry): number | null {
  const a = e.accuracy?.[e.info.userColor];
  return a == null ? null : Math.round(a * 10) / 10;
}
const opponentRating = (e: Entry) => (e.info.userColor === 'w' ? e.info.black : e.info.white).rating || null;

function accuracyFits(a: number | null, band: GameFilter['accuracy']): boolean {
  if (band === 'all') return true;
  if (a === null) return false;
  return band === 'high' ? a >= 80 : band === 'mid' ? a >= 60 && a < 80 : a < 60;
}

export const activeFilters = (f: GameFilter) => Object.values(f).filter((v) => v !== 'all').length;

/** `now` in ms. Games missing the sorted value go last, in either direction; ties keep the newest first. */
export function filterGames<T extends Entry>(entries: readonly T[], f: GameFilter, sort: GameSort, now: number): T[] {
  const since = f.days === 'all' ? null : now / 1000 - Number(f.days) * 86_400;
  const out = entries.filter(
    (e) =>
      (f.outcome === 'all' || e.info.outcome === f.outcome) &&
      (f.timeClass === 'all' || e.info.timeClass === f.timeClass) &&
      (f.color === 'all' || e.info.userColor === f.color) &&
      (since === null || e.info.endTime >= since) &&
      accuracyFits(accuracyOf(e), f.accuracy),
  );
  const value: (e: T) => number | null = sort.startsWith('accuracy')
    ? accuracyOf
    : sort.startsWith('opponent')
      ? opponentRating
      : (e) => e.info.endTime || null;
  const dir = sort === 'oldest' || sort.endsWith('-low') ? 1 : -1;
  return out.sort((a, b) => {
    const [x, y] = [value(a), value(b)];
    if (x === null || y === null) return x === y ? b.info.endTime - a.info.endTime : x === null ? 1 : -1;
    return (x - y) * dir || b.info.endTime - a.info.endTime;
  });
}
