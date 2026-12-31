import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import { useAccount } from '../../store/account';
import { useLadder } from '../../store/ladder';
import { useReplay, type Frame } from '../../hooks/useReplay';
import { useMoveFeedback } from '../../hooks/useMoveFeedback';
import { useAdvanceKey } from '../../hooks/useAdvanceKey';
import { inCheck, legalDests, playFromTo, turnOf, uciLineToSan } from '../../lib/chessutil';
import { loadClock, saveClock } from '../../lib/ladder/local';
import { COMPLETION_POINTS, MISTAKE_MS, clockText, playerMoves, speedBonus, type Rung } from '../../lib/ladder/score';
import type { LadderPuzzle } from '../../lib/ladder/types';
import { Chessboard } from '../Chessboard';
import { LabelIcon, badgeSvg } from '../labels';
import { RETRY, StepButtons, StepHint } from '../train/StepButtons';
import { TriedLine, triedLine, triedShapes } from '../train/TriedLine';
import { CARD, PRIMARY, SECONDARY } from '../train/shared';
import { Pips, Unsaved } from './LadderPage';

/** setup: the opponent's first move. wrong and reply: the board is briefly closed. */
type Phase = 'setup' | 'solve' | 'wrong' | 'reply' | 'solved' | 'revealed';

const STEP_MS = 500;
const squares = (uci: string): Key[] => [uci.slice(0, 2) as Key, uci.slice(2, 4) as Key];

export function LadderPlay({ puzzle, rungs }: { puzzle: LadderPuzzle; rungs: Rung[] }) {
  const user = useAccount((s) => s.user?.id ?? '');
  const finish = useLadder((s) => s.finish);
  const next = useLadder((s) => s.next);
  const again = useLadder((s) => s.replay);
  const stop = useLadder((s) => s.stop);
  const flush = useLadder((s) => s.flush);
  const result = useLadder((s) => s.results.get(puzzle.id));
  const pending = useLadder((s) => s.pending.length);
  const error = useLadder((s) => s.error);

  const steps = useMemo(() => uciLineToSan(puzzle.fen, puzzle.moves), [puzzle]);
  const color = turnOf(steps[0]!.after);
  /** Finished before: played again for practice, its first result stays. */
  const [practice] = useState(() => result !== undefined);
  const [saved] = useState(() => (practice ? { timeMs: 0, mistakes: 0 } : loadClock(user, puzzle.id)));
  const [phase, setPhase] = useState<Phase>('setup');
  /** Index in `steps` of the move to find. */
  const [step, setStep] = useState(1);
  const [fen, setFen] = useState(puzzle.fen);
  const [lastMove, setLastMove] = useState<Key[] | undefined>();
  const [badge, setBadge] = useState<{ sq: Key; svg: string } | null>(null);
  const [tried, setTried] = useState<{ san: string; right: boolean } | null>(null);
  const [mistakes, setMistakes] = useState(saved.mistakes);
  const [timeMs, setTimeMs] = useState(saved.timeMs);

  const timers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms));
  const clear = () => {
    for (const t of timers.current) clearTimeout(t);
    timers.current = [];
  };

  const show = (k: number) => {
    setFen(steps[k]!.after);
    setLastMove(squares(steps[k]!.uci));
  };

  useEffect(() => {
    later(() => {
      show(0);
      setPhase('solve');
    }, STEP_MS);
    return clear;
    // Runs once: the component is keyed by puzzle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The clock runs from the first position to solve until the puzzle is finished.
  const finished = phase === 'solved' || phase === 'revealed';
  const running = phase !== 'setup' && !finished;
  const clock = useRef({ base: saved.timeMs, since: null as number | null, mistakes: saved.mistakes, over: false });
  const elapsed = () => clock.current.base + (clock.current.since === null ? 0 : performance.now() - clock.current.since);
  useEffect(() => {
    if (!running) return;
    const c = clock.current;
    c.since = performance.now();
    const tick = () => {
      const ms = elapsed();
      setTimeMs(ms);
      // The finished puzzle's clock was cleared with its result.
      if (!c.over && !practice) saveClock(user, { puzzleId: puzzle.id, timeMs: Math.round(ms), mistakes: c.mistakes });
    };
    const id = window.setInterval(tick, 250);
    return () => {
      clearInterval(id);
      tick();
      c.base = elapsed();
      c.since = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  function end(solved: boolean) {
    clock.current.over = true;
    const time = elapsed();
    setTimeMs(time);
    if (!practice) finish({ solved, timeMs: time, mistakes: clock.current.mistakes });
    setPhase(solved ? 'solved' : 'revealed');
  }

  function onMove(orig: Key, dest: Key) {
    if (finished) {
      replay.tryMove(orig, dest);
      return;
    }
    if (phase !== 'solve') return;
    const want = steps[step]!;
    const promotion = want.uci.startsWith(orig + dest) ? want.uci[4] : undefined;
    const mv = playFromTo(want.fenBefore, orig, dest, promotion);
    if (!mv) return;
    setFen(mv.after);
    setLastMove([orig, dest]);
    // Any mate is as good as the listed one.
    const mate = new Chess(mv.after).isCheckmate();
    const right = mv.uci === want.uci || mate;
    setTried({ san: mv.san, right });
    if (!right) {
      clock.current.mistakes++;
      setMistakes(clock.current.mistakes);
      setBadge({ sq: dest, svg: badgeSvg('blunder') });
      setPhase('wrong');
      later(() => {
        setBadge(null);
        show(step - 1);
        setPhase('solve');
      }, 700);
      return;
    }
    setBadge({ sq: dest, svg: badgeSvg('best') });
    if (mate || step >= steps.length - 1) {
      end(true);
      return;
    }
    setPhase('reply');
    later(() => {
      setBadge(null);
      show(step + 1);
      setStep(step + 2);
      setPhase('solve');
    }, STEP_MS);
  }

  function reveal() {
    clear();
    setBadge(null);
    end(false);
    show(step - 1);
    for (let k = step; k < steps.length; k++) later(() => show(k), STEP_MS * (k - step + 1));
  }

  // The opponent's first move onwards; a different mate than the listed one ends it instead.
  const other = phase === 'solved' && !steps.some((s) => s.after === fen);
  const frames = useMemo<Frame[]>(() => {
    const all: Frame[] = [{ fen: puzzle.fen }, ...steps.map((s) => ({ fen: s.after, lastMove: squares(s.uci) }))];
    return other ? [...all.slice(0, step + 1), { fen, lastMove }] : all;
  }, [puzzle, steps, other, step, fen, lastMove]);
  const replay = useReplay(frames, finished, fen, clear);
  const { branch } = replay;
  useAdvanceKey(next, finished && !branch);
  const verdict = useMoveFeedback(branch && triedLine(branch));
  const shown = replay.frame?.fen ?? fen;

  const dests = useMemo(() => (finished || phase === 'solve' ? legalDests(shown) : undefined), [finished, phase, shown]);
  const shapes = useMemo<DrawShape[]>(() => {
    if (branch) return triedShapes(branch, verdict);
    return badge && (!replay.frame || replay.at === replay.last) ? [{ orig: badge.sq, customSvg: { html: badge.svg } }] : [];
  }, [branch, verdict, badge, replay.frame, replay.at, replay.last]);
  const check = useMemo(() => inCheck(shown), [shown]);

  const index = rungs.findIndex((r) => r.puzzles.some((p) => p.id === puzzle.id));
  const rung = rungs[index]!;
  const number = rung.puzzles.findIndex((p) => p.id === puzzle.id) + 1;
  const total = rungs.reduce((n, r) => n + r.points, 0);
  const rungDone = finished && !practice && rung.done === rung.puzzles.length;
  const top = rungDone && index === rungs.length - 1;
  const count = playerMoves(puzzle);
  const bonus = speedBonus(puzzle, timeMs, mistakes);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-4 sm:py-6">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight">Rung {rung.number}</h1>
          <p className="text-xs text-ink-400">
            Puzzle{' '}
            <span className="font-mono tabular">
              {number} / {rung.puzzles.length}
            </span>
            {' · '}
            <span className="font-mono text-ink-100 tabular">{total.toLocaleString()}</span> points
          </p>
        </div>
        <button type="button" onClick={stop} className={SECONDARY}>
          {finished ? 'Overview' : 'Leave'}
        </button>
      </div>
      <div className="mt-2">
        <Pips rung={rung} current={puzzle.id} />
      </div>

      <div className="mt-3 flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="mx-auto w-full max-w-[max(280px,calc(100svh-230px))] lg:mx-0 lg:max-w-[min(600px,calc(100svh-150px))] lg:flex-1">
          <div className="board-square overflow-hidden rounded-[3px] shadow-[0_6px_30px_rgba(0,0,0,0.45)]">
            <Chessboard
              fen={shown}
              orientation={color}
              turnColor={turnOf(shown)}
              lastMove={replay.frame ? replay.frame.lastMove : lastMove}
              check={check}
              dests={dests}
              movableColor={finished ? 'both' : color}
              shapes={shapes}
              animate
              onMove={onMove}
            />
          </div>
        </div>

        <div className={`${CARD} w-full lg:w-80 lg:shrink-0`}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-mono text-3xl text-ink-100 tabular" role="timer" aria-label="Time">
              {clockText((!practice && result?.timeMs) || timeMs)}
            </span>
            {!finished && (
              <span className="text-sm text-ink-400">
                {practice ? (
                  'Practice'
                ) : (
                  <>
                    <span className="font-mono text-ink-100 tabular">{COMPLETION_POINTS + bonus}</span> pts if solved now
                  </>
                )}
              </span>
            )}
          </div>
          {mistakes > 0 && (
            <p className="text-xs text-ink-400">
              <span className="font-mono tabular">+{(mistakes * MISTAKE_MS) / 1000}s</span> for {mistakes} wrong{' '}
              {mistakes === 1 ? 'move' : 'moves'}
            </p>
          )}

          <h2 className="mt-3 text-lg font-medium">{color === 'white' ? 'White' : 'Black'} to play</h2>
          <p className="text-sm text-ink-400">
            {count === 1 ? 'Find the best move' : `Find ${count} moves`} · rated{' '}
            <span className="font-mono tabular">{puzzle.rating}</span>
          </p>

          <div aria-live="polite">
            {tried && !finished && (
              <p key={`${mistakes}-${tried.san}`} className="enter mt-3 flex items-center gap-2 text-sm text-ink-100">
                <LabelIcon label={tried.right ? 'best' : 'blunder'} />
                <span>
                  <span className="font-mono tabular">{tried.san}</span>
                  {!tried.right ? ' isn’t it. Try again.' : ' is right. Keep going.'}
                </span>
              </p>
            )}
            {branch && <TriedLine replay={replay} branch={branch} verdict={verdict} />}
            {finished && result && !branch && (
              <div className="enter mt-3 text-sm text-ink-100">
                <p className="flex items-center gap-2">
                  <LabelIcon label={phase === 'solved' ? 'best' : 'blunder'} title={phase === 'solved' ? 'Solved' : 'Not solved'} />
                  {practice ? (
                    <span>
                      {phase === 'solved' ? 'Solved. ' : 'Solution shown. '}Your score stays{' '}
                      <span className="font-mono tabular">{result.points}</span>
                    </span>
                  ) : result.solved ? (
                    <span>
                      <span className="font-mono tabular">+{result.points}</span> points: {COMPLETION_POINTS} for solving,{' '}
                      {result.points - COMPLETION_POINTS} for speed
                    </span>
                  ) : (
                    <span>Solution shown, no points</span>
                  )}
                </p>
                <p className="mt-1.5 break-words text-ink-400">
                  Solution:{' '}
                  <span className="font-mono text-ink-100 tabular">
                    {steps
                      .slice(1)
                      .map((s) => s.san)
                      .join(' ')}
                  </span>
                </p>
                {rungDone && (
                  <p className="mt-3">
                    {top ? 'That was the last rung. ' : `Rung ${rung.number} done. `}
                    <span className="font-mono tabular">{rung.points.toLocaleString()}</span> points on it.
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {finished ? (
              <>
                <button type="button" onClick={next} className={PRIMARY} autoFocus>
                  {top ? 'Finish' : rungDone ? `Rung ${rung.number + 1}` : 'Next'}
                </button>
                <button type="button" onClick={() => again(puzzle)} className={RETRY}>
                  Retry
                </button>
                <StepButtons replay={replay} />
              </>
            ) : (
              <button type="button" onClick={reveal} disabled={phase === 'setup'} className={SECONDARY}>
                {practice ? 'Show solution' : 'Show solution (no points)'}
              </button>
            )}
          </div>
          {finished && <StepHint replay={replay} />}
          {pending > 0 && error && <Unsaved count={pending} onRetry={() => void flush()} />}
        </div>
      </div>
    </div>
  );
}
