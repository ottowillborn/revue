import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useAccount } from '../store/account';
import { SPRING } from './motion';

/** Email magic-link form. */
export function SignInForm({ onSent }: { onSent?: () => void }) {
  const sendMagicLink = useAccount((s) => s.sendMagicLink);
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid || state === 'sending') return;
    setState('sending');
    setError(null);
    try {
      await sendMagicLink(email);
      setState('sent');
      onSent?.();
    } catch (err) {
      setState('idle');
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  if (state === 'sent') {
    return (
      <p className="text-sm text-ink-300" role="status">
        Check <span className="text-ink-100">{email.trim()}</span> for a sign-in link. It opens ReVue signed in.
      </p>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-2">
      <label htmlFor="signin-email" className="block text-sm text-ink-300">
        Email
      </label>
      <input
        id="signin-email"
        type="email"
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="you@example.com"
        className="w-full rounded-md border border-ink-700 bg-ink-950 px-3 py-1.5 text-sm text-ink-100 placeholder:text-ink-600 focus:border-ember focus:outline-none pointer-coarse:py-2.5"
      />
      {error && (
        <p role="alert" className="text-xs text-rose-300">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={!valid || state === 'sending'}
        className="w-full rounded-md bg-ember px-3 py-1.5 text-sm font-medium text-ink-950 hover:opacity-90 disabled:opacity-40 pointer-coarse:py-2.5"
      >
        {state === 'sending' ? 'Sending…' : 'Email me a sign-in link'}
      </button>
      <p className="text-xs text-ink-400">No password. New here? The same link creates your account.</p>
    </form>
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
