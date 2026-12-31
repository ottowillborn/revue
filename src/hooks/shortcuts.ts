import type { Label } from '../lib/review/config';
import type { Side } from '../lib/types';

/** Review shortcut names, as dispatched by useKeyboard. */
export type ShortcutName =
  | 'left'
  | 'right'
  | 'home'
  | 'end'
  | 'up'
  | 'down'
  | 'flip'
  | 'space'
  | 'escape'
  | 'help'
  | 'momentNext'
  | 'momentPrev';

/** KeyboardEvent.key → shortcut. Letters are matched case-insensitively except where Shift changes the meaning. */
export const KEY_MAP: Readonly<Record<string, ShortcutName>> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Home: 'home',
  End: 'end',
  ArrowUp: 'up',
  ArrowDown: 'down',
  f: 'flip',
  F: 'flip',
  ' ': 'space',
  Escape: 'escape',
  '?': 'help',
  k: 'momentNext',
  K: 'momentPrev',
};

/** Shown in the help dialog, in this order. */
export const SHORTCUT_HELP: readonly { keys: string[]; label: string }[] = [
  { keys: ['←', '→'], label: 'Previous / next move' },
  { keys: ['Home', 'End'], label: 'First / last move' },
  { keys: ['↑', '↓'], label: 'Previous / next mistake (side at the bottom)' },
  { keys: ['k', 'Shift+K'], label: 'Next / previous key moment' },
  { keys: ['Space'], label: 'Auto-play on / off (in retry: next mistake)' },
  { keys: ['F'], label: 'Flip board' },
  { keys: ['Esc'], label: 'Leave side line or retry, else back to the list' },
  { keys: ['?'], label: 'This help' },
];

interface KeyLike {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  target?: EventTarget | null;
}

/** True when the event comes from somewhere the user is typing. */
export function isTyping(target: EventTarget | null | undefined): boolean {
  const t = target as { tagName?: string; isContentEditable?: boolean } | null | undefined;
  if (!t) return false;
  return t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable === true;
}

/** The shortcut for a keydown, or null (typing, modifier chords, unmapped keys). */
export function shortcutFor(e: KeyLike): ShortcutName | null {
  if (isTyping(e.target)) return null;
  if (e.metaKey || e.ctrlKey || e.altKey) return null;
  return KEY_MAP[e.key] ?? null;
}

/** Labels ↑/↓ stop at. */
export const MISTAKE_LABELS: ReadonlySet<Label> = new Set<Label>(['inaccuracy', 'mistake', 'miss', 'blunder']);

/**
 * The position index (= ply) of the next (`dir` 1) or previous (-1) mistake
 * by `side` strictly after/before position `index`; `side` null = either side.
 */
export function findMistake(
  moves: readonly ({ ply: number; color: Side; label: Label } | undefined)[],
  index: number,
  dir: 1 | -1,
  side: Side | null,
): number | null {
  const hits = moves
    .filter((m): m is NonNullable<typeof m> => !!m && MISTAKE_LABELS.has(m.label) && (side === null || m.color === side))
    .map((m) => m.ply);
  if (dir === 1) return hits.find((p) => p > index) ?? null;
  for (let i = hits.length - 1; i >= 0; i--) if (hits[i]! < index) return hits[i]!;
  return null;
}

/** Tooltip naming a button's key. None on touch screens, where a long press would show it. */
export function keyTitle(label: string, key: string): string | undefined {
  return window.matchMedia('(pointer: fine)').matches ? `${label} (${key})` : undefined;
}
