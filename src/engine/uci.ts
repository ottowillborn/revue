import type { InfoLine } from './types';

/** Anything that speaks UCI line-by-line: a Web Worker, or the Node module in tests. */
export interface EngineTransport {
  send(cmd: string): void;
  onLine(cb: (line: string) => void): void;
  /** Fatal transport failure (e.g. the worker script or WASM failed to load). */
  onError?(cb: (err: Error) => void): void;
  terminate(): void;
}

export function workerTransport(url: string): EngineTransport {
  const worker = new Worker(url);
  let cb: (line: string) => void = () => {};
  let errCb: (err: Error) => void = () => {};
  worker.onmessage = (e: MessageEvent) => {
    const data = typeof e.data === 'string' ? e.data : String(e.data);
    for (const line of data.split('\n')) if (line) cb(line);
  };
  worker.onerror = (e: ErrorEvent) => {
    e.preventDefault();
    errCb(new Error(e.message || 'The engine failed to load.'));
  };
  return {
    send: (cmd) => worker.postMessage(cmd),
    onLine: (fn) => {
      cb = fn;
    },
    onError: (fn) => {
      errCb = fn;
    },
    terminate: () => worker.terminate(),
  };
}

/**
 * Parses an `info` line. Returns null for lines without a score and PV, and
 * for `lowerbound`/`upperbound` lines, which are not exact scores.
 */
export function parseInfo(line: string): InfoLine | null {
  if (!line.startsWith('info ')) return null;
  const t = line.split(/\s+/);
  let depth = -1;
  let multipv = 1;
  let score: InfoLine['score'] | null = null;
  let pv: string[] = [];
  let nodes: number | undefined;
  for (let i = 1; i < t.length; i++) {
    const k = t[i];
    switch (k) {
      case 'depth':
        depth = Number(t[++i]);
        break;
      case 'multipv':
        multipv = Number(t[++i]);
        break;
      case 'nodes':
        nodes = Number(t[++i]);
        break;
      case 'score': {
        const kind = t[++i];
        const value = Number(t[++i]);
        if (kind !== 'cp' && kind !== 'mate') return null;
        score = { kind, value };
        break;
      }
      case 'lowerbound':
      case 'upperbound':
        return null;
      case 'string':
        return null;
      case 'pv':
        pv = t.slice(i + 1).filter(Boolean);
        i = t.length;
        break;
      default:
        break;
    }
  }
  if (!score || depth < 0 || pv.length === 0) return null;
  return { depth, multipv, score, pv, nodes };
}

export interface SearchParams {
  depth: number;
  movetimeMs: number;
}

export interface SearchOutput {
  bestmove: string | null;
  /** Latest exact line per MultiPV slot, index 0 = multipv 1. */
  lines: InfoLine[];
  stopped: boolean;
}

class Deferred<T> {
  promise: Promise<T>;
  resolve!: (v: T) => void;
  reject!: (e: unknown) => void;
  constructor() {
    this.promise = new Promise<T>((res, rej) => {
      this.resolve = res;
      this.reject = rej;
    });
  }
}

/**
 * Typed UCI wrapper. One search at a time; `stop()` resolves only after the
 * engine has answered with `bestmove`, so the engine is safe to reuse.
 */
export class UciEngine {
  private waiting: { token: string; d: Deferred<void> } | null = null;
  private search: {
    d: Deferred<SearchOutput>;
    lines: InfoLine[];
    onInfo?: (lines: InfoLine[]) => void;
    stopped: boolean;
  } | null = null;
  private ready: Promise<void> | null = null;
  private dead = false;
  private multiPv = 1;

  constructor(
    private readonly transport: EngineTransport,
    /** How long to wait for `uciok`/`readyok` before giving up. */
    private readonly handshakeTimeoutMs = 20_000,
  ) {
    transport.onLine((line) => this.handle(line));
    transport.onError?.((err) => this.fail(err));
  }

  /** Rejects everything pending; the engine is unusable afterwards. */
  private fail(err: Error) {
    this.dead = true;
    this.waiting?.d.reject(err);
    this.waiting = null;
    this.search?.d.reject(err);
    this.search = null;
  }

  get busy(): boolean {
    return this.search !== null;
  }

  get isDead(): boolean {
    return this.dead;
  }

  /** Sends `uci`, applies options, then waits for `readyok`. Idempotent. */
  init(options: Record<string, string | number> = {}): Promise<void> {
    if (this.dead) return Promise.reject(new Error('engine terminated'));
    if (!this.ready) {
      this.ready = (async () => {
        await this.command('uci', 'uciok');
        for (const [k, v] of Object.entries(options)) this.transport.send(`setoption name ${k} value ${v}`);
        if (options.MultiPV !== undefined) this.multiPv = Number(options.MultiPV);
        await this.command('isready', 'readyok');
      })();
    }
    return this.ready;
  }

  async setMultiPv(n: number): Promise<void> {
    if (n === this.multiPv) return;
    if (this.busy) throw new Error('setMultiPv while searching');
    this.multiPv = n;
    this.transport.send(`setoption name MultiPV value ${n}`);
    await this.command('isready', 'readyok');
  }

  /** Starts a search. Rejects if one is already running. */
  async go(fen: string, params: SearchParams, onInfo?: (lines: InfoLine[]) => void): Promise<SearchOutput> {
    if (this.dead) throw new Error('engine terminated');
    await this.init();
    if (this.search) throw new Error('UciEngine: a search is already running');
    const d = new Deferred<SearchOutput>();
    this.search = { d, lines: [], onInfo, stopped: false };
    this.transport.send(`position fen ${fen}`);
    this.transport.send(`go depth ${params.depth} movetime ${params.movetimeMs}`);
    return d.promise;
  }

  /** Stops the running search (if any) and waits for its `bestmove`. */
  async stop(): Promise<void> {
    const s = this.search;
    if (!s) return;
    s.stopped = true;
    this.transport.send('stop');
    await s.d.promise.catch(() => undefined);
  }

  terminate() {
    this.dead = true;
    this.transport.terminate();
    this.search?.d.reject(new Error('engine terminated'));
    this.search = null;
    this.waiting?.d.reject(new Error('engine terminated'));
    this.waiting = null;
  }

  private command(cmd: string, token: string): Promise<void> {
    if (this.dead) return Promise.reject(new Error('engine terminated'));
    const d = new Deferred<void>();
    this.waiting = { token, d };
    const timer = setTimeout(() => {
      if (this.waiting?.d === d) this.fail(new Error(`The engine did not answer "${cmd}" in time.`));
    }, this.handshakeTimeoutMs);
    d.promise.then(
      () => clearTimeout(timer),
      () => clearTimeout(timer),
    );
    this.transport.send(cmd);
    return d.promise;
  }

  private handle(line: string) {
    if (this.waiting && line.trim() === this.waiting.token) {
      const w = this.waiting;
      this.waiting = null;
      w.d.resolve();
      return;
    }
    const s = this.search;
    if (!s) return;
    if (line.startsWith('bestmove')) {
      this.search = null;
      const mv = line.split(/\s+/)[1];
      s.d.resolve({
        bestmove: mv && mv !== '(none)' ? mv : null,
        lines: s.lines.filter(Boolean),
        stopped: s.stopped,
      });
      return;
    }
    const info = parseInfo(line);
    if (!info || info.multipv > this.multiPv) return;
    s.lines[info.multipv - 1] = info;
    s.onInfo?.(s.lines.filter(Boolean));
  }
}
