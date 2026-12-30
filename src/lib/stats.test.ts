import { describe, expect, it } from 'vitest';
import { parsePgn } from './pgn';
import { buildReview } from './review/review';
import { EMPTY_BOOK } from './review/book';
import { CHECK_GAME_PGN, checkGameEvals } from '../test/recorded';
import type { RecentGame } from './chesscom';
import {
  accuracyTrend,
  applyFilter,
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
    expect(applyFilter(rows, { timeClass: 'blitz', color: 'both' })).toHaveLength(2);
    expect(applyFilter(rows, { timeClass: 'all', color: 'b' })).toHaveLength(1);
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
  it('opening table groups family and colour', () => {
    const t = openingTable(rows);
    expect(t[0]).toMatchObject({ family: 'Italian Game', color: 'w', games: 2, wins: 1, draws: 1, losses: 0, accuracy: 85 });
    expect(t[1]).toMatchObject({ family: 'Sicilian Defense', color: 'b', games: 1, losses: 1 });
  });
});
