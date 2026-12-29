import { useEffect, useState } from 'react';
import { getLiveEngine } from '../engine/instance';
import type { PositionEval } from '../engine/types';
import { useAnalysis } from '../store/analysis';

export interface LiveEval {
  ev: PositionEval | null;
  final: boolean;
}

/** Streams a live evaluation for `fen` (null = idle). Superseded requests are dropped. */
export function useLiveEval(fen: string | null): LiveEval {
  const settings = useAnalysis((s) => s.settings);
  const [state, setState] = useState<LiveEval & { fen: string | null }>({ ev: null, final: false, fen: null });

  useEffect(() => {
    if (!fen) return;
    let alive = true;
    void getLiveEngine().analyze(
      fen,
      { depth: Math.max(settings.depth, 18), movetimeMs: Math.max(settings.movetimeMs, 2500), multiPv: 2 },
      (ev, final) => {
        if (alive) setState({ ev, final, fen });
      },
    );
    return () => {
      alive = false;
    };
  }, [fen, settings.depth, settings.movetimeMs]);

  useEffect(() => {
    if (!fen) getLiveEngine().cancel();
  }, [fen]);

  // Never show an evaluation that belongs to a different position.
  return state.fen === fen ? { ev: state.ev, final: state.final } : { ev: null, final: false };
}
