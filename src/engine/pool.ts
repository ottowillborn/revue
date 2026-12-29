import { UciEngine, type EngineTransport } from './uci';
import { toPositionEval } from './evaluate';
import type { EngineSettings, PositionEval } from './types';

export interface PoolJob {
  /** Caller's identifier, e.g. the position index. */
  id: number;
  fen: string;
}

export interface AnalysisRun {
  readonly runId: number;
  cancel(): Promise<void>;
  /** Resolves when all jobs are done, or when the run is cancelled. */
  done: Promise<void>;
}

export function defaultPoolSize(hw = globalThis.navigator?.hardwareConcurrency ?? 2): number {
  return Math.max(1, Math.min(4, hw - 1));
}

/**
 * A pool of single-threaded engines, one position per engine. Each run gets
 * an ID; results from a cancelled run are dropped, never delivered.
 */
export class EnginePool {
  private engines: UciEngine[] = [];
  private runCounter = 0;
  private current: { runId: number; queue: PoolJob[]; cancelled: boolean } | null = null;

  constructor(
    private readonly factory: () => EngineTransport,
    private readonly size: number = defaultPoolSize(),
  ) {}

  private async ensure(multiPv: number): Promise<UciEngine[]> {
    this.engines = this.engines.filter((e) => !e.isDead);
    while (this.engines.length < this.size) this.engines.push(new UciEngine(this.factory()));
    await Promise.all(this.engines.map((e) => e.init({ MultiPV: multiPv, Hash: 16 })));
    await Promise.all(this.engines.map((e) => e.setMultiPv(multiPv)));
    return this.engines;
  }

  /** Cancels whatever is running and waits until every engine is idle. */
  async cancel(): Promise<void> {
    if (this.current) this.current.cancelled = true;
    this.current = null;
    await Promise.all(this.engines.map((e) => e.stop()));
  }

  run(jobs: PoolJob[], settings: EngineSettings, onResult: (id: number, ev: PositionEval) => void): AnalysisRun {
    const runId = ++this.runCounter;
    const state = { runId, queue: [...jobs], cancelled: false };
    const done = (async () => {
      // Make sure no previous search is still going before reusing engines.
      await this.cancel();
      if (runId !== this.runCounter) return;
      this.current = state;
      const engines = await this.ensure(settings.multiPv);
      const live = () => !state.cancelled && this.current?.runId === runId;
      await Promise.all(
        engines.map(async (engine) => {
          while (live()) {
            const job = state.queue.shift();
            if (!job) return;
            const out = await engine.go(job.fen, { depth: settings.depth, movetimeMs: settings.movetimeMs });
            if (!live() || out.stopped) return; // stale: discard
            if (out.lines.length === 0) continue;
            onResult(job.id, toPositionEval(job.fen, out.lines));
          }
        }),
      );
    })();
    return {
      runId,
      done,
      cancel: async () => {
        if (this.current?.runId === runId || this.runCounter === runId) {
          state.cancelled = true;
          await this.cancel();
        }
      },
    };
  }

  terminate() {
    this.current = null;
    for (const e of this.engines) e.terminate();
    this.engines = [];
  }
}
