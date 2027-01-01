import { useEffect, useRef, useState } from 'react';
import type { Key } from '@lichess-org/chessground/types';
import { playFromTo, type PlayedMove } from '../lib/chessutil';

/** A position of a finished puzzle, with the move that led to it. */
export interface Frame {
  fen: string;
  lastMove?: Key[];
}

/** The user's own moves, played from one of the puzzle's positions. */
export interface Branch {
  start: Frame;
  moves: PlayedMove[];
  /** Moves of it on the board. */
  cursor: number;
}

export interface Replay {
  /** The position stepped to or tried; null while the board shows its own. */
  frame: Frame | null;
  /** Index in the frames of the position shown, or of the one the branch left from. */
  at: number;
  last: number;
  /** The user's own line, while on one. */
  branch: Branch | null;
  canBack: boolean;
  canForward: boolean;
  /** Steps through the branch while on one, else through the frames. */
  step: (delta: number) => void;
  /** Plays any legal move from the position shown, starting or extending a branch. */
  tryMove: (orig: Key, dest: Key, promotion?: string) => void;
  /** Puts `cursor` moves of the branch on the board. */
  goBranch: (cursor: number) => void;
  /** Back to the puzzle's own moves, where the branch started. */
  leaveBranch: () => void;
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

const clampCursor = (b: Branch, cursor: number): Branch => ({ ...b, cursor: Math.max(0, Math.min(b.moves.length, cursor)) });

export function branchFrame(b: Branch): Frame {
  const mv = b.moves[b.cursor - 1];
  return mv ? { fen: mv.after, lastMove: [mv.from, mv.to] } : b.start;
}

/** Plays a move on the branch: along it if it is the next one, else replacing what followed. Null if illegal. */
export function extendBranch(b: Branch, orig: string, dest: string, promotion?: string): Branch | null {
  const mv = playFromTo(branchFrame(b).fen, orig, dest, promotion);
  if (!mv) return null;
  if (b.moves[b.cursor]?.uci === mv.uci) return { ...b, cursor: b.cursor + 1 };
  const moves = [...b.moves.slice(0, b.cursor), mv];
  return { ...b, moves, cursor: moves.length };
}

/**
 * Stepping through a puzzle's moves once it is finished (`active`), with the
 * arrow keys too, and trying other moves from any of them. `fen` is what the board shows by itself, and `stop` ends any
 * moves still being played on it.
 */
export function useReplay(frames: readonly Frame[], active: boolean, fen: string, stop?: () => void): Replay {
  const [stepped, setStepped] = useState<number | null>(null);
  const [tried, setTried] = useState<Branch | null>(null);
  useEffect(() => {
    if (active) return;
    setStepped(null);
    setTried(null);
  }, [active]);
  const own = active ? stepped : null;
  const branch = active ? tried : null;
  const at = frameAt(frames, own, fen);
  const last = frames.length - 1;

  const step = (delta: number) => {
    if (!active) return;
    if (branch) {
      setTried((b) => b && clampCursor(b, b.cursor + delta));
      return;
    }
    stop?.();
    setStepped((s) => stepTo(frames, s, fen, delta));
  };
  const tryMove = (orig: Key, dest: Key, promotion?: string) => {
    if (!active) return;
    if (branch) {
      const next = extendBranch(branch, orig, dest, promotion);
      if (next) setTried(next);
      return;
    }
    const here = frames[at];
    const onFrame = here && (own !== null || here.fen === fen);
    const next = onFrame ? frames[at + 1]?.fen : undefined;
    if (next && next === playFromTo(here!.fen, orig, dest, promotion)?.after) {
      step(1);
      return;
    }
    stop?.();
    setTried(extendBranch({ start: onFrame ? here : { fen }, moves: [], cursor: 0 }, orig, dest, promotion));
  };
  const goBranch = (cursor: number) => setTried((b) => b && clampCursor(b, cursor));
  const leaveBranch = () => setTried(null);
  const latest = useRef({ step, leaveBranch, branch });
  latest.current = { step, leaveBranch, branch };
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      const leave = e.key === 'Escape' && latest.current.branch !== null;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && !leave) return;
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open], [role="dialog"]')) return;
      e.preventDefault();
      if (leave) latest.current.leaveBranch();
      else latest.current.step(e.key === 'ArrowLeft' ? -1 : 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);

  return {
    frame: branch ? branchFrame(branch) : own === null ? null : (frames[own] ?? null),
    at,
    last,
    branch,
    canBack: branch ? branch.cursor > 0 : at > 0,
    canForward: branch ? branch.cursor < branch.moves.length : at < last,
    step,
    tryMove,
    goBranch,
    leaveBranch,
  };
}
