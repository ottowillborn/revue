import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useGame } from '../store/game';
import { useAnalysis } from '../store/analysis';
import { useReview } from '../store/review';
import { lineFen, useUi, type Sideline } from '../store/ui';
import { useLiveResult } from '../hooks/useLiveEval';
import { formatScore } from '../engine/score';
import { explained } from '../store/explained';
import { useDisplayed } from '../hooks/useDisplayed';
import type { Explanation } from '../lib/review/explain';
import { useShortcuts } from '../store/shortcuts';
import { uciLineToSan } from '../lib/chessutil';
import { HARD_MEANS, HardTag, LABEL_META, LabelIcon, VERDICT } from './labels';
import { SPRING } from './motion';
import { Icon } from './icons';

const pct = (x: number) => `${Math.round(x)}%`;

/** "Debrief": what happened on this move and why, with a playable line. */
export function CoachPanel() {
  const game = useGame((s) => s.game)!;
  const review = useReview((s) => s.review);
  const line = useUi((s) => s.sideline);
  const animateOk = useGame((s) => s.animate);
  const d = useDisplayed();
  // Kept here so they stay as you left them from move to move.
  const [details, setDetails] = useState(false);
  const [meaning, setMeaning] = useState(false);

  const i = d.gameIndex;
  const ply = d.ply;
  const move = d.move;
  const explanation = useMemo(() => (review && i ? explained(game, review, i - 1) : null), [review, game, i]);

  // Hovering the graph runs through many moves: swap them in place.
  const key = line ? 'line' : d.previewing ? 'preview' : `ply-${i}-${move ? 'r' : 'p'}`;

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
                  <button
                    type="button"
                    onClick={() => setMeaning((m) => !m)}
                    aria-expanded={meaning}
                    title={LABEL_META[move.label].means}
                    className="underline decoration-dotted decoration-1 underline-offset-4 pointer-coarse:py-1.5"
                    style={{ color: LABEL_META[move.label].color }}
                  >
                    {VERDICT[move.label]}
                  </button>
                </h2>
              </div>
              {move.hard && (
                <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-400">
                  <HardTag /> {HARD_MEANS}
                </p>
              )}
              {meaning && (
                <p className="mt-1.5 text-xs text-ink-400">
                  {LABEL_META[move.label].name}: {LABEL_META[move.label].means}
                </p>
              )}
              {explanation && (
                <Reason
                  explanation={explanation}
                  baseIndex={explanation.lineFrom === ply.before ? i! - 1 : i!}
                  title={explanation.lineFrom === ply.before ? (move.playedBest ? 'the engine’s choice' : `Instead of ${ply.san}`) : `After ${ply.san}`}
                  shows={explanation.lineFrom === ply.before ? 'better' : 'punish'}
                  bestLine={move.playedBest ? [] : move.bestLine}
                  beforeFen={ply.before}
                  beforeIndex={i! - 1}
                  played={ply.san}
                  playedBest={move.playedBest}
                />
              )}
              <button
                type="button"
                onClick={() => setDetails((o) => !o)}
                aria-expanded={details}
                className="mt-2 text-xs text-ink-400 underline-offset-4 hover:text-ink-100 hover:underline pointer-coarse:py-2.5"
              >
                {details ? 'Hide details' : 'Details'}
              </button>
              {details && (
                <div className="mt-1 space-y-1.5 text-xs text-ink-400">
                  <p className="tabular">
                    {ply.color === 'w' ? game.white : game.black}: win chance {pct(move.winBefore)} → {pct(move.winAfter)}
                  </p>
                  {explanation?.lineFrom === ply.after && explanation.line && (
                    <LineMoves label={`After ${ply.san}`} fromFen={ply.after} baseIndex={i!} moves={explanation.line.slice(0, 8)} title={`After ${ply.san}`} shows="punish" />
                  )}
                  {move.bestLine.length > 0 && (
                    <LineMoves label="Best line" fromFen={ply.before} baseIndex={i! - 1} moves={move.bestLine.slice(0, 8)} title={move.playedBest ? 'the engine’s choice' : `Instead of ${ply.san}`} shows="better" />
                  )}
                </div>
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
      <p className="mt-1.5 pointer-fine:hidden">Step through with the buttons under the board, or pick a key moment.</p>
      <p className="mt-1.5 hidden pointer-fine:block">
        Step with <kbd className="rounded bg-ink-700 px-1">→</kbd>, or press <kbd className="rounded bg-ink-700 px-1">K</kbd> to jump
        to the next key moment. <kbd className="rounded bg-ink-700 px-1">?</kbd> lists all shortcuts.
      </p>
      {review?.opening && <p className="mt-1.5 text-ink-400">Opening: {review.opening.name}</p>}
      {status === 'running' && <p className="mt-1.5 text-ink-400">The engine is still working; each label appears once it’s final.</p>}
    </div>
  );
}

type Moves = { san: string; uci: string }[];

function openLine(o: { fromFen: string; baseIndex: number; moves: Moves; title: string; shows: 'punish' | 'better'; note?: string }, cursor: number) {
  const full = uciLineToSan(o.fromFen, o.moves.map((m) => m.uci));
  useUi.getState().startLine(
    {
      baseIndex: o.baseIndex,
      startFen: o.fromFen,
      moves: full.map(({ san, uci, after }) => ({ san, uci, after })),
      source: 'engine',
      title: o.title,
      shows: o.shows,
      note: o.note,
    },
    cursor,
  );
}

/** What went wrong, what was better, one thing to remember, and buttons that show both on the board. */
function Reason(props: {
  explanation: Explanation;
  baseIndex: number;
  title: string;
  shows: 'punish' | 'better';
  bestLine: Moves;
  beforeFen: string;
  beforeIndex: number;
  played: string;
  playedBest: boolean;
}) {
  const { explanation: e, baseIndex, title, shows, bestLine, beforeFen, beforeIndex, played, playedBest } = props;
  const play = (o: Parameters<typeof openLine>[0]) => {
    openLine(o, 0);
    useShortcuts.getState().playLine();
  };
  const btn =
    'flex items-center gap-1 rounded-md bg-ink-700 px-2 py-1 text-xs pointer-coarse:px-3 pointer-coarse:py-2 font-medium text-ink-100 hover:bg-ink-600';
  const better = e.better ? `${e.better.san} was better${e.better.does ? `: it ${e.better.does}` : ''}.` : null;
  return (
    <>
      <p className="mt-2 text-sm leading-relaxed text-ink-100">{e.text}</p>
      {better && <p className="mt-1 text-sm leading-relaxed text-ink-300">{better}</p>}
      {e.takeaway && (
        <p className="mt-2 flex gap-1.5 text-sm leading-relaxed text-ink-300">
          <Icon name="bulb" className="mt-1 h-3.5 w-3.5 shrink-0 text-ember" />
          <span>{e.takeaway}</span>
        </p>
      )}
      <div className="mt-2.5 flex flex-wrap gap-1.5 empty:hidden">
        {e.line && e.line.length > 0 && e.lineFrom && (
          <button
            type="button"
            className={btn}
            onClick={() => play({ fromFen: e.lineFrom!, baseIndex, moves: e.line!.slice(0, e.plies ?? 6), title, shows, note: e.text })}
          >
            <Icon name="play" className="h-3 w-3" /> {shows === 'punish' ? 'Show what happens' : playedBest ? 'Show how it goes on' : 'Show the better line'}
          </button>
        )}
        {shows === 'punish' && better && bestLine.length > 0 && (
          <button
            type="button"
            className={btn}
            onClick={() =>
              play({ fromFen: beforeFen, baseIndex: beforeIndex, moves: bestLine.slice(0, 5), title: `Instead of ${played}`, shows: 'better', note: better })
            }
          >
            <Icon name="play" className="h-3 w-3" /> Show the better move
          </button>
        )}
      </div>
    </>
  );
}

/** A line's moves as buttons that open it on the board. */
function LineMoves({ label, ...o }: { label: string; fromFen: string; baseIndex: number; moves: Moves; title: string; shows: 'punish' | 'better' }) {
  const parts = o.fromFen.split(' ');
  let num = Number(parts[5]);
  let white = parts[1] === 'w';
  return (
    <div className="flex flex-wrap items-center gap-x-0.5">
      <span className="mr-1">{label}</span>
      {o.moves.map((m, k) => {
        const text = white ? `${num}.${m.san}` : k === 0 ? `${num}…${m.san}` : m.san;
        if (!white) num++;
        white = !white;
        return (
          <button
            key={k}
            type="button"
            onClick={() => openLine(o, k + 1)}
            className="rounded px-1 py-0.5 font-mono text-ink-300 hover:bg-ink-800 hover:text-ink-100 pointer-coarse:px-2 pointer-coarse:py-2"
          >
            {text}
          </button>
        );
      })}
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
      {line.note && line.source === 'engine' && <p className="mt-2 text-sm leading-relaxed text-ink-100">{line.note}</p>}
      <div className="mt-2 flex flex-wrap gap-1">
        {line.moves.map((m, k) => {
          const label = white ? `${num}.${m.san}` : k === 0 ? `${num}…${m.san}` : m.san;
          if (!white) num++;
          white = !white;
          return (
            <button
              key={k}
              type="button"
              onClick={() => {
                useShortcuts.getState().stopAutoplay();
                setCursor(k + 1);
              }}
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
  const { ev, final, failed } = useLiveResult(fen);
  if (failed) return <p className="mt-2 text-xs text-ink-400">The engine could not evaluate this position.</p>;
  if (!ev) return <p className="mt-2 text-xs text-ink-400">Engine thinking…</p>;
  if (ev.terminal) {
    return <p className="mt-2 text-sm">{ev.terminal === 'checkmate' ? 'Checkmate.' : 'Draw.'}</p>;
  }
  const best = ev.lines[0] ? uciLineToSan(fen, ev.lines[0].pv.slice(0, 5)) : [];
  return (
    // Not announced at every depth.
    <p className="mt-2 text-sm text-ink-300" aria-live={final ? undefined : 'off'}>
      <span className="font-mono font-semibold text-ink-100">{formatScore(ev.score)}</span>
      <span className="ml-2 text-xs text-ink-400 tabular">
        depth {ev.depth}
        {final ? '' : '…'}
      </span>
      {best.length > 0 && <span className="ml-2 font-mono text-xs text-ink-400">{best.map((m) => m.san).join(' ')}</span>}
    </p>
  );
}
