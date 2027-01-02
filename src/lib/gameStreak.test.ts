import { describe, expect, it } from 'vitest';
import type { Outcome, RecentGame } from './chesscom';
import { gameStreak, streakLong, streakShort } from './gameStreak';

const game = (outcome: Outcome, i: number, username = 'Me'): RecentGame => ({
  id: `g${i}`,
  url: '',
  pgn: '',
  endTime: 1000 - i,
  timeClass: 'blitz',
  timeControl: '180',
  rated: true,
  white: { username, rating: 1000, result: '' },
  black: { username: 'Other', rating: 1000, result: '' },
  userColor: 'w',
  outcome,
});
const list = (s: string) => [...s].map((c, i) => game(c === 'W' ? 'win' : c === 'L' ? 'loss' : 'draw', i));
const short = (s: string) => {
  const r = gameStreak(list(s), 'me');
  return r && streakShort(r);
};

describe('gameStreak', () => {
  it('counts from the latest game back to the first other result', () => {
    expect(short('WWWLW')).toBe('W3');
    expect(short('LLWWW')).toBe('L2');
    expect(short('WWDW')).toBe('W2');
    expect(short('LL')).toBe('L2');
  });

  it('is nothing after one game, a draw or no games', () => {
    expect(short('WLLL')).toBeNull();
    expect(short('DWWW')).toBeNull();
    expect(short('')).toBeNull();
  });

  it('says when it may be longer, and leaves out flagged games past the latest ones', () => {
    expect(short('W'.repeat(23))).toBe('W20+');
    expect(short('W'.repeat(19) + 'LW')).toBe('W19');
  });

  it('leaves out pasted and other players’ games', () => {
    expect(gameStreak([...list('WW'), { ...game('win', 8), id: 'local:1' }, game('win', 9, 'Someone')], 'me')?.games).toBe(2);
  });

  it('reads out in words', () => {
    expect(streakLong({ outcome: 'loss', games: 4, more: false })).toBe('4 losses in a row');
    expect(streakLong({ outcome: 'win', games: 20, more: true })).toBe('20 or more wins in a row');
  });
});
