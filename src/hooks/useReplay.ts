import { useEffect, useRef, useState } from 'react';
import type { Key } from '@lichess-org/chessground/types';

/** A position of a finished puzzle, with the move that led to it. */
export interface Frame {
  fen: string;
  lastMove?: Key[];
}

export interface Replay {
  /** The position stepped to; null while the board shows its own. */
  frame: Frame | null;
  /** Its index in the frames, stepped to or not. */
  at: number;
  last: number;
  step: (delta: number) => void;
}

/** Where stepping by `delta` leads, from the frame stepped to or else the one on the board. */
export function stepTo(frames: readonly Frame[], stepped: number | null, fen: string, delta: number): number {
  return Math.max(0, Math.min(frames.length - 1, frameAt(frames, stepped, fen) + delta));
}
function frameAt(frames: readonly Frame[], stepped: number | null, fen: string): number {
  if (stepped !== null) return stepped;
  const shown = frames.findLastIndex((f) => f.fen === fen);
  return shown < 0 ? frames.length - 1 : shown;
}

/**
 * Stepping through a puzzle's moves once it is finished (`active`), with the
 * arrow keys too. `fen` is what the board shows by itself, and `stop` ends any
 * moves still being played on it.
 */
export function useReplay(frames: readonly Frame[], active: boolean, fen: string, stop?: () => void): Replay {
  const [stepped, setStepped] = useState<number | null>(null);
  useEffect(() => {
    if (!active) setStepped(null);
  }, [active]);
  const at = active ? stepped : null;

  const step = (delta: number) => {
    if (!active) return;
    stop?.();
    setStepped((s) => stepTo(frames, s, fen, delta));
  };
  const latest = useRef(step);
  latest.current = step;
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open], [role="dialog"]')) return;
      e.preventDefault();
      latest.current(e.key === 'ArrowLeft' ? -1 : 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);

  return { frame: at === null ? null : (frames[at] ?? null), at: frameAt(frames, at, fen), last: frames.length - 1, step };
}
