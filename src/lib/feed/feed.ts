import type { LadderPuzzle } from '../ladder/types';

/** A puzzle from src/data/feed (see scripts/build-feed.mjs). */
export interface FeedPuzzle extends LadderPuzzle {
  /** Lichess theme, e.g. "fork". */
  motif: string;
}

/** What the feed remembers about a player. Kept in this browser. */
export interface FeedProgress {
  /** Hidden rating that picks the difficulty. */
  rating: number;
  /** Puzzles answered. */
  played: number;
  solved: number;
  /** Solved in a row, now and at best. */
  combo: number;
  best: number;
  /** Missed in a row. */
  misses: number;
  /** Lichess puzzles answered lately, oldest first: not shown again. */
  seen: string[];
}

export const START_RATING = 1000;
export const NO_PROGRESS: FeedProgress = { rating: START_RATING, played: 0, solved: 0, combo: 0, best: 0, misses: 0, seen: [] };

/** Rating of the easiest and of the hardest file of puzzles, each 100 points wide. */
export const FIRST_BAND = 500;
export const LAST_BAND = 2400;
const SEEN_MAX = 4000;

/** Puzzles this far below the player are solved about 78% of the time. */
const EASIER = 220;
/** After this many misses in a row comes an easy one. */
const MISSES_FOR_EASY = 2;
const EASY = 250;
/** Every so often a hard one, marked as such. */
const TOUGH_EVERY = 12;
const TOUGH = 250;
/** One puzzle in this many is an own mistake, while any are due. */
export const OWN_EVERY = 3;

export const MILESTONES: ReadonlySet<number> = new Set([5, 10, 25, 50, 100]);

const clampRating = (r: number) => Math.max(FIRST_BAND, Math.min(LAST_BAND + 100, r));

/** The rating of the next Lichess puzzle. `position`: how many came before it in this visit. */
export function nextTarget(p: Pick<FeedProgress, 'rating' | 'misses'>, position: number): { rating: number; tough: boolean } {
  if (p.misses >= MISSES_FOR_EASY) return { rating: clampRating(p.rating - EASIER - EASY), tough: false };
  const tough = position > 0 && position % TOUGH_EVERY === 0;
  return { rating: clampRating(p.rating + (tough ? TOUGH - EASIER : -EASIER)), tough };
}

/** The file holding puzzles of this rating. */
export const bandOf = (rating: number) => Math.max(FIRST_BAND, Math.min(LAST_BAND, Math.floor(rating / 100) * 100));

/** Elo, moving faster in the first puzzles. */
export function rate(rating: number, puzzle: number, solved: boolean, played: number): number {
  const expected = 1 / (1 + 10 ** ((puzzle - rating) / 400));
  const k = played < 20 ? 80 : 32;
  return Math.round(clampRating(rating + k * ((solved ? 1 : 0) - expected)));
}

/** Progress after one answer. `puzzle`: the Lichess puzzle answered; null for an own mistake, which has no rating. */
export function answered(p: FeedProgress, solved: boolean, puzzle: Pick<FeedPuzzle, 'id' | 'rating'> | null): FeedProgress {
  const combo = solved ? p.combo + 1 : 0;
  return {
    rating: puzzle ? rate(p.rating, puzzle.rating, solved, p.played) : p.rating,
    played: p.played + 1,
    solved: p.solved + (solved ? 1 : 0),
    combo,
    best: Math.max(p.best, combo),
    misses: solved ? 0 : p.misses + 1,
    seen: puzzle ? [...p.seen.filter((id) => id !== puzzle.id), puzzle.id].slice(-SEEN_MAX) : p.seen,
  };
}

/**
 * The puzzle nearest `target` that isn't in `used`, picked among the closest few
 * so that two players don't get the same feed. A different motif than `after`'s when there is one.
 */
export function pickPuzzle(puzzles: readonly FeedPuzzle[], target: number, used: ReadonlySet<string>, after: string | null, random: () => number): FeedPuzzle | null {
  const near = puzzles
    .filter((p) => !used.has(p.id))
    .sort((a, b) => Math.abs(a.rating - target) - Math.abs(b.rating - target))
    .slice(0, 30);
  const varied = near.filter((p) => p.motif !== after);
  const from = varied.length ? varied : near;
  return from[Math.floor(random() * from.length)] ?? null;
}

export const feedKey = (player: string | null) => `revue:feed:${player ?? 'guest'}`;

export function loadProgress(player: string | null): FeedProgress {
  try {
    const v = JSON.parse(localStorage.getItem(feedKey(player)) ?? 'null') as Partial<FeedProgress> | null;
    if (!v) return NO_PROGRESS;
    const num = (k: 'rating' | 'played' | 'solved' | 'combo' | 'best' | 'misses') => (Number.isFinite(v[k]) ? (v[k] as number) : NO_PROGRESS[k]);
    return {
      rating: clampRating(num('rating')),
      played: num('played'),
      solved: num('solved'),
      combo: num('combo'),
      best: num('best'),
      misses: num('misses'),
      seen: Array.isArray(v.seen) ? v.seen.filter((s) => typeof s === 'string') : [],
    };
  } catch {
    return NO_PROGRESS;
  }
}

export function saveProgress(player: string | null, p: FeedProgress) {
  try {
    localStorage.setItem(feedKey(player), JSON.stringify(p));
  } catch {
    // Storage blocked: it lasts for this visit.
  }
}

/** "3 weeks ago", from an ISO date. Empty when there is none. */
export function ago(iso: string, now: number): string {
  const days = Math.floor((now - Date.parse(iso)) / 86_400_000);
  if (!Number.isFinite(days) || Date.parse(iso) <= 0) return '';
  if (days < 1) return 'today';
  if (days === 1) return 'yesterday';
  const [n, unit] = days < 14 ? [days, 'day'] : days < 60 ? [Math.floor(days / 7), 'week'] : days < 730 ? [Math.floor(days / 30.4), 'month'] : [Math.floor(days / 365), 'year'];
  return `${n} ${unit}${n === 1 ? '' : 's'} ago`;
}
