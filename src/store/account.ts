import { create } from 'zustand';
import type { SupabaseClient } from '@supabase/supabase-js';
import { accountError } from '../lib/accountError';
import { supabase, storedUser } from '../lib/supabase';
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
export type View = 'home' | 'analyze' | 'feed' | 'train' | 'ladder' | 'search';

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
  /** The signed-in user's profile has been read, now or on an earlier visit (so `chesscom` is known). When it can't be, this stays false with an `error`. */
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
  loadProfile: () => Promise<void>;
  loadStats: () => Promise<void>;
  setView: (view: View) => void;
}

/** Overridable for tests. */
export const accountDeps: { client: () => SupabaseClient | null; fetchPlayer: typeof fetchPlayer; storedUser: () => AccountUser | null } = {
  client: () => supabase,
  fetchPlayer,
  storedUser,
};

function db(): SupabaseClient {
  const c = accountDeps.client();
  if (!c) throw new Error('Accounts aren’t set up in this build.');
  return c;
}

/** Without a session, requests go out as nobody and find no rows: that must not pass for an empty account. */
async function requireSession() {
  const { data, error } = await db().auth.getSession();
  if (!data.session) throw error ?? new Error('Failed to fetch');
}

/** The linked username as last read, so the dashboard shows at once, and without a connection. */
const LINK_KEY = 'revue.account';
function savedLink(userId: string): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(LINK_KEY) ?? 'null') as { id?: unknown; chesscom?: unknown } | null;
    return v?.id === userId && typeof v.chesscom === 'string' ? v.chesscom : null;
  } catch {
    return null;
  }
}
function saveLink(userId: string, chesscom: string | null) {
  try {
    if (chesscom) localStorage.setItem(LINK_KEY, JSON.stringify({ id: userId, chesscom }));
    else localStorage.removeItem(LINK_KEY);
  } catch {
    /* ignore */
  }
}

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
    if (error) throw new Error(accountError(error));
  },

  async signUp(email, password) {
    const { data, error } = await db().auth.signUp({ email: email.trim(), password });
    if (error) throw new Error(accountError(error));
    // With "Confirm email" off in Supabase, sign-up returns a session right away.
    return data.session ? 'signedIn' : 'confirm';
  },

  async signOut() {
    // This browser only, and even without a connection.
    await db().auth.signOut({ scope: 'local' });
    set({ view: 'home' });
  },

  async link(username) {
    const user = get().user;
    if (!user) throw new Error('Sign in first.');
    const name = await accountDeps.fetchPlayer(username);
    const { error } = await db()
      .from('profiles')
      .upsert({ id: user.id, chesscom_username: name, updated_at: new Date().toISOString() });
    if (error) throw new Error(accountError(error));
    saveLink(user.id, name);
    set({ error: null, chesscom: name, profileLoaded: true, stats: [], statsStatus: 'idle', view: 'home' });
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
    if (error) throw new Error(accountError(error));
    saveLink(user.id, null);
    set({ chesscom: null, stats: [], statsStatus: 'idle', error: null });
  },

  async loadProfile() {
    const user = get().user;
    if (!user) return;
    set({ error: null });
    const { data, error } = await requireSession().then(
      () => db().from('profiles').select('chesscom_username').eq('id', user.id).maybeSingle(),
      (error: unknown) => ({ data: null, error }),
    );
    if (get().user?.id !== user.id) return;
    if (error) {
      // With the username known from before, only the stats are missing.
      set({ error: `Couldn’t load your account. ${accountError(error)}`, ...(get().profileLoaded ? { statsStatus: 'error' as const } : {}) });
      retrySoon();
      return;
    }
    const chesscom = (data?.chesscom_username as string | null | undefined) ?? null;
    saveLink(user.id, chesscom);
    if (chesscom !== get().chesscom) {
      sent.clear();
      set({ stats: [], statsStatus: 'idle' });
    }
    set({ chesscom, profileLoaded: true });
    // No profile row yet: a brand-new account (unlinking keeps the row).
    if (!data) useTutorial.getState().offer(user.id);
    if (chesscom) {
      await get().loadStats();
      startSync();
    }
  },

  async loadStats() {
    const { user, chesscom } = get();
    if (!user || !chesscom) return;
    set({ statsStatus: 'loading', error: null });
    const { data, error } = await requireSession().then(
      () => db().from('game_stats').select('*').eq('chesscom_username', chesscom).order('played_at', { ascending: false }).limit(1000),
      (error: unknown) => ({ data: null, error }),
    );
    if (get().chesscom !== chesscom || get().user?.id !== user.id) return;
    if (error) {
      set({ statsStatus: 'error', error: `Couldn’t load your saved stats. ${accountError(error)}` });
      retrySoon();
      return;
    }
    const rows = (data ?? []) as GameStatRow[];
    // Rows from an older summary are saved again when their game is next listed.
    for (const r of rows) if ((r.stats_version ?? 0) >= STATS_VERSION) sent.add(r.game_id);
    // Keep anything saved locally while the query ran.
    const fetched = rows.map(fromRow);
    const ids = new Set(fetched.map((s) => s.gameId));
    set((s) => ({ statsStatus: 'ready', stats: [...s.stats.filter((x) => !ids.has(x.gameId)), ...fetched] }));
    void saveFinished();
  },

  setView(view) {
    if (useGame.getState().game) useGame.getState().closeGame();
    set({ view });
  },
}));

// ---------------------------------------------------------------------------
// Session: load the profile when someone signs in.

async function onSession(user: AccountUser | null, renewed = false) {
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
  const was = useAccount.getState();
  if (was.user?.id === user.id && was.status === 'signedIn') {
    // The session is renewed: what failed without it can be loaded now.
    if (renewed) retryAccount();
    return;
  }
  sent.clear();
  retryAt = failures = 0;
  const known = savedLink(user.id);
  useAccount.setState({ status: 'signedIn', user, error: null, chesscom: known, profileLoaded: known !== null, stats: [], statsStatus: known ? 'loading' : 'idle' });
  // The games don't wait for the account.
  if (known) startSync();
  await useAccount.getState().loadProfile();
}

/** Wires the auth listener. Called once at startup (and by tests with a fake client). */
export function initAccount() {
  const c = accountDeps.client();
  useAccount.setState({ enabled: c !== null, status: c ? 'loading' : 'signedOut' });
  if (!c) return;
  c.auth.onAuthStateChange((event, session) => {
    const user = session?.user
      ? { id: session.user.id, email: session.user.email ?? null }
      : // An expired session that can't be renewed without a connection is kept, and renewed later. A refused one is removed.
        event === 'INITIAL_SESSION'
        ? accountDeps.storedUser()
        : null;
    // Supabase warns against awaiting its own calls inside this callback.
    setTimeout(() => {
      void onSession(user, session !== null).catch((e) => useAccount.setState({ error: accountError(e) }));
    }, 0);
  });
  // Renewing an expired session can take half a minute to fail: don't wait for it.
  const stored = accountDeps.storedUser();
  if (stored && savedLink(stored.id)) void onSession(stored).catch((e) => useAccount.setState({ error: accountError(e) }));
  if (typeof window !== 'undefined') window.addEventListener('online', retryAccount);
}

const RELOAD_MS = 30_000;
let reloadTimer: ReturnType<typeof setTimeout> | undefined;
function retrySoon() {
  clearTimeout(reloadTimer);
  reloadTimer = setTimeout(retryAccount, RELOAD_MS);
}

/** Loads again what couldn't be, and saves what wasn't. */
function retryAccount() {
  const { status, profileLoaded, statsStatus, error, loadProfile } = useAccount.getState();
  if (status !== 'signedIn') return;
  // Not while it is still loading.
  if (statsStatus === 'error' || (!profileLoaded && error)) void loadProfile();
  retryAt = 0;
  void saveFinished();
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
/** After a failed save, the next isn't tried before this time. */
let retryAt = 0;
let failures = 0;
const RETRY_MS = 15_000;
const RETRY_MAX_MS = 5 * 60_000;
const SAVE_FAILED = 'Couldn’t save your stats.';

/** Saves every analyzed entry of the linked player's list that isn't saved yet. */
export function saveFinished(): Promise<void> {
  saving = saving.then(async () => {
    const { user, chesscom, statsStatus } = useAccount.getState();
    const recent = useRecent.getState();
    // Until the saved ones are read, every game would be saved again.
    if (!user || !chesscom || statsStatus !== 'ready' || recent.listedFor !== chesscom) return;
    const fresh = recent.entries.map((e) => e.stat).filter((s): s is GameStat => !!s && !sent.has(s.gameId));
    if (!fresh.length || Date.now() < retryAt) return;
    for (const s of fresh) sent.add(s.gameId);
    const rows = fresh.map((s) => ({ ...toRow(s), user_id: user.id }));
    const { error } = await db().from('game_stats').upsert(rows, { onConflict: 'user_id,game_id' });
    if (error) {
      for (const s of fresh) sent.delete(s.gameId);
      const wait = Math.min(RETRY_MAX_MS, RETRY_MS * 2 ** failures++);
      retryAt = Date.now() + wait;
      setTimeout(() => void saveFinished(), wait + 50);
      if (useAccount.getState().user?.id === user.id) useAccount.setState({ error: `${SAVE_FAILED} ${accountError(error)}` });
      return;
    }
    failures = 0;
    if (useAccount.getState().error?.startsWith(SAVE_FAILED)) useAccount.setState({ error: null });
    if (useAccount.getState().chesscom !== chesscom) return;
    const ids = new Set(fresh.map((s) => s.gameId));
    useAccount.setState((st) => ({ stats: [...fresh, ...st.stats.filter((x) => !ids.has(x.gameId))] }));
  });
  return saving;
}

useRecent.subscribe((s, p) => {
  if (s.entries !== p.entries && Date.now() >= retryAt && s.entries.some((e) => e.stat && !sent.has(e.stat.gameId))) void saveFinished();
});
