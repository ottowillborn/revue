import { useEffect, useState } from 'react';
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import { useGame } from '../store/game';
import { useReview } from '../store/review';
import { useAnalysis } from '../store/analysis';
import { LABELS, type Label } from '../lib/review/config';
import { LABEL_META, LabelIcon } from './labels';

function CountUp({ value }: { value: number }) {
  const mv = useMotionValue(0);
  const reduce = useReducedMotion();
  const text = useTransform(mv, (v) => v.toFixed(1));
  useEffect(() => {
    if (reduce) {
      mv.set(value);
      return;
    }
    const c = animate(mv, value, { type: 'spring', duration: 0.24, bounce: 0 });
    return () => c.stop();
  }, [value, mv, reduce]);
  return <motion.span>{text}</motion.span>;
}

const ORDER: Label[] = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'forced', 'inaccuracy', 'mistake', 'miss', 'blunder'];

/** "Findings": accuracy per player, label counts, opening. */
export function Summary() {
  const game = useGame((s) => s.game)!;
  const review = useReview((s) => s.review);
  const done = useAnalysis((s) => s.done);
  const total = useAnalysis((s) => s.total);
  const status = useAnalysis((s) => s.status);
  const error = useAnalysis((s) => s.error);
  const acc = review?.accuracy;
  const [meanings, setMeanings] = useState(false);
  const counts = review?.counts;

  return (
    <section className="rounded-xl bg-ink-900 p-3.5" aria-label="Findings">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-400">Findings</h2>
        <span className="text-xs text-ink-400 tabular">
          {status === 'error' ? (
            <span className="text-rose-300">Engine error: {error}</span>
          ) : status === 'running' ? (
            `analyzing ${done}/${total}`
          ) : review?.opening ? (
            <span title={review.opening.eco}>{review.opening.name}</span>
          ) : null}
        </span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {(['w', 'b'] as const).map((side) => (
          <div key={side} className="rounded-lg bg-ink-850 px-3 py-2">
            <div className="flex items-center gap-1.5 text-xs text-ink-300">
              <span className={`h-2.5 w-2.5 rounded-[2px] ${side === 'w' ? 'bg-[#e9e6df]' : 'border border-ink-600 bg-[#2a2f36]'}`} />
              <span className="truncate">{side === 'w' ? game.white : game.black}</span>
            </div>
            <div className="mt-0.5 font-mono text-2xl font-semibold tabular">
              {acc?.[side] != null ? <CountUp value={acc[side]!} /> : <span className="text-ink-600">—</span>}
              <span className="ml-1 text-xs font-normal text-ink-400">accuracy</span>
            </div>
          </div>
        ))}
      </div>
      {counts && (
        <details className="group mt-2">
          <summary className="cursor-pointer list-none text-xs text-ink-400 hover:text-ink-300 pointer-coarse:py-3">
            <span className="group-open:hidden">Show move breakdown</span>
            <span className="hidden group-open:inline">Move breakdown</span>
          </summary>
          <button
            type="button"
            onClick={() => setMeanings((m) => !m)}
            aria-expanded={meanings}
            className="mt-1 text-xs text-ink-400 underline-offset-4 hover:text-ink-100 hover:underline pointer-coarse:py-2.5"
          >
            {meanings ? 'Hide what the labels mean' : 'What do the labels mean?'}
          </button>
          <table className="mt-1 w-full text-xs">
            <tbody>
              {ORDER.filter((l) => LABELS.includes(l)).map((l) => {
                const w = counts.w[l];
                const b = counts.b[l];
                if (w === 0 && b === 0 && !LABEL_META[l].prominent && !meanings) return null;
                return (
                  <tr key={l} className="border-t border-ink-800/70">
                    <td className="w-10 py-[3px] text-center font-mono tabular" style={{ color: w ? LABEL_META[l].color : undefined }}>
                      {w || <span className="text-ink-600">0</span>}
                    </td>
                    <td className="py-[3px]">
                      <span className="flex items-center justify-center gap-1.5 text-ink-300">
                        <LabelIcon label={l} size={14} />
                        {LABEL_META[l].name}
                      </span>
                      {meanings && <span className="block pb-1 text-center text-ink-400">{LABEL_META[l].means}</span>}
                    </td>
                    <td className="w-10 py-[3px] text-center font-mono tabular" style={{ color: b ? LABEL_META[l].color : undefined }}>
                      {b || <span className="text-ink-600">0</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </details>
      )}
    </section>
  );
}
