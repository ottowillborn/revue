import { useAccount } from './store/account';

/** Longest the loading screen waits for the account; the page has its own loading state after that. */
const MAX_MS = 2500;

const ready = (s: ReturnType<typeof useAccount.getState>) => !s.enabled || s.status === 'signedOut' || (s.status === 'signedIn' && s.profileLoaded);

/** Lifts index.html's loading screen once the eye has opened and blinked, and there is a page to show. */
export async function liftSplash() {
  const splash = document.getElementById('splash');
  if (!splash) return;
  const blinked = Promise.allSettled(splash.getAnimations({ subtree: true }).map((a) => a.finished));
  const loaded = new Promise<void>((resolve) => {
    if (ready(useAccount.getState())) return resolve();
    const stop = useAccount.subscribe((s) => {
      if (!ready(s)) return;
      stop();
      resolve();
    });
  });
  await Promise.race([Promise.all([blinked, loaded]), new Promise((r) => setTimeout(r, MAX_MS))]);
  splash.classList.add('splash-out');
  setTimeout(() => splash.remove(), 220);
}
