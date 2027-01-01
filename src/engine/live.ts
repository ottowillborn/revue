import { UciEngine, type EngineTransport } from './uci';
import { terminalEval, toPositionEval } from './evaluate';
import type { PositionEval } from './types';

export interface LiveParams {
  depth: number;
  movetimeMs: number;
  multiPv: number;
}

/**
 * A single engine for interactive positions (explore and retry). Each request
 * supersedes the previous one; updates from superseded requests are dropped.
 */
export class LiveEngine {
  private engine: UciEngine | null = null;
  private reqId = 0;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(private readonly factory: () => EngineTransport) {}

  private get e(): UciEngine {
    if (!this.engine || this.engine.isDead) this.engine = new UciEngine(this.factory());
    return this.engine;
  }

  /**
   * Streams evaluations for `fen`. `onUpdate(ev, final)` is called with
   * progressively deeper results; returns the final one (or null if superseded).
   */
  analyze(fen: string, params: LiveParams, onUpdate: (ev: PositionEval, final: boolean) => void): Promise<PositionEval | null> {
    const id = ++this.reqId;
    const t = terminalEval(fen);
    if (t) {
      void this.stop(id);
      onUpdate(t, true);
      return Promise.resolve(t);
    }
    const search = async () => {
      if (id !== this.reqId) return null;
      const engine = this.e;
      await engine.init({ MultiPV: params.multiPv, Hash: 16 });
      await engine.setMultiPv(params.multiPv);
      if (id !== this.reqId) return null;
      let lastDepth = 0;
      const out = await engine.go(fen, params, (lines) => {
        if (id !== this.reqId) return;
        const d = lines[0]?.depth ?? 0;
        if (d > lastDepth && lines.length > 0) {
          lastDepth = d;
          onUpdate(toPositionEval(fen, lines), false);
        }
      });
      if (id !== this.reqId || out.lines.length === 0) return null;
      const ev = toPositionEval(fen, out.lines);
      onUpdate(ev, true);
      return ev;
    };
    // An engine that crashed is replaced and asked once more.
    const job = this.chain.then(search).catch(() => search());
    // Supersede: stop the running search so the queued one starts promptly.
    void this.engine?.stop();
    this.chain = job.catch(() => null);
    return job.catch(() => null);
  }

  private async stop(id: number) {
    if (id === this.reqId) await this.engine?.stop();
  }

  cancel() {
    this.reqId++;
    void this.engine?.stop();
  }

  terminate() {
    this.reqId++;
    this.engine?.terminate();
    this.engine = null;
  }
}
