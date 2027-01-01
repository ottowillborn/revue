import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { accountDeps, useAccount } from './account';
import { ladderDeps, syncPending, useLadder } from './ladder';
import { loadClock, loadPending, saveClock, savePending } from '../lib/ladder/local';
import type { LadderPuzzle } from '../lib/ladder/types';

type Row = Record<string, unknown>;

let rows: Row[];
let failSelect: string | null;
let failInsert: string | null;

const client = {
  from: () => ({
    select: () => ({
      eq: (_: string, user: string) => ({
        limit: async () =>
          failSelect ? { data: null, error: { message: failSelect } } : { data: rows.filter((r) => r.user_id === user), error: null },
      }),
    }),
    upsert: async (input: Row[], opts: { ignoreDuplicates?: boolean }) => {
      if (failInsert) return { error: { message: failInsert } };
      expect(opts.ignoreDuplicates).toBe(true);
      for (const r of input) if (!rows.some((x) => x.user_id === r.user_id && x.puzzle_id === r.puzzle_id)) rows.push(r);
      return { error: null };
    },
  }),
} as unknown as SupabaseClient;

const puzzles: LadderPuzzle[] = ['a', 'b'].map((id, i) => ({ id, fen: '', moves: ['x', 'y'], rating: 600 + i }));
const signIn = (id: string | null) =>
  useAccount.setState({ user: id ? { id, email: null } : null, status: id ? 'signedIn' : 'signedOut' });
const ladder = () => useLadder.getState();

beforeEach(() => {
  rows = [];
  failSelect = failInsert = null;
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  accountDeps.client = () => client;
  ladderDeps.puzzles = async () => puzzles;
  signIn(null);
  signIn('u1');
});
afterEach(() => vi.unstubAllGlobals());

describe('ladder store', () => {
  it('does nothing when signed out', async () => {
    signIn(null);
    await ladder().load();
    expect(ladder().status).toBe('idle');
    ladder().play();
    expect(ladder().playing).toBeNull();
  });

  it('climbs, saves each result once and resumes from the account', async () => {
    await ladder().load();
    ladder().play();
    expect(ladder().playing?.id).toBe('a');
    saveClock('u1', { puzzleId: 'a', timeMs: 900, mistakes: 0 });
    ladder().finish({ solved: true, timeMs: 1000.4, mistakes: 0 });
    // Finishing it again changes nothing.
    ladder().finish({ solved: false, timeMs: 5, mistakes: 9 });
    await ladder().flush();
    expect(rows).toEqual([expect.objectContaining({ user_id: 'u1', puzzle_id: 'a', solved: true, points: 200, time_ms: 1000 })]);
    expect(ladder().pending).toEqual([]);
    expect(loadClock('u1', 'a').timeMs).toBe(0);

    signIn(null);
    expect(ladder().results.size).toBe(0);
    signIn('u1');
    await ladder().load();
    ladder().play();
    expect(ladder().playing?.id).toBe('b');
    ladder().finish({ solved: false, timeMs: 10, mistakes: 0 });
    expect(ladder().results.get('b')?.points).toBe(0);
    ladder().play();
    expect(ladder().playing).toBeNull();
  });

  it('replays a finished puzzle without touching its result, then moves on', async () => {
    await ladder().load();
    const [a, b] = ladder().puzzles;
    ladder().replay(b!); // not played yet
    expect(ladder().playing).toBeNull();
    ladder().play();
    ladder().finish({ solved: true, timeMs: 1000, mistakes: 0 });
    const first = ladder().results.get('a');
    const round = ladder().round;
    ladder().replay(a!);
    expect(ladder().round).toBe(round + 1);
    ladder().finish({ solved: false, timeMs: 5, mistakes: 3 });
    expect(ladder().results.get('a')).toBe(first);
    ladder().next();
    expect(ladder().playing?.id).toBe('b');
    ladder().finish({ solved: true, timeMs: 1000, mistakes: 0 });
    ladder().next();
    expect(ladder().playing).toBeNull();
  });

  it('keeps unsent results for the same user and sends them later', async () => {
    await ladder().load();
    ladder().play();
    failInsert = 'offline';
    ladder().finish({ solved: true, timeMs: 1000, mistakes: 0 });
    await ladder().flush();
    expect(ladder().error).toBe('offline');
    expect(loadPending('u1')).toHaveLength(1);

    failInsert = null;
    signIn('u2');
    await ladder().load();
    expect(ladder().results.size).toBe(0);
    await ladder().flush();
    expect(rows).toEqual([]);

    signIn('u1');
    await ladder().load();
    expect(ladder().results.get('a')?.solved).toBe(true);
    await ladder().flush();
    expect(rows).toHaveLength(1);
    expect(loadPending('u1')).toEqual([]);
  });

  it('prefers the result already in the account', async () => {
    await ladder().load();
    ladder().play();
    failInsert = 'offline';
    ladder().finish({ solved: true, timeMs: 1000, mistakes: 0 });
    await ladder().flush();
    failInsert = null;
    rows.push({ user_id: 'u1', puzzle_id: 'a', solved: false, time_ms: 1, mistakes: 0, points: 0, finished_at: '' });
    signIn(null);
    signIn('u1');
    await ladder().load();
    expect(ladder().results.get('a')?.points).toBe(0);
    expect(ladder().pending).toEqual([]);
  });

  it("keeps another tab's unsent results", async () => {
    await ladder().load();
    failInsert = 'offline';
    savePending('u1', [{ puzzleId: 'a', solved: true, timeMs: 1, mistakes: 0, points: 200, finishedAt: '' }]);
    syncPending();
    ladder().play();
    expect(ladder().playing?.id).toBe('b');
    ladder().finish({ solved: true, timeMs: 1000, mistakes: 0 });
    await ladder().flush();
    expect(loadPending('u1').map((r) => r.puzzleId)).toEqual(['a', 'b']);
  });

  it('reports a failed load and can try again', async () => {
    failSelect = 'no such table';
    await ladder().load();
    expect(ladder()).toMatchObject({ status: 'error', error: 'no such table' });
    failSelect = null;
    await ladder().load();
    expect(ladder().status).toBe('ready');
  });
});
