import { useMemo } from 'react';
import { useGame } from '../store/game';
import { useReview } from '../store/review';
import { useAnalysis } from '../store/analysis';
import { useUi } from '../store/ui';
import { defaultExplainer } from '../lib/review/explain';
import { MOMENT_TITLE } from '../lib/review/moments';
import { LabelIcon } from './labels';

/** "Key moments": the plies where the game turned, each with a one-line reason. Click (or K / Shift+K) to jump. */
export function KeyMoments() {
  const game = useGame((s) => s.game)!;
  const index = useGame((s) => s.index);
  const goto = useGame((s) => s.goto);
  const review = useReview((s) => s.review);
  const evals = useAnalysis((s) => s.evals);
  const moments = review?.moments;

  const items = useMemo(() => {
    if (!moments || !review) return [];
    return moments.map((km) => {
      const ply = game.plies[km.ply - 1]!;
      const move = review.moves[km.ply - 1]!;
      const before = evals[km.ply - 1];
      const after = evals[km.ply];
      let text = '';
      if (before && after) {
        const e = defaultExplainer.explain({ ply, review: move, before, after, opening: review.opening });
        // Only the template explainer is synchronous; anything else shows just the title.
        if (!(e instanceof Promise)) text = e.text;
      }
      return { km, ply, text };
    });
  }, [moments, review, game, evals]);

  if (!review?.complete || items.length === 0) return null;

  return (
    <section className="enter rounded-xl bg-ink-900 p-2" aria-label="Key moments">
      <h2 className="px-1.5 pt-1 text-xs font-semibold uppercase tracking-wider text-ink-400">
        Key moments
        <span className="ml-2 hidden font-normal normal-case tracking-normal text-ink-600 pointer-fine:inline">
          <kbd className="rounded bg-ink-800 px-1 text-ink-400">K</kbd> next · <kbd className="rounded bg-ink-800 px-1 text-ink-400">⇧K</kbd> previous
        </span>
      </h2>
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
                      {MOMENT_TITLE[km.kind]} · {who}
                    </span>
                  </span>
                  {text && <span className="mt-0.5 line-clamp-2 text-xs leading-snug text-ink-300">{text}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
