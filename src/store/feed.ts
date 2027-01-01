import { create } from 'zustand';
import { NO_PROGRESS, OWN_EVERY, answered, bandOf, loadProgress, nextTarget, pickPuzzle, saveProgress, FIRST_BAND, LAST_BAND, type FeedProgress, type FeedPuzzle } from '../lib/feed/feed';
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
  /** Starts the feed, or goes on with this visit's, and keeps it ahead of the player. */
  fill: () => Promise<void>;
  goTo: (index: number) => void;
  /** Records the first answer to a card. */
  answer: (key: number, solved: boolean) => void;
}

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
  const { cards, progress } = useFeed.getState();
  const at = cards.length;
  if (at % OWN_EVERY === 1) {
    const shown = new Set(cards.flatMap((c) => (c.kind === 'own' ? [c.item.id] : [])));
    const item = dueItems(mine(useTrain.getState().items), trainDeps.now(), 'puzzle').find((i) => !shown.has(i.id));
    if (item) return { key: nextKey++, kind: 'own', item };
  }
  const { rating, tough } = nextTarget(progress, at);
  const used = new Set([...progress.seen, ...cards.flatMap((c) => (c.kind === 'lichess' ? [c.puzzle.id] : []))]);
  const last = cards.findLast((c) => c.kind === 'lichess');
  const after = last?.kind === 'lichess' ? last.puzzle.motif : null;
  // The player's band, then the ones around it once that is used up.
  const home = bandOf(rating);
  for (let d = 0; d <= LAST_BAND - FIRST_BAND; d += 100) {
    for (const b of d ? [home - d, home + d] : [home]) {
      if (b < FIRST_BAND || b > LAST_BAND) continue;
      const puzzle = pickPuzzle(await band(b), rating, used, after, feedDeps.random);
      if (puzzle) return { key: nextKey++, kind: 'lichess', puzzle, tough };
    }
  }
  return null;
}

export const useFeed = create<FeedState>((set, get) => ({
  player: null,
  cards: [],
  results: {},
  index: 0,
  progress: NO_PROGRESS,
  error: false,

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
          const of = get().player;
          const card = await nextCard();
          if (!card) break;
          // The player may have changed while it loaded.
          if (get().player === of) set((s) => ({ cards: [...s.cards, card], error: false }));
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
    if (index === get().index || index < 0 || index >= get().cards.length) return;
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
