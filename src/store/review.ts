import { create } from 'zustand';
import { buildReview, type Review, type ReviewMemo } from '../lib/review/review';
import { EMPTY_BOOK, loadOpeningBook, type OpeningBook } from '../lib/review/book';
import { useAnalysis } from './analysis';
import { useGame } from './game';

interface ReviewState {
  review: Review | null;
  book: OpeningBook;
}

/** Derived: the review rebuilt from streamed evaluations (memoized per ply). */
export const useReview = create<ReviewState>(() => ({ review: null, book: EMPTY_BOOK }));

let memo: ReviewMemo = new Map();
let memoKey: string | null = null;

function recompute() {
  const game = useGame.getState().game;
  const { evals, gameKey } = useAnalysis.getState();
  if (!game || gameKey !== game.key) {
    if (useReview.getState().review) useReview.setState({ review: null });
    return;
  }
  const book = useReview.getState().book;
  const key = game.key + (book === EMPTY_BOOK ? '|nobook' : '');
  if (key !== memoKey) {
    memo = new Map();
    memoKey = key;
  }
  useReview.setState({ review: buildReview(game, evals, book, memo) });
}

useAnalysis.subscribe((s, p) => {
  if (s.evals !== p.evals || s.gameKey !== p.gameKey) recompute();
});
useGame.subscribe((s, p) => {
  if (s.game !== p.game) recompute();
});
void loadOpeningBook().then((book) => {
  useReview.setState({ book });
  recompute();
});
