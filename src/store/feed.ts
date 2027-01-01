import { create } from 'zustand';
import { NO_PROGRESS, OWN_EVERY, answered, bandOf, loadProgress, nextTarget, pickPuzzle, saveProgress, FIRST_BAND, LAST_BAND, type FeedProgress, type FeedPuzzle } from '../lib/feed/feed';
import { SHIFT, fits, loadFilter, saveFilter, type FeedFilter } from '../lib/feed/filter';
import { dueItems } from '../lib/train/schedule';
import type { TrainItem } from '../lib/train/types';
import { useAccount } from './account';
import { useRecent } from './recent';
import { mine, trainDeps, trainPlayer, useTrain } from './train';

/**
 * The puzzle feed: an endless list of cards, Lichess puzzles near the player's
 * level with their own due mistakes mixed in. Cards are added as the player
 * nears the end. Lasts for the visit; only the progress is saved.
 */

export type FeedCard = { key: number } & ({ kind: 'lichess'; puzzle: FeedPuzzle; tough: boolean } | { kind: 'own'; item: TrainItem });

interface FeedState {
  player: string | null;
  cards: FeedCard[];
  /** First answer to each card, by its key. Cards swiped past have none. */
  results: Record<number, boolean>;
  /** The card on screen. */
  index: number;
  progress: FeedProgress;
  error: boolean;
  filter: FeedFilter;
  /** There is nothing left to add that fits the filter. */
  ended: boolean;
  /** Starts the feed of that filter. */
  setFilter: (filter: FeedFilter) => void;
  /** Starts the feed, or goes on with this visit's, and keeps it ahead of the player. */
  fill: () => Promise<void>;
  goTo: (index: number) => void;
  /** Records the first answer to a card. */
  answer: (key: number, solved: boolean) => void;
}

/** Of a kind of puzzle, this many to choose from are enough not to look further from the player's level. */
const CHOICE = 8;

/** Cards ready after the one on screen. Few, so the difficulty follows the last answers. */
const AHEAD = 2;

const files = import.meta.glob<{ puzzles: [string, string, string, number, string][] }>('../data/feed/*.json', { import: 'default' });

/** Overridable for tests. */
export const feedDeps = {
  random: () => Math.random(),
  async band(rating: number): Promise<FeedPuzzle[]> {
    const { puzzles } = await files[`../data/feed/${rating}.json`]!();
    return puzzles.map(([id, fen, moves, r, motif]) => ({ id, fen, moves: moves.split(' '), rating: r, motif }));
  },
};

const bands = new Map<number, Promise<FeedPuzzle[]>>();
function band(rating: number): Promise<FeedPuzzle[]> {
  let b = bands.get(rating);
  if (!b) {
    b = feedDeps.band(rating);
    b.catch(() => bands.delete(rating));
    bands.set(rating, b);
  }
  return b;
}

const player = () => trainPlayer(useAccount.getState(), useRecent.getState());

let nextKey = 0;
let filling: Promise<void> | null = null;

async function nextCard(): Promise<FeedCard | null> {
  const { cards, progress, filter } = useFeed.getState();
  const { show } = filter;
  const at = cards.length;
  if (show === 'own' || (show === 'mixed' && at % OWN_EVERY === 1)) {
    const shown = new Set(cards.flatMap((c) => (c.kind === 'own' ? [c.item.id] : [])));
    const items = mine(useTrain.getState().items).filter((i) => i.kind === 'puzzle' && !shown.has(i.id));
    const item =
      dueItems(items, trainDeps.now())[0] ??
      // Asked for: then the ones not due yet, soonest first.
      (show === 'own' ? items.sort((a, b) => a.srs.due - b.srs.due)[0] : undefined);
    if (item) return { key: nextKey++, kind: 'own', item };
    if (show === 'own') return null;
  }
  const { rating, tough } = nextTarget({ ...progress, rating: progress.rating + SHIFT[filter.level] }, at);
  const used = new Set([...progress.seen, ...cards.flatMap((c) => (c.kind === 'lichess' ? [c.puzzle.id] : []))]);
  const last = cards.findLast((c) => c.kind === 'lichess');
  const after = last?.kind === 'lichess' ? last.puzzle.motif : null;
  // The player's band, then the ones around it once that is used up.
  const home = bandOf(rating);
  const enough = fits({ motif: '' }, show) ? 1 : CHOICE;
  const found: FeedPuzzle[] = [];
  for (let d = 0; d <= LAST_BAND - FIRST_BAND; d += 100) {
    for (const b of d ? [home - d, home + d] : [home]) {
      if (b < FIRST_BAND || b > LAST_BAND) continue;
      found.push(...(await band(b)).filter((p) => fits(p, show) && !used.has(p.id)));
    }
    if (found.length >= enough) break;
  }
  // Few of a kind: the nearest ones, or a narrow choice would jump about in difficulty.
  const puzzle = pickPuzzle(enough > 1 ? found.sort((a, b) => Math.abs(a.rating - rating) - Math.abs(b.rating - rating)).slice(0, CHOICE) : found, rating, used, after, feedDeps.random);
  return puzzle && { key: nextKey++, kind: 'lichess', puzzle, tough };
}

export const useFeed = create<FeedState>((set, get) => ({
  player: null,
  cards: [],
  results: {},
  index: 0,
  progress: NO_PROGRESS,
  error: false,
  filter: loadFilter(),
  ended: false,

  setFilter(filter) {
    const now = get().filter;
    if (filter.show === now.show && filter.level === now.level) return;
    saveFilter(filter);
    set({ filter, cards: [], results: {}, index: 0, error: false, ended: false });
    void get().fill();
  },

  fill() {
    const p = player();
    if (p !== get().player || !get().cards.length) {
      // Someone else's mistakes and level don't carry over.
      set({ player: p, cards: [], results: {}, index: 0, progress: loadProgress(p) });
    }
    filling ??= (async () => {
      try {
        await useTrain.getState().load();
        while (get().cards.length <= get().index + AHEAD) {
          const of = get();
          const card = await nextCard();
          // The player or the filter may have changed while it loaded.
          if (get().player !== of.player || get().filter !== of.filter) continue;
          set((s) => ({ cards: card ? [...s.cards, card] : s.cards, error: false, ended: !card }));
          if (!card) break;
        }
      } catch {
        set({ error: true });
      } finally {
        filling = null;
      }
    })();
    return filling;
  },

  goTo(index) {
    if (index === get().index || index < 0 || index >= get().cards.length + (get().ended ? 1 : 0)) return;
    set({ index });
    void get().fill();
  },

  answer(key, solved) {
    const { cards, results, progress, player: p } = get();
    const card = cards.find((c) => c.key === key);
    if (!card || key in results) return;
    const next = answered(progress, solved, card.kind === 'lichess' ? card.puzzle : null);
    set({ results: { ...results, [key]: solved }, progress: next });
    saveProgress(p, next);
    if (card.kind === 'own') useTrain.getState().record(card.item.id, solved);
  },
}));
