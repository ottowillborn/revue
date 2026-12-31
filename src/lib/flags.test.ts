import { describe, expect, it } from 'vitest';
import type { RecentGame } from './chesscom';
import { applyChanges, fillIn, isFlagChange, withFlagged } from './flags';

const game = (n: number, white = 'Me'): RecentGame => ({
  id: `uuid-${n}`,
  url: `https://www.chess.com/game/live/${n}`,
  pgn: '1. e4 *',
  endTime: n,
  timeClass: 'blitz',
  timeControl: '180',
  rated: true,
  white: { username: white, rating: 1, result: 'win' },
  black: { username: 'opp', rating: 1, result: 'resigned' },
  userColor: 'w',
  outcome: 'win',
});

describe('flags', () => {
  it('applies choices in order and fills in the games once listed', () => {
    let f = applyChanges({}, [
      { key: 'live/1', flagged: true, at: 5 },
      { key: 'live/2', flagged: true, at: 6 },
      { key: 'live/2', flagged: false, at: 7 },
    ]);
    expect(f).toEqual({ 'live/1': { at: 5 } });
    expect(fillIn(f, [game(2)])).toBe(f);
    f = fillIn(f, [game(1), game(2)]);
    expect(f['live/1']!.game!.id).toBe('uuid-1');
    // Flagging again keeps what is known.
    expect(applyChanges(f, [{ key: 'live/1', flagged: true, at: 9 }])).toEqual(f);
  });

  it('keeps the player’s flagged games listed after newer ones, without repeats', () => {
    const f = { 'live/1': { at: 1, game: game(1) }, 'live/3': { at: 1, game: game(3) }, 'live/2': { at: 1, game: game(2, 'Someone') } };
    expect(withFlagged(f, 'me', [game(9), game(3)]).map((g) => g.id)).toEqual(['uuid-9', 'uuid-3', 'uuid-1']);
  });

  it('rejects malformed messages', () => {
    expect(isFlagChange({ key: 'live/1', flagged: true, at: 1 })).toBe(true);
    for (const v of [null, {}, { key: '__proto__', flagged: true, at: 1 }, { key: 'live/1', flagged: 1, at: 1 }]) expect(isFlagChange(v)).toBe(false);
  });
});
