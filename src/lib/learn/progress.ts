import type { Side } from '../types';
import { isDue } from '../train/schedule';
import type { Schedule } from '../train/types';
import { lineId, type BookLine } from './lines';

/** Which lines a player has learned, by lineId, in this browser. Same boxes and intervals as the puzzles. */
export type Progress = Record<string, Schedule>;

/** Lines per session. */
export const LINES_PER_SESSION = 3;

const storageKey = (player: string | null) => `revue:lines:${player ?? 'guest'}`;

export function loadProgress(player: string | null): Progress {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(storageKey(player)) ?? 'null');
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Progress) : {};
  } catch {
    return {};
  }
}

export function saveProgress(player: string | null, progress: Progress) {
  try {
    localStorage.setItem(storageKey(player), JSON.stringify(progress));
  } catch {
    // Storage full or blocked: this visit still works from memory.
  }
}

/** Learned lines due again, then new ones in order; with neither, whatever is due soonest. */
export function pickLines(lines: readonly BookLine[], side: Side, progress: Progress, now: number, size = LINES_PER_SESSION): BookLine[] {
  const at = (l: BookLine) => progress[lineId(side, l)];
  const byDue = (a: BookLine, b: BookLine) => at(a)!.due - at(b)!.due;
  const due = lines.filter((l) => at(l) && isDue(at(l)!, now)).sort(byDue);
  const fresh = lines.filter((l) => !at(l));
  const picked = [...due, ...fresh];
  return (picked.length ? picked : [...lines].sort(byDue)).slice(0, size);
}
