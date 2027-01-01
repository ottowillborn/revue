import type { EngineSettings } from '../engine/types';
import type { RecentGame } from './chesscom';
import type { GameStat } from './stats';
import type { Side } from './types';

/**
 * What the games list shows of each analyzed game, kept so that a reload shows
 * it at once. Without it every review would be rebuilt from the cached
 * evaluations, which takes seconds for a full list. Dropped when the code that
 * labels or summarizes games changes (__REVIEW_HASH__, see vite.config.ts); the
 * evaluations stay, so that costs one rebuild.
 */
export interface Analyzed {
  accuracy: Record<Side, number | null>;
  stat: GameStat;
  /** Engine settings of the finished full review, if any. */
  full?: string;
}

const KEY = 'revue.analyzed';
const KEEP = 200;

interface Stored {
  version: string;
  /** Oldest first. */
  games: [id: string, result: Analyzed][];
}

/** The stats are from one side, and two listed players can have met. */
const idOf = (g: Pick<RecentGame, 'id' | 'userColor'>) => `${g.id}|${g.userColor}`;

export const settingsTag = (s: EngineSettings) => `d${s.depth}|t${s.movetimeMs}|mpv${s.multiPv}`;

let parsed: { text: string; games: Map<string, Analyzed> } | null = null;

/** Another tab may have written since, so the text is always read; it is parsed again only if it changed. */
function load(): Map<string, Analyzed> {
  try {
    const text = localStorage.getItem(KEY) ?? '';
    if (parsed?.text !== text) {
      const v = text ? (JSON.parse(text) as Stored) : null;
      parsed = { text, games: new Map(v?.version === __REVIEW_HASH__ && Array.isArray(v.games) ? v.games : []) };
    }
    return parsed.games;
  } catch {
    return new Map();
  }
}

export const analyzedGame = (g: Pick<RecentGame, 'id' | 'userColor'>): Analyzed | undefined => load().get(idOf(g));

/** Adds to what is known of a game. A full review alone isn't enough to list one, so it needs an earlier result. */
export function rememberAnalyzed(g: Pick<RecentGame, 'id' | 'userColor'>, result: Partial<Analyzed>) {
  const games = new Map(load());
  const id = idOf(g);
  const next = { ...games.get(id), ...result };
  if (!next.accuracy || !next.stat) return;
  games.delete(id);
  games.set(id, next as Analyzed);
  try {
    localStorage.setItem(KEY, JSON.stringify({ version: __REVIEW_HASH__, games: [...games].slice(-KEEP) } satisfies Stored));
  } catch {
    /* quota or private mode: rebuilt on the next visit */
  }
}

export function forgetAnalyzed() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
