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

  /** The engine of one lane, started (again) if needed. */
  private async engine(lane: number, multiPv: number): Promise<UciEngine> {
    let e = this.engines[lane];
    if (!e || e.isDead) e = this.engines[lane] = new UciEngine(this.factory());
    await e.init({ MultiPV: multiPv, Hash: 16 });
    await e.setMultiPv(multiPv);
    return e;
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
      const live = () => !state.cancelled && this.current?.runId === runId;
      const tries = new Map<number, number>();
      let failure: unknown;
      /** A position whose search failed is tried once more, then the run gives up. */
      const again = (job: PoolJob, err: unknown) => {
        const n = (tries.get(job.id) ?? 0) + 1;
        if (n > 1) throw err;
        tries.set(job.id, n);
        state.queue.unshift(job);
      };
      const lane = async (i: number) => {
        let deliver: (() => void) | undefined;
        const settle = () => {
          const d = deliver;
          deliver = undefined;
          if (live()) d?.();
        };
        try {
          while (live() && state.queue.length) {
            let engine: UciEngine;
            try {
              engine = await this.engine(i, settings.multiPv);
            } catch (err) {
              // This engine won't start; the others can do its share.
              failure = err;
              return;
            }
            const job = live() ? state.queue.shift() : undefined;
            if (!job) return;
            const search = engine.go(job.fen, { depth: settings.depth, movetimeMs: settings.movetimeMs });
            // The last result is handled while the engine is already on the next position.
            settle();
            try {
              const out = await search;
              if (!live() || out.stopped) return; // stale: discard
              if (out.lines.length === 0) again(job, new Error('The engine gave no evaluation.'));
              else deliver = () => onResult(job.id, toPositionEval(job.fen, out.lines));
            } catch (err) {
              if (!live()) return;
              again(job, err);
            }
          }
        } finally {
          settle();
        }
      };
      try {
        await Promise.all(Array.from({ length: this.size }, (_, i) => lane(i)));
      } catch (err) {
        // The other lanes stop too, rather than finish a run that has failed.
        if (live()) await this.cancel();
        throw err;
      }
      if (live() && state.queue.length) throw failure;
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
