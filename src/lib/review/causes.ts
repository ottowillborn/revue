import type { ExplanationKind } from './explain';

/** One thing to remember, for each cause the rules can name. */
export const TAKEAWAY: Partial<Record<ExplanationKind, string>> = {
  'missed-mate': 'Look at every check first: one of them may be mate.',
  'allowed-mate': 'Before you move, look at every check your opponent would have.',
  'back-rank': 'Give your castled king an escape square with a pawn move.',
  'hanging-piece': 'Before you move, check what your opponent can take.',
  'material-line': 'Follow the captures to the end before you start or allow them.',
  fork: 'Watch for squares where one enemy piece can hit two of yours.',
  'missed-fork': 'Look for a square where one piece attacks two at once.',
  'missed-material': 'Check every capture you have before you play a quiet move.',
  pin: 'Watch for pieces lined up in front of your king or queen.',
  'lost-pawn': 'Check that your pawns are protected, not just your pieces.',
  'attacked-piece': 'Avoid squares where your opponent can attack a piece with a useful move.',
  'lost-castling': 'Castle before the king has to move.',
  'lost-endgame': 'Before trading pieces, picture the position that is left.',
};

/** Kinds of mistake counted across games. */
export type Cause = 'hung-piece' | 'lost-pawn' | 'tactic' | 'allowed-mate' | 'missed-mate' | 'missed-win';

const CAUSE_OF: Partial<Record<ExplanationKind, Cause>> = {
  'hanging-piece': 'hung-piece',
  'lost-pawn': 'lost-pawn',
  fork: 'tactic',
  pin: 'tactic',
  'material-line': 'tactic',
  'allowed-mate': 'allowed-mate',
  'back-rank': 'allowed-mate',
  'missed-mate': 'missed-mate',
  'missed-material': 'missed-win',
  'missed-fork': 'missed-win',
};

export const causeOf = (kind: ExplanationKind): Cause | null => CAUSE_OF[kind] ?? null;

/** `title`: a list heading. `habit`: finishes "You …" in a sentence. */
export const CAUSE_TEXT: Record<Cause, { title: string; habit: string }> = {
  'hung-piece': { title: 'Pieces left to be taken', habit: 'left a piece where it could be taken' },
  'lost-pawn': { title: 'Pawns given away', habit: 'gave away a pawn' },
  tactic: { title: 'Tactics that lost material', habit: 'lost material to a fork, a pin or a short combination' },
  'allowed-mate': { title: 'Checkmates allowed', habit: 'allowed a forced checkmate' },
  'missed-mate': { title: 'Checkmates missed', habit: 'missed a forced checkmate' },
  'missed-win': { title: 'Material you could have won', habit: 'missed a chance to win material' },
};
