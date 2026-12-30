import { useEffect, useMemo, useRef, useState } from 'react';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import { inCheck, legalDests, playFromTo, turnOf } from '../../lib/chessutil';
import { BETTER, EXAMPLE, MATE, exampleFen } from '../../lib/tutorial/game';
import { Chessboard } from '../Chessboard';
import { Icon } from '../icons';
import { LABEL_META, LabelIcon, badgeSvg } from '../labels';

const LAST = EXAMPLE.length;
const squares = (uci: string): Key[] => [uci.slice(0, 2) as Key, uci.slice(2, 4) as Key];
const BLUNDER_SHAPES: DrawShape[] = [
  { orig: BETTER.from, dest: BETTER.to, brush: 'pmBest' },
  { orig: squares(EXAMPLE[LAST - 1]!.uci)[1]!, customSvg: { html: badgeSvg('blunder') } },
];
const NO_SHAPES: DrawShape[] = [];

function Frame({ children }: { children: React.ReactNode }) {
  return <div className="board-square overflow-hidden rounded-[3px]">{children}</div>;
}

/** A game to step through, ending on a blunder marked the way a review marks it. */
export function StepBoard() {
  const [index, setIndex] = useState(LAST - 2);
  const step = (d: number) => setIndex((i) => Math.max(0, Math.min(LAST, i + d)));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      step(e.key === 'ArrowLeft' ? -1 : 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const fen = exampleFen(index);
  const last = EXAMPLE[index - 1];
  const lastMove = useMemo(() => (last ? squares(last.uci) : undefined), [last]);
  const atEnd = index === LAST;
  const btn =
    'grid h-9 flex-1 place-items-center rounded-md bg-ink-800 text-ink-100 hover:bg-ink-700 disabled:opacity-30 pointer-coarse:h-11';
  return (
    <div>
      <Frame>
        <Chessboard
          fen={fen}
          orientation="white"
          turnColor={turnOf(fen)}
          lastMove={lastMove}
          shapes={atEnd ? BLUNDER_SHAPES : NO_SHAPES}
          animate
        />
      </Frame>
      <div className="mt-2 flex gap-1">
        <button type="button" className={btn} onClick={() => step(-1)} disabled={index === 0} aria-label="Previous move">
          <Icon name="prev" />
        </button>
        <button type="button" className={btn} onClick={() => step(1)} disabled={atEnd} aria-label="Next move">
          <Icon name="next" />
        </button>
      </div>
      <p className="mt-2 flex min-h-10 items-start gap-2 text-sm text-ink-300" aria-live="polite">
        {atEnd ? (
          <>
            <LabelIcon label="blunder" />
            <span>
              <span className="font-mono text-ink-100">3…Nf6</span>{' '}
              <span style={{ color: LABEL_META.blunder.color }}>is a blunder.</span> The arrow shows the better move.
            </span>
          </>
        ) : (
          'Try it: step forward to see Black’s mistake.'
        )}
      </p>
    </div>
  );
}

/** The same position, for the reader to solve. */
export function SolveBoard() {
  const start = exampleFen(LAST);
  const [fen, setFen] = useState(start);
  const [lastMove, setLastMove] = useState<Key[]>(() => squares(EXAMPLE[LAST - 1]!.uci));
  const [tried, setTried] = useState<{ san: string; sq: Key; right: boolean } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function onMove(orig: Key, dest: Key) {
    const mv = playFromTo(start, orig, dest);
    if (!mv) return;
    const right = mv.uci === MATE;
    setFen(mv.after);
    setLastMove([orig, dest]);
    setTried({ san: mv.san, sq: dest, right });
    if (right) return;
    timer.current = window.setTimeout(() => {
      setFen(start);
      setLastMove(squares(EXAMPLE[LAST - 1]!.uci));
    }, 900);
  }

  const dests = useMemo(() => (fen === start ? legalDests(start) : undefined), [fen, start]);
  const shapes = useMemo<DrawShape[]>(
    () => (tried && fen !== start ? [{ orig: tried.sq, customSvg: { html: badgeSvg(tried.right ? 'best' : 'blunder') } }] : NO_SHAPES),
    [tried, fen, start],
  );
  const check = useMemo(() => inCheck(fen), [fen]);
  return (
    <div>
      <Frame>
        <Chessboard
          fen={fen}
          orientation="white"
          turnColor={turnOf(fen)}
          lastMove={lastMove}
          check={check}
          dests={dests}
          movableColor="white"
          shapes={shapes}
          animate
          onMove={onMove}
        />
      </Frame>
      <p className="mt-2 flex min-h-10 items-start gap-2 text-sm text-ink-300" aria-live="polite">
        {tried ? (
          <>
            <LabelIcon label={tried.right ? 'best' : 'blunder'} />
            <span>
              <span className="font-mono text-ink-100">{tried.san}</span>
              {tried.right ? ' is checkmate. That’s all there is to it.' : ' isn’t it. Try again.'}
            </span>
          </>
        ) : (
          'Your turn: White can win at once. Drag a piece, or tap it and then its square.'
        )}
      </p>
    </div>
  );
}
