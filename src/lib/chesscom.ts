/**
 * Chess.com published-data API (https://www.chess.com/news/view/published-data-api).
 * Public, read-only, CORS-enabled; the only network call ReVue makes, and only
 * when the user searches for a username.
 */

const API = 'https://api.chess.com/pub/player';

/** How many recent games a search returns. */
export const RECENT_LIMIT = 20;
/** Monthly archives to read at most (newest first) to collect RECENT_LIMIT games. */
const MAX_ARCHIVES = 3;

export type Outcome = 'win' | 'loss' | 'draw';

export interface ChessComPlayer {
  username: string;
  rating: number;
  /** Chess.com's result code, e.g. win, checkmated, resigned, agreed. */
  result: string;
}

/** One game in the recent-games list. */
export interface RecentGame {
  id: string;
  url: string;
  pgn: string;
  endTime: number;
  timeClass: string;
  timeControl: string;
  rated: boolean;
  white: ChessComPlayer;
  black: ChessComPlayer;
  /** The searched player's colour in this game. */
  userColor: 'w' | 'b';
  /** Outcome from the searched player's point of view. */
  outcome: Outcome;
}

interface RawPlayer {
  username?: string;
  rating?: number;
  result?: string;
}

interface RawGame {
  url?: string;
  uuid?: string;
  pgn?: string;
  end_time?: number;
  time_class?: string;
  time_control?: string;
  rated?: boolean;
  rules?: string;
  white?: RawPlayer;
  black?: RawPlayer;
}

export class ChessComError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ChessComError';
  }
}

const DRAW_CODES = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient']);

function outcomeOf(result: string): Outcome {
  if (result === 'win') return 'win';
  return DRAW_CODES.has(result) ? 'draw' : 'loss';
}

export function normalizeUsername(name: string): string {
  return name.trim().replace(/^@/, '').toLowerCase();
}

/** Chess.com usernames: letters, digits, '_' and '-', 3 to 25 characters. */
export function isValidUsername(name: string): boolean {
  return /^[a-z0-9_-]{3,25}$/i.test(normalizeUsername(name));
}

/**
 * Maps one month's archive to list entries: standard chess only (variants have
 * rules ReVue's board can't follow), newest first.
 */
export function toRecentGames(raw: readonly RawGame[], username: string): RecentGame[] {
  const me = normalizeUsername(username);
  const out: RecentGame[] = [];
  for (const g of raw) {
    if (g.rules !== 'chess' || !g.pgn || !g.white?.username || !g.black?.username) continue;
    const white: ChessComPlayer = { username: g.white.username, rating: g.white.rating ?? 0, result: g.white.result ?? '' };
    const black: ChessComPlayer = { username: g.black.username, rating: g.black.rating ?? 0, result: g.black.result ?? '' };
    const userColor = white.username.toLowerCase() === me ? 'w' : black.username.toLowerCase() === me ? 'b' : null;
    if (!userColor) continue;
    out.push({
      id: g.uuid ?? g.url ?? `${g.end_time}-${white.username}-${black.username}`,
      url: g.url ?? '',
      pgn: g.pgn,
      endTime: g.end_time ?? 0,
      timeClass: g.time_class ?? '',
      timeControl: g.time_control ?? '',
      rated: g.rated ?? false,
      white,
      black,
      userColor,
      outcome: outcomeOf((userColor === 'w' ? white : black).result),
    });
  }
  return out.sort((a, b) => b.endTime - a.endTime);
}

/** A month can be megabytes on a slow connection, but one that has stalled shouldn't spin for ever. */
export const TIMEOUT_MS = 30_000;

async function getJson<T>(url: string, signal?: AbortSignal, cache?: RequestCache): Promise<T> {
  const abort = new AbortController();
  const stop = () => abort.abort();
  if (signal?.aborted) stop();
  signal?.addEventListener('abort', stop);
  let late = false;
  const timer = setTimeout(() => {
    late = true;
    stop();
  }, TIMEOUT_MS);
  try {
    return await read<T>(await fetch(url, { signal: abort.signal, cache, headers: { Accept: 'application/json' } }));
  } catch (e) {
    if (signal?.aborted || e instanceof ChessComError) throw e;
    // A page instead of data: a proxy or a hotel's sign-in page answered.
    if (e instanceof SyntaxError) throw new ChessComError('Chess.com’s answer couldn’t be read. Try again in a moment.');
    throw new ChessComError(late ? 'Chess.com is taking too long to answer. Try again in a moment.' : 'Couldn’t reach Chess.com. Check your connection and try again.');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

async function read<T>(res: Response): Promise<T> {
  if (res.status === 404) throw new ChessComError('NOT_FOUND');
  if (res.status === 429) throw new ChessComError('Chess.com is rate-limiting requests. Wait a moment and try again.');
  if (!res.ok) throw new ChessComError(`Chess.com answered with HTTP ${res.status}.`);
  return (await res.json()) as T;
}

/** This month's archive, as Chess.com names it. */
function currentMonth(base: string, now: Date): string {
  return `${base}/games/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * The player's most recent standard games, newest first. Tries this month's
 * archive first: for active players it holds the whole list, in one request.
 * Requests stay sequential because Chess.com may rate-limit parallel ones.
 */
export async function fetchRecentGames(
  username: string,
  {
    limit = RECENT_LIMIT,
    signal,
    fresh = false,
    keep = () => false,
  }: { limit?: number; signal?: AbortSignal; fresh?: boolean; /** Games to return past the limit, if they are in the months read. */ keep?: (g: RecentGame) => boolean } = {},
): Promise<RecentGame[]> {
  // `fresh`: revalidate with Chess.com instead of trusting the browser's HTTP cache.
  const cache: RequestCache | undefined = fresh ? 'no-cache' : undefined;
  const name = normalizeUsername(username);
  if (!isValidUsername(name)) throw new ChessComError('That doesn’t look like a Chess.com username.');
  const base = `${API}/${encodeURIComponent(name)}`;
  const games: RecentGame[] = [];
  const thisMonth = currentMonth(base, new Date());
  let gotThisMonth = false;
  try {
    const month = await getJson<{ games?: RawGame[] }>(thisMonth, signal, cache);
    games.push(...toRecentGames(month.games ?? [], name));
    gotThisMonth = true;
  } catch (e) {
    // Not found: no such player, or no games this month. The archive list tells which.
    if (!(e instanceof ChessComError && e.message === 'NOT_FOUND')) throw e;
  }
  const kept = () => games.filter((g, i) => i < limit || keep(g));
  if (games.length >= limit) return kept();

  let archives: string[];
  try {
    archives = (await getJson<{ archives?: string[] }>(`${base}/games/archives`, signal, cache)).archives ?? [];
  } catch (e) {
    if (e instanceof ChessComError && e.message === 'NOT_FOUND') throw new ChessComError(`No Chess.com player named “${name}”.`);
    throw e;
  }
  for (const url of archives.slice(-MAX_ARCHIVES).reverse()) {
    if (games.length >= limit) break;
    // Archive URLs come from Chess.com; only follow ones on its API host.
    if (!url.startsWith(`${API}/`)) continue;
    if (gotThisMonth && url.toLowerCase() === thisMonth) continue;
    const month = await getJson<{ games?: RawGame[] }>(url, signal, cache);
    games.push(...toRecentGames(month.games ?? [], name));
  }
  return kept();
}

/** A month of a player's games, as Chess.com archives them. */
export interface ArchiveMonth {
  /** "2025/03" */
  month: string;
  url: string;
}

/** Every month the player has games in, oldest first. */
export async function fetchMonths(username: string, signal?: AbortSignal): Promise<ArchiveMonth[]> {
  const name = normalizeUsername(username);
  if (!isValidUsername(name)) throw new ChessComError('That doesn’t look like a Chess.com username.');
  const base = `${API}/${encodeURIComponent(name)}/games`;
  try {
    const { archives = [] } = await getJson<{ archives?: string[] }>(`${base}/archives`, signal, 'no-cache');
    return archives.flatMap((a) => {
      const month = /\/(\d{4}\/\d{2})$/.exec(a)?.[1];
      return month ? [{ month, url: `${base}/${month}` }] : [];
    });
  } catch (e) {
    if (e instanceof ChessComError && e.message === 'NOT_FOUND') throw new ChessComError(`No Chess.com player named “${name}”.`);
    throw e;
  }
}

/** One month's standard games, newest first. */
export async function fetchMonth(username: string, url: string, signal?: AbortSignal): Promise<RecentGame[]> {
  const { games = [] } = await getJson<{ games?: RawGame[] }>(url, signal, 'no-cache');
  return toRecentGames(games, username);
}

/** The player's canonical username, or a ChessComError when there is no such player. */
export async function fetchPlayer(username: string, signal?: AbortSignal): Promise<string> {
  const name = normalizeUsername(username);
  if (!isValidUsername(name)) throw new ChessComError('That doesn’t look like a Chess.com username.');
  try {
    const p = await getJson<{ username?: string }>(`${API}/${encodeURIComponent(name)}`, signal);
    return normalizeUsername(p.username ?? name);
  } catch (e) {
    if (e instanceof ChessComError && e.message === 'NOT_FOUND') throw new ChessComError(`No Chess.com player named “${name}”.`);
    throw e;
  }
}
