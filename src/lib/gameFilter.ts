import type { Outcome, RecentGame } from './chesscom';
import type { GameStat } from './stats';
import type { Side } from './types';

/** Filtering of the games list and the stats, and sorting of the list. Everything is from the listed player's side. */
export interface GameFilter {
  outcome: 'all' | Outcome;
  timeClass: string;
  color: 'all' | Side;
  /** Played within this many days. */
  days: 'all' | '7' | '30' | '90';
  accuracy: 'all' | 'high' | 'mid' | 'low';
  flagged: 'all' | 'yes';
}
export type GameSort = 'newest' | 'oldest' | 'accuracy-high' | 'accuracy-low' | 'opponent-high' | 'opponent-low';

export const NO_FILTER: GameFilter = { outcome: 'all', timeClass: 'all', color: 'all', days: 'all', accuracy: 'all', flagged: 'all' };

interface Entry {
  info: Pick<RecentGame, 'id' | 'endTime' | 'timeClass' | 'userColor' | 'outcome'> & Record<'white' | 'black', { rating: number }>;
  accuracy: Record<Side, number | null> | null;
}

/** Rounded as it's shown, so a game reading 80.0 counts as 80. */
const shownAccuracy = (a: number | null | undefined) => (a == null ? null : Math.round(a * 10) / 10);
/** Null until analyzed. */
const accuracyOf = (e: Entry) => shownAccuracy(e.accuracy?.[e.info.userColor]);
const opponentRating = (e: Entry) => (e.info.userColor === 'w' ? e.info.black : e.info.white).rating || null;

function accuracyFits(a: number | null, band: GameFilter['accuracy']): boolean {
  if (band === 'all') return true;
  if (a === null) return false;
  return band === 'high' ? a >= 80 : band === 'mid' ? a >= 60 && a < 80 : a < 60;
}

export const activeFilters = (f: GameFilter) => Object.values(f).filter((v) => v !== 'all').length;

interface Facts {
  outcome: Outcome;
  timeClass: string;
  color: Side;
  /** ms */
  playedAt: number;
  accuracy: number | null;
  flagged: boolean;
}

const NONE: ReadonlySet<string> = new Set();

function matches(g: Facts, f: GameFilter, now: number): boolean {
  return (
    (f.outcome === 'all' || g.outcome === f.outcome) &&
    (f.timeClass === 'all' || g.timeClass === f.timeClass) &&
    (f.color === 'all' || g.color === f.color) &&
    (f.days === 'all' || g.playedAt >= now - Number(f.days) * 86_400_000) &&
    accuracyFits(g.accuracy, f.accuracy) &&
    (f.flagged === 'all' || g.flagged)
  );
}

/** The saved stats rows the filter keeps. `now` in ms; `flagged`: ids of flagged games. */
export function filterStats(stats: readonly GameStat[], f: GameFilter, now: number, flagged = NONE): GameStat[] {
  return stats.filter((s) => matches({ ...s, playedAt: Date.parse(s.playedAt), accuracy: shownAccuracy(s.accuracy), flagged: flagged.has(s.gameId) }, f, now));
}

/** `now` in ms; `flagged`: ids of flagged games. Games missing the sorted value go last, in either direction; ties keep the newest first. */
export function filterGames<T extends Entry>(entries: readonly T[], f: GameFilter, sort: GameSort, now: number, flagged = NONE): T[] {
  const out = entries.filter((e) =>
    matches({ ...e.info, color: e.info.userColor, playedAt: e.info.endTime * 1000, accuracy: accuracyOf(e), flagged: flagged.has(e.info.id) }, f, now),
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
