import { Chess } from 'chess.js';
import type { Ply, Side } from '../types';
import type { PositionEval } from '../../engine/types';
import { uciLineToSan } from '../chessutil';
import { NAME, VALUE, parseBoard, sqIndex } from './board';
import { seeSquare } from './see';
import {
  boardAfter,
  captureNet,
  alreadyHanging,
  describeGain,
  describePin,
  detectFork,
  findHanging,
  findNewPin,
  givesUpCastling,
  isBackRankMate,
  exchangeStart,
  isEndgame,
  listTargets,
  materialAlongLine,
  newAttack,
  settledAlongLine,
  winnings,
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
  /** The position before the captures that led to this move, so that taking back isn't called winning. */
  base?: string;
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
  | 'stalemate'
  | 'drawn'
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

/** The best move stands alone when the second-best is at least this much win% worse. */
const ONLY_MOVE_GAP = 13;
/** Below this win% there is little left to lose. */
const LOST = 15;
/** Half-moves of a mating line spelled out in the text. */
const MATE_SHOWN = 7;

const ING = { wins: 'winning', 'wins back': 'winning back', recaptures: 'recapturing', promotes: 'promoting' } as const;

const mateLine = (fen: string, line: { san: string }[], moves: number) =>
  formatLine(fen, line.slice(0, moves * 2 - 1), MATE_SHOWN) + (moves * 2 - 1 > Math.min(MATE_SHOWN, line.length) ? ' …' : '.');

export class TemplateExplainer implements Explainer {
  /** What happened, plus (for bad moves) the better move and a takeaway. */
  explain(ctx: ExplainContext): Explanation {
    const e = this.cause(ctx);
    const { review, before, ply } = ctx;
    if (!RETRY_LABELS.has(review.label) || review.playedBest || !review.best) return e;
    const does = purposeOf(ply.before, before.lines[0]?.pv ?? [], before.lines[0]?.score, ctx.base);
    const { san } = review.best;
    if (e.kind === 'missed-better') {
      return does ? { ...e, found: true, text: `${san} was stronger: it ${does}.` } : { ...e, found: false };
    }
    // Texts about a missed chance already name the better move.
    // (A line that punishes the move can contain the same one; that doesn't.)
    const named = e.lineFrom === ply.before && e.text.includes(san);
    return { ...e, found: true, better: named ? undefined : { san, does }, takeaway: TAKEAWAY[e.kind] };
  }

  private cause({ ply, review, before, after, opening, base }: ExplainContext): Explanation {
    const side = ply.color;
    const opp = other(side);
    const { bestLine } = review;
    const bestMate = before.lines[0]?.score;

    if (review.label === 'book') {
      return { kind: 'book', text: opening ? `Book move: ${opening.name} (${opening.eco}).` : 'A known opening move.' };
    }
    if (review.label === 'forced') return { kind: 'forced', text: 'The only legal move.' };
    if (after.terminal === 'checkmate') return { kind: 'checkmate', text: 'Checkmate.' };
    if (after.terminal === 'stalemate') {
      return { kind: 'stalemate', text: `Stalemate: ${colorName(opp)} has no legal move, so it’s a draw.`, lineFrom: ply.after };
    }
    if (after.terminal) {
      const fifty = Number(ply.after.split(' ')[4]) >= 100;
      const why = fifty ? 'Fifty moves without a capture or a pawn move' : 'Neither side has enough left to checkmate';
      return { kind: 'drawn', text: `${why}, so it’s a draw.`, lineFrom: ply.after };
    }
    const poor = RETRY_LABELS.has(review.label);

    // 1. Missed mate: the engine had a forced mate for the mover, and the move doesn't keep one.
    if (
      !review.playedBest &&
      bestMate?.type === 'mate' &&
      bestMate.winner === side &&
      !(after.score.type === 'mate' && after.score.winner === side)
    ) {
      return {
        kind: 'missed-mate',
        text: `${poor ? 'Misses' : 'Still fine, but it misses'} mate in ${bestMate.moves}: ${mateLine(ply.before, bestLine, bestMate.moves)}`,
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
      const shown = mateLine(ply.after, reply, after.score.moves);
      if (isBackRankMate(ply.after, pv.slice(0, after.score.moves * 2 - 1))) {
        return {
          kind: 'back-rank',
          text: `Back-rank weakness: this allows mate in ${after.score.moves}: ${shown}`,
          line: reply,
          lineFrom: ply.after,
          plies: after.score.moves * 2 - 1,
        };
      }
      return {
        kind: 'allowed-mate',
        text: `${poor ? 'Allows' : 'Already losing, and it allows'} mate in ${after.score.moves}: ${shown}`,
        line: reply,
        lineFrom: ply.after,
        plies: after.score.moves * 2 - 1,
      };
    }

    if (review.label === 'brilliant') {
      const points = `${review.sacrifice} point${review.sacrifice === 1 ? '' : 's'}`;
      const rated = review.playedBest ? 'the engine rates this as the best continuation' : 'the engine rates this as good as its own choice';
      return {
        kind: 'sacrifice',
        text: `A sacrifice: ${colorName(opp)} can win ${points} of material, yet ${rated}.`,
        ...(review.playedBest
          ? { line: bestLine, lineFrom: ply.before }
          : { line: uciLineToSan(ply.after, after.lines[0]?.pv ?? []), lineFrom: ply.after }),
      };
    }
    if (review.label === 'great' || review.label === 'best') {
      const does = purposeOf(ply.before, before.lines[0]?.pv ?? [], before.lines[0]?.score, base);
      const only = review.secondWin !== undefined && review.bestWin - review.secondWin >= ONLY_MOVE_GAP;
      const lead = !only
        ? 'The engine’s first choice'
        : review.bestWin < 40
          ? 'The best defence: anything else is clearly worse'
          : review.secondWin! < 55
            ? 'The only good move here: anything else is clearly worse'
            : 'The strongest move by a clear margin';
      return {
        kind: only ? 'only-move' : 'engine-line',
        text: does ? `${lead}. It ${does}.` : `${lead}.`,
        line: bestLine.length ? bestLine : undefined,
        lineFrom: ply.before,
      };
    }

    const bad = review.loss >= 2 && !review.playedBest && review.label !== 'excellent';
    if (bad) {
      // A move labelled good can still give something up; say that it mattered little.
      const soften = (e: Explanation): Explanation =>
        poor || e.kind === 'missed-better'
          ? e
          : { ...e, text: `${review.winAfter < LOST ? 'Already losing, and it' : 'Good enough, but it'} ${e.text[0]!.toLowerCase()}${e.text.slice(1)}` };
      const fault = this.fault({ ply, review, before, after, base: base ?? ply.before });
      if (fault) return soften(fault);
    }

    // Fallback: a move with nothing to point out.
    const close = review.best && !review.playedBest ? `, about as good as ${review.best.san}` : '';
    return {
      kind: 'engine-line',
      text: review.winAfter < LOST ? `Already losing here; nothing else helps${close ? ' much either' : ''}.` : `A sound move${close}.`,
      line: bestLine.length ? bestLine : undefined,
      lineFrom: ply.before,
    };
  }

  /** What a move that cost something did wrong; null when nothing can be named. */
  private fault({ ply, review, before, after, base }: ExplainContext & { base: string }): Explanation | null {
    const side = ply.color;
    const opp = other(side);
    const bestPv = before.lines[0]?.pv ?? [];
    const replyPv = after.lines[0]?.pv ?? [];
    const replyLine = replyPv.length ? uciLineToSan(ply.after, replyPv) : [];
    const fromAfter = (kind: ExplanationKind, text: string): Explanation => ({ kind, text, line: replyLine, lineFrom: ply.after });
    const fromBefore = (kind: ExplanationKind, text: string): Explanation => ({ kind, text, line: review.bestLine, lineFrom: ply.before });
    const along = (plies: number) => settledAlongLine(ply.after, replyPv, side, plies, ply.before);
    const near = along(6);
    // What the line shows, and what is left once the last exchange is played out.
    const lost = near.shown;
    const gained = review.best ? materialAlongLine(ply.before, bestPv, side, 6).delta : 0;
    const missed = () => {
      if (!review.best || gained <= lost) return null;
      const won = winnings(ply.before, bestPv, side, base);
      if (!won) return null;
      // Missed fork: the best move itself forks.
      const r = boardAfter(ply.before, review.best.uci);
      const fork = r && detectFork(r.board, r.to);
      if (fork) return fromBefore('missed-fork', `Misses ${review.best.san}, forking ${listTargets(fork.targets)}.`);
      return fromBefore('missed-material', `Misses ${review.best.san}, ${ING[won.way]} ${won.what}.`);
    };

    // A missed chance is first of all about what wasn't played.
    if (review.label === 'miss') {
      const m = missed();
      if (m) return m;
    }

    // 3. Hanging piece: a piece of the mover's can be won with a legal capture.
    const took = ply.captured ? VALUE[ply.captured] : 0;
    const hang = findHanging(ply.after, side, ply.to, took, replyPv[0]);
    const net = hang ? captureNet(ply.after, hang.capture) : 0;
    const hangs = (): Explanation | null => {
      if (!hang || net - took < 2) return null;
      const name = NAME[hang.type];
      const free = hang.free && net >= VALUE[hang.type];
      const gain = Math.min(hang.gain, hang.square === ply.to ? net - took : net);
      // Was it there to be taken before this move, too?
      const was = hang.square !== ply.to && alreadyHanging(ply.before, side)?.square === hang.square;
      const text = was
        ? `Doesn’t deal with the attack on the ${name} on ${hang.square}: ${hang.capture} ${free ? 'takes it for free' : `wins ${gain} points of material`}.`
        : free
          ? `Hangs the ${name} on ${hang.square}: ${hang.capture} takes it for free.`
          : `Leaves the ${name} on ${hang.square} under-protected: ${hang.capture} wins ${gain} points of material.`;
      if (replyLine[0]?.san === hang.capture) return { ...fromAfter('hanging-piece', text), plies: free ? 1 : 3 };
      // The engine prefers something else, so show the capture the text is about.
      const capture = legalCapture(ply.after, hang.capture);
      return { kind: 'hanging-piece', text, line: [capture], lineFrom: ply.after, plies: 1 };
    };
    // The engine's own reply takes it, and comes out ahead: no doubt about it.
    const taken = !!hang && replyLine[0]?.san === hang.capture;
    const h = !taken || near.delta <= -1 ? hangs() : null;
    if (taken && h) return h;

    // 4. Fork: the opponent's best reply forks two pieces, and wins something.
    if (replyPv[0] && near.delta <= -1) {
      const r = boardAfter(ply.after, replyPv[0]);
      const fork = r && detectFork(r.board, r.to);
      if (fork) return { ...fromAfter('fork', `Allows a fork: ${r.san} hits ${listTargets(fork.targets)}.`), plies: 3 };
    }

    // 5. Pin: the moved piece walks into one, or the reply creates one, and the line loses something to it.
    // (A reply that takes something is about what it takes.)
    const takes = replyLine[0]?.san.includes('x') ?? false;
    const pin = takes || near.delta > -1 ? null : findNewPin(ply.before, ply.after, side, ply.to, replyPv[0], lost <= -2);
    if (pin) return { ...fromAfter('pin', describePin(pin)), plies: 3 };

    // 6. Material lost along the engine's main line, and not lost anyway.
    if (lost <= -2 && near.delta <= -2 && lost < gained) {
      const what = describeGain(ply.before, near.end, opp);
      const line = formatLine(ply.after, replyLine, near.plies);
      const text = what === 'a new queen' ? `Lets ${colorName(opp)} make a new queen: ${line}.` : `Loses ${what} by force: ${line}.`;
      return { ...fromAfter('material-line', text), plies: near.plies };
    }

    // A piece the engine's reply leaves alone, if taking it really works.
    if (h) return h;

    // 7. Missed material or a missed fork.
    const m = missed();
    if (m) return m;

    // 8. A pawn, or material that goes a little later in the line, and stays lost.
    const later = near.delta <= -1 ? near : along(8);
    if (later.delta <= -1 && later.delta < gained && along(10).delta <= -1) {
      const first = replyLine[0]!;
      const square = first.uci.slice(2, 4);
      const pawn = parseBoard(ply.after)[sqIndex(square)];
      const pawnTaken = later.delta === -1 && pawn?.type === 'p' && pawn.color === side && seeSquare(parseBoard(ply.after), sqIndex(square), opp) > 0;
      const what = describeGain(ply.before, later.end, opp);
      if (pawnTaken) return { ...fromAfter('lost-pawn', `Loses the pawn on ${square}: ${first.san} takes it.`), plies: 1 };
      // Only name what the line itself shows, not recaptures still to come.
      // A lone point left over from uneven trades isn't a lost pawn.
      if (later.delta === later.shown && what !== 'a new queen' && (later.delta < -1 || what === 'a pawn')) {
        return {
          ...fromAfter(
            later.delta === -1 ? 'lost-pawn' : 'material-line',
            `Loses ${what} a few moves later: ${formatLine(ply.after, replyLine, later.plies)}.`,
          ),
          plies: later.plies,
        };
      }
    }

    // 9. Trading down into a lost endgame: a piece was taken, in return for one.
    const back = replyPv[0]?.slice(2, 4) === ply.to || base !== ply.before;
    if (took > 1 && back && isEndgame(ply.after) && review.winAfter <= 25 && review.winBefore >= 35) {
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
    if (!review.best) return null;
    if (RETRY_LABELS.has(review.label)) {
      return fromBefore('missed-better', `No single tactic explains this one: ${review.best.san} just leads to a better position.`);
    }
    return fromBefore(
      'missed-better',
      review.winAfter < LOST ? `Already losing; ${review.best.san} was a little better.` : `A fine move; ${review.best.san} was a little better.`,
    );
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
  return defaultExplainer.explain({ ply, review: move, before, after, opening: move.opening, base: exchangeStart(game.plies, i) });
}

export const defaultExplainer = new TemplateExplainer();
export { formatLine, detectFork, materialAlongLine };
