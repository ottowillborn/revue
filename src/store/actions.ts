import { useGame } from './game';
import { useReview } from './review';
import { useUi } from './ui';

/** Jump to the next key moment after the current position (Space). */
export function nextKeyMoment() {
  const { index, goto } = useGame.getState();
  const next = useReview.getState().review?.keyMoments.find((p) => p > index);
  useUi.getState().exitLine();
  if (next !== undefined) goto(next);
}
