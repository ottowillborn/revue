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

/** Evaluations that come in quick succession (saved ones, all at once) are shown together: each update rebuilds the review. */
const SHOW_EVERY_MS = 50;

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
    let pending = new Map<number, PositionEval>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let shownAt = 0;
    const show = () => {
      clearTimeout(timer);
      timer = undefined;
      if (current !== a || !pending.size) return;
      const batch = pending;
      pending = new Map();
      shownAt = Date.now();
      set((s) => {
        const evals = s.evals.slice();
        let { done } = s;
        for (const [i, ev] of batch) {
          if (evals[i] === undefined) done++;
          evals[i] = ev;
        }
        return { evals, done };
      });
    };
    const a = analyzeGame(getPool(), game, get().settings, {
      onEval(i, ev) {
        pending.set(i, ev);
        timer ??= setTimeout(show, Math.max(0, shownAt + SHOW_EVERY_MS - Date.now()));
      },
      onDone(_evals, fromCache) {
        show();
        if (current !== a) return;
        set({ status: 'done', fromCache });
      },
      onError(err) {
        show();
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

// A review that failed (the engine couldn't be downloaded, say) starts again with the connection.
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    const { game } = useGame.getState();
    if (game && useAnalysis.getState().status === 'error') useAnalysis.getState().start(game);
  });
}
