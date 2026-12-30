import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useAccount } from '../store/account';
import { SPRING } from './motion';

/** Google's standard "G" mark, as its sign-in branding guidelines ask. */
function GoogleG() {
  return (
    <svg viewBox="0 0 48 48" className="h-4 w-4" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

/** Sign in with Google (no emails, so no email rate limits). */
export function SignInForm() {
  const signInWithGoogle = useAccount((s) => s.signInWithGoogle);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setBusy(false);
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => void go()}
        disabled={busy}
        className="flex w-full items-center justify-center gap-2 rounded-md border border-ink-600 bg-white px-3 py-2 text-sm font-medium text-[#1f1f1f] hover:bg-ink-100 disabled:opacity-60 pointer-coarse:py-2.5"
      >
        <GoogleG />
        {busy ? 'Opening Google…' : 'Sign in with Google'}
      </button>
      {error && (
        <p role="alert" className="text-xs text-rose-300">
          {error}
        </p>
      )}
      <p className="text-xs text-ink-400">Keeps your stats in an account. New here? This creates one.</p>
    </div>
  );
}

/** Header control: Sign in, or the signed-in menu (Stats, Sign out). */
export function AccountMenu() {
  const enabled = useAccount((s) => s.enabled);
  const status = useAccount((s) => s.status);
  const user = useAccount((s) => s.user);
  const chesscom = useAccount((s) => s.chesscom);
  const setView = useAccount((s) => s.setView);
  const signOut = useAccount((s) => s.signOut);
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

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
  const btn = 'whitespace-nowrap rounded-md px-2 py-1.5 sm:px-3 text-sm text-ink-300 hover:bg-ink-800 hover:text-ink-100 pointer-coarse:min-h-11';

  return (
    <div className="relative" ref={panel}>
      <div className="flex items-center">
        {signedIn && (
          <button type="button" className={`${btn} hidden sm:block`} onClick={() => setView('stats')}>
            Stats
          </button>
        )}
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className={btn}>
          {signedIn ? 'Account' : 'Sign in'}
        </button>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label={signedIn ? 'Account' : 'Sign in'}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={SPRING}
            className="absolute right-0 z-30 mt-1 w-72 rounded-xl border border-ink-700 bg-ink-900 p-4 shadow-2xl"
          >
            {signedIn ? (
              <div className="space-y-3 text-sm">
                <div>
                  <p className="text-xs text-ink-400">Signed in as</p>
                  <p className="truncate text-ink-100">{user?.email ?? 'your account'}</p>
                </div>
                <div>
                  <p className="text-xs text-ink-400">Chess.com</p>
                  <p className="text-ink-100">{chesscom ?? 'not linked'}</p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setView('stats');
                      setOpen(false);
                    }}
                    className="flex-1 rounded-md bg-ink-800 px-3 py-1.5 text-ink-100 hover:bg-ink-700 pointer-coarse:py-2.5"
                  >
                    {chesscom ? 'My stats' : 'Link Chess.com'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      void signOut();
                    }}
                    className="rounded-md px-3 py-1.5 text-ink-300 hover:bg-ink-800 hover:text-ink-100 pointer-coarse:py-2.5"
                  >
                    Sign out
                  </button>
                </div>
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
