import { DEFAULT_POSITION } from 'chess.js';
import type { RecentGame, Outcome } from './chesscom';
import type { Game } from './types';

/**
 * Saved games for offline review: the last listed player's recent games and
 * any game opened or pasted. Stored as plain JSON (PGN plus list info), so a
 * reload without a connection can still list and open them; their
 * evaluations come from the engine cache.
 */

export const SAVED_VERSION = 1;
/** Games opened/pasted outside the list that are kept. */
export const OPENED_LIMIT = 20;

export interface SavedList {
  username: string;
  savedAt: number;
  games: RecentGame[];
}

function isPlayer(p: unknown): boolean {
  const o = p as { username?: unknown; rating?: unknown } | null;
  return !!o && typeof o.username === 'string' && typeof o.rating === 'number';
}

export function isRecentGame(g: unknown): g is RecentGame {
  const o = g as Partial<RecentGame> | null;
  return (
    !!o &&
    typeof o.id === 'string' &&
    typeof o.pgn === 'string' &&
    typeof o.endTime === 'number' &&
    (o.userColor === 'w' || o.userColor === 'b') &&
    (o.outcome === 'win' || o.outcome === 'loss' || o.outcome === 'draw') &&
    isPlayer(o.white) &&
    isPlayer(o.black)
  );
}

export function serializeList(list: SavedList): string {
  return JSON.stringify({ v: SAVED_VERSION, ...list });
}

/** Parses a stored list; null for anything missing, old or malformed. Bad games are dropped. */
export function parseList(text: string | null | undefined): SavedList | null {
  if (!text) return null;
  try {
    const o = JSON.parse(text) as { v?: unknown; username?: unknown; savedAt?: unknown; games?: unknown };
    if (o.v !== SAVED_VERSION || typeof o.username !== 'string' || !Array.isArray(o.games)) return null;
    return { username: o.username, savedAt: typeof o.savedAt === 'number' ? o.savedAt : 0, games: o.games.filter(isRecentGame) };
  } catch {
    return null;
  }
}

export function serializeOpened(games: RecentGame[]): string {
  return JSON.stringify({ v: SAVED_VERSION, games });
}

export function parseOpened(text: string | null | undefined): RecentGame[] {
  if (!text) return [];
  try {
    const o = JSON.parse(text) as { v?: unknown; games?: unknown };
    return o.v === SAVED_VERSION && Array.isArray(o.games) ? o.games.filter(isRecentGame) : [];
  } catch {
    return [];
  }
}

/** A game reviewed straight from Chess.com has its address but maybe not the id it is later listed under. */
const sameGame = (a: RecentGame, b: RecentGame) => a.id === b.id || (!!a.url && a.url === b.url);

/** Adds `game` to the front of the opened list (once), keeping at most OPENED_LIMIT. */
export function addOpened(list: RecentGame[], game: RecentGame, limit = OPENED_LIMIT): RecentGame[] {
  return [game, ...list.filter((g) => !sameGame(g, game))].slice(0, limit);
}

/** The saved list followed by opened games not already in it. */
export function savedEntries(list: SavedList | null, opened: RecentGame[]): RecentGame[] {
  const games = list?.games ?? [];
  return [...games, ...opened.filter((o) => !games.some((g) => sameGame(g, o)))];
}

function clock(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** A parsed game back to PGN (headers, main line and clocks), e.g. for a pasted game. */
export function gameToPgn(game: Game): string {
  const headers: Record<string, string> = { ...game.headers };
  if (game.startFen !== DEFAULT_POSITION) {
    headers.SetUp = '1';
    headers.FEN = game.startFen;
  }
  headers.Result = game.result || headers.Result || '*';
  const tags = Object.entries(headers).map(([k, v]) => `[${k} "${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`);
  const parts: string[] = [];
  game.plies.forEach((p, i) => {
    if (p.color === 'w') parts.push(`${p.moveNumber}.`);
    else if (i === 0) parts.push(`${p.moveNumber}...`);
    parts.push(p.san);
    if (p.clockMs !== undefined) parts.push(`{[%clk ${clock(p.clockMs)}]}`);
  });
  parts.push(headers.Result);
  return `${tags.join('\n')}\n\n${parts.join(' ')}\n`;
}

function outcomeForWhite(result: string): Outcome {
  return result === '1-0' ? 'win' : result === '0-1' ? 'loss' : 'draw';
}

function rating(v: string | undefined): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function headerTime(h: Record<string, string>): number | null {
  const date = h.UTCDate ?? h.Date;
  if (!date || !/^\d{4}\.\d{2}\.\d{2}$/.test(date)) return null;
  const t = Date.parse(`${date.replace(/\./g, '-')}T${/^\d{2}:\d{2}:\d{2}$/.test(h.UTCTime ?? '') ? h.UTCTime : '00:00:00'}Z`);
  return Number.isFinite(t) ? Math.floor(t / 1000) : null;
}

/** FNV-1a, 32 bit: a short stable id for a game key. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** List info for a game that didn't come from the Chess.com list (pasted or loaded from a file). */
export function localRecentGame(game: Game, now = Date.now()): RecentGame {
  const h = game.headers;
  return {
    id: `local:${hash(game.key)}`,
    url: '',
    pgn: gameToPgn(game),
    endTime: headerTime(h) ?? Math.floor(now / 1000),
    timeClass: 'imported',
    timeControl: h.TimeControl ?? '',
    rated: false,
    white: { username: game.white || 'White', rating: rating(h.WhiteElo), result: '' },
    black: { username: game.black || 'Black', rating: rating(h.BlackElo), result: '' },
    userColor: 'w',
    outcome: outcomeForWhite(game.result),
  };
}
