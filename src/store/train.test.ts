import { describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { parsePgn } from '../lib/pgn';
import { SAMPLE_PGN } from '../lib/sample';
import { loadItems, saveItems } from '../lib/train/db';
import { gameReviewed } from '../lib/train/feed';
import { bookOf, fakeReview, sampleInfo } from '../test/trainFixtures';
import { themeOf } from '../lib/train/themes';
import { refreshSchedules, trainDeps, trainPlayer, useTrain } from './train';
import { useRecent } from './recent';

const game = parsePgn(SAMPLE_PGN);
const NOW = new Date(2026, 5, 10, 12).getTime();
trainDeps.now = () => NOW;
trainDeps.book = async () => bookOf(game, 2);

const until = (pred: () => boolean, ms = 2000) =>
  new Promise<void>((resolve, reject) => {
    const t0 = Date.now();
    const tick = () => (pred() ? resolve() : Date.now() - t0 > ms ? reject(new Error('timeout')) : setTimeout(tick, 5));
    tick();
  });

const settle = () => new Promise((r) => setTimeout(r, 30));

const rev = fakeReview(game, {
  5: { label: 'blunder', bestUci: ['b8c6', 'd4e5'], pointsLost: 30 },
  9: { label: 'mistake', bestUci: ['g8f6'], pointsLost: 9 },
});

describe('train store', () => {
  it('picks the linked player, else the listed one', () => {
    expect(trainPlayer({ status: 'signedIn', chesscom: 'Me' }, { listedFor: 'other', username: '' })).toBe('me');
    expect(trainPlayer({ status: 'signedOut', chesscom: null }, { listedFor: 'Other', username: 'x' })).toBe('other');
    expect(trainPlayer({ status: 'signedOut', chesscom: null }, { listedFor: null, username: '' })).toBeNull();
  });

  it('stores puzzles and a drill when a listed game is reviewed, then runs a session', async () => {
    useRecent.setState({ listedFor: 'duke', username: 'duke' });
    gameReviewed(sampleInfo(), 'duke', game, rev);
    await until(() => useTrain.getState().items.length === 3);
    const kinds = useTrain.getState().items.map((i) => `${i.kind}:${i.ply}`).sort();
    expect(kinds).toEqual(['opening:6', 'puzzle:10', 'puzzle:6']);
    await settle();
    expect((await loadItems()).length).toBe(3);

    expect(useTrain.getState().start('puzzle')).toBe(true);
    const s = useTrain.getState().session!;
    expect(s.ids).toHaveLength(2);
    useTrain.getState().answer(true);
    useTrain.getState().answer(false); // only the first answer counts
    useTrain.getState().next();
    useTrain.getState().answer(false);
    useTrain.getState().next();
    const done = useTrain.getState().session!;
    expect(done.index).toBe(2);
    expect(done.results).toEqual([true, false]);
    const byId = new Map(useTrain.getState().items.map((i) => [i.id, i]));
    expect(byId.get(s.ids[0]!)!.srs.box).toBe(1);
    expect(byId.get(s.ids[1]!)!.srs.box).toBe(0);
    expect(byId.get(s.ids[1]!)!.srs.seen).toBe(1);
    // Nothing left due today.
    useTrain.getState().end();
    expect(useTrain.getState().start('puzzle')).toBe(false);

    // Re-analysis keeps the schedule.
    await useTrain.getState().ingest(sampleInfo(), 'duke', game, rev);
    expect(useTrain.getState().items.find((i) => i.id === s.ids[0])!.srs.box).toBe(1);
    await settle();
    const stored = new Map((await loadItems()).map((i) => [i.id, i]));
    expect(stored.get(s.ids[0]!)!.srs.box).toBe(1);
  });

  it('sets aside a puzzle a full review finds hard, and brings it back if that changes', async () => {
    const id = 'p:g1:10';
    const full = (hard: boolean) =>
      fakeReview(game, { 9: { label: 'mistake', bestUci: ['g8f6'], pointsLost: 9, hard } });
    const listed = () => useTrain.getState().items.some((i) => i.id === id);
    expect(listed()).toBe(true);
    await useTrain.getState().ingest(sampleInfo(), 'duke', game, full(true));
    expect(listed()).toBe(false);
    // The quick pass runs again on the next visit.
    await useTrain.getState().ingest(sampleInfo(), 'duke', game, rev);
    expect(listed()).toBe(false);
    await useTrain.getState().ingest(sampleInfo(), 'duke', game, full(false));
    expect(listed()).toBe(true);
    expect(useTrain.getState().items.find((i) => i.id === id)!.srs.seen).toBe(1);
  });

  it('runs a session of one kind of puzzle', () => {
    const { items, start, end } = useTrain.getState();
    useTrain.setState({ items: items.map((i) => ({ ...i, srs: { ...i.srs, due: NOW } })) });
    const theme = themeOf(items.find((i) => i.id === 'p:g1:10')!)!;
    const own = items.filter((i) => themeOf(i) === theme).map((i) => i.id);
    expect(start('puzzle', { theme })).toBe(true);
    expect(useTrain.getState().session!.theme).toBe(theme);
    expect([...useTrain.getState().session!.ids].sort()).toEqual(own.sort());
    end();
    expect(start('puzzle', { theme: 'mate' })).toBe(false);
  });

  it('keeps what another tab answered since', async () => {
    const old = useTrain.getState().items.find((i) => i.kind === 'puzzle')!;
    const there = { ...old, srs: { box: 3, due: NOW + 1, seen: 9, correct: 8, lastAt: NOW + 1000, lastRight: true } };
    await saveItems([there]);
    // This tab's older copy, saved again after a re-analysis.
    await saveItems([old]);
    expect((await loadItems()).find((i) => i.id === old.id)!.srs).toEqual(there.srs);
    await refreshSchedules();
    expect(useTrain.getState().items.find((i) => i.id === old.id)!.srs).toEqual(there.srs);
  });

  it("ignores other players' items", () => {
    useRecent.setState({ listedFor: 'someone', username: 'someone' });
    expect(useTrain.getState().start('opening')).toBe(false);
  });
});
