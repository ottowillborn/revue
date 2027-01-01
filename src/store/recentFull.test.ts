import { describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { EnginePool } from '../engine/pool';
import { FakeTransport } from '../test/fakeEngine';
import { SAMPLE_PGN } from '../lib/sample';
import type { RecentGame } from '../lib/chesscom';
import { loadReview, reviewCacheKey } from '../engine/cache';
import { nextJob, recentDeps, setListView, toEntry, useRecent, type RecentEntry } from './recent';
import { useGame } from './game';
import { useUi } from './ui';
import { useAnalysis } from './analysis';

const SHORT = {
  b: '[White "W"]\n[Black "Duke"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *',
  c: '[White "W"]\n[Black "Duke"]\n\n1. d4 d5 2. c4 e6 3. Nc3 Nf6 *',
};

function recent(id: string, endTime: number, pgn: string): RecentGame {
  return {
    id,
    url: '',
    pgn,
    endTime,
    timeClass: 'blitz',
    timeControl: '180',
    rated: true,
    white: { username: 'W', rating: 2000, result: 'win' },
    black: { username: 'Duke', rating: 1800, result: 'checkmated' },
    userColor: 'b',
    outcome: 'loss',
  };
}

const until = (pred: () => boolean, ms = 8000) =>
  new Promise<void>((resolve, reject) => {
    const t0 = Date.now();
    const tick = () => (pred() ? resolve() : Date.now() - t0 > ms ? reject(new Error('timeout')) : setTimeout(tick, 5));
    tick();
  });

recentDeps.progressMs = 0;

/** Every job start, in order: "quick:a", "full:a", … */
const starts: string[] = [];
useRecent.subscribe((s, p) => {
  for (const e of s.entries) {
    const old = p.entries.find((o) => o.info.id === e.info.id);
    if (e.status === 'running' && old?.status !== 'running') starts.push(`quick:${e.info.id}`);
    if (e.full === 'running' && old?.full !== 'running') starts.push(`full:${e.info.id}`);
  }
});

const entry = (id: string) => useRecent.getState().entries.find((e) => e.info.id === id)!;

describe('nextJob', () => {
  const mk = (id: string, p: Partial<RecentEntry>) => ({ ...toEntry(recent(id, 1, SHORT.b)), ...p });
  const view = (order: string, visible = '', needAll = false) => ({ order: [...order], visible: [...visible], needAll });
  const job = (...args: Parameters<typeof nextJob>) => {
    const j = nextJob(...args);
    return j && `${j.kind}:${j.entry.info.id}`;
  };
  it('quick passes for the games on screen, then full reviews from the top down', () => {
    const list = [mk('a', { status: 'done', full: 'done' }), mk('b', { status: 'done' }), mk('c', { status: 'queued' }), mk('d', { status: 'queued' })];
    expect(job(list, true, view('abcd', 'abc'))).toBe('quick:c');
    list[2] = mk('c', { status: 'done' });
    // d is off screen: it waits for the full reviews to get to it.
    expect(job(list, true, view('abcd', 'abc'))).toBe('full:b');
    expect(job(list, true, view('abcd', 'cd'))).toBe('quick:d');
    expect(job(list, true, view('dcba'))).toBe('quick:d');
    expect(job(list, true, view('cb'))).toBe('full:c');
    // Sorting or filtering by accuracy needs them all.
    expect(job(list, true, view('abcd', 'abc', true))).toBe('quick:d');
    // Without full reviews the quick passes still all run.
    expect(job(list, false, view('abcd', 'abc'))).toBe('quick:d');
    list[3] = mk('d', { status: 'done' });
    expect(job(list, false, view('abcd'))).toBeNull();
    // Unreadable games and failed reviews are skipped.
    expect(nextJob([mk('x', { status: 'error' }), mk('y', { status: 'done', full: 'error' })], true)).toBeNull();
  });
});

describe('background full review', () => {
  recentDeps.pool = (() => {
    const pool = new EnginePool(() => new FakeTransport(), 2);
    return () => pool;
  })();

  it('runs after the quick passes on screen, from the top, and caches under the user’s settings', async () => {
    setListView({ order: ['c', 'a', 'b'], visible: ['c', 'a', 'b'], needAll: false });
    recentDeps.fetch = async () => [recent('a', 3, SAMPLE_PGN), recent('b', 2, SHORT.b)];
    await useRecent.getState().search('duke');
    // Interrupt a's full review with a newly listed game: its quick pass goes first.
    await until(() => entry('a').full === 'running' && (entry('a').fullDone ?? 0) > 3);
    recentDeps.fetch = async () => [recent('c', 4, SHORT.c), recent('a', 3, SAMPLE_PGN), recent('b', 2, SHORT.b)];
    await useRecent.getState().refresh();
    await until(() => ['a', 'b', 'c'].every((id) => entry(id).full === 'done'));
    // c is now the newest game, so its full review also comes before a's restart.
    expect(starts).toEqual(['quick:a', 'quick:b', 'full:a', 'quick:c', 'full:c', 'full:a', 'full:b']);

    const a = entry('a');
    expect(a.fullDone).toBe(a.total);
    const cached = await loadReview(reviewCacheKey(a.game!.key, useAnalysis.getState().settings));
    expect(cached).toHaveLength(a.total);
  });

  it('pauses while a game is open and resumes after; the setting turns it off', async () => {
    useAnalysis.getState().setBackgroundReview(false);
    starts.length = 0;
    recentDeps.fetch = async () => [recent('d', 5, '[White "W"]\n[Black "Duke"]\n\n1. c4 e5 2. g3 Nf6 3. Bg2 d5 *'), ...useRecent.getState().entries.map((e) => e.info)];
    await useRecent.getState().refresh();
    await until(() => entry('d').status === 'done');
    await new Promise((r) => setTimeout(r, 50));
    expect(starts).toEqual(['quick:d']);
    expect(entry('d').full).toBe('pending');

    // On again: d's full review starts; opening a game stops it and puts it back.
    useAnalysis.getState().setBackgroundReview(true);
    await until(() => entry('d').full === 'running');
    // Opening a game pauses the list right away (its own review needs the pool)...
    useRecent.getState().open('b');
    useUi.getState().startLine({ baseIndex: 0, startFen: '', moves: [], source: 'explore', title: '' } as never, 0);
    expect(entry('d').full).toBe('pending');
    // ...and while a side line is open (live engine) it keeps waiting, even once b's review is done.
    await until(() => useAnalysis.getState().status === 'done');
    await new Promise((r) => setTimeout(r, 30));
    expect(entry('d').full).toBe('pending');
    // Back on the main line with the review done: the list carries on while the game stays open.
    useUi.getState().exitLine();
    await until(() => entry('d').full === 'done');
    expect(useGame.getState().game).not.toBeNull();
    useGame.getState().closeGame();
    expect(starts).toEqual(['quick:d', 'full:d', 'full:d']);
  });

  it('new engine settings queue every full review again', async () => {
    useAnalysis.getState().setSettings({ depth: 14 });
    // All four are reviewed again, newest first, under the new key.
    await until(() => ['d', 'c', 'a', 'b'].every((id) => entry(id).full === 'done'));
    const a = entry('a');
    expect(await loadReview(reviewCacheKey(a.game!.key, { ...useAnalysis.getState().settings }))).toHaveLength(a.total);
  });
});
