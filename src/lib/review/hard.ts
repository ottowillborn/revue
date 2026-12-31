import type { Ply } from '../types';
import type { PositionEval } from '../../engine/types';
import { LABEL_CONFIG as C, RETRY_LABELS, type Label } from './config';
import { boardAfter, captureHolds, detectFork, findHanging, findNewPin, settledAlongLine } from './motifs';
import { VALUE } from './board';
import { purposeOf } from './purpose';
import { pointsFor } from './win';

export interface HardInput {
  ply: Ply;
  label: Label;
  playedBest: boolean;
  before: PositionEval;
  after: PositionEval;
}

/** Mates this short are worth spotting, for either side. */
const SHORT_MATE = C.hardPlies / 2;

/**
 * A bad move that was hard to avoid: the better move was quiet and had no
 * point a player could see soon, nearly everything else was bad too, and what
 * was played doesn't simply lose something. When in doubt, false. Undefined
 * when there is no second engine line to compare (the quick pass).
 */
export function isHardToFind({ ply, label, playedBest, before, after }: HardInput): boolean | undefined {
  if (playedBest || !RETRY_LABELS.has(label)) return false;
  if (!before.lines[1]) return undefined;
  return bestStandsAlone(before, ply) && !easyToSee(before, ply) && !simplyLoses(ply, after);
}

function bestStandsAlone(before: PositionEval, ply: Ply): boolean {
  const [best, second] = before.lines;
  return pointsFor(best!.score, ply.color) - pointsFor(second!.score, ply.color) >= C.hardMinGap;
}

/** The better move is forcing, or does something checkable within a few plies. */
function easyToSee(before: PositionEval, ply: Ply): boolean {
  const { pv, score } = before.lines[0]!;
  const r = pv[0] ? boardAfter(ply.before, pv[0]) : null;
  if (!r || /[x+#=]/.test(r.san)) return true;
  if (score.type === 'mate' && score.winner === ply.color && score.moves <= SHORT_MATE) return true;
  return purposeOf(ply.before, pv.slice(0, C.hardPlies)) !== null;
}

/** The move played hangs something, or runs into a short mate or tactic. */
function simplyLoses(ply: Ply, after: PositionEval): boolean {
  const { score } = after;
  if (score.type === 'mate' && score.winner !== ply.color && score.moves <= SHORT_MATE) return true;
  const pv = after.lines[0]?.pv ?? [];
  const reply = pv[0] ? boardAfter(ply.after, pv[0]) : null;
  if (reply && detectFork(reply.board, reply.to)) return true;
  if (findNewPin(ply.before, ply.after, ply.color, ply.to, reply?.san.includes('x') ? undefined : pv[0])) return true;
  for (const plies of [C.hardPlies, C.hardLossPlies]) {
    const lost = settledAlongLine(ply.after, pv, ply.color, plies, ply.before);
    if (Math.min(lost.delta, lost.shown) <= -1) return true;
  }
  const hang = findHanging(ply.after, ply.color, ply.to, ply.captured ? VALUE[ply.captured] : 0, pv[0]);
  return !!hang && captureHolds(ply.after, hang.capture);
}
