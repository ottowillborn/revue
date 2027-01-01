import { create } from 'zustand';
import { useGame } from './game';
import { useReview } from './review';
import { useUi } from './ui';
import { useRetry } from './retry';
import { findMistake } from '../hooks/shortcuts';

/** Review-screen extras driven by the keyboard: the help dialog and auto-play. */
interface ShortcutState {
  helpOpen: boolean;
  autoplay: boolean;
  setHelp: (open: boolean) => void;
  toggleAutoplay: () => void;
  stopAutoplay: () => void;
  /** Plays the open side line by itself, after a moment to see its first arrow. */
  playLine: () => void;
}

export const AUTOPLAY_MS = 1100;
let timer: ReturnType<typeof setInterval> | null = null;

function clearTimer() {
  if (timer !== null) clearInterval(timer);
  timer = null;
}

/** One auto-play step; false when there is nothing left to play. */
function tick(): boolean {
  if (useRetry.getState().active) return false;
  const line = useUi.getState().sideline;
  if (line) {
    if (line.cursor >= line.moves.length) return false;
    useUi.getState().stepLine(1);
    return true;
  }
  const { game, index, goto } = useGame.getState();
  if (!game || index >= game.plies.length) return false;
  goto(index + 1);
  return true;
}

export const useShortcuts = create<ShortcutState>((set, get) => ({
  helpOpen: false,
  autoplay: false,
  setHelp: (helpOpen) => set({ helpOpen }),
  toggleAutoplay() {
    if (get().autoplay) {
      get().stopAutoplay();
      return;
    }
    // At the end of the game, start over.
    const { game, index, goto } = useGame.getState();
    if (game && !useUi.getState().sideline && index >= game.plies.length) goto(0);
    if (!tick()) return;
    set({ autoplay: true });
    clearTimer();
    timer = setInterval(() => {
      if (!tick()) get().stopAutoplay();
    }, AUTOPLAY_MS);
  },
  playLine() {
    if (!useUi.getState().sideline) return;
    clearTimer();
    set({ autoplay: true });
    timer = setInterval(() => {
      if (!tick()) get().stopAutoplay();
    }, AUTOPLAY_MS);
  },
  stopAutoplay() {
    clearTimer();
    if (get().autoplay) set({ autoplay: false });
  },
}));

// Leaving or replacing the game, or starting a retry, stops auto-play and closes the help.
useGame.subscribe((s, p) => {
  if (s.game !== p.game) {
    useShortcuts.getState().stopAutoplay();
    useShortcuts.getState().setHelp(false);
  }
});
// Leaving a side line stops it too, so the game doesn't start playing by itself.
useUi.subscribe((s, p) => {
  if (p.sideline && !s.sideline) useShortcuts.getState().stopAutoplay();
});
useRetry.subscribe((s) => {
  if (s.active) useShortcuts.getState().stopAutoplay();
});

/** Shows a move picked in the list, the graph or the key moments, leaving whatever else was on the board. */
export function showMove(ply: number) {
  useShortcuts.getState().stopAutoplay();
  if (useRetry.getState().active) useRetry.getState().exit();
  useUi.getState().exitLine();
  useGame.getState().goto(ply);
}

/** ↑/↓: jump to the previous/next mistake by the side at the bottom of the board (either side if it made none). */
export function jumpToMistake(dir: 1 | -1) {
  if (useRetry.getState().active) return;
  const { index, orientation, goto } = useGame.getState();
  const moves = useReview.getState().review?.moves ?? [];
  const line = useUi.getState().sideline;
  // From a side line, search from the position it branched off.
  const from = line ? line.baseIndex : index;
  const side = orientation === 'white' ? 'w' : 'b';
  // The bottom side's mistakes; if it made none, either side's.
  const own = findMistake(moves, -1, 1, side) !== null;
  const target = findMistake(moves, from, dir, own ? side : null);
  if (target === null) return;
  useUi.getState().exitLine();
  goto(target);
}
