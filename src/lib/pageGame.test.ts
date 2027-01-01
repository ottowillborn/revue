import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { decodeMoves, pageGame } from './pageGame';
import { parsePgn } from './pgn';
import { addOpened } from './saved';

const TCN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?{~}(^)[_]@#$,./&-*+=';
const at = (sq: string) => TCN['abcdefgh'.indexOf(sq[0]!) + (Number(sq[1]) - 1) * 8]!;
const encode = (moves: string) => moves.split(' ').map((m) => at(m.slice(0, 2)) + at(m.slice(2, 4))).join('');

const MATE = encode('e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 h5f7');
const headers = { White: 'Alice', Black: 'Bob', Result: '1-0', WhiteElo: 1500, BlackElo: 1480, TimeControl: '180+2', Termination: 'Alice won by checkmate' };
const data = (game: Record<string, unknown> = {}) => ({ game: { moveList: MATE, moveTimestamps: '1810,1800,1795,1790,1700,1650,1601', pgnHeaders: headers, ...game } });
const opts = { username: 'bob', bottom: 'w' as const, at: 5_000 };

describe('a game from Chess.com’s page', () => {
  it('decodes moves and promotions', () => {
    // The known start of 1. e4 e5.
    expect(decodeMoves('mC0K')).toEqual([{ from: 'e2', to: 'e4' }, { from: 'e7', to: 'e5' }]);
    // e7 straight to e8 as a queen, e7xd8 as a knight, and Black's b2xc1 as a rook.
    expect(decodeMoves('0~0(j]')).toEqual([
      { from: 'e7', to: 'e8', promotion: 'q' },
      { from: 'e7', to: 'd8', promotion: 'n' },
      { from: 'b2', to: 'c1', promotion: 'r' },
    ]);
    for (const bad of ['mC0', 'm ', '=C']) expect(decodeMoves(bad)).toBeNull();
  });

  it('builds the game from the player’s side, with clocks', () => {
    const info = pageGame('live/7', data(), opts)!;
    expect(info).toMatchObject({ id: 'live/7', url: 'https://www.chess.com/game/live/7', userColor: 'b', outcome: 'loss', timeClass: 'blitz', endTime: 5 });
    const game = parsePgn(info.pgn);
    expect(game.plies.map((p) => p.san).join(' ')).toBe('e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#');
    expect(new Chess(game.plies.at(-1)!.after).isCheckmate()).toBe(true);
    expect(game.plies.at(-1)!.clockMs).toBe(160_100);
    expect(game.headers.Termination).toBe('Alice won by checkmate');
    expect(pageGame('live/7', data({ uuid: 'u7' }), { ...opts, username: '' })).toMatchObject({ id: 'u7', userColor: 'w', outcome: 'win' });
  });

  it('leaves out clocks that don’t fit', () => {
    for (const moveTimestamps of [undefined, '1800', '180000,1,1,1,1,1,1']) expect(pageGame('live/7', data({ moveTimestamps }), opts)!.pgn).not.toContain('%clk');
  });

  it('gives up on anything it can’t read', () => {
    for (const d of [null, {}, data({ moveList: encode('e2e5') }), data({ moveList: '' }), data({ pgnHeaders: null }), data({ pgnHeaders: { ...headers, Variant: 'Chess960' } })])
      expect(pageGame('live/7', d, opts)).toBeNull();
  });

  it('is kept once when it is opened again from the list', () => {
    const now = pageGame('live/7', data(), opts)!;
    expect(addOpened([now], { ...now, id: 'uuid' }).map((g) => g.id)).toEqual(['uuid']);
  });
});
