import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/** Starts its audio only when `wake` is called, as phones do some time after the tap. */
class SlowContext {
  static last: SlowContext;
  state = 'suspended';
  currentTime = 0;
  sampleRate = 100;
  destination = {};
  started: unknown[] = [];
  private waiting: (() => void)[] = [];
  constructor() {
    SlowContext.last = this;
  }
  resume() {
    return new Promise<void>((r) => this.waiting.push(r));
  }
  wake() {
    this.state = 'running';
    this.waiting.splice(0).forEach((r) => r());
  }
  decodeAudioData = async () => 'clip';
  private node = (extra = {}) => ({
    gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
    frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
    Q: { value: 0 },
    connect: (to: unknown) => to,
    stop() {},
    ...extra,
  });
  createGain = () => this.node();
  createBiquadFilter = () => this.node();
  createOscillator = () => this.node({ start() {} });
  createBuffer = () => ({ getChannelData: () => new Float32Array(10) });
  createBufferSource = () => {
    const src = this.node({ buffer: null as unknown, start: () => this.started.push(src.buffer) }) as ReturnType<typeof this.node> & { buffer: unknown };
    return src;
  };
}

const settle = () => vi.advanceTimersByTimeAsync(0);
let win: EventTarget;
let load: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  win = new EventTarget();
  load = vi.fn(async () => new Response(new ArrayBuffer(1)));
  vi.stubGlobal('window', win);
  vi.stubGlobal('AudioContext', SlowContext);
  vi.stubGlobal('fetch', load);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('plays a sound asked for while the audio is still starting', async () => {
  const { playSound } = await import('./sound');
  win.dispatchEvent(new Event('pointerdown'));
  playSound('check', true);
  await settle();
  expect(SlowContext.last.started).toEqual([]);
  SlowContext.last.wake();
  await settle();
  expect(SlowContext.last.started).toEqual(['clip']);
});

it('drops it when the audio starts much later, or it was cut off', async () => {
  const { playSound, stopClips } = await import('./sound');
  win.dispatchEvent(new Event('pointerdown'));
  playSound('check', true);
  await vi.advanceTimersByTimeAsync(5000);
  playSound('check', true);
  stopClips();
  SlowContext.last.wake();
  await settle();
  expect(SlowContext.last.started).toEqual([]);
});

it('a lost game whose sound was dropped leaves the mate sound alone', async () => {
  const { playClip, playSound } = await import('./sound');
  win.dispatchEvent(new Event('pointerdown'));
  playClip('loss');
  await vi.advanceTimersByTimeAsync(5000);
  SlowContext.last.wake();
  await settle();
  playSound('mate', true);
  await settle();
  expect(SlowContext.last.started).toEqual(['clip']);
});

it('loads clips asked for before the first tap once it comes', async () => {
  const { preloadClips } = await import('./sound');
  preloadClips();
  expect(load).not.toHaveBeenCalled();
  win.dispatchEvent(new Event('touchend'));
  await settle();
  expect(load).toHaveBeenCalledTimes(4);
});
