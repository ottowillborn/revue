import type { Side } from '../types';
import type { Label } from '../review/config';
import type { Cause } from '../review/causes';

export type TrainKind = 'puzzle' | 'opening';

export interface TrainMove {
  san: string;
  uci: string;
}

/** Spaced-repetition state (Leitner boxes). */
export interface Schedule {
  /** 0 = new or last answered wrong; 1–4 = right that many times in a row (capped). */
  box: number;
  /** When it is next due (ms since epoch). */
  due: number;
  seen: number;
  correct: number;
  lastAt?: number;
  lastRight?: boolean;
}

export interface TrainMeta {
  gameId: string;
  url: string;
  opponent: string;
  /** ISO date the game ended. */
  date: string;
  timeClass: string;
  eco: string | null;
  opening: string | null;
  /** Opening family, e.g. "Sicilian Defense". */
  family: string | null;
}

/** One training item: a puzzle from a mistake, or an opening-drill position. */
export interface TrainItem {
  id: string;
  kind: TrainKind;
  /** Lowercase Chess.com username of the player who trains it. */
  username: string;
  /** Ply number of the move to find (1-based, as in the game). */
  ply: number;
  /** Position to solve, before the move. */
  fen: string;
  side: Side;
  /** Opening drill: the game's start position and the moves played up to `fen`. */
  startFen?: string;
  setup?: TrainMove[];
  /** The opponent's move that led to `fen`, if any (shown as the last move). */
  prev?: TrainMove;
  /** What was played in the game. */
  played: TrainMove;
  /** The answer shown by "Show solution". */
  best: TrainMove;
  /** Best line from `fen` (starts with `best`). */
  line: TrainMove[];
  /** UCI moves accepted as right. */
  accept: string[];
  /** The played move's label in the game. */
  label: Label;
  /** What went wrong, when the rules can name it (puzzles only; missing on items saved before it existed). */
  cause?: Cause;
  /** Opening drill: why it is a drill item. */
  reason?: 'left-book' | 'lost-ground';
  /** The answer was hard to find: kept, but not trained. Missing until a full review has judged it. */
  hard?: boolean;
  meta: TrainMeta;
  createdAt: number;
  srs: Schedule;
}
