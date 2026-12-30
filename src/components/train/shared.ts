import type { TrainItem } from '../../lib/train/types';

export const CARD = 'rounded-xl border border-ink-700 bg-ink-900 p-4';
export const PRIMARY =
  'inline-flex items-center justify-center gap-1.5 rounded-lg bg-ember px-4 py-2 text-sm font-medium text-ink-950 hover:opacity-90 disabled:opacity-40 pointer-coarse:min-h-11';
export const SECONDARY =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-ink-700 px-4 py-2 text-sm text-ink-100 hover:bg-ink-800 disabled:opacity-40 pointer-coarse:min-h-11';

export function shortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime()) || d.getTime() === 0) return '';
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
}

/** "14." or "14…" for the move to find. */
export function moveNo(item: TrainItem): string {
  const n = Math.ceil(item.ply / 2);
  return item.side === 'w' ? `${n}.` : `${n}…`;
}

export function gameLine(item: TrainItem): string {
  return [`vs ${item.meta.opponent}`, shortDate(item.meta.date), item.meta.timeClass !== 'unknown' ? item.meta.timeClass : '']
    .filter(Boolean)
    .join(' · ');
}
