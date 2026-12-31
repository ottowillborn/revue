import { useMemo } from 'react';
import { motion } from 'motion/react';
import { useGame } from '../store/game';
import { useReview } from '../store/review';
import { useAnalysis } from '../store/analysis';
import { useUi } from '../store/ui';
import { useMomentScope, useMoments } from '../store/keyMoments';
import { usePlayerSide } from '../store/player';
import { explainAt } from '../lib/review/explain';
import { MOMENT_TITLE } from '../lib/review/moments';
import { HardTag, LabelIcon } from './labels';
import { SPRING } from './motion';

/** What the review opens with: the 2–3 mistakes that mattered most and one move done well. Click (or K / Shift+K) to jump. */
export function KeyMoments() {
  const game = useGame((s) => s.game)!;
  const index = useGame((s) => s.index);
  const goto = useGame((s) => s.goto);
  const review = useReview((s) => s.review);
  const { status, done, total } = useAnalysis();
  const side = usePlayerSide();
  const both = useMomentScope((s) => s.both);
  const moments = useMoments();

  const items = useMemo(
    () =>
      review
        ? moments.map((km) => ({ km, ply: game.plies[km.ply - 1]!, text: explainAt(game, review, km.ply - 1)?.text ?? '' }))
        : [],
    [moments, review, game],
  );

  if (!review?.complete) {
    if (status !== 'running') return null;
    return (
      <section className="rounded-xl bg-ink-900 p-3.5" aria-label="Key moments">
        <p className="flex justify-between gap-2 text-sm text-ink-300">
          Finding the moments that mattered…
          <span className="font-mono text-xs text-ink-400 tabular">
            {done}/{total}
          </span>
        </p>
        <div className="mt-2 h-1 overflow-hidden rounded bg-ink-800" aria-hidden="true">
          <motion.div className="h-full origin-left bg-ember" initial={false} animate={{ scaleX: total ? done / total : 0 }} transition={SPRING} />
        </div>
      </section>
    );
  }
  if (game.plies.length === 0) return null;

  return (
    <section className="enter rounded-xl bg-ink-900 p-2" aria-label="Key moments">
      <h2 className="px-1.5 pt-1 text-xs font-semibold uppercase tracking-wider text-ink-400">
        Key moments
        <span className="ml-2 hidden font-normal normal-case tracking-normal text-ink-600 pointer-fine:inline">
          <kbd className="rounded bg-ink-800 px-1 text-ink-400">K</kbd> next · <kbd className="rounded bg-ink-800 px-1 text-ink-400">⇧K</kbd> previous
        </span>
      </h2>
      {!items.some((i) => i.km.kind !== 'good') && (
        <p className="px-1.5 pt-1.5 text-sm text-ink-300">No big mistakes{side && !both ? ' from you' : ''} in this game.</p>
      )}
      <ol className="mt-1">
        {items.map(({ km, ply, text }) => {
          const active = index === km.ply;
          const who = ply.color === 'w' ? game.white : game.black;
          return (
            <li key={km.ply}>
              <button
                type="button"
                onClick={() => {
                  useUi.getState().exitLine();
                  goto(km.ply);
                }}
                aria-current={active ? 'step' : undefined}
                className={`grid min-h-11 w-full grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2.5 rounded-lg px-1.5 py-1.5 text-left ${
                  active ? 'bg-ink-800' : 'hover:bg-ink-850'
                }`}
              >
                <span className="pt-0.5">
                  <LabelIcon label={km.label} size={18} />
                </span>
                <span className="min-w-0">
                  <span className="flex items-baseline gap-2 text-sm">
                    <span className="shrink-0 whitespace-nowrap font-mono font-medium text-ink-100">
                      {ply.moveNumber}
                      {ply.color === 'w' ? '.' : '…'}
                      {ply.san}
                    </span>
                    <span className="truncate text-xs text-ink-400">
                      {MOMENT_TITLE[km.kind]}
                      {(!side || both) && ` · ${who}`}
                    </span>
                    {km.hard && <HardTag />}
                  </span>
                  {text && <span className="mt-0.5 line-clamp-3 text-xs leading-snug text-ink-300">{text}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {side && (
        <button
          type="button"
          onClick={() => useMomentScope.setState({ both: !both })}
          className="px-1.5 py-1 text-xs text-ink-400 underline-offset-4 hover:text-ink-100 hover:underline pointer-coarse:py-2.5"
        >
          {both ? 'Only your moves' : 'Include your opponent’s moves'}
        </button>
      )}
    </section>
  );
}
