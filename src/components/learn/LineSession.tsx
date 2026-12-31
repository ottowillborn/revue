import { useEffect, useMemo, useRef, useState } from 'react';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import { useLearn } from '../../store/learn';
import { useReplay, type Frame } from '../../hooks/useReplay';
import { useMoveFeedback } from '../../hooks/useMoveFeedback';
import { useAdvanceKey } from '../../hooks/useAdvanceKey';
import { inCheck, legalDests, playFromTo, turnOf } from '../../lib/chessutil';
import { isOtherLine, lineId, lineSteps, type BookLine } from '../../lib/learn/lines';
import { Chessboard } from '../Chessboard';
import { LABEL_META, LabelIcon } from '../labels';
import { dueText } from '../../lib/train/schedule';
import { NextUp } from '../train/NextUp';
import { RETRY, StepButtons, StepHint } from '../train/StepButtons';
import { TriedLine, triedLine, triedShapes } from '../train/TriedLine';
import { CARD, PRIMARY, SECONDARY } from '../train/shared';
import { numbered } from './text';

/** How long the app waits before answering, and before a wrong move goes back. */
const REPLY_MS = 450;
const UNDO_MS = 700;

const squares = (uci: string): [Key, Key] => [uci.slice(0, 2) as Key, uci.slice(2, 4) as Key];

/** One line: shown with arrows the first time ("watch"), then played from memory ("recall"). */
function PlayLine({ line, isNew, last }: { line: BookLine; isNew: boolean; last: boolean }) {
  const opening = useLearn((s) => s.opening)!;
  const side = useLearn((s) => s.side);
  const finish = useLearn((s) => s.finish);
  const next = useLearn((s) => s.next);
  const steps = useMemo(() => lineSteps(line), [line]);
  const [mode, setMode] = useState<'watch' | 'recall'>(isNew ? 'watch' : 'recall');
  /** Moves of the line on the board. */
  const [ply, setPly] = useState(0);
  /** A move that isn't the line's, shown until it goes back. */
  const [wrong, setWrong] = useState<{ after: string; uci: string } | null>(null);
  const [note, setNote] = useState<{ san: string; other: boolean } | null>(null);
  const [hint, setHint] = useState(false);
  const [missed, setMissed] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);

  /** The result that counts: the first time through. */
  const counted = useLearn((s) => s.session?.results[s.session.index] ?? null);

  const color = side === 'w' ? 'white' : 'black';
  const done = ply === steps.length;
  const step = steps[ply];
  const mine = !done && ply % 2 === (side === 'w' ? 0 : 1);
  const fen = wrong?.after ?? step?.before ?? steps[steps.length - 1]!.after;
  const lastUci = wrong?.uci ?? steps[ply - 1]?.uci;

  // The app plays the other side.
  useEffect(() => {
    if (done || mine) return;
    timer.current = window.setTimeout(() => setPly((n) => n + 1), REPLY_MS);
    return () => clearTimeout(timer.current);
  }, [ply, mine, done, mode]);

  useEffect(() => {
    if (done && mode === 'recall') finish(!missed);
  }, [done, mode, missed, finish]);

  function onMove(orig: Key, dest: Key) {
    if (done) {
      replay.tryMove(orig, dest);
      return;
    }
    if (!step || !mine || wrong) return;
    const mv = playFromTo(step.before, orig, dest, step.uci[4] ?? 'q');
    if (!mv) return;
    if (mv.san === step.san) {
      setNote(null);
      setHint(false);
      setPly(ply + 1);
      return;
    }
    // A move from another line of the opening is no mistake; this just isn't that line.
    const other = isOtherLine(opening, side, line, ply, mv.san);
    if (!other && mode === 'recall') setMissed(true);
    setNote({ san: mv.san, other });
    setHint(true);
    setWrong({ after: mv.after, uci: mv.uci });
    timer.current = window.setTimeout(() => setWrong(null), UNDO_MS);
  }

  function recall() {
    clearTimeout(timer.current);
    setMode('recall');
    setPly(0);
    setWrong(null);
    setNote(null);
    setHint(false);
    setMissed(false);
  }
  function showMove() {
    setMissed(true);
    setHint(true);
  }

  const advance = mode === 'watch' ? recall : next;
  const frames = useMemo<Frame[]>(() => [{ fen: steps[0]!.before }, ...steps.map((s) => ({ fen: s.after, lastMove: squares(s.uci) }))], [steps]);
  const replay = useReplay(frames, done, fen);
  const { branch } = replay;
  useAdvanceKey(advance, done && !branch);
  const verdict = useMoveFeedback(branch && triedLine(branch));
  const shown = replay.frame?.fen ?? fen;

  const dests = useMemo(() => (done || (mine && !wrong) ? legalDests(shown) : undefined), [done, mine, wrong, shown]);
  const showArrow = mine && !wrong && (mode === 'watch' || hint);
  const shapes = useMemo<DrawShape[]>(() => {
    if (branch) return triedShapes(branch, verdict);
    if (!showArrow || !step) return [];
    const [orig, dest] = squares(step.uci);
    return [{ orig, dest, brush: 'pmBest' }];
  }, [branch, verdict, showArrow, step]);
  const check = useMemo(() => inCheck(shown), [shown]);

  const title = done
    ? mode === 'watch'
      ? 'Now from memory'
      : missed
        ? 'Line finished'
        : 'You know this line'
    : mode === 'watch'
      ? 'Follow the arrows'
      : 'Play it from memory';
  const status = done
    ? mode === 'watch'
      ? 'Play the same moves without the arrows.'
      : counted === false
        ? missed
          ? 'You missed a move, so it comes back tomorrow.'
          : 'No mistakes this time. It still comes back tomorrow.'
        : missed
          ? 'You missed a move. Your first try is the one that counts.'
          : 'No mistakes. It comes back later to keep it fresh.'
    : mine
      ? 'Your move'
      : 'The app answers…';

  return (
    <div className="mt-3 flex flex-col gap-4 lg:flex-row lg:items-start">
      <div className="mx-auto w-full max-w-[max(280px,calc(100svh-230px))] lg:mx-0 lg:max-w-[min(600px,calc(100svh-150px))] lg:flex-1">
        <div className="board-square overflow-hidden rounded-[3px] shadow-[0_6px_30px_rgba(0,0,0,0.45)]">
          <Chessboard
            fen={shown}
            orientation={color}
            turnColor={turnOf(shown)}
            lastMove={replay.frame ? replay.frame.lastMove : lastUci ? squares(lastUci) : undefined}
            check={check}
            dests={dests}
            movableColor={done ? 'both' : color}
            shapes={shapes}
            animate
            onMove={onMove}
          />
        </div>
      </div>

      <div className={`${CARD} w-full lg:w-80 lg:shrink-0`}>
        <p className="text-xs text-ink-400">{line.name || 'Main moves'}</p>
        <div aria-live="polite">
          <h2 className="mt-1 text-lg font-medium">{title}</h2>
          <p className="min-h-10 text-sm text-ink-400">{status}</p>
          {/* Two lines are held for the note so the buttons don't move. */}
          <div className="mt-2 min-h-10 text-sm text-ink-100">
            {note && (
              <p key={`${ply}${note.san}`} className="enter flex items-start gap-2">
                <LabelIcon label={note.other ? 'book' : 'blunder'} title={note.other ? 'Another line' : 'Wrong'} />
                <span>
                  <span className="font-mono tabular">{note.san}</span>{' '}
                  {note.other ? 'is played too, but not in this line.' : 'isn’t the move here.'}
                </span>
              </p>
            )}
          </div>
        </div>
        {/* The whole line is laid out, unseen, so the buttons don't move as it is played. */}
        <div className="grid font-mono text-sm text-ink-300 tabular *:col-start-1 *:row-start-1">
          <p className="invisible" aria-hidden>
            {numbered(line.moves)}
          </p>
          <p aria-label="Moves so far">{numbered(line.moves.slice(0, done ? replay.at : ply))}</p>
        </div>
        {branch && <TriedLine replay={replay} branch={branch} verdict={verdict} />}
        <div className="mt-3 flex flex-wrap gap-2">
          {done ? (
            <>
              <button key={mode} type="button" onClick={advance} className={PRIMARY} autoFocus>
                {mode === 'watch' ? 'Start' : last ? 'Finish' : 'Next line'}
              </button>
              {mode === 'recall' && (
                <button type="button" onClick={recall} className={RETRY}>
                  Retry
                </button>
              )}
              <StepButtons replay={replay} />
            </>
          ) : mode === 'watch' ? (
            <button type="button" onClick={recall} className={SECONDARY}>
              Skip to memory
            </button>
          ) : (
            <button type="button" onClick={showMove} disabled={!mine || hint} className={SECONDARY}>
              Show move
            </button>
          )}
        </div>
        {done && <StepHint replay={replay} />}
      </div>
    </div>
  );
}

function Summary() {
  const session = useLearn((s) => s.session)!;
  const end = useLearn((s) => s.end);
  const progress = useLearn((s) => s.progress);
  const side = useLearn((s) => s.side);
  useAdvanceKey(end, true);
  return (
    <div className={`${CARD} enter mt-3 max-w-xl`}>
      <h2 className="text-lg font-medium">Session complete</h2>
      <p className="mt-0.5 text-sm text-ink-400">
        <span className="font-mono text-ink-100 tabular">
          {session.results.filter(Boolean).length} / {session.lines.length}
        </span>{' '}
        without a mistake.
      </p>
      <ul className="mt-3 space-y-1.5">
        {session.lines.map((l, k) => (
          <li key={l.moves.join(' ')} className="flex items-center gap-2 text-sm">
            <LabelIcon label={session.results[k] ? 'best' : 'blunder'} size={16} title={session.results[k] ? 'Right' : 'Missed'} />
            <span className="min-w-0 flex-1 text-ink-100">{l.name || 'Main moves'}</span>
            {progress[lineId(side, l)] && (
              <span className="shrink-0 text-xs text-ink-300">{dueText(progress[lineId(side, l)]!, Date.now())}</span>
            )}
          </li>
        ))}
      </ul>
      <NextUp />
      <button type="button" onClick={end} className={`${PRIMARY} mt-4`} autoFocus>
        Back to the opening
      </button>
    </div>
  );
}

export function LineSession() {
  const session = useLearn((s) => s.session)!;
  const opening = useLearn((s) => s.opening)!;
  const side = useLearn((s) => s.side);
  const end = useLearn((s) => s.end);
  // As it was when the session began: finishing a line must not change how it is shown.
  const [known] = useState(() => useLearn.getState().progress);
  const line = session.lines[session.index];
  return (
    <div className="enter-fade mx-auto w-full max-w-5xl px-4 py-4 sm:py-6">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold tracking-tight">{opening.name}</h1>
          <p className="text-xs text-ink-400">
            Line{' '}
            <span className="font-mono tabular" aria-label="Progress">
              {Math.min(session.index + 1, session.lines.length)} / {session.lines.length}
            </span>
          </p>
        </div>
        {line && (
          <button type="button" onClick={end} className={SECONDARY}>
            End
          </button>
        )}
      </div>
      <div className="mt-2 flex gap-1" aria-hidden>
        {session.lines.map((l, k) => (
          <span
            key={l.moves.join(' ')}
            className={`h-1 flex-1 rounded-full transition-colors duration-200 ${k === session.index && session.results[k] === null ? 'bg-ink-600' : 'bg-ink-800'}`}
            style={session.results[k] === null ? undefined : { background: LABEL_META[session.results[k] ? 'best' : 'blunder'].color }}
          />
        ))}
      </div>
      {line ? (
        <PlayLine key={session.index} line={line} isNew={!known[lineId(side, line)]} last={session.index === session.lines.length - 1} />
      ) : (
        <Summary />
      )}
    </div>
  );
}
