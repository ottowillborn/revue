/** A ladder puzzle, from the Lichess puzzle database (see scripts/build-ladder.mjs). */
export interface LadderPuzzle {
  /** Lichess puzzle id. */
  id: string;
  /** Position before the opponent's move that sets the puzzle up. */
  fen: string;
  /** UCI moves: the opponent's set-up move, then the solution, alternating and ending on the player's move. */
  moves: string[];
  rating: number;
}

/** The final result of one puzzle. */
export interface LadderResult {
  puzzleId: string;
  /** False when the solution was shown. */
  solved: boolean;
  timeMs: number;
  mistakes: number;
  points: number;
  finishedAt: string;
}

export interface LadderRow {
  puzzle_id: string;
  solved: boolean;
  time_ms: number;
  mistakes: number;
  points: number;
  finished_at: string;
}

export const toLadderRow = (r: LadderResult): LadderRow => ({
  puzzle_id: r.puzzleId,
  solved: r.solved,
  time_ms: r.timeMs,
  mistakes: r.mistakes,
  points: r.points,
  finished_at: r.finishedAt,
});

export const fromLadderRow = (r: LadderRow): LadderResult => ({
  puzzleId: r.puzzle_id,
  solved: r.solved,
  timeMs: r.time_ms,
  mistakes: r.mistakes,
  points: r.points,
  finishedAt: r.finished_at,
});
