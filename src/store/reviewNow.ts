import { create } from 'zustand';
import type { RecentGame } from '../lib/chesscom';
import { gameKey } from '../lib/flags';
import { pageGame } from '../lib/pageGame';
import { useAccount } from './account';
import { useGame } from './game';
import { openInfo, recentDeps, useRecent } from './recent';

/**
 * "Review now" in the browser extension opens ReVue at #review=live/123. The
 * extension has the game itself (extension/revue.js); without it, the game is
 * looked up in the public API, which lists new games with some delay.
 */
export const useReviewNow = create<{ status: 'idle' | 'opening' | 'error'; error: string | null }>(() => ({ status: 'idle', error: null }));

/** How long the extension has to answer. */
export const EXTENSION_MS = 2500;
/** Waits before each look at the public API. */
const LOOKUPS_MS = [0, 4000, 8000];

const username = () => useAccount.getState().chesscom || useRecent.getState().username;
const idle = () => useReviewNow.setState({ status: 'idle', error: null });
const opening = () => useReviewNow.getState().status === 'opening';
const fail = (error: string) => useReviewNow.setState({ status: 'error', error });

async function lookUp(key: string) {
  const same = (g: RecentGame) => gameKey(g.url) === key;
  let problem = 'Chess.com hasn’t published this game yet. It will be in your list in a few minutes.';
  for (const wait of LOOKUPS_MS) {
    await new Promise((r) => setTimeout(r, wait));
    if (!opening()) return;
    const name = username();
    if (!name) return fail('Couldn’t read the game from Chess.com. Look up your username once, then try again.');
    try {
      const info = (await recentDeps.fetch(name, { fresh: true, keep: same })).find(same);
      if (!opening()) return;
      if (info) {
        if (!openInfo(info)) fail('This game can’t be read.');
        return;
      }
    } catch (e) {
      problem = e instanceof Error ? e.message : String(e);
    }
  }
  if (opening()) fail(problem);
}

/** Called once at startup, before the page is rendered. */
export function startReviewNow() {
  const key = /^#review=((?:live|daily)\/\d+)$/.exec(location.hash)?.[1];
  if (!key) return;
  // A reload comes back to the open game by itself.
  history.replaceState(history.state, '', location.pathname + location.search);
  useReviewNow.setState({ status: 'opening', error: null });
  // Opened, or the user went elsewhere.
  const stops = [
    useGame.subscribe((s) => s.game && done()),
    useAccount.subscribe((s, p) => s.view !== p.view && done()),
  ];
  const done = () => {
    for (const stop of stops) stop();
    idle();
  };

  const ask = () => window.postMessage({ type: 'revue:get-review', key }, location.origin);
  const settle = () => {
    clearTimeout(timer);
    window.removeEventListener('message', onMessage);
  };
  const onMessage = (e: MessageEvent<{ type?: unknown; key?: unknown; data?: unknown; bottom?: unknown; at?: unknown } | null>) => {
    if (e.source !== window || e.origin !== location.origin) return;
    if (e.data?.type === 'revue:extension') ask();
    if (e.data?.type !== 'revue:review' || e.data.key !== key) return;
    settle();
    if (!opening()) return;
    const { data, bottom, at } = e.data;
    const info = pageGame(key, data, { username: username(), bottom: bottom === 'b' ? 'b' : 'w', at: typeof at === 'number' ? at : Date.now() });
    if (!info || !openInfo(info)) void lookUp(key);
  };
  const timer = setTimeout(() => {
    settle();
    void lookUp(key);
  }, EXTENSION_MS);
  window.addEventListener('message', onMessage);
  ask();
}
