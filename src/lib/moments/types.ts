import type { Outcome } from '../chesscom';
import type { Side } from '../types';

/** What can be searched for. */
export type MomentTag =
  | 'king-march'
  | 'king-hunt'
  | 'queen-sac'
  | 'queen-loss'
  | 'underpromotion'
  | 'mate'
  | 'opposite-castling'
  | 'time-scramble'
  | 'comeback'
  | 'throw'
  | 'royal-fork'
  | 'greek-gift'
  | 'many-queens'
  | 'miniature'
  | 'marathon'
  | 'stalemate'
  | 'sacrifice'
  | 'endgame'
  | 'discovered-check'
  | 'double-check'
  | 'en-passant'
  | 'brilliant';

/** From the searched player's point of view. */
export type Who = 'me' | 'them';

export interface Moment {
  tag: MomentTag;
  who: Who;
  /** Position to open the game at. */
  ply: number;
  /** That position. */
  fen: string;
  /** Orders the results: the more striking, the higher. About 1 to 100 within a tag. */
  strength: number;
  /** What happened, after "Your" or "Their": "king walk from e1 to g6, moves 24–33". */
  text: string;
  /** Kinds within the tag: a mate's pattern and piece, a promotion's piece. */
  kinds?: string[];
  /** Time scramble: the clock at its lowest. */
  ms?: number;
}

/** One game of the index: what the filters and the results need, and its moments. */
export interface IndexedGame {
  id: string;
  /** Archive month it is in, e.g. "2025/03". */
  month: string;
  /** Seconds. */
  endTime: number;
  timeClass: string;
  color: Side;
  outcome: Outcome;
  opponent: string;
  /** Lower case, without the moves: "sicilian defense najdorf variation". */
  opening: string;
  moments: Moment[];
}

/** Raise when the detectors change: months already saved are then read again. */
export const MOMENTS_VERSION = 2;
