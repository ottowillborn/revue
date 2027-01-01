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
import { memoFor } from './memos';
import { useAnalysis } from './analysis';
import { useUi } from './ui';
import { useRetry } from './retry';
import { summarizeGame, type GameStat } from '../lib/stats';
import { localRecentGame } from '../lib/saved';
import { loadOpened, loadSavedList, saveOpened, saveSavedList, savedGamesFor, useSaved } from './saved';
import { gameReviewed } from '../lib/train/feed';
import { analyzedGame, rememberAnalyzed, settingsTag } from '../lib/analyzed';
import { gameKey, withFlagged } from '../lib/flags';
import { rememberFlagged, useFlags } from './flags';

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
  /**
   * Background full review at the user's engine settings, after the quick
   * pass: its evaluations land in the cache, so opening the game is instant. Missing means pending.
   */
  full?: 'pending' | 'running' | 'done' | 'error';
  /** Positions of the full review analyzed so far (of `total`). */
  fullDone?: number;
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
    const total = game.plies.length + 1;
    const known = analyzedGame(info);
    if (known) {
      const full = known.full === settingsTag(useAnalysis.getState().settings);
      return { info, game, status: 'done', done: total, total, accuracy: known.accuracy, stat: known.stat, full: full ? 'done' : 'pending', fullDone: full ? total : 0 };
    }
    return { info, game, status: 'queued', done: 0, total, accuracy: null, full: 'pending', fullDone: 0 };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    return { info, game: null, status: 'error', done: 0, total: 0, accuracy: null, error, full: 'error', fullDone: 0 };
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

/** An entry the engine failed on, waiting again; any other as it is. */
function retryable(e: RecentEntry): RecentEntry {
  if (!e.game) return e;
  if (e.status === 'error') return { ...e, status: 'queued', done: 0, error: undefined };
  return e.full === 'error' ? { ...e, full: 'pending', fullDone: 0 } : e;
}

/** Accuracy per side from a complete set of evaluations. */
export function quickAccuracy(game: Game, evals: PositionEval[]): Record<Side, number | null> {
  return buildReview(game, evals, EMPTY_BOOK).accuracy;
}

/** Overridable for tests. */
export const recentDeps = {
  pool: (): EnginePool => getPool(),
  fetch: fetchRecentGames,
  /** How often a game's progress is shown; each time redraws the list. */
  progressMs: 250,
};

/** The player's recent games, and their flagged ones however old. */
async function fetchList(name: string, signal: AbortSignal, fresh: boolean): Promise<RecentGame[]> {
  const keep = (g: RecentGame) => {
    const key = gameKey(g.url);
    return key !== null && key in useFlags.getState().flags;
  };
  const games = await recentDeps.fetch(name, { signal, fresh, keep });
  rememberFlagged(games);
  return withFlagged(useFlags.getState().flags, name, games);
}

let searchAbort: AbortController | null = null;

/** How often an open list checks Chess.com for new games. */
export const REFRESH_EVERY_MS = 5 * 60_000;
/** Coming back to the tab (say, after a game on Chess.com) checks again if the last check is at least this old. */
export const REFRESH_ON_RETURN_MS = 30_000;
/** After a failed check the next one comes sooner, then less and less often. */
export const RETRY_MS = 60_000;

/** Checks of Chess.com that failed in a row, and when the last one did. */
let failed = { times: 0, at: 0 };
const fetched = () => (failed = { times: 0, at: 0 });
const fetchFailed = () => (failed = { times: failed.times + 1, at: Date.now() });

/**
 * Checks for new games every REFRESH_EVERY_MS while the tab is visible, and
 * when the tab comes back after REFRESH_ON_RETURN_MS. Called once at startup.
 * Checks that failed are made again, also when there was no list to show.
 */
export function startAutoRefresh(): () => void {
  const check = (after: number) => {
    const { checkedAt, status, username, refresh, search } = useRecent.getState();
    const last = failed.times ? failed.at : checkedAt;
    if (document.visibilityState !== 'visible' || last === null || Date.now() - last < after) return;
    if (status === 'error' && failed.times) void search(username);
    else void refresh();
  };
  const tick = () => check(failed.times ? Math.min(REFRESH_EVERY_MS, RETRY_MS * 2 ** (failed.times - 1)) : REFRESH_EVERY_MS);
  const onReturn = () => check(REFRESH_ON_RETURN_MS);
  const timer = setInterval(tick, 30_000);
  document.addEventListener('visibilitychange', onReturn);
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onReturn);
  };
}

/** The list entry last opened: games with the same moves share a key. */
let openedFrom: { key: string; id: string } | null = null;

/** Id of the listed (or reopened) game `game` is, if any. */
export function listedId(game: Game): string | undefined {
  if (openedFrom?.key === game.key) return openedFrom.id;
  return useRecent.getState().entries.find((e) => e.game?.key === game.key)?.info.id;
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
    // The player's last fetched list shows at once, while Chess.com is asked for newer games.
    const saved = loadSavedList();
    const cached = saved?.username === name ? saved.games : [];
    const instant = cached.length > 0;
    set({
      username: name,
      status: instant ? 'ready' : 'loading',
      error: null,
      entries: cached.map(toEntry),
      listedFor: name,
      refreshing: instant,
      checkedAt: null,
      refreshError: null,
    });
    useSaved.setState({ showingSaved: false, savedAt: null });
    try {
      localStorage.setItem(USERNAME_KEY, name);
    } catch {
      /* ignore */
    }
    if (instant) pump();
    try {
      const games = await fetchList(name, abort.signal, instant);
      if (searchAbort !== abort) return;
      fetched();
      set({ status: 'ready', entries: mergeEntries(get().entries, games), refreshing: false, checkedAt: Date.now() });
      rememberList(name, games);
      pump();
    } catch (e) {
      if (searchAbort !== abort) return;
      if (unreachable(e)) {
        fetchFailed();
        if (showSavedGames(name)) return;
      } else fetched();
      pause();
      set({ status: 'error', entries: [], refreshing: false, error: e instanceof Error ? e.message : String(e) });
    }
  },

  async refresh() {
    const { listedFor, status, refreshing } = get();
    if (!listedFor || status !== 'ready' || refreshing) return;
    const abort = new AbortController();
    searchAbort = abort;
    set({ refreshing: true, refreshError: null });
    try {
      const games = await fetchList(listedFor, abort.signal, true);
      if (searchAbort !== abort) return;
      fetched();
      // Games the engine failed on get another go.
      const merged = mergeEntries(get().entries, games);
      const entries = merged.some((e) => retryable(e) !== e) ? merged.map(retryable) : merged;
      set({ entries, refreshing: false, checkedAt: Date.now() });
      rememberList(listedFor, games);
      pump();
    } catch (e) {
      if (searchAbort !== abort) return;
      fetchFailed();
      set({ refreshing: false, refreshError: e instanceof Error ? e.message : String(e) });
    }
  },

  clear() {
    searchAbort?.abort();
    searchAbort = null;
    fetched();
    pause();
    set({ status: 'idle', error: null, entries: [], listedFor: null, refreshing: false, refreshError: null, checkedAt: null });
  },

  open(id) {
    const entry = get().entries.find((e) => e.info.id === id);
    if (!entry?.game) return;
    openedFrom = { key: entry.game.key, id };
    useGame.getState().openGame(entry.game, entry.info.userColor === 'b' ? 'black' : 'white', playerOf(entry.info));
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
  const { entries, listedFor } = useRecent.getState();
  useRecent.setState({
    status: 'ready',
    error: null,
    listedFor: saved.username,
    // Already listed by a search: keep what has been analyzed since.
    entries: mergeEntries(listedFor === saved.username ? entries : [], saved.games),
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

/** The listed player's side; unknown for pasted games, whose list info just says White. */
const playerOf = (info: RecentGame) => (info.id.startsWith('local:') ? null : info.userColor);

/** The saved game being reopened, so it keeps its list info. */
let reopening: RecentGame | null = null;

/** Opens a listed or previously opened game by id (after a reload the list isn't there yet). */
export function reopen(id: string) {
  const { entries, open } = useRecent.getState();
  if (entries.some((e) => e.info.id === id)) return open(id);
  const info = loadOpened().find((g) => g.id === id);
  if (info) openInfo(info);
}

/** Opens a game that may not be listed. False when its PGN can't be read. */
export function openInfo(info: RecentGame): boolean {
  const { game } = toEntry(info);
  if (!game) return false;
  reopening = info;
  openedFrom = { key: game.key, id: info.id };
  useGame.getState().openGame(game, info.userColor === 'b' ? 'black' : 'white', playerOf(info));
  reopening = null;
  return true;
}

// Every opened game is remembered: list games by their Chess.com info, others (pasted, files) as local entries.
useGame.subscribe((s, prev) => {
  if (!s.game || s.game === prev.game) return;
  const id = listedId(s.game);
  const listed = useRecent.getState().entries.find((e) => e.info.id === id);
  saveOpened(listed?.info ?? reopening ?? localRecentGame(s.game));
});

// ---------------------------------------------------------------------------
// Background queue: one game at a time, whenever the engine is
// free: no game open, or the open game's review is finished and the player
// isn't exploring a side line or retrying (those use the live engine and
// should get the CPU). Two passes per game:
//  1. quick: QUICK_SETTINGS, for the list's accuracy. First for the games on
//     screen (preempting any full review in progress); for the rest, when the
//     full reviews, going down the list, get to them.
//  2. full: the user's engine settings, so the evaluations are cached and
//     opening the game shows its review at once. Only while the tab is
//     visible and the setting is on.
// Both are cached in IndexedDB under their settings, so a revisited list
// fills in at once.

type Kind = 'quick' | 'full';

let token = 0;
/** Token of the loop that is running, if any. */
let looping = -1;
let active: { analysis: Analysis; finish: () => void; kind: Kind } | null = null;

/** Shows a running game's progress, now and then. */
function progress(id: string) {
  let shownAt = 0;
  return (p: Partial<RecentEntry>) => {
    if (Date.now() - shownAt < recentDeps.progressMs) return;
    shownAt = Date.now();
    patch(id, p);
  };
}

function patch(id: string, p: Partial<RecentEntry>) {
  useRecent.setState((s) => ({ entries: s.entries.map((e) => (e.info.id === id ? { ...e, ...p } : e)) }));
}

const visible = () => typeof document === 'undefined' || document.visibilityState === 'visible';
const fullAllowed = () => useAnalysis.getState().backgroundReview && visible();

/** What the list is showing, which decides what is analyzed first. */
export interface ListView {
  /** Game ids from the top, as sorted and filtered. */
  order: readonly string[];
  /** Ids of the rows on screen. */
  visible: readonly string[];
  /** Filtering or sorting by accuracy: every game's is needed. */
  needAll: boolean;
}
let view: ListView = { order: [], visible: [], needAll: false };

/** Called by the list as it is scrolled, sorted or filtered. */
export function setListView(v: ListView) {
  view = v;
  resume();
}

/** Games whose quick pass goes before anything else. */
const urgent = (e: RecentEntry, v: ListView) => e.status === 'queued' && (v.needAll || v.visible.includes(e.info.id));

/**
 * The next job. Quick passes for the games on screen, then from the top of the
 * list down each game's full review (after its quick pass, if still missing).
 * Without full reviews, just the remaining quick passes.
 */
export function nextJob(entries: readonly RecentEntry[], allowFull: boolean, v: ListView = view): { entry: RecentEntry; kind: Kind } | null {
  const rank = new Map(v.order.map((id, i) => [id, i]));
  const at = (e: RecentEntry) => rank.get(e.info.id) ?? Infinity;
  // Stable: games the list isn't showing keep their order, after the shown ones.
  const sorted = [...entries].sort((a, b) => (at(a) === at(b) ? 0 : at(a) - at(b)));
  const quick = sorted.find((e) => urgent(e, v));
  if (quick) return { entry: quick, kind: 'quick' };
  for (const entry of sorted) {
    if (entry.status === 'queued') return { entry, kind: 'quick' };
    if (allowFull && entry.status === 'done' && entry.game && (entry.full ?? 'pending') === 'pending') return { entry, kind: 'full' };
  }
  return null;
}

/**
 * Labels the moves while the engine is still on the later ones, a few at a
 * time, so that building the review at the end doesn't freeze the page.
 */
function labelAsItGoes(game: Game, settings: EngineSettings, my: number) {
  const evals: (PositionEval | undefined)[] = new Array(game.plies.length + 1);
  const memo = memoFor(game.key, settings);
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    add(i: number, ev: PositionEval) {
      evals[i] = ev;
      timer ??= setTimeout(() => {
        timer = undefined;
        if (my === token) buildReview(game, evals, EMPTY_BOOK, memo);
      }, 0);
    },
    finish(full: PositionEval[]) {
      clearTimeout(timer);
      return buildReview(game, full, EMPTY_BOOK, memo);
    },
  };
}

function analyzeEntry(entry: RecentEntry, my: number): Promise<void> {
  const game = entry.game!;
  const id = entry.info.id;
  return new Promise((resolve) => {
    const finish = () => {
      if (active?.finish === finish) active = null;
      resolve();
    };
    const seen = new Set<number>();
    const show = progress(id);
    const labels = labelAsItGoes(game, QUICK_SETTINGS, my);
    patch(id, { status: 'running', done: 0 });
    const analysis = analyzeGame(recentDeps.pool(), game, QUICK_SETTINGS, {
      onEval(i, ev) {
        if (my !== token) return;
        labels.add(i, ev);
        seen.add(i);
        show({ done: seen.size });
      },
      onDone(full) {
        if (my === token) {
          const review = labels.finish(full);
          const username = useRecent.getState().listedFor ?? entry.info[entry.info.userColor === 'w' ? 'white' : 'black'].username;
          const stat = summarizeGame(entry.info, username, game, review, QUICK_ENGINE_TAG);
          patch(id, { status: 'done', done: full.length, accuracy: review.accuracy, stat });
          rememberAnalyzed(entry.info, { accuracy: review.accuracy, stat });
          gameReviewed(entry.info, username, game, review);
        }
        finish();
      },
      onError(err) {
        if (my === token) patch(id, { status: 'error', error: err instanceof Error ? err.message : String(err) });
        finish();
      },
    });
    active = { analysis, finish, kind: 'quick' };
  });
}

/** The full review at the user's settings: cached for opening the game, and fed to Train. */
function reviewEntry(entry: RecentEntry, my: number): Promise<void> {
  const id = entry.info.id;
  return new Promise((resolve) => {
    const finish = () => {
      if (active?.finish === finish) active = null;
      resolve();
    };
    const seen = new Set<number>();
    const show = progress(id);
    patch(id, { full: 'running', fullDone: 0 });
    const { settings } = useAnalysis.getState();
    const labels = labelAsItGoes(entry.game!, settings, my);
    const analysis = analyzeGame(recentDeps.pool(), entry.game!, settings, {
      onEval(i, ev) {
        if (my !== token || seen.has(i)) return;
        labels.add(i, ev);
        seen.add(i);
        show({ fullDone: seen.size });
      },
      onDone(evals) {
        if (my === token) {
          patch(id, { full: 'done', fullDone: evals.length });
          rememberAnalyzed(entry.info, { full: settingsTag(settings) });
          // Train learns from the second line which answers were hard to find.
          const username = useRecent.getState().listedFor;
          if (username) gameReviewed(entry.info, username, entry.game!, labels.finish(evals));
        }
        finish();
      },
      onError() {
        if (my === token) patch(id, { full: 'error' });
        finish();
      },
    });
    active = { analysis, finish, kind: 'full' };
  });
}

/** Starts (or resumes) the queue. Safe to call repeatedly. */
export function pump() {
  if (looping === token) {
    // A live loop picks up new work, but a game on screen still waiting for its
    // quick pass shouldn't wait for a whole full review to finish first.
    if (active?.kind !== 'full' || !useRecent.getState().entries.some((e) => urgent(e, view))) return;
    pause();
  }
  const my = ++token;
  looping = my;
  void (async () => {
    try {
      while (my === token && engineFree()) {
        const job = nextJob(useRecent.getState().entries, fullAllowed());
        if (!job) return;
        await (job.kind === 'quick' ? analyzeEntry(job.entry, my) : reviewEntry(job.entry, my));
      }
    } finally {
      if (looping === my) looping = -1;
    }
  })();
}

/** Stops the queue; a half-analyzed game goes back to waiting. */
export function pause() {
  token++;
  const a = active;
  active = null;
  if (a) {
    void a.analysis.cancel();
    a.finish();
  }
  if (!useRecent.getState().entries.some((e) => e.status === 'running' || e.full === 'running')) return;
  useRecent.setState((s) => ({
    entries: s.entries.map((e) =>
      e.status === 'running'
        ? { ...e, status: 'queued', done: 0 }
        : e.full === 'running'
          ? { ...e, full: 'pending', fullDone: 0 }
          : e,
    ),
  }));
}

/**
 * True when the background queue may use the engine pool: no game is open, or
 * the open game's own review is finished and nothing interactive is running.
 */
export function engineFree(): boolean {
  const { game } = useGame.getState();
  if (!game) return true;
  const a = useAnalysis.getState();
  const reviewed = a.gameKey === game.key && (a.status === 'done' || a.status === 'error');
  return reviewed && !useUi.getState().sideline && !useRetry.getState().active;
}

const resume = () => {
  if (engineFree() && useRecent.getState().entries.length) pump();
};

/** Pauses or resumes the queue when the engine's availability changes. */
const follow = () => {
  if (!engineFree()) {
    if (active) pause();
  } else resume();
};

// Opening a game hands the pool to its review; the list resumes once that
// review is done (or the game is closed).
useGame.subscribe((s, prev) => {
  if (s.game !== prev.game) follow();
});
useUi.subscribe((s, prev) => {
  if (!!s.sideline !== !!prev.sideline) follow();
});
useRetry.subscribe((s, prev) => {
  if (s.active !== prev.active) follow();
});

useAnalysis.subscribe((s, prev) => {
  // New engine settings: earlier full reviews are under another cache key.
  if (s.settings !== prev.settings) {
    if (active?.kind === 'full') pause();
    useRecent.setState((st) => ({
      entries: st.entries.map((e) => (e.full === 'done' || e.full === 'error') && e.game ? { ...e, full: 'pending', fullDone: 0 } : e),
    }));
    resume();
  }
  if (s.backgroundReview !== prev.backgroundReview) {
    if (!s.backgroundReview && active?.kind === 'full') pause();
    resume();
  }
  if (s.status !== prev.status || s.gameKey !== prev.gameKey) follow();
  // A game reviewed in the foreground is just as ready.
  if (s.status === 'done' && prev.status !== 'done' && s.gameKey) {
    const hit = useRecent.getState().entries.find((e) => e.game?.key === s.gameKey && e.full !== 'done');
    if (hit) {
      patch(hit.info.id, { full: 'done', fullDone: hit.total });
      rememberAnalyzed(hit.info, { full: settingsTag(s.settings) });
    }
  }
});

// Full reviews only run while the tab is visible.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!visible()) {
      if (active?.kind === 'full') pause();
    } else resume();
  });
}
