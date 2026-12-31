import type { Game } from '../types';
import type { RecentGame } from '../chesscom';
import type { Review } from '../review/review';

/** A listed game whose analysis finished, for the player who played `info.userColor`. */
export type ReviewedListener = (info: RecentGame, username: string, game: Game, review: Review) => void;

const listeners = new Set<ReviewedListener>();

export function onGameReviewed(fn: ReviewedListener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Called by the recent-games queue when a game's quick pass, and later its full review, finishes. */
export function gameReviewed(info: RecentGame, username: string, game: Game, review: Review): void {
  for (const fn of listeners) {
    try {
      fn(info, username, game, review);
    } catch {
      /* a listener's failure never breaks the queue */
    }
  }
}
