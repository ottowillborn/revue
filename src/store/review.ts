import { create } from 'zustand';
import { buildReview, type Review } from '../lib/review/review';
import { EMPTY_BOOK, loadOpeningBook, type OpeningBook } from '../lib/review/book';
import { useAnalysis } from './analysis';
import { useGame } from './game';
import { memoFor } from './memos';

interface ReviewState {
  review: Review | null;
  book: OpeningBook;
}

/** Derived: the review rebuilt from streamed evaluations (memoized per ply). */
export const useReview = create<ReviewState>(() => ({ review: null, book: EMPTY_BOOK }));

/** Labels wait for the opening book: without it, book moves would first show another label. */
let bookSettled = false;

function recompute() {
  const game = useGame.getState().game;
  const { evals, gameKey, settings } = useAnalysis.getState();
  if (!game || gameKey !== game.key || !bookSettled) {
    if (useReview.getState().review) useReview.setState({ review: null });
    return;
  }
  const book = useReview.getState().book;
  useReview.setState({ review: buildReview(game, evals, book, memoFor(game.key, settings)) });
}

useAnalysis.subscribe((s, p) => {
  if (s.evals !== p.evals || s.gameKey !== p.gameKey) recompute();
});
useGame.subscribe((s, p) => {
  if (s.game !== p.game) recompute();
});
void loadOpeningBook()
  .catch(() => EMPTY_BOOK)
  .then((book) => {
    bookSettled = true;
    useReview.setState({ book });
    recompute();
  });
