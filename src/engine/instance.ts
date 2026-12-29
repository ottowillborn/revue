import { EnginePool } from './pool';
import { LiveEngine } from './live';
import { workerTransport } from './uci';

/** Loaded straight from public/engine/: never processed by Vite. */
export const ENGINE_URL = `${import.meta.env.BASE_URL}engine/stockfish-19-lite-single.js`;

let pool: EnginePool | null = null;
let live: LiveEngine | null = null;

export function getPool(): EnginePool {
  pool ??= new EnginePool(() => workerTransport(ENGINE_URL));
  return pool;
}

export function getLiveEngine(): LiveEngine {
  live ??= new LiveEngine(() => workerTransport(ENGINE_URL));
  return live;
}
