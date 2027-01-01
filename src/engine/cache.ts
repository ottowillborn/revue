import type { EngineSettings, PositionEval } from './types';
import { ENGINE_ID } from './types';

const DB_NAME = 'revue';
const STORE = 'reviews';
const VERSION = 1;
/** Reviews kept (two per game: quick and full). The oldest go once there are this many, down to KEEP. */
export const MAX_REVIEWS = 1200;
export const KEEP_REVIEWS = 1000;
/** Some browsers can leave an open request unanswered; reviews then run without the cache. */
const OPEN_TIMEOUT_MS = 5000;
const NO_ANSWER = 'IndexedDB did not open';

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
    let late = false;
    const opening = new Promise<IDBDatabase>((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      // Stays rejected, so the next reviews don't wait as well.
      const timer = setTimeout(() => reject(new Error(NO_ANSWER)), OPEN_TIMEOUT_MS);
      const req = indexedDB.open(DB_NAME, VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'key' });
      };
      req.onsuccess = () => {
        clearTimeout(timer);
        const db = req.result;
        // Closed by the browser (storage cleared, or the tab was asleep): the next use opens it again.
        db.onclose = forget;
        db.onversionchange = () => {
          db.close();
          forget();
        };
        resolve(db);
        // It did open after all, only late.
        if (late) dbPromise = Promise.resolve(db);
      };
      req.onerror = () => {
        clearTimeout(timer);
        reject(req.error);
      };
    });
    const forget = () => {
      if (dbPromise === opening || late) dbPromise = null;
    };
    dbPromise = opening;
    opening.catch((e: Error | null) => {
      if (e?.message === NO_ANSWER) late = true;
      else forget();
    });
  }
  return dbPromise;
}

async function tx<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  let t: IDBTransaction;
  const db = await openDb();
  try {
    t = db.transaction(STORE, mode);
  } catch {
    // The connection went away without saying so (iOS does this to tabs in the background).
    dbPromise = null;
    t = (await openDb()).transaction(STORE, mode);
  }
  return new Promise<T>((resolve, reject) => {
    const req = fn(t.objectStore(STORE));
    if (mode === 'readonly') req.onsuccess = () => resolve(req.result);
    // A write counts once the transaction is done: a full disk fails there, after the request succeeded.
    t.oncomplete = () => resolve(req.result);
    t.onabort = () => reject(t.error ?? req.error);
    req.onerror = () => reject(req.error);
  });
}

/**
 * The finished reviews used last. Opening one again needn't read the disk, and as these are the
 * same objects, moves already labelled from them stay labelled (src/store/memos.ts). Also all
 * there is when the browser won't store anything.
 */
const inMemory = new Map<string, PositionEval[]>();
/** A full list: a quick pass and a full review each, and a few more. */
const MAX_IN_MEMORY = 48;

function keepInMemory(key: string, evals: (PositionEval | undefined)[]) {
  inMemory.delete(key);
  if (evals.includes(undefined)) return;
  inMemory.set(key, evals as PositionEval[]);
  if (inMemory.size > MAX_IN_MEMORY) inMemory.delete(inMemory.keys().next().value!);
}

/** Never throws: a broken or missing cache just means re-analysis. */
export async function loadReview(key: string): Promise<(PositionEval | undefined)[] | null> {
  const kept = inMemory.get(key);
  if (kept) return kept;
  try {
    const hit = await tx<CachedReview | undefined>('readonly', (s) => s.get(key) as IDBRequest<CachedReview | undefined>);
    if (hit) keepInMemory(key, hit.evals);
    return hit?.evals ?? null;
  } catch {
    return null;
  }
}

/** Saves until the next look at how many reviews are kept. */
let untilPrune = 1;
const PRUNE_EVERY = 50;

export async function saveReview(key: string, evals: (PositionEval | undefined)[]): Promise<void> {
  keepInMemory(key, evals);
  const put = () => tx('readwrite', (s) => s.put({ key, evals, savedAt: Date.now() } satisfies CachedReview));
  try {
    await put();
    if (--untilPrune > 0) return;
    untilPrune = PRUNE_EVERY;
    if ((await tx('readonly', (s) => s.count())) > MAX_REVIEWS) await pruneReviews(KEEP_REVIEWS);
  } catch (e) {
    if ((e as { name?: string } | null)?.name !== 'QuotaExceededError') return;
    // Out of room: make some by dropping the older half.
    try {
      await pruneReviews(Math.floor((await tx('readonly', (s) => s.count())) / 2));
      await put();
    } catch {
      /* still full, or private mode: this review isn't kept */
    }
  }
}

/** Drops all but the newest `keep` reviews. */
export async function pruneReviews(keep: number): Promise<void> {
  const all: { key: string; savedAt: number }[] = [];
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).openCursor();
    req.onsuccess = () => {
      const c = req.result;
      if (!c) return resolve();
      const { key, savedAt } = c.value as CachedReview;
      all.push({ key, savedAt });
      c.continue();
    };
    req.onerror = () => reject(req.error);
  });
  const old = all.sort((a, b) => b.savedAt - a.savedAt).slice(Math.max(0, keep));
  if (!old.length) return;
  for (const { key } of old) inMemory.delete(key);
  await new Promise<void>((resolve, reject) => {
    const t = db.transaction(STORE, 'readwrite');
    for (const { key } of old) t.objectStore(STORE).delete(key);
    t.oncomplete = () => resolve();
    t.onabort = () => reject(t.error);
  });
}

export async function clearReviews(): Promise<void> {
  inMemory.clear();
  try {
    await tx('readwrite', (s) => s.clear());
  } catch {
    /* ignore */
  }
}
