import { Chess } from 'chess.js';
import type { Side } from '../types';
import type { Score } from '../../engine/types';
import { NAME } from './board';
import {
  alreadyHanging,
  boardAfter,
  captureHolds,
  describeGain,
  detectFork,
  findHanging,
  listTargets,
  newAttack,
  settledAlongLine,
} from './motifs';

/** Developing a piece is worth pointing out this early (full moves). */
const DEVELOP_UNTIL = 12;

/**
 * What the first move of `pv` does, as a verb phrase ("wins a pawn", "saves the
 * knight on g5"), or null when nothing checkable stands out.
 */
export function purposeOf(fen: string, pv: string[], score?: Score): string | null {
  const uci = pv[0];
  const r = uci ? boardAfter(fen, uci) : null;
  if (!uci || !r) return null;
  const side = fen.split(' ')[1] as Side;
  if (r.san.endsWith('#')) return 'is checkmate';
  if (score?.type === 'mate' && score.winner === side) return `forces mate in ${score.moves}`;

  const fork = detectFork(r.board, r.to);
  if (fork) return `forks the ${listTargets(fork.targets)}`;

  const gain = settledAlongLine(fen, pv, side, 6);
  // Won on the line itself, and still won once any recapture is counted.
  if (Math.min(gain.delta, gain.shown) >= 1 && !r.san.includes('=')) {
    const what = describeGain(fen, gain.end, side);
    if (!what.endsWith('of material') || r.san.includes('x')) return `wins ${what}`;
  }

  const loose = alreadyHanging(fen, side);
  if (loose) {
    const now = loose.square === uci.slice(0, 2) ? uci.slice(2, 4) : loose.square;
    const still = findHanging(r.fen, side, now, 0, pv[1]);
    if (!still || !captureHolds(r.fen, still.capture)) return `saves the ${NAME[loose.type]} on ${loose.square}`;
  }

  if (r.san.startsWith('O-O')) return 'gets the king to safety';
  const hit = newAttack(fen, uci);
  if (hit) return `attacks the ${NAME[hit.target.type]} on ${hit.target.square}`;

  const mv = new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  const home = side === 'w' ? '1' : '8';
  if ((mv.piece === 'n' || mv.piece === 'b') && mv.from[1] === home && mv.to[1] !== home && Number(fen.split(' ')[5]) <= DEVELOP_UNTIL) {
    return `develops the ${NAME[mv.piece]}`;
  }
  return null;
}
