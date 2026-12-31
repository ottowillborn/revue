import { describe, expect, it } from 'vitest';
import type { PositionEval } from '../../engine/types';
import { morphyEvals } from '../../test/recorded';
import { parsePgn } from '../pgn';
import { SAMPLE_PGN } from '../sample';
import { EMPTY_BOOK } from './book';
import { TAKEAWAY } from './causes';
import { explainAt } from './explain';
import { bestMoment, highlights } from './moments';
import { captureHolds } from './motifs';
import { purposeOf } from './purpose';
import { buildReview, type ReviewMemo } from './review';

const cp = (fen: string, score: number, pv: string[]): PositionEval => ({
  fen,
  lines: [{ score: { type: 'cp', cp: score }, pv, depth: 16 }],
  score: { type: 'cp', cp: score },
  depth: 16,
});

/** Explains the only move of a game from `fen`. */
function explain(fen: string, san: string, before: [number, string[]], after: [number, string[]]) {
  const g = parsePgn(`[FEN "${fen}"]\n\n${fen.split(' ')[5]}${fen.split(' ')[1] === 'w' ? '.' : '...'} ${san}`);
  const r = buildReview(g, [cp(fen, ...before), cp(g.plies[0]!.after, ...after)], EMPTY_BOOK);
  return explainAt(g, r, 0)!;
}

describe('reasons (positions from beginner games)', () => {
  it('a pawn that is simply given away', () => {
    const e = explain(
      'rnbq1rk1/ppp1pp1p/3p2pb/4P3/3P4/2N2N2/PPP2PPP/R2QKB1R w KQ - 0 7',
      'g4',
      [-30, ['f1c4', 'b8c6', 'h2h3', 'd6e5', 'd4e5', 'd8d1', 'a1d1', 'h6g7']],
      [-380, ['c8g4', 'h1g1', 'd8c8', 'f1e2', 'b8c6', 'd1d3', 'd6e5', 'f3e5']],
    );
    expect(e.kind).toBe('lost-pawn');
    expect(e.text).toBe('Loses the pawn on g4: Bxg4 takes it.');
    expect(e.better).toEqual({ san: 'Bc4', does: 'develops the bishop' });
    expect(e.takeaway).toBe(TAKEAWAY['lost-pawn']);
    expect(e.plies).toBe(1);
  });

  it('does not call a piece hanging when taking it loses a rook', () => {
    // hxg5 looks like it wins the knight, but the h-pawn shields the rook: Qxh8.
    const after = 'r1bqkbnr/p3np2/2p1p2p/1p1pP1N1/3P3Q/N1P5/PP3PPP/R1B1KB1R b KQkq - 1 10';
    expect(captureHolds(after, 'hxg5')).toBe(false);
    const e = explain(
      'r1bqkbnr/p3np2/2p1p2p/1p1pP1N1/3P3Q/2P5/PP3PPP/RNB1KB1R w KQkq - 0 10',
      'Na3',
      [280, ['g5f3', 'e7g6', 'h4d8', 'e8d8', 'h2h4', 'h6h5', 'f1d3', 'a7a5']],
      [-170, ['e7g6', 'h4g3', 'h6g5', 'c1g5', 'f8e7', 'g5d2', 'g8h6', 'a3c2']],
    );
    expect(e.kind).not.toBe('hanging-piece');
    expect(e.text).not.toContain('hxg5 wins');
  });

  it('a piece chased with tempo, and giving up castling', () => {
    const chased = explain(
      'r1bqkbnr/1pp1pppp/p1n5/1B6/8/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 6',
      'Ba4',
      [120, ['b5c6', 'b7c6', 'd2d4', 'g8f6', 'e1g1', 'e7e6']],
      [0, ['b7b5', 'a4b3', 'e7e6', 'd2d4', 'c6a5', 'e1g1']],
    );
    expect(chased.text).toBe('Lets Black play b5, attacking the bishop on a4.');
    const king = explain('4k2r/3q1ppp/8/8/8/8/3Q1PPP/4K2R w K - 0 20', 'Ke2', [100, ['e1g1']], [-150, ['e8g8']]);
    expect(king.kind).toBe('lost-castling');
    expect(king.better?.does).toBe('gets the king to safety');
  });

  it('gives no takeaway when no reason is found', () => {
    const e = explain('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', 'Kf1', [600, ['e1d2']], [250, ['e8e7']]);
    expect(e).toMatchObject({ kind: 'missed-better', found: false });
    expect(e.takeaway).toBeUndefined();
    expect(e.text).toContain('No single tactic explains this one');
  });

  it('purposeOf names only what it can check', () => {
    expect(purposeOf('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', ['a1a8'])).toBe('is checkmate');
    expect(purposeOf('4k3/p7/8/4p3/8/5N2/7P/4K3 w - - 0 1', ['f3e5', 'a7a6'])).toBe('wins a pawn');
    // An even trade cut off mid-exchange wins nothing.
    expect(purposeOf('4k3/2p5/3n4/8/4N3/8/8/4K3 w - - 0 30', ['e4d6'])).toBeNull();
  });
});

describe('labels', () => {
  const game = parsePgn(SAMPLE_PGN);
  const evals = morphyEvals();

  it('never change once shown, whatever order positions finish in', () => {
    const final = buildReview(game, evals, EMPTY_BOOK).moves.map((m) => m!.label);
    // Every position's predecessor finishes after it: the worst case.
    const orders = [evals.map((_, i) => evals.length - 1 - i), evals.map((_, i) => (i * 7) % evals.length)];
    for (const order of orders) {
      expect(new Set(order).size).toBe(evals.length);
      const got: (PositionEval | undefined)[] = new Array(evals.length);
      const memo: ReviewMemo = new Map();
      for (const i of order) {
        got[i] = evals[i];
        buildReview(game, got, EMPTY_BOOK, memo).moves.forEach((m, k) => m && expect(m.label).toBe(final[k]));
      }
    }
  });
});

describe('highlights', () => {
  const review = buildReview(parsePgn(SAMPLE_PGN), morphyEvals(), EMPTY_BOOK);

  it('at most three mistakes of the player’s side and one good move, in order', () => {
    for (const side of ['w', 'b'] as const) {
      const hs = highlights(review.moves, side);
      expect(hs.filter((h) => h.kind !== 'good').length).toBeLessThanOrEqual(3);
      expect(hs.filter((h) => h.kind === 'good').length).toBeLessThanOrEqual(1);
      for (const h of hs) expect(review.moves[h.ply - 1]!.color).toBe(side);
      expect(hs.map((h) => h.ply)).toEqual(hs.map((h) => h.ply).sort((a, b) => a - b));
    }
    expect(highlights(review.moves, 'b').some((h) => h.kind !== 'good')).toBe(true);
  });

  it('praises the queen sacrifice', () => {
    expect(review.moves[bestMoment(review.moves, 'w')!.ply - 1]!.san).toBe('Qb8+');
  });

  it('waits until every move is reviewed', () => {
    expect(highlights([review.moves[0], undefined], null)).toEqual([]);
  });
});
