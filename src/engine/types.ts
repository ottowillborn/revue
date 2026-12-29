import type { Side } from '../lib/types';

/** Score exactly as UCI reports it: from the side to move. */
export interface RawScore {
  kind: 'cp' | 'mate';
  value: number;
}

/**
 * Score from White's point of view. Mates carry an explicit winner so a
 * finished mate (0 moves) is unambiguous.
 */
export type Score = { type: 'cp'; cp: number } | { type: 'mate'; moves: number; winner: Side };

export interface InfoLine {
  depth: number;
  multipv: number;
  score: RawScore;
  pv: string[];
  nodes?: number;
}

export interface EngineLine {
  /** White POV. */
  score: Score;
  pv: string[];
  depth: number;
}

export interface PositionEval {
  fen: string;
  /** Best first; MultiPV order. Empty for terminal positions. */
  lines: EngineLine[];
  /** Main evaluation, White POV. */
  score: Score;
  terminal?: 'checkmate' | 'stalemate' | 'draw';
  depth: number;
}

export interface EngineSettings {
  depth: number;
  movetimeMs: number;
  multiPv: number;
}

export const DEFAULT_ENGINE_SETTINGS: EngineSettings = { depth: 16, movetimeMs: 1500, multiPv: 2 };

/** Identifies the engine build in cache keys. */
export const ENGINE_ID = 'sf19-lite-single';
