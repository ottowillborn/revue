import { create } from 'zustand';
import type { Side } from '../lib/types';
import { findOpening, lineId, linesFor, loadLines, type BookLine, type BookOpening } from '../lib/learn/lines';
import { loadProgress, pickLines, progressKey, saveProgress, type Progress } from '../lib/learn/progress';
import { newSchedule, practise } from '../lib/train/schedule';
import { useAccount, type View } from './account';
import { useRecent } from './recent';
import { trainPlayer, useTrain } from './train';

/** Learning openings: the opening being looked at and the lines being played. */
export interface LineSession {
  lines: BookLine[];
  index: number;
  /** Played from memory without a miss; null until then. */
  results: (boolean | null)[];
}

interface LearnState {
  openings: BookOpening[];
  status: 'idle' | 'loading' | 'ready' | 'error';
  opening: BookOpening | null;
  side: Side;
  /** The page the opening was opened from; Back returns there. */
  from: View;
  progress: Progress;
  session: LineSession | null;
  load: () => Promise<void>;
  /** Shows an opening by book or Chess.com name, from its usual side unless given one. */
  open: (name: string, side?: Side) => void;
  setSide: (side: Side) => void;
  close: () => void;
  /** Starts the next lines, or just `line`. */
  start: (line?: BookLine) => void;
  /** Records the current line, once. */
  finish: (right: boolean) => void;
  next: () => void;
  end: () => void;
}

export const learnDeps = { now: () => Date.now(), load: loadLines };

const player = () => trainPlayer(useAccount.getState(), useRecent.getState());

export const useLearn = create<LearnState>((set, get) => ({
  openings: [],
  status: 'idle',
  opening: null,
  side: 'w',
  from: 'train',
  progress: {},
  session: null,

  async load() {
    if (get().status === 'loading' || get().status === 'ready') return;
    set({ status: 'loading' });
    try {
      set({ openings: await learnDeps.load(), status: 'ready' });
    } catch {
      set({ status: 'error' });
    }
  },

  open(name, side) {
    const opening = findOpening(get().openings, name);
    if (!opening) return;
    useTrain.getState().end();
    set({ opening, side: side ?? opening.side, from: useAccount.getState().view, session: null, progress: loadProgress(player()) });
  },
  setSide: (side) => set({ side }),
  close: () => set({ opening: null, session: null }),

  start(line) {
    const { opening, side, progress } = get();
    if (!opening) return;
    const lines = line ? [line] : pickLines(linesFor(opening, side), side, progress, learnDeps.now());
    if (lines.length) set({ session: { lines, index: 0, results: lines.map(() => null) } });
  },

  finish(right) {
    const { session, side, progress } = get();
    const line = session?.lines[session.index];
    if (!session || !line || session.results[session.index] !== null) return;
    const now = learnDeps.now();
    const id = lineId(side, line);
    const updated = { ...progress, [id]: practise(progress[id] ?? newSchedule(now), right, now) };
    set({ progress: updated, session: { ...session, results: session.results.map((r, i) => (i === session.index ? right : r)) } });
    saveProgress(player(), updated);
  },
  next() {
    const s = get().session;
    if (s && s.index < s.lines.length) set({ session: { ...s, index: s.index + 1 } });
  },
  end: () => set({ session: null }),
}));

// Always the current player's progress: what's due shows outside the opening's page too.
let progressOf: string | null | undefined;
function followPlayer() {
  const p = player();
  if (p === progressOf) return;
  progressOf = p;
  useLearn.setState({ progress: loadProgress(p) });
}
followPlayer();
useAccount.subscribe(followPlayer);
useRecent.subscribe(followPlayer);

// Lines played in another tab.
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    if (e.key === progressKey(player())) useLearn.setState({ progress: loadProgress(player()) });
  });

// Leaving Train closes the opening, so coming back starts at the overview.
useAccount.subscribe((s, p) => {
  if (s.view !== p.view && s.view !== 'train') useLearn.getState().close();
});
