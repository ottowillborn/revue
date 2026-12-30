import { create } from 'zustand';
import { markTutorialSeen, tutorialSeen } from '../lib/tutorial/seen';

/** The how-to tutorial: offered once to a new account, and replayable from Settings. */
interface TutorialState {
  /** Opened by hand. */
  open: boolean;
  /** New account still to be shown it; it waits for the home page rather than covering a game. */
  welcome: string | null;
  start: () => void;
  offer: (user: string) => void;
  /** Closing it any way (finish, skip, Esc) counts as seen. */
  close: (user: string | undefined) => void;
  reset: () => void;
}

export const useTutorial = create<TutorialState>((set) => ({
  open: false,
  welcome: null,
  start: () => set({ open: true }),
  offer: (user) => {
    if (!tutorialSeen(user)) set({ welcome: user });
  },
  close: (user) => {
    if (user) markTutorialSeen(user);
    set({ open: false, welcome: null });
  },
  reset: () => set({ open: false, welcome: null }),
}));
