// The one test that runs the real Stockfish 19 lite-single build (in Node).
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { UciEngine, type EngineTransport } from './uci';
import { toPositionEval } from './evaluate';
import { scoreToCp } from './score';
import { winPercent } from '../lib/review/win';

const require = createRequire(import.meta.url);

function nodeTransport(): EngineTransport {
  let cb: (l: string) => void = () => {};
  const sf = require('stockfish')('lite-single', (line: string) => cb(line)) as {
    processCommand(c: string): void;
    terminate(): void;
  };
  return {
    send: (c) => sf.processCommand(c),
    onLine: (fn) => {
      cb = fn;
    },
    terminate: () => sf.terminate(),
  };
}

describe('real Stockfish 19 lite', () => {
  it('finds mate in 2 with Qb8+ before 16. Qb8+, second line clearly worse', async () => {
    const fen = '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16';
    const engine = new UciEngine(nodeTransport());
    try {
      await engine.init({ MultiPV: 2, Hash: 16 });
      const out = await engine.go(fen, { depth: 16, movetimeMs: 1500 });
      const ev = toPositionEval(fen, out.lines);
      expect(out.bestmove).toBe('b3b8');
      expect(ev.lines[0]!.score).toEqual({ type: 'mate', moves: 2, winner: 'w' });
      const second = ev.lines[1]!;
      expect(second.score.type).toBe('cp');
      const cp = scoreToCp(second.score);
      // The spec says "about +4"; the lite net reports roughly +2 to +4 here.
      expect(cp).toBeGreaterThan(150);
      expect(cp).toBeLessThan(600);
      expect(winPercent(cp)).toBeLessThan(90);
    } finally {
      engine.terminate();
    }
  }, 30_000);
});
