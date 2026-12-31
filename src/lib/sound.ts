import { Chess } from 'chess.js';
import { MEME_CLIPS, type ClipEvent } from './clips';

/**
 * Quiet move sounds, synthesized so there is nothing to download, and the
 * optional recorded meme sounds (./clips.ts). Browsers only
 * allow sound after a tap or key press; anything before that is silent.
 */
export type Sound = 'move' | 'capture' | 'check' | 'mate';

/** The sound for going from `before` to `after`, or null when that isn't one legal move (stepping back, a new position). */
export function soundFor(before: string, after: string, lastMove?: readonly string[]): Sound | null {
  const [from, to] = lastMove ?? [];
  if (!from || !to || before === after) return null;
  const board = after.split(' ')[0];
  try {
    const mv = new Chess(before).moves({ verbose: true }).find((m) => m.from === from && m.to === to && m.after.split(' ')[0] === board);
    if (!mv) return null;
    return mv.san.endsWith('#') ? 'mate' : mv.san.endsWith('+') ? 'check' : mv.captured ? 'capture' : 'move';
  } catch {
    return null;
  }
}

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function unlock() {
  if (typeof AudioContext === 'undefined') return;
  if (!ctx) {
    // iOS: respect the silent switch and don't stop the user's music.
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'ambient';
    ctx = new AudioContext();
  }
  if (ctx.state !== 'running') void ctx.resume().catch(() => {});
}
if (typeof window !== 'undefined') {
  for (const e of ['pointerdown', 'pointerup', 'keydown']) window.addEventListener(e, unlock, { capture: true, passive: true });
}

/** A short burst of filtered noise: the piece touching the board. */
function tap(c: AudioContext, at: number, freq: number, gain: number, length: number) {
  if (!noise) {
    noise = c.createBuffer(1, Math.ceil(c.sampleRate * 0.1), c.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = c.createBufferSource();
  src.buffer = noise;
  const filter = c.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = 1.2;
  src.connect(filter).connect(fade(c, at, gain, length));
  src.start(at);
  src.stop(at + length);
}
function tone(c: AudioContext, at: number, from: number, to: number, gain: number, length: number) {
  const osc = c.createOscillator();
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + length);
  osc.connect(fade(c, at, gain, length));
  osc.start(at);
  osc.stop(at + length);
}
function fade(c: AudioContext, at: number, gain: number, length: number) {
  const g = c.createGain();
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + length);
  g.connect(c.destination);
  return g;
}

const buffers = new Map<ClipEvent, Promise<AudioBuffer>>();
let playing: AudioBufferSourceNode[] = [];
/** Bumped by stopClips, so a clip still loading then doesn't start after it. */
let stops = 0;
/** A lost game's clip is waiting or playing: it replaces the mate clip. */
let losing = false;

function clip(c: AudioContext, event: ClipEvent): Promise<AudioBuffer> {
  let b = buffers.get(event);
  if (!b) {
    b = fetch(MEME_CLIPS[event].url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data) => c.decodeAudioData(data));
    // Failed: try again next time.
    b.catch(() => buffers.delete(event));
    buffers.set(event, b);
  }
  return b;
}

/** Loads the clips ahead of time, once sound is allowed at all. */
export function preloadClips() {
  if (!ctx) return;
  for (const event of Object.keys(MEME_CLIPS) as ClipEvent[]) clip(ctx, event).catch(() => {});
}

/** Plays a meme sound `delay` seconds from now. */
export function playClip(event: ClipEvent, delay = 0) {
  if (!ctx || ctx.state !== 'running') return;
  const c = ctx;
  const at = c.currentTime + delay;
  const asked = stops;
  if (event === 'loss') losing = true;
  const over = () => {
    if (event === 'loss' && asked === stops) losing = false;
  };
  clip(c, event)
    .then((buffer) => {
      if (asked !== stops) return;
      const src = c.createBufferSource();
      src.buffer = buffer;
      const g = c.createGain();
      g.gain.value = MEME_CLIPS[event].gain;
      src.connect(g).connect(c.destination);
      src.onended = () => {
        playing = playing.filter((s) => s !== src);
        over();
      };
      playing.push(src);
      src.start(Math.max(at, c.currentTime));
    })
    .catch(over);
}

/** Cuts off every clip that is playing or about to. */
export function stopClips() {
  stops++;
  losing = false;
  for (const src of playing) src.stop();
  playing = [];
}

export function playSound(sound: Sound, memes = false) {
  if (memes && (sound === 'check' || (sound === 'mate' && !losing))) return playClip(sound);
  if (!ctx || ctx.state !== 'running') return;
  const at = ctx.currentTime;
  tap(ctx, at, sound === 'capture' ? 2200 : 1300, sound === 'capture' ? 0.32 : 0.2, 0.05);
  tone(ctx, at, sound === 'capture' ? 260 : 190, 90, 0.16, 0.07);
  if (sound === 'check' || sound === 'mate') tone(ctx, at + 0.03, 740, 720, 0.05, 0.16);
}
