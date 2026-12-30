import { create } from 'zustand';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { fetchPlayer } from '../lib/chesscom';
import { STATS_VERSION, fromRow, toRow, type GameStat, type GameStatRow } from '../lib/stats';
import { useRecent } from './recent';
import { useGame } from './game';
import { useTutorial } from './tutorial';

/**
 * Accounts (Supabase auth, email + password) and the player's saved stats.
 *
 * Signing in with a linked Chess.com username syncs: the landing page lists
 * that player's recent games, the background quick pass analyzes them, and
 * each finished game is saved as a `game_stats` row. Rows build up over
 * visits, so the stats page covers more than the latest 20 games.
 */

/** home: the dashboard (or the landing page when signed out). analyze: look up any player or paste a PGN. train: puzzles and opening drill. ladder: the puzzle ladder (signed in only). */
export type View = 'home' | 'analyze' | 'train' | 'ladder';

export interface AccountUser {
  id: string;
  email: string | null;
}

interface AccountState {
  /** False when the build has no Supabase project: account UI stays hidden. */
  enabled: boolean;
  status: 'loading' | 'signedOut' | 'signedIn';
  user: AccountUser | null;
  /** The linked Chess.com username, lowercase. */
  chesscom: string | null;
  /** The signed-in user's profile has been read (so `chesscom` is known). */
  profileLoaded: boolean;
  stats: GameStat[];
  statsStatus: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
  view: View;

  signIn: (email: string, password: string) => Promise<void>;
  /** Creates the account. Resolves 'signedIn', or 'confirm' when the project still requires email confirmation. */
  signUp: (email: string, password: string) => Promise<'signedIn' | 'confirm'>;
  signOut: () => Promise<void>;
  link: (username: string) => Promise<void>;
  unlink: () => Promise<void>;
  loadStats: () => Promise<void>;
  setView: (view: View) => void;
}

/** Overridable for tests. */
export const accountDeps: { client: () => SupabaseClient | null; fetchPlayer: typeof fetchPlayer } = {
  client: () => supabase,
  fetchPlayer,
};

function db(): SupabaseClient {
  const c = accountDeps.client();
  if (!c) throw new Error('Accounts aren’t set up in this build.');
  return c;
}

const message = (e: unknown) => (e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String(e.message) : String(e));

export const useAccount = create<AccountState>((set, get) => ({
  enabled: accountDeps.client() !== null,
  status: accountDeps.client() ? 'loading' : 'signedOut',
  user: null,
  chesscom: null,
  profileLoaded: false,
  stats: [],
  statsStatus: 'idle',
  error: null,
  view: 'home',

  async signIn(email, password) {
    const { error } = await db().auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Wrong email or password.' : error.message);
  },

  async signUp(email, password) {
    const { data, error } = await db().auth.signUp({ email: email.trim(), password });
    if (error) throw new Error(error.message);
    // With "Confirm email" off in Supabase, sign-up returns a session right away.
    return data.session ? 'signedIn' : 'confirm';
  },

  async signOut() {
    await db().auth.signOut();
    set({ view: 'home' });
  },

  async link(username) {
    const user = get().user;
    if (!user) throw new Error('Sign in first.');
    const name = await accountDeps.fetchPlayer(username);
    const { error } = await db()
      .from('profiles')
      .upsert({ id: user.id, chesscom_username: name, updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
    set({ chesscom: name, profileLoaded: true, stats: [], statsStatus: 'idle', view: 'home' });
    sent.clear();
    await get().loadStats();
    startSync();
  },

  async unlink() {
    const user = get().user;
    if (!user) return;
    const { error } = await db()
      .from('profiles')
      .upsert({ id: user.id, chesscom_username: null, updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
    set({ chesscom: null, stats: [], statsStatus: 'idle' });
  },

  async loadStats() {
    const { user, chesscom } = get();
    if (!user || !chesscom) return;
    set({ statsStatus: 'loading', error: null });
    const { data, error } = await db()
      .from('game_stats')
      .select('*')
      .eq('chesscom_username', chesscom)
      .order('played_at', { ascending: false })
      .limit(1000);
    if (get().chesscom !== chesscom) return;
    if (error) {
      set({ statsStatus: 'error', error: error.message });
      return;
    }
    const rows = (data ?? []) as GameStatRow[];
    // Rows from an older summary are saved again when their game is next listed.
    for (const r of rows) if ((r.stats_version ?? 0) >= STATS_VERSION) sent.add(r.game_id);
    // Keep anything saved locally while the query ran.
    const fetched = rows.map(fromRow);
    const ids = new Set(fetched.map((s) => s.gameId));
    set((s) => ({ statsStatus: 'ready', stats: [...s.stats.filter((x) => !ids.has(x.gameId)), ...fetched] }));
  },

  setView(view) {
    if (useGame.getState().game) useGame.getState().closeGame();
    set({ view });
  },
}));

// ---------------------------------------------------------------------------
// Session: load the profile when someone signs in.

async function onSession(user: AccountUser | null) {
  if (!user) {
    // A signed-out reload keeps its page; signing out, or a page that needs an account, goes home.
    const { status, view } = useAccount.getState();
    sent.clear();
    useTutorial.getState().reset();
    useAccount.setState({
      status: 'signedOut',
      user: null,
      chesscom: null,
      profileLoaded: false,
      stats: [],
      statsStatus: 'idle',
      error: null,
      view: status === 'signedIn' || view === 'ladder' ? 'home' : view,
    });
    return;
  }
  if (useAccount.getState().user?.id === user.id && useAccount.getState().status === 'signedIn') return;
  useAccount.setState({ status: 'signedIn', user, error: null, profileLoaded: false });
  const { data, error } = await db().from('profiles').select('chesscom_username').eq('id', user.id).maybeSingle();
  if (useAccount.getState().user?.id !== user.id) return;
  if (error) {
    useAccount.setState({ error: error.message, profileLoaded: true });
    return;
  }
  const chesscom = (data?.chesscom_username as string | null | undefined) ?? null;
  useAccount.setState({ chesscom, profileLoaded: true });
  // No profile row yet: a brand-new account (unlinking keeps the row).
  if (!data) useTutorial.getState().offer(user.id);
  if (chesscom) {
    await useAccount.getState().loadStats();
    startSync();
  }
}

/** Wires the auth listener. Called once at startup (and by tests with a fake client). */
export function initAccount() {
  const c = accountDeps.client();
  useAccount.setState({ enabled: c !== null, status: c ? 'loading' : 'signedOut' });
  if (!c) return;
  c.auth.onAuthStateChange((_event, session) => {
    const user = session?.user ? { id: session.user.id, email: session.user.email ?? null } : null;
    // Supabase warns against awaiting its own calls inside this callback.
    setTimeout(() => {
      void onSession(user).catch((e) => useAccount.setState({ error: message(e) }));
    }, 0);
  });
}

// ---------------------------------------------------------------------------
// Sync: list the linked player's games and save each analyzed one.

/** Game ids already saved (or being saved) this session. */
const sent = new Set<string>();

/** Lists the linked player's recent games on the landing page so the quick pass analyzes them. */
export function startSync() {
  const { chesscom, status } = useAccount.getState();
  if (status !== 'signedIn' || !chesscom) return;
  const recent = useRecent.getState();
  // A reload on Analyze keeps the player listed there; the dashboard syncs when it opens.
  if (useAccount.getState().view === 'analyze' && recent.listedFor && recent.listedFor !== chesscom) return;
  if (recent.listedFor === chesscom && recent.status !== 'error') {
    void saveFinished();
    return;
  }
  void recent.search(chesscom);
}

let saving: Promise<void> = Promise.resolve();

/** Saves every analyzed entry of the linked player's list that isn't saved yet. */
export function saveFinished(): Promise<void> {
  saving = saving.then(async () => {
    const { user, chesscom } = useAccount.getState();
    const recent = useRecent.getState();
    if (!user || !chesscom || recent.listedFor !== chesscom) return;
    const fresh = recent.entries.map((e) => e.stat).filter((s): s is GameStat => !!s && !sent.has(s.gameId));
    if (!fresh.length) return;
    for (const s of fresh) sent.add(s.gameId);
    const rows = fresh.map((s) => ({ ...toRow(s), user_id: user.id }));
    const { error } = await db().from('game_stats').upsert(rows, { onConflict: 'user_id,game_id' });
    if (error) {
      for (const s of fresh) sent.delete(s.gameId);
      useAccount.setState({ error: `Couldn’t save stats: ${error.message}` });
      return;
    }
    if (useAccount.getState().chesscom !== chesscom) return;
    const ids = new Set(fresh.map((s) => s.gameId));
    useAccount.setState((st) => ({ stats: [...fresh, ...st.stats.filter((x) => !ids.has(x.gameId))] }));
  });
  return saving;
}

useRecent.subscribe((s, p) => {
  if (s.entries !== p.entries && s.entries.some((e) => e.stat && !sent.has(e.stat.gameId))) void saveFinished();
});
