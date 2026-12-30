import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useGame } from '../store/game';
import { useAnalysis } from '../store/analysis';
import { useReview } from '../store/review';
import { lineFen, useUi, type Sideline } from '../store/ui';
import { useLiveResult } from '../hooks/useLiveEval';
import { formatScore } from '../engine/score';
import { useDisplayed } from '../hooks/useDisplayed';
import { defaultExplainer, type Explanation } from '../lib/review/explain';
import { uciLineToSan } from '../lib/chessutil';
import { LABEL_META, LabelIcon } from './labels';
import { SPRING } from './motion';
import { Icon } from './icons';
import type { Label } from '../lib/review/config';

const VERDICT: Record<Label, string> = {
  brilliant: 'is brilliant',
  great: 'is a great find',
  best: 'is the engine’s choice',
  excellent: 'is excellent',
  good: 'is good',
  book: 'is a book move',
  forced: 'is forced',
  inaccuracy: 'is an inaccuracy',
  mistake: 'is a mistake',
  miss: 'is a missed chance',
  blunder: 'is a blunder',
};

const pct = (x: number) => `${Math.round(x)}%`;

/** "Debrief": what happened on this move and why, with a playable line. */
export function CoachPanel() {
  const game = useGame((s) => s.game)!;
  const review = useReview((s) => s.review);
  const evals = useAnalysis((s) => s.evals);
  const line = useUi((s) => s.sideline);
  const animateOk = useGame((s) => s.animate);
  const d = useDisplayed();
  const [explanation, setExplanation] = useState<Explanation | null>(null);

  const i = d.gameIndex;
  const ply = d.ply;
  const move = d.move;
  const before = i !== null && i > 0 ? evals[i - 1] : undefined;
  const after = i !== null ? evals[i] : undefined;

  useEffect(() => {
    if (!ply || !move || !before || !after) {
      setExplanation(null);
      return;
    }
    let alive = true;
    const r = defaultExplainer.explain({ ply, review: move, before, after, opening: review?.opening });
    if (r instanceof Promise) void r.then((e) => alive && setExplanation(e));
    else setExplanation(r);
    return () => {
      alive = false;
    };
  }, [ply, move, before, after, review?.opening]);

  const key = line ? 'line' : `ply-${i}-${move ? 'r' : 'p'}`;

  return (
    <section className="relative min-h-[6.5rem] overflow-hidden wide:min-h-[8.5rem] rounded-xl bg-ink-900 p-3.5" aria-live="polite" aria-label="Debrief">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={key}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          // While keys auto-repeat, swap instantly instead of stacking transitions.
          transition={animateOk ? SPRING : { duration: 0 }}
        >
          {line ? (
            <LineView line={line} />
          ) : i === 0 || !ply ? (
            <StartView />
          ) : !move ? (
            <p className="text-sm text-ink-300">
              <span className="font-mono">{ply.moveNumber}{ply.color === 'w' ? '.' : '…'} {ply.san}</span> — analyzing…
            </p>
          ) : (
            <>
              <div className="flex items-center gap-2.5">
                <LabelIcon label={move.label} size={26} />
                <h2 className="text-base font-semibold leading-tight">
                  <span className="font-mono">
                    {ply.moveNumber}
                    {ply.color === 'w' ? '.' : '…'} {ply.san}
                  </span>{' '}
                  <span style={{ color: LABEL_META[move.label].color }}>{VERDICT[move.label]}</span>
                </h2>
              </div>
              {explanation && <p className="mt-2 text-sm leading-relaxed text-ink-100">{explanation.text}</p>}
              <p className="mt-1.5 text-xs text-ink-400 tabular">
                {ply.color === 'w' ? game.white : game.black}: win chance {pct(move.winBefore)} → {pct(move.winAfter)}
              </p>
              {explanation?.line && explanation.line.length > 0 && explanation.lineFrom && (
                <PlayableLine
                  fromFen={explanation.lineFrom}
                  baseIndex={explanation.lineFrom === ply.before ? i! - 1 : i!}
                  moves={explanation.line.slice(0, 8)}
                  title={explanation.lineFrom === ply.before ? `Instead of ${ply.san}` : `After ${ply.san}`}
                />
              )}
            </>
          )}
        </motion.div>
      </AnimatePresence>
    </section>
  );
}

function StartView() {
  const review = useReview((s) => s.review);
  const status = useAnalysis((s) => s.status);
  return (
    <div className="text-sm text-ink-300">
      <h2 className="text-base font-semibold text-ink-100">Starting position</h2>
      <p className="mt-1.5">
        Step with <kbd className="rounded bg-ink-700 px-1">→</kbd>, or press <kbd className="rounded bg-ink-700 px-1">K</kbd> to jump
        to the next key moment. <kbd className="rounded bg-ink-700 px-1">?</kbd> lists all shortcuts.
      </p>
      {review?.opening && <p className="mt-1.5 text-ink-400">Opening: {review.opening.name}</p>}
      {status === 'running' && <p className="mt-1.5 text-ink-400">The engine is still working; labels fill in as it goes.</p>}
    </div>
  );
}

function PlayableLine({ fromFen, baseIndex, moves, title }: { fromFen: string; baseIndex: number; moves: { san: string; uci: string }[]; title: string }) {
  const startLine = useUi((s) => s.startLine);
  const full = uciLineToSan(fromFen, moves.map((m) => m.uci));
  const open = (cursor: number) =>
    startLine({ baseIndex, startFen: fromFen, moves: full.map(({ san, uci, after }) => ({ san, uci, after })), source: 'engine', title }, cursor);
  const parts = fromFen.split(' ');
  let num = Number(parts[5]);
  let white = parts[1] === 'w';
  return (
    <div className="mt-2.5">
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => open(1)}
          className="mr-1 flex items-center gap-1 rounded-md bg-ink-700 px-2 py-1 text-xs pointer-coarse:px-3 pointer-coarse:py-2 font-medium text-ink-100 hover:bg-ink-600"
          title="Step through this line on the board"
        >
          <Icon name="play" className="h-3 w-3" /> Play line
        </button>
        {full.map((m, k) => {
          const label = white ? `${num}.${m.san}` : k === 0 ? `${num}…${m.san}` : m.san;
          if (!white) num++;
          white = !white;
          return (
            <button
              key={k}
              type="button"
              onClick={() => open(k + 1)}
              className="hidden rounded px-1.5 py-0.5 font-mono text-xs text-ink-300 hover:bg-ink-800 hover:text-ink-100 wide:inline-block"
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Takes the line as a prop: while exiting it must not re-read a now-null store value. */
function LineView({ line: snapshot }: { line: Sideline }) {
  const live = useUi((s) => s.sideline);
  const line = live ?? snapshot;
  const setCursor = useUi((s) => s.setLineCursor);
  const exitLine = useUi((s) => s.exitLine);
  const parts = line.startFen.split(' ');
  let num = Number(parts[5]);
  let white = parts[1] === 'w';
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">
          {line.source === 'explore' ? 'Exploring' : 'Engine line'} <span className="font-normal text-ink-400">· {line.title}</span>
        </h2>
        <button
          type="button"
          onClick={exitLine}
          className="flex items-center gap-1 rounded-md bg-ember px-2.5 py-1 text-xs pointer-coarse:py-2 font-semibold text-ink-950 hover:opacity-90"
        >
          <Icon name="back" className="h-3.5 w-3.5" /> Back to game
        </button>
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {line.moves.map((m, k) => {
          const label = white ? `${num}.${m.san}` : k === 0 ? `${num}…${m.san}` : m.san;
          if (!white) num++;
          white = !white;
          return (
            <button
              key={k}
              type="button"
              onClick={() => setCursor(k + 1)}
              className={`rounded px-1.5 py-0.5 font-mono text-xs pointer-coarse:px-2.5 pointer-coarse:py-2 ${k + 1 === line.cursor ? 'bg-ink-600 text-ink-100' : 'text-ink-300 hover:bg-ink-800'}`}
            >
              {label}
            </button>
          );
        })}
        {line.moves.length === 0 && <span className="text-xs text-ink-400">Drag a piece to try a move.</span>}
      </div>
      <LiveReadout fen={lineFen(line)} />
      <p className="mt-2 text-xs text-ink-400">Drag any piece to branch · ← → to step · Esc to return</p>
    </div>
  );
}

/** Live engine verdict for the side-line position. */
function LiveReadout({ fen }: { fen: string }) {
  const { ev, final } = useLiveResult(fen);
  if (!ev) return <p className="mt-2 text-xs text-ink-400">Engine thinking…</p>;
  if (ev.terminal) {
    return <p className="mt-2 text-sm">{ev.terminal === 'checkmate' ? 'Checkmate.' : 'Draw.'}</p>;
  }
  const best = ev.lines[0] ? uciLineToSan(fen, ev.lines[0].pv.slice(0, 5)) : [];
  return (
    <p className="mt-2 text-sm text-ink-300">
      <span className="font-mono font-semibold text-ink-100">{formatScore(ev.score)}</span>
      <span className="ml-2 text-xs text-ink-400 tabular">
        depth {ev.depth}
        {final ? '' : '…'}
      </span>
      {best.length > 0 && <span className="ml-2 font-mono text-xs text-ink-400">{best.map((m) => m.san).join(' ')}</span>}
    </p>
  );
}
