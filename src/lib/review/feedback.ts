import { Chess } from 'chess.js';
import type { PositionEval } from '../../engine/types';
import type { Game, Ply } from '../types';
import { EMPTY_BOOK, type OpeningBook } from './book';
import { LABEL_CONFIG } from './config';
import { defaultExplainer, type Explanation } from './explain';
import { exchangeStart } from './motifs';
import { reviewMove, type MoveReview } from './review';

export interface MoveFeedback {
  ply: Ply;
  review: MoveReview;
  explanation: Explanation;
  /** Evaluation of the position after the move. */
  after: PositionEval;
}

/** The moves played from `startFen` as a game, stopping at the first illegal one. */
export function lineGame(startFen: string, ucis: readonly string[]): Game {
  const chess = new Chess(startFen);
  const plies: Ply[] = [];
  for (const uci of ucis) {
    const moveNumber = chess.moveNumber();
    try {
      const mv = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      plies.push({
        ply: plies.length + 1,
        moveNumber,
        color: mv.color,
        san: mv.san,
        uci,
        from: mv.from,
        to: mv.to,
        piece: mv.piece,
        captured: mv.captured,
        promotion: mv.promotion,
        before: mv.before,
        after: mv.after,
      });
    } catch {
      break;
    }
  }
  return { headers: {}, startFen, plies, result: '*', white: 'White', black: 'Black', key: `${startFen}|${ucis.join(' ')}` };
}

/** Labels and explains the last move of a tried line, as a game review would. */
export function tryFeedback(
  line: Game,
  before: PositionEval,
  after: PositionEval,
  book: OpeningBook = EMPTY_BOOK,
  prevBefore?: PositionEval,
): MoveFeedback {
  const i = line.plies.length - 1;
  const ply = line.plies[i]!;
  const review = reviewMove(line, i, before, after, book.has(ply.after), prevBefore);
  const explanation = defaultExplainer.explain({ ply, review, before, after, opening: book.name(ply.after), base: exchangeStart(line.plies, i) });
  return { ply, review, explanation, after };
}

/**
 * Why a wrong try in an unsolved puzzle is wrong, without naming the answer:
 * what the reply does to it, else how much it costs.
 */
export function whyWrong({ ply, review, explanation }: Pick<MoveFeedback, 'ply' | 'review' | 'explanation'>): string {
  if (explanation.lineFrom === ply.after && explanation.kind !== 'engine-line') return explanation.text;
  if (review.pointsLost < LABEL_CONFIG.goodMaxLoss) return 'It’s playable, but not the move to find.';
  return `Win chance drops from ${Math.round(review.winBefore)}% to ${Math.round(review.winAfter)}%.`;
}
