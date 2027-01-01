import { create } from 'zustand';
import type { Game } from '../lib/types';
import type { RecentGame } from '../lib/chesscom';
import type { Review } from '../lib/review/review';
import { EMPTY_BOOK, loadOpeningBook, type OpeningBook } from '../lib/review/book';
import { extractOpeningDrill, extractPuzzles, isTrainable, mergeItem } from '../lib/train/extract';
import { pickSession, practise as reschedule, withLatestSchedule } from '../lib/train/schedule';
import { loadItems, saveItems } from '../lib/train/db';
import { onGameReviewed } from '../lib/train/feed';
import { ofTheme, type Theme } from '../lib/train/themes';
import type { TrainItem, TrainKind } from '../lib/train/types';
import { useAccount } from './account';
import { useRecent } from './recent';
import { useReview } from './review';
import { useGame } from './game';

/**
 * Train: puzzles from the player's mistakes and an opening drill, both on
 * Leitner-box spaced repetition. Items are extracted when a listed game's
 * quick pass finishes and again when its full review completes, and are kept
 * in IndexedDB in this browser only.
 */

export interface TrainSession {
  kind: TrainKind;
  /** The kind of puzzle being trained; absent when mixed. */
  theme?: Theme;
  ids: string[];
  index: number;
  /** First-attempt result per item; null until answered. */
  results: (boolean | null)[];
}

interface TrainState {
  /** Items to train; ones that were hard to find are stored but left out. */
  items: TrainItem[];
  loaded: boolean;
  session: TrainSession | null;
  load: () => Promise<void>;
  /** Extracts and stores the items of one analyzed game. */
  ingest: (info: RecentGame, username: string, game: Game, review: Review, book?: OpeningBook) => Promise<void>;
  /** Starts a session of due items of `kind` (and `theme`), or of exactly `ids`. Returns false when there is nothing to train. */
  start: (kind: TrainKind, opts?: { ids?: string[]; theme?: Theme }) => boolean;
  /** Records the current item's result (only the first answer counts) and reschedules it. */
  answer: (right: boolean) => void;
  /** Reschedules an item answered outside a session. */
  record: (id: string, right: boolean) => void;
  next: () => void;
  end: () => void;
}

/** Overridable for tests. */
export const trainDeps = {
  now: () => Date.now(),
  book: (): Promise<OpeningBook> => loadOpeningBook(),
  save: saveItems,
  load: loadItems,
};

/** The player whose items Train shows: the linked account, else the last listed player. */
export function trainPlayer(a: { status: string; chesscom: string | null }, r: { listedFor: string | null; username: string }): string | null {
  if (a.status === 'signedIn' && a.chesscom) return a.chesscom.toLowerCase();
  const name = r.listedFor ?? r.username;
  return name ? name.toLowerCase() : null;
}

export function useTrainPlayer(): string | null {
  const status = useAccount((s) => s.status);
  const chesscom = useAccount((s) => s.chesscom);
  const listedFor = useRecent((s) => s.listedFor);
  const username = useRecent((s) => s.username);
  return trainPlayer({ status, chesscom }, { listedFor, username });
}

let loading: Promise<void> | null = null;

/** Stored items that aren't trained because the answer was hard to find. */
let hidden: TrainItem[] = [];

/** The items to show out of `all`; the rest are set aside. An item in the running session stays until it ends. */
function shown(all: Iterable<TrainItem>, session: TrainSession | null): TrainItem[] {
  const keep = (i: TrainItem) => isTrainable(i) || !!session?.ids.includes(i.id);
  const list = [...all];
  hidden = list.filter((i) => !keep(i));
  return list.filter(keep);
}

export const useTrain = create<TrainState>((set, get) => ({
  items: [],
  loaded: false,
  session: null,

  load() {
    loading ??= trainDeps.load().then((stored) => {
      const byId = new Map(stored.map((i) => [i.id, i]));
      for (const i of get().items) byId.set(i.id, mergeItem(byId.get(i.id), i));
      set({ items: shown(byId.values(), get().session), loaded: true });
    });
    return loading;
  },

  async ingest(info, username, game, review, book) {
    await get().load();
    const now = trainDeps.now();
    const fresh = extractPuzzles(info, username, game, review, now);
    let b = book && book !== EMPTY_BOOK ? book : null;
    if (!b) b = await trainDeps.book().catch(() => null);
    const drill = b ? extractOpeningDrill(info, username, game, review, b, now) : null;
    if (drill) fresh.push(drill);
    if (!fresh.length) return;
    const byId = new Map([...get().items, ...hidden].map((i) => [i.id, i]));
    const merged = fresh.map((f) => mergeItem(byId.get(f.id), f));
    for (const m of merged) byId.set(m.id, m);
    set({ items: shown(byId.values(), get().session) });
    await trainDeps.save(merged);
  },

  start(kind, { ids, theme } = {}) {
    const items = get().items;
    const pool = () => (theme ? ofTheme(mine(items), theme) : mine(items));
    const chosen = ids ? ids.filter((id) => items.some((i) => i.id === id)) : pickSession(pool(), trainDeps.now(), kind).map((i) => i.id);
    if (!chosen.length) return false;
    set({ session: { kind, ...(theme ? { theme } : {}), ids: chosen, index: 0, results: chosen.map(() => null) } });
    return true;
  },

  answer(right) {
    const s = get().session;
    if (!s || s.index >= s.ids.length || s.results[s.index] !== null) return;
    const id = s.ids[s.index]!;
    const results = s.results.slice();
    results[s.index] = right;
    set({ session: { ...s, results } });
    get().record(id, right);
  },

  record(id, right) {
    const item = get().items.find((i) => i.id === id);
    if (!item) return;
    const updated = { ...item, srs: reschedule(item.srs, right, trainDeps.now()) };
    set((s) => ({ items: s.items.map((i) => (i.id === id ? updated : i)) }));
    void trainDeps.save([updated]);
  },

  next() {
    const s = get().session;
    if (s && s.index < s.ids.length) set({ session: { ...s, index: s.index + 1 } });
  },

  end() {
    set({ session: null, items: shown([...get().items, ...hidden], null) });
  },
}));

/** The current player's items. */
export function mine(items: readonly TrainItem[]): TrainItem[] {
  const player = trainPlayer(useAccount.getState(), useRecent.getState());
  return player ? items.filter((i) => i.username === player) : [];
}

// ---------------------------------------------------------------------------
// Feeds: the quick pass, and full reviews of listed games.

onGameReviewed((info, username, game, review) => void useTrain.getState().ingest(info, username, game, review));

const ingestedFull = new Set<string>();
useReview.subscribe((s) => {
  const review = s.review;
  const game = useGame.getState().game;
  if (!review?.complete || !game || ingestedFull.has(game.key) || s.book === EMPTY_BOOK) return;
  const { entries, listedFor } = useRecent.getState();
  const entry = entries.find((e) => e.game?.key === game.key);
  if (!entry || !listedFor) return;
  ingestedFull.add(game.key);
  void useTrain.getState().ingest(entry.info, listedFor, game, review, s.book);
});

/** Takes over schedules answered in another tab. */
export async function refreshSchedules() {
  const stored = new Map((await trainDeps.load()).map((i) => [i.id, i]));
  const latest = (i: TrainItem) => withLatestSchedule(i, stored.get(i.id));
  hidden = hidden.map(latest);
  const { items } = useTrain.getState();
  const next = items.map(latest);
  if (next.some((i, k) => i !== items[k])) useTrain.setState({ items: next });
}

if (typeof indexedDB !== 'undefined') {
  void useTrain.getState().load();
  if (typeof document !== 'undefined')
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && useTrain.getState().loaded) void refreshSchedules();
    });
}
