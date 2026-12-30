import type { Game, Side } from './types';
import type { RecentGame, Outcome } from './chesscom';
import type { Review } from './review/review';
import type { Label } from './review/config';
import { parseBoard } from './review/board';

/** Labels that count as errors in the mistake profile, mildest first. */
export const ERROR_LABELS = ['inaccuracy', 'mistake', 'miss', 'blunder'] as const satisfies readonly Label[];
export type ErrorLabel = (typeof ERROR_LABELS)[number];

export const PHASES = ['opening', 'middlegame', 'endgame'] as const;
export type Phase = (typeof PHASES)[number];

export type ErrorCounts = Partial<Record<ErrorLabel, number>>;

/** One analyzed game from the player's point of view (one `game_stats` row). */
export interface GameStat {
  gameId: string;
  username: string;
  playedAt: string;
  timeClass: string;
  color: Side;
  outcome: Outcome;
  rating: number | null;
  opponent: string;
  opponentRating: number | null;
  eco: string | null;
  opening: string | null;
  plies: number;
  accuracy: number | null;
  opponentAccuracy: number | null;
  labels: Partial<Record<Label, number>>;
  phaseErrors: Partial<Record<Phase, ErrorCounts>>;
  engine: string;
}

/** Opening moves are the first 10 moves each; endgame is 6 or fewer pieces besides kings and pawns. */
export const OPENING_PLIES = 20;
export const ENDGAME_MAX_PIECES = 6;

export function phaseOf(fenAfter: string, ply: number): Phase {
  const pieces = parseBoard(fenAfter).filter((p) => p && p.type !== 'k' && p.type !== 'p').length;
  if (pieces <= ENDGAME_MAX_PIECES) return 'endgame';
  return ply <= OPENING_PLIES ? 'opening' : 'middlegame';
}

/**
 * Opening name from Chess.com's ECOUrl header, e.g.
 * ".../openings/Vienna-Game-Falkbeer-Variation-3.Nf3" → "Vienna Game Falkbeer Variation".
 */
export function openingFromHeaders(headers: Record<string, string>): { eco: string | null; name: string | null } {
  const eco = headers.ECO && headers.ECO !== '?' ? headers.ECO : null;
  const slug = headers.ECOUrl?.split('/openings/')[1];
  if (!slug) return { eco, name: null };
  const words = decodeURIComponent(slug).replace(/[-_]/g, ' ').split(/\s+/);
  // Drop the trailing move list ("3.Nf3", "...Nc6", "4.d4").
  const cut = words.findIndex((w) => /^\d*\.+/.test(w) || /^\d+\.\S/.test(w));
  const name = (cut === -1 ? words : words.slice(0, cut)).join(' ').trim();
  return { eco, name: name || null };
}

const FAMILY_END = new Set(['Opening', 'Game', 'Defense', 'Defence', 'Gambit', 'Attack', 'System']);

/** The opening's family, e.g. "Sicilian Defense Closed Variation" → "Sicilian Defense". */
export function openingFamily(name: string): string {
  const words = name.split(' ');
  const end = words.findIndex((w) => FAMILY_END.has(w));
  return (end === -1 ? words.slice(0, 3) : words.slice(0, end + 1)).join(' ');
}

/** Summarizes a fully analyzed Chess.com game for the player who played `info.userColor`. */
export function summarizeGame(info: RecentGame, username: string, game: Game, review: Review, engine: string): GameStat {
  const me = info.userColor;
  const labels: GameStat['labels'] = {};
  const phaseErrors: GameStat['phaseErrors'] = {};
  review.moves.forEach((m, i) => {
    if (!m || m.color !== me) return;
    labels[m.label] = (labels[m.label] ?? 0) + 1;
    if ((ERROR_LABELS as readonly Label[]).includes(m.label)) {
      const phase = phaseOf(game.plies[i]!.after, i + 1);
      const bucket = (phaseErrors[phase] ??= {});
      const l = m.label as ErrorLabel;
      bucket[l] = (bucket[l] ?? 0) + 1;
    }
  });
  const mine = me === 'w' ? info.white : info.black;
  const theirs = me === 'w' ? info.black : info.white;
  const { eco, name } = openingFromHeaders(game.headers);
  return {
    gameId: info.id,
    username,
    playedAt: new Date(info.endTime * 1000).toISOString(),
    timeClass: info.timeClass || 'unknown',
    color: me,
    outcome: info.outcome,
    rating: mine.rating || null,
    opponent: theirs.username,
    opponentRating: theirs.rating || null,
    eco,
    opening: name,
    plies: game.plies.length,
    accuracy: review.accuracy[me],
    opponentAccuracy: review.accuracy[me === 'w' ? 'b' : 'w'],
    labels,
    phaseErrors,
    engine,
  };
}

// ---------------------------------------------------------------------------
// Database rows (snake_case) ↔ GameStat.

export interface GameStatRow {
  game_id: string;
  chesscom_username: string;
  played_at: string;
  time_class: string;
  color: Side;
  outcome: Outcome;
  rating: number | null;
  opponent: string;
  opponent_rating: number | null;
  eco: string | null;
  opening: string | null;
  plies: number;
  accuracy: number | null;
  opponent_accuracy: number | null;
  labels: GameStat['labels'];
  phase_errors: GameStat['phaseErrors'];
  engine: string;
}

export function toRow(s: GameStat): GameStatRow {
  return {
    game_id: s.gameId,
    chesscom_username: s.username,
    played_at: s.playedAt,
    time_class: s.timeClass,
    color: s.color,
    outcome: s.outcome,
    rating: s.rating,
    opponent: s.opponent,
    opponent_rating: s.opponentRating,
    eco: s.eco,
    opening: s.opening,
    plies: s.plies,
    accuracy: s.accuracy,
    opponent_accuracy: s.opponentAccuracy,
    labels: s.labels,
    phase_errors: s.phaseErrors,
    engine: s.engine,
  };
}

export function fromRow(r: GameStatRow): GameStat {
  return {
    gameId: r.game_id,
    username: r.chesscom_username,
    playedAt: r.played_at,
    timeClass: r.time_class,
    color: r.color,
    outcome: r.outcome,
    rating: r.rating,
    opponent: r.opponent,
    opponentRating: r.opponent_rating,
    eco: r.eco,
    opening: r.opening,
    plies: r.plies,
    accuracy: r.accuracy,
    opponentAccuracy: r.opponent_accuracy,
    labels: r.labels ?? {},
    phaseErrors: r.phase_errors ?? {},
    engine: r.engine,
  };
}

// ---------------------------------------------------------------------------
// Aggregates for the stats page. All take the rows already filtered.

export interface StatFilter {
  timeClass: string | 'all';
  color: Side | 'both';
}

export function applyFilter(stats: readonly GameStat[], f: StatFilter): GameStat[] {
  return stats.filter((s) => (f.timeClass === 'all' || s.timeClass === f.timeClass) && (f.color === 'both' || s.color === f.color));
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export interface Headline {
  games: number;
  accuracy: number | null;
  opponentAccuracy: number | null;
  score: number | null;
  /** Errors per game by label. */
  perGame: Record<ErrorLabel, number | null>;
}

export function headline(stats: readonly GameStat[]): Headline {
  const acc = stats.map((s) => s.accuracy).filter((a): a is number => a != null);
  const opp = stats.map((s) => s.opponentAccuracy).filter((a): a is number => a != null);
  const points = stats.map((s) => (s.outcome === 'win' ? 1 : s.outcome === 'draw' ? 0.5 : 0));
  const perGame = Object.fromEntries(
    ERROR_LABELS.map((l) => [l, stats.length ? stats.reduce((n, s) => n + (s.labels[l] ?? 0), 0) / stats.length : null]),
  ) as Record<ErrorLabel, number | null>;
  return { games: stats.length, accuracy: mean(acc), opponentAccuracy: mean(opp), score: mean(points), perGame };
}

export interface TrendPoint {
  stat: GameStat;
  accuracy: number;
  /** Mean of this and up to `window - 1` earlier games. */
  rolling: number;
}

/** Accuracy per game, oldest first, with a rolling mean. */
export function accuracyTrend(stats: readonly GameStat[], window = 10): TrendPoint[] {
  const sorted = stats.filter((s) => s.accuracy != null).sort((a, b) => a.playedAt.localeCompare(b.playedAt));
  return sorted.map((stat, i) => {
    const slice = sorted.slice(Math.max(0, i - window + 1), i + 1).map((s) => s.accuracy!);
    return { stat, accuracy: stat.accuracy!, rolling: mean(slice)! };
  });
}

/** Errors per game, by phase and label. */
export function errorProfile(stats: readonly GameStat[]): Record<Phase, Record<ErrorLabel, number>> {
  const n = stats.length || 1;
  const out = Object.fromEntries(
    PHASES.map((p) => [p, Object.fromEntries(ERROR_LABELS.map((l) => [l, 0]))]),
  ) as Record<Phase, Record<ErrorLabel, number>>;
  for (const s of stats) {
    for (const p of PHASES) for (const l of ERROR_LABELS) out[p][l] += s.phaseErrors[p]?.[l] ?? 0;
  }
  for (const p of PHASES) for (const l of ERROR_LABELS) out[p][l] /= n;
  return out;
}

export interface OpeningRow {
  family: string;
  color: Side;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  accuracy: number | null;
}

/** Results and accuracy per opening family and colour, most played first. */
export function openingTable(stats: readonly GameStat[]): OpeningRow[] {
  const groups = new Map<string, GameStat[]>();
  for (const s of stats) {
    const family = s.opening ? openingFamily(s.opening) : s.eco ?? 'Unknown';
    const key = `${s.color}|${family}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  return [...groups.entries()]
    .map(([key, g]) => {
      const [color, family] = key.split(/\|(.*)/s) as [Side, string];
      return {
        family,
        color,
        games: g.length,
        wins: g.filter((s) => s.outcome === 'win').length,
        draws: g.filter((s) => s.outcome === 'draw').length,
        losses: g.filter((s) => s.outcome === 'loss').length,
        accuracy: mean(g.map((s) => s.accuracy).filter((a): a is number => a != null)),
      };
    })
    .sort((a, b) => b.games - a.games || a.family.localeCompare(b.family));
}
