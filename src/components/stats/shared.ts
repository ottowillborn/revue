import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import type { Outcome } from '../../lib/chesscom';

export const CARD = 'rounded-xl border border-ink-700 bg-ink-900 p-4';
/**
 * Chart ink: categorical slots 1–3 (dark steps), validated as a set against
 * the ink-900 surface (#111418), all pairs, since lines cross. Slot 1 alone
 * is the single-series colour.
 */
export const SERIES_COLORS = ['#338ced', '#e76624', '#00a888'] as const;
export const SERIES = SERIES_COLORS[0];

export const fmt = (x: number | null | undefined, digits = 1) => (x == null ? '—' : x.toFixed(digits));
/** Past this age a date shows its year. Not at New Year: last week's games are clear without it. */
const YEAR_AFTER_MS = 300 * 86_400_000;
export function date(at: string | number): string {
  const d = new Date(at);
  const old = Date.now() - d.getTime() > YEAR_AFTER_MS;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(old ? { year: 'numeric' } : {}) });
}

export const wonLostDrew = (o: Outcome) => (o === 'win' ? 'won' : o === 'loss' ? 'lost' : 'draw');
/** The button that swaps a chart for its table. */
export const TABLE_TOGGLE = '-my-2 -mr-1 rounded px-1 py-2 underline-offset-2 hover:text-ink-100 hover:underline pointer-coarse:min-h-11';

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/**
 * Pointing at a chart: hover with a mouse, tap or drag with a finger (the point
 * stays until a tap elsewhere), arrow keys once focused. `at` finds the point
 * under a position, `step` the one `dx`, `dy` away (from nothing: the latest).
 */
export function useChartPoint<T>(at: (x: number, y: number) => T | null, step: (from: T | null, dx: number, dy: number) => T | null) {
  const [point, setPoint] = useState<T | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  const shown = point !== null;
  useEffect(() => {
    if (!shown) return;
    const onDown = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) setPoint(null);
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [shown]);

  const follow = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setPoint(at(e.clientX - r.left, e.clientY - r.top));
  };
  const handlers = {
    onPointerDown: follow,
    onPointerMove: follow,
    onPointerLeave: (e: PointerEvent) => {
      if (e.pointerType === 'mouse') setPoint(null);
    },
    // Focus, and its outline, are for the keyboard.
    onMouseDown: (e: MouseEvent) => e.preventDefault(),
    // The finger turned out to be scrolling the page.
    onPointerCancel: () => setPoint(null),
    onFocus: (e: FocusEvent) => {
      if (e.currentTarget.matches(':focus-visible')) setPoint(step(null, 0, 0));
    },
    onBlur: () => setPoint(null),
    onKeyDown: (e: KeyboardEvent) => {
      const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], Home: [-Infinity, 0], End: [Infinity, 0] }[e.key];
      if (by) {
        e.preventDefault();
        setPoint((p) => step(p, by[0]!, by[1]!));
      } else if (e.key === 'Escape') setPoint(null);
    },
  };
  return { point, svg: { ref, tabIndex: 0, role: 'slider', ...handlers } as const };
}
