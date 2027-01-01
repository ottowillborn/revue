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
 * Positions already evaluated for analyses that stopped before finishing
 * (cancelled, or replaced by a newer one), by cache key. A later analysis of
 * the same game and settings starts from them instead of from zero, so
 * pausing a background review to open another game loses nothing. Every
 * SAVE_EVERY_MS, and when stopped, they also go to the IndexedDB cache, for after a reload.
 */
const partials = new Map<string, (PositionEval | undefined)[]>();
const MAX_PARTIALS = 40;
export const SAVE_EVERY_MS = 2000;

function rememberPartial(key: string, evals: (PositionEval | undefined)[]) {
  partials.delete(key);
  partials.set(key, evals);
  if (partials.size > MAX_PARTIALS) partials.delete(partials.keys().next().value!);
}

/** For tests. */
export function clearPartials() {
  partials.clear();
}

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
  /** Saves what isn't in the cache yet. */
  let savePartial = () => {};

  const key = reviewCacheKey(game.key, settings);
  const total = game.plies.length + 1;

  void (async () => {
    try {
      const cached = await cache.load(key);
      if (!alive()) return;
      const usable = cached?.length === total ? cached : undefined;
      // Not every(): it skips the gaps.
      if (usable && !usable.includes(undefined)) {
        const full = usable as PositionEval[];
        full.forEach((ev, i) => cb.onEval(i, ev));
        cb.onDone(full, true);
        return;
      }
      const prior = partials.get(key) ?? usable;
      const evals: (PositionEval | undefined)[] = prior?.length === total ? prior : new Array(total);
      rememberPartial(key, evals);
      const jobs: PoolJob[] = [];
      for (let i = 0; i < total; i++) {
        const known = evals[i];
        if (known) {
          cb.onEval(i, known);
          continue;
        }
        const fen = fenAt(game, i);
        const t = terminalEval(fen);
        if (t) {
          evals[i] = t;
          cb.onEval(i, t);
        } else jobs.push({ id: i, fen });
      }
      let unsaved = false;
      let savedAt = Date.now();
      savePartial = () => {
        if (!unsaved) return;
        unsaved = false;
        savedAt = Date.now();
        void cache.save(key, evals);
      };
      const run = pool.run(jobs, settings, (i, ev) => {
        // Keep the result even when this analysis is no longer the live one:
        // the next analysis of this game picks it up.
        evals[i] = ev;
        unsaved = true;
        if (Date.now() - savedAt >= SAVE_EVERY_MS) savePartial();
        if (!alive()) return;
        cb.onEval(i, ev);
      });
      runCancel = run.cancel;
      await run.done;
      if (!alive()) return;
      if (evals.every(Boolean)) {
        const full = evals as PositionEval[];
        partials.delete(key);
        unsaved = false;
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
      if (!cancelled) savePartial();
      cancelled = true;
      await runCancel?.();
    },
  };
}
