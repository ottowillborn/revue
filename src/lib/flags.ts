import { normalizeUsername, type RecentGame } from './chesscom';
import { isRecentGame } from './saved';

/**
 * Games flagged to look at later, from the list or from Chess.com with the
 * browser extension (extension/). Kept in this browser, by `gameKey`: the
 * extension only knows a game's address, not the id Chess.com's API gives it.
 */
export interface Flag {
  /** ms */
  at: number;
  /** Filled in once the game has been listed, so it stays listed after newer games push it out. */
  game?: RecentGame;
}
export type Flags = Record<string, Flag>;

/** A choice made on Chess.com, as the extension sends it. */
export interface FlagChange {
  key: string;
  flagged: boolean;
  at: number;
}

const KEY = 'revue.flags';

/** "live/123" or "daily/123" from a Chess.com game's address; null for anything else (pasted games). The same as in extension/core.js. */
export function gameKey(url: string): string | null {
  const m = /\/game\/(?:(live|daily)\/)?(\d+)/.exec(url);
  return m && `${m[1] ?? 'live'}/${m[2]}`;
}

export function isFlagChange(v: unknown): v is FlagChange {
  const o = v as Partial<FlagChange> | null;
  return !!o && typeof o.key === 'string' && /^(live|daily)\/\d+$/.test(o.key) && typeof o.flagged === 'boolean' && typeof o.at === 'number';
}

export function applyChanges(flags: Flags, changes: readonly FlagChange[]): Flags {
  const next = { ...flags };
  for (const c of changes) {
    if (!c.flagged) delete next[c.key];
    else next[c.key] ??= { at: c.at };
  }
  return next;
}

/** Fills in the flagged ones among `games`. Returns `flags` when there is nothing to add. */
export function fillIn(flags: Flags, games: readonly RecentGame[]): Flags {
  let next = flags;
  for (const game of games) {
    const key = gameKey(game.url);
    const flag = key && flags[key];
    if (flag && !flag.game) next = { ...next, [key]: { ...flag, game } };
  }
  return next;
}

/** `games`, then the player's flagged games that aren't among them. */
export function withFlagged(flags: Flags, username: string, games: RecentGame[]): RecentGame[] {
  const ids = new Set(games.map((g) => g.id));
  const me = normalizeUsername(username);
  const older = Object.values(flags)
    .map((f) => f.game)
    .filter((g): g is RecentGame => !!g && !ids.has(g.id) && normalizeUsername((g.userColor === 'w' ? g.white : g.black).username) === me)
    .sort((a, b) => b.endTime - a.endTime);
  return older.length ? [...games, ...older] : games;
}

export function loadFlags(): Flags {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Partial<Flag> | null> | null;
    const out: Flags = {};
    for (const [key, f] of Object.entries(v ?? {})) {
      if (typeof f?.at === 'number') out[key] = isRecentGame(f.game) ? { at: f.at, game: f.game } : { at: f.at };
    }
    return out;
  } catch {
    return {};
  }
}

/** False when storage is blocked or full. */
export function saveFlags(flags: Flags): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(flags));
    return true;
  } catch {
    return false;
  }
}
