import { describe, expect, it } from 'vitest';
import { uciLineToSan } from '../chessutil';
import { newSchedule } from './schedule';
import { ofTheme, themeOf } from './themes';
import type { TrainItem } from './types';

/** A puzzle from `fen` where `played` was chosen over the first move of `line`. */
function puzzle(fen: string, played: string, line: string[], p: Partial<TrainItem> = {}): TrainItem {
  const moves = uciLineToSan(fen, line).map(({ san, uci }) => ({ san, uci }));
  expect(moves).toHaveLength(line.length);
  return {
    id: 'p',
    kind: 'puzzle',
    username: 'me',
    ply: 41,
    fen,
    side: fen.split(' ')[1] as 'w' | 'b',
    played: uciLineToSan(fen, [played])[0]!,
    best: moves[0]!,
    line: moves,
    accept: [line[0]!],
    label: 'mistake',
    meta: { gameId: 'g', url: '', opponent: 'x', date: '', timeClass: 'blitz', eco: null, opening: null, family: null },
    createdAt: 0,
    srs: newSchedule(0),
    ...p,
  };
}

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const BACK_RANK = '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1';
/** White's rook can take a loose knight on d5. */
const LOOSE = 'r4rk1/ppp2ppp/8/3n4/8/8/PPP2PPP/R2R2K1 w - - 0 1';

describe('themeOf', () => {
  it('calls a forced checkmate a missed mate, whatever else happened', () => {
    expect(themeOf(puzzle(BACK_RANK, 'g1f1', ['a1a8'], { cause: 'hung-piece' }))).toBe('mate');
    // Too long for the stored line to show: the cause says so.
    expect(themeOf(puzzle(START, 'a2a3', ['e2e4'], { cause: 'missed-mate' }))).toBe('mate');
  });

  it("doesn't take the opponent's mate at the end of the best line for a missed one", () => {
    expect(themeOf(puzzle(START, 'a2a3', ['f2f3', 'e7e5', 'g2g4', 'd8h4'], { cause: 'allowed-mate' }))).toBe('defence');
  });

  it('calls winning a piece a crushing blow', () => {
    expect(themeOf(puzzle(LOOSE, 'a2a3', ['d1d5']))).toBe('win');
  });

  it("doesn't count taking back, or taking the same piece another way", () => {
    const prev = { san: 'Nxd5', uci: 'f6d5' };
    expect(themeOf(puzzle(LOOSE, 'a2a3', ['d1d5'], { prev, cause: 'hung-piece' }))).toBe('hanging');
    expect(themeOf(puzzle('6k1/5ppp/8/3n4/8/2N5/5PPP/3R2K1 w - - 0 1', 'c3d5', ['d1d5'], { cause: 'tactic' }))).toBe('defence');
  });

  it('sorts the rest by what the played move allowed', () => {
    expect(themeOf(puzzle(START, 'a2a3', ['e2e4'], { cause: 'tactic' }))).toBe('defence');
    expect(themeOf(puzzle(START, 'a2a3', ['e2e4'], { cause: 'lost-pawn' }))).toBe('hanging');
    expect(themeOf(puzzle(START, 'a2a3', ['e2e4']))).toBe('quiet');
    expect(themeOf(puzzle('4k3/8/8/8/4P3/8/8/4K3 w - - 0 1', 'e1d1', ['e1f2']))).toBe('endgame');
  });

  it('leaves opening drills out', () => {
    const drill = puzzle(START, 'a2a3', ['e2e4'], { kind: 'opening' });
    expect(themeOf(drill)).toBeNull();
    expect(ofTheme([drill], 'quiet')).toEqual([]);
  });
});
