import { Chess } from 'chess.js';
import type { Game, Ply, Side } from '../types';
import type { PositionEval } from '../../engine/types';
import { scoreToCp } from '../../engine/score';
import { uciLineToSan } from '../chessutil';
import { VALUE, parseBoard } from './board';
import { bestCaptureGain } from './see';
import { classify } from './classify';
import { LABELS, KEY_LABELS, type Label } from './config';
import { gameAccuracy, moveAccuracy, winLoss } from './accuracy';
import { winFor, winPercent } from './win';
import type { Opening, OpeningBook } from './book';

export interface MoveReview {
  ply: number;
  color: Side;
  san: string;
  uci: string;
  label: Label;
  /** Win% lost, mover POV. */
  loss: number;
  accuracy: number;
  /** Mover POV win% before/after. */
  winBefore: number;
  winAfter: number;
  playedBest: boolean;
  best?: { uci: string; san: string };
  /** Engine's best line from the position before the move, in SAN. */
  bestLine: { san: string; uci: string }[];
  bestWin: number;
  secondWin?: number;
  /** Net material the opponent can win by SEE after this move. */
  sacrifice: number;
}

export type LabelCounts = Record<Label, number>;

export interface Review {
  /** Index i = ply i+1; undefined until both surrounding positions are analyzed. */
  moves: (MoveReview | undefined)[];
  /** White win% per position, undefined until analyzed. */
  whiteWins: (number | undefined)[];
  accuracy: Record<Side, number | null>;
  counts: Record<Side, LabelCounts>;
  opening: (Opening & { ply: number }) | null;
  complete: boolean;
  /** Ply numbers of key moments in order. */
  keyMoments: number[];
}

const opposite = (s: Side): Side => (s === 'w' ? 'b' : 'w');

export function emptyCounts(): LabelCounts {
  return Object.fromEntries(LABELS.map((l) => [l, 0])) as LabelCounts;
}

/** Net material the opponent can win by SEE after `ply`, minus what the move itself captured. */
export function sacrificeAmount(ply: Ply): number {
  const gain = bestCaptureGain(parseBoard(ply.after), opposite(ply.color))?.gain ?? 0;
  const captured = ply.captured ? VALUE[ply.captured] : 0;
  return gain - captured;
}

export function reviewMove(game: Game, i: number, before: PositionEval, after: PositionEval, inBook: boolean): MoveReview {
  const ply = game.plies[i]!;
  const side = ply.color;
  const bestUci = before.lines[0]?.pv[0];
  const playedBest = bestUci === ply.uci;
  const winBefore = winFor(before.score, side);
  const winAfter = winFor(after.score, side);
  const loss = winLoss(winBefore, winAfter, playedBest);
  const bestWin = before.lines[0] ? winFor(before.lines[0].score, side) : winBefore;
  const secondWin = before.lines[1] ? winFor(before.lines[1].score, side) : undefined;
  const prev = i > 0 ? game.plies[i - 1] : undefined;
  const simpleRecapture = Boolean(prev?.captured && ply.captured && prev.to === ply.to);
  const legalMoves = new Chess(ply.before).moves().length;
  const sacrifice = sacrificeAmount(ply);
  const label = classify({ inBook, legalMoves, playedBest, loss, winAfter, bestWin, secondWin, sacrifice, simpleRecapture });
  const bestLine = before.lines[0] ? uciLineToSan(ply.before, before.lines[0].pv.slice(0, 10)) : [];
  return {
    ply: ply.ply,
    color: side,
    san: ply.san,
    uci: ply.uci,
    label,
    loss,
    accuracy: moveAccuracy(loss),
    winBefore,
    winAfter,
    playedBest,
    best: bestLine[0] ? { uci: bestLine[0].uci, san: bestLine[0].san } : undefined,
    bestLine: bestLine.map(({ san, uci }) => ({ san, uci })),
    bestWin,
    secondWin,
    sacrifice,
  };
}

/** Per-ply cache so streaming updates only recompute moves whose evaluations changed. */
export type ReviewMemo = Map<number, { before: PositionEval; after: PositionEval; inBook: boolean; review: MoveReview }>;

/** Builds the review from whatever evaluations exist so far (streaming-safe). */
export function buildReview(
  game: Game,
  evals: readonly (PositionEval | undefined)[],
  book: OpeningBook,
  memo?: ReviewMemo,
): Review {
  const n = game.plies.length;
  const whiteWins = Array.from({ length: n + 1 }, (_, i) => (evals[i] ? winPercent(scoreToCp(evals[i]!.score)) : undefined));

  // Book status: contiguous from the start.
  let inBook = true;
  let opening: Review['opening'] = null;
  const bookFlags: boolean[] = [];
  for (const p of game.plies) {
    inBook = inBook && book.has(p.after);
    bookFlags.push(inBook);
    if (inBook) {
      const name = book.name(p.after);
      if (name) opening = { ...name, ply: p.ply };
    }
  }
  if (!opening && game.plies.length === 0) {
    const name = book.name(game.startFen);
    if (name) opening = { ...name, ply: 0 };
  }

  const moves: (MoveReview | undefined)[] = game.plies.map((_, i) => {
    const before = evals[i];
    const after = evals[i + 1];
    if (!before || !after) return undefined;
    const hit = memo?.get(i);
    if (hit && hit.before === before && hit.after === after && hit.inBook === bookFlags[i]) return hit.review;
    const review = reviewMove(game, i, before, after, bookFlags[i]!);
    memo?.set(i, { before, after, inBook: bookFlags[i]!, review });
    return review;
  });

  const counts = { w: emptyCounts(), b: emptyCounts() };
  for (const m of moves) if (m) counts[m.color][m.label]++;

  const complete = moves.every(Boolean) && whiteWins.every((w) => w !== undefined);
  const accuracy = complete
    ? gameAccuracy(
        whiteWins as number[],
        (moves as MoveReview[]).map((m) => ({ color: m.color, accuracy: m.accuracy })),
      )
    : { w: null, b: null };

  const keyMoments = moves.filter((m): m is MoveReview => !!m && KEY_LABELS.has(m.label)).map((m) => m.ply);
  return { moves, whiteWins, accuracy, counts, opening, complete, keyMoments };
}
