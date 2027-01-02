import { NO_FILTER, filterStats } from './gameFilter';
import { describe, expect, it } from 'vitest';
import { parsePgn } from './pgn';
import { buildReview } from './review/review';
import { EMPTY_BOOK } from './review/book';
import { CHECK_GAME_PGN, checkGameEvals } from '../test/recorded';
import type { RecentGame } from './chesscom';
import {
  COLOR_SCORE_GAP,
  LATE_MOVE,
  PATTERN_MIN_GAMES,
  STATS_VERSION,
  accuracyByOpponent,
  accuracyByResult,
  clockStat,
  colorPattern,
  lateBlunderPattern,
  OPENING_MIN_GAMES,
  openingPattern,
  parseTimeControl,
  patterns,
  phaseAccuracy,
  phaseAccuracyPattern,
  phaseBlunderPattern,
  ratingBand,
  byTimeClass,
  ratingSeries,
  subsetAccuracy,
  timeManagement,
  troubleHabitPattern,
  troublePattern,
  troubleThreshold,
  type ClockStat,
  accuracyTrend,
  errorProfile,
  fromRow,
  headline,
  openingFamily,
  openingFromHeaders,
  openingTable,
  phaseOf,
  summarizeGame,
  toRow,
  type GameStat,
} from './stats';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('phases', () => {
  it('opening for the first 10 moves, middlegame after, endgame at 6 pieces or fewer', () => {
    expect(phaseOf(START, 1)).toBe('opening');
    expect(phaseOf(START, 20)).toBe('opening');
    expect(phaseOf(START, 21)).toBe('middlegame');
    expect(phaseOf('4k3/pp3ppp/8/8/8/8/PP3PPP/R2QK2R w - - 0 1', 5)).toBe('endgame');
    expect(phaseOf('r3k2r/pp3ppp/8/8/8/8/PP3PPP/R2QKB1R w - - 0 1', 30)).toBe('endgame');
    expect(phaseOf('r2qk2r/pp3ppp/8/8/8/8/PP3PPP/R2QKB1R w - - 0 1', 30)).toBe('middlegame');
  });
});

describe('openings', () => {
  it('reads the name from ECOUrl without the move list', () => {
    expect(openingFromHeaders({ ECO: 'C28', ECOUrl: 'https://www.chess.com/openings/Vienna-Game-Falkbeer-Variation-3.f4' })).toEqual({
      eco: 'C28',
      name: 'Vienna Game Falkbeer Variation',
    });
    expect(openingFromHeaders({ ECOUrl: 'https://www.chess.com/openings/Sicilian-Defense-Closed-2...Nc6-3.g3' }).name).toBe(
      'Sicilian Defense Closed',
    );
    expect(openingFromHeaders({})).toEqual({ eco: null, name: null });
  });
  it('groups by family', () => {
    expect(openingFamily('Sicilian Defense Closed')).toBe('Sicilian Defense');
    expect(openingFamily('Vienna Game Falkbeer Variation')).toBe('Vienna Game');
    expect(openingFamily('Kings Pawn Opening Leonardis Variation')).toBe('Kings Pawn Opening');
    expect(openingFamily('Bishops Opening')).toBe('Bishops Opening');
    expect(openingFamily('Caro Kann Advance Variation')).toBe('Caro Kann Advance');
  });
});

const info: RecentGame = {
  id: 'g2',
  url: '',
  pgn: CHECK_GAME_PGN,
  endTime: 1_766_000_000,
  timeClass: 'rapid',
  timeControl: '600',
  rated: true,
  white: { username: 'Me', rating: 778, result: 'win' },
  black: { username: 'Them', rating: 767, result: 'resigned' },
  userColor: 'w',
  outcome: 'win',
};

describe('summarizeGame', () => {
  const game = parsePgn(CHECK_GAME_PGN);
  const review = buildReview(game, checkGameEvals(), EMPTY_BOOK);
  const s = summarizeGame(info, 'me', game, review, 'test');

  it('counts only the player’s moves and splits errors by phase', () => {
    expect(s.color).toBe('w');
    expect(s.rating).toBe(778);
    expect(s.opponent).toBe('Them');
    expect(s.accuracy).toBe(review.accuracy.w);
    const mine = review.moves.filter((m) => m?.color === 'w').length;
    expect(Object.values(s.labels).reduce((a, b) => a + b, 0)).toBe(mine);
    expect(s.labels.miss).toBe(2);
    // 11. g3 and 12. Nxg4 are moves 11–12: middlegame.
    expect(s.phaseErrors.middlegame?.miss).toBe(2);
    expect(s.phaseErrors.opening?.miss).toBeUndefined();
  });
  it('round-trips through a database row', () => {
    expect(fromRow(toRow(s))).toEqual(s);
  });
  it('old rows without the detail columns load with nulls', () => {
    const row = toRow(s);
    delete row.stats_version;
    delete row.phase_accuracy;
    delete row.clock;
    delete row.blunder_moves;
    expect(fromRow(row)).toMatchObject({ statsVersion: null, phaseAccuracy: null, clock: null, blunderMoves: null });
  });
  it('stores the stats version, phase accuracy and blunder moves; no clock without [%clk]', () => {
    expect(s.statsVersion).toBe(STATS_VERSION);
    expect(s.clock).toBeNull();
    expect(Object.keys(s.phaseAccuracy!).sort()).toEqual(['middlegame', 'opening']);
    for (const a of Object.values(s.phaseAccuracy!)) expect(a).toBeGreaterThan(0);
    expect(s.blunderMoves).toEqual(
      review.moves.filter((m) => m?.color === 'w' && m.label === 'blunder').map((m) => game.plies[m!.ply - 1]!.moveNumber),
    );
  });
  it('subset accuracy over every move equals the game accuracy', () => {
    expect(subsetAccuracy(review, 'w', () => true)).toBeCloseTo(review.accuracy.w!, 10);
    expect(subsetAccuracy(review, 'b', () => true)).toBeCloseTo(review.accuracy.b!, 10);
    expect(subsetAccuracy(review, 'w', () => false)).toBeNull();
  });
});

describe('clocks', () => {
  it('parses time controls', () => {
    expect(parseTimeControl('600')).toEqual({ base: 600, increment: 0 });
    expect(parseTimeControl('180+2')).toEqual({ base: 180, increment: 2 });
    expect(parseTimeControl('1/86400')).toBeNull();
    expect(parseTimeControl('-')).toBeNull();
    expect(parseTimeControl(undefined)).toBeNull();
  });
  it('time trouble is 10% of the clock, or 30 s when that is at most a quarter of it', () => {
    expect(troubleThreshold(600)).toBe(60);
    expect(troubleThreshold(180)).toBe(30);
    expect(troubleThreshold(60)).toBe(15);
  });

  const game = parsePgn(CHECK_GAME_PGN);
  const review = buildReview(game, checkGameEvals(), EMPTY_BOOK);
  // White starts with 180 s and spends 5 s a move, so drops under 30 s at move 31.
  const timed = {
    ...game,
    plies: game.plies.map((p) => ({ ...p, clockMs: (180 - 5 * p.moveNumber) * 1000 })),
  };

  it('skips games without a clock on every move', () => {
    expect(clockStat(game, review, 'w', '180')).toBeNull();
    expect(clockStat(timed, review, 'w', '1/86400')).toBeNull();
    const partial = { ...timed, plies: timed.plies.map((p, i) => (i === 4 ? { ...p, clockMs: undefined } : p)) };
    expect(clockStat(partial, review, 'w', '180')).toBeNull();
  });
  it('time per move by phase, and moves in time trouble', () => {
    const c = clockStat(timed, review, 'w', '180')!;
    const mine = game.plies.filter((p) => p.color === 'w');
    expect(c.troubleMoves + c.calmMoves).toBe(mine.length);
    expect(c.troubleMoves).toBe(mine.filter((p) => 180 - 5 * p.moveNumber < 30).length);
    const sec = Object.values(c.phaseTime).reduce((a, t) => a + t!.sec, 0);
    expect(sec).toBeCloseTo(5 * mine.length);
    expect(c.phaseTime.opening).toEqual({ sec: 50, moves: 10 });
    const errors = review.moves.filter((m) => m?.color === 'w' && ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(m.label)).length;
    expect(c.troubleErrors + c.calmErrors).toBe(errors);
    if (c.troubleMoves === 0) expect(c.troubleAccuracy).toBeNull();
    expect(c.calmAccuracy).not.toBeNull();
  });
  it('adds the increment back to the time spent', () => {
    const inc = { ...game, plies: game.plies.map((p) => ({ ...p, clockMs: 180_000 })) };
    const c = clockStat(inc, review, 'w', '180+2')!;
    expect(c.phaseTime.opening).toEqual({ sec: 20, moves: 10 });
  });
});

function stat(p: Partial<GameStat>): GameStat {
  return {
    gameId: Math.random().toString(36),
    username: 'me',
    playedAt: '2026-01-01T00:00:00Z',
    timeClass: 'blitz',
    color: 'w',
    outcome: 'win',
    rating: 800,
    opponent: 'x',
    opponentRating: 800,
    eco: null,
    opening: 'Italian Game Two Knights',
    plies: 40,
    accuracy: 80,
    opponentAccuracy: 70,
    labels: {},
    phaseErrors: {},
    engine: 'test',
    statsVersion: 2,
    phaseAccuracy: null,
    clock: null,
    blunderMoves: null,
    ...p,
  };
}

describe('aggregates', () => {
  const rows = [
    stat({ playedAt: '2026-01-03T00:00:00Z', accuracy: 90, outcome: 'win', labels: { blunder: 1 }, phaseErrors: { endgame: { blunder: 1 } } }),
    stat({ playedAt: '2026-01-01T00:00:00Z', accuracy: 70, outcome: 'loss', color: 'b', opening: 'Sicilian Defense Closed' }),
    stat({ playedAt: '2026-01-02T00:00:00Z', accuracy: 80, outcome: 'draw', timeClass: 'rapid', labels: { miss: 2 } }),
  ];
  it('filters by time class and colour', () => {
    expect(filterStats(rows, { ...NO_FILTER, timeClass: 'blitz' }, Date.now())).toHaveLength(2);
    expect(filterStats(rows, { ...NO_FILTER, color: 'b' }, Date.now())).toHaveLength(1);
  });
  it('headline numbers', () => {
    const h = headline(rows);
    expect(h.games).toBe(3);
    expect(h.accuracy).toBeCloseTo(80);
    expect(h.score).toBeCloseTo(0.5);
    expect(h.perGame.blunder).toBeCloseTo(1 / 3);
    expect(h.perGame.miss).toBeCloseTo(2 / 3);
    expect(headline([]).accuracy).toBeNull();
  });
  it('trend is oldest first with a rolling mean', () => {
    const t = accuracyTrend(rows, 2);
    expect(t.map((p) => p.accuracy)).toEqual([70, 80, 90]);
    expect(t.map((p) => p.rolling)).toEqual([70, 75, 85]);
  });
  it('error profile is per game', () => {
    expect(errorProfile(rows).endgame.blunder).toBeCloseTo(1 / 3);
    expect(errorProfile([]).opening.mistake).toBe(0);
  });
  it('splits by result and by opponent rating band', () => {
    expect(accuracyByResult(rows).map((r) => [r.key, r.games, r.accuracy])).toEqual([
      ['win', 1, 90],
      ['draw', 1, 80],
      ['loss', 1, 70],
    ]);
    expect(ratingBand(stat({ rating: 800, opponentRating: 850 }))).toBe('higher');
    expect(ratingBand(stat({ rating: 800, opponentRating: 849 }))).toBe('similar');
    expect(ratingBand(stat({ rating: 800, opponentRating: 750 }))).toBe('lower');
    expect(ratingBand(stat({ rating: null }))).toBeNull();
    const o = accuracyByOpponent([stat({ opponentRating: 900, outcome: 'loss' }), stat({ opponentRating: 700 })]);
    expect(o.map((r) => [r.key, r.games, r.score])).toEqual([
      ['higher', 1, 0],
      ['similar', 0, null],
      ['lower', 1, 1],
    ]);
  });
  it('rating series per time class, oldest first, most played first', () => {
    const r = ratingSeries([
      stat({ timeClass: 'rapid', rating: 900, playedAt: '2026-01-02T00:00:00Z' }),
      stat({ timeClass: 'blitz', rating: 810, playedAt: '2026-01-03T00:00:00Z' }),
      stat({ timeClass: 'blitz', rating: 800, playedAt: '2026-01-01T00:00:00Z' }),
      stat({ timeClass: 'blitz', rating: null }),
    ]);
    expect(r.map((x) => x.timeClass)).toEqual(['blitz', 'rapid']);
    expect(r[0]!.points.map((p) => p.rating)).toEqual([800, 810]);
  });
  it('time classes go from rapid to daily, others last', () => {
    expect(['zen', 'daily', 'bullet', 'imported', 'rapid', 'blitz'].sort(byTimeClass)).toEqual(['rapid', 'blitz', 'bullet', 'daily', 'imported', 'zen']);
  });
  it('phase accuracy averages games that have it', () => {
    const pa = phaseAccuracy([stat({ phaseAccuracy: { opening: 90, endgame: 60 } }), stat({ phaseAccuracy: { opening: 80 } }), stat({})]);
    expect(pa.opening).toEqual({ accuracy: 85, games: 2 });
    expect(pa.endgame).toEqual({ accuracy: 60, games: 1 });
    expect(pa.middlegame).toEqual({ accuracy: null, games: 0 });
  });
  it('opening table groups family and colour', () => {
    const t = openingTable(rows);
    expect(t[0]).toMatchObject({ family: 'Italian Game', color: 'w', games: 2, wins: 1, draws: 1, losses: 0, accuracy: 85 });
    expect(t[1]).toMatchObject({ family: 'Sicilian Defense', color: 'b', games: 1, losses: 1 });
  });
});

const clock = (p: Partial<ClockStat>): ClockStat => ({
  base: 180,
  increment: 0,
  troubleMoves: 0,
  calmMoves: 30,
  troubleErrors: 0,
  calmErrors: 1,
  troubleAccuracy: null,
  calmAccuracy: 85,
  phaseTime: { opening: { sec: 30, moves: 10 }, middlegame: { sec: 100, moves: 20 } },
  ...p,
});

const many = (n: number, p: (i: number) => Partial<GameStat>) => Array.from({ length: n }, (_, i) => stat(p(i)));

describe('time management', () => {
  it('aggregates clocked games and counts those without', () => {
    const t = timeManagement([
      stat({ clock: clock({ troubleMoves: 10, calmMoves: 20, troubleErrors: 3, calmErrors: 1, troubleAccuracy: 60, calmAccuracy: 90 }) }),
      stat({ clock: clock({}) }),
      stat({ clock: null }),
    ]);
    expect(t.games).toBe(2);
    expect(t.noClock).toBe(1);
    expect(t.troubleGames).toBe(1);
    expect(t.trouble).toMatchObject({ moves: 10, accuracy: 60, errorsPerGame: 1.5, errorsPer10: 3 });
    expect(t.calm.moves).toBe(50);
    expect(t.calm.accuracy).toBeCloseTo((90 * 20 + 85 * 30) / 50);
    expect(t.calm.errorsPerGame).toBe(1);
    expect(t.secPerMove.opening).toBe(3);
    expect(t.secPerMove.middlegame).toBe(5);
    expect(t.secPerMove.endgame).toBeNull();
    expect(timeManagement([]).trouble.errorsPerGame).toBeNull();
  });
});

describe('patterns', () => {
  const trouble = (i: number) => ({ clock: clock({ troubleMoves: 4, calmMoves: 26, troubleAccuracy: 70, calmAccuracy: 84 + (i % 2) }) });
  it('time trouble accuracy drop, only with enough games and moves', () => {
    expect(troublePattern(many(PATTERN_MIN_GAMES, trouble))?.text).toBe('Your accuracy drops from 85 to 70 when you’re low on time.');
    expect(troublePattern(many(PATTERN_MIN_GAMES - 1, trouble))).toBeNull();
    expect(troublePattern(many(PATTERN_MIN_GAMES, () => ({ clock: clock({ troubleMoves: 1, troubleAccuracy: 50 }) })))).toBeNull();
    expect(troublePattern(many(10, () => ({ clock: clock({ troubleMoves: 4, troubleAccuracy: 80 }) })))).toBeNull();
  });
  it('time trouble habit', () => {
    expect(troubleHabitPattern(many(10, (i) => ({ clock: clock({ troubleMoves: i < 6 ? 3 : 0 }) })))?.text).toBe(
      'You get into time trouble in 6 of 10 games.',
    );
    expect(troubleHabitPattern(many(10, (i) => ({ clock: clock({ troubleMoves: i < 4 ? 3 : 0 }) })))).toBeNull();
  });
  it('late blunders', () => {
    const late = many(9, (i) => ({ blunderMoves: i < 6 ? [LATE_MOVE + 5] : i < 8 ? [12] : [] }));
    expect(lateBlunderPattern(late)?.text).toBe('Most of your blunders (6 of 8) come after move 30.');
    expect(lateBlunderPattern(many(9, (i) => ({ blunderMoves: i < 6 ? [40] : [] })))?.text).toBe('All 6 of your blunders come after move 30.');
    expect(lateBlunderPattern(many(9, (i) => ({ blunderMoves: i < 4 ? [40] : i < 8 ? [12] : [] })))).toBeNull();
    // Old rows (no blunder moves) don't count.
    expect(lateBlunderPattern([...late.slice(0, 7), ...many(5, () => ({ blunderMoves: null }))])).toBeNull();
  });
  it('blunders in one phase', () => {
    const rows = many(10, (i) => ({ phaseErrors: i < 7 ? { endgame: { blunder: 1 } } : { opening: { blunder: 1 } } }));
    expect(phaseBlunderPattern(rows)?.text).toBe('Most of your blunders (7 of 10) come in the endgame.');
    expect(phaseBlunderPattern(many(10, (i) => ({ phaseErrors: i < 5 ? { endgame: { blunder: 1 } } : { opening: { blunder: 1 } } })))).toBeNull();
  });
  it('weakest phase', () => {
    const rows = many(8, () => ({ phaseAccuracy: { opening: 88, middlegame: 80, endgame: 70 } }));
    expect(phaseAccuracyPattern(rows)?.text).toBe('Endgame is your weakest phase: accuracy 70, against 88 in the opening.');
    expect(phaseAccuracyPattern(many(8, () => ({ phaseAccuracy: { opening: 80, middlegame: 75 } })))).toBeNull();
    expect(phaseAccuracyPattern(many(7, () => ({ phaseAccuracy: { opening: 90, middlegame: 60 } })))).toBeNull();
  });
  it('opening score far from overall', () => {
    const rows = [
      ...many(8, (i) => ({ color: 'b', opening: 'Sicilian Defense Najdorf', outcome: i < 3 ? 'win' : 'loss' })),
      ...many(8, () => ({ color: 'w', opening: 'Italian Game', outcome: 'win' })),
    ];
    // Overall 11/16 = 69%; Sicilian 3/8 = 38% (31 points off); Italian 100% (31 off) — the first found wins ties.
    const p = openingPattern(rows)!;
    expect(p.text).toMatch(/^You score (38% with Black in the Sicilian Defense|100% with White in the Italian Game) \(8 games\), against 69% overall\.$/);
    expect(openingPattern(many(10, (i) => ({ outcome: i % 2 ? 'win' : 'loss' })))).toBeNull();
  });
  it('colour gap', () => {
    const rows = [...many(5, () => ({ color: 'w', outcome: 'win' })), ...many(5, (i) => ({ color: 'b', outcome: i < 2 ? 'win' : 'loss' }))];
    expect(colorPattern(rows)?.text).toBe('You score 100% with White but 40% with Black.');
    expect(colorPattern(many(10, (i) => ({ color: i % 2 ? 'w' : 'b' })))).toBeNull();
    expect(COLOR_SCORE_GAP).toBeGreaterThan(0);
  });
  it('an opening nobody can name is no pattern', () => {
    const lost = many(OPENING_MIN_GAMES, () => ({ opening: null, eco: null, outcome: 'loss' as const }));
    const won = many(OPENING_MIN_GAMES * 2, () => ({ opening: 'Vienna Game', outcome: 'win' as const }));
    expect(openingPattern([...lost, ...won])?.text ?? '').not.toContain('Unknown');
  });
  it('nothing on thin evidence', () => {
    expect(patterns(many(PATTERN_MIN_GAMES - 1, (i) => ({ ...trouble(i), blunderMoves: [40], color: i % 2 ? 'w' : 'b' })))).toEqual([]);
    expect(patterns(many(PATTERN_MIN_GAMES, trouble)).map((p) => p.id)).toEqual(['trouble-accuracy', 'trouble-often']);
  });
});
