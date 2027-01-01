import { motion } from 'motion/react';
import { SPRING } from './motion';

interface Props {
  /** White's win chance 0–100; null while unknown. */
  whiteWin: number | null;
  text: string | null;
  orientation: 'white' | 'black';
  /** Dim while the value is a live, still-deepening estimate. */
  pending?: boolean;
}

/** Vertical win-chance bar. Only `transform` animates (scaleY with a spring). */
export function EvalBar({ whiteWin, text, orientation, pending }: Props) {
  const w = whiteWin ?? 50;
  const whiteBottom = orientation === 'white';
  const whiteAhead = w >= 50;
  return (
    <div
      className="relative w-5 shrink-0 overflow-hidden rounded-sm bg-[#2a2f36] sm:w-5"
      role="meter"
      aria-label="Evaluation"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(w)}
      aria-valuetext={text ?? 'not analyzed yet'}
    >
      <motion.div
        className="absolute inset-0 bg-[#e9e6df]"
        style={{ transformOrigin: whiteBottom ? 'bottom' : 'top' }}
        initial={false}
        animate={{ scaleY: w / 100, opacity: whiteWin === null ? 0.35 : pending ? 0.8 : 1 }}
        transition={SPRING}
      />
      <div className="absolute inset-x-0 top-1/2 h-px bg-ember/60" aria-hidden="true" />
      {text && (
        <span
          className={`absolute inset-x-0 text-center font-mono text-[8px] font-semibold leading-none tracking-tighter sm:text-[10px] sm:tracking-normal ${
            whiteAhead ? 'text-[#2a2f36]' : 'text-[#e9e6df]'
          } ${whiteAhead === whiteBottom ? 'bottom-1' : 'top-1'}`}
          style={{ writingMode: 'horizontal-tb' }}
        >
          {/* The label sits at the leading side's end, so the sign is redundant (and wouldn't fit). Nor would "10.3". */}
          {text.replace(/^[+-]/, '').replace(/^(\d\d+)\.\d$/, '$1')}
        </span>
      )}
    </div>
  );
}
