import { create } from 'zustand';
import { loadBoardTheme, saveBoardTheme } from '../lib/boardTheme';

/** Appearance preferences, remembered in localStorage and applied live. */
interface PrefsState {
  boardTheme: string;
  setBoardTheme: (id: string) => void;
  /** Move sounds. */
  sound: boolean;
  setSound: (on: boolean) => void;
  /** Recorded meme sounds for check, mate, and a won or lost game; needs `sound`. */
  memeSounds: boolean;
  setMemeSounds: (on: boolean) => void;
}

const SOUND_KEY = 'revue.sound';
const MEME_KEY = 'revue.sound.memes';
function loadSwitch(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === 'on';
  } catch {
    return fallback;
  }
}
function saveSwitch(key: string, on: boolean) {
  try {
    localStorage.setItem(key, on ? 'on' : 'off');
  } catch {
    /* ignore */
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
  sound: loadSwitch(SOUND_KEY, true),
  setSound(sound) {
    saveSwitch(SOUND_KEY, sound);
    set({ sound });
  },
  memeSounds: loadSwitch(MEME_KEY, false),
  setMemeSounds(memeSounds) {
    saveSwitch(MEME_KEY, memeSounds);
    set({ memeSounds });
  },
}));

apply(usePrefs.getState().boardTheme);
