import { withLatestSchedule } from './schedule';
import type { TrainItem } from './types';

/** Training items live in their own IndexedDB database, in this browser only. */
const DB_NAME = 'revue-train';
const STORE = 'items';
const VERSION = 1;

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
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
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

function run(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest | void): Promise<unknown> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        t.oncomplete = () => resolve(req ? req.result : undefined);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      }),
  );
}

/** Never throws: no storage just means no saved items. */
export async function loadItems(): Promise<TrainItem[]> {
  try {
    return ((await run('readonly', (s) => s.getAll())) as TrainItem[] | undefined) ?? [];
  } catch {
    return [];
  }
}

/** A schedule answered later than the item's, by another tab or a visit whose items couldn't be read, is kept. */
export async function saveItems(items: readonly TrainItem[]): Promise<void> {
  if (!items.length) return;
  try {
    await run('readwrite', (s) => {
      for (const it of items) {
        const stored = s.get(it.id);
        stored.onsuccess = () => s.put(withLatestSchedule(it, stored.result as TrainItem | undefined));
      }
    });
  } catch {
    /* quota or private mode: ignore */
  }
}

export async function clearItems(): Promise<void> {
  try {
    await run('readwrite', (s) => s.clear());
  } catch {
    /* ignore */
  }
}
