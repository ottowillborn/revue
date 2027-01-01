import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { motion } from 'motion/react';
import { useGame } from '../store/game';
import { useReview } from '../store/review';
import { useAnalysis } from '../store/analysis';
import { useMoments } from '../store/keyMoments';
import { showMove } from '../store/shortcuts';
import { useUi } from '../store/ui';
import { LABEL_META } from './labels';
import { formatScore } from '../engine/score';
import { SPRING } from './motion';

const H = 88;

/** Hand-rolled SVG win-chance graph. Hover previews, click jumps. */
export function EvalGraph() {
  const game = useGame((s) => s.game)!;
  const index = useGame((s) => s.index);
  const review = useReview((s) => s.review);
  const moments = useMoments();
  const evals = useAnalysis((s) => s.evals);
  const done = useAnalysis((s) => s.done);
  const total = useAnalysis((s) => s.total);
  const setPreview = useUi((s) => s.setPreview);
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(320);
  const [hover, setHover] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(120, Math.round(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Where the pointer last was, and whether it was pressed here.
  const lastX = useRef<number | null>(null);
  const pressed = useRef(false);
  const show = (i: number | null) => {
    setHover(i);
    setPreview(i);
  };
  const leave = () => {
    lastX.current = null;
    pressed.current = false;
    show(null);
  };
  // A pointer left resting on the graph must not hold the board while the game is stepped.
  useLayoutEffect(() => {
    setHover(null);
    setPreview(null);
  }, [index, setPreview]);

  const n = game.plies.length;
  const x = (i: number) => (n === 0 ? W / 2 : (i / n) * W);
  const y = (w: number) => H * (1 - w / 100);
  const wins = review?.whiteWins ?? [];

  // White's area, one polygon per contiguous run of analyzed positions.
  const areas = useMemo(() => {
    const out: string[] = [];
    let run: [number, number][] = [];
    const flush = () => {
      if (run.length > 1) {
        const pts = run.map(([i, w]) => `${x(i).toFixed(1)},${y(w).toFixed(1)}`).join(' L');
        out.push(`M${x(run[0]![0]).toFixed(1)},${H} L${pts} L${x(run.at(-1)![0]).toFixed(1)},${H} Z`);
      }
      run = [];
    };
    for (let i = 0; i <= n; i++) {
      const w = wins[i];
      if (w === undefined) flush();
      else run.push([i, w]);
    }
    flush();
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wins, W, n]);

  const describe = (i: number) => {
    const p = i > 0 ? game.plies[i - 1] : undefined;
    const label = i > 0 ? review?.moves[i - 1]?.label : undefined;
    const ev = evals[i];
    return [p ? `${p.moveNumber}${p.color === 'w' ? '.' : '…'} ${p.san}` : 'Start', ev && formatScore(ev.score), label && LABEL_META[label].name]
      .filter(Boolean)
      .join(', ');
  };

  const pickIndex = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return Math.max(0, Math.min(n, Math.round(((e.clientX - r.left) / r.width) * n)));
  };

  const hovered = hover !== null ? hover : null;
  const hoverPly = hovered !== null && hovered > 0 ? game.plies[hovered - 1] : undefined;
  const hoverMove = hovered !== null && hovered > 0 ? review?.moves[hovered - 1] : undefined;
  const hoverEval = hovered !== null ? evals[hovered] : undefined;

  return (
    <div className="relative rounded-xl bg-ink-900 p-2">
      <div
        ref={box}
        className="relative cursor-crosshair touch-pan-y select-none rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
        style={{ height: H }}
        onPointerMove={(e) => {
          // Browsers repeat the last move when the page changes under a resting pointer.
          if (e.clientX === lastX.current) return;
          lastX.current = e.clientX;
          show(pickIndex(e));
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          pressed.current = true;
          lastX.current = e.clientX;
          show(pickIndex(e));
        }}
        onPointerLeave={leave}
        onPointerCancel={leave}
        onPointerUp={(e) => {
          if (!pressed.current) return;
          pressed.current = false;
          showMove(pickIndex(e));
          if (e.pointerType !== 'mouse') leave();
        }}
        // The screen's own arrow, Home and End keys step it.
        role="slider"
        tabIndex={0}
        aria-label={done < total ? `Win chance graph, ${done} of ${total} positions analyzed` : 'Win chance graph'}
        aria-valuemin={0}
        aria-valuemax={n}
        aria-valuenow={index}
        aria-valuetext={describe(index)}
      >
        <svg width={W} height={H} className="block overflow-visible">
          <rect width={W} height={H} rx="4" fill="#20252c" />
          {areas.map((d, k) => (
            <path key={k} d={d} fill="#e9e6df" fillOpacity="0.92" />
          ))}
          <line x1="0" x2={W} y1={H / 2} y2={H / 2} stroke="#f2a65a" strokeOpacity="0.35" strokeDasharray="3 3" />
          {review?.moves.map((m) => {
            if (!m || !review.keyMoments.includes(m.ply)) return null;
            const w = wins[m.ply];
            if (w === undefined) return null;
            return (
              <motion.circle
                key={m.ply}
                cx={x(m.ply)}
                cy={y(w)}
                r={m.ply === index ? 5 : 3.6}
                fill={LABEL_META[m.label].color}
                stroke="#111418"
                strokeWidth="1.5"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={SPRING}
              />
            );
          })}
          {/* Key moments (where the game turned): a ring around their dot. */}
          {moments.map((km) => {
            const w = wins[km.ply];
            if (w === undefined) return null;
            return (
              <circle
                key={`km-${km.ply}`}
                cx={x(km.ply)}
                cy={y(w)}
                r={km.ply === index ? 8 : 6.5}
                fill="none"
                stroke={LABEL_META[km.label].color}
                strokeWidth="1.5"
                pointerEvents="none"
              />
            );
          })}
          <motion.line
            y1="0"
            y2={H}
            x1="0"
            x2="0"
            stroke="#f2a65a"
            strokeWidth="2"
            initial={false}
            animate={{ x: x(index) }}
            transition={SPRING}
          />
          {hovered !== null && <line x1={x(hovered)} x2={x(hovered)} y1="0" y2={H} stroke="#a5aeb9" strokeWidth="1" />}
        </svg>
        {hovered !== null && (
          <div
            className="pointer-events-none absolute -top-9 z-10 whitespace-nowrap rounded-md bg-ink-700 px-2 py-1 text-xs shadow-lg"
            style={{ left: Math.max(0, Math.min(W - 120, x(hovered) - 60)) }}
          >
            {hoverPly ? `${hoverPly.moveNumber}${hoverPly.color === 'w' ? '.' : '…'} ${hoverPly.san}` : 'Start'}
            {hoverEval && <span className="ml-2 font-mono text-ink-300">{formatScore(hoverEval.score)}</span>}
            {hoverMove && <span className="ml-2" style={{ color: LABEL_META[hoverMove.label].color }}>{LABEL_META[hoverMove.label].name}</span>}
          </div>
        )}
      </div>
      {done < total && (
        <div className="mt-1.5 h-0.5 overflow-hidden rounded bg-ink-800" aria-hidden="true">
          <motion.div
            className="h-full origin-left bg-ember"
            initial={false}
            animate={{ scaleX: total ? done / total : 0 }}
            transition={SPRING}
          />
        </div>
      )}
    </div>
  );
}
