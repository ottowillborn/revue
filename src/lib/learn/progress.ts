import type { Side } from '../types';
import { isDue } from '../train/schedule';
import type { Schedule } from '../train/types';
import { lineId, linesFor, type BookLine, type BookOpening } from './lines';

/** Which lines a player has learned, by lineId, in this browser. Same boxes and intervals as the puzzles. */
export type Progress = Record<string, Schedule>;

/** Lines per session. */
export const LINES_PER_SESSION = 3;

export const progressKey = (player: string | null) => `revue:lines:${player ?? 'guest'}`;

export function loadProgress(player: string | null): Progress {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(progressKey(player)) ?? 'null');
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Progress) : {};
  } catch {
    return {};
  }
}

export function saveProgress(player: string | null, progress: Progress) {
  try {
    localStorage.setItem(progressKey(player), JSON.stringify(progress));
  } catch {
    // Storage full or blocked: this visit still works from memory.
  }
}

export interface DueOpening {
  opening: BookOpening;
  side: Side;
  due: number;
}
/** Openings with learned lines due, each line counted once, under the most specific opening that has it. */
export function dueOpenings(openings: readonly BookOpening[], progress: Progress, now: number): DueOpening[] {
  const left = new Set(Object.keys(progress).filter((id) => isDue(progress[id]!, now)));
  const out: DueOpening[] = [];
  if (!left.size) return out;
  for (const opening of [...openings].sort((a, b) => b.root.length - a.root.length)) {
    for (const side of ['w', 'b'] as const) {
      const ids = linesFor(opening, side).map((l) => lineId(side, l)).filter((id) => left.has(id));
      if (ids.length) out.push({ opening, side, due: ids.length });
      for (const id of ids) left.delete(id);
    }
  }
  return out.sort((a, b) => b.due - a.due);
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
