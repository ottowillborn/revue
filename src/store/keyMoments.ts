import { useMemo } from 'react';
import { create } from 'zustand';
import { highlights, stepMoment, type KeyMoment } from '../lib/review/moments';
import type { Side } from '../lib/types';
import type { Review } from '../lib/review/review';
import { useGame } from './game';
import { playerSide, usePlayerSide } from './player';
import { useReview } from './review';
import { useUi } from './ui';

/** Show both players' moments even when we know which side is yours. */
export const useMomentScope = create<{ both: boolean }>(() => ({ both: false }));

const momentsOf = (review: Review | null, side: Side | null, both: boolean): KeyMoment[] =>
  review?.complete ? highlights(review.moves, both ? null : side) : [];

/** The moments listed in the review, ringed on the graph and stepped through with K. */
export function useMoments(): KeyMoment[] {
  const review = useReview((s) => s.review);
  const side = usePlayerSide();
  const both = useMomentScope((s) => s.both);
  return useMemo(() => momentsOf(review, side, both), [review, side, both]);
}

/** Jumps to the next (1) or previous (−1) key moment of the review (K / Shift+K). */
export function jumpMoment(dir: 1 | -1) {
  const { index, goto } = useGame.getState();
  const moments = momentsOf(useReview.getState().review, playerSide(), useMomentScope.getState().both);
  const ply = stepMoment(moments, index, dir);
  if (ply === undefined) return;
  useUi.getState().exitLine();
  goto(ply);
}

useGame.subscribe((s, p) => {
  if (s.game !== p.game) useMomentScope.setState({ both: false });
});
