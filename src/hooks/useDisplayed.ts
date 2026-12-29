import { useGame } from '../store/game';
import { lineFen, useUi } from '../store/ui';
import { fenAt, type Ply } from '../lib/types';
import type { MoveReview } from '../lib/review/review';
import { useReview } from '../store/review';

export interface Displayed {
  fen: string;
  /** Last move squares (from, to). */
  lastMove?: [string, string];
  /** Game position index, or null when showing a side line. */
  gameIndex: number | null;
  ply?: Ply;
  move?: MoveReview;
  inLine: boolean;
  /** Showing a graph-hover preview rather than the current position. */
  previewing: boolean;
}

/** What the board is showing: a side line, a graph preview, or the game position. */
export function useDisplayed(): Displayed {
  const game = useGame((s) => s.game)!;
  const index = useGame((s) => s.index);
  const preview = useUi((s) => s.previewIndex);
  const line = useUi((s) => s.sideline);
  const review = useReview((s) => s.review);

  if (line) {
    const mv = line.cursor > 0 ? line.moves[line.cursor - 1] : undefined;
    const base = line.baseIndex > 0 ? game.plies[line.baseIndex - 1] : undefined;
    return {
      fen: lineFen(line),
      lastMove: mv ? [mv.uci.slice(0, 2), mv.uci.slice(2, 4)] : base ? [base.from, base.to] : undefined,
      gameIndex: null,
      inLine: true,
      previewing: false,
    };
  }
  const i = preview ?? index;
  const ply = i > 0 ? game.plies[i - 1] : undefined;
  return {
    fen: fenAt(game, i),
    lastMove: ply ? [ply.from, ply.to] : undefined,
    gameIndex: i,
    ply,
    move: i > 0 ? review?.moves[i - 1] : undefined,
    inLine: false,
    previewing: preview !== null && preview !== index,
  };
}
