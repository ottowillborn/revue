import { parseInfo } from '../engine/uci';
import { terminalEval, toPositionEval } from '../engine/evaluate';
import type { PositionEval } from '../engine/types';
import { MORPHY_RECORDING } from './fakeEngine';

/** The sample game's evaluations, rebuilt from recorded raw UCI output. */
export function morphyEvals(): PositionEval[] {
  return MORPHY_RECORDING.positions.map((p) =>
    p.terminal ? terminalEval(p.fen)! : toPositionEval(p.fen, p.lines.map((l) => parseInfo(l)!)),
  );
}
