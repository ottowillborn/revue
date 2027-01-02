import { useEffect, useState, type FormEvent } from 'react';
import { useAccount } from '../store/account';
import { useGame } from '../store/game';
import { useGameStreak } from '../store/gameStreak';
import { streakLong, streakShort } from '../lib/gameStreak';
import { usePopover } from '../hooks/usePopover';
import { Icon } from './icons';

export const MIN_PASSWORD = 8;

/** Email + password: sign in, or create an account. */
export function SignInForm({ initialMode = 'signin' }: { initialMode?: 'signin' | 'signup' }) {
  const signIn = useAccount((s) => s.signIn);
  const signUp = useAccount((s) => s.signUp);
  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const signup = mode === 'signup';

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const missing = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
      ? 'Enter your email address.'
      : !password
        ? 'Enter your password.'
        : signup && password.length < MIN_PASSWORD
          ? `Use at least ${MIN_PASSWORD} characters for the password.`
          : null;
    setNote(null);
    setError(missing);
    if (missing) return;
    setBusy(true);
    try {
      if (signup) {
        const r = await signUp(email, password);
        if (r === 'confirm') setNote('Account created. Confirm it from the email Supabase sent, then sign in.');
      } else {
        await signIn(email, password);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const field =
    'w-full rounded-md border border-ink-700 bg-ink-950 px-3 py-1.5 text-sm text-ink-100 placeholder:text-ink-600 focus:border-ember focus:outline-none pointer-coarse:py-2.5';
  return (
    <form onSubmit={submit} noValidate className="space-y-2">
      <label className="block text-sm text-ink-300">
        Email
        <input
          type="email"
          name="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          className={`${field} mt-1`}
        />
      </label>
      <label className="block text-sm text-ink-300">
        Password
        <input
          type="password"
          name="password"
          autoComplete={signup ? 'new-password' : 'current-password'}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={signup ? `At least ${MIN_PASSWORD} characters` : ''}
          className={`${field} mt-1`}
        />
      </label>
      {error && (
        <p role="alert" className="text-xs text-rose-300">
          {error}
        </p>
      )}
      {note && (
        <p role="status" className="text-xs text-ink-300">
          {note}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className="w-full rounded-md bg-ember px-3 py-1.5 text-sm font-medium text-ink-950 hover:opacity-90 disabled:opacity-40 pointer-coarse:py-2.5"
      >
        {busy ? (signup ? 'Creating account…' : 'Signing in…') : signup ? 'Create account' : 'Sign in'}
      </button>
      <p className="text-xs text-ink-400">
        {signup ? 'Have an account? ' : 'New here? '}
        <button
          type="button"
          onClick={() => {
            setMode(signup ? 'signin' : 'signup');
            setError(null);
            setNote(null);
          }}
          className="text-ink-200 underline-offset-2 hover:underline"
        >
          {signup ? 'Sign in' : 'Create an account'}
        </button>
      </p>
    </form>
  );
}

/** Header control: Sign in, or the signed-in player: goes to their page, and opens the account menu once there. */
export function AccountMenu() {
  const enabled = useAccount((s) => s.enabled);
  const status = useAccount((s) => s.status);
  const user = useAccount((s) => s.user);
  const chesscom = useAccount((s) => s.chesscom);
  const setView = useAccount((s) => s.setView);
  const atHome = useAccount((s) => s.view === 'home');
  const inGame = useGame((s) => s.game !== null);
  const streak = useGameStreak((s) => s.streak);
  const signOut = useAccount((s) => s.signOut);
  const unlink = useAccount((s) => s.unlink);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const panel = usePopover<HTMLDivElement>(open, setOpen);

  // Signing in (or out) closes the menu.
  useEffect(() => setOpen(false), [status]);
  useEffect(() => setFailed(null), [open]);

  async function change() {
    setBusy(true);
    setFailed(null);
    try {
      await unlink();
      setOpen(false);
    } catch (e) {
      setFailed(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  if (!enabled || status === 'loading') return null;
  const signedIn = status === 'signedIn';
  const goesHome = signedIn && (!atHome || inGame);
  const action = goesHome ? 'Your games' : signedIn ? 'Account' : 'Sign in';
  const tint = streak?.outcome === 'win' ? 'text-emerald-300' : 'text-rose-300';
  const btn = 'whitespace-nowrap rounded-md px-2 py-1.5 md:px-3 text-sm text-ink-300 hover:bg-ink-800 hover:text-ink-100 pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:max-[429px]:min-w-9 pointer-coarse:max-[429px]:px-1';

  return (
    <div className="relative" ref={panel}>
      <button
        type="button"
        onClick={() => (goesHome ? setView('home') : setOpen((o) => !o))}
        aria-expanded={goesHome ? undefined : open}
        aria-label={streak ? `${action}, ${streakLong(streak)}` : action}
        title={streak ? `${action}: ${streakLong(streak)}` : action}
        className={`${btn} flex items-center justify-center gap-1.5`}
      >
        <span className="relative">
          <Icon name="user" className="h-5 w-5 md:h-4 md:w-4" />
          {/* Without room for the name, over the icon's corner, so the header doesn't move when it appears. */}
          {streak && (
            <span aria-hidden className={`absolute -top-1.5 ${streak.more ? 'left-1.5' : 'left-3'} rounded-full bg-ink-800 px-1 text-[9px] font-semibold leading-3.5 tabular lg:hidden ${tint}`}>
              {streakShort(streak)}
            </span>
          )}
        </span>
        <span className="hidden max-w-[9rem] truncate lg:inline">{signedIn ? (chesscom ?? 'Account') : 'Sign in'}</span>
        {streak && (
          <span aria-hidden className={`hidden rounded bg-ink-800 px-1.5 py-0.5 text-xs font-medium leading-none tabular lg:inline ${tint}`}>
            {streakShort(streak)}
          </span>
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={signedIn ? 'Account' : 'Sign in'}
          className="enter absolute -right-11 z-30 mt-1 w-72 sm:right-0 rounded-xl border border-ink-700 bg-ink-900 p-4 shadow-2xl"
        >
          {signedIn ? (
            <div className="space-y-3 text-sm">
              <div>
                <p className="text-xs text-ink-400">Signed in as</p>
                <p className="truncate text-ink-100">{user?.email ?? 'your account'}</p>
              </div>
              <div className="flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs text-ink-400">Chess.com</p>
                  <p className="truncate text-ink-100">{chesscom ?? 'not linked'}</p>
                </div>
                {chesscom && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void change()}
                    className="shrink-0 text-xs text-ink-400 hover:text-ink-100 hover:underline disabled:opacity-40 pointer-coarse:py-3"
                  >
                    Change
                  </button>
                )}
              </div>
              {failed && (
                <p role="alert" className="text-xs text-rose-300">
                  {failed}
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  void signOut();
                }}
                className="w-full rounded-md bg-ink-800 px-3 py-1.5 text-ink-100 hover:bg-ink-700 pointer-coarse:py-2.5"
              >
                Sign out
              </button>
            </div>
          ) : (
            <SignInForm />
          )}
        </div>
      )}
    </div>
  );
}
