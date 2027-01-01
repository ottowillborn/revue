import { explainAt, type Explanation } from '../lib/review/explain';
import type { MoveReview, Review } from '../lib/review/review';
import type { Game } from '../lib/types';

/** A move's review object is replaced when anything the explanation reads changes, except the opening's name. */
const known = new WeakMap<MoveReview, { opening: string | undefined; explanation: Explanation | null }>();

/** `explainAt`, worked out once per move: it takes several milliseconds, and every step or graph hover asks for it. */
export function explained(game: Game, review: Review, i: number): Explanation | null {
  const move = review.moves[i];
  if (!move) return null;
  const opening = review.opening?.name;
  const hit = known.get(move);
  if (hit && hit.opening === opening) return hit.explanation;
  const explanation = explainAt(game, review, i);
  known.set(move, { opening, explanation });
  return explanation;
}
