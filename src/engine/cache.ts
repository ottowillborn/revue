import type { EngineSettings, PositionEval } from './types';
import { ENGINE_ID } from './types';

const DB_NAME = 'revue';
const STORE = 'reviews';
const VERSION = 1;

export interface CachedReview {
  key: string;
  /** With gaps when the analysis didn't get to finish. */
  evals: (PositionEval | undefined)[];
  savedAt: number;
}

/** Cache key: the moves (start FEN + UCI) and every engine setting that affects results. */
export function reviewCacheKey(gameKey: string, s: EngineSettings): string {
  return `${ENGINE_ID}|d${s.depth}|t${s.movetimeMs}|mpv${s.multiPv}|${gameKey}`;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open(DB_NAME, VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'key' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

function tx<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }),
  );
}

/** Never throws: a broken or missing cache just means re-analysis. */
export async function loadReview(key: string): Promise<(PositionEval | undefined)[] | null> {
  try {
    const hit = await tx<CachedReview | undefined>('readonly', (s) => s.get(key) as IDBRequest<CachedReview | undefined>);
    return hit?.evals ?? null;
  } catch {
    return null;
  }
}

export async function saveReview(key: string, evals: (PositionEval | undefined)[]): Promise<void> {
  try {
    await tx('readwrite', (s) => s.put({ key, evals, savedAt: Date.now() } satisfies CachedReview));
  } catch {
    /* quota or private mode: ignore */
  }
}

export async function clearReviews(): Promise<void> {
  try {
    await tx('readwrite', (s) => s.clear());
  } catch {
    /* ignore */
  }
}
