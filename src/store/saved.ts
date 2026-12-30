import { create } from 'zustand';
import type { RecentGame } from '../lib/chesscom';
import {
  addOpened,
  parseList,
  parseOpened,
  savedEntries,
  serializeList,
  serializeOpened,
  type SavedList,
} from '../lib/saved';

/** localStorage keys for saved games (see src/lib/saved.ts). */
export const SAVED_LIST_KEY = 'revue.saved.list';
export const SAVED_OPENED_KEY = 'revue.saved.opened';

/** Whether the shown list is the saved copy (Chess.com unreachable), and from when. */
export const useSaved = create<{ showingSaved: boolean; savedAt: number | null }>(() => ({ showingSaved: false, savedAt: null }));

function read(key: string): string | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* quota or private mode: nothing saved, nothing breaks */
  }
}

export function loadSavedList(): SavedList | null {
  return parseList(read(SAVED_LIST_KEY));
}

export function saveSavedList(username: string, games: RecentGame[], now = Date.now()) {
  write(SAVED_LIST_KEY, serializeList({ username, savedAt: now, games }));
}

export function loadOpened(): RecentGame[] {
  return parseOpened(read(SAVED_OPENED_KEY));
}

export function saveOpened(game: RecentGame) {
  write(SAVED_OPENED_KEY, serializeOpened(addOpened(loadOpened(), game)));
}

/**
 * The games to show when Chess.com can't be reached: the saved list (only if
 * it belongs to `username`, when given) followed by opened/pasted games.
 */
export function savedGamesFor(username?: string): { username: string; savedAt: number; games: RecentGame[] } | null {
  const list = loadSavedList();
  if (!list || (username !== undefined && list.username !== username)) return null;
  return { username: list.username, savedAt: list.savedAt, games: savedEntries(list, loadOpened()) };
}
