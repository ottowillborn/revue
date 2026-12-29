import type { Game } from '../lib/types';
import { fenAt } from '../lib/types';
import { terminalEval } from './evaluate';
import type { EnginePool, PoolJob } from './pool';
import type { EngineSettings, PositionEval } from './types';
import { loadReview, reviewCacheKey, saveReview } from './cache';

export interface AnalysisCallbacks {
  /** A position finished. `index` is the position index (0 = start). */
  onEval(index: number, ev: PositionEval): void;
  /** Every position has an evaluation. */
  onDone(evals: PositionEval[], fromCache: boolean): void;
  onError?(err: unknown): void;
}

export interface Analysis {
  readonly id: number;
  cancel(): Promise<void>;
}

let analysisCounter = 0;

/**
 * Analyzes every position of the game, streaming results. Cache first;
 * terminal positions are assigned directly; the rest go to the pool.
 * After `cancel()` (or a newer analysis) no callback fires again.
 */
export function analyzeGame(
  pool: EnginePool,
  game: Game,
  settings: EngineSettings,
  cb: AnalysisCallbacks,
  cache = { load: loadReview, save: saveReview },
): Analysis {
  const id = ++analysisCounter;
  let cancelled = false;
  const alive = () => !cancelled && id === analysisCounter;
  let runCancel: (() => Promise<void>) | null = null;

  const key = reviewCacheKey(game.key, settings);
  const total = game.plies.length + 1;

  void (async () => {
    try {
      const cached = await cache.load(key);
      if (!alive()) return;
      if (cached && cached.length === total) {
        cached.forEach((ev, i) => cb.onEval(i, ev));
        cb.onDone(cached, true);
        return;
      }
      const evals: (PositionEval | undefined)[] = new Array(total);
      const jobs: PoolJob[] = [];
      for (let i = 0; i < total; i++) {
        const fen = fenAt(game, i);
        const t = terminalEval(fen);
        if (t) {
          evals[i] = t;
          cb.onEval(i, t);
        } else jobs.push({ id: i, fen });
      }
      const run = pool.run(jobs, settings, (i, ev) => {
        if (!alive()) return;
        evals[i] = ev;
        cb.onEval(i, ev);
      });
      runCancel = run.cancel;
      await run.done;
      if (!alive()) return;
      if (evals.every(Boolean)) {
        const full = evals as PositionEval[];
        await cache.save(key, full);
        if (alive()) cb.onDone(full, false);
      }
    } catch (err) {
      if (alive()) cb.onError?.(err);
    }
  })();

  return {
    id,
    cancel: async () => {
      cancelled = true;
      await runCancel?.();
    },
  };
}
