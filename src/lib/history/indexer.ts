import type { RecentGame } from '../chesscom';
import type { IndexedGame } from '../moments/types';

let worker: Worker | null = null;
let nextId = 0;
const waiting = new Map<number, { resolve: (games: IndexedGame[]) => void; reject: (e: Error) => void }>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./index.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent<{ id: number; games: IndexedGame[] }>) => {
    waiting.get(e.data.id)?.resolve(e.data.games);
    waiting.delete(e.data.id);
  };
  worker.onerror = () => {
    for (const w of waiting.values()) w.reject(new Error('The games couldn’t be read.'));
    waiting.clear();
    worker?.terminate();
    worker = null;
  };
  return worker;
}

/** The index of one month's games. */
export function indexMonth(month: string, games: RecentGame[]): Promise<IndexedGame[]> {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    waiting.set(id, { resolve, reject });
    getWorker().postMessage({ id, month, games });
  });
}
