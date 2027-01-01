import type { TrainItem } from '../../lib/train/types';

export const CARD = 'rounded-xl border border-ink-700 bg-ink-900 p-4';
/** Board beside the card on a wide screen or a phone on its side, else above it. */
export const PLAY = 'mt-3 flex flex-col gap-3 sm:gap-4 lg:flex-row lg:items-start sm:max-lg:[@media(max-height:560px)]:flex-row sm:max-lg:[@media(max-height:560px)]:items-start';
export const PLAY_BOARD =
  'mx-auto w-full max-w-[max(280px,calc(100svh-230px))] lg:mx-0 lg:max-w-[min(600px,calc(100svh-150px))] lg:flex-1 sm:max-lg:[@media(max-height:560px)]:max-w-[max(280px,calc(100svh-150px))] sm:max-lg:[@media(max-height:560px)]:shrink-0';
export const PLAY_CARD = `${CARD} flex w-full min-w-0 flex-col lg:w-80 lg:shrink-0`;
/** The buttons of a finished puzzle go right under the board on a phone, so it stays in view. */
export const FINISHED = 'mb-3 max-lg:order-first lg:mt-4 lg:mb-0';

/** For a button that appears: focuses it without scrolling the board away. */
export const focusQuietly = (el: HTMLElement | null) => el?.focus({ preventScroll: true });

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
