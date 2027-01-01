import { useEffect, useMemo, useRef, useState } from 'react';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import { MILESTONES, ago } from '../../lib/feed/feed';
import { legalDests, playFromTo, turnOf, uciLineToSan } from '../../lib/chessutil';
import { isAccepted, isAsGood, mayBeAsGood } from '../../lib/train/extract';
import { useMoveFeedback } from '../../hooks/useMoveFeedback';
import { useReplay, type Frame } from '../../hooks/useReplay';
import { useFeed, type FeedCard as Card } from '../../store/feed';
import { LabelIcon, badgeSvg } from '../labels';
import { PlayBoard } from '../train/PlayBoard';
import { StepButtons } from '../train/StepButtons';
import { TriedLine, triedLine, triedShapes } from '../train/TriedLine';
import { PRIMARY, SECONDARY } from '../train/shared';

/** wait: not reached yet. reply: the other side moves. checking: the engine decides whether another move is as good. */
type Phase = 'wait' | 'solve' | 'reply' | 'checking' | 'solved' | 'missed';

const STEP_MS = 450;
/** A solved card moves on by itself after this, unless the screen is touched; a milestone stays a little longer. */
const NEXT_MS = 1100;
const MILESTONE_MS = 2000;
/** A move still unchecked after this counts as wrong. */
const CHECK_MS = 8000;

const squares = (uci: string): Key[] => [uci.slice(0, 2) as Key, uci.slice(2, 4) as Key];

/** Both kinds of card as the same puzzle. */
function puzzleOf(card: Card) {
  if (card.kind === 'lichess') {
    // The first move is the opponent's, and sets the puzzle up.
    const steps = uciLineToSan(card.puzzle.fen, card.puzzle.moves);
    return { fen: card.puzzle.fen, before: undefined, steps, first: 1, last: steps.length - 1, color: turnOf(steps[0]!.after) };
  }
  const { item } = card;
  const line = item.line[0]?.uci === item.best.uci ? item.line.slice(0, 3) : [item.best];
  // Only the first move is asked for; the rest shows the point of it.
  return {
    fen: item.fen,
    before: item.prev && squares(item.prev.uci),
    steps: uciLineToSan(item.fen, line.map((m) => m.uci)),
    first: 0,
    last: 0,
    color: item.side === 'w' ? ('white' as const) : ('black' as const),
  };
}

export function FeedCard({ card, active, onNext }: { card: Card; active: boolean; onNext: () => void }) {
  const answer = useFeed((s) => s.answer);
  const combo = useFeed((s) => s.progress.combo);
  const puzzle = useMemo(() => puzzleOf(card), [card]);
  const { steps, first, last, color } = puzzle;
  const item = card.kind === 'own' ? card.item : null;

  // Scrolled back to: shown as it ended.
  const [earlier] = useState(() => useFeed.getState().results[card.key]);
  const [phase, setPhase] = useState<Phase>(earlier === undefined ? 'wait' : earlier ? 'solved' : 'missed');
  const [step, setStep] = useState(first);
  const [fen, setFen] = useState(earlier === undefined ? puzzle.fen : steps.at(-1)!.after);
  const [lastMove, setLastMove] = useState<Key[] | undefined>(earlier === undefined ? puzzle.before : squares(steps.at(-1)!.uci));
  const [badge, setBadge] = useState<{ sq: Key; svg: string } | null>(null);
  const [tried, setTried] = useState<{ san: string; uci: string; after: string } | null>(null);
  /** Moving on by itself, after this long. */
  const [leaving, setLeaving] = useState<number | null>(null);

  const timers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms));
  const clear = () => {
    for (const t of timers.current) clearTimeout(t);
    timers.current = [];
  };
  useEffect(() => clear, []);

  /** The position after `k` moves of the puzzle. */
  const show = (k: number) => {
    setFen(k ? steps[k - 1]!.after : puzzle.fen);
    setLastMove(k ? squares(steps[k - 1]!.uci) : puzzle.before);
  };

  // Starts when the card is reached, so the set-up move is seen.
  useEffect(() => {
    if (!active || phase !== 'wait') return;
    const t = window.setTimeout(() => {
      if (first) show(first);
      setPhase('solve');
    }, first ? STEP_MS : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, phase]);

  const finished = phase === 'solved' || phase === 'missed';

  function right(sq: Key) {
    setBadge({ sq, svg: badgeSvg('best') });
    setPhase('solved');
    answer(card.key, true);
    setLeaving(MILESTONES.has(useFeed.getState().progress.combo) ? MILESTONE_MS : NEXT_MS);
  }

  /** One try each: the answer then plays out. */
  function miss(from: number, delay: number) {
    answer(card.key, false);
    setPhase('missed');
    later(() => {
      setBadge(null);
      show(from);
      for (let k = from; k < steps.length; k++) later(() => show(k + 1), STEP_MS * (k - from + 1));
    }, delay);
  }

  function wrong(sq: Key) {
    setBadge({ sq, svg: badgeSvg('blunder') });
    miss(step, 800);
  }

  function onMove(orig: Key, dest: Key, promotion?: string) {
    if (finished) {
      replay.tryMove(orig, dest, promotion);
      return;
    }
    if (phase !== 'solve') return;
    const want = steps[step]!;
    const mv = playFromTo(want.fenBefore, orig, dest, promotion);
    if (!mv) return;
    setFen(mv.after);
    setLastMove([orig, dest]);
    setTried(mv);
    // Any mate is as good as the listed one.
    const mate = mv.san.endsWith('#');
    if (item) {
      if (isAccepted(item, mv)) right(dest);
      else if (mayBeAsGood(item, mv.uci)) setPhase('checking');
      else wrong(dest);
      return;
    }
    if (!mate && mv.uci !== want.uci) return wrong(dest);
    if (mate || step >= last) return right(dest);
    setBadge({ sq: dest, svg: badgeSvg('best') });
    setPhase('reply');
    later(() => {
      setBadge(null);
      show(step + 2);
      setStep(step + 2);
      setPhase('solve');
    }, STEP_MS);
  }

  const frames = useMemo<Frame[]>(() => {
    const all: Frame[] = [{ fen: puzzle.fen, lastMove: puzzle.before }, ...steps.map((s) => ({ fen: s.after, lastMove: squares(s.uci) }))];
    // Solved with another move than the listed one.
    const other = phase === 'solved' && tried && !steps.some((s) => s.after === tried.after);
    return other ? [...all.slice(0, step + 1), { fen: tried.after, lastMove: squares(tried.uci) }] : all;
  }, [puzzle, steps, phase, tried, step]);
  const replay = useReplay(frames, finished && active, fen, () => {
    clear();
    setBadge(null);
  });
  const { branch } = replay;

  const verdict = useMoveFeedback(
    !active ? null : branch ? triedLine(branch) : phase === 'checking' && tried ? { startFen: puzzle.fen, ucis: [tried.uci] } : null,
    active && item && !finished ? item.fen : null,
  );
  useEffect(() => {
    if (phase !== 'checking' || !tried || !item || !verdict) return;
    const sq = tried.uci.slice(2, 4) as Key;
    if (verdict.status === 'checking') {
      const t = window.setTimeout(() => wrong(sq), CHECK_MS);
      return () => clearTimeout(t);
    }
    if (verdict.status === 'ready' && isAsGood(item, verdict.feedback)) right(sq);
    else wrong(sq);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, tried, verdict]);

  // Touching anything means the player wants to look.
  const go = useRef(onNext);
  go.current = onNext;
  useEffect(() => {
    if (leaving === null) return;
    if (!active) return setLeaving(null);
    const stay = () => setLeaving(null);
    const t = window.setTimeout(() => {
      setLeaving(null);
      go.current();
    }, leaving);
    const events = ['pointerdown', 'keydown'] as const;
    for (const e of events) window.addEventListener(e, stay);
    return () => {
      clearTimeout(t);
      for (const e of events) window.removeEventListener(e, stay);
    };
  }, [leaving, active]);

  const shown = replay.frame?.fen ?? fen;
  const dests = useMemo(() => (active && (finished || phase === 'solve') ? legalDests(shown) : undefined), [active, finished, phase, shown]);
  const shapes = useMemo<DrawShape[]>(() => {
    if (branch) return triedShapes(branch, verdict);
    return badge && !replay.frame ? [{ orig: badge.sq, customSvg: { html: badge.svg } }] : [];
  }, [branch, verdict, badge, replay.frame]);

  const when = item && ago(item.meta.date, Date.now());
  const milestone = phase === 'solved' && earlier === undefined && MILESTONES.has(combo);
  const solution = steps
    .slice(first)
    .map((s) => s.san)
    .join(' ');
  return (
    <>
      <PlayBoard
        className={`feed-board ${phase === 'solved' ? 'feed-solved' : phase === 'missed' ? 'feed-missed' : ''}`}
        fen={shown}
        orientation={color}
        lastMove={replay.frame ? replay.frame.lastMove : lastMove}
        dests={dests}
        movableColor={finished ? 'both' : color}
        shapes={shapes}
        onMove={onMove}
      />
      <div className="feed-text">
        <p className="truncate text-xs text-ink-400">
          {card.kind === 'own' ? (
            <span className="text-ember">
              From your game vs {card.item.meta.opponent}
              {when && `, ${when}`}
            </span>
          ) : (
            <>
              {card.tough && <span className="text-ember">Tough one · </span>}
              Rated <span className="font-mono tabular">{card.puzzle.rating}</span>
            </>
          )}
        </p>
        <div aria-live="polite" className="min-h-0 flex-1 overflow-y-auto">
          {branch ? (
            <TriedLine replay={replay} branch={branch} verdict={verdict} />
          ) : !finished ? (
            <>
              <h2 className="mt-0.5 text-lg font-medium">{color === 'white' ? 'White' : 'Black'} to play</h2>
              <p className="text-sm text-ink-400">
                {phase === 'checking' ? `Checking ${tried?.san}…` : item ? 'You got this one wrong. Find the better move.' : step > first ? 'Right. Keep going.' : 'Find the best move.'}
              </p>
            </>
          ) : (
            <div className="enter mt-1 text-sm">
              <p className="flex items-center gap-2 text-base font-medium text-ink-100">
                <LabelIcon label={phase === 'solved' ? 'best' : 'blunder'} title="" />
                {milestone ? <span className="feed-pop text-ember">{combo} in a row!</span> : phase === 'solved' ? 'Solved' : 'Missed'}
              </p>
              <p className="mt-1 break-words text-ink-400">
                <span className="font-mono text-ink-100 tabular">{solution}</span>
                {item && (
                  <>
                    {' · '}you played <span className="font-mono tabular">{item.played.san}</span>
                  </>
                )}
              </p>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 pt-2">
          <button type="button" onClick={onNext} className={`relative overflow-hidden ${finished ? PRIMARY : SECONDARY}`}>
            {leaving !== null && <span aria-hidden className="feed-wait absolute inset-0 bg-white/25" style={{ animationDuration: `${leaving}ms` }} />}
            <span className="relative">{finished ? 'Next' : 'Skip'}</span>
          </button>
          {finished ? (
            <StepButtons replay={replay} />
          ) : (
            <button type="button" disabled={phase !== 'solve'} onClick={() => miss(step, 0)} className={SECONDARY}>
              Show solution
            </button>
          )}
        </div>
        <p className="pt-1.5 text-xs text-ink-400">
          <span className="pointer-fine:hidden">Swipe up for the next one</span>
          <span className="hidden pointer-fine:inline">Scroll, ↓ or Space for the next one{finished && ' · ← → to step'}</span>
        </p>
      </div>
    </>
  );
}
