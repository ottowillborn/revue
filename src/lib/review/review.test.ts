import { describe, expect, it } from 'vitest';
import { winPercent, winFor } from './win';
import { gameAccuracy, moveAccuracy, winLoss } from './accuracy';
import { classify, type ClassifyInput } from './classify';
import { LABEL_CONFIG } from './config';
import { see, bestCaptureGain, bestLegalCaptureGain } from './see';
import { parseBoard, sqIndex } from './board';
import { buildReview, sacrificeAmount } from './review';
import { OpeningBook, EMPTY_BOOK, type OpeningBookData } from './book';
import { TemplateExplainer, detectFork, materialAlongLine } from './explain';
import bookData from '../../data/openings.json';
import { parsePgn } from '../pgn';
import { SAMPLE_PGN } from '../sample';
import { CHECK_GAME_PGN, checkGameEvals, morphyEvals } from '../../test/recorded';
import type { PositionEval } from '../../engine/types';

const book = new OpeningBook(bookData as unknown as OpeningBookData);

describe('win% and accuracy formulas', () => {
  it('maps centipawns to win chance', () => {
    expect(winPercent(0)).toBe(50);
    expect(winPercent(1000)).toBeCloseTo(97.55, 1);
    expect(winPercent(-1000)).toBeCloseTo(2.45, 1);
    expect(winPercent(100) + winPercent(-100)).toBeCloseTo(100, 10);
    expect(winFor({ type: 'cp', cp: 300 }, 'b')).toBeCloseTo(100 - winPercent(300), 10);
    expect(winFor({ type: 'mate', moves: 3, winner: 'b' }, 'b')).toBeCloseTo(winPercent(1000), 10);
  });
  it('computes move accuracy and clamps it', () => {
    expect(moveAccuracy(0)).toBeCloseTo(100, 3);
    expect(moveAccuracy(10)).toBeCloseTo(103.1668 * Math.exp(-0.4354) - 3.1669, 6);
    expect(moveAccuracy(100)).toBe(0);
  });
  it('loss is 0 for the engine choice and never negative', () => {
    expect(winLoss(60, 40, true)).toBe(0);
    expect(winLoss(60, 40, false)).toBe(20);
    expect(winLoss(40, 60, false)).toBe(0);
  });
  it('game accuracy: perfect play ≈ 100, zero-accuracy moves do not divide by zero', () => {
    const wins = Array.from({ length: 21 }, () => 50);
    const perfect = Array.from({ length: 20 }, (_, i) => ({ color: (i % 2 ? 'b' : 'w') as 'w' | 'b', accuracy: 100 }));
    const acc = gameAccuracy(wins, perfect);
    expect(acc.w).toBeCloseTo(100, 5);
    expect(acc.b).toBeCloseTo(100, 5);
    const awful = perfect.map((m) => ({ ...m, accuracy: 0 }));
    const a2 = gameAccuracy(wins, awful);
    expect(Number.isFinite(a2.w!)).toBe(true);
    expect(a2.w).toBeGreaterThanOrEqual(0);
    expect(gameAccuracy([50, 50], [{ color: 'w', accuracy: 80 }]).b).toBeNull();
  });
  it('one blunder pulls accuracy down more than its share (harmonic mean)', () => {
    const wins = [50, 50, 50, 50, 50, 20, 20];
    const moves = [100, 100, 100, 100, 10, 100].map((accuracy, i) => ({ color: (i % 2 ? 'b' : 'w') as 'w' | 'b', accuracy }));
    const acc = gameAccuracy(wins, moves);
    expect(acc.w!).toBeLessThan((100 + 100 + 10) / 3);
    expect(acc.b).toBeCloseTo(100, 5);
  });
});

describe('label boundaries', () => {
  const base: ClassifyInput = {
    inBook: false,
    onlyMove: false,
    playedBest: false,
    loss: 0,
    winAfter: 50,
    bestWin: 50,
    secondWin: 48,
    sacrifice: 0,
    simpleRecapture: false,
  };
  const at = (o: Partial<ClassifyInput>) => classify({ ...base, ...o });
  it('loss thresholds (expected points)', () => {
    expect(at({ loss: 1.99 })).toBe('excellent');
    expect(at({ loss: 2 })).toBe('good');
    expect(at({ loss: 5.99 })).toBe('good');
    expect(at({ loss: 6 })).toBe('inaccuracy');
    expect(at({ loss: 7.39 })).toBe('inaccuracy');
    expect(at({ loss: 7.4 })).toBe('mistake');
    expect(at({ loss: 14.99 })).toBe('mistake');
    expect(at({ loss: 15 })).toBe('blunder');
    expect(at({ loss: 80 })).toBe('blunder');
  });
  it('best and great', () => {
    expect(at({ playedBest: true })).toBe('best');
    expect(at({ playedBest: true, bestWin: 63, secondWin: 50 })).toBe('great');
    expect(at({ playedBest: true, bestWin: 63, secondWin: 50.01 })).toBe('best');
    expect(at({ playedBest: true, bestWin: 63, secondWin: 40, simpleRecapture: true })).toBe('best');
    expect(at({ playedBest: true, bestWin: 63, secondWin: undefined })).toBe('best');
    // Great needs the first choice: a non-best move with a big gap is graded by loss.
    expect(at({ playedBest: false, loss: 1, bestWin: 60, secondWin: 40 })).toBe('excellent');
  });
  it('great: the best move punishing an opponent blunder', () => {
    expect(at({ playedBest: true, opponentLoss: 20 })).toBe('great');
    expect(at({ playedBest: true, opponentLoss: 19.9 })).toBe('best');
    // Even a recapture counts when it punishes (5...Bxd4 after 5. Nxd4??).
    expect(at({ playedBest: true, opponentLoss: 24, simpleRecapture: true })).toBe('great');
  });
  it('miss: letting the opponent’s error go', () => {
    const m = { opponentLoss: 11, bestWin: 65, loss: 13 };
    expect(at(m)).toBe('miss');
    expect(at({ ...m, loss: 21 })).toBe('miss');
    expect(at({ ...m, loss: 5.99 })).toBe('good');
    expect(at({ ...m, opponentLoss: 9.9 })).toBe('mistake');
    expect(at({ ...m, bestWin: 53.9 })).toBe('mistake');
  });
  it('brilliant conditions', () => {
    const b = { sacrifice: 1, loss: 0, playedBest: true, winAfter: 60, bestWin: 92, secondWin: 70 };
    expect(at(b)).toBe('brilliant');
    expect(at({ ...b, sacrifice: 0 })).toBe('great');
    expect(at({ ...b, loss: 2, playedBest: false })).toBe('good');
    expect(at({ ...b, loss: 1.99, playedBest: false })).toBe('brilliant');
    expect(at({ ...b, winAfter: 49.9 })).toBe('great');
    expect(at({ ...b, winAfter: LABEL_CONFIG.brilliantMinWinAfter })).toBe('brilliant');
    expect(at({ ...b, secondWin: 79.9 })).toBe('brilliant');
    expect(at({ ...b, secondWin: 80 })).toBe('best'); // gap 12 < 13, not great either
    expect(at({ ...b, secondWin: undefined })).toBe('best');
  });
  it('book and forced take priority', () => {
    expect(at({ inBook: true, loss: 50 })).toBe('book');
    expect(at({ onlyMove: true, loss: 50 })).toBe('forced');
    expect(at({ onlyMove: true, sacrifice: 9, secondWin: 10, winAfter: 90 })).toBe('forced');
  });
});

describe('static exchange evaluation', () => {
  it('free piece', () => {
    // Black knight on e5 attacked by a white pawn, undefended.
    expect(see('4k3/8/8/4n3/3P4/8/8/4K3 w - - 0 1', 'e5', 'w')).toBe(3);
  });
  it('defended piece of equal value is worth 0', () => {
    expect(see('4k3/8/5p2/4n3/8/3N4/8/4K3 w - - 0 1', 'e5', 'w')).toBe(0);
  });
  it('pawn takes defended knight wins 2', () => {
    expect(see('4k3/8/5p2/4n3/3P4/8/8/4K3 w - - 0 1', 'e5', 'w')).toBe(2);
  });
  it('rook takes defended pawn loses, so SEE declines (0)', () => {
    expect(see('4k3/8/5p2/4p3/8/8/8/4RK2 w - - 0 1', 'e5', 'w')).toBe(0);
  });
  it('x-ray battery behind a rook counts', () => {
    // Rooks on e1,e2 vs black rook e8 defending pawn e5: R takes, R recaptures, R takes again.
    expect(see('4r1k1/8/8/4p3/8/8/4R3/4R1K1 w - - 0 1', 'e5', 'w')).toBe(1);
  });
  it('king cannot capture a defended piece', () => {
    expect(see('4k3/8/8/8/8/2b5/3p4/4K3 w - - 0 1', 'd2', 'w')).toBe(0);
    expect(see('4k3/8/8/8/8/8/3p4/4K3 w - - 0 1', 'd2', 'w')).toBe(1);
  });
  it('after 16. Qb8+ Black can win the queen', () => {
    const fen = '1Q2kb1r/p2n1ppp/4q3/4p1B1/4P3/8/PPP2PPP/2KR4 b k - 1 16';
    expect(see(fen, 'b8', 'b')).toBe(9);
    expect(bestCaptureGain(parseBoard(fen), 'b')).toEqual({ square: sqIndex('b8'), gain: 9 });
  });
});

describe('the sample game (recorded engine output)', () => {
  const game = parsePgn(SAMPLE_PGN);
  const evals = morphyEvals();
  const review = buildReview(game, evals, book);
  const m = (ply: number) => review.moves[ply - 1]!;

  it('labels 16. Qb8+ Brilliant', () => {
    const q = m(31);
    expect(q.san).toBe('Qb8+');
    expect(q.playedBest).toBe(true);
    expect(q.best?.uci).toBe('b3b8');
    expect(q.sacrifice).toBe(9);
    expect(q.secondWin!).toBeLessThan(90);
    expect(q.label).toBe('brilliant');
  });
  it('labels 16...Nxb8 Forced and finds the terminal mate', () => {
    expect(m(32).label).toBe('forced');
    expect(evals[33]!.terminal).toBe('checkmate');
    expect(review.whiteWins[33]).toBeCloseTo(winPercent(1000), 6);
  });
  it('opens in book with a name, and leaves book', () => {
    expect(m(1).label).toBe('book');
    expect(review.opening?.name).toMatch(/Philidor/);
    expect(review.moves.some((x) => x!.label !== 'book')).toBe(true);
  });
  it('produces accuracy for both players and consistent counts', () => {
    expect(review.complete).toBe(true);
    expect(review.accuracy.w!).toBeGreaterThan(review.accuracy.b!);
    const total = (s: 'w' | 'b') => Object.values(review.counts[s]).reduce((a, b) => a + b, 0);
    expect(total('w')).toBe(17);
    expect(total('b')).toBe(16);
    expect(review.keyMoments).toContain(31);
  });
  it('streams: a partial review is safe', () => {
    const partial: (PositionEval | undefined)[] = evals.map((e, i) => (i % 3 === 0 ? e : undefined));
    const r = buildReview(game, partial, EMPTY_BOOK);
    expect(r.complete).toBe(false);
    expect(r.accuracy).toEqual({ w: null, b: null });
    expect(r.moves.filter(Boolean)).toHaveLength(0);
  });
  it('net sacrifice subtracts what the move captured', () => {
    expect(sacrificeAmount(game.plies[30]!)).toBe(9); // Qb8+ captures nothing
    expect(sacrificeAmount(game.plies[28]!)).toBeLessThan(2); // 15. Bxd7+ wins a rook for a bishop
  });
  it('10. Nxb5 gives a knight for two pawns: net 1', () => {
    expect(sacrificeAmount(game.plies[18]!)).toBe(1);
  });
});

describe('Chess.com-style grading on the user game', () => {
  it('11. g3 and 12. Nxg4 miss the punishment; 14. Bf3 is a blunder; 13. exf5 punishes', () => {
    const g = parsePgn(CHECK_GAME_PGN);
    const r = buildReview(g, checkGameEvals(), EMPTY_BOOK);
    const w = (san: string) => r.moves.find((m) => m?.color === 'w' && m.san === san)!.label;
    expect(w('g3')).toBe('miss');
    expect(w('Nxg4')).toBe('miss');
    expect(w('Bf3')).toBe('blunder');
    expect(w('Nb6')).toBe('mistake');
    expect(w('exf5')).toBe('great');
    expect(r.keyMoments.length).toBeGreaterThan(0);
  });
});

describe('sacrifices only count legal captures', () => {
  it('a piece the opponent cannot take while answering check is not sacrificed', () => {
    // White Qe5+ with the knight on b6 loose to the queen on g6: Black must answer the check.
    const fen = '1r2kbnr/1p6/pN4q1/3BQb1p/3p4/3P2PP/PPP2P2/R4RK1 b k - 0 21';
    expect(bestCaptureGain(parseBoard(fen), 'b')?.gain).toBe(3); // pseudo-legal: Qxb6
    expect(bestLegalCaptureGain(fen)).toBe(0);
  });
  it('a pinned piece cannot capture', () => {
    // The black knight on e6 is pinned to its king by the rook on e1; the bishop on d4 is loose.
    const fen = '4k3/8/4n3/8/3B4/8/8/K3R3 b - - 0 1';
    expect(bestCaptureGain(parseBoard(fen), 'b')?.gain).toBe(3);
    expect(bestLegalCaptureGain(fen)).toBe(0);
  });
  it('a capture the other side can answer is netted by SEE', () => {
    // Black can take the d5 pawn with the knight, but the c4 pawn recaptures: worth nothing.
    expect(bestLegalCaptureGain('4k3/8/5n2/3P4/2P5/8/8/4K3 b - - 0 1')).toBe(0);
    // Remove the defender and the pawn is simply won.
    expect(bestLegalCaptureGain('4k3/8/5n2/3P4/8/8/8/4K3 b - - 0 1')).toBe(1);
  });
  it('the user game: 21. Qxe5+ is not Brilliant; 20. Nxe5 is (a knight for a pawn)', () => {
    const g = parsePgn(CHECK_GAME_PGN);
    const r = buildReview(g, checkGameEvals(), EMPTY_BOOK);
    const at = (san: string) => r.moves.find((m) => m?.color === 'w' && m.san === san)!;
    expect(g.plies[40]!.san).toBe('Qxe5+');
    expect(at('Qxe5+').sacrifice).toBeLessThan(LABEL_CONFIG.brilliantMinSacrifice);
    expect(at('Qxe5+').label).not.toBe('brilliant');
    expect(at('Nxe5').label).toBe('brilliant');
    expect(at('Nxe5').sacrifice).toBe(1);
    expect(r.counts.w.brilliant).toBe(1);
  });
});

// Hand-built evaluations for explainer facts.
const cp = (fen: string, cps: number[], pvs: string[][]): PositionEval => ({
  fen,
  lines: cps.map((c, i) => ({ score: { type: 'cp', cp: c }, pv: pvs[i] ?? [], depth: 16 })),
  score: { type: 'cp', cp: cps[0]! },
  depth: 16,
});

describe('template explanations', () => {
  const ex = new TemplateExplainer();
  const explainGame = (pgn: string, before: PositionEval, after: PositionEval) => {
    const g = parsePgn(pgn);
    const i = g.plies.length - 1;
    const evals: PositionEval[] = new Array(g.plies.length + 1);
    evals[i] = before;
    evals[i + 1] = after;
    const r = buildReview(g, evals, EMPTY_BOOK);
    return { e: ex.explain({ ply: g.plies[i]!, review: r.moves[i]!, before, after }), review: r.moves[i]! };
  };

  it('missed mate', () => {
    const fen = '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1';
    const before: PositionEval = {
      fen,
      lines: [{ score: { type: 'mate', moves: 1, winner: 'w' }, pv: ['a1a8'], depth: 16 }],
      score: { type: 'mate', moves: 1, winner: 'w' },
      depth: 16,
    };
    const { e } = explainGame(`[FEN "${fen}"]\n\n1. h3`, before, cp('6k1/5ppp/8/8/8/7P/5PP1/R5K1 b - - 0 1', [500], [['h7h6']]));
    expect(e.kind).toBe('missed-mate');
    expect(e.text).toContain('Misses mate in 1: 1.Ra8#');
  });

  it('allowed mate', () => {
    const fen = 'r5k1/5ppp/8/8/8/8/5PPP/6K1 w - - 0 1';
    const afterFen = 'r5k1/5ppp/8/8/8/8/5PPP/7K b - - 1 1';
    const after: PositionEval = {
      fen: afterFen,
      lines: [{ score: { type: 'mate', moves: 1, winner: 'b' }, pv: ['a8a1'], depth: 16 }],
      score: { type: 'mate', moves: 1, winner: 'b' },
      depth: 16,
    };
    const { e, review } = explainGame(`[FEN "${fen}"]\n\n1. Kh1`, cp(fen, [0, -20], [['h2h3'], ['g2g3']]), after);
    expect(review.label).toBe('blunder');
    // King boxed in by its own pawns, rook mates on the first rank.
    expect(e.kind).toBe('back-rank');
    expect(e.text).toBe('Back-rank weakness: this allows mate in 1: 1…Ra1#.');
  });

  it('hanging piece', () => {
    // 1. Nf3?? hmm: knight to d5 where a black pawn on e6 takes it.
    const fen = '4k3/8/4p3/8/8/2N5/8/4K3 w - - 0 1';
    const afterFen = '4k3/8/4p3/3N4/8/8/8/4K3 b - - 1 1';
    const { e } = explainGame(`[FEN "${fen}"]\n\n1. Nd5`, cp(fen, [300, 290], [['e1d2'], ['e1e2']]), cp(afterFen, [0], [['e6d5']]));
    expect(e.kind).toBe('hanging-piece');
    expect(e.text).toBe('Hangs the knight on d5: exd5 takes it for free.');
  });

  it('fork by the opponent’s best reply', () => {
    // Black knight jumps to c2 forking king e1 and rook a1.
    const fen = '4k3/8/8/8/1n6/8/8/R3K2R w - - 0 1';
    const after = '4k3/8/8/8/1n6/7R/8/R3K3 b - - 1 1';
    const { e } = explainGame(`[FEN "${fen}"]\n\n1. Rh3`, cp(fen, [500, 480], [['a1a4'], ['e1d2']]), cp(after, [-100], [['b4c2', 'e1d2', 'c2a1']]));
    expect(e.kind).toBe('fork');
    expect(e.text).toMatch(/^Allows a fork: Nc2\+ hits the (king and rook|rook and king)\.$/);
    expect(detectFork(parseBoard('4k3/8/8/8/8/7R/2n5/R3K3 w - - 2 2'), sqIndex('c2'))?.targets).toHaveLength(2);
    // Not a fork if the forker can just be taken: the rook on h2 covers c2.
    expect(detectFork(parseBoard('4k3/8/8/8/8/8/2n4R/R3K3 w - - 2 2'), sqIndex('c2'))).toBeNull();
  });

  it('material lost in the engine line', () => {
    const start = '4k3/8/8/8/8/8/3q4/3QK3 w - - 0 1';
    const { delta } = materialAlongLine(start, ['e1d2'], 'w');
    expect(delta).toBe(9);
    // Exchange where white loses a rook for nothing along the line.
    const fen = 'r3k3/8/8/8/8/8/8/R3K3 b - - 0 1';
    expect(materialAlongLine(fen, ['a8a1', 'e1d2'], 'w').delta).toBe(-5);
    // Stops at a quiet point, never in the middle of an exchange:
    // 3.Bxf7+ Kxf7 4.Nf3 Nf6 5.Qe2 Bxf2+ 6.Kxf2: counted after 4...Nf6, before the f2 exchange.
    const open = 'rnbqk1nr/pppp1ppp/8/2b1p3/2B1P3/8/PPPP1PPP/RNBQK1NR w KQkq - 2 3';
    const r = materialAlongLine(open, ['c4f7', 'e8f7', 'g1f3', 'g8f6', 'd1e2', 'c5f2', 'e1f2'], 'w', 6);
    expect(r.plies).toBe(4);
    expect(r.delta).toBe(-2);
  });

  it('says so when no reason can be named', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
    const { e } = explainGame(`[FEN "${fen}"]\n\n1. Kd2`, cp(fen, [600, 580], [['e1d2'], ['e2e4']]), cp('4k3/8/8/8/8/8/3KP3/8 b - - 1 1', [600], [['e8e7']]));
    // Kd2 *was* the best here: falls through to the engine line.
    expect(e.kind).toBe('engine-line');
    const g2 = explainGame(`[FEN "${fen}"]\n\n1. Kf1`, cp(fen, [600, 300], [['e1d2'], ['e2e4']]), cp('4k3/8/8/8/8/8/4P3/5K2 b - - 1 1', [250], [['e8e7']]));
    expect(g2.e.kind).toBe('missed-better');
    expect(g2.e.found).toBe(false);
    expect(g2.e.text).toMatch(/^No single tactic explains this one: Kd2 /);
  });

  it('brilliant explanation names the sacrifice', () => {
    const game = parsePgn(SAMPLE_PGN);
    const evals = morphyEvals();
    const r = buildReview(game, evals, book);
    const e = ex.explain({ ply: game.plies[30]!, review: r.moves[30]!, before: evals[30]!, after: evals[31]! });
    expect(e.kind).toBe('sacrifice');
    expect(e.text).toContain('9 points');
  });

  it('a trade is not called hanging or a material loss (4...Bxf3)', () => {
    const game = parsePgn(SAMPLE_PGN);
    const evals = morphyEvals();
    const r = buildReview(game, evals, book);
    const e = ex.explain({ ply: game.plies[7]!, review: r.moves[7]!, before: evals[7]!, after: evals[8]! });
    expect(game.plies[7]!.san).toBe('Bxf3');
    expect(['hanging-piece', 'material-line']).not.toContain(e.kind);
    const mate = ex.explain({ ply: game.plies[32]!, review: r.moves[32]!, before: evals[32]!, after: evals[33]! });
    expect(mate.text).toBe('Checkmate.');
  });
});
