import type { PieceSymbol } from 'chess.js';
import type { Cause } from '../review/causes';
import { VALUE, attackersOf, material, parseBoard, sqIndex, type Board } from '../review/board';
import { alreadyHanging, detectFork, isEndgame } from '../review/motifs';
import { bestLegalCaptureGain } from '../review/see';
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

/** A board as the first field of a FEN. */
function placement(board: Board): string {
  const rows: string[] = [];
  for (let rank = 7; rank >= 0; rank--) {
    const row = board.slice(rank * 8, rank * 8 + 8).map((p) => (!p ? '1' : p.color === 'w' ? p.type.toUpperCase() : p.type));
    rows.push(row.join('').replace(/1+/g, (e) => String(e.length)));
  }
  return rows.join('/');
}

/**
 * What the best line gains its side, and the quiet position where that is counted:
 * `materialAlongLine` from motifs.ts, with the pieces moved by hand. The stored moves are legal, and replaying them with the rules takes ten times as long.
 */
export function gainAlongLine({ fen, line, side }: Pick<TrainItem, 'fen' | 'line' | 'side'>, maxPlies = WIN_PLIES): { gain: number; end: string } {
  const board = parseBoard(fen);
  const foe = side === 'w' ? 'b' : 'w';
  const balance = () => material(board, side) - material(board, foe);
  const base = balance();
  let gain = 0;
  let end = fen;
  let turn = side;
  for (let k = 0; k < Math.min(maxPlies, line.length); k++) {
    const { san, uci } = line[k]!;
    const from = sqIndex(uci.slice(0, 2));
    const to = sqIndex(target(uci));
    const piece = board[from];
    if (!piece) break;
    // En passant: the pawn taken stands beside the one that takes.
    if (piece.type === 'p' && san.includes('x') && !board[to]) board[from - (from % 8) + (to % 8)] = null;
    if (san.startsWith('O-O')) {
      const row = from - (from % 8);
      const [rook, next] = to > from ? [row + 7, row + 5] : [row, row + 3];
      board[next] = board[rook]!;
      board[rook] = null;
    }
    board[to] = uci[4] ? { ...piece, type: uci[4] as PieceSymbol } : piece;
    board[from] = null;
    turn = turn === 'w' ? 'b' : 'w';
    const after = line[k + 1];
    // Quiet: nothing taken or checked here, nor taken next, or the line stops.
    if (!after || (!/[x+#]/.test(san) && !after.san.includes('x'))) {
      gain = balance() - base;
      end = `${placement(board)} ${turn} - - 0 1`;
    }
  }
  return { gain, end };
}

/** No capture in `fen` can win more than this from `side`. Cheap, where working out the real figure is slow. */
function mostTakeable(fen: string, side: 'w' | 'b'): number {
  const board = parseBoard(fen);
  const foe = side === 'w' ? 'b' : 'w';
  let most = 0;
  let promotes = 0;
  board.forEach((p, sq) => {
    if (p?.color === side && VALUE[p.type] > most && p.type !== 'k' && attackersOf(board, sq, foe).length) most = VALUE[p.type];
    if (p?.color === foe && p.type === 'p' && Math.floor(sq / 8) === (foe === 'w' ? 6 : 1)) promotes = VALUE.q - VALUE.p;
  });
  return most && most + promotes;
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
  // The recaptures still to come only need counting when the line itself wins enough.
  const { gain, end } = gainAlongLine(item);
  if (gain < WIN_MIN) return false;
  if (end.split(' ')[1] === item.side || gain - mostTakeable(end, item.side) >= WIN_MIN) return true;
  return gain - bestLegalCaptureGain(end) >= WIN_MIN;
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
