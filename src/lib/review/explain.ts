import { Chess } from 'chess.js';
import type { Ply, Side } from '../types';
import type { PositionEval } from '../../engine/types';
import { uciLineToSan } from '../chessutil';
import { NAME, VALUE, parseBoard, sqIndex } from './board';
import { seeSquare } from './see';
import {
  boardAfter,
  captureHolds,
  alreadyHanging,
  describeGain,
  describePin,
  detectFork,
  findHanging,
  findNewPin,
  givesUpCastling,
  isBackRankMate,
  isEndgame,
  listTargets,
  materialAlongLine,
  newAttack,
  settledAlongLine,
} from './motifs';
import { purposeOf } from './purpose';
import { TAKEAWAY } from './causes';
import { RETRY_LABELS } from './config';
import type { MoveReview, Review } from './review';
import type { Game } from '../types';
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
  | 'missed-material'
  | 'pin'
  | 'lost-pawn'
  | 'attacked-piece'
  | 'lost-castling'
  | 'back-rank'
  | 'lost-endgame'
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
  /** How many moves of `line` it takes to make the point (the rest is follow-up). */
  plies?: number;
  /** The better move and, when it can be checked, what it does ("wins a pawn"). Bad moves only. */
  better?: { san: string; does: string | null };
  /** One thing to remember. Only when a concrete cause was found. */
  takeaway?: string;
  /** False when a bad move has no cause the rules can name; `text` says so. */
  found?: boolean;
}

/** Turns a reviewed move into prose, stating only facts checked in code. */
export interface Explainer {
  explain(ctx: ExplainContext): Explanation;
}

const other = (s: Side): Side => (s === 'w' ? 'b' : 'w');
const colorName = (s: Side) => (s === 'w' ? 'White' : 'Black');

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

/** The best move is "the only good one" when the second-best is at least this much win% worse. */
const ONLY_MOVE_GAP = 13;

export class TemplateExplainer implements Explainer {
  /** What happened, plus (for bad moves) the better move and a takeaway. */
  explain(ctx: ExplainContext): Explanation {
    const e = this.cause(ctx);
    const { review, before, ply } = ctx;
    if (!RETRY_LABELS.has(review.label) || review.playedBest || !review.best) return e;
    const does = purposeOf(ply.before, before.lines[0]?.pv ?? [], before.lines[0]?.score);
    const { san } = review.best;
    if (e.kind === 'missed-better') {
      return does ? { ...e, found: true, text: `${san} was stronger: it ${does}.` } : { ...e, found: false };
    }
    // Texts about a missed chance already name the better move.
    const named = e.text.includes(san);
    return { ...e, found: true, better: named ? undefined : { san, does }, takeaway: TAKEAWAY[e.kind] };
  }

  private cause({ ply, review, before, after, opening }: ExplainContext): Explanation {
    const side = ply.color;
    const opp = other(side);
    const bestLine = review.bestLine;
    const bestMate = before.lines[0]?.score;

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
        text: `Misses mate in ${bestMate.moves}: ${formatLine(ply.before, bestLine, bestMate.moves * 2)}.`,
        line: bestLine,
        lineFrom: ply.before,
        plies: bestMate.moves * 2 - 1,
      };
    }

    // 2. Allowed mate: after the move the opponent has a forced mate that didn't exist before.
    if (
      after.score.type === 'mate' &&
      after.score.winner === opp &&
      after.score.moves > 0 &&
      !(before.score.type === 'mate' && before.score.winner === opp)
    ) {
      const pv = after.lines[0]?.pv ?? [];
      const reply = uciLineToSan(ply.after, pv);
      const shown = formatLine(ply.after, reply, after.score.moves * 2);
      if (isBackRankMate(ply.after, pv.slice(0, after.score.moves * 2 - 1))) {
        return {
          kind: 'back-rank',
          text: `Back-rank weakness: this allows mate in ${after.score.moves}: ${shown}.`,
          line: reply,
          lineFrom: ply.after,
          plies: after.score.moves * 2 - 1,
        };
      }
      return {
        kind: 'allowed-mate',
        text: `Allows mate in ${after.score.moves}: ${shown}.`,
        line: reply,
        lineFrom: ply.after,
        plies: after.score.moves * 2 - 1,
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
    if (review.label === 'great' || review.label === 'best') {
      const does = purposeOf(ply.before, before.lines[0]?.pv ?? [], before.lines[0]?.score);
      const only = review.secondWin !== undefined && review.bestWin - review.secondWin >= ONLY_MOVE_GAP;
      const lead = only ? 'The only good move here: anything else is clearly worse' : 'The engine’s first choice';
      return {
        kind: only ? 'only-move' : 'engine-line',
        text: does ? `${lead}. It ${does}.` : `${lead}.`,
        line: bestLine.length ? bestLine : undefined,
        lineFrom: ply.before,
      };
    }

    const bad = review.loss >= 2 && !review.playedBest;
    if (bad) {
      const replyPv = after.lines[0]?.pv ?? [];
      const replyLine = replyPv.length ? uciLineToSan(ply.after, replyPv) : [];
      const fromAfter = (kind: ExplanationKind, text: string): Explanation => ({ kind, text, line: replyLine, lineFrom: ply.after });
      const fromBefore = (kind: ExplanationKind, text: string): Explanation => ({ kind, text, line: bestLine, lineFrom: ply.before });
      const lost = replyPv.length ? materialAlongLine(ply.after, replyPv, side, 6, ply.before) : { delta: 0, plies: 0, end: ply.before };
      const gained = review.best && before.lines[0] ? materialAlongLine(ply.before, before.lines[0].pv, side, 6) : { delta: 0, plies: 0, end: ply.before };
      const missed = () => {
        if (!review.best) return null;
        // Missed fork: the best move itself forks.
        const r = boardAfter(ply.before, review.best.uci);
        const fork = r && detectFork(r.board, r.to);
        if (r && fork) return fromBefore('missed-fork', `Misses ${review.best.san}, forking the ${listTargets(fork.targets)}.`);
        // Missed material: the best line wins material, the game line wins less (or loses some).
        if (gained.delta >= 1 && gained.delta > lost.delta) {
          return fromBefore('missed-material', `Misses ${review.best.san}, winning ${describeGain(ply.before, gained.end, side)}.`);
        }
        return null;
      };

      // A missed chance is first of all about what wasn't played.
      if (review.label === 'miss') {
        const m = missed();
        if (m) return m;
      }

      // 3. Hanging piece: a piece of the mover's can be won with a legal capture. The moved piece first.
      const took = ply.captured ? VALUE[ply.captured] : 0;
      const hang = findHanging(ply.after, side, ply.to, took, replyPv[0]);
      const hangs = (): Explanation | null => {
        if (!hang) return null;
        const name = NAME[hang.type];
        // Was it there to be taken before this move, too?
        const was = hang.square !== ply.to && alreadyHanging(ply.before, side)?.square === hang.square;
        const text = was
          ? `Doesn’t deal with the attack on the ${name} on ${hang.square}: ${hang.capture} ${hang.free ? 'takes it for free' : `wins ${hang.gain} points of material`}.`
          : hang.free
            ? `Hangs the ${name} on ${hang.square}: ${hang.capture} takes it for free.`
            : `Leaves the ${name} on ${hang.square} under-protected: ${hang.capture} wins ${hang.gain} points of material.`;
        if (replyLine[0]?.san === hang.capture) return { ...fromAfter('hanging-piece', text), plies: hang.free ? 1 : 3 };
        // The engine prefers something else, so show the capture the text is about.
        const capture = legalCapture(ply.after, hang.capture);
        return { kind: 'hanging-piece', text, line: [capture], lineFrom: ply.after, plies: 1 };
      };
      // The engine's own reply takes it: no doubt about it.
      if (hang && replyLine[0]?.san === hang.capture) return hangs()!;

      // 4. Fork: the opponent's best reply forks two pieces.
      if (replyPv[0]) {
        const r = boardAfter(ply.after, replyPv[0]);
        const fork = r && detectFork(r.board, r.to);
        if (r && fork) return { ...fromAfter('fork', `Allows a fork: ${r.san} hits the ${listTargets(fork.targets)}.`), plies: 3 };
      }

      // 5. Pin: the moved piece walks into one, or the reply creates one.
      // (A reply that takes something is about what it takes.)
      const takes = replyLine[0]?.san.includes('x') ?? false;
      const pin = takes ? null : findNewPin(ply.before, ply.after, side, ply.to, replyPv[0], lost.delta <= -2);
      if (pin) return { ...fromAfter('pin', describePin(pin)), plies: 3 };

      // 6. Material lost along the engine's main line, and not lost anyway.
      const near = settledAlongLine(ply.after, replyPv, side, 6, ply.before);
      if (lost.delta <= -2 && near.delta <= -2 && lost.delta < gained.delta) {
        return {
          ...fromAfter(
            'material-line',
            `Loses ${describeGain(ply.before, lost.end, opp)} by force: ${formatLine(ply.after, replyLine, lost.plies)}.`,
          ),
          plies: lost.plies,
        };
      }

      // A piece the engine's reply leaves alone, if taking it really works.
      if (hang && captureHolds(ply.after, hang.capture)) return hangs()!;

      // 7. Missed material or a missed fork.
      const m = missed();
      if (m) return m;

      // 8. A pawn, or material that goes a little later in the line.
      const later = near.delta <= -1 ? near : settledAlongLine(ply.after, replyPv, side, 8, ply.before);
      if (later.delta <= -1 && later.delta < gained.delta) {
        const first = replyLine[0]!;
        const square = first.uci.slice(2, 4);
        const pawn = parseBoard(ply.after)[sqIndex(square)];
        const taken = later.delta === -1 && pawn?.type === 'p' && pawn.color === side && seeSquare(parseBoard(ply.after), sqIndex(square), opp) > 0;
        const what = describeGain(ply.before, later.end, opp);
        if (taken) return { ...fromAfter('lost-pawn', `Loses the pawn on ${square}: ${first.san} takes it.`), plies: 1 };
        // Only name what the line itself shows, not recaptures still to come.
        // A lone point left over from uneven trades isn't a lost pawn.
        if (later.delta === later.shown && (later.delta < -1 || what === 'a pawn')) {
          return {
            ...fromAfter(
              later.delta === -1 ? 'lost-pawn' : 'material-line',
              `Loses ${what} a few moves later: ${formatLine(ply.after, replyLine, later.plies)}.`,
            ),
            plies: later.plies,
          };
        }
      }

      // 9. Trading down into a lost endgame.
      if (ply.captured && isEndgame(ply.after) && review.winAfter <= 25 && review.winBefore >= 35) {
        return fromBefore(
          'lost-endgame',
          review.best ? `Trades into a lost endgame; ${review.best.san} kept more chances.` : 'Trades into a lost endgame.',
        );
      }

      // 10. The king moves while castling was still possible.
      if (givesUpCastling(ply.before, ply.after, side, ply.piece, ply.san)) {
        return fromAfter('lost-castling', 'Gives up the right to castle, so the king is harder to keep safe.');
      }

      // 11. The reply hits a piece, winning time.
      const hit = replyPv[0] && !takes ? newAttack(ply.after, replyPv[0]) : null;
      if (hit) {
        const t = hit.target;
        return {
          ...fromAfter('attacked-piece', `Lets ${colorName(opp)} play ${replyLine[0]!.san}, attacking the ${NAME[t.type]} on ${t.square}.`),
          plies: 1,
        };
      }

      // 12. Nothing the rules can name: say so rather than invent a reason.
      if (review.best) {
        const minor = !RETRY_LABELS.has(review.label);
        return fromBefore(
          'missed-better',
          minor
            ? `A fine move; ${review.best.san} was a little better.`
            : `No single tactic explains this one: ${review.best.san} just leads to a better position.`,
        );
      }
    }

    // Fallback: a sound move with nothing to point out.
    const close = review.best && !review.playedBest ? `, about as good as ${review.best.san}` : '';
    return {
      kind: 'engine-line',
      text: `A sound move${close}.`,
      line: bestLine.length ? bestLine : undefined,
      lineFrom: ply.before,
    };
  }
}

function legalCapture(fen: string, san: string): { san: string; uci: string } {
  const mv = new Chess(fen).move(san);
  return { san: mv.san, uci: mv.from + mv.to + (mv.promotion ?? '') };
}

/** Explains the move at index `i` from the evaluations the review was built from; null until both are there. */
export function explainAt(game: Game, review: Review, i: number): Explanation | null {
  const ply = game.plies[i];
  const move = review.moves[i];
  const before = review.evals?.[i];
  const after = review.evals?.[i + 1];
  if (!ply || !move || !before || !after) return null;
  return defaultExplainer.explain({ ply, review: move, before, after, opening: review.opening });
}

export const defaultExplainer = new TemplateExplainer();
export { formatLine, detectFork, materialAlongLine };
