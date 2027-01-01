import { useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import { useGame } from '../store/game';
import { useReview } from '../store/review';
import { useAnalysis } from '../store/analysis';
import { currentPly, useRetry } from '../store/retry';
import { legalDests } from '../lib/chessutil';
import { fenAt } from '../lib/types';
import { formatScore } from '../engine/score';
import { explained } from '../store/explained';
import { BoardArea } from './BoardArea';
import { HardTag, LABEL_META, LabelIcon, badgeSvg } from './labels';
import { Loading } from './Eye';
import { Icon } from './icons';
import { SPRING } from './motion';

const sq = (u: string) => [u.slice(0, 2) as Key, u.slice(2, 4) as Key] as const;

/** The board in retry mode: the position before the mistake, playable by the reviewed side. */
export function RetryBoard() {
  const game = useGame((s) => s.game)!;
  const index = useGame((s) => s.index);
  const evals = useAnalysis((s) => s.evals);
  const review = useReview((s) => s.review);
  const r = useRetry();
  const plyNo = currentPly(r);
  const ply = plyNo ? game.plies[plyNo - 1] : undefined;
  const move = plyNo ? review?.moves[plyNo - 1] : undefined;

  const canMove = r.status === 'thinking' || r.status === 'wrong';
  const showAttempt = r.attempt && (r.status === 'checking' || r.status === 'correct' || r.status === 'revealed');
  // Nothing (left) to retry: the board stays where it was.
  const fen = ply ? (showAttempt ? r.attempt!.after : ply.before) : fenAt(game, index);
  const dests = useMemo(() => (ply && canMove ? legalDests(ply.before) : undefined), [ply, canMove]);

  const shapes = useMemo<DrawShape[]>(() => {
    const out: DrawShape[] = [];
    if (!r.attempt) return out;
    const [o, d] = sq(r.attempt.uci);
    if (r.status === 'wrong') out.push({ orig: o, dest: d, brush: 'red' });
    if (r.status === 'revealed') out.push({ orig: o, dest: d, brush: 'pmBest' });
    if (r.status === 'correct') out.push({ orig: d, customSvg: { html: badgeSvg(r.attempt.uci === move?.best?.uci ? 'best' : 'excellent') } });
    return out;
  }, [r.attempt, r.status, move?.best?.uci]);

  const highlights = useMemo(() => {
    const m = new Map<Key, string>();
    if (r.hint && move?.best && canMove) m.set(sq(move.best.uci)[0], 'pm-hint');
    return m;
  }, [r.hint, move?.best, canMove]);

  const at = plyNo ? plyNo - 1 : index;
  const prev = at > 0 ? game.plies[at - 1] : undefined;
  const lastMove: [string, string] | undefined = showAttempt
    ? [r.attempt!.from, r.attempt!.to]
    : prev
      ? [prev.from, prev.to]
      : undefined;

  return (
    <BoardArea
      override={{
        fen,
        lastMove,
        shapes,
        dests,
        movableColor: r.side === 'w' ? 'white' : 'black',
        onMove: (o, d, promotion) => useRetry.getState().play(o, d, promotion),
        highlights,
        // The engine's own choice keeps the value the position had.
        ev: (showAttempt && r.attempt!.ev) || (r.status === 'checking' ? null : evals[at]),
        evPending: r.status === 'checking',
      }}
    />
  );
}

export function RetryPanel() {
  const game = useGame((s) => s.game)!;
  const review = useReview((s) => s.review);
  const r = useRetry();
  const plyNo = currentPly(r);
  const ply = plyNo ? game.plies[plyNo - 1] : undefined;
  const move = plyNo ? review?.moves[plyNo - 1] : undefined;
  const sideName = (s: 'w' | 'b') => (s === 'w' ? game.white : game.black);
  const btn = 'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm pointer-coarse:py-2.5 font-medium disabled:opacity-40';

  return (
    <section className="rounded-xl bg-ink-900 p-3.5" aria-label="Retry mistakes" aria-live="polite">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Retry mistakes</h2>
        <div className="flex rounded-lg bg-ink-850 p-0.5 text-xs" role="radiogroup" aria-label="Side to review">
          {(['w', 'b'] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={r.side === s}
              onClick={() => r.side !== s && r.setSide(s)}
              className={`max-w-[9rem] truncate rounded-md px-2 py-1 pointer-coarse:py-2.5 ${r.side === s ? 'bg-ink-700 text-ink-100' : 'text-ink-400 hover:text-ink-100'}`}
            >
              {s === 'w' ? 'White' : 'Black'}: {sideName(s)}
            </button>
          ))}
        </div>
      </div>

      {r.queue.length > 0 && r.status !== 'done' && (
        <div className="mt-2 flex items-center gap-2 text-xs text-ink-400 tabular">
          <span>
            {r.pos + 1} of {r.queue.length}
          </span>
          <div className="h-1 flex-1 overflow-hidden rounded bg-ink-800">
            <motion.div
              className="h-full origin-left bg-ember"
              initial={false}
              animate={{ scaleX: (r.pos + (r.status === 'correct' || r.status === 'revealed' ? 1 : 0)) / r.queue.length }}
              transition={SPRING}
            />
          </div>
        </div>
      )}

      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={`${r.status === 'done' ? 'done' : plyNo}-${r.status}`}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={SPRING}
          className="mt-3"
        >
          {r.status === 'done' ? (
            r.queue.length === 0 ? (
              <p className="text-sm text-ink-300">
                No inaccuracies, mistakes or blunders for {sideName(r.side)}. Nothing to retry.
              </p>
            ) : (
              <div>
                <p className="text-sm">
                  Done. You found a good move first try on <b className="tabular">{r.clean.length}</b> of{' '}
                  <span className="tabular">{r.queue.length}</span> positions.
                </p>
                <button type="button" onClick={() => r.start()} className={`${btn} mt-3 bg-ink-700 text-ink-100 hover:bg-ink-600`}>
                  <Icon name="undo" className="h-4 w-4" /> Start over
                </button>
              </div>
            )
          ) : ply && move ? (
            <div>
              <div className="flex items-center gap-2">
                <LabelIcon label={move.label} size={22} />
                <p className="text-sm">
                  In the game, <span className="font-mono">{ply.moveNumber}{ply.color === 'w' ? '.' : '…'} {ply.san}</span> was{' '}
                  <span style={{ color: LABEL_META[move.label].color }}>{move.label === 'inaccuracy' ? 'an inaccuracy' : `a ${move.label}`}</span>.
                </p>
                {move.hard && <HardTag />}
              </div>
              <StatusLine />
              {(r.status === 'correct' || r.status === 'revealed') && <Lesson index={plyNo! - 1} />}
              <div className="mt-3 flex flex-wrap gap-2">
                {(r.status === 'thinking' || r.status === 'wrong') && (
                  <>
                    <button type="button" onClick={r.showHint} disabled={r.hint} className={`${btn} bg-ink-800 text-ink-100 hover:bg-ink-700`}>
                      <Icon name="bulb" className="h-4 w-4" /> {r.hint ? 'Hint shown' : 'Hint'}
                    </button>
                    <button type="button" onClick={r.reveal} className={`${btn} bg-ink-800 text-ink-100 hover:bg-ink-700`}>
                      <Icon name="eye" className="h-4 w-4" /> Show answer
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={r.next}
                  className={`${btn} ${r.status === 'correct' || r.status === 'revealed' ? 'bg-ember text-ink-950 hover:opacity-90' : 'bg-ink-800 text-ink-300 hover:bg-ink-700'}`}
                >
                  <Icon name="skip" className="h-4 w-4" /> {r.pos + 1 < r.queue.length ? 'Next mistake' : 'Finish'}
                </button>
              </div>
            </div>
          ) : (
            <Loading label="Waiting for the analysis…" />
          )}
        </motion.div>
      </AnimatePresence>

      <button type="button" onClick={r.exit} className="mt-3 text-xs text-ink-400 underline-offset-4 hover:text-ink-100 hover:underline pointer-coarse:py-3">
        Back to the review (Esc)
      </button>
    </section>
  );
}

/** After solving (or giving up): what was wrong with the game move and what the better one does. */
function Lesson({ index }: { index: number }) {
  const game = useGame((s) => s.game)!;
  const review = useReview((s) => s.review);
  const e = useMemo(() => (review ? explained(game, review, index) : null), [game, review, index]);
  const played = game.plies[index]?.san;
  if (!e) return null;
  return (
    <div className="mt-2 space-y-1 text-sm leading-relaxed text-ink-300">
      <p>
        In the game, <span className="font-mono">{played}</span>: <span className="text-ink-100">{e.text}</span>
      </p>
      {e.better?.does && (
        <p>
          <span className="font-mono">{e.better.san}</span> {e.better.does}.
        </p>
      )}
      {e.takeaway && <p>{e.takeaway}</p>}
    </div>
  );
}

function StatusLine() {
  const r = useRetry();
  const review = useReview((s) => s.review);
  const plyNo = currentPly(r);
  const move = plyNo ? review?.moves[plyNo - 1] : undefined;
  const who = r.side === 'w' ? 'White' : 'Black';
  const a = r.attempt;
  switch (r.status) {
    case 'thinking':
      return r.error ? (
        <p className="mt-2 text-sm text-rose-300">{r.error}</p>
      ) : (
        <p className="mt-2 text-sm text-ink-300">Find a better move for {who}. Drag a piece on the board.</p>
      );
    case 'checking':
      return (
        <p className="mt-2 text-sm text-ink-300">
          Checking <span className="font-mono">{a?.san}</span>…
          {a?.ev && <span className="ml-2 font-mono text-ink-400">{formatScore(a.ev.score)} · depth {a.ev.depth}</span>}
        </p>
      );
    case 'correct':
      return (
        <p className="mt-2 text-sm text-emerald-300">
          <span className="font-mono">{a?.san}</span> works.{' '}
          {a && a.uci === move?.best?.uci ? 'That’s the engine’s first choice.' : 'It’s about as good as the best move.'}
        </p>
      );
    case 'wrong':
      return (
        <p className="mt-2 text-sm text-rose-300">
          <span className="font-mono">{a?.san}</span> isn’t it. Try again.
          {a?.why && <span className="mt-1 block text-ink-300">{a.why}</span>}
        </p>
      );
    case 'revealed':
      return (
        <p className="mt-2 text-sm text-ink-300">
          The engine’s choice: <span className="font-mono text-ink-100">{move?.best?.san}</span>.
        </p>
      );
    default:
      return null;
  }
}
