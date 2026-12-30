import { describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { parseInfo, UciEngine } from './uci';
import { toWhitePov, scoreToCp, formatScore } from './score';
import { EnginePool, defaultPoolSize } from './pool';
import { analyzeGame, clearPartials } from './analyze';
import { loadReview, reviewCacheKey, saveReview } from './cache';
import { terminalEval, toPositionEval } from './evaluate';
import { DEFAULT_ENGINE_SETTINGS, type PositionEval } from './types';
import { FakeTransport, MORPHY_RECORDING } from '../test/fakeEngine';
import { parsePgn } from '../lib/pgn';
import { SAMPLE_PGN } from '../lib/sample';

const QB8_FEN = '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16';

describe('parseInfo', () => {
  it('parses cp and mate lines with multipv', () => {
    const l = parseInfo('info depth 16 seldepth 4 multipv 1 score mate 2 nodes 19634 nps 1 time 68 pv b3b8 d7b8 d1d8');
    expect(l).toEqual({ depth: 16, multipv: 1, score: { kind: 'mate', value: 2 }, pv: ['b3b8', 'd7b8', 'd1d8'], nodes: 19634 });
    expect(parseInfo('info depth 3 multipv 2 score cp -41 pv e7e5')?.score).toEqual({ kind: 'cp', value: -41 });
  });
  it('ignores bound, string and score-less lines', () => {
    expect(parseInfo('info depth 10 score cp 30 lowerbound nodes 5 pv e2e4')).toBeNull();
    expect(parseInfo('info depth 10 score cp 30 upperbound pv e2e4')).toBeNull();
    expect(parseInfo('info string NNUE evaluation using nn.bin')).toBeNull();
    expect(parseInfo('info depth 5 currmove e2e4 currmovenumber 1')).toBeNull();
    expect(parseInfo('bestmove e2e4')).toBeNull();
  });
});

describe('score normalization', () => {
  it('flips cp for black to move', () => {
    expect(toWhitePov({ kind: 'cp', value: 50 }, 'w')).toEqual({ type: 'cp', cp: 50 });
    expect(toWhitePov({ kind: 'cp', value: 50 }, 'b')).toEqual({ type: 'cp', cp: -50 });
    expect(toWhitePov({ kind: 'cp', value: -120 }, 'b')).toEqual({ type: 'cp', cp: 120 });
  });
  it('assigns mate winners for both colors', () => {
    expect(toWhitePov({ kind: 'mate', value: 2 }, 'w')).toEqual({ type: 'mate', moves: 2, winner: 'w' });
    expect(toWhitePov({ kind: 'mate', value: -1 }, 'w')).toEqual({ type: 'mate', moves: 1, winner: 'b' });
    expect(toWhitePov({ kind: 'mate', value: 3 }, 'b')).toEqual({ type: 'mate', moves: 3, winner: 'b' });
    expect(toWhitePov({ kind: 'mate', value: -1 }, 'b')).toEqual({ type: 'mate', moves: 1, winner: 'w' });
  });
  it('clamps cp and treats mate as ±1000', () => {
    expect(scoreToCp({ type: 'cp', cp: 2556 })).toBe(1000);
    expect(scoreToCp({ type: 'cp', cp: -4000 })).toBe(-1000);
    expect(scoreToCp({ type: 'mate', moves: 5, winner: 'b' })).toBe(-1000);
    expect(scoreToCp({ type: 'mate', moves: 0, winner: 'w' })).toBe(1000);
    expect(formatScore({ type: 'mate', moves: 2, winner: 'b' })).toBe('-M2');
    expect(formatScore({ type: 'cp', cp: 38 })).toBe('+0.4');
  });
  it('recorded black-to-move mate is White-POV black win', () => {
    // Position after 16. Qb8+: Black to move, engine says "mate -1".
    const rec = MORPHY_RECORDING.positions[31]!;
    const ev = toPositionEval(rec.fen, rec.lines.map((l) => parseInfo(l)!));
    expect(ev.score).toEqual({ type: 'mate', moves: 1, winner: 'w' });
  });
});

describe('terminal positions', () => {
  it('assigns checkmate and draws without searching', () => {
    const mate = terminalEval('3Rkb1r/p4ppp/8/4p1B1/4P3/8/PPP2PPP/1nK5 b k - 1 17');
    expect(mate?.terminal).toBe('checkmate');
    expect(mate?.score).toEqual({ type: 'mate', moves: 0, winner: 'w' });
    expect(terminalEval('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')?.terminal).toBe('stalemate');
    expect(terminalEval('8/8/4k3/8/8/4K3/8/8 w - - 0 1')?.terminal).toBe('draw');
    expect(terminalEval(QB8_FEN)).toBeNull();
  });
});

describe('UciEngine', () => {
  it('waits for uciok/readyok and returns MultiPV lines', async () => {
    const t = new FakeTransport();
    const e = new UciEngine(t);
    await e.init({ MultiPV: 2 });
    expect(t.sent.slice(0, 3)).toEqual(['uci', 'setoption name MultiPV value 2', 'isready']);
    const out = await e.go(QB8_FEN, { depth: 16, movetimeMs: 1500 });
    expect(t.sent).toContain('go depth 16 movetime 1500');
    expect(out.bestmove).toBe('b3b8');
    expect(out.lines).toHaveLength(2);
    expect(out.lines[0]!.score).toEqual({ kind: 'mate', value: 2 });
  });
  it('runs one search at a time and stop waits for bestmove', async () => {
    const e = new UciEngine(new FakeTransport(undefined, 1000));
    await e.init();
    const p = e.go(QB8_FEN, { depth: 16, movetimeMs: 1500 });
    await new Promise((r) => setTimeout(r, 0));
    await expect(e.go(QB8_FEN, { depth: 1, movetimeMs: 1 })).rejects.toThrow(/already running/);
    await e.stop();
    expect(e.busy).toBe(false);
    expect((await p).stopped).toBe(true);
  });
});

describe('EnginePool + analyzeGame', () => {
  const game = parsePgn(SAMPLE_PGN);
  const noCache = { load: async () => null, save: async () => {} };

  it('sizes the pool from hardwareConcurrency', () => {
    expect(defaultPoolSize(1)).toBe(1);
    expect(defaultPoolSize(2)).toBe(1);
    expect(defaultPoolSize(4)).toBe(3);
    expect(defaultPoolSize(16)).toBe(4);
  });

  it('streams every position and assigns the final mate directly', async () => {
    const pool = new EnginePool(() => new FakeTransport(), 3);
    const seen: number[] = [];
    const result = await new Promise<PositionEval[]>((resolve) =>
      analyzeGame(pool, game, DEFAULT_ENGINE_SETTINGS, { onEval: (i) => seen.push(i), onDone: (e) => resolve(e) }, noCache),
    );
    expect(result).toHaveLength(34);
    expect(new Set(seen).size).toBe(34);
    expect(result[33]!.terminal).toBe('checkmate');
    expect(result[30]!.lines[0]!.pv[0]).toBe('b3b8');
    expect(result[30]!.lines[1]!.score).toEqual({ type: 'cp', cp: 259 });
  });

  it('a new game mid-analysis cancels the old one with no stale results', async () => {
    const transports: FakeTransport[] = [];
    const pool = new EnginePool(() => {
      const t = new FakeTransport(undefined, 20);
      transports.push(t);
      return t;
    }, 2);
    const stale: number[] = [];
    let oldDone = false;
    analyzeGame(pool, game, DEFAULT_ENGINE_SETTINGS, { onEval: (i) => stale.push(i), onDone: () => (oldDone = true) }, noCache);
    await new Promise((r) => setTimeout(r, 30));
    const countAtSwitch = stale.length;

    const other = parsePgn('1. d4 d5 2. c4 *');
    const fresh: number[] = [];
    await new Promise<void>((resolve) =>
      analyzeGame(pool, other, DEFAULT_ENGINE_SETTINGS, { onEval: (i) => fresh.push(i), onDone: () => resolve() }, noCache),
    );
    expect(stale.length).toBe(countAtSwitch); // nothing arrived after the switch
    expect(oldDone).toBe(false);
    expect(fresh.sort((x, y) => x - y)).toEqual([0, 1, 2, 3]);
    expect(transports.some((t) => t.sent.includes('stop'))).toBe(true);
  });

  it('resumes a paused analysis from the positions it already finished', async () => {
    clearPartials();
    const transports: FakeTransport[] = [];
    const pool = new EnginePool(() => {
      const t = new FakeTransport(undefined, 20);
      transports.push(t);
      return t;
    }, 2);
    const goes = () => transports.reduce((n, t) => n + t.sent.filter((c) => c.startsWith('go')).length, 0);
    const first = new Set<number>();
    const a = analyzeGame(pool, game, DEFAULT_ENGINE_SETTINGS, { onEval: (i) => first.add(i), onDone: () => {} }, noCache);
    await new Promise((r) => setTimeout(r, 120));
    await a.cancel();
    const finished = first.size;
    expect(finished).toBeGreaterThan(2);
    expect(finished).toBeLessThan(34);

    // Another game runs in between, as when the user opens one from the list.
    await new Promise<void>((resolve) =>
      analyzeGame(pool, parsePgn('1. d4 d5 2. c4 *'), DEFAULT_ENGINE_SETTINGS, { onEval: () => {}, onDone: () => resolve() }, noCache),
    );

    const before = goes();
    const resumed: number[] = [];
    const result = await new Promise<PositionEval[]>((resolve) =>
      analyzeGame(pool, game, DEFAULT_ENGINE_SETTINGS, { onEval: (i) => resumed.push(i), onDone: (e) => resolve(e) }, noCache),
    );
    expect(result).toHaveLength(34);
    // Everything finished before the pause comes back at once, without the engine.
    expect(resumed.slice(0, finished).sort((x, y) => x - y)).toEqual([...first].sort((x, y) => x - y));
    // Only the rest is searched (the final mate needs no search).
    expect(goes() - before).toBeLessThanOrEqual(34 - finished);
  });

  it('uses the IndexedDB cache keyed by moves and settings', async () => {
    const key = reviewCacheKey(game.key, DEFAULT_ENGINE_SETTINGS);
    expect(key).toContain('d16|t1500|mpv2');
    expect(reviewCacheKey(game.key, { ...DEFAULT_ENGINE_SETTINGS, depth: 12 })).not.toBe(key);
    const pool = new EnginePool(() => new FakeTransport(), 2);
    const first = await new Promise<PositionEval[]>((resolve) =>
      analyzeGame(pool, game, DEFAULT_ENGINE_SETTINGS, { onEval: () => {}, onDone: (e) => resolve(e) }),
    );
    expect(await loadReview(key)).toEqual(first);
    let cached = false;
    const deadPool = new EnginePool(() => {
      throw new Error('engine must not start on a cache hit');
    }, 1);
    await new Promise<void>((resolve) =>
      analyzeGame(deadPool, game, DEFAULT_ENGINE_SETTINGS, {
        onEval: () => {},
        onDone: (_e, fromCache) => {
          cached = fromCache;
          resolve();
        },
      }),
    );
    expect(cached).toBe(true);
    await saveReview('x', []);
  });
});

describe('LiveEngine', () => {
  it('a newer request supersedes the older one; the old one never reports a final result', async () => {
    const { LiveEngine } = await import('./live');
    const live = new LiveEngine(() => new FakeTransport(undefined, 50));
    const params = { depth: 16, movetimeMs: 1500, multiPv: 2 };
    const finals: string[] = [];
    const first = live.analyze(MORPHY_RECORDING.positions[0]!.fen, params, (ev, final) => final && finals.push(ev.fen));
    const second = live.analyze(QB8_FEN, params, (ev, final) => final && finals.push(ev.fen));
    expect(await first).toBeNull();
    expect((await second)?.lines[0]!.pv[0]).toBe('b3b8');
    expect(finals).toEqual([QB8_FEN]);
    live.terminate();
  });
  it('terminal positions resolve without searching', async () => {
    const { LiveEngine } = await import('./live');
    const live = new LiveEngine(() => {
      throw new Error('must not start an engine');
    });
    const ev = await live.analyze('3Rkb1r/p4ppp/8/4p1B1/4P3/8/PPP2PPP/1nK5 b k - 1 17', { depth: 1, movetimeMs: 1, multiPv: 1 }, () => {});
    expect(ev?.terminal).toBe('checkmate');
  });
});

describe('engine failures', () => {
  it('a worker load error rejects the handshake instead of hanging', async () => {
    let fail: (e: Error) => void = () => {};
    const t = {
      send: () => {},
      onLine: () => {},
      onError: (cb: (e: Error) => void) => (fail = cb),
      terminate: () => {},
    };
    const e = new UciEngine(t);
    const p = e.init();
    fail(new Error('wasm 404'));
    await expect(p).rejects.toThrow('wasm 404');
    expect(e.isDead).toBe(true);
  });
  it('a silent engine times out', async () => {
    const e = new UciEngine({ send: () => {}, onLine: () => {}, terminate: () => {} }, 20);
    await expect(e.init()).rejects.toThrow(/did not answer/);
  });
  it('analyzeGame reports an engine failure through onError', async () => {
    const game = parsePgn('1. e4 e5 *');
    const pool = new EnginePool(() => ({ send: () => {}, onLine: () => {}, onError: (cb) => queueMicrotask(() => cb(new Error('boom'))), terminate: () => {} }), 1);
    const err = await new Promise<unknown>((resolve) =>
      analyzeGame(pool, game, DEFAULT_ENGINE_SETTINGS, { onEval: () => {}, onDone: () => resolve(null), onError: resolve }, { load: async () => null, save: async () => {} }),
    );
    expect(String(err)).toContain('boom');
  });
});
