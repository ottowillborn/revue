import type { Game, Side } from './types';
import type { RecentGame, Outcome } from './chesscom';
import type { Review } from './review/review';
import type { Label } from './review/config';
import { parseBoard } from './review/board';
import { gameAccuracy } from './review/accuracy';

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
  /** STATS_VERSION that produced the detail fields below; null for rows saved before them. */
  statsVersion: number | null;
  /** The player's accuracy per phase (same formula as the game accuracy); null on old rows. */
  phaseAccuracy: Partial<Record<Phase, number>> | null;
  /** Clock use; null when the PGN had no clocks (or on old rows). */
  clock: ClockStat | null;
  /** Move numbers of the player's blunders; null on old rows. */
  blunderMoves: number[] | null;
}

/**
 * Bump when summarizeGame gains fields: rows saved with an older version are
 * summarized and saved again the next time their game is listed.
 */
export const STATS_VERSION = 2;

export interface ClockStat {
  /** Starting time and increment, seconds. */
  base: number;
  increment: number;
  /** The player's moves made in time trouble (see troubleThreshold) and otherwise. */
  troubleMoves: number;
  calmMoves: number;
  /** Errors (inaccuracy or worse) among those moves. */
  troubleErrors: number;
  calmErrors: number;
  /** Accuracy over just those moves; null when there were none. */
  troubleAccuracy: number | null;
  calmAccuracy: number | null;
  /** Seconds spent and moves made, per phase. */
  phaseTime: Partial<Record<Phase, { sec: number; moves: number }>>;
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

// ---------------------------------------------------------------------------
// Clocks.

/** Time trouble: under 10% of the starting time, or under 30 s once that is at most a quarter of it. */
export const TROUBLE_FRACTION = 0.1;
export const TROUBLE_SECONDS = 30;
export const TROUBLE_MAX_FRACTION = 0.25;

/** Seconds left below which a move counts as made in time trouble. */
export function troubleThreshold(base: number): number {
  return Math.max(base * TROUBLE_FRACTION, Math.min(TROUBLE_SECONDS, base * TROUBLE_MAX_FRACTION));
}

/** PGN TimeControl, e.g. "600" or "180+2"; null for daily ("1/86400"), untimed or unknown. */
export function parseTimeControl(tc: string | undefined): { base: number; increment: number } | null {
  const m = /^(\d+)(?:\+(\d+(?:\.\d+)?))?$/.exec(tc?.trim() ?? '');
  if (!m) return null;
  const base = Number(m[1]);
  return base > 0 ? { base, increment: m[2] ? Number(m[2]) : 0 } : null;
}

/**
 * Accuracy of the player's moves at the plies `pick` accepts, with the game
 * accuracy formula: the other moves are handed to the opponent, so the
 * win% volatility weights stay those of the whole game.
 */
export function subsetAccuracy(review: Review, me: Side, pick: (i: number) => boolean): number | null {
  if (review.whiteWins.some((w) => w === undefined)) return null;
  const other: Side = me === 'w' ? 'b' : 'w';
  const moves = review.moves.map((m, i) => ({
    color: m && m.color === me && pick(i) ? me : other,
    accuracy: m?.accuracy ?? 100,
  }));
  if (!moves.some((m) => m.color === me)) return null;
  return gameAccuracy(review.whiteWins as number[], moves)[me];
}

const isError = (l: Label | undefined) => !!l && (ERROR_LABELS as readonly Label[]).includes(l);

/** Clock use for the player; null without a timed control or without a clock on every one of their moves. */
export function clockStat(game: Game, review: Review, me: Side, timeControl: string | undefined): ClockStat | null {
  const tc = parseTimeControl(timeControl);
  if (!tc) return null;
  const mine = game.plies.map((_, i) => i).filter((i) => game.plies[i]!.color === me);
  if (!mine.length || mine.some((i) => game.plies[i]!.clockMs == null)) return null;
  const limit = troubleThreshold(tc.base);
  const trouble = new Set<number>();
  const phaseTime: ClockStat['phaseTime'] = {};
  let prev = tc.base;
  let troubleErrors = 0;
  let calmErrors = 0;
  for (const i of mine) {
    const ply = game.plies[i]!;
    const left = ply.clockMs! / 1000;
    const spent = Math.max(0, prev - left + tc.increment);
    prev = left;
    const t = (phaseTime[phaseOf(ply.after, i + 1)] ??= { sec: 0, moves: 0 });
    t.sec += spent;
    t.moves++;
    const err = isError(review.moves[i]?.label);
    if (left < limit) {
      trouble.add(i);
      if (err) troubleErrors++;
    } else if (err) calmErrors++;
  }
  return {
    base: tc.base,
    increment: tc.increment,
    troubleMoves: trouble.size,
    calmMoves: mine.length - trouble.size,
    troubleErrors,
    calmErrors,
    troubleAccuracy: trouble.size ? subsetAccuracy(review, me, (i) => trouble.has(i)) : null,
    calmAccuracy: trouble.size < mine.length ? subsetAccuracy(review, me, (i) => !trouble.has(i)) : null,
    phaseTime,
  };
}

/** Summarizes a fully analyzed Chess.com game for the player who played `info.userColor`. */
export function summarizeGame(info: RecentGame, username: string, game: Game, review: Review, engine: string): GameStat {
  const me = info.userColor;
  const labels: GameStat['labels'] = {};
  const phaseErrors: GameStat['phaseErrors'] = {};
  const blunderMoves: number[] = [];
  const phases = game.plies.map((p, i) => phaseOf(p.after, i + 1));
  review.moves.forEach((m, i) => {
    if (!m || m.color !== me) return;
    labels[m.label] = (labels[m.label] ?? 0) + 1;
    if (m.label === 'blunder') blunderMoves.push(game.plies[i]!.moveNumber);
    if ((ERROR_LABELS as readonly Label[]).includes(m.label)) {
      const phase = phases[i]!;
      const bucket = (phaseErrors[phase] ??= {});
      const l = m.label as ErrorLabel;
      bucket[l] = (bucket[l] ?? 0) + 1;
    }
  });
  const mine = me === 'w' ? info.white : info.black;
  const theirs = me === 'w' ? info.black : info.white;
  const { eco, name } = openingFromHeaders(game.headers);
  const phaseAccuracy: Partial<Record<Phase, number>> = {};
  for (const p of PHASES) {
    const a = subsetAccuracy(review, me, (i) => phases[i] === p);
    if (a != null) phaseAccuracy[p] = a;
  }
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
    statsVersion: STATS_VERSION,
    phaseAccuracy,
    clock: clockStat(game, review, me, game.headers.TimeControl || info.timeControl),
    blunderMoves,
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
  /** Added by 0002_stats_detail.sql; absent or null on older rows. */
  stats_version?: number | null;
  phase_accuracy?: GameStat['phaseAccuracy'];
  clock?: GameStat['clock'];
  blunder_moves?: GameStat['blunderMoves'];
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
    stats_version: s.statsVersion,
    phase_accuracy: s.phaseAccuracy,
    clock: s.clock,
    blunder_moves: s.blunderMoves,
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
    statsVersion: r.stats_version ?? null,
    phaseAccuracy: r.phase_accuracy ?? null,
    clock: r.clock ?? null,
    blunderMoves: r.blunder_moves ?? null,
  };
}

// ---------------------------------------------------------------------------
// Aggregates for the stats page. All take the rows already filtered.

/** ISO times sort as text; localeCompare is many times slower. */
const oldestFirst = (stats: readonly GameStat[]) => [...stats].sort((a, b) => (a.playedAt < b.playedAt ? -1 : a.playedAt > b.playedAt ? 1 : 0));

function groupBy<T>(xs: readonly T[], keyOf: (x: T) => string): Map<string, T[]> {
  const by = new Map<string, T[]>();
  for (const x of xs) {
    const key = keyOf(x);
    const group = by.get(key);
    if (group) group.push(x);
    else by.set(key, [x]);
  }
  return by;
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
  const sorted = oldestFirst(stats.filter((s) => s.accuracy != null));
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

const UNKNOWN_OPENING = 'Unknown';

/** Results and accuracy per opening family and colour, most played first. */
export function openingTable(stats: readonly GameStat[]): OpeningRow[] {
  const groups = groupBy(stats, (s) => `${s.color}|${s.opening ? openingFamily(s.opening) : s.eco ?? UNKNOWN_OPENING}`);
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

// ---------------------------------------------------------------------------
// Detail aggregates. Rows saved before STATS_VERSION 2 lack clock / phase
// accuracy / blunder moves and are left out of the sections that need them.

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const points = (s: GameStat) => (s.outcome === 'win' ? 1 : s.outcome === 'draw' ? 0.5 : 0);

/** Mean of `value` weighted by `weight`, skipping nulls; null when nothing counts. */
function weighted<T>(xs: readonly T[], value: (x: T) => number | null | undefined, weight: (x: T) => number): number | null {
  let w = 0;
  let v = 0;
  for (const x of xs) {
    const a = value(x);
    const k = weight(x);
    if (a == null || k <= 0) continue;
    w += k;
    v += a * k;
  }
  return w ? v / w : null;
}

export interface PressureSide {
  moves: number;
  accuracy: number | null;
  /** Errors (inaccuracy or worse) per game with clock data. */
  errorsPerGame: number | null;
  /** Errors per 10 moves. */
  errorsPer10: number | null;
}

export interface TimeManagement {
  /** Games with clock data, and games without. */
  games: number;
  noClock: number;
  /** Games with at least one move in time trouble. */
  troubleGames: number;
  trouble: PressureSide;
  calm: PressureSide;
  /** Average seconds per move by phase. */
  secPerMove: Record<Phase, number | null>;
}

export function timeManagement(stats: readonly GameStat[]): TimeManagement {
  const timed = stats.map((s) => s.clock).filter((c): c is ClockStat => !!c);
  const side = (moves: (c: ClockStat) => number, errors: (c: ClockStat) => number, acc: (c: ClockStat) => number | null): PressureSide => {
    const n = sum(timed.map(moves));
    const e = sum(timed.map(errors));
    return {
      moves: n,
      accuracy: weighted(timed, acc, moves),
      errorsPerGame: timed.length ? e / timed.length : null,
      errorsPer10: n ? (e / n) * 10 : null,
    };
  };
  const secPerMove = Object.fromEntries(
    PHASES.map((p) => {
      const moves = sum(timed.map((c) => c.phaseTime[p]?.moves ?? 0));
      return [p, moves ? sum(timed.map((c) => c.phaseTime[p]?.sec ?? 0)) / moves : null];
    }),
  ) as Record<Phase, number | null>;
  return {
    games: timed.length,
    noClock: stats.length - timed.length,
    troubleGames: timed.filter((c) => c.troubleMoves > 0).length,
    trouble: side((c) => c.troubleMoves, (c) => c.troubleErrors, (c) => c.troubleAccuracy),
    calm: side((c) => c.calmMoves, (c) => c.calmErrors, (c) => c.calmAccuracy),
    secPerMove,
  };
}

/** Accuracy per phase: mean over games that reached the phase (with detail data). */
export function phaseAccuracy(stats: readonly GameStat[]): Record<Phase, { accuracy: number | null; games: number }> {
  return Object.fromEntries(
    PHASES.map((p) => {
      const xs = stats.map((s) => s.phaseAccuracy?.[p]).filter((a): a is number => a != null);
      return [p, { accuracy: mean(xs), games: xs.length }];
    }),
  ) as Record<Phase, { accuracy: number | null; games: number }>;
}

export interface RatingPoint {
  stat: GameStat;
  rating: number;
}

/** Rating after each game, oldest first, one series per time class (most played first). */
export function ratingSeries(stats: readonly GameStat[]): { timeClass: string; points: RatingPoint[] }[] {
  const by = groupBy(oldestFirst(stats.filter((s) => s.rating != null)), (s) => s.timeClass);
  return [...by.entries()]
    .map(([timeClass, games]) => ({ timeClass, points: games.map((stat) => ({ stat, rating: stat.rating! })) }))
    .sort((a, b) => b.points.length - a.points.length || a.timeClass.localeCompare(b.timeClass));
}

const TIME_CLASSES = ['rapid', 'blitz', 'bullet', 'daily'];
/** Sorts time classes: rapid, blitz, bullet, daily, then any others by name. */
export function byTimeClass(a: string, b: string): number {
  const at = (t: string) => (TIME_CLASSES.includes(t) ? TIME_CLASSES.indexOf(t) : TIME_CLASSES.length);
  return at(a) - at(b) || a.localeCompare(b);
}

/** Rating changes look back this far. */
export const RATING_CHANGE_DAYS = 30;

export interface RatingChange {
  timeClass: string;
  rating: number;
  /** Since `since`: the last game before the window, else the first game in it. */
  change: number;
  since: string;
}

/** Latest rating per time class, and how far it has moved in the last 30 days. */
export function ratingChanges(games: readonly { timeClass: string; rating: number | null; playedAt: string }[], now: number): RatingChange[] {
  const start = now - RATING_CHANGE_DAYS * 86_400_000;
  const rated = games.flatMap((g) => (g.rating == null ? [] : [{ timeClass: g.timeClass, rating: g.rating, at: Date.parse(g.playedAt) }]));
  return [...groupBy(rated, (g) => g.timeClass).entries()]
    .map(([timeClass, played]) => {
      played.sort((a, b) => a.at - b.at);
      const latest = played[played.length - 1]!;
      const base = played.filter((g) => g.at < start).pop() ?? played[0]!;
      const since = new Date(Math.max(base.at, start)).toISOString();
      return { timeClass, rating: latest.rating, change: latest.rating - base.rating, since };
    })
    .sort((a, b) => a.timeClass.localeCompare(b.timeClass));
}

export interface SplitRow<K extends string> {
  key: K;
  games: number;
  accuracy: number | null;
  score: number | null;
}

function split<K extends string>(stats: readonly GameStat[], keys: readonly K[], keyOf: (s: GameStat) => K | null): SplitRow<K>[] {
  return keys.map((key) => {
    const g = stats.filter((s) => keyOf(s) === key);
    return {
      key,
      games: g.length,
      accuracy: mean(g.map((s) => s.accuracy).filter((a): a is number => a != null)),
      score: mean(g.map(points)),
    };
  });
}

export const OUTCOMES = ['win', 'draw', 'loss'] as const satisfies readonly Outcome[];

export function accuracyByResult(stats: readonly GameStat[]): SplitRow<Outcome>[] {
  return split(stats, OUTCOMES, (s) => s.outcome);
}

/** Opponents at least this many points apart count as higher / lower rated. */
export const RATING_BAND = 50;
export const BANDS = ['higher', 'similar', 'lower'] as const;
export type Band = (typeof BANDS)[number];

export function ratingBand(s: GameStat): Band | null {
  if (s.rating == null || s.opponentRating == null) return null;
  const d = s.opponentRating - s.rating;
  return d >= RATING_BAND ? 'higher' : d <= -RATING_BAND ? 'lower' : 'similar';
}

export function accuracyByOpponent(stats: readonly GameStat[]): SplitRow<Band>[] {
  return split(stats, BANDS, ratingBand);
}

// ---------------------------------------------------------------------------
// "What you keep doing": plain-sentence patterns, only on strong evidence.

/** Fewest games (in the filtered set, with the data a pattern needs) before any pattern is shown. */
export const PATTERN_MIN_GAMES = 8;
/** Time trouble: moves under pressure needed, and the accuracy gap (points). */
export const TROUBLE_MIN_MOVES = 20;
export const TROUBLE_ACC_GAP = 8;
/** Share of clocked games that reach time trouble before it is called a habit. */
export const TROUBLE_GAMES_SHARE = 0.5;
/** Late blunders: after this move, at least this many blunders, and this share of them. */
export const LATE_MOVE = 30;
export const LATE_MIN_BLUNDERS = 6;
export const LATE_SHARE = 0.6;
/** Phase blunders: at least this many blunders and this share in one phase. */
export const PHASE_MIN_BLUNDERS = 6;
export const PHASE_SHARE = 0.6;
/** Phase accuracy: a phase this many points below the best phase. */
export const PHASE_ACC_GAP = 8;
/** Openings and colours: games needed, and the score gap from your overall score. */
export const OPENING_MIN_GAMES = 6;
export const OPENING_SCORE_GAP = 0.2;
export const COLOR_MIN_GAMES = 5;
export const COLOR_SCORE_GAP = 0.2;

export interface Pattern {
  id: string;
  text: string;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const r0 = (x: number) => String(Math.round(x));
/** "Most of your blunders (6 of 9)", or "All 6 of your blunders". */
const share = (k: number, n: number) => (k === n ? `All ${n} of your blunders` : `Most of your blunders (${k} of ${n})`);
const side = (c: Side) => (c === 'w' ? 'White' : 'Black');

export function troublePattern(stats: readonly GameStat[]): Pattern | null {
  const tm = timeManagement(stats);
  if (tm.games < PATTERN_MIN_GAMES || tm.trouble.moves < TROUBLE_MIN_MOVES) return null;
  const { accuracy: t } = tm.trouble;
  const { accuracy: c } = tm.calm;
  if (t == null || c == null || c - t < TROUBLE_ACC_GAP) return null;
  return { id: 'trouble-accuracy', text: `Your accuracy drops from ${r0(c)} to ${r0(t)} when you’re low on time.` };
}

export function troubleHabitPattern(stats: readonly GameStat[]): Pattern | null {
  const tm = timeManagement(stats);
  if (tm.games < PATTERN_MIN_GAMES || tm.troubleGames / tm.games < TROUBLE_GAMES_SHARE) return null;
  return { id: 'trouble-often', text: `You get into time trouble in ${tm.troubleGames} of ${tm.games} games.` };
}

export function lateBlunderPattern(stats: readonly GameStat[]): Pattern | null {
  const with_ = stats.filter((s) => s.blunderMoves);
  if (with_.length < PATTERN_MIN_GAMES) return null;
  const all = with_.flatMap((s) => s.blunderMoves!);
  const late = all.filter((m) => m > LATE_MOVE).length;
  if (all.length < LATE_MIN_BLUNDERS || late / all.length < LATE_SHARE) return null;
  return { id: 'late-blunders', text: `${share(late, all.length)} come after move ${LATE_MOVE}.` };
}

export function phaseBlunderPattern(stats: readonly GameStat[]): Pattern | null {
  if (stats.length < PATTERN_MIN_GAMES) return null;
  const by = PHASES.map((p) => ({ p, n: sum(stats.map((s) => s.phaseErrors[p]?.blunder ?? 0)) }));
  const total = sum(by.map((b) => b.n));
  const top = by.reduce((a, b) => (b.n > a.n ? b : a));
  if (total < PHASE_MIN_BLUNDERS || top.n / total < PHASE_SHARE) return null;
  return { id: 'phase-blunders', text: `${share(top.n, total)} come in the ${top.p}.` };
}

export function phaseAccuracyPattern(stats: readonly GameStat[]): Pattern | null {
  const pa = phaseAccuracy(stats);
  const ok = PHASES.filter((p) => pa[p].accuracy != null && pa[p].games >= PATTERN_MIN_GAMES);
  if (ok.length < 2) return null;
  const best = ok.reduce((a, b) => (pa[b].accuracy! > pa[a].accuracy! ? b : a));
  const worst = ok.reduce((a, b) => (pa[b].accuracy! < pa[a].accuracy! ? b : a));
  if (pa[best].accuracy! - pa[worst].accuracy! < PHASE_ACC_GAP) return null;
  const cap = worst[0]!.toUpperCase() + worst.slice(1);
  return {
    id: 'phase-accuracy',
    text: `${cap} is your weakest phase: accuracy ${r0(pa[worst].accuracy!)}, against ${r0(pa[best].accuracy!)} in the ${best}.`,
  };
}

/** The opening (family and colour) whose score is furthest from your overall score, if far enough. */
export function openingPattern(stats: readonly GameStat[]): Pattern | null {
  if (stats.length < PATTERN_MIN_GAMES) return null;
  const overall = mean(stats.map(points))!;
  const rows = openingTable(stats)
    .filter((r) => r.games >= OPENING_MIN_GAMES && r.family !== UNKNOWN_OPENING)
    .map((r) => ({ ...r, score: (r.wins + r.draws / 2) / r.games }))
    .filter((r) => Math.abs(r.score - overall) >= OPENING_SCORE_GAP)
    .sort((a, b) => Math.abs(b.score - overall) - Math.abs(a.score - overall));
  const r = rows[0];
  if (!r) return null;
  return {
    id: `opening-${r.color}-${r.family}`,
    text: `You score ${pct(r.score)} with ${side(r.color)} in the ${r.family} (${r.games} games), against ${pct(overall)} overall.`,
  };
}

export function colorPattern(stats: readonly GameStat[]): Pattern | null {
  if (stats.length < PATTERN_MIN_GAMES) return null;
  const w = stats.filter((s) => s.color === 'w');
  const b = stats.filter((s) => s.color === 'b');
  if (w.length < COLOR_MIN_GAMES || b.length < COLOR_MIN_GAMES) return null;
  const sw = mean(w.map(points))!;
  const sb = mean(b.map(points))!;
  if (Math.abs(sw - sb) < COLOR_SCORE_GAP) return null;
  return { id: 'color-score', text: `You score ${pct(sw)} with White but ${pct(sb)} with Black.` };
}

/** Detected patterns, strongest kinds first; empty when the evidence is thin. */
export function patterns(stats: readonly GameStat[]): Pattern[] {
  return [
    troublePattern,
    lateBlunderPattern,
    phaseBlunderPattern,
    phaseAccuracyPattern,
    openingPattern,
    colorPattern,
    troubleHabitPattern,
  ]
    .map((f) => f(stats))
    .filter((p): p is Pattern => !!p);
}
