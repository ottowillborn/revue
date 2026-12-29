import { describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { EnginePool } from '../engine/pool';
import { FakeTransport } from '../test/fakeEngine';
import { SAMPLE_PGN } from '../lib/sample';
import type { RecentGame } from '../lib/chesscom';
import { recentDeps, useRecent } from './recent';
import { useGame } from './game';

function recent(id: string, endTime: number, pgn = SAMPLE_PGN): RecentGame {
  return {
    id,
    url: '',
    pgn,
    endTime,
    timeClass: 'blitz',
    timeControl: '180',
    rated: true,
    white: { username: 'Paul Morphy', rating: 2600, result: 'win' },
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

describe('recent games queue', () => {
  it('analyzes every listed game in the background, pauses while a game is open, then resumes', async () => {
    recentDeps.pool = (() => {
      const pool = new EnginePool(() => new FakeTransport(), 2);
      return () => pool;
    })();
    recentDeps.fetch = async () => [recent('a', 3), recent('b', 2), recent('bad', 1, '1. e4 e5 2. Ke3 Ke6 3. Qh5 Qxh5 *')];

    await useRecent.getState().search('duke');
    const s0 = useRecent.getState();
    expect(s0.status).toBe('ready');
    expect(s0.entries.map((e) => e.status)).toEqual(['running', 'queued', 'error']);

    // Opening the first game hands the pool over; the queue stops.
    await until(() => (useRecent.getState().entries[0]!.done ?? 0) > 3);
    useRecent.getState().open('a');
    expect(useGame.getState().game?.white).toBe('Paul Morphy');
    expect(useGame.getState().orientation).toBe('black');
    expect(useRecent.getState().entries.map((e) => e.status)).toEqual(['queued', 'queued', 'error']);

    // Back to the list: it resumes and finishes.
    useGame.getState().closeGame();
    await until(() => useRecent.getState().entries.slice(0, 2).every((e) => e.status === 'done'));
    const [a, b] = useRecent.getState().entries;
    expect(a!.accuracy!.w).toBeGreaterThan(80);
    expect(a!.accuracy!.b).toBeLessThan(a!.accuracy!.w!);
    expect(b!.accuracy).toEqual(a!.accuracy);
    expect(a!.done).toBe(a!.total);
  });
});
