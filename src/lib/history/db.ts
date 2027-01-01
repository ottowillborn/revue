import type { RecentGame } from '../chesscom';
import type { IndexedGame, Moment } from '../moments/types';

/** Every game of the players searched, by month, with the index of their moments. In this browser only. */
const DB_NAME = 'revue-history';
const VERSION = 1;

interface MonthKey {
  /** "player/2025/03" */
  key: string;
  player: string;
  month: string;
}
export interface StoredMonth extends MonthKey {
  games: RecentGame[];
}
export interface StoredIndex extends MonthKey {
  /** MOMENTS_VERSION it was made with. */
  version: number;
  /** Fetched after the month was over, so it never changes. */
  complete: boolean;
  games: IndexedGame[];
}
interface StoredEngine {
  /** "player/game id": the moments are from that player's side. */
  key: string;
  player: string;
  id: string;
  version: number;
  moments: Moment[];
}

export const monthKey = (player: string, month: string) => `${player}/${month}`;

type Store = 'months' | 'index' | 'engine';
const STORES: readonly Store[] = ['months', 'index', 'engine'];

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
        for (const name of STORES) req.result.createObjectStore(name, { keyPath: 'key' }).createIndex('player', 'player');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    dbPromise.catch(() => (dbPromise = null));
  }
  return dbPromise;
}

async function run<T>(stores: readonly Store[], mode: IDBTransactionMode, fn: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores as Store[], mode);
    const req = fn(t);
    t.oncomplete = () => resolve(req ? req.result : undefined);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

/** None of these throw: without storage, the search lasts for the visit. */
const quietly = <T>(p: Promise<T | undefined>): Promise<T | undefined> => p.catch(() => undefined);

const ofPlayer = <T>(store: Store, player: string) =>
  quietly(run([store], 'readonly', (t) => t.objectStore(store).index('player').getAll(player) as IDBRequest<T[]>)).then((r) => r ?? []);

export const loadIndex = (player: string) => ofPlayer<StoredIndex>('index', player);
export const loadEngine = (player: string) => ofPlayer<StoredEngine>('engine', player);
export const loadMonth = (player: string, month: string) =>
  quietly(run([`months`], 'readonly', (t) => t.objectStore('months').get(monthKey(player, month)) as IDBRequest<StoredMonth | undefined>));

/** The index is kept even when there is no room for the games: they can be fetched again when one is opened. */
export async function saveMonth(index: StoredIndex, games: RecentGame[] | null) {
  const { key, player, month } = index;
  if (games) await quietly(run(['months'], 'readwrite', (t) => void t.objectStore('months').put({ key, player, month, games } satisfies StoredMonth)));
  await quietly(run(['index'], 'readwrite', (t) => void t.objectStore('index').put(index)));
}
export const saveEngine = (player: string, id: string, version: number, moments: Moment[]) =>
  quietly(run(['engine'], 'readwrite', (t) => void t.objectStore('engine').put({ key: `${player}/${id}`, player, id, version, moments } satisfies StoredEngine)));

/** Forgets a player's games and their index. */
export const clearPlayer = (player: string) =>
  quietly(
    run(['months', 'index'], 'readwrite', (t) => {
      for (const name of ['months', 'index'] as const) {
        const req = t.objectStore(name).index('player').openKeyCursor(player);
        req.onsuccess = () => {
          const cursor = req.result;
          if (!cursor) return;
          t.objectStore(name).delete(cursor.primaryKey);
          cursor.continue();
        };
      }
    }),
  );
