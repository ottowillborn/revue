import type { Ply, Side } from '../types';
import type { PositionEval } from '../../engine/types';
import { uciLineToSan } from '../chessutil';
import { NAME, VALUE, attacksFrom, attackersOf, material, parseBoard, sqIndex, sqName, type Board } from './board';
import { seeSquare } from './see';
import type { MoveReview } from './review';
import type { Opening } from './book';

export interface ExplainContext {
  ply: Ply;
  review: MoveReview;
  /** Evaluation of the position before the move. */
  before: PositionEval;
  /** Evaluation of the position after the move. */
  after: PositionEval;
  opening?: Opening | null;
}

export type ExplanationKind =
  | 'missed-mate'
  | 'allowed-mate'
  | 'hanging-piece'
  | 'material-line'
  | 'fork'
  | 'missed-fork'
  | 'missed-better'
  | 'sacrifice'
  | 'only-move'
  | 'book'
  | 'forced'
  | 'checkmate'
  | 'engine-line';

export interface Explanation {
  kind: ExplanationKind;
  /** One sentence. */
  text: string;
  /** A line worth showing/playing, in SAN with UCI, starting from `lineFrom`. */
  line?: { san: string; uci: string }[];
  lineFrom?: string;
}

/**
 * Turns a reviewed move into prose. The template version states only facts
 * checked in code; an LLM-backed implementation can be added behind this.
 */
export interface Explainer {
  explain(ctx: ExplainContext): Explanation | Promise<Explanation>;
}

const other = (s: Side): Side => (s === 'w' ? 'b' : 'w');
const colorName = (s: Side) => (s === 'w' ? 'White' : 'Black');
const pct = (x: number) => `${Math.round(x)}%`;

function formatLine(fen: string, line: { san: string }[], max = 6): string {
  const parts = fen.split(' ');
  let num = Number(parts[5]);
  let white = parts[1] === 'w';
  const out: string[] = [];
  line.slice(0, max).forEach((m, i) => {
    if (white) out.push(`${num}.${m.san}`);
    else out.push(i === 0 ? `${num}…${m.san}` : m.san);
    if (!white) num++;
    white = !white;
  });
  return out.join(' ');
}

export interface ForkFact {
  forker: { square: string; type: keyof typeof NAME };
  targets: { square: string; type: keyof typeof NAME }[];
}

/**
 * After a move to `to`, does that piece attack two or more enemy pieces that
 * are each either the king, worth more than the forker, or undefended (by SEE)?
 */
export function detectFork(board: Board, to: number): ForkFact | null {
  const p = board[to];
  if (!p) return null;
  const enemy = other(p.color);
  // A forker that can simply be taken for free is not a real fork.
  if (p.type !== 'k' && seeSquare(board, to, enemy) >= VALUE[p.type]) return null;
  const targets = attacksFrom(board, to)
    .filter((sq) => {
      const t = board[sq];
      if (!t || t.color !== enemy) return false;
      if (t.type === 'k') return true;
      if (VALUE[t.type] > VALUE[p.type]) return true;
      return attackersOf(board, sq, enemy).length === 0 && t.type !== 'p';
    })
    .map((sq) => ({ square: sqName(sq), type: board[sq]!.type }));
  if (targets.length < 2) return null;
  return { forker: { square: sqName(to), type: p.type }, targets };
}

function boardAfter(fen: string, uci: string): { board: Board; to: number; san: string; fen: string } | null {
  const mv = uciLineToSan(fen, [uci])[0];
  if (!mv) return null;
  return { board: parseBoard(mv.after), to: sqIndex(uci.slice(2, 4)), san: mv.san, fen: mv.after };
}

const listTargets = (ts: ForkFact['targets']) => {
  const names = ts.map((t) => NAME[t.type]);
  return names.length === 2 ? `${names[0]} and ${names[1]}` : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
};

/**
 * Material change for `side` along the engine line (positive = gained),
 * measured at the latest quiet point within `maxPlies`: the move there is not
 * a capture or check and the next move is not a capture (or the PV ends there).
 */
export function materialAlongLine(
  fen: string,
  pv: string[],
  side: Side,
  maxPlies = 6,
  /** Position to measure against; defaults to `fen`. Pass the pre-move position to include the move itself. */
  baseFen = fen,
): { delta: number; plies: number } {
  const line = uciLineToSan(fen, pv.slice(0, maxPlies + 1));
  const start = parseBoard(baseFen);
  const base = material(start, side) - material(start, other(side));
  // The end of the engine's own PV counts as quiet: it chose to stop there.
  const quiet = (L: number) => L >= line.length || (!/[x+#]/.test(line[L - 1]!.san) && !/x/.test(line[L]!.san));
  for (let L = Math.min(maxPlies, line.length); L > 0; L--) {
    if (!quiet(L)) continue;
    const end = parseBoard(line[L - 1]!.after);
    return { delta: material(end, side) - material(end, other(side)) - base, plies: L };
  }
  return { delta: 0, plies: 0 };
}

export class TemplateExplainer implements Explainer {
  explain({ ply, review, before, after, opening }: ExplainContext): Explanation {
    const side = ply.color;
    const opp = other(side);
    const bestLine = review.bestLine;
    const bestMate = before.lines[0]?.score;
    const afterBoard = parseBoard(ply.after);

    if (review.label === 'book') {
      return { kind: 'book', text: opening ? `Book move: ${opening.name} (${opening.eco}).` : 'A known opening move.' };
    }
    if (review.label === 'forced') return { kind: 'forced', text: 'The only legal move.' };
    if (after.terminal === 'checkmate') return { kind: 'checkmate', text: 'Checkmate.' };

    // 1. Missed mate: the engine had a forced mate for the mover, and the move doesn't keep one.
    if (
      !review.playedBest &&
      bestMate?.type === 'mate' &&
      bestMate.winner === side &&
      !(after.score.type === 'mate' && after.score.winner === side)
    ) {
      return {
        kind: 'missed-mate',
        text: `Missed mate in ${bestMate.moves}: ${formatLine(ply.before, bestLine, bestMate.moves * 2)}.`,
        line: bestLine,
        lineFrom: ply.before,
      };
    }

    // 2. Allowed mate: after the move the opponent has a forced mate that didn't exist before.
    if (
      after.score.type === 'mate' &&
      after.score.winner === opp &&
      after.score.moves > 0 &&
      !(before.score.type === 'mate' && before.score.winner === opp)
    ) {
      const reply = after.lines[0] ? uciLineToSan(ply.after, after.lines[0].pv) : [];
      return {
        kind: 'allowed-mate',
        text: `This allows mate in ${after.score.moves}: ${formatLine(ply.after, reply, after.score.moves * 2)}.`,
        line: reply,
        lineFrom: ply.after,
      };
    }

    if (review.label === 'brilliant') {
      return {
        kind: 'sacrifice',
        text: `A sacrifice: ${colorName(opp)} can win ${review.sacrifice} points of material, yet the engine rates this as the best continuation.`,
        line: bestLine,
        lineFrom: ply.before,
      };
    }
    if (review.label === 'great' && review.secondWin !== undefined) {
      return {
        kind: 'only-move',
        text: `The only good move: the next-best option drops your win chance from ${pct(review.bestWin)} to ${pct(review.secondWin)}.`,
        line: bestLine,
        lineFrom: ply.before,
      };
    }

    const bad = review.loss >= 2 && !review.playedBest;
    if (bad) {
      // 3. Hanging piece: a piece of the mover's can be won by SEE right now. Prefer the moved piece.
      const candidates: number[] = [sqIndex(ply.to)];
      for (let i = 0; i < 64; i++) if (i !== sqIndex(ply.to)) candidates.push(i);
      for (const sq of candidates) {
        const p = afterBoard[sq];
        if (!p || p.color !== side || p.type === 'k') continue;
        // A piece that just captured is only "hanging" net of what it took.
        const took = sq === sqIndex(ply.to) && ply.captured ? VALUE[ply.captured] : 0;
        const gain = seeSquare(afterBoard, sq, opp);
        if (gain - took >= 2) {
          const free = attackersOf(afterBoard, sq, side).length === 0;
          const reply = after.lines[0] ? uciLineToSan(ply.after, after.lines[0].pv) : [];
          return {
            kind: 'hanging-piece',
            text: free
              ? `Your ${NAME[p.type]} on ${sqName(sq)} is undefended and can be taken for free.`
              : `Your ${NAME[p.type]} on ${sqName(sq)} is under-protected: ${colorName(opp)} can win ${gain} points of material there.`,
            line: reply,
            lineFrom: ply.after,
          };
        }
      }

      // 5a. Fork: the opponent's best reply forks two pieces.
      const reply = after.lines[0]?.pv[0];
      if (reply) {
        const r = boardAfter(ply.after, reply);
        const fork = r && detectFork(r.board, r.to);
        if (r && fork) {
          const line = uciLineToSan(ply.after, after.lines[0]!.pv);
          return {
            kind: 'fork',
            text: `${colorName(opp)}’s best reply ${r.san} forks your ${listTargets(fork.targets)}.`,
            line,
            lineFrom: ply.after,
          };
        }
      }

      // 4. Material lost along the engine's main line.
      if (after.lines[0]) {
        const { delta, plies } = materialAlongLine(ply.after, after.lines[0].pv, side, 6, ply.before);
        if (delta <= -2) {
          const line = uciLineToSan(ply.after, after.lines[0].pv);
          return {
            kind: 'material-line',
            text: `The engine line costs you ${-delta} points of material: ${formatLine(ply.after, line, plies)}.`,
            line,
            lineFrom: ply.after,
          };
        }
      }

      // 5b. Missed fork: the best move would have forked.
      if (review.best) {
        const r = boardAfter(ply.before, review.best.uci);
        const fork = r && detectFork(r.board, r.to);
        if (r && fork) {
          return {
            kind: 'missed-fork',
            text: `${review.best.san} was stronger, forking the ${listTargets(fork.targets)}.`,
            line: bestLine,
            lineFrom: ply.before,
          };
        }
      }

      // 6. Missed better move.
      if (review.best) {
        return {
          kind: 'missed-better',
          text: `${review.best.san} was better: ${pct(review.bestWin)} win chance instead of ${pct(review.winAfter)}.`,
          line: bestLine,
          lineFrom: ply.before,
        };
      }
    }

    // Fallback: the engine line and the win% change.
    return {
      kind: 'engine-line',
      text: bestLine.length
        ? `Engine line: ${formatLine(ply.before, bestLine)}. Win chance ${pct(review.winBefore)} → ${pct(review.winAfter)}.`
        : `Win chance ${pct(review.winBefore)} → ${pct(review.winAfter)}.`,
      line: bestLine.length ? bestLine : undefined,
      lineFrom: ply.before,
    };
  }
}

export const defaultExplainer: Explainer = new TemplateExplainer();
export { formatLine };
