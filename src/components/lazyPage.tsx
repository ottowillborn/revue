import { useEffect, useReducer, useState, type ComponentType } from 'react';
import { create } from 'zustand';
import { PRIMARY } from './train/shared';
import { Loading } from './Eye';

/** Pages on screen whose code is still loading: the loading screen waits for them. */
export const usePagesLoading = create<{ count: number }>(() => ({ count: 0 }));
const counted = (by: 1 | -1) => usePagesLoading.setState((s) => ({ count: s.count + by }));

const RELOADED_KEY = 'revue.reloaded';
const RELOAD_AGAIN_MS = 60_000;

/** A new release replaces the files an open tab would ask for; loading the page again gets the new ones, on the same page. False right after doing so, or offline. */
function reloadOnce(): boolean {
  if (!navigator.onLine) return false;
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED_KEY)) < RELOAD_AGAIN_MS) return false;
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
  } catch {
    return false; // It couldn't be told from the next time.
  }
  location.reload();
  return true;
}

/**
 * A page whose code loads when it is first shown, or earlier with `preload`.
 * Once loaded it renders at once, which React.lazy doesn't: it would show the
 * fallback for a moment. `quiet`: nothing is shown until it has loaded.
 */
export function lazyPage<P extends object>(load: () => Promise<ComponentType<P>>, { quiet = false } = {}) {
  let Loaded: ComponentType<P> | null = null;
  let pending: Promise<void> | null = null;
  const preload = () =>
    (pending ??= load().then(
      (c) => void (Loaded = c),
      (e: unknown) => {
        pending = null;
        throw e;
      },
    ));

  function Page(props: P) {
    const [, loaded] = useReducer((n: number) => n + 1, 0);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
      if (Loaded) return;
      let mounted = true;
      counted(1);
      preload()
        // A moment's loss of connection, or a failed preload.
        .catch(() => preload())
        .then(
          () => mounted && loaded(),
          (e: unknown) => {
            console.warn('Page not loaded:', e);
            if (mounted && !quiet && !reloadOnce()) setFailed(true);
          },
        )
        .finally(() => counted(-1));
      return () => void (mounted = false);
    }, []);
    if (Loaded) return <Loaded {...props} />;
    if (quiet) return null;
    if (!failed) return <Loading className="late mt-16" />;
    return (
      <div role="alert" className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="text-xl font-semibold">This page couldn’t be loaded.</h1>
        <p className="mt-2 text-sm text-ink-300">Check your connection and try again.</p>
        <button type="button" onClick={() => location.reload()} className={`${PRIMARY} mt-6`}>
          Try again
        </button>
      </div>
    );
  }
  return Object.assign(Page, { preload });
}
