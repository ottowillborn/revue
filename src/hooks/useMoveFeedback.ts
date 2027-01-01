import { useEffect, useMemo, useRef, useState } from 'react';
import { getLiveEngine } from '../engine/instance';
import type { PositionEval } from '../engine/types';
import { lineGame, tryFeedback, type MoveFeedback } from '../lib/review/feedback';
import { useAnalysis } from '../store/analysis';
import { useReview } from '../store/review';

/** A tried line; feedback is about its last move. */
export interface Tried {
  startFen: string;
  ucis: readonly string[];
}

export type FeedbackState = { status: 'checking' } | { status: 'failed' } | { status: 'ready'; feedback: MoveFeedback };

const SHORT_MS = 700;
const CHECKING: FeedbackState = { status: 'checking' };

/**
 * The engine's verdict on the last move of `tried` (null = nothing to check).
 * `ahead` is a position to evaluate before anything is tried in it, so the first verdict comes sooner;
 * with it, checks are kept short: someone is waiting to hear whether the move is right.
 */
export function useMoveFeedback(tried: Tried | null, ahead: string | null = null): FeedbackState | null {
  const { depth, movetimeMs: full } = useAnalysis((s) => s.settings);
  const movetimeMs = ahead ? Math.min(full, SHORT_MS) : full;
  const book = useReview((s) => s.book);
  const evals = useRef(new Map<string, PositionEval>());
  const key = tried?.ucis.length ? `${tried.startFen}|${tried.ucis.join(' ')}` : null;
  // `key` stands for all of `tried`.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const line = useMemo(() => (key && tried ? lineGame(tried.startFen, tried.ucis) : null), [key]);
  const [result, setResult] = useState<{ key: string; state: FeedbackState } | null>(null);

  useEffect(() => {
    const ply = line?.plies.at(-1);
    if (!ply && !ahead) return;
    let alive = true;
    const at = (fen: string) => `${depth}|${movetimeMs}|${fen}`;
    const evaluate = async (fen: string) => {
      const known = evals.current.get(at(fen));
      if (known) return known;
      const ev = await getLiveEngine().analyze(fen, { depth, movetimeMs, multiPv: 2 }, () => {});
      if (ev) evals.current.set(at(fen), ev);
      return ev;
    };
    if (!line || !ply) void evaluate(ahead!);
    else void (async () => {
      const before = await evaluate(ply.before);
      if (!alive) return;
      const after = before && (await evaluate(ply.after));
      if (!alive) return;
      const prev = line.plies.at(-2);
      const state: FeedbackState =
        before && after
          ? { status: 'ready', feedback: tryFeedback(line, before, after, book, prev && evals.current.get(at(prev.before))) }
          : { status: 'failed' };
      if (alive) setResult({ key: line.key, state });
    })();
    return () => {
      alive = false;
      getLiveEngine().cancel();
    };
  }, [line, ahead, depth, movetimeMs, book]);

  if (!line) return null;
  return result?.key === line.key ? result.state : CHECKING;
}
