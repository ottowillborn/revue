import type { EngineTransport } from '../engine/uci';
import recorded from './fixtures/morphy-uci.json';

export interface RecordedPosition {
  fen: string;
  terminal?: boolean;
  lines: string[];
  bestmove?: string;
}

export const MORPHY_RECORDING = recorded as { depth: number; movetime: number; multipv: number; positions: RecordedPosition[] };

/**
 * Replays recorded UCI output. `go` answers after `delayMs`; `stop` makes it
 * answer immediately, like a real engine.
 */
export class FakeTransport implements EngineTransport {
  sent: string[] = [];
  private cb: (l: string) => void = () => {};
  private fen = '';
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pending: RecordedPosition | null = null;
  terminated = false;

  constructor(
    private readonly positions: RecordedPosition[] = MORPHY_RECORDING.positions,
    private readonly delayMs = 5,
  ) {}

  send(cmd: string) {
    this.sent.push(cmd);
    const emit = (l: string) => queueMicrotask(() => this.cb(l));
    if (cmd === 'uci') {
      emit('id name FakeFish');
      emit('uciok');
    } else if (cmd === 'isready') emit('readyok');
    else if (cmd.startsWith('position fen ')) this.fen = cmd.slice('position fen '.length);
    else if (cmd.startsWith('go')) {
      const rec = this.positions.find((p) => p.fen === this.fen);
      this.pending = rec ?? { fen: this.fen, lines: [`info depth 1 multipv 1 score cp 0 pv 0000`], bestmove: 'bestmove 0000' };
      // Bound lines must be ignored by the wrapper.
      emit('info depth 1 seldepth 1 multipv 1 score cp 9999 lowerbound nodes 1 pv a2a3');
      this.timer = setTimeout(() => this.finish(), this.delayMs);
    } else if (cmd === 'stop') {
      if (this.timer) {
        clearTimeout(this.timer);
        this.finish();
      }
    }
  }

  private finish() {
    this.timer = null;
    const p = this.pending;
    this.pending = null;
    if (!p) return;
    for (const l of p.lines) this.cb(l);
    this.cb(p.bestmove ?? 'bestmove (none)');
  }

  onLine(cb: (l: string) => void) {
    this.cb = cb;
  }

  terminate() {
    this.terminated = true;
    if (this.timer) clearTimeout(this.timer);
  }
}
