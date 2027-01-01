import { useEffect } from 'react';
import { create } from 'zustand';
import { getLiveEngine } from '../engine/instance';
import type { PositionEval } from '../engine/types';
import { useAnalysis } from '../store/analysis';

export interface LiveEval {
  fen: string | null;
  ev: PositionEval | null;
  final: boolean;
  /** The engine gave no result at all. */
  failed?: boolean;
}

/** The one live evaluation (explore positions). Read it anywhere with useLiveResult. */
const useLiveStore = create<LiveEval>(() => ({ fen: null, ev: null, final: false }));

/** Latest live result for `fen`, or nothing if it belongs to another position. */
export function useLiveResult(fen: string | null): { ev: PositionEval | null; final: boolean; failed?: boolean } {
  const s = useLiveStore();
  return fen && s.fen === fen ? { ev: s.ev, final: s.final, failed: s.failed } : { ev: null, final: false };
}

/**
 * Drives the live engine for `fen` (null = idle). Call from one place only
 * (the board); superseded requests are dropped by the engine wrapper.
 */
export function useLiveEval(fen: string | null): { ev: PositionEval | null; final: boolean } {
  const settings = useAnalysis((s) => s.settings);

  useEffect(() => {
    if (!fen) return;
    let alive = true;
    useLiveStore.setState({ fen, ev: null, final: false, failed: false });
    void getLiveEngine().analyze(
      fen,
      { depth: Math.max(settings.depth, 18), movetimeMs: Math.max(settings.movetimeMs, 2500), multiPv: 2 },
      (ev, final) => {
        if (alive) useLiveStore.setState({ fen, ev, final });
      },
    ).then((ev) => {
      // `alive`: not superseded, so the engine itself failed.
      if (alive && !ev) useLiveStore.setState({ final: true, failed: !useLiveStore.getState().ev });
    });
    return () => {
      alive = false;
    };
  }, [fen, settings.depth, settings.movetimeMs]);

  useEffect(() => {
    if (!fen) {
      getLiveEngine().cancel();
      useLiveStore.setState({ fen: null, ev: null, final: false, failed: false });
    }
  }, [fen]);

  return useLiveResult(fen);
}
