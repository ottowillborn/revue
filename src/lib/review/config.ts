/** Every classification threshold lives here. Losses are in win-percentage points. */
export const LABEL_CONFIG = {
  /** Brilliant: loss below this… */
  brilliantMaxLoss: 2,
  /** …SEE says the opponent can win at least this much material (net of what the move captured)… */
  brilliantMinSacrifice: 2,
  /** …the mover still has at least this win% afterwards… */
  brilliantMinWinAfter: 50,
  /** …and the second-best line was below this win% (not already trivially winning). */
  brilliantMaxSecondWin: 90,
  /** Great: second-best is at least this much worse than the best. */
  greatMinGap: 10,
  excellentMaxLoss: 2,
  goodMaxLoss: 5,
  inaccuracyMaxLoss: 10,
  mistakeMaxLoss: 15,
  /** Retry: a move is accepted if its loss is below this. */
  retryAcceptLoss: 5,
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
  'blunder',
] as const;
export type Label = (typeof LABELS)[number];

/** Labels that count as key moments (graph dots, Space to jump). */
export const KEY_LABELS: ReadonlySet<Label> = new Set<Label>(['brilliant', 'great', 'inaccuracy', 'mistake', 'blunder']);
/** Labels offered in retry mode. */
export const RETRY_LABELS: ReadonlySet<Label> = new Set<Label>(['inaccuracy', 'mistake', 'blunder']);
