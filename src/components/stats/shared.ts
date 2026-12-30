import { useLayoutEffect, useRef, useState } from 'react';

export const CARD = 'rounded-xl border border-ink-700 bg-ink-900 p-4';
/**
 * Chart ink: categorical slots 1–3 (dark steps), validated as a set against
 * the ink-900 surface (#111418), all pairs, since lines cross. Slot 1 alone
 * is the single-series colour.
 */
export const SERIES_COLORS = ['#338ced', '#e76624', '#00a888'] as const;
export const SERIES = SERIES_COLORS[0];

export const fmt = (x: number | null | undefined, digits = 1) => (x == null ? '—' : x.toFixed(digits));
export const date = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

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
