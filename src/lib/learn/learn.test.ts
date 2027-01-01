import { describe, expect, it } from 'vitest';
import data from '../../data/lines.json';
import type { TrainItem } from '../train/types';
import { addDays, newSchedule, review } from '../train/schedule';
import { findOpening, isOtherLine, lineId, lineSteps, linesFor, parseLines, popularOpenings, searchOpenings, slipsIn } from './lines';
import { pickLines } from './progress';

const NOW = Date.UTC(2026, 0, 10, 12);
const book = parseLines(data as unknown as Parameters<typeof parseLines>[0]);
const get = (name: string) => findOpening(book, name)!;

describe('the opening lines', () => {
  it('are all legal', () => {
    for (const o of book) for (const l of o.lines) expect(lineSteps(l).map((s) => s.san), o.name).toEqual(l.moves);
  });

  it('go deep enough and offer a choice for the popular openings', () => {
    const popular = popularOpenings(book);
    expect(popular).toHaveLength(10);
    for (const o of popular) {
      const lines = linesFor(o, o.side);
      expect(lines.length, o.name).toBeGreaterThanOrEqual(4);
      for (const l of lines) {
        expect(l.weak, `${o.name}: ${l.name}`).not.toBe(o.side);
        expect(l.moves.length, `${o.name}: ${l.name}`).toBeGreaterThanOrEqual(12);
      }
    }
  });

  it('include the best known variations', () => {
    const names = linesFor(get('Sicilian Defense'), 'b').map((l) => l.name).join();
    expect(names).toContain('Najdorf');
    expect(linesFor(get('Ruy Lopez'), 'w').map((l) => l.name).join()).toContain('Berlin');
  });

  it('know which side plays the opening', () => {
    expect(get('Italian Game').side).toBe('w');
    expect(get('Sicilian Defense').side).toBe('b');
  });

  it('are found by Chess.com names', () => {
    const names: [string, string][] = [
      ['Queens Gambit Declined', "Queen's Gambit Declined"],
      ['Petrovs Defense', "Petrov's Defense"],
      ['Ruy Lopez Opening', 'Ruy Lopez'],
      ['Reti Opening', 'Réti Opening'],
      ['Caro Kann Defense', 'Caro-Kann Defense'],
      ['Giuoco Piano Game', 'Italian Game'],
    ];
    for (const [theirs, ours] of names) expect(findOpening(book, theirs)?.name).toBe(ours);
    expect(findOpening(book, 'Unknown')).toBeUndefined();
    expect(findOpening(book, null)).toBeUndefined();
  });

  it('can be searched', () => {
    expect(searchOpenings(book, 'sicil').map((f) => f.opening.name)).toContain('Sicilian Defense');
    expect(searchOpenings(book, 'queens g').map((f) => f.opening.name)).toContain("Queen's Gambit");
    expect(searchOpenings(book, 'zzz')).toEqual([]);
    const [najdorf] = searchOpenings(book, 'najdorf');
    expect(najdorf).toMatchObject({ opening: { name: 'Sicilian Defense' }, side: 'b', variation: expect.stringContaining('Najdorf') });
    // Filed under King's Knight Opening too, which is less specific.
    expect(searchOpenings(book, 'evans').map((f) => f.opening.name)).toEqual(['Italian Game']);
  });

  it('tell a move from another line from a mistake', () => {
    const italian = get('Italian Game');
    const line = linesFor(italian, 'b').find((l) => l.moves[5] === 'Nf6')!;
    expect(isOtherLine(italian, 'b', line, 5, 'Bc5')).toBe(true);
    expect(isOtherLine(italian, 'b', line, 5, 'a5')).toBe(false);
  });

  it('match your slips in the opening, by side', () => {
    const slip = (id: string, side: 'w' | 'b', family: string) => ({ id, kind: 'opening', side, meta: { family } }) as TrainItem;
    const items = [slip('a', 'w', 'Giuoco Piano Game'), slip('b', 'b', 'Italian Game'), slip('c', 'w', 'Ruy Lopez Opening')];
    expect(slipsIn(items, book, get('Italian Game'), 'w').map((i) => i.id)).toEqual(['a']);
  });
});

describe('picking lines', () => {
  const lines = linesFor(get('Sicilian Defense'), 'b');
  const [a, b, c, d] = lines as [(typeof lines)[0], (typeof lines)[0], (typeof lines)[0], (typeof lines)[0]];
  const id = (l: typeof a) => lineId('b', l);

  it('starts with the most played', () => {
    expect(pickLines(lines, 'b', {}, NOW)).toEqual([a, b, c]);
  });

  it('puts due lines before new ones and leaves out the rest', () => {
    const known = review(newSchedule(NOW), true, NOW);
    const progress = { [id(a)]: known, [id(c)]: { ...known, due: addDays(NOW, 0) } };
    expect(pickLines(lines, 'b', progress, NOW)).toEqual([c, b, d]);
  });

  it('still offers something when nothing is due or new', () => {
    const progress = Object.fromEntries(lines.map((l, i) => [id(l), { ...newSchedule(NOW), due: addDays(NOW, 30 - i) }]));
    expect(pickLines(lines, 'b', progress, NOW)[0]).toBe(lines[lines.length - 1]);
  });
});
