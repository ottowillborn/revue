import { create } from 'zustand';
import { version as latest } from '../../extension/manifest.json';
import { isOlder } from '../lib/platform';
import { isFlagChange } from '../lib/flags';
import { receiveFlags, useFlags } from './flags';
import { useRecent } from './recent';

/** Whether the extension is in this browser: it says so on every page load. */
export const useExtension = create<{ installed: boolean; /** A newer one came with this version of ReVue. */ outdated: boolean }>(() => ({
  installed: false,
  outdated: false,
}));

/**
 * Takes in the games flagged on Chess.com with the browser extension, whose
 * side is extension/revue.js. It keeps each one until told it is saved here.
 * Called once at startup.
 */
export function startFlagBridge() {
  const post = (data: unknown) => window.postMessage(data, location.origin);
  window.addEventListener('message', (e: MessageEvent<{ type?: unknown; flags?: unknown; version?: unknown } | null>) => {
    if (e.source !== window || e.origin !== location.origin) return;
    if (e.data?.type === 'revue:extension') {
      // Before 1.2.0 it didn't say which version it was.
      const { version } = e.data;
      useExtension.setState({ installed: true, outdated: typeof version !== 'string' || isOlder(version, latest) });
    }
    if (e.data?.type !== 'revue:flags' || !Array.isArray(e.data.flags)) return;
    const changes = e.data.flags.filter(isFlagChange);
    if (!changes.length) return;
    const { entries, refresh } = useRecent.getState();
    if (!receiveFlags(changes, entries.map((x) => x.info))) return;
    post({ type: 'revue:flags-saved', flags: changes.map(({ key, at }) => ({ key, at })) });
    // Most likely just played, so not listed yet.
    const { flags } = useFlags.getState();
    if (changes.some((c) => flags[c.key] && !flags[c.key]!.game)) void refresh();
  });
  post({ type: 'revue:ready' });
}
