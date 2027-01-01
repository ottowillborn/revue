import { useEffect, useRef } from 'react';
import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { Config } from '@lichess-org/chessground/config';
import type { DrawBrushes, DrawShape } from '@lichess-org/chessground/draw';
import type { Color, Dests, Key } from '@lichess-org/chessground/types';
import { castlingDest, withRookCastling } from '../lib/chessutil';
import { playSound, soundFor } from '../lib/sound';
import { usePrefs } from '../store/prefs';

export interface ChessboardProps {
  fen: string;
  orientation: Color;
  turnColor: Color;
  lastMove?: Key[];
  check?: boolean;
  /** Legal destinations; omit to make the board view-only for moves. */
  dests?: Dests;
  /** Side allowed to move; ignored without dests. */
  movableColor?: Color | 'both';
  shapes?: DrawShape[];
  /** False while keys auto-repeat: jump instead of queueing animations. */
  animate: boolean;
  onMove?: (orig: Key, dest: Key) => void;
  /** Square highlight classes (used for hints). */
  highlights?: Map<Key, string>;
  /** No move sounds, e.g. while previewing positions. */
  silent?: boolean;
  /** Changing this puts the pieces back to `fen`, e.g. after a move that was taken back. */
  sync?: number;
}

const ANIM_MS = 180;

/**
 * Thin wrapper over chessground. The instance is created once and only
 * updated through `api.set()`; it is never remounted on a move.
 */
export function Chessboard(props: ChessboardProps) {
  const el = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  // Latest callback without re-running effects.
  const onMove = useRef(props.onMove);
  onMove.current = props.onMove;
  const fen = useRef(props.fen);
  fen.current = props.fen;

  useEffect(() => {
    if (!el.current) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    api.current = Chessground(el.current, {
      fen: props.fen,
      orientation: props.orientation,
      coordinates: true,
      animation: { enabled: !reduce, duration: ANIM_MS },
      highlight: { lastMove: true, check: true },
      draggable: { showGhost: true },
      drawable: {
        enabled: true,
        visible: true,
        // Merged into chessground's defaults.
        brushes: {
          pmBest: { key: 'pmBest', color: '#3cc9a8', opacity: 0.85, lineWidth: 11 },
          pmLine: { key: 'pmLine', color: '#5cc2f2', opacity: 0.8, lineWidth: 10 },
          pmHint: { key: 'pmHint', color: '#f2a65a', opacity: 0.9, lineWidth: 10 },
        } as unknown as DrawBrushes,
      },
      movable: {
        free: false,
        showDests: true,
        events: { after: (o, d) => onMove.current?.(o, castlingDest(fen.current, o, d)) },
      },
      premovable: { enabled: false },
    });
    return () => {
      api.current?.destroy();
      api.current = null;
    };
    // Created once on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applied = useRef(props.fen);
  const shown = useRef({ fen: props.fen, silent: props.silent });
  useEffect(() => {
    const before = shown.current;
    shown.current = { fen: props.fen, silent: props.silent };
    if (before.fen === props.fen || before.silent || props.silent || !props.animate || !usePrefs.getState().sound) return;
    const sound = soundFor(before.fen, props.fen, props.lastMove);
    if (sound) playSound(sound, usePrefs.getState().memeSounds);
  }, [props.fen, props.silent, props.animate, props.lastMove]);

  useEffect(() => {
    const cg = api.current;
    if (!cg) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const config: Config = {
      fen: props.fen,
      orientation: props.orientation,
      turnColor: props.turnColor,
      lastMove: props.lastMove,
      check: props.check ?? false,
      animation: { enabled: props.animate && !reduce, duration: ANIM_MS },
      movable: props.dests
        ? { color: props.movableColor ?? props.turnColor, dests: withRookCastling(props.fen, props.dests) }
        : { color: undefined, dests: new Map() },
      highlight: { custom: props.highlights ?? new Map() },
    };
    if (applied.current !== props.fen) {
      // A square picked in another position means nothing here.
      cg.state.selected = undefined;
      applied.current = props.fen;
    } else {
      // Same position: keep the arrows the user drew.
      config.drawable = { shapes: cg.state.drawable.shapes };
    }
    // Interrupt any running animation so a burst of updates never queues.
    if (!props.animate) cg.state.animation.current = undefined;
    cg.set(config);
    cg.setAutoShapes(props.shapes ?? []);
  }, [
    props.fen,
    props.orientation,
    props.turnColor,
    props.lastMove,
    props.check,
    props.dests,
    props.movableColor,
    props.shapes,
    props.animate,
    props.highlights,
    props.sync,
  ]);

  return <div ref={el} className="cg-wrap" />;
}
