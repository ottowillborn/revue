import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import { useTrain } from '../../store/train';
import { useReplay, type Frame } from '../../hooks/useReplay';
import { useMoveFeedback } from '../../hooks/useMoveFeedback';
import { useAdvanceKey } from '../../hooks/useAdvanceKey';
import { inCheck, legalDests, playFromTo, uciLineToSan } from '../../lib/chessutil';
import { whyWrong } from '../../lib/review/feedback';
import { isAccepted, isAsGood, mayBeAsGood } from '../../lib/train/extract';
import { dueItems, dueText } from '../../lib/train/schedule';
import { THEME_TEXT, themeOf } from '../../lib/train/themes';
import type { TrainItem, TrainMove } from '../../lib/train/types';
import { Chessboard } from '../Chessboard';
import { LABEL_META, LabelIcon, badgeSvg } from '../labels';
import { RETRY, StepButtons, StepHint } from './StepButtons';
import { NextUp } from './NextUp';
import { TriedLine, triedLine, triedShapes } from './TriedLine';
import { CARD, FINISHED, PLAY, PLAY_BOARD, PLAY_CARD, PRIMARY, focusQuietly, SECONDARY, gameLine, moveNo } from './shared';

/** checking: the engine decides whether a move that isn't the listed one is as good. */
type Phase = 'intro' | 'solve' | 'checking' | 'wrong' | 'solved' | 'revealed';

const STEP_MS = 550;
/** A move still unchecked after this counts as wrong. */
const CHECK_MS = 8000;

const orient = (item: TrainItem) => (item.side === 'w' ? 'white' : 'black');
const turnColor = (fen: string) => (fen.split(' ')[1] === 'b' ? 'black' : 'white');
const lineText = (line: TrainMove[]) => line.map((m) => m.san).join(' ');

function Solve({ item, last, again, onNext, onRetry }: { item: TrainItem; last: boolean; again: boolean; onNext: () => void; onRetry: () => void }) {
  const answer = useTrain((s) => s.answer);
  const opening = item.kind === 'opening';
  const [phase, setPhase] = useState<Phase>(opening && item.setup?.length ? 'intro' : 'solve');
  const [fen, setFen] = useState(opening && item.setup?.length ? item.startFen! : item.fen);
  const startMove = useMemo(() => {
    const u = item.prev?.uci ?? item.setup?.[item.setup.length - 1]?.uci;
    return u ? [u.slice(0, 2) as Key, u.slice(2, 4) as Key] : undefined;
  }, [item]);
  const [lastMove, setLastMove] = useState<Key[] | undefined>(opening && item.setup?.length ? undefined : startMove);
  const [badge, setBadge] = useState<{ sq: Key; svg: string } | null>(null);
  const [arrow, setArrow] = useState<TrainMove | null>(null);
  const [tried, setTried] = useState<{ san: string; uci: string } | null>(null);
  const [failed, setFailed] = useState(false);
  /** The accepted move, once found. */
  const [found, setFound] = useState<string | null>(null);
  const timers = useRef<number[]>([]);

  const clear = () => {
    for (const t of timers.current) clearTimeout(t);
    timers.current = [];
  };
  useEffect(() => clear, []);

  /** Plays `moves` from `from` one at a time, then calls `done`. */
  const play = useCallback((from: string, moves: TrainMove[], delay: number, done?: () => void) => {
    const steps = uciLineToSan(from, moves.map((m) => m.uci));
    steps.forEach((s, k) => {
      timers.current.push(
        window.setTimeout(() => {
          setFen(s.after);
          setLastMove([s.uci.slice(0, 2) as Key, s.uci.slice(2, 4) as Key]);
        }, delay * (k + 1)),
      );
    });
    timers.current.push(window.setTimeout(() => done?.(), delay * (steps.length + 1) - delay / 2));
  }, []);

  const skipIntro = useCallback(() => {
    clear();
    setFen(item.fen);
    setLastMove(startMove);
    setPhase('solve');
  }, [item, startMove]);

  // Opening drill: replay the game's moves up to the position.
  useEffect(() => {
    if (phase !== 'intro') return;
    const setup = item.setup ?? [];
    play(item.startFen!, setup, Math.max(120, Math.min(400, 3000 / setup.length)), skipIntro);
    return clear;
    // Runs once per item.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const followUp = (from: string, moves: TrainMove[]) => play(from, moves, STEP_MS);

  function onMove(orig: Key, dest: Key) {
    if (finished) {
      replay.tryMove(orig, dest);
      return;
    }
    if (phase !== 'solve' && phase !== 'wrong') return;
    clear();
    const promo = item.accept.find((a) => a.length === 5 && a.startsWith(orig + dest))?.[4] ?? 'q';
    const mv = playFromTo(item.fen, orig, dest, promo);
    if (!mv) return;
    setFen(mv.after);
    setLastMove([orig, dest]);
    setBadge(null);
    setTried({ san: mv.san, uci: mv.uci });
    if (isAccepted(item, mv)) {
      right(mv.uci);
      if (mv.uci === item.line[0]?.uci) followUp(mv.after, item.line.slice(1, 3));
    } else if (mayBeAsGood(item, mv.uci)) setPhase('checking');
    else wrong(mv.uci);
  }

  function right(uci: string) {
    if (!failed) answer(true);
    setPhase('solved');
    setFound(uci);
    setBadge({ sq: uci.slice(2, 4) as Key, svg: badgeSvg(opening && item.reason === 'left-book' && uci !== item.best.uci ? 'book' : 'best') });
  }

  function wrong(uci: string) {
    if (!failed) answer(false);
    setFailed(true);
    setPhase('wrong');
    setBadge({ sq: uci.slice(2, 4) as Key, svg: badgeSvg('blunder') });
    timers.current.push(
      window.setTimeout(() => {
        setFen(item.fen);
        setLastMove(startMove);
        setBadge(null);
      }, 900),
    );
  }

  function reveal() {
    clear();
    if (!failed) answer(false);
    setFailed(true);
    setPhase('revealed');
    setFen(item.fen);
    setLastMove(startMove);
    setBadge(null);
    setArrow(item.best);
    timers.current.push(
      window.setTimeout(() => {
        setArrow(null);
        const line = item.line[0]?.uci === item.best.uci ? item.line.slice(0, 3) : [item.best];
        followUp(item.fen, line);
      }, 700),
    );
  }

  const finished = phase === 'solved' || phase === 'revealed';

  // The moves up to the puzzle (openings), then the answer and its line.
  const { frames, answerAt } = useMemo(() => {
    const frame = (s: { after: string; uci: string }): Frame => ({ fen: s.after, lastMove: [s.uci.slice(0, 2) as Key, s.uci.slice(2, 4) as Key] });
    const before: Frame[] =
      item.startFen && item.setup?.length
        ? [{ fen: item.startFen }, ...uciLineToSan(item.startFen, item.setup.map((m) => m.uci)).map(frame)]
        : [{ fen: item.fen, lastMove: startMove }];
    const first = found ?? item.best.uci;
    const line = item.line[0]?.uci === first ? item.line.map((m) => m.uci) : [first];
    return { frames: [...before, ...uciLineToSan(item.fen, line).map(frame)], answerAt: before.length };
  }, [item, startMove, found]);
  const replay = useReplay(frames, finished, fen, () => {
    clear();
    setArrow(null);
  });
  useAdvanceKey(onNext, finished && !replay.branch);
  const shown = replay.frame?.fen ?? fen;
  const { branch } = replay;
  // While solving, a wrong try is explained; afterwards, every move tried.
  const verdict = useMoveFeedback(
    branch ? triedLine(branch) : (phase === 'wrong' || phase === 'checking') && tried ? { startFen: item.fen, ucis: [tried.uci] } : null,
    finished ? null : item.fen,
  );
  useEffect(() => {
    if (phase !== 'checking' || !tried || !verdict) return;
    if (verdict.status === 'checking') {
      const t = window.setTimeout(() => wrong(tried.uci), CHECK_MS);
      return () => clearTimeout(t);
    }
    if (verdict.status === 'ready' && isAsGood(item, verdict.feedback)) right(tried.uci);
    else wrong(tried.uci);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, tried, verdict]);

  const from = finished ? shown : phase === 'intro' || phase === 'checking' ? null : item.fen;
  const dests = useMemo(() => (from ? legalDests(from) : undefined), [from]);
  const shapes = useMemo<DrawShape[]>(() => {
    if (branch) return triedShapes(branch, verdict);
    const out: DrawShape[] = [];
    if (arrow) out.push({ orig: arrow.uci.slice(0, 2) as Key, dest: arrow.uci.slice(2, 4) as Key, brush: 'pmBest' });
    if (badge && (replay.frame ? replay.at === answerAt : fen !== item.fen)) out.push({ orig: badge.sq, customSvg: { html: badge.svg } });
    return out;
  }, [branch, verdict, arrow, badge, fen, item.fen, replay.frame, replay.at, answerAt]);
  const check = useMemo(() => inCheck(shown), [shown]);

  const prompt =
    phase === 'intro'
      ? 'Replaying your opening…'
      : opening && item.reason === 'left-book'
        ? 'Find the book move'
        : 'Find the best move';
  const toMove = item.side === 'w' ? 'White' : 'Black';
  const meta = LABEL_META[item.label];

  return (
    <div className={PLAY}>
      <div className={PLAY_BOARD}>
        <div className="board-square overflow-hidden rounded-[3px] shadow-[0_6px_30px_rgba(0,0,0,0.45)]">
          <Chessboard
            fen={shown}
            orientation={orient(item)}
            turnColor={turnColor(shown)}
            lastMove={replay.frame ? replay.frame.lastMove : lastMove}
            check={check}
            dests={dests}
            movableColor={finished ? 'both' : orient(item)}
            shapes={shapes}
            animate
            onMove={onMove}
          />
        </div>
      </div>

      <div className={PLAY_CARD}>
        <p className="text-xs text-ink-400">
          {opening && item.meta.family ? `${item.meta.family} · ` : ''}
          {gameLine(item)}
        </p>
        <h2 className={`mt-1 text-lg font-medium ${finished ? 'max-lg:hidden' : ''}`}>{prompt}</h2>
        <p className={`text-sm text-ink-400 ${finished ? 'max-lg:hidden' : ''}`}>
          {toMove} to move · move <span className="font-mono tabular">{Math.ceil(item.ply / 2)}</span>
        </p>

        <div aria-live="polite">
        {phase === 'checking' && (
          <p className="enter mt-3 text-sm text-ink-300">
            Checking <span className="font-mono text-ink-100 tabular">{tried?.san}</span>…
          </p>
        )}
        {phase === 'wrong' && (
          <div key={tried?.uci} className="enter mt-3 text-sm">
            <p className="flex items-center gap-2 text-ink-100">
              <LabelIcon label="blunder" title="Wrong" />
              <span>
                <span className="font-mono tabular">{tried?.san}</span> isn’t it. Try again.
              </span>
            </p>
            {/* Two lines are held for the reason so the button doesn't move. */}
            <p className="mt-1.5 min-h-10 text-ink-300">
              {verdict?.status === 'ready' ? whyWrong(verdict.feedback) : verdict?.status === 'checking' ? 'Checking why…' : null}
            </p>
          </div>
        )}
        {branch && <TriedLine replay={replay} branch={branch} verdict={verdict} />}
        {phase === 'solved' && !branch && (
          <p className="enter mt-3 flex items-center gap-2 text-sm text-ink-100">
            <LabelIcon label={opening && item.reason === 'left-book' && tried?.uci !== item.best.uci ? 'book' : 'best'} title="Right" />
            <span>
              <span className="font-mono tabular">{tried?.san}</span> {item.accept.includes(tried?.uci ?? '') || tried?.san.endsWith('#') ? 'is right' : 'is just as good'}
              {failed || again ? '.' : ' — first try.'}
            </span>
          </p>
        )}
        {phase === 'revealed' && !branch && (
          <p className="enter mt-3 flex items-center gap-2 text-sm text-ink-100">
            <LabelIcon label="best" title="Solution" />
            <span>
              Solution: <span className="font-mono tabular">{item.best.san}</span>
            </span>
          </p>
        )}

        </div>

        {finished && !branch && (
          <dl className="enter mt-3 space-y-1.5 text-sm">
            <div className="flex items-center gap-2">
              <dt className="text-ink-400">In the game</dt>
              <dd className="flex items-center gap-1.5">
                <LabelIcon label={item.label} size={16} />
                <span className="font-mono tabular text-ink-100">{item.played.san}</span>
                <span className="text-xs" style={{ color: meta.color }}>
                  {meta.name}
                </span>
              </dd>
            </div>
            {item.line.length > 1 && (
              <div className="flex gap-2">
                <dt className="shrink-0 text-ink-400">Best line</dt>
                <dd className="min-w-0 break-words font-mono text-ink-100 tabular">{lineText(item.line)}</dd>
              </div>
            )}
          </dl>
        )}

        <div className={`flex flex-wrap gap-2 ${finished ? FINISHED : 'mt-4'}`}>
          {phase === 'intro' && (
            <button type="button" onClick={skipIntro} className={SECONDARY}>
              Skip
            </button>
          )}
          {(phase === 'solve' || phase === 'checking' || phase === 'wrong') && (
            <button type="button" onClick={reveal} className={SECONDARY}>
              Show solution
            </button>
          )}
          {finished && (
            <>
              <button type="button" onClick={onNext} className={PRIMARY} ref={focusQuietly}>
                {last ? 'Finish' : 'Next'}
              </button>
              <button type="button" onClick={onRetry} className={RETRY}>
                Retry
              </button>
              <StepButtons replay={replay} />
            </>
          )}
        </div>
        {finished && <StepHint replay={replay} />}
      </div>
    </div>
  );
}

function Summary() {
  const session = useTrain((s) => s.session)!;
  const items = useTrain((s) => s.items);
  const end = useTrain((s) => s.end);
  const start = useTrain((s) => s.start);
  const right = session.results.filter(Boolean).length;
  const byId = new Map(items.map((i) => [i.id, i]));
  const more = dueItems(
    items.filter((i) => i.username === byId.get(session.ids[0]!)?.username && (!session.theme || themeOf(i) === session.theme)),
    Date.now(),
    session.kind,
  ).length;
  useAdvanceKey(end, true);
  return (
    <div className={`${CARD} enter mt-3 max-w-xl`}>
      <h2 className="text-lg font-medium">Session complete</h2>
      <p className="mt-0.5 text-sm text-ink-400">
        <span className="font-mono text-ink-100 tabular">
          {right} / {session.ids.length}
        </span>{' '}
        right first time.
      </p>
      <ul className="mt-3 space-y-1.5">
        {session.ids.map((id, k) => {
          const it = byId.get(id);
          if (!it) return null;
          return (
            <li key={id} className="flex items-center gap-2 text-sm">
              <LabelIcon label={session.results[k] ? 'best' : 'blunder'} size={16} title={session.results[k] ? 'Right' : 'Missed'} />
              <span className="font-mono text-ink-100 tabular">
                {moveNo(it)}
                {it.best.san}
              </span>
              <span className="min-w-0 flex-1 truncate text-xs text-ink-400">{gameLine(it)}</span>
              <span className="shrink-0 text-xs text-ink-300">{dueText(it.srs, Date.now())}</span>
            </li>
          );
        })}
      </ul>
      <NextUp />
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={end} className={PRIMARY} ref={focusQuietly}>
          Back to Train
        </button>
        {more > 0 && (
          <button type="button" onClick={() => start(session.kind, { theme: session.theme })} className={SECONDARY}>
            Another session
          </button>
        )}
      </div>
    </div>
  );
}

export function TrainSession() {
  const session = useTrain((s) => s.session)!;
  const items = useTrain((s) => s.items);
  const next = useTrain((s) => s.next);
  const end = useTrain((s) => s.end);
  const done = session.index >= session.ids.length;
  /** Times the current item was started over; only its first answer counts. */
  const [round, setRound] = useState(0);
  const item = done ? undefined : items.find((i) => i.id === session.ids[session.index]);

  useEffect(() => {
    if (!done && !item) next();
  }, [done, item, next]);

  const answered = session.results.filter((r) => r !== null).length;
  return (
    <div className="enter-fade mx-auto w-full max-w-5xl px-4 py-4 sm:py-6">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight">{session.theme ? THEME_TEXT[session.theme].title : session.kind === 'puzzle' ? 'Puzzles' : 'Opening slips'}</h1>
          <p className="text-xs text-ink-400">
            <span className="font-mono tabular" aria-label="Progress">
              {Math.min(session.index + 1, session.ids.length)} / {session.ids.length}
            </span>
            {answered > 0 && (
              <>
                {' · '}
                <span className="font-mono tabular">{session.results.filter(Boolean).length}</span> right
              </>
            )}
          </p>
        </div>
        {!done && (
          <button type="button" onClick={end} className={SECONDARY}>
            End
          </button>
        )}
      </div>
      <div className="mt-2 flex gap-1" aria-hidden>
        {session.ids.map((id, k) => (
          <span
            key={id}
            className={`h-1 flex-1 rounded-full transition-colors duration-200 ${k === session.index && session.results[k] === null ? 'bg-ink-600' : 'bg-ink-800'}`}
            style={
              session.results[k] === null ? undefined : { background: LABEL_META[session.results[k] ? 'best' : 'blunder'].color }
            }
          />
        ))}
      </div>
      {done ? <Summary /> : item ? <Solve
          key={`${session.index}:${item.id}:${round}`}
          item={item}
          last={session.index === session.ids.length - 1}
          again={round > 0}
          onNext={() => {
            setRound(0);
            next();
          }}
          onRetry={() => setRound((r) => r + 1)}
        /> : null}
    </div>
  );
}
