import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import type { PositionEval, Score } from '../../engine/types';
import { terminalEval } from '../../engine/evaluate';
import { CHECK_GAME_PGN, checkGameEvals, morphyEvals } from '../../test/recorded';
import openings from '../../data/openings.json';
import { parsePgn } from '../pgn';
import { SAMPLE_PGN } from '../sample';
import { legalMoves, parseBoard, sqIndex, sqName } from './board';
import { EMPTY_BOOK, OpeningBook, type OpeningBookData } from './book';
import { explainAt } from './explain';
import { describeGain, detectFork, exchangeStart, findPins, isBackRankMate } from './motifs';
import { buildReview } from './review';

const ev = (fen: string, score: number | Score, pv: string): PositionEval => {
  const s: Score = typeof score === 'number' ? { type: 'cp', cp: score } : score;
  return { fen, lines: [{ score: s, pv: pv.split(' '), depth: 16 }], score: s, depth: 16 };
};

/** Explains the last move of `moves` from `fen`, given the engine's view before and after it. */
function explainLast(fen: string, moves: string, before: [number | Score, string], after?: [number | Score, string]) {
  const g = parsePgn(`[FEN "${fen}"]\n\n${moves}`);
  const i = g.plies.length - 1;
  const ply = g.plies[i]!;
  const evals: PositionEval[] = g.plies.map((p) => ev(p.before, 0, 'a1a1'));
  evals[i] = ev(ply.before, ...before);
  evals[i + 1] = terminalEval(ply.after) ?? ev(ply.after, ...after!);
  const review = buildReview(g, evals, EMPTY_BOOK);
  return { e: explainAt(g, review, i)!, move: review.moves[i]! };
}

describe('claims about material', () => {
  // Black takes the knight on f3; gxf3 only takes the bishop back.
  const trade = '4k3/p7/8/8/6b1/5N2/P5P1/4K3 b - - 0 30';

  it('taking back is not winning a piece', () => {
    const best = explainLast(trade, '30... Bxf3 31. gxf3', [300, 'g2f3 e8e7'], [300, 'e8e7 e1e2']);
    expect(best.e.text).toBe('The engine’s first choice. It recaptures the bishop.');
    const missed = explainLast(trade, '30... Bxf3 31. a3', [300, 'g2f3 e8e7 e1e2'], [-300, 'f3g2 e1f2']);
    expect(missed.e.text).toContain('Misses gxf3, recapturing the bishop.');
  });

  it('exchangeStart goes back to the first capture on the square', () => {
    const g = parsePgn('1. e4 d5 2. exd5 Qxd5 3. Nc3');
    expect(exchangeStart(g.plies, 4)).toBe(g.plies[2]!.before);
    expect(exchangeStart(g.plies, 2)).toBe(g.plies[2]!.before);
  });

  it('a pawn promoted to less than a queen: never a negative gain', () => {
    const { e } = explainLast('4k3/P6p/8/8/8/8/7P/4K3 w - - 0 1', '1. a8=N', [900, 'a7a8q e8d7'], [300, 'h7h5 a8c7']);
    expect(e.text).toBe('Misses a8=Q+, promoting the pawn.');
    expect(describeGain('4k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'Q3k3/8/8/8/8/8/8/4K3 b - - 0 1', 'w')).toBe('a new queen');
  });

  it('a piece whose capture is answered by an equal one does not hang', () => {
    // 1…c6 leaves the e5 knight to Bxe5, but then cxd5 takes the knight on d5.
    const { e } = explainLast(
      'r1bqkbnr/ppp2ppp/8/3Nn3/5B2/8/PPP1PPPP/R2QKBNR b KQkq - 1 5',
      '5... c6',
      [90, 'c8e6 f4e5 e6d5 g1f3'],
      [170, 'f4e5 c6d5 e2e3 a7a6'],
    );
    expect(e.kind).not.toBe('hanging-piece');
  });
});

describe('claims about tactics', () => {
  it('no fork when a target can trade itself, and equal targets are “both”', () => {
    expect(detectFork(parseBoard('3k4/8/5q2/8/8/8/8/K5Q1 w - - 0 1'), sqIndex('f6'))).toBeNull();
    const { e } = explainLast('1r3r2/p2b1pkp/5Np1/8/8/6P1/PPP2PBP/R3K1NR w KQ - 1 16', '16. Nxd7', [900, 'f6d7 b8b2 d7f8'], [900, 'b8b2 d7f8']);
    expect(e.text).toBe('The engine’s first choice. It forks both rooks.');
  });

  it('a bishop that can take the queen facing it is not pinned by it', () => {
    expect(findPins(parseBoard('4k3/8/8/8/1q6/8/3B4/4K3 w - - 0 1'), 'w')).toEqual([]);
  });

  it('mate on the back rank is only a weakness behind the king’s own pawns', () => {
    expect(isBackRankMate('4k3/R7/8/8/8/8/8/1R2K3 w - - 0 1', ['b1b8'])).toBe(false);
    expect(isBackRankMate('6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', ['a1a8'])).toBe(true);
  });
});

it('still names the better move when the punishing line happens to contain it', () => {
  const fen = '6k1/5ppp/8/8/8/8/r4PPP/1r2N1K1 w - - 0 1';
  const { e } = explainLast(fen, '1. h3', [0, 'g1f1 a2a1'], [{ type: 'mate', moves: 3, winner: 'b' }, 'b1e1 g1h2 e1e2 h2g1 a2a1 g1f1']);
  expect(e.kind).toBe('allowed-mate');
  expect(e.better?.san).toBe('Kf1');
});

describe('claims about the result', () => {
  it('any checkmate is the best move', () => {
    const mate: Score = { type: 'mate', moves: 1, winner: 'w' };
    const { e, move } = explainLast('6k1/5ppp/8/8/8/8/5PPP/RR4K1 w - - 0 1', '1. Rb8#', [mate, 'a1a8']);
    expect(move.label).toBe('best');
    expect(e.text).toBe('Checkmate.');
  });

  it('stalemating a lost opponent is called that', () => {
    const { e, move } = explainLast('k7/8/1K6/8/8/8/8/2Q5 w - - 0 1', '1. Qc7', [{ type: 'mate', moves: 1, winner: 'w' }, 'c1c8']);
    expect(move.label).toBe('blunder');
    expect(e.kind).toBe('stalemate');
    expect(e.text).toBe('Stalemate: Black has no legal move, so it’s a draw.');
  });

  it('a move in a lost position is not “sound”', () => {
    const { e } = explainLast('4k3/8/8/8/8/8/rq6/4K3 w - - 0 1', '1. Kd1', [-1500, 'e1f1 a2a1'], [-1500, 'a2a1']);
    expect(e.text).not.toMatch(/sound/);
  });

  it('a long mate is cut short, visibly', () => {
    const fen = '4k3/8/8/8/8/8/8/R3K2R w - - 0 1';
    const { e } = explainLast(fen, '1. Kd2', [{ type: 'mate', moves: 6, winner: 'w' }, 'a1a7 e8f8 h1h6 f8g8 h6h1 g8f8 h1h2 f8g8 h2h3'], [900, 'e8e7']);
    expect(e.text).toBe('Still fine, but it misses mate in 6: 1.Ra7 Kf8 2.Rh6 Kg8 3.Rh1 Kf8 4.Rh2 …');
  });
});

it('a book move names the opening reached so far, not the one still to come', () => {
  const g = parsePgn(SAMPLE_PGN);
  const r = buildReview(g, morphyEvals(), new OpeningBook(openings as unknown as OpeningBookData));
  expect(explainAt(g, r, 0)!.text).toBe('Book move: King\'s Pawn Game (B00).');
  expect(r.opening!.name).toMatch(/Philidor/);
});

describe('legalMoves', () => {
  const key = (m: { from: string; to: string; promotion?: string; captured?: string }) => `${m.from}${m.to}${m.promotion ?? ''}${m.captured ?? ''}`;
  const extra = [
    'rnbqkbnr/ppp1pppp/8/8/3pP3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 3', // en passant
    '8/8/8/K2pP2r/8/8/8/4k3 w - d6 0 1', // en passant would open the rank to the king
    'r3k2r/1P4P1/8/8/8/8/1p4p1/R3K2R w KQkq - 0 1', // promotions with and without captures
    '4k3/8/8/8/7b/8/5P2/4K3 w - - 0 1', // a pinned pawn
  ];

  it('agrees with chess.js, apart from castling', () => {
    const games = [parsePgn(SAMPLE_PGN), parsePgn(CHECK_GAME_PGN)];
    for (const fen of [...games.flatMap((g) => g.plies.map((p) => p.after)), ...extra]) {
      const mine = [...legalMoves(fen)].map((m) => key({ ...m, from: sqName(m.from), to: sqName(m.to) }));
      const theirs = new Chess(fen).moves({ verbose: true }).filter((m) => !m.san.startsWith('O-O')).map(key);
      expect(mine.sort()).toEqual(theirs.sort());
      expect([...legalMoves(fen, true)]).toEqual([...legalMoves(fen)].filter((m) => m.captured));
    }
  });
});

it('the recorded games make no odd claims', () => {
  for (const [pgn, evals] of [[SAMPLE_PGN, morphyEvals()], [CHECK_GAME_PGN, checkGameEvals()]] as const) {
    const g = parsePgn(pgn);
    const r = buildReview(g, evals, EMPTY_BOOK);
    g.plies.forEach((_, i) => {
      const e = explainAt(g, r, i)!;
      expect(`${e.text} ${e.better?.does ?? ''}`).not.toMatch(/-\d+ point|\b[01] points|undefined|the (\w+) and \1\b/);
    });
  }
});
