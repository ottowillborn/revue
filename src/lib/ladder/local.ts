import type { LadderResult } from './types';

/**
 * What the ladder keeps in localStorage, per user: results that haven't
 * reached the account yet, and the clock of the puzzle in progress (so
 * leaving or reloading doesn't reset it).
 */

export interface LadderClock {
  puzzleId: string;
  timeMs: number;
  mistakes: number;
}

export const pendingKey = (user: string) => `revue:ladder:pending:${user}`;
const clockKey = (user: string) => `revue:ladder:clock:${user}`;

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: this visit still works from memory.
  }
}

export function loadPending(user: string): LadderResult[] {
  const v = read<LadderResult[]>(pendingKey(user));
  return Array.isArray(v) ? v : [];
}
export const savePending = (user: string, results: LadderResult[]) => write(pendingKey(user), results.length ? results : null);

export function loadClock(user: string, puzzleId: string): LadderClock {
  const v = read<LadderClock>(clockKey(user));
  return v?.puzzleId === puzzleId ? v : { puzzleId, timeMs: 0, mistakes: 0 };
}
export const saveClock = (user: string, clock: LadderClock | null) => write(clockKey(user), clock);
