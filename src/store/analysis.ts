import { create } from 'zustand';
import type { Game } from '../lib/types';
import { analyzeGame, type Analysis } from '../engine/analyze';
import { getPool } from '../engine/instance';
import { DEFAULT_ENGINE_SETTINGS, type EngineSettings, type PositionEval } from '../engine/types';
import { onGameLoaded, useGame } from './game';

const SETTINGS_KEY = 'revue.engine';
const BACKGROUND_KEY = 'revue.backgroundReview';

function loadBackground(): boolean {
  try {
    return localStorage.getItem(BACKGROUND_KEY) !== 'off';
  } catch {
    return true;
  }
}

function loadSettings(): EngineSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return { ...DEFAULT_ENGINE_SETTINGS, ...(JSON.parse(raw) as Partial<EngineSettings>) };
  } catch {
    /* ignore */
  }
  return DEFAULT_ENGINE_SETTINGS;
}

interface AnalysisState {
  gameKey: string | null;
  evals: (PositionEval | undefined)[];
  done: number;
  total: number;
  status: 'idle' | 'running' | 'done' | 'error';
  fromCache: boolean;
  error: string | null;
  settings: EngineSettings;
  /** Run the full review of listed games in the background, after their quick pass. */
  backgroundReview: boolean;
  start: (game: Game) => void;
  stop: () => void;
  setSettings: (s: Partial<EngineSettings>) => void;
  setBackgroundReview: (on: boolean) => void;
}

let current: Analysis | null = null;

export const useAnalysis = create<AnalysisState>((set, get) => ({
  gameKey: null,
  evals: [],
  done: 0,
  total: 0,
  status: 'idle',
  fromCache: false,
  error: null,
  settings: typeof localStorage === 'undefined' ? DEFAULT_ENGINE_SETTINGS : loadSettings(),
  backgroundReview: typeof localStorage === 'undefined' ? true : loadBackground(),

  start(game) {
    void current?.cancel();
    const total = game.plies.length + 1;
    set({ gameKey: game.key, evals: new Array(total), done: 0, total, status: 'running', fromCache: false, error: null });
    const a = analyzeGame(getPool(), game, get().settings, {
      onEval(i, ev) {
        if (current !== a) return;
        set((s) => {
          const evals = s.evals.slice();
          const had = evals[i] !== undefined;
          evals[i] = ev;
          return { evals, done: had ? s.done : s.done + 1 };
        });
      },
      onDone(_evals, fromCache) {
        if (current !== a) return;
        set({ status: 'done', fromCache });
      },
      onError(err) {
        if (current !== a) return;
        set({ status: 'error', error: err instanceof Error ? err.message : String(err) });
      },
    });
    current = a;
  },

  stop() {
    void current?.cancel();
    current = null;
    set({ status: 'idle', gameKey: null, evals: [], done: 0, total: 0 });
  },

  setSettings(partial) {
    const settings = { ...get().settings, ...partial };
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      /* ignore */
    }
    set({ settings });
    const g = useGame.getState().game;
    if (g) get().start(g);
  },

  setBackgroundReview(on) {
    try {
      localStorage.setItem(BACKGROUND_KEY, on ? 'on' : 'off');
    } catch {
      /* ignore */
    }
    set({ backgroundReview: on });
  },
}));

// A new game cancels the old analysis before anything else happens.
onGameLoaded((game) => useAnalysis.getState().start(game));
useGame.subscribe((s, prev) => {
  if (prev.game && !s.game) useAnalysis.getState().stop();
});
