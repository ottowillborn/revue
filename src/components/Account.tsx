import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useAccount } from '../store/account';
import { useGame } from '../store/game';
import { SPRING } from './motion';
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
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && password.length >= (signup ? MIN_PASSWORD : 1);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    setNote(null);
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
    <form onSubmit={submit} className="space-y-2">
      <label className="block text-sm text-ink-300">
        Email
        <input
          type="email"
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
        disabled={!valid || busy}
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
  const signOut = useAccount((s) => s.signOut);
  const unlink = useAccount((s) => s.unlink);
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  // Signing in (or out) closes the menu.
  useEffect(() => setOpen(false), [status]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (panel.current && !panel.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!enabled || status === 'loading') return null;
  const signedIn = status === 'signedIn';
  const goesHome = signedIn && (!atHome || inGame);
  const btn = 'whitespace-nowrap rounded-md px-2 py-1.5 sm:px-3 text-sm text-ink-300 hover:bg-ink-800 hover:text-ink-100 pointer-coarse:min-h-11';

  return (
    <div className="relative" ref={panel}>
      <button
        type="button"
        onClick={() => (goesHome ? setView('home') : setOpen((o) => !o))}
        aria-expanded={goesHome ? undefined : open}
        aria-label={goesHome ? 'Your games' : signedIn ? 'Account' : undefined}
        title={goesHome ? 'Your games' : undefined}
        className={`${btn} flex items-center gap-1.5`}
      >
        {signedIn ? (
          <>
            <Icon name="user" className="h-4 w-4" />
            <span className="hidden max-w-[9rem] truncate sm:inline">{chesscom ?? 'Account'}</span>
          </>
        ) : (
          'Sign in'
        )}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label={signedIn ? 'Account' : 'Sign in'}
            initial={{ opacity: 0, y: -4, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.97 }}
            transition={SPRING}
            className="absolute right-0 z-30 origin-top-right mt-1 w-72 rounded-xl border border-ink-700 bg-ink-900 p-4 shadow-2xl"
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
                      onClick={() => {
                        setOpen(false);
                        setView('home');
                        void unlink();
                      }}
                      className="shrink-0 text-xs text-ink-400 hover:text-ink-100 hover:underline"
                    >
                      Change
                    </button>
                  )}
                </div>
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
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
