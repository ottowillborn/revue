import { useEffect, useMemo, useRef, useState } from 'react';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import { getLiveEngine } from '../../engine/instance';
import { legalDests, playFromTo } from '../../lib/chessutil';
import { endingOf, mateById, startFen, trickyMove, type Ending, type MateId } from '../../lib/mates/mates';
import { useAdvanceKey } from '../../hooks/useAdvanceKey';
import { useReplay, type Frame } from '../../hooks/useReplay';
import { useMates } from '../../store/mates';
import { LabelIcon } from '../labels';
import { PlayBoard } from '../train/PlayBoard';
import { StepButtons } from '../train/StepButtons';
import { FINISHED, PLAY, PLAY_CARD, PRIMARY, SECONDARY, focusQuietly } from '../train/shared';
import { HowTo } from './HowTo';

/** All of the king's moves are looked at: it has eight at most. */
const DEFEND = { depth: 20, movetimeMs: 200, multiPv: 8 };
/** Enough to mate in time from any position, bishop and knight too. */
const HINT = { depth: 30, movetimeMs: 600, multiPv: 1 };
/** So that the king doesn't answer before the player's move has landed. */
const REPLY_MS = 350;

const DRAWN: Record<Exclude<Ending, 'mate'>, string> = {
  stalemate: 'Stalemate: the king isn’t in check and has no move. A draw.',
  taken: 'The king took a piece you need. A draw.',
  repetition: 'The same position three times. A draw.',
  fifty: 'Fifty moves without mate. A draw.',
};

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One position of a basic checkmate, played to its end. */
export function MatePlay({ id }: { id: MateId }) {
  const mate = mateById(id);
  const play = useMates((s) => s.play);
  const won = useMates((s) => s.won);
  const best = useMates((s) => s.records[id]?.best ?? null);
  const [frames, setFrames] = useState<Frame[]>(() => [{ fen: startFen(mate, Math.random) }]);
  const [helped, setHelped] = useState(false);
  const [hint, setHint] = useState<{ fen: string; uci: string | null } | null>(null);
  const counted = useRef(false);

  const fen = frames.at(-1)!.fen;
  const ending = useMemo(() => endingOf(frames.map((f) => f.fen)), [frames]);
  const mine = fen.split(' ')[1] === 'w';
  const moves = Math.ceil((frames.length - 1) / 2);

  const add = (uci: string) => {
    const mv = playFromTo(fen, uci.slice(0, 2), uci.slice(2, 4));
    if (mv) setFrames((f) => (f.at(-1)!.fen === fen ? [...f, { fen: mv.after, lastMove: [mv.from, mv.to] }] : f));
  };

  // The king answers by itself.
  useEffect(() => {
    if (mine || ending) return;
    let alive = true;
    void (async () => {
      const [ev] = await Promise.all([getLiveEngine().analyze(fen, DEFEND, () => {}), pause(REPLY_MS)]);
      const uci = alive && trickyMove(fen, ev, Math.random);
      if (uci) add(uci);
    })();
    return () => {
      alive = false;
      getLiveEngine().cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, mine, ending]);

  useEffect(() => {
    if (ending !== 'mate' || counted.current) return;
    counted.current = true;
    won(id, moves, !helped);
  }, [ending, helped, id, moves, won]);

  async function showHint() {
    setHelped(true);
    setHint({ fen, uci: null });
    const ev = await getLiveEngine().analyze(fen, HINT, () => {});
    const uci = ev?.lines[0]?.pv[0];
    // Another position by now, or no engine.
    setHint((h) => (h?.fen !== fen ? h : uci ? { fen, uci } : null));
  }

  /** Back to the player's last choice. */
  function takeBack() {
    setHelped(true);
    setHint(null);
    setFrames((f) => f.slice(0, f.at(-1)!.fen.split(' ')[1] === 'w' ? -2 : -1));
  }

  const again = () => play(id);
  useAdvanceKey(again, ending !== null);
  const replay = useReplay(frames, ending !== null, fen);
  const shown = replay.frame ?? frames.at(-1)!;
  const dests = useMemo(() => (mine && !ending ? legalDests(fen) : undefined), [mine, ending, fen]);
  const arrow = hint?.fen === fen ? hint.uci : null;
  const shapes = useMemo<DrawShape[]>(() => (arrow ? [{ orig: arrow.slice(0, 2) as Key, dest: arrow.slice(2, 4) as Key, brush: 'pmHint' }] : []), [arrow]);
  const left = Math.ceil((100 - Number(fen.split(' ')[4])) / 2);

  return (
    <div className="enter mx-auto w-full max-w-5xl px-4 py-4">
      <div className="relative flex items-center gap-1.5">
        <h1 className="text-lg font-semibold">{mate.title}</h1>
        <HowTo mate={mate} />
      </div>
      <div className={PLAY}>
        <PlayBoard
          fen={shown.fen}
          orientation="white"
          lastMove={shown.lastMove}
          dests={dests}
          movableColor="white"
          shapes={shapes}
          onMove={(orig, dest) => add(orig + dest)}
        />
        <div className={PLAY_CARD}>
          <p className="text-sm text-ink-400">
            <span className="font-mono text-3xl text-ink-100 tabular">{moves}</span> {moves === 1 ? 'move' : 'moves'} · aim for{' '}
            <span className="font-mono tabular">{mate.target}</span>
            {best !== null && (
              <>
                {' · '}best <span className="font-mono text-ink-100 tabular">{best}</span>
              </>
            )}
          </p>
          <div aria-live="polite" className="mt-3 min-h-12 text-sm">
            {!ending ? (
              <>
                <h2 className="text-lg font-medium">{mine ? 'Your move' : 'The king is moving…'}</h2>
                <p className="text-ink-400">{left <= 15 ? `A draw in ${left} moves if there’s no mate.` : 'Checkmate the black king.'}</p>
              </>
            ) : (
              <p className="enter flex items-center gap-2 text-ink-100">
                <LabelIcon label={ending === 'mate' ? 'best' : 'blunder'} title="" />
                {ending !== 'mate'
                  ? DRAWN[ending]
                  : `Checkmate in ${moves} ${moves === 1 ? 'move' : 'moves'}${helped ? ', with help' : moves === best ? ', your best' : ''}.${moves <= mate.target ? '' : ` It can be done in ${mate.target}.`}`}
              </p>
            )}
          </div>
          <div className={`flex flex-wrap gap-2 ${ending ? FINISHED : 'mt-4'}`}>
            {ending ? (
              <>
                <button type="button" onClick={again} className={PRIMARY} ref={focusQuietly}>
                  {ending === 'mate' ? 'Another one' : 'New position'}
                </button>
                {ending !== 'mate' && (
                  <button type="button" onClick={takeBack} className={SECONDARY}>
                    Take back
                  </button>
                )}
                <StepButtons replay={replay} />
              </>
            ) : (
              <>
                <button type="button" onClick={() => void showHint()} disabled={!mine || hint?.fen === fen} className={SECONDARY}>
                  {hint?.fen === fen && !arrow ? 'Looking…' : 'Hint'}
                </button>
                <button type="button" onClick={takeBack} disabled={!mine || frames.length < 3} className={SECONDARY}>
                  Take back
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
