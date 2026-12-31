/**
 * Every classification threshold lives here.
 *
 * Labels are graded in expected points (0–100, `pointsFor`): a flatter curve
 * than the win% used for accuracy, tuned against Chess.com Game Review on
 * club games (about 600–950). Accuracy still uses win%.
 */
export const LABEL_CONFIG = {
  /** Expected-points curve steepness, per centipawn. */
  pointsK: 0.0025,
  /** Brilliant: points lost below this… */
  brilliantMaxLoss: 2,
  /** …SEE says the opponent can win at least this much material by taking a piece (not a pawn), net of what the move captured… */
  brilliantMinSacrifice: 1,
  /** …the mover still has at least this win% afterwards… */
  brilliantMinWinAfter: 50,
  /** …and the second-best line was below this many points (not already trivially winning). */
  brilliantMaxSecondWin: 80,
  /** Great: the best move, and the second-best is at least this many points worse… */
  greatMinGap: 13,
  /** …or the best move right after the opponent lost at least this many points (punishing a blunder). */
  greatMinPunish: 20,
  /** Miss: the opponent's previous move lost at least this many points… */
  missMinOpponentLoss: 10,
  /** …the mover's best line was worth at least this many points… */
  missMinBestPoints: 54,
  /** …and the move itself lost at least `goodMaxLoss` points (it would otherwise be an inaccuracy or worse). */
  excellentMaxLoss: 2,
  goodMaxLoss: 6,
  inaccuracyMaxLoss: 7.4,
  mistakeMaxLoss: 15,
  /** Retry: a move is accepted if its loss is below this. */
  retryAcceptLoss: 5,
  /** Hard to find: the second-best line is at least this many points worse, so every other move costs something too… */
  hardMinGap: 6,
  /** …the better move makes no point within this many plies… */
  hardPlies: 4,
  /** …and the move played loses nothing within this many (as far as the explanations look). */
  hardLossPlies: 6,
  /** Centipawn clamp (mate counts as the clamp). */
  cpCap: 1000,
} as const;

export const LABELS = [
  'book',
  'forced',
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
] as const;
export type Label = (typeof LABELS)[number];

/** Labels marked on the eval graph (dots). Key moments to jump to are Review.moments. */
export const KEY_LABELS: ReadonlySet<Label> = new Set<Label>(['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder']);
/** Labels offered in retry mode. */
export const RETRY_LABELS: ReadonlySet<Label> = new Set<Label>(['inaccuracy', 'mistake', 'miss', 'blunder']);
