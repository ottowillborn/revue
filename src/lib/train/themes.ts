import type { PieceSymbol } from 'chess.js';
import type { Cause } from '../review/causes';
import { parseBoard, sqIndex } from '../review/board';
import { alreadyHanging, detectFork, isEndgame, materialAlongLine, settledAlongLine } from '../review/motifs';
import type { TrainItem } from './types';

/** What a puzzle trains. Every puzzle has exactly one. */
export type Theme = 'mate' | 'win' | 'defence' | 'hanging' | 'endgame' | 'quiet';

/** In the order Train lists them. */
export const THEMES: readonly Theme[] = ['mate', 'win', 'defence', 'hanging', 'endgame', 'quiet'];

export const THEME_TEXT: Record<Theme, { title: string; blurb: string }> = {
  mate: { title: 'Missed mates', blurb: 'You had a forced checkmate.' },
  win: { title: 'Missed crushing blows', blurb: 'You could have won a piece or more, or forked two.' },
  defence: { title: 'Missed defensive tactics', blurb: 'Stop the mate, fork, pin or combination you allowed.' },
  hanging: { title: 'Hanging pieces', blurb: 'Keep the piece or pawn you left to be taken.' },
  endgame: { title: 'Endgames', blurb: 'Find the better move with few pieces left.' },
  quiet: { title: 'Better moves', blurb: 'Nothing big missed or allowed, but there was a stronger move.' },
};

/** Material the best line must win to be a crushing blow: more than a pawn. */
const WIN_MIN = 2;
/** Half-moves of the best line looked at, as in the explanations. */
const WIN_PLIES = 6;

const DEFENCE: ReadonlySet<Cause> = new Set<Cause>(['allowed-mate', 'tactic']);
const HANGING: ReadonlySet<Cause> = new Set<Cause>(['hung-piece', 'lost-pawn']);

const target = (uci: string) => uci.slice(2, 4);

/** The best move forks. Moves the piece by hand: replaying it with the rules is slow. */
function forks({ fen, best }: TrainItem): boolean {
  const board = parseBoard(fen);
  const from = sqIndex(best.uci.slice(0, 2));
  const to = sqIndex(target(best.uci));
  const piece = board[from];
  if (!piece) return false;
  board[to] = best.uci[4] ? { ...piece, type: best.uci[4] as PieceSymbol } : piece;
  board[from] = null;
  return !!detectFork(board, to);
}

/** The best move strikes a blow, rather than taking back or taking what was taken anyway. */
function wins(item: TrainItem): boolean {
  const { best, prev, played } = item;
  const to = target(best.uci);
  if (best.san.includes('x')) {
    if (prev?.san.includes('x') && target(prev.uci) === to) return false;
    if (played.san.includes('x') && target(played.uci) === to) return false;
  }
  if (forks(item)) return true;
  // Replaying the line is slow, and there can be hundreds of puzzles: skip it when it takes nothing.
  if (!item.line.some((m, i) => i % 2 === 0 && /[x=]/.test(m.san))) return false;
  const line = item.line.map((m) => m.uci);
  // The recaptures still to come only need counting when the line itself wins enough.
  return materialAlongLine(item.fen, line, item.side, WIN_PLIES).delta >= WIN_MIN && settledAlongLine(item.fen, line, item.side, WIN_PLIES).delta >= WIN_MIN;
}

function classify(item: TrainItem): Theme {
  // The solver looks for what the best move does, so a missed chance comes before what the played move allowed.
  if (item.cause === 'missed-mate') return 'mate';
  const end = item.line.findIndex((m) => m.san.endsWith('#'));
  if (end >= 0 && end % 2 === 0) return 'mate';
  if (wins(item)) return 'win';
  if (item.cause && DEFENCE.has(item.cause)) return 'defence';
  if (item.cause && HANGING.has(item.cause)) return 'hanging';
  // Puzzles saved before causes were recorded.
  if (!item.cause && alreadyHanging(item.fen, item.side)) return 'hanging';
  return isEndgame(item.fen) ? 'endgame' : 'quiet';
}

const known = new WeakMap<TrainItem, Theme>();

/** The puzzle's theme; null for opening drills. Read off the item, so ones saved earlier have it too. */
export function themeOf(item: TrainItem): Theme | null {
  if (item.kind !== 'puzzle') return null;
  let theme = known.get(item);
  if (!theme) known.set(item, (theme = classify(item)));
  return theme;
}

export const ofTheme = (items: readonly TrainItem[], theme: Theme): TrainItem[] => items.filter((i) => themeOf(i) === theme);
