import { create } from 'zustand';
import { ChessComError, fetchMonth, fetchMonths, normalizeUsername } from '../lib/chesscom';
import { clearPlayer, loadEngine, loadIndex, loadMonth, monthKey, saveMonth, type StoredIndex } from '../lib/history/db';
import { indexMonth } from '../lib/history/indexer';
import { MOMENTS_VERSION, type IndexedGame, type Moment } from '../lib/moments/types';
import { FILTER_KEYS, parseQuery, type Filters, type Query, type Sort } from '../lib/moments/query';
import { useAccount } from './account';
import { useGame } from './game';
import { openInfo } from './recent';

/**
 * Finding a game by what happened in it. A player's whole history is read once,
 * newest month first, and indexed in this browser; later visits only read what
 * is new. What has been read can be searched while the rest comes in.
 */

interface SearchState {
  player: string | null;
  status: 'idle' | 'reading' | 'ready' | 'error';
  error: string | null;
  /** Months read, of all there are. */
  done: number;
  total: number;
  games: IndexedGame[];
  /** Moments of the analyzed games, by game id. */
  engine: ReadonlyMap<string, Moment[]>;
  /** The text as typed, and as last searched for. */
  text: string;
  asked: string;
  query: Query | null;
  /** Parts of the query were changed by hand: it no longer follows the text. */
  edited: boolean;
  /** Set with the controls. They stay for the next search, unless its text says otherwise. */
  filters: Filters;
  sort: Sort;
  opening: string | null;
  openError: string | null;
  /** Reads the player's history, or goes on with it. */
  load: (player: string) => Promise<void>;
  /** Searches for `text`. */
  ask: (text: string) => void;
  setQuery: (query: Query) => void;
  /** Sets a filter, or with undefined takes it out, also when it was typed. */
  setFilter: (change: Filters) => void;
  clearFilters: () => void;
  setSort: (sort: Sort) => void;
  /** Opens a game found, at `ply`. */
  open: (game: IndexedGame, ply: number) => Promise<void>;
  /** Forgets the player's saved games. */
  clear: () => Promise<void>;
}

/** Overridable for tests. */
export const searchDeps = { months: fetchMonths, month: fetchMonth, index: indexMonth, now: () => Date.now() };

/** Archives of a month can still change for a while after it ends. */
const SETTLED_MS = 2 * 86_400_000;
const monthOver = (month: string, now: number) => {
  const [y, m] = month.split('/').map(Number);
  return now > Date.UTC(y!, m!, 1) + SETTLED_MS;
};

/** Coming back from a game soon after doesn't ask Chess.com again. */
const RECHECK_MS = 60_000;

let abort: AbortController | null = null;
let readAt = 0;

export const useSearch = create<SearchState>((set, get) => ({
  player: null,
  status: 'idle',
  error: null,
  done: 0,
  total: 0,
  games: [],
  engine: new Map(),
  text: '',
  asked: '',
  query: null,
  edited: false,
  filters: {},
  sort: 'newest',
  opening: null,
  openError: null,

  async load(username) {
    const player = normalizeUsername(username);
    if (get().player === player && (get().status === 'reading' || (get().status === 'ready' && searchDeps.now() - readAt < RECHECK_MS))) return;
    abort?.abort();
    const mine = (abort = new AbortController());
    const live = () => abort === mine;
    const same = get().player === player;
    set({ player, status: 'reading', error: null, done: 0, total: 0, openError: null, ...(same ? {} : { games: [], engine: new Map() }) });

    const [saved, analyzed] = await Promise.all([loadIndex(player), loadEngine(player)]);
    if (!live()) return;
    const months = new Map<string, StoredIndex>(saved.filter((s) => s.version === MOMENTS_VERSION).map((s) => [s.month, s]));
    /** Months whose games are here, but were indexed by earlier rules. */
    const outdated = new Set(saved.filter((s) => s.version !== MOMENTS_VERSION && s.complete).map((s) => s.month));
    const show = () => {
      const games = [...months.values()].flatMap((m) => m.games);
      const { asked, query, edited } = get();
      // Opponents and openings are recognised by the games read so far.
      set({ games, ...(query && !edited ? { query: parseQuery(asked, games, searchDeps.now()) } : {}) });
    };
    set({ engine: new Map(analyzed.filter((a) => a.version === MOMENTS_VERSION).map((a) => [a.id, a.moments])) });
    show();

    try {
      const all = (await searchDeps.months(player, mine.signal)).reverse();
      if (!live()) return;
      const todo = all.filter((m) => !months.get(m.month)?.complete);
      set({ total: all.length, done: all.length - todo.length });
      for (const { month, url } of todo) {
        const now = searchDeps.now();
        const kept = outdated.has(month) ? (await loadMonth(player, month))?.games : undefined;
        const games = kept ?? (await searchDeps.month(player, url, mine.signal));
        if (!live()) return;
        const row: StoredIndex = {
          key: monthKey(player, month),
          player,
          month,
          version: MOMENTS_VERSION,
          complete: !!kept || monthOver(month, now),
          games: await searchDeps.index(month, games),
        };
        if (!live()) return;
        await saveMonth(row, kept ? null : games);
        if (!live()) return;
        months.set(month, row);
        set((s) => ({ done: s.done + 1 }));
        show();
      }
      readAt = searchDeps.now();
      set({ status: 'ready' });
    } catch (e) {
      if (live()) set({ status: 'error', error: e instanceof Error ? e.message : String(e) });
    }
  },

  ask(text) {
    const asked = text.trim();
    const query = asked ? parseQuery(asked, get().games, searchDeps.now()) : null;
    const filters = { ...get().filters };
    for (const k of FILTER_KEYS) if (query?.[k]) delete filters[k];
    set({ text, asked, edited: false, openError: null, query, filters });
  },

  setQuery(query) {
    set({ query, edited: true });
  },

  setFilter(change) {
    const { query, filters, edited } = get();
    const nextFilters = { ...filters, ...change };
    const nextQuery = query && { ...query };
    let typed = false;
    for (const k of FILTER_KEYS) {
      if (!(k in change)) continue;
      if (nextFilters[k] === undefined) delete nextFilters[k];
      if (!nextQuery?.[k]) continue;
      delete nextQuery[k];
      typed = true;
    }
    set({ filters: nextFilters, query: nextQuery, edited: edited || typed });
  },

  clearFilters() {
    get().setFilter({ outcome: undefined, color: undefined, timeClass: undefined, played: undefined });
  },

  setSort(sort) {
    set({ sort });
  },

  async open(game, ply) {
    const { player } = get();
    if (!player || get().opening) return;
    set({ opening: game.id, openError: null });
    try {
      let info = (await loadMonth(player, game.month))?.games.find((g) => g.id === game.id);
      if (!info) {
        // There was no room to keep it.
        const url = (await searchDeps.months(player)).find((m) => m.month === game.month)?.url;
        info = url ? (await searchDeps.month(player, url)).find((g) => g.id === game.id) : undefined;
      }
      // Gone elsewhere while it loaded.
      if (useAccount.getState().view !== 'search' || useGame.getState().game) return;
      if (!info || !openInfo(info)) throw new ChessComError('This game couldn’t be opened.');
      useGame.getState().goto(ply, false);
    } catch (e) {
      set({ openError: e instanceof Error ? e.message : String(e) });
    } finally {
      set({ opening: null });
    }
  },

  async clear() {
    const { player } = get();
    abort?.abort();
    abort = null;
    set({ status: 'idle', games: [], done: 0, total: 0, error: null });
    if (player) await clearPlayer(player);
  },
}));

/** Opens the search page for a player, asking for `text`. */
export function openSearch(player: string, text = '') {
  const name = normalizeUsername(player);
  // The page reads the history of the player set here.
  if (useSearch.getState().player !== name) {
    abort?.abort();
    abort = null;
    useSearch.setState({ player: name, status: 'idle', error: null, games: [], engine: new Map(), done: 0, total: 0 });
  }
  useSearch.setState({ filters: {}, sort: 'newest' });
  useSearch.getState().ask(text);
  useAccount.getState().setView('search');
}
