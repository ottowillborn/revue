import type { Game, Ply, Side } from '../types';
import type { PositionEval } from '../../engine/types';
import { scoreToCp } from '../../engine/score';
import { uciLineToSan } from '../chessutil';
import { VALUE, legalMoves, moveGain, sqName, type BoardMove } from './board';
import { bestLegalCaptureGain } from './see';
import { classify } from './classify';
import { LABELS, KEY_LABELS, type Label } from './config';
import { isHardToFind } from './hard';
import { gameAccuracy, moveAccuracy, winLoss } from './accuracy';
import { pointsFor, winFor, winPercent } from './win';
import type { Opening, OpeningBook } from './book';
import { findKeyMoments, type KeyMoment } from './moments';

export interface MoveReview {
  ply: number;
  color: Side;
  san: string;
  uci: string;
  label: Label;
  /** Win% lost, mover POV (drives accuracy). */
  loss: number;
  /** Expected points lost, mover POV (drives the label). */
  pointsLost: number;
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
  /** Net material the opponent can win by SEE after this move, taking a piece rather than a pawn. */
  sacrifice: number;
  /** A bad move whose better alternative was hard to see. The label and the accuracy ignore this. Undefined when the engine gave no second line. */
  hard?: boolean;
  /** Book moves only: the opening's name as far as the game had got. */
  opening?: Opening | null;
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
  /** The 3–5 plies where the game turned (empty until every move is reviewed). */
  moments: KeyMoment[];
  /** The evaluations it was built from, by position index. */
  evals?: readonly (PositionEval | undefined)[];
}


export function emptyCounts(): LabelCounts {
  return Object.fromEntries(LABELS.map((l) => [l, 0])) as LabelCounts;
}

/**
 * Net material the opponent can win after `ply` with a legal capture (so a
 * checking move only counts what can be taken while answering the check),
 * minus what the move itself captured or gained by promoting.
 */
export const sacrificeAmount = (ply: Ply): number => bestLegalCaptureGain(ply.after, VALUE.n) - moveGain(ply);

/** What a sacrifice still costs once the mover has taken back what it can, on any square. */
function lastingSacrifice(ply: Ply): number {
  const nets = [...legalMoves(ply.after, true)]
    .filter((m) => VALUE[m.captured!] >= VALUE.n)
    .map((m) => moveGain(m) - bestLegalCaptureGain(fenAfter(ply.after, m)));
  return Math.max(0, ...nets) - moveGain(ply);
}

const fenAfter = (fen: string, m: BoardMove) =>
  uciLineToSan(fen, [sqName(m.from) + sqName(m.to) + (m.promotion ?? '')])[0]!.after;

function isOnlyMove(fen: string): boolean {
  const moves = legalMoves(fen);
  return !moves.next().done && !!moves.next().done;
}

/** Expected points the mover gave up with `ply` (0 for the engine's choice). */
function pointsLost(ply: Ply, before: PositionEval, after: PositionEval): number {
  if (before.lines[0]?.pv[0] === ply.uci) return 0;
  return Math.max(0, pointsFor(before.score, ply.color) - pointsFor(after.score, ply.color));
}

/**
 * `prevBefore` is the evaluation before the opponent's previous move, so the
 * label can see whether this move punished, or missed, that move's error.
 */
export function reviewMove(
  game: Game,
  i: number,
  before: PositionEval,
  after: PositionEval,
  inBook: boolean,
  prevBefore?: PositionEval,
): MoveReview {
  const ply = game.plies[i]!;
  const side = ply.color;
  const bestUci = before.lines[0]?.pv[0];
  // Nothing beats checkmate, whichever mate the engine had in mind.
  const playedBest = bestUci === ply.uci || after.terminal === 'checkmate';
  const winBefore = winFor(before.score, side);
  const winAfter = winFor(after.score, side);
  const loss = winLoss(winBefore, winAfter, playedBest);
  const bestWin = before.lines[0] ? winFor(before.lines[0].score, side) : winBefore;
  const secondWin = before.lines[1] ? winFor(before.lines[1].score, side) : undefined;
  const lost = pointsLost(ply, before, after);
  const bestPoints = pointsFor((before.lines[0] ?? before).score, side);
  const secondPoints = before.lines[1] ? pointsFor(before.lines[1].score, side) : undefined;
  const opponentLoss = i > 0 && prevBefore ? pointsLost(game.plies[i - 1]!, prevBefore, before) : 0;
  const prev = i > 0 ? game.plies[i - 1] : undefined;
  const simpleRecapture = Boolean(prev?.captured && ply.captured && prev.to === ply.to);
  const input = {
    inBook,
    onlyMove: isOnlyMove(ply.before),
    playedBest,
    loss: lost,
    winAfter,
    bestWin: bestPoints,
    secondWin: secondPoints,
    sacrifice: sacrificeAmount(ply),
    simpleRecapture,
    opponentLoss,
  };
  let label = classify(input);
  if (label === 'brilliant') {
    // Nothing is given up when the mover can take as much back elsewhere.
    const sacrifice = Math.min(input.sacrifice, lastingSacrifice(ply));
    if (sacrifice < input.sacrifice) label = classify({ ...input, sacrifice });
  }
  const bestLine = before.lines[0] ? uciLineToSan(ply.before, before.lines[0].pv.slice(0, 10)) : [];
  return {
    ply: ply.ply,
    color: side,
    san: ply.san,
    uci: ply.uci,
    label,
    loss,
    pointsLost: lost,
    accuracy: moveAccuracy(loss),
    winBefore,
    winAfter,
    playedBest,
    best: bestLine[0] ? { uci: bestLine[0].uci, san: bestLine[0].san } : undefined,
    bestLine: bestLine.map(({ san, uci }) => ({ san, uci })),
    bestWin,
    secondWin,
    sacrifice: input.sacrifice,
    hard: isHardToFind({ ply, label, playedBest, before, after }),
  };
}

/** Per-ply cache so streaming updates only recompute moves whose evaluations changed. */
export type ReviewMemo = Map<
  number,
  { prevBefore?: PositionEval; before: PositionEval; after: PositionEval; inBook: boolean; review: MoveReview }
>;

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
  const names: (Opening | null)[] = [];
  const bookFlags: boolean[] = [];
  for (const p of game.plies) {
    inBook = inBook && book.has(p.after);
    bookFlags.push(inBook);
    if (inBook) {
      const name = book.name(p.after);
      if (name) opening = { ...name, ply: p.ply };
    }
    names.push(inBook ? opening : null);
  }
  if (!opening && game.plies.length === 0) {
    const name = book.name(game.startFen);
    if (name) opening = { ...name, ply: 0 };
  }

  const moves: (MoveReview | undefined)[] = game.plies.map((_, i) => {
    const before = evals[i];
    const after = evals[i + 1];
    const prevBefore = i > 0 ? evals[i - 1] : undefined;
    if (!before || !after) return undefined;
    // Positions finish out of order. Whether a move is a miss or a great reply
    // depends on the move before it, so wait for that one: a label never changes once shown.
    if (i > 0 && !prevBefore) return undefined;
    const hit = memo?.get(i);
    if (hit && hit.prevBefore === prevBefore && hit.before === before && hit.after === after && hit.inBook === bookFlags[i]) {
      return hit.review;
    }
    const review = reviewMove(game, i, before, after, bookFlags[i]!, prevBefore);
    if (bookFlags[i]) review.opening = names[i];
    memo?.set(i, { prevBefore, before, after, inBook: bookFlags[i]!, review });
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
  const moments = complete ? findKeyMoments(moves) : [];
  return { moves, whiteWins, accuracy, counts, opening, complete, keyMoments, moments, evals };
}
