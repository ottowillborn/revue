import { create } from 'zustand';
import { loadBoardTheme, saveBoardTheme } from '../lib/boardTheme';

/** Appearance preferences, remembered in localStorage and applied live. */
interface PrefsState {
  boardTheme: string;
  setBoardTheme: (id: string) => void;
}

function apply(theme: string) {
  if (typeof document !== 'undefined') document.documentElement.dataset.boardTheme = theme;
}

export const usePrefs = create<PrefsState>((set) => ({
  boardTheme: loadBoardTheme(),
  setBoardTheme(id) {
    const boardTheme = saveBoardTheme(id);
    apply(boardTheme);
    set({ boardTheme });
  },
}));

apply(usePrefs.getState().boardTheme);
