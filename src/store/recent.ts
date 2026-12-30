import { create } from 'zustand';
import type { Game, Side } from '../lib/types';
import { parsePgn } from '../lib/pgn';
import { ChessComError, fetchRecentGames, normalizeUsername, type RecentGame } from '../lib/chesscom';
import { buildReview } from '../lib/review/review';
import { EMPTY_BOOK } from '../lib/review/book';
import { analyzeGame, type Analysis } from '../engine/analyze';
import { getPool } from '../engine/instance';
import type { EnginePool } from '../engine/pool';
import type { EngineSettings, PositionEval } from '../engine/types';
import { useGame } from './game';
import { summarizeGame, type GameStat } from '../lib/stats';
import { localRecentGame } from '../lib/saved';
import { saveOpened, saveSavedList, savedGamesFor, useSaved } from './saved';
import { gameReviewed } from '../lib/train/feed';

/**
 * Settings for the list's preemptive pass: shallow and single-line, enough for
 * accuracy (which only needs the best line's score). Opening a game runs the
 * full review with the user's engine settings.
 */
export const QUICK_SETTINGS: EngineSettings = { depth: 12, movetimeMs: 250, multiPv: 1 };
/** Tag stored with stats rows produced by the quick pass. */
export const QUICK_ENGINE_TAG = `quick-d${QUICK_SETTINGS.depth}`;

const USERNAME_KEY = 'revue.chesscom.username';

export interface RecentEntry {
  info: RecentGame;
  /** Parsed game; null when Chess.com's PGN couldn't be read. */
  game: Game | null;
  status: 'queued' | 'running' | 'done' | 'error';
  /** Positions analyzed so far / in total (quick pass). */
  done: number;
  total: number;
  accuracy: Record<Side, number | null> | null;
  /** The listed player's summary of the game, once analyzed. */
  stat?: GameStat;
  error?: string;
}

interface RecentState {
  username: string;
  /** The username the current list belongs to. */
  listedFor: string | null;
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
  entries: RecentEntry[];
  /** A refresh of the current list is in flight (the list stays shown). */
  refreshing: boolean;
  /** When the list was last fetched from Chess.com (ms). */
  checkedAt: number | null;
  /** Why the last refresh failed; the list is kept. */
  refreshError: string | null;
  search: (username: string) => Promise<void>;
  /** Fetches the listed player's games again and adds any new ones, keeping analyzed ones. */
  refresh: () => Promise<void>;
  clear: () => void;
  open: (id: string) => void;
}

function savedUsername(): string {
  try {
    return localStorage.getItem(USERNAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function toEntry(info: RecentGame): RecentEntry {
  try {
    const game = parsePgn(info.pgn);
    return { info, game, status: 'queued', done: 0, total: game.plies.length + 1, accuracy: null };
  } catch (e) {
    return { info, game: null, status: 'error', done: 0, total: 0, accuracy: null, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * The fetched list in Chess.com's order, reusing the existing entry (and its
 * analysis) for every game already listed. Returns `current` when nothing changed.
 */
export function mergeEntries(current: RecentEntry[], games: RecentGame[]): RecentEntry[] {
  const byId = new Map(current.map((e) => [e.info.id, e]));
  const next = games.map((g) => byId.get(g.id) ?? toEntry(g));
  const same = next.length === current.length && next.every((e, i) => e === current[i]);
  return same ? current : next;
}

/** Accuracy per side from a complete set of evaluations. */
export function quickAccuracy(game: Game, evals: PositionEval[]): Record<Side, number | null> {
  return buildReview(game, evals, EMPTY_BOOK).accuracy;
}

/** Overridable for tests. */
export const recentDeps = {
  pool: (): EnginePool => getPool(),
  fetch: fetchRecentGames,
};

let searchAbort: AbortController | null = null;

/** How often an open list checks Chess.com for new games. */
export const REFRESH_EVERY_MS = 5 * 60_000;

/**
 * Checks for new games every REFRESH_EVERY_MS while the tab is visible, and
 * when the tab comes back after that long. Called once at startup.
 */
export function startAutoRefresh(): () => void {
  const due = () => {
    const { checkedAt } = useRecent.getState();
    return document.visibilityState === 'visible' && checkedAt !== null && Date.now() - checkedAt >= REFRESH_EVERY_MS;
  };
  const tick = () => {
    if (due()) void useRecent.getState().refresh();
  };
  const timer = setInterval(tick, 30_000);
  document.addEventListener('visibilitychange', tick);
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', tick);
  };
}

export const useRecent = create<RecentState>((set, get) => ({
  username: typeof localStorage === 'undefined' ? '' : savedUsername(),
  listedFor: null,
  status: 'idle',
  error: null,
  entries: [],
  refreshing: false,
  checkedAt: null,
  refreshError: null,

  async search(username) {
    const name = normalizeUsername(username);
    searchAbort?.abort();
    const abort = new AbortController();
    searchAbort = abort;
    pause();
    set({ username: name, status: 'loading', error: null, entries: [], listedFor: name, refreshing: false, refreshError: null });
    try {
      localStorage.setItem(USERNAME_KEY, name);
    } catch {
      /* ignore */
    }
    try {
      const games = await recentDeps.fetch(name, { signal: abort.signal });
      if (searchAbort !== abort) return;
      set({ status: 'ready', entries: games.map(toEntry), checkedAt: Date.now() });
      rememberList(name, games);
      pump();
    } catch (e) {
      if (searchAbort !== abort) return;
      if (unreachable(e) && showSavedGames(name)) return;
      set({ status: 'error', error: e instanceof Error ? e.message : String(e) });
    }
  },

  async refresh() {
    const { listedFor, status, refreshing } = get();
    if (!listedFor || status !== 'ready' || refreshing) return;
    const abort = new AbortController();
    searchAbort = abort;
    set({ refreshing: true, refreshError: null });
    try {
      const games = await recentDeps.fetch(listedFor, { signal: abort.signal, fresh: true });
      if (searchAbort !== abort) return;
      set({ entries: mergeEntries(get().entries, games), refreshing: false, checkedAt: Date.now() });
      rememberList(listedFor, games);
      pump();
    } catch (e) {
      if (searchAbort !== abort) return;
      set({ refreshing: false, refreshError: e instanceof Error ? e.message : String(e) });
    }
  },

  clear() {
    searchAbort?.abort();
    searchAbort = null;
    pause();
    set({ status: 'idle', error: null, entries: [], listedFor: null });
  },

  open(id) {
    const entry = get().entries.find((e) => e.info.id === id);
    if (!entry?.game) return;
    useGame.getState().openGame(entry.game, entry.info.userColor === 'b' ? 'black' : 'white');
  },
}));

// ---------------------------------------------------------------------------
// Saved games for offline review (storage in ./saved.ts). The last fetched
// list and every opened or pasted game are kept; when Chess.com can't be
// reached they are listed instead, and open with their cached evaluations.

/** Saves a freshly fetched list; the shown list is live again. */
function rememberList(username: string, games: RecentGame[]) {
  saveSavedList(username, games);
  useSaved.setState({ showingSaved: false, savedAt: null });
}

/** Offline, or Chess.com didn't answer (not: no such player). */
function unreachable(e: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  return !(e instanceof ChessComError) || !/^No Chess\.com player|doesn’t look like/.test(e.message);
}

/** Lists the saved games (for `username`, if given). Returns false when there are none. */
export function showSavedGames(username?: string): boolean {
  const saved = savedGamesFor(username);
  if (!saved) return false;
  useRecent.setState({
    status: 'ready',
    error: null,
    listedFor: saved.username,
    entries: saved.games.map(toEntry),
    checkedAt: null,
    refreshing: false,
    refreshError: null,
  });
  useSaved.setState({ showingSaved: true, savedAt: saved.savedAt });
  pump();
  return true;
}

/** At startup without a connection: show the saved list straight away. */
export function restoreSavedGamesIfOffline() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false && useRecent.getState().status === 'idle') showSavedGames();
}

// Every opened game is remembered: list games by their Chess.com info, others (pasted, files) as local entries.
useGame.subscribe((s, prev) => {
  if (!s.game || s.game === prev.game) return;
  const key = s.game.key;
  const listed = useRecent.getState().entries.find((e) => e.game?.key === key);
  saveOpened(listed ? listed.info : localRecentGame(s.game));
});

// ---------------------------------------------------------------------------
// Background queue: one game at a time, newest first, only while no game is
// open (the open review owns the engine pool). Results are cached in
// IndexedDB under QUICK_SETTINGS, so a revisited list fills in at once.

let token = 0;
/** Token of the loop that is running, if any. */
let looping = -1;
let active: { analysis: Analysis; finish: () => void } | null = null;

function patch(id: string, p: Partial<RecentEntry>) {
  useRecent.setState((s) => ({ entries: s.entries.map((e) => (e.info.id === id ? { ...e, ...p } : e)) }));
}

function analyzeEntry(entry: RecentEntry, my: number): Promise<void> {
  const game = entry.game!;
  const id = entry.info.id;
  return new Promise((resolve) => {
    const finish = () => {
      if (active?.finish === finish) active = null;
      resolve();
    };
    const evals: (PositionEval | undefined)[] = new Array(entry.total);
    let done = 0;
    patch(id, { status: 'running', done: 0 });
    const analysis = analyzeGame(recentDeps.pool(), game, QUICK_SETTINGS, {
      onEval(i, ev) {
        if (my !== token) return;
        if (evals[i] === undefined) done++;
        evals[i] = ev;
        patch(id, { done });
      },
      onDone(full) {
        if (my === token) {
          const review = buildReview(game, full, EMPTY_BOOK);
          const username = useRecent.getState().listedFor ?? entry.info[entry.info.userColor === 'w' ? 'white' : 'black'].username;
          const stat = summarizeGame(entry.info, username, game, review, QUICK_ENGINE_TAG);
          patch(id, { status: 'done', done: full.length, accuracy: review.accuracy, stat });
          gameReviewed(entry.info, username, game, review);
        }
        finish();
      },
      onError(err) {
        if (my === token) patch(id, { status: 'error', error: err instanceof Error ? err.message : String(err) });
        finish();
      },
    });
    active = { analysis, finish };
  });
}

/** Starts (or resumes) the queue. Safe to call repeatedly. */
export function pump() {
  if (looping === token) return; // a live loop will pick up new work
  const my = ++token;
  looping = my;
  void (async () => {
    try {
      while (my === token && !useGame.getState().game) {
        const next = useRecent.getState().entries.find((e) => e.status === 'queued');
        if (!next) return;
        await analyzeEntry(next, my);
      }
    } finally {
      if (looping === my) looping = -1;
    }
  })();
}

/** Stops the queue; a half-analyzed game goes back to queued. */
export function pause() {
  token++;
  const a = active;
  active = null;
  if (a) {
    void a.analysis.cancel();
    a.finish();
  }
  useRecent.setState((s) => ({
    entries: s.entries.map((e) => (e.status === 'running' ? { ...e, status: 'queued', done: 0 } : e)),
  }));
}

// Opening a game hands the pool to the full review; closing it resumes the list.
useGame.subscribe((s, prev) => {
  if (s.game && !prev.game) pause();
  else if (!s.game && prev.game && useRecent.getState().entries.length) pump();
});
