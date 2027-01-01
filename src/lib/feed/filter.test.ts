import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { FEED_KINDS, NO_FILTER, fits, loadFilter, saveFilter } from './filter';

afterEach(() => vi.unstubAllGlobals());

it('every kind has plenty of puzzles, and some not far from every level', () => {
  const files = readdirSync('src/data/feed').map((f) => Number(f.replace('.json', '')));
  const all = files.flatMap((band) => (JSON.parse(readFileSync(`src/data/feed/${band}.json`, 'utf8')) as { puzzles: [string, string, string, number, string][] }).puzzles.map((p) => ({ band, motif: p[4] })));
  for (const kind of FEED_KINDS) {
    const of = all.filter((p) => fits(p, kind));
    expect(of.length, kind).toBeGreaterThan(500);
    // Fewest: defence, for beginners.
    for (const band of files) expect(of.filter((p) => Math.abs(p.band - band) <= 300).length, `${kind} ${band}`).toBeGreaterThanOrEqual(8);
  }
});

it('remembers the choice, and ignores one it doesn’t know', () => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) });
  expect(loadFilter()).toEqual(NO_FILTER);
  saveFilter({ show: 'forks', level: 'harder' });
  expect(loadFilter()).toEqual({ show: 'forks', level: 'harder' });
  kept.set([...kept.keys()][0]!, '{"show":"gone","level":"auto"}');
  expect(loadFilter()).toEqual(NO_FILTER);
});
