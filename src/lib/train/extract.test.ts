import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { parsePgn } from '../pgn';
import { SAMPLE_PGN } from '../sample';
import { bookMoves, extractOpeningDrill, extractPuzzles, isAccepted, isAsGood, isTrainable, mayBeAsGood, mergeItem } from './extract';
import { bookOf, fakeReview, sampleInfo } from '../../test/trainFixtures';
import type { Score } from '../../engine/types';
import { review } from './schedule';

const game = parsePgn(SAMPLE_PGN);
const NOW = 1_750_000_000_000;
const after = (fen: string, uci: string) => {
  const c = new Chess(fen);
  c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4) });
  return c.fen();
};

describe('extractPuzzles', () => {
  // Index 5 = 3…Bg4 (black), 7 = 4…Bxf3, 6 = 4.dxe5 (white).
  const rev = fakeReview(game, {
    5: { label: 'blunder', bestUci: ['b8c6', 'd4e5', 'd6e5'], pointsLost: 30 },
    7: { label: 'inaccuracy', bestUci: ['d6e5'], pointsLost: 7 },
    9: { label: 'miss', bestUci: ['g8f6'], pointsLost: 12 },
    11: { label: 'mistake', bestUci: undefined, best: undefined },
    6: { label: 'mistake', bestUci: ['f3g5'], pointsLost: 10 },
  });

  it("turns the player's mistakes, misses and blunders into puzzles", () => {
    const ps = extractPuzzles(sampleInfo(), 'Duke', game, rev, NOW);
    expect(ps.map((p) => [p.ply, p.label])).toEqual([
      [6, 'blunder'],
      [10, 'miss'],
    ]);
    const p = ps[0]!;
    expect(p.id).toBe('p:g1:6');
    expect(p.kind).toBe('puzzle');
    expect(p.username).toBe('duke');
    expect(p.fen).toBe(game.plies[5]!.before);
    expect(p.side).toBe('b');
    expect(p.played).toEqual({ san: 'Bg4', uci: 'c8g4' });
    expect(p.prev).toEqual({ san: 'd4', uci: 'd2d4' });
    expect(p.best).toEqual({ san: 'Nc6', uci: 'b8c6' });
    expect(p.line.map((m) => m.san)).toEqual(['Nc6', 'dxe5', 'dxe5']);
    expect(p.accept).toEqual(['b8c6']);
    expect(p.meta).toMatchObject({ gameId: 'g1', opponent: 'Morphy', timeClass: 'blitz' });
    expect(p.srs).toEqual({ box: 0, due: NOW, seen: 0, correct: 0 });
  });

  it('takes the other side when the player was white', () => {
    const ps = extractPuzzles(sampleInfo('g1', 'w'), 'morphy', game, rev, NOW);
    expect(ps.map((p) => p.ply)).toEqual([7]);
    expect(ps[0]!.meta.opponent).toBe('Duke');
  });

  it('accepts the listed moves and any mate', () => {
    const p = extractPuzzles(sampleInfo(), 'duke', game, rev, NOW)[0]!;
    expect(isAccepted(p, { san: 'Nc6', uci: 'b8c6' })).toBe(true);
    expect(isAccepted(p, { san: 'Bg4', uci: 'c8g4' })).toBe(false);
    expect(isAccepted(p, { san: 'Qh4#', uci: 'd8h4' })).toBe(true);
  });

  it('takes a move the engine finds as good, but not a slower win for a missed mate', () => {
    const p = extractPuzzles(sampleInfo(), 'duke', game, rev, NOW)[0]!;
    const verdict = (pointsLost: number, score: Score) =>
      ({ review: { pointsLost }, after: { score } }) as unknown as Parameters<typeof isAsGood>[1];
    const even: Score = { type: 'cp', cp: 0 };
    expect(isAsGood(p, verdict(1.9, even))).toBe(true);
    expect(isAsGood(p, verdict(2, even))).toBe(false);
    const mate = { ...p, cause: 'missed-mate' as const };
    expect(isAsGood(mate, verdict(0, { type: 'cp', cp: -1000 }))).toBe(false);
    expect(isAsGood(mate, verdict(0, { type: 'mate', moves: 2, winner: 'b' }))).toBe(true);
    expect(mayBeAsGood(p, 'g8f6')).toBe(true);
    expect(mayBeAsGood(p, p.played.uci)).toBe(false);
    expect(mayBeAsGood({ ...p, reason: 'left-book' }, 'g8f6')).toBe(false);
  });
});

describe('extractOpeningDrill', () => {
  it('finds the first move that left the book, with the book moves as answers', () => {
    // Book: 1.e4 e5 2.Nf3, plus 2…Nc6. Black played 2…d6 (out of book).
    const nc6 = after(game.plies[2]!.after, 'b8c6');
    const book = bookOf(game, 3, [nc6]);
    const rev = fakeReview(game, { 3: { label: 'good', bestUci: ['b8c6'], pointsLost: 3 } });
    const d = extractOpeningDrill(sampleInfo(), 'duke', game, rev, book, NOW)!;
    expect(d.kind).toBe('opening');
    expect(d.reason).toBe('left-book');
    expect(d.ply).toBe(4);
    expect(d.fen).toBe(game.plies[3]!.before);
    expect(d.setup!.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3']);
    expect(d.startFen).toBe(game.startFen);
    expect(d.best.san).toBe('Nc6');
    expect(d.accept).toEqual(['b8c6']);
    expect(d.played.san).toBe('d6');
    expect(d.id.startsWith('o:duke:b:')).toBe(true);
    expect(bookMoves(game.plies[3]!.before, book).map((m) => m.san)).toEqual(['Nc6']);
  });

  it("doesn't drill a book exit the engine agreed with", () => {
    const nc6 = after(game.plies[2]!.after, 'b8c6');
    const book = bookOf(game, 3, [nc6]);
    expect(extractOpeningDrill(sampleInfo(), 'duke', game, fakeReview(game), book, NOW)).toBeNull();
    const excellent = fakeReview(game, { 3: { label: 'excellent', bestUci: ['b8c6'], pointsLost: 1 } });
    expect(extractOpeningDrill(sampleInfo(), 'duke', game, excellent, book, NOW)).toBeNull();
  });

  it('falls back to the first move in 12 that lost a mistake’s worth', () => {
    // The opponent left the book first; black's 5…dxe5 (index 9) lost ground.
    const rev = fakeReview(game, {
      5: { label: 'inaccuracy', bestUci: ['b8c6'], pointsLost: 6 },
      9: { label: 'mistake', bestUci: ['g8f6', 'e5d6'], pointsLost: 9 },
    });
    const d = extractOpeningDrill(sampleInfo(), 'duke', game, rev, bookOf(game, 2), NOW)!;
    expect(d.reason).toBe('lost-ground');
    expect(d.ply).toBe(10);
    expect(d.best.san).toBe('Nf6');
    expect(d.accept).toEqual(['g8f6']);
    expect(d.line.map((m) => m.san)).toEqual(['Nf6', 'exd6']);
    expect(d.setup).toHaveLength(9);
  });

  it('ignores moves after the first 12', () => {
    const rev = fakeReview(game, { 25: { label: 'blunder', bestUci: ['d8c8'], pointsLost: 40 } });
    expect(extractOpeningDrill(sampleInfo(), 'duke', game, rev, bookOf(game, 2), NOW)).toBeNull();
  });
});

describe('mergeItem', () => {
  it('keeps the schedule of an item seen before', () => {
    const rev = fakeReview(game, { 5: { label: 'blunder', bestUci: ['b8c6'], pointsLost: 30 } });
    const old = extractPuzzles(sampleInfo(), 'duke', game, rev, NOW)[0]!;
    const trained = { ...old, srs: review(old.srs, true, NOW) };
    const fresh = extractPuzzles(sampleInfo(), 'duke', game, rev, NOW + 1000)[0]!;
    const m = mergeItem(trained, fresh);
    expect(m.srs).toEqual(trained.srs);
    expect(m.createdAt).toBe(NOW);
    expect(mergeItem(undefined, fresh)).toBe(fresh);
  });

  it('a full review decides what was hard to find; the quick pass never overrules it', () => {
    const item = (hard?: boolean) =>
      extractPuzzles(sampleInfo(), 'duke', game, fakeReview(game, { 5: { label: 'blunder', bestUci: ['b8c6'], hard } }), NOW)[0]!;
    expect(isTrainable(item())).toBe(true);
    expect(isTrainable(item(false))).toBe(true);
    expect(isTrainable(item(true))).toBe(false);
    expect(isTrainable(mergeItem(item(), item(true)))).toBe(false);
    expect(isTrainable(mergeItem(item(true), item()))).toBe(false);
    expect(isTrainable(mergeItem(item(true), item(false)))).toBe(true);
  });
});
