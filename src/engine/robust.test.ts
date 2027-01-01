import { beforeEach, describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';
import { EnginePool } from './pool';
import { UciEngine, type EngineTransport } from './uci';
import { LiveEngine } from './live';
import { analyzeGame, clearPartials } from './analyze';
import { clearReviews, loadReview, pruneReviews, saveReview } from './cache';
import { DEFAULT_ENGINE_SETTINGS, type PositionEval } from './types';
import { FakeTransport } from '../test/fakeEngine';
import { parsePgn } from '../lib/pgn';
import { SAMPLE_PGN } from '../lib/sample';

const game = parsePgn(SAMPLE_PGN);
const noCache = { load: async () => null, save: async () => {} };
const settings = DEFAULT_ENGINE_SETTINGS;
const SEARCH = { depth: 12, movetimeMs: 10 };

/** Answers like an engine until its nth search, then crashes or goes silent. */
class Breaking extends FakeTransport implements EngineTransport {
  private searches = 0;
  private err: (e: Error) => void = () => {};
  constructor(
    private readonly at: number,
    private readonly how: 'crash' | 'hang',
  ) {
    super(undefined, 1);
  }
  onError(cb: (e: Error) => void) {
    this.err = cb;
  }
  override send(cmd: string) {
    if (cmd.startsWith('go') && ++this.searches >= this.at) {
      this.sent.push(cmd);
      if (this.how === 'crash') queueMicrotask(() => this.err(new Error('unreachable')));
      return;
    }
    super.send(cmd);
  }
}

const review = (pool: EnginePool) =>
  new Promise<PositionEval[]>((resolve, reject) => analyzeGame(pool, game, settings, { onEval: () => {}, onDone: resolve, onError: reject }, noCache));

beforeEach(clearPartials);

describe('an engine that breaks', () => {
  it('is replaced when it crashes, and the position it was on is searched again', async () => {
    const made: FakeTransport[] = [];
    const pool = new EnginePool(() => {
      const t = made.length ? new FakeTransport(undefined, 1) : new Breaking(4, 'crash');
      made.push(t);
      return t;
    }, 2);
    expect(await review(pool)).toHaveLength(34);
    expect(made).toHaveLength(3);
    expect(made[0]!.terminated).toBe(true);
  });

  it('does not hold up the run when only it fails to start', async () => {
    let n = 0;
    const pool = new EnginePool(() => {
      if (n++ === 0) throw new Error('no memory');
      return new FakeTransport(undefined, 1);
    }, 3);
    expect(await review(pool)).toHaveLength(34);
  });

  it('ends the run with an error when a position breaks it twice', async () => {
    const pool = new EnginePool(() => new Breaking(1, 'crash'), 2);
    await expect(review(pool)).rejects.toThrow('unreachable');
  });

  it('counts as hung when a search never ends', async () => {
    const t = new Breaking(1, 'hang');
    const e = new UciEngine(t, 1000, 20);
    await expect(e.go('x', SEARCH)).rejects.toThrow('stopped answering');
    expect(t.sent.at(-1)).toBe('stop');
    expect(t.terminated).toBe(true);
    // stop() doesn't wait for ever either.
    const e2 = new UciEngine(new Breaking(1, 'hang'), 1000, 20);
    await e2.init();
    const p = e2.go('x', { depth: 12, movetimeMs: 60_000 });
    p.catch(() => {});
    await e2.stop();
    expect(e2.isDead).toBe(true);
  });

  it('is replaced for a side line too', async () => {
    let n = 0;
    const live = new LiveEngine(() => (n++ ? new FakeTransport(undefined, 1) : new Breaking(1, 'crash')));
    expect(await live.analyze(game.startFen, { ...SEARCH, multiPv: 2 }, () => {})).not.toBeNull();
    expect(n).toBe(2);
  });
});

describe('UciEngine', () => {
  it('waits for a slow download without calling the engine hung, and reports a failed one', async () => {
    const slow = Object.assign(new FakeTransport(), { ready: new Promise<void>((r) => setTimeout(r, 60)) });
    await new UciEngine(slow, 20).init();
    expect(slow.sent[0]).toBe('uci');
    const e = new UciEngine(Object.assign(new FakeTransport(), { ready: Promise.reject(new Error('no download')) }));
    await expect(e.init()).rejects.toThrow('no download');
    expect(e.isDead).toBe(true);
  });
  it('stop() straight after go() stops that search', async () => {
    const e = new UciEngine(new FakeTransport(undefined, 1000));
    await e.init();
    const p = e.go(game.startFen, SEARCH);
    await e.stop();
    expect((await p).stopped).toBe(true);
  });
  it('answers two overlapping option changes', async () => {
    const e = new UciEngine(new FakeTransport());
    await e.init();
    await Promise.all([e.setMultiPv(2), e.setMultiPv(3)]);
  });
});

describe('analyzeGame', () => {
  it('saves what it has when it is stopped', async () => {
    const save = vi.fn(async () => {});
    const pool = new EnginePool(() => new FakeTransport(undefined, 10), 2);
    let n = 0;
    const a = analyzeGame(pool, game, settings, { onEval: () => n++, onDone: () => {} }, { load: async () => null, save });
    await vi.waitFor(() => expect(n).toBeGreaterThan(4));
    expect(save).not.toHaveBeenCalled();
    await a.cancel();
    expect(save).toHaveBeenCalledTimes(1);
  });
});

describe('review cache', () => {
  it('drops the oldest reviews', async () => {
    await clearReviews();
    const now = vi.spyOn(Date, 'now');
    for (const [i, k] of ['b', 'a', 'd', 'c'].entries()) {
      now.mockReturnValue(1000 + i);
      await saveReview(k, []);
    }
    now.mockReturnValue(2000);
    await saveReview('b', [undefined]); // saved again: now the newest
    now.mockRestore();
    await pruneReviews(2);
    expect(await Promise.all(['a', 'b', 'c', 'd'].map(loadReview))).toEqual([null, [undefined], [], null]);
  });

  it('makes room and tries again when storage is full', async () => {
    await clearReviews();
    for (const k of ['a', 'b', 'c', 'd']) await saveReview(k, []);
    const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    await saveReview('e', []);
    put.mockRestore();
    expect(await loadReview('e')).toEqual([]);
    expect((await Promise.all(['a', 'b', 'c', 'd'].map(loadReview))).filter(Boolean)).toHaveLength(2);
  });
});
