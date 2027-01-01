import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';
import { EnginePool } from '../engine/pool';
import { SAVE_EVERY, analyzeGame, clearPartials } from '../engine/analyze';
import { loadReview, reviewCacheKey, saveReview } from '../engine/cache';
import type { PositionEval } from '../engine/types';
import { forgetAnalyzed } from '../lib/analyzed';
import type { RecentGame } from '../lib/chesscom';
import { parsePgn } from '../lib/pgn';
import { SAMPLE_PGN } from '../lib/sample';
import { FakeTransport } from '../test/fakeEngine';
import { useAnalysis } from './analysis';
import { recentDeps, toEntry, useRecent } from './recent';

const INFO: RecentGame = {
  id: 'a',
  url: '',
  pgn: SAMPLE_PGN,
  endTime: 1,
  timeClass: 'blitz',
  timeControl: '180',
  rated: true,
  white: { username: 'Paul Morphy', rating: 2600, result: 'win' },
  black: { username: 'Duke', rating: 1800, result: 'checkmated' },
  userColor: 'b',
  outcome: 'loss',
};

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});
afterEach(() => {
  useRecent.getState().clear();
  vi.unstubAllGlobals();
});

describe('after a reload', () => {
  it('a listed game is as analyzed as it was, for the same side and settings', async () => {
    const pool = new EnginePool(() => new FakeTransport(), 2);
    recentDeps.pool = () => pool;
    recentDeps.fetch = async () => [INFO];
    await useRecent.getState().search('duke');
    await vi.waitFor(() => expect(useRecent.getState().entries[0]!.full).toBe('done'), { timeout: 8000 });
    const before = useRecent.getState().entries[0]!;

    // A reload makes the entries anew.
    expect(toEntry(INFO)).toMatchObject({ status: 'done', full: 'done', accuracy: before.accuracy, stat: before.stat });
    expect(toEntry({ ...INFO, userColor: 'w' }).status).toBe('queued');
    const { settings } = useAnalysis.getState();
    useAnalysis.setState({ settings: { ...settings, depth: settings.depth + 1 } });
    expect(toEntry(INFO)).toMatchObject({ status: 'done', full: 'pending' });
    useAnalysis.setState({ settings });
    forgetAnalyzed();
    expect(toEntry(INFO).status).toBe('queued');
  });

  it('an unfinished analysis carries on from the positions it had', async () => {
    const game = parsePgn(SAMPLE_PGN);
    const settings = { depth: 9, movetimeMs: 100, multiPv: 1 };
    const key = reviewCacheKey(game.key, settings);
    const pool = new EnginePool(() => new FakeTransport(), 2);
    const full = await new Promise<PositionEval[]>((resolve, reject) => analyzeGame(pool, game, settings, { onEval() {}, onDone: resolve, onError: reject }));
    // As saved part-way: the rest are gaps.
    await saveReview(key, full.map((e, i) => (i < SAVE_EVERY ? e : undefined)));
    clearPartials();
    const run = vi.spyOn(pool, 'run');
    const again = await new Promise<PositionEval[]>((resolve, reject) => analyzeGame(pool, game, settings, { onEval() {}, onDone: resolve, onError: reject }));
    expect(run.mock.calls[0]![0].every((j) => j.id >= SAVE_EVERY)).toBe(true);
    expect(again).toHaveLength(full.length);
    expect((await loadReview(key))!.includes(undefined)).toBe(false);
  });
});
