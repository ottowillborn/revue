import { LABEL_CONFIG as C, type Label } from './config';

export interface ClassifyInput {
  /** The position after the move is in the opening book (and every earlier move was book). */
  inBook: boolean;
  /** Legal moves in the position before the move. */
  legalMoves: number;
  /** The engine's first choice was played. */
  playedBest: boolean;
  /** Win% lost, mover POV (0 if playedBest). */
  loss: number;
  /** Mover's win% after the move. */
  winAfter: number;
  /** Mover's win% for the engine's best line. */
  bestWin: number;
  /** Mover's win% for the second-best line, if the engine produced one. */
  secondWin?: number;
  /** Net material the opponent can win by SEE after the move, minus what the move captured. */
  sacrifice: number;
  /** The move recaptures on the square where the opponent just captured. */
  simpleRecapture: boolean;
}

/** Labels in priority order: book, forced, brilliant, great, best, then by loss. */
export function classify(i: ClassifyInput): Label {
  if (i.inBook) return 'book';
  if (i.legalMoves === 1) return 'forced';
  if (
    i.loss < C.brilliantMaxLoss &&
    i.sacrifice >= C.brilliantMinSacrifice &&
    i.winAfter >= C.brilliantMinWinAfter &&
    i.secondWin !== undefined &&
    i.secondWin < C.brilliantMaxSecondWin
  ) {
    return 'brilliant';
  }
  if (i.playedBest && i.secondWin !== undefined && i.bestWin - i.secondWin >= C.greatMinGap && !i.simpleRecapture) {
    return 'great';
  }
  if (i.playedBest) return 'best';
  if (i.loss < C.excellentMaxLoss) return 'excellent';
  if (i.loss < C.goodMaxLoss) return 'good';
  if (i.loss < C.inaccuracyMaxLoss) return 'inaccuracy';
  if (i.loss < C.mistakeMaxLoss) return 'mistake';
  return 'blunder';
}
