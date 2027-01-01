import { create } from 'zustand';
import type { LadderPuzzle, LadderResult, LadderRow } from '../lib/ladder/types';
import { fromLadderRow, toLadderRow } from '../lib/ladder/types';
import { nextPuzzle, points } from '../lib/ladder/score';
import { loadPending, pendingKey, saveClock, savePending } from '../lib/ladder/local';
import { accountDeps, useAccount } from './account';

/**
 * The puzzle ladder: a fixed run of puzzles from easy to hard, unrelated to
 * anyone's games. Signed-in users only. Each finished puzzle is one final
 * `ladder_results` row; a result that can't be sent waits in localStorage.
 */

interface LadderState {
  puzzles: LadderPuzzle[];
  results: Map<string, LadderResult>;
  /** Finished, but not in the account yet. */
  pending: LadderResult[];
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
  /** The puzzle on the board (it stays there after it is finished), or null on the overview. */
  playing: LadderPuzzle | null;

  load: () => Promise<void>;
  /** Opens the next unfinished puzzle; back to the overview when there is none. */
  play: () => void;
  /** Counts replays, so playing the same puzzle again starts it over. */
  round: number;
  /** Opens a finished puzzle again, for practice: its first result stays. */
  replay: (puzzle: LadderPuzzle) => void;
  /** On to the puzzle after this one, finished or not. */
  next: () => void;
  stop: () => void;
  /** Records the current puzzle's result. Only the first one counts. */
  finish: (r: { solved: boolean; timeMs: number; mistakes: number }) => void;
  /** Sends pending results. */
  flush: () => Promise<void>;
}

/** Overridable for tests. */
export const ladderDeps = {
  puzzles: async (): Promise<LadderPuzzle[]> => {
    const { default: data } = await import('../data/ladder.json');
    return data.puzzles.map(([id, fen, moves, rating]) => ({
      id: id as string,
      fen: fen as string,
      moves: (moves as string).split(' '),
      rating: rating as number,
    }));
  },
};

const EMPTY = {
  results: new Map<string, LadderResult>(),
  pending: [] as LadderResult[],
  status: 'idle' as const,
  error: null,
  playing: null,
};

const userId = () => useAccount.getState().user?.id ?? null;

let sending: Promise<void> = Promise.resolve();

export const useLadder = create<LadderState>((set, get) => ({
  puzzles: [],
  round: 0,
  ...EMPTY,

  async load() {
    const user = userId();
    const client = accountDeps.client();
    if (!user || !client || get().status === 'loading' || get().status === 'ready') return;
    set({ status: 'loading', error: null });
    try {
      const [puzzles, { data, error }] = await Promise.all([
        ladderDeps.puzzles(),
        client.from('ladder_results').select('*').eq('user_id', user).limit(1000),
      ]);
      if (userId() !== user) return;
      if (error) throw new Error(error.message);
      const results = new Map(((data ?? []) as LadderRow[]).map((r) => [r.puzzle_id, fromLadderRow(r)]));
      // The account's copy wins: it was finished first, perhaps on another device.
      const pending = loadPending(user).filter((r) => !results.has(r.puzzleId));
      savePending(user, pending);
      for (const r of pending) results.set(r.puzzleId, r);
      set({ puzzles, results, pending, status: 'ready' });
      void get().flush();
    } catch (e) {
      if (userId() === user) set({ status: 'error', error: e instanceof Error ? e.message : String(e) });
    }
  },

  play() {
    if (get().status !== 'ready') return;
    set({ playing: nextPuzzle(get().puzzles, get().results) });
  },

  replay(puzzle) {
    if (get().results.has(puzzle.id)) set({ playing: puzzle, round: get().round + 1 });
  },

  next() {
    const { puzzles, results, playing } = get();
    const after = puzzles[puzzles.findIndex((p) => p.id === playing?.id) + 1];
    if (after && results.has(after.id)) get().replay(after);
    else if (after) get().play();
    else set({ playing: null });
  },

  stop() {
    set({ playing: null });
  },

  finish({ solved, timeMs, mistakes }) {
    const { playing, results, pending } = get();
    const user = userId();
    if (!user || !playing || results.has(playing.id)) return;
    const ms = Math.round(timeMs);
    const result: LadderResult = {
      puzzleId: playing.id,
      solved,
      timeMs: ms,
      mistakes,
      points: points(playing, solved, ms, mistakes),
      finishedAt: new Date().toISOString(),
    };
    const waiting = [...pending, result];
    set({ results: new Map(results).set(playing.id, result), pending: waiting });
    savePending(user, waiting);
    saveClock(user, null);
    void get().flush();
  },

  flush() {
    sending = sending.then(async () => {
      const user = userId();
      const client = accountDeps.client();
      const batch = get().pending;
      if (!user || !client || !batch.length) return;
      let error: string | null;
      try {
        const res = await client
          .from('ladder_results')
          .upsert(batch.map((r) => ({ ...toLadderRow(r), user_id: user })), { onConflict: 'user_id,puzzle_id', ignoreDuplicates: true });
        error = res.error?.message ?? null;
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
      }
      if (userId() !== user) return;
      if (error) {
        set({ error });
        return;
      }
      const ids = new Set(batch.map((r) => r.puzzleId));
      const pending = get().pending.filter((r) => !ids.has(r.puzzleId));
      set({ pending, error: null });
      savePending(user, pending);
    });
    return sending;
  },
}));

// Someone else signed in, or nobody is: drop the previous user's progress.
useAccount.subscribe((s, p) => {
  if (s.user?.id !== p.user?.id) useLadder.setState({ ...EMPTY });
});

/** Takes over what another tab finished, so neither tab drops the other's unsent results. */
export function syncPending() {
  const user = userId();
  const { status, results } = useLadder.getState();
  if (!user || status !== 'ready') return;
  const pending = loadPending(user);
  const added = pending.filter((r) => !results.has(r.puzzleId));
  useLadder.setState({ pending, ...(added.length ? { results: new Map([...results, ...added.map((r) => [r.puzzleId, r] as const)]) } : {}) });
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    const { status, load, flush } = useLadder.getState();
    void (status === 'error' ? load() : flush());
  });
  window.addEventListener('storage', (e) => {
    const user = userId();
    if (user && e.key === pendingKey(user)) syncPending();
  });
}
