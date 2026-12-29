import { parseInfo } from '../engine/uci';
import { terminalEval, toPositionEval } from '../engine/evaluate';
import type { PositionEval } from '../engine/types';
import { MORPHY_RECORDING } from './fakeEngine';
import checkRecording from './fixtures/check-not-sacrifice-uci.json';

/** The sample game's evaluations, rebuilt from recorded raw UCI output. */
export function morphyEvals(): PositionEval[] {
  return MORPHY_RECORDING.positions.map((p) =>
    p.terminal ? terminalEval(p.fen)! : toPositionEval(p.fen, p.lines.map((l) => parseInfo(l)!)),
  );
}

interface Recording {
  positions: { fen: string; lines: string[]; terminal?: string }[];
}

function evalsOf(rec: Recording): PositionEval[] {
  return rec.positions.map((p) =>
    p.terminal ? terminalEval(p.fen)! : toPositionEval(p.fen, p.lines.map((l) => parseInfo(l)!)),
  );
}

/**
 * A user's game where 21.Qxe5+ leaves a knight loose but gives check, so it
 * is not a sacrifice. Recorded at depth 16 / 1500 ms; movetext only.
 */
export const CHECK_GAME_PGN = `1. e4 c5 2. Nc3 e5 3. Nf3 Nc6 4. Bc4 d6 5. d3 Bg4 6. Be3 h6 7. Bd5 a6 8. h3 Bd7
9. O-O Qc8 10. Nh2 g5 11. g3 g4 12. Nxg4 f5 13. exf5 Bxf5 14. Bf3 Nd4 15. Bxd4
cxd4 16. Nd5 Rb8 17. Nb6 Qe6 18. Bd5 Qg6 19. Qe2 h5 20. Nxe5 dxe5 21. Qxe5+ Ne7
22. Qxb8+ 1-0`;

export function checkGameEvals(): PositionEval[] {
  return evalsOf(checkRecording as Recording);
}
