import { create } from 'zustand';
import type { Game, Side } from '../lib/types';
import { parsePgn, summarizeGames, PgnError, type GameSummary } from '../lib/pgn';

export type Orientation = 'white' | 'black';

interface GameState {
  game: Game | null;
  /** Games found in a multi-game file, waiting for the user to pick one. */
  picker: GameSummary[] | null;
  importError: string | null;
  /** Current position index: 0 = start, n = after ply n. */
  index: number;
  orientation: Orientation;
  /** The side the listed player had, when the game came from a player's list. */
  player: Side | null;
  /** False during key auto-repeat so the board jumps instead of animating. */
  animate: boolean;

  importText: (text: string) => void;
  pickGame: (summary: GameSummary) => void;
  /** Opens an already-parsed game (e.g. from the Chess.com list). */
  openGame: (game: Game, orientation?: Orientation, player?: Side | null) => void;
  closeGame: () => void;
  goto: (i: number, animate?: boolean) => void;
  step: (delta: number, animate?: boolean) => void;
  flip: () => void;
}

export const useGame = create<GameState>((set, get) => ({
  game: null,
  picker: null,
  importError: null,
  index: 0,
  orientation: 'white',
  player: null,
  animate: true,

  importText(text) {
    try {
      const games = summarizeGames(text);
      if (games.length === 0) throw new PgnError('Nothing to read: the PGN is empty.');
      if (games.length > 1) {
        // Validate lazily: only the picked game is parsed.
        set({ picker: games, importError: null });
        return;
      }
      loadGame(parsePgn(games[0]!.text));
    } catch (e) {
      set({ importError: e instanceof Error ? e.message : String(e), picker: null });
    }
  },

  pickGame(summary) {
    try {
      loadGame(parsePgn(summary.text));
    } catch (e) {
      // The file's other games can still be picked.
      set({ importError: e instanceof Error ? e.message : String(e) });
    }
  },

  openGame(game, orientation = 'white', player = null) {
    loadGame(game, orientation, player);
  },

  closeGame() {
    set({ game: null, picker: null, index: 0, importError: null });
  },

  goto(i, animate = true) {
    const g = get().game;
    if (!g) return;
    const index = Math.max(0, Math.min(g.plies.length, i));
    if (index !== get().index || animate !== get().animate) set({ index, animate });
  },

  step(delta, animate = true) {
    get().goto(get().index + delta, animate);
  },

  flip() {
    set((s) => ({ orientation: s.orientation === 'white' ? 'black' : 'white' }));
  },
}));

function loadGame(game: Game, orientation: Orientation = 'white', player: Side | null = null) {
  useGame.setState({
    game,
    picker: null,
    importError: null,
    index: 0,
    animate: true,
    orientation,
    player,
  });
  for (const fn of gameListeners) fn(game);
}

type GameListener = (game: Game) => void;
const gameListeners = new Set<GameListener>();
/** Lets other stores (analysis) react to a new game without circular imports. */
export function onGameLoaded(fn: GameListener): () => void {
  gameListeners.add(fn);
  return () => gameListeners.delete(fn);
}
