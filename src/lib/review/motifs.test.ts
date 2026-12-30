import { describe, expect, it } from 'vitest';
import { parsePgn } from '../pgn';
import { parseBoard } from './board';
import { buildReview } from './review';
import { EMPTY_BOOK } from './book';
import { TemplateExplainer } from './explain';
import { describeGain, findHanging, findNewPin, findPins, isBackRankMate, isEndgame } from './motifs';
import type { PositionEval } from '../../engine/types';

const cp = (fen: string, cps: number[], pvs: string[][]): PositionEval => ({
  fen,
  lines: cps.map((c, i) => ({ score: { type: 'cp', cp: c }, pv: pvs[i] ?? [], depth: 16 })),
  score: { type: 'cp', cp: cps[0]! },
  depth: 16,
});
const mate = (fen: string, moves: number, winner: 'w' | 'b', pv: string[]): PositionEval => ({
  fen,
  lines: [{ score: { type: 'mate', moves, winner }, pv, depth: 16 }],
  score: { type: 'mate', moves, winner },
  depth: 16,
});

const ex = new TemplateExplainer();
/** Explains the last move of `moves` played from `fen`. */
function explain(fen: string, moves: string, before: PositionEval, after: PositionEval, prev?: PositionEval) {
  const g = parsePgn(`[FEN "${fen}"]\n\n${moves}`);
  const i = g.plies.length - 1;
  const evals: PositionEval[] = new Array(g.plies.length + 1);
  if (prev) evals[i - 1] = prev;
  evals[i] = before;
  evals[i + 1] = after;
  const r = buildReview(g, evals, EMPTY_BOOK);
  return { e: ex.explain({ ply: g.plies[i]!, review: r.moves[i]!, before, after }), review: r.moves[i]!, game: g };
}

describe('motif helpers', () => {
  it('describeGain names simple material', () => {
    const start = 'r3k3/8/8/1n6/8/8/PP6/4K2B w - - 0 1';
    expect(describeGain(start, 'r3k3/8/8/8/8/8/PP6/4K2B w - - 0 1', 'w')).toBe('a knight');
    expect(describeGain(start, '4k3/8/8/1n6/8/8/PP6/4K3 w - - 0 1', 'w')).toBe('the exchange');
    expect(describeGain(start, 'r3k3/8/8/1n6/8/8/8/4K2B w - - 0 1', 'b')).toBe('two pawns');
    // The knight-for-bishop trade cancels out.
    expect(describeGain(start, '4k3/8/8/8/8/8/PP6/4K3 w - - 0 1', 'w')).toBe('a rook');
    expect(describeGain(start, '4k3/8/8/8/8/8/1P6/4K2B w - - 0 1', 'w')).toBe('7 points of material');
    // Trades cancel: white wins a pawn while knight and bishop come off.
    expect(describeGain('4k3/1p6/8/1n6/8/8/PP6/4K2B w - - 0 1', '4k3/8/8/8/8/8/PP6/4K3 w - - 0 1', 'w')).toBe('a pawn');
  });

  it('findHanging prefers the moved piece and names the cheapest legal capture', () => {
    // Rook to d5, defended by the e4 pawn, attacked by the f6 knight: Nxd5 exd5 nets 2.
    const h = findHanging('4k3/8/5n2/3R4/4P3/8/8/4K3 b - - 1 1', 'w', 'd5');
    expect(h).toEqual({ square: 'd5', type: 'r', capture: 'Nxd5', gain: 2, free: false });
    // A capture the opponent can't legally make (pinned knight) doesn't count.
    expect(findHanging('4k3/4n3/8/3B4/8/8/8/4RK2 b - - 1 1', 'w', 'd5')).toBeNull();
    // A piece that just captured is only hanging net of what it took.
    expect(findHanging('4k3/8/4p3/3N4/8/8/8/4K3 b - - 1 1', 'w', 'd5', 3)).toBeNull();
  });

  it('findPins finds pins to the king and to more valuable pieces only', () => {
    const pins = findPins(parseBoard('rn1qkbnr/ppp2ppp/3p4/4p3/4P1b1/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 4'), 'w');
    expect(pins).toEqual([{ pinner: { square: 'g4', type: 'b' }, pinned: { square: 'f3', type: 'n' }, behind: { square: 'd1', type: 'q' } }]);
    // A rook "pinned" to a bishop is not a pin.
    expect(findPins(parseBoard('4k3/8/8/8/r7/8/R7/B3K3 w - - 0 1'), 'w')).toEqual([]);
  });

  it('findNewPin: a reply that pins only counts when it costs something', () => {
    const before = 'rnbqkbnr/ppp2ppp/3p4/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3';
    const after = 'rnbqkbnr/ppp2ppp/3p4/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 3';
    expect(findNewPin(before, after, 'w', 'f3', 'c8g4')).toBeNull();
    expect(findNewPin(before, after, 'w', 'f3', 'c8g4', true)?.by).toBe('Bg4');
  });

  it('isBackRankMate', () => {
    expect(isBackRankMate('r5k1/5ppp/8/8/8/8/5PPP/7K b - - 1 1', ['a8a1'])).toBe(true);
    expect(isBackRankMate('6k1/1b3ppp/6q1/7B/8/8/5PPP/R5K1 b - - 1 1', ['g6g2'])).toBe(false);
    // Not mate at the end of the line.
    expect(isBackRankMate('r5k1/5ppp/8/8/8/8/5PPP/7K b - - 1 1', ['a8a2'])).toBe(false);
  });

  it('isEndgame', () => {
    expect(isEndgame('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBe(false);
    expect(isEndgame('3rk3/8/8/pp6/8/8/7P/3R2K1 w - - 0 1')).toBe(true);
    expect(isEndgame('4k3/8/8/8/8/8/8/R2QK3 w - - 0 1')).toBe(false);
  });
});

describe('explaining bad moves', () => {
  it('hangs a piece, naming the capture', () => {
    const fen = '4k3/8/5n2/8/4P3/8/8/3RK3 w - - 0 1';
    const { e } = explain(fen, '1. Rd5', cp(fen, [100, 90], [['e1e2'], ['e1f2']]), cp('4k3/8/5n2/3R4/4P3/8/8/4K3 b - - 1 1', [-200], [['f6d5', 'e4d5']]));
    expect(e.kind).toBe('hanging-piece');
    expect(e.text).toBe('Leaves the rook on d5 under-protected: Nxd5 wins 2 points of material.');
    expect(e.line?.[0]?.san).toBe('Nxd5');
  });

  it('allows mate (not on the back rank)', () => {
    const fen = '6k1/1b3ppp/6q1/8/8/5B2/5PPP/R5K1 w - - 0 1';
    const afterFen = '6k1/1b3ppp/6q1/7B/8/8/5PPP/R5K1 b - - 1 1';
    const { e, review } = explain(fen, '1. Bh5', cp(fen, [0, -10], [['g1f1'], ['a1e1']]), mate(afterFen, 1, 'b', ['g6g2']));
    expect(review.label).toBe('blunder');
    expect(e.kind).toBe('allowed-mate');
    expect(e.text).toBe('Allows mate in 1: 1…Qxg2#.');
  });

  it('back-rank mate in 2', () => {
    // 1.a4?? Rd1+ 2.Rxd1 Rxd1#
    const fen = '3r2k1/3r1ppp/8/8/8/8/P4PPP/2R3K1 w - - 0 1';
    const afterFen = '3r2k1/3r1ppp/8/8/P7/8/5PPP/2R3K1 b - - 0 1';
    const { e } = explain(fen, '1. a4', cp(fen, [0, -10], [['h2h3'], ['g2g3']]), mate(afterFen, 2, 'b', ['d7d1', 'c1d1', 'd8d1']));
    expect(e.kind).toBe('back-rank');
    expect(e.text).toBe('Back-rank weakness: this allows mate in 2: 1…Rd1+ 2.Rxd1 Rxd1#.');
  });

  it('allows a fork', () => {
    const fen = '4k3/8/8/8/1n6/8/8/R3K2R w - - 0 1';
    const after = '4k3/8/8/8/1n6/7R/8/R3K3 b - - 1 1';
    const { e } = explain(fen, '1. Rh3', cp(fen, [500, 480], [['a1a4'], ['e1d2']]), cp(after, [-100], [['b4c2', 'e1d2', 'c2a1']]));
    expect(e.kind).toBe('fork');
    expect(e.text).toBe('Allows a fork: Nc2+ hits the king and rook.');
  });

  it('walks into a pin', () => {
    // 1.Nc3 blocks the check but the knight stays pinned; ...d4 wins it.
    const fen = '4k3/8/8/3p4/1b6/8/PP6/1N2K3 w - - 0 1';
    const after = '4k3/8/8/3p4/1b6/2N5/PP6/4K3 b - - 1 1';
    const { e } = explain(fen, '1. Nc3', cp(fen, [0, -50], [['e1e2'], ['b1c3']]), cp(after, [-300], [['d5d4', 'a2a3', 'd4c3', 'b2c3', 'b4c3']]));
    expect(e.kind).toBe('pin');
    expect(e.text).toBe('Walks into a pin: the bishop on b4 pins the knight on c3 to the king.');
  });

  it('loses material by force, named in words', () => {
    // 1.Kd2?? walks onto the rook's rank: ...Ra2+ skewers it.
    const fen = 'r3k3/8/8/8/8/8/7R/3K4 w - - 0 1';
    const after = 'r3k3/8/8/8/8/8/3K3R/8 b - - 1 1';
    const { e } = explain(fen, '1. Kd2', cp(fen, [0, -10], [['h2h8'], ['d1e1']]), cp(after, [-600], [['a8a2', 'd2e3', 'a2h2']]));
    // Nothing hangs, forks or pins (the king is in front): it's the line that loses the rook.
    expect(e.kind).toBe('material-line');
    expect(e.text).toBe('Loses a rook by force: 1…Ra2+ 2.Ke3 Rxh2.');
  });

  it('misses a free pawn', () => {
    const fen = '4k3/p7/8/4p3/8/5N2/7P/4K3 w - - 0 1';
    const { e } = explain(fen, '1. h3', cp(fen, [150, 50], [['f3e5', 'a7a6']]), cp('4k3/p7/8/4p3/8/5N1P/8/4K3 b - - 0 1', [50], [['e5e4', 'f3d4']]));
    expect(e.kind).toBe('missed-material');
    expect(e.text).toBe('Misses Nxe5, winning a pawn.');
    expect(e.lineFrom).toBe(fen);
  });

  it('misses a fork (preferred over the material it wins)', () => {
    const fen = 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1';
    const { e } = explain(fen, '1. Ke2', cp(fen, [700, 50], [['b5c7', 'e8d7', 'c7a8']]), cp('r3k3/8/8/1N6/8/8/4K3/8 b - - 1 1', [50], [['a8a5']]));
    expect(e.kind).toBe('missed-fork');
    expect(e.text).toBe('Misses Nc7+, forking the king and rook.');
  });

  it('trades into a lost endgame', () => {
    const fen = '3rk3/8/8/pp6/8/8/7P/3R2K1 w - - 0 1';
    const after = '3Rk3/8/8/pp6/8/8/7P/6K1 b - - 0 1';
    const { e } = explain(fen, '1. Rxd8+', cp(fen, [0, -20], [['h2h4'], ['g1f2']]), cp(after, [-400], [['e8d8', 'g1f2', 'd8c7']]));
    expect(e.kind).toBe('lost-endgame');
    expect(e.text).toBe('Trades into a lost endgame; h4 kept more chances.');
  });

  it('a Miss explains the chance that was missed first', () => {
    // Black just hung the e5 pawn; White ignores it.
    const start = '4k3/p7/4p3/8/8/5N2/7P/4K3 b - - 0 1';
    const mid = '4k3/p7/8/4p3/8/5N2/7P/4K3 w - - 0 2';
    const { e, review } = explain(
      start,
      '1... e5 2. h3',
      cp(mid, [300, 50], [['f3e5', 'a7a6'], ['h2h3']]),
      cp('4k3/p7/8/4p3/8/5N1P/8/4K3 b - - 0 2', [0], [['e5e4', 'f3d4']]),
      cp(start, [0], [['a7a6']]),
    );
    expect(review.label).toBe('miss');
    expect(e.text).toBe('Misses Nxe5, winning a pawn.');
  });

  it('falls back to the eval swing when nothing tactical happened', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
    const { e } = explain(fen, '1. Kf1', cp(fen, [600, 300], [['e1d2'], ['e2e4']]), cp('4k3/8/8/8/8/8/4P3/5K2 b - - 1 1', [250], [['e8e7']]));
    expect(e.kind).toBe('missed-better');
  });
});
