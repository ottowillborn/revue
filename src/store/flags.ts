import { create } from 'zustand';
import type { RecentGame } from '../lib/chesscom';
import { applyChanges, fillIn, gameKey, loadFlags, saveFlags, type FlagChange, type Flags } from '../lib/flags';

/** Flagged games (see src/lib/flags.ts). */
export const useFlags = create<{ flags: Flags; /** Ids of the listed ones. */ ids: ReadonlySet<string> }>(() => state(loadFlags()));

function state(flags: Flags) {
  return { flags, ids: new Set(Object.values(flags).flatMap((f) => (f.game ? [f.game.id] : []))) };
}

/** Changes the stored flags, which another tab may have changed since. False when they couldn't be saved. */
function update(change: (flags: Flags) => Flags): boolean {
  const before = loadFlags();
  const next = change(before);
  if (next === before) return true;
  const saved = saveFlags(next);
  useFlags.setState(state(next));
  return saved;
}

export function toggleFlag(game: RecentGame) {
  const key = gameKey(game.url);
  if (!key) return;
  const flagged = !useFlags.getState().ids.has(game.id);
  update((f) => fillIn(applyChanges(f, [{ key, flagged, at: Date.now() }]), [game]));
}

/** Choices made on Chess.com; `listed` are the games to find them among. */
export const receiveFlags = (changes: readonly FlagChange[], listed: readonly RecentGame[]) =>
  update((f) => fillIn(applyChanges(f, changes), listed));

/** Remembers the flagged games among a fetched list. */
export const rememberFlagged = (games: readonly RecentGame[]) => void update((f) => fillIn(f, games));

/** Follows changes made in other tabs. Called once at startup. */
export function followFlags() {
  window.addEventListener('storage', (e) => {
    if (e.key === null || e.key === 'revue.flags') useFlags.setState(state(loadFlags()));
  });
}
