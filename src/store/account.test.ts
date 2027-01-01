import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { accountDeps, initAccount, saveFinished, useAccount } from './account';
import { useRecent } from './recent';
import { useTutorial } from './tutorial';
import { STATS_VERSION, type GameStat } from '../lib/stats';

/** Just enough of the Supabase client for the account store. */
function fakeClient() {
  const tables: Record<string, Record<string, unknown>[]> = { profiles: [], game_stats: [] };
  const net = { down: false, session: true, upserts: 0 };
  let listener: ((event: string, session: unknown) => void) | null = null;
  const ok = <T>(data: T) => Promise.resolve(net.down ? { data: null, error: { message: 'TypeError: Failed to fetch' } } : { data, error: null });
  const query = (table: string) => {
    const filters: [string, unknown][] = [];
    const rows = () => tables[table]!.filter((r) => filters.every(([k, v]) => r[k] === v));
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => (filters.push([k, v]), q),
      order: () => q,
      limit: () => ok(rows()),
      maybeSingle: () => ok(rows()[0] ?? null),
      upsert: (input: Record<string, unknown> | Record<string, unknown>[]) => {
        net.upserts++;
        if (net.down) return ok(null);
        for (const row of Array.isArray(input) ? input : [input]) {
          const key = table === 'profiles' ? ['id'] : ['user_id', 'game_id'];
          const i = tables[table]!.findIndex((r) => key.every((k) => r[k] === row[k]));
          if (i >= 0) tables[table]![i] = { ...tables[table]![i], ...row };
          else tables[table]!.push(row);
        }
        return ok(null);
      },
    };
    return q;
  };
  const client = {
    from: query,
    auth: {
      getSession: async () => ({ data: { session: net.session ? {} : null }, error: null }),
      onAuthStateChange: (cb: typeof listener) => {
        listener = cb;
        return { data: { subscription: { unsubscribe() {} } } };
      },
      signInWithPassword: async ({ email }: { email: string }) => {
        if (email === 'bad@x.y') return { data: {}, error: { message: 'Invalid login credentials' } };
        listener?.('SIGNED_IN', { user: { id: 'u1', email } });
        return { data: {}, error: null };
      },
      signUp: async ({ email }: { email: string }) => ({ data: { session: email === 'confirm@x.y' ? null : {} }, error: null }),
      signOut: async () => {
        listener?.('SIGNED_OUT', null);
        return { error: null };
      },
    },
  };
  return { client: client as unknown as SupabaseClient, tables, net, started: (session: unknown) => listener?.('INITIAL_SESSION', session), emit: (session: unknown) => listener?.('SIGNED_IN', session) };
}

const until = (pred: () => boolean, ms = 2000) =>
  new Promise<void>((resolve, reject) => {
    const t0 = Date.now();
    const tick = () => (pred() ? resolve() : Date.now() - t0 > ms ? reject(new Error('timeout')) : setTimeout(tick, 5));
    tick();
  });

const stat = (gameId: string): GameStat => ({
  gameId,
  username: 'mrfish',
  playedAt: '2026-01-01T00:00:00.000Z',
  timeClass: 'blitz',
  color: 'w',
  outcome: 'win',
  rating: 800,
  opponent: 'x',
  opponentRating: 790,
  eco: 'C50',
  opening: 'Italian Game',
  plies: 40,
  accuracy: 81,
  opponentAccuracy: 70,
  labels: { best: 10 },
  phaseErrors: {},
  engine: 'quick-d12',
  statsVersion: STATS_VERSION,
  phaseAccuracy: null,
  clock: null,
  blunderMoves: null,
});

describe('account store', () => {
  it('signs in, links Chess.com, syncs analyzed games, and keeps rows per player', async () => {
    const fake = fakeClient();
    accountDeps.client = () => fake.client;
    accountDeps.fetchPlayer = async (u) => u.toLowerCase();
    // Keep the landing list from hitting the network.
    const search = useRecent.getState().search;
    const searched: string[] = [];
    useRecent.setState({ search: async (u: string) => void searched.push(u) });

    initAccount();
    expect(useAccount.getState().status).toBe('loading');
    fake.emit({ user: { id: 'u1', email: 'a@b.c' } });
    await until(() => useAccount.getState().status === 'signedIn');
    expect(useAccount.getState().chesscom).toBeNull();
    // A new account is offered the tutorial.
    await until(() => useAccount.getState().profileLoaded);
    expect(useTutorial.getState().welcome).toBe('u1');

    await useAccount.getState().link('MrFish');
    expect(fake.tables.profiles).toEqual([expect.objectContaining({ id: 'u1', chesscom_username: 'mrfish' })]);
    expect(searched).toEqual(['mrfish']);

    // The quick pass finishes a game in the linked player's list: it is saved once.
    useRecent.setState({
      listedFor: 'mrfish',
      status: 'ready',
      entries: [{ info: {} as never, game: null, status: 'done', done: 1, total: 1, accuracy: null, stat: stat('g1') }],
    });
    await until(() => fake.tables.game_stats!.length === 1);
    await saveFinished();
    expect(fake.tables.game_stats).toHaveLength(1);
    expect(fake.tables.game_stats![0]).toMatchObject({ user_id: 'u1', game_id: 'g1', chesscom_username: 'mrfish', accuracy: 81 });
    expect(useAccount.getState().stats.map((s) => s.gameId)).toEqual(['g1']);

    // Another player's list is never saved to this account.
    useRecent.setState({
      listedFor: 'someone',
      entries: [{ info: {} as never, game: null, status: 'done', done: 1, total: 1, accuracy: null, stat: stat('g2') }],
    });
    await saveFinished();
    expect(fake.tables.game_stats).toHaveLength(1);

    // A fresh session reads the saved rows back.
    useAccount.setState({ stats: [], statsStatus: 'idle' });
    await useAccount.getState().loadStats();
    expect(useAccount.getState().stats).toEqual([stat('g1')]);

    await useAccount.getState().signOut();
    await until(() => useAccount.getState().status === 'signedOut');
    expect(useAccount.getState().stats).toEqual([]);
    useRecent.setState({ search });
  });

  it('signs in with a password and reports sign-up confirmation', async () => {
    const fake = fakeClient();
    accountDeps.client = () => fake.client;
    initAccount();
    await expect(useAccount.getState().signIn('bad@x.y', 'nope')).rejects.toThrow('Wrong email or password.');
    expect(await useAccount.getState().signUp('new@x.y', 'longenough')).toBe('signedIn');
    expect(await useAccount.getState().signUp('confirm@x.y', 'longenough')).toBe('confirm');
    await useAccount.getState().signIn('a@b.c', 'secret123');
    await until(() => useAccount.getState().status === 'signedIn');
    expect(useAccount.getState().user?.email).toBe('a@b.c');
  });

  it('keeps a linked player through a visit without a connection, and loads the rest once it is back', async () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
    const search = useRecent.getState().search;
    useRecent.setState({ search: async () => {} });
    const user = { id: 'u2', email: 'a@b.c' };
    const fake = fakeClient();
    accountDeps.client = () => fake.client;
    fake.tables.profiles!.push({ id: 'u2', chesscom_username: 'mrfish' });
    initAccount();
    fake.emit({ user });
    await until(() => useAccount.getState().statsStatus === 'ready');
    fake.emit(null);
    await until(() => useAccount.getState().status === 'signedOut');

    // The next visit: an expired session that can't be renewed.
    fake.net.session = false;
    accountDeps.storedUser = () => user;
    initAccount();
    expect(useAccount.getState()).toMatchObject({ status: 'signedIn', chesscom: 'mrfish', profileLoaded: true });
    fake.started(null);
    await until(() => useAccount.getState().statsStatus === 'error');
    expect(useAccount.getState()).toMatchObject({ status: 'signedIn', chesscom: 'mrfish' });
    expect(useAccount.getState().error).toMatch(/can’t be reached/);

    fake.net.session = true;
    fake.emit({ user });
    await until(() => useAccount.getState().statsStatus === 'ready');
    expect(useAccount.getState().error).toBeNull();

    // A failed save isn't repeated on every step of the analysis.
    fake.net.down = true;
    const entry = { info: {} as never, game: null, status: 'done' as const, done: 1, total: 1, accuracy: null, stat: stat('g9') };
    const before = fake.net.upserts;
    for (let i = 0; i < 5; i++) {
      useRecent.setState({ listedFor: 'mrfish', status: 'ready', entries: [{ ...entry }] });
      await saveFinished();
    }
    expect(fake.net.upserts).toBe(before + 1);
    expect(useAccount.getState().error).toMatch(/^Couldn’t save your stats/);

    useRecent.setState({ search, listedFor: null, entries: [] });
    accountDeps.storedUser = () => null;
    vi.unstubAllGlobals();
  });

  it('never takes an unreadable account for an unlinked one', async () => {
    const fake = fakeClient();
    accountDeps.client = () => fake.client;
    fake.tables.profiles!.push({ id: 'u3', chesscom_username: 'mrfish' });
    fake.net.down = true;
    useAccount.setState({ error: null, profileLoaded: false });
    initAccount();
    fake.emit({ user: { id: 'u3', email: 'a@b.c' } });
    await until(() => useAccount.getState().error !== null);
    expect(useAccount.getState()).toMatchObject({ status: 'signedIn', profileLoaded: false });
  });

  it('stays disabled without a Supabase project', () => {
    accountDeps.client = () => null;
    initAccount();
    expect(useAccount.getState()).toMatchObject({ enabled: false, status: 'signedOut' });
  });
});
