import { stepMoment } from '../lib/review/moments';
import { useGame } from './game';
import { useReview } from './review';
import { useUi } from './ui';

/** Jumps to the next (1) or previous (−1) key moment of the review (K / Shift+K). */
export function jumpMoment(dir: 1 | -1) {
  const { index, goto } = useGame.getState();
  const ply = stepMoment(useReview.getState().review?.moments ?? [], index, dir);
  if (ply === undefined) return;
  useUi.getState().exitLine();
  goto(ply);
}
