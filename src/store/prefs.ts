import { create } from 'zustand';
import { loadBoardTheme, saveBoardTheme } from '../lib/boardTheme';

/** Appearance preferences, remembered in localStorage and applied live. */
interface PrefsState {
  boardTheme: string;
  setBoardTheme: (id: string) => void;
  /** Move sounds. */
  sound: boolean;
  setSound: (on: boolean) => void;
}

const SOUND_KEY = 'revue.sound';
function loadSound(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== 'off';
  } catch {
    return true;
  }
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
  sound: loadSound(),
  setSound(sound) {
    try {
      localStorage.setItem(SOUND_KEY, sound ? 'on' : 'off');
    } catch {
      /* ignore */
    }
    set({ sound });
  },
}));

apply(usePrefs.getState().boardTheme);
