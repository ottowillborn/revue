import { useEffect, useMemo, useRef, useState } from 'react';
import { getLiveEngine } from '../engine/instance';
import type { PositionEval } from '../engine/types';
import { lineGame, moveFeedback, type MoveFeedback } from '../lib/review/feedback';
import { useAnalysis } from '../store/analysis';
import { useReview } from '../store/review';

/** A tried line; feedback is about its last move. */
export interface Tried {
  startFen: string;
  ucis: readonly string[];
}

export type FeedbackState = { status: 'checking' } | { status: 'failed' } | { status: 'ready'; feedback: MoveFeedback };

const CHECKING: FeedbackState = { status: 'checking' };

/** The engine's verdict on the last move of `tried` (null = nothing to check). */
export function useMoveFeedback(tried: Tried | null): FeedbackState | null {
  const { depth, movetimeMs } = useAnalysis((s) => s.settings);
  const book = useReview((s) => s.book);
  const evals = useRef(new Map<string, PositionEval>());
  const key = tried?.ucis.length ? `${tried.startFen}|${tried.ucis.join(' ')}` : null;
  // `key` stands for all of `tried`.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const line = useMemo(() => (key && tried ? lineGame(tried.startFen, tried.ucis) : null), [key]);
  const [result, setResult] = useState<{ key: string; state: FeedbackState } | null>(null);

  useEffect(() => {
    const ply = line?.plies.at(-1);
    if (!line || !ply) return;
    let alive = true;
    const at = (fen: string) => `${depth}|${movetimeMs}|${fen}`;
    const evaluate = async (fen: string) => {
      const known = evals.current.get(at(fen));
      if (known) return known;
      const ev = await getLiveEngine().analyze(fen, { depth, movetimeMs, multiPv: 2 }, () => {});
      if (ev) evals.current.set(at(fen), ev);
      return ev;
    };
    void (async () => {
      const before = await evaluate(ply.before);
      if (!alive) return;
      const after = before && (await evaluate(ply.after));
      if (!alive) return;
      const prev = line.plies.at(-2);
      const state: FeedbackState =
        before && after
          ? { status: 'ready', feedback: await moveFeedback(line, before, after, book, prev && evals.current.get(at(prev.before))) }
          : { status: 'failed' };
      if (alive) setResult({ key: line.key, state });
    })();
    return () => {
      alive = false;
      getLiveEngine().cancel();
    };
  }, [line, depth, movetimeMs, book]);

  if (!line) return null;
  return result?.key === line.key ? result.state : CHECKING;
}
