import type { Side } from '../types';
import type { Score } from '../../engine/types';
import { NAME } from './board';
import {
  alreadyHanging,
  boardAfter,
  captureHolds,
  detectFork,
  findHanging,
  listTargets,
  newAttack,
  settledAlongLine,
  winnings,
} from './motifs';

/** Developing a piece is worth pointing out this early (full moves). */
const DEVELOP_UNTIL = 12;

/**
 * What the first move of `pv` does, as a verb phrase ("wins a pawn", "saves the
 * knight on g5"), or null when nothing checkable stands out. `base` is the
 * position before the captures that led to `fen`, if any.
 */
export function purposeOf(fen: string, pv: string[], score?: Score, base = fen): string | null {
  const uci = pv[0];
  const r = uci ? boardAfter(fen, uci) : null;
  if (!uci || !r) return null;
  const side = fen.split(' ')[1] as Side;
  if (r.san.endsWith('#')) return 'is checkmate';
  if (score?.type === 'mate' && score.winner === side) return `forces mate in ${score.moves}`;

  const won = winnings(fen, pv, side, base);
  const fork = won && detectFork(r.board, r.to);
  if (fork) return `forks ${listTargets(fork.targets)}`;
  if (won && (!won.what.endsWith('of material') || r.san.includes('x'))) return `${won.way} ${won.what}`;

  // Nothing is saved if the line loses as much anyway.
  const gain = settledAlongLine(fen, pv, side, 6);
  const loose = Math.min(gain.delta, gain.shown) > -2 ? alreadyHanging(fen, side) : null;
  if (loose) {
    const now = loose.square === uci.slice(0, 2) ? uci.slice(2, 4) : loose.square;
    const still = findHanging(r.fen, side, now, 0, pv[1]);
    if (!still || !captureHolds(r.fen, still.capture)) return `saves the ${NAME[loose.type]} on ${loose.square}`;
  }

  if (r.san.startsWith('O-O')) return 'gets the king to safety';
  const hit = newAttack(fen, uci);
  if (hit) return `attacks the ${NAME[hit.target.type]} on ${hit.target.square}`;

  const piece = r.board[r.to]!.type;
  const home = side === 'w' ? '1' : '8';
  if ((piece === 'n' || piece === 'b') && uci[1] === home && uci[3] !== home && Number(fen.split(' ')[5]) <= DEVELOP_UNTIL) {
    return `develops the ${NAME[piece]}`;
  }
  return null;
}
