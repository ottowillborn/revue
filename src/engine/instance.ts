import { EnginePool } from './pool';
import { LiveEngine } from './live';
import { workerTransport } from './uci';

/** Loaded straight from public/engine/: never processed by Vite. */
export const ENGINE_URL = `${import.meta.env.BASE_URL}engine/stockfish-19-lite-single.js`;

let download: Promise<string> | null = null;

/**
 * Downloads the engine once before any worker starts, and hands it to them all
 * (after the #, where the script looks for its .wasm). By themselves each
 * would download it, and wouldn't say when that fails.
 */
function workerUrl(): Promise<string> {
  download ??= fetch(ENGINE_URL.replace(/js$/, 'wasm'))
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const wasm = new Blob([await res.arrayBuffer()], { type: 'application/wasm' });
      return `${ENGINE_URL}#${encodeURIComponent(URL.createObjectURL(wasm))}`;
    })
    .catch(() => {
      download = null;
      throw new Error('it couldn’t be downloaded. Check your connection.');
    });
  return download;
}

const start = () => workerTransport(workerUrl());

let pool: EnginePool | null = null;
let live: LiveEngine | null = null;

export function getPool(): EnginePool {
  pool ??= new EnginePool(start);
  return pool;
}

export function getLiveEngine(): LiveEngine {
  live ??= new LiveEngine(start);
  return live;
}
