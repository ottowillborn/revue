import { create } from 'zustand';
import { useGame } from './game';

export interface LineMove {
  san: string;
  uci: string;
  /** FEN after this move. */
  after: string;
}

/** A side line hanging off a game position: an engine line being stepped, or the user exploring. */
export interface Sideline {
  /** Game position index the line starts from. */
  baseIndex: number;
  startFen: string;
  moves: LineMove[];
  /** Number of line moves currently applied (0 = startFen). */
  cursor: number;
  source: 'engine' | 'explore';
  /** What the line is about, for the coach panel. */
  title: string;
  /** The point being shown, in words. */
  note?: string;
  /** `punish`: the opponent's reply to a mistake. `better`: what should have been played. */
  shows?: 'punish' | 'better';
}

interface UiState {
  /** Position index previewed by hovering the graph (board shows it while set). */
  previewIndex: number | null;
  sideline: Sideline | null;
  setPreview: (i: number | null) => void;
  startLine: (line: Omit<Sideline, 'cursor'>, cursor: number) => void;
  stepLine: (delta: number) => void;
  setLineCursor: (cursor: number) => void;
  /** Adds a move at the cursor, dropping anything after it. */
  pushLineMove: (mv: LineMove) => void;
  exitLine: () => void;
}

export const useUi = create<UiState>((set, get) => ({
  previewIndex: null,
  sideline: null,
  setPreview: (i) => {
    if (get().previewIndex !== i) set({ previewIndex: i });
  },
  startLine: (line, cursor) => set({ sideline: { ...line, cursor: Math.max(0, Math.min(line.moves.length, cursor)) }, previewIndex: null }),
  stepLine: (delta) => {
    const s = get().sideline;
    if (!s) return;
    const cursor = Math.max(0, Math.min(s.moves.length, s.cursor + delta));
    if (cursor !== s.cursor) set({ sideline: { ...s, cursor } });
  },
  setLineCursor: (cursor) => {
    const s = get().sideline;
    if (s) set({ sideline: { ...s, cursor: Math.max(0, Math.min(s.moves.length, cursor)) } });
  },
  pushLineMove: (mv) => {
    const s = get().sideline;
    if (!s) return;
    const moves = [...s.moves.slice(0, s.cursor), mv];
    set({ sideline: { ...s, moves, cursor: moves.length, source: 'explore' } });
  },
  exitLine: () => {
    if (get().sideline) set({ sideline: null });
  },
}));

export function lineFen(s: Sideline): string {
  return s.cursor === 0 ? s.startFen : s.moves[s.cursor - 1]!.after;
}

// Leaving the game (or loading another) drops any side line and preview.
useGame.subscribe((s, p) => {
  if (s.game !== p.game) useUi.setState({ sideline: null, previewIndex: null });
});
