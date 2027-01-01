import { describe, expect, it } from 'vitest';
import type { RecentGame } from '../chesscom';
import { parsePgn } from '../pgn';
import { SAMPLE_PGN } from '../sample';
import { detectMoments, indexGame, openingName } from './detect';
import type { MomentTag } from './types';

const info = (over: Partial<RecentGame> = {}): RecentGame => ({
  id: 'g1',
  url: '',
  pgn: '',
  endTime: 1_700_000_000,
  timeClass: 'blitz',
  timeControl: '180',
  rated: true,
  white: { username: 'me', rating: 1500, result: 'win' },
  black: { username: 'foe', rating: 1500, result: 'checkmated' },
  userColor: 'w',
  outcome: 'win',
  ...over,
});
const find = (pgn: string, tag: MomentTag, over: Partial<RecentGame> = {}) => detectMoments(parsePgn(pgn), info(over)).filter((m) => m.tag === tag);

describe('moments', () => {
  it('finds the queen sacrifice and quick win of the Opera game, from either side', () => {
    const [sac] = find(SAMPLE_PGN, 'queen-sac');
    expect(sac).toMatchObject({ who: 'me', ply: 31, text: 'queen given up on b8, move 16, then mate on move 17' });
    expect(find(SAMPLE_PGN, 'miniature')[0]!.text).toBe('win in 17 moves');
    expect(find(SAMPLE_PGN, 'queen-sac', { userColor: 'b', outcome: 'loss' })[0]!.who).toBe('them');
  });

  it('finds Short’s king walk against Timman', () => {
    const pgn = `1. e4 Nf6 2. e5 Nd5 3. d4 d6 4. Nf3 g6 5. Bc4 Nb6 6. Bb3 Bg7 7. Qe2 Nc6 8. O-O O-O 9. h3 a5 10. a4 dxe5 11. dxe5 Nd4 12. Nxd4 Qxd4
13. Re1 e6 14. Nd2 Nd5 15. Nf3 Qc5 16. Qe4 Qb4 17. Bc4 Nb6 18. b3 Nxc4 19. bxc4 Re8 20. Rd1 Qc5 21. Qh4 b6 22. Be3 Qc6 23. Bh6 Bh8 24. Rd8 Bb7
25. Rad1 Bg7 26. R8d7 Rf8 27. Bxg7 Kxg7 28. R1d4 Rae8 29. Qf6+ Kg8 30. h4 h5 31. Kh2 Rc8 32. Kg3 Rce8 33. Kf4 Bc8 34. Kg5 1-0`;
    expect(find(pgn, 'king-march')).toEqual([expect.objectContaining({ who: 'me', ply: 67, text: 'king walk from h2 to g5, moves 32–34' })]);
  });

  it('finds the king hunt of Lasker – Thomas, and its mate', () => {
    const pgn = `1. d4 e6 2. Nf3 f5 3. Nc3 Nf6 4. Bg5 Be7 5. Bxf6 Bxf6 6. e4 fxe4 7. Nxe4 b6 8. Ne5 O-O 9. Bd3 Bb7 10. Qh5 Qe7 11. Qxh7+ Kxh7
12. Nxf6+ Kh6 13. Neg4+ Kg5 14. h4+ Kf4 15. g3+ Kf3 16. Be2+ Kg2 17. Rh2+ Kg1 18. O-O-O# 1-0`;
    expect(find(pgn, 'king-hunt')[0]).toMatchObject({ who: 'me', ply: 21, text: 'king hunt: 8 checks, from g8 to g1, moves 11–18' });
    expect(find(pgn, 'mate')[0]!.kinds).toEqual(['castling', 'king']);
    expect(find(pgn, 'queen-sac')).toHaveLength(1);
  });

  it('tells mates apart', () => {
    const smothered = '[FEN "r6k/6pp/8/6N1/8/8/8/6K1 w - - 0 1"]\n\n1. Nf7+ Kg8 2. Nh6+ Kh8 *';
    expect(find(smothered, 'mate')).toEqual([]);
    expect(find('[FEN "6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1"]\n\n1. Nf7# 1-0', 'mate')[0]!.kinds).toEqual(['smothered', 'knight']);
    expect(find('[FEN "6k1/5ppp/8/8/8/8/8/3R2K1 w - - 0 1"]\n\n1. Rd8# 1-0', 'mate')[0]!.kinds).toEqual(['back-rank', 'rook']);
    expect(find('1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0', 'mate')[0]!.kinds).toEqual(['scholar’s', 'queen']);
  });

  it('doesn’t take a queen trade for a sacrifice', () => {
    const trade = '1. e4 e5 2. d4 exd4 3. Qxd4 Nc6 4. Qd1 d6 5. Nf3 Nf6 6. e5 dxe5 7. Qxd8+ Nxd8 8. Nxe5 Be7 1-0';
    expect(find(trade, 'queen-sac')).toEqual([]);
  });

  it('finds sacrifices of less than the queen, not trades', () => {
    expect(find(SAMPLE_PGN, 'sacrifice').map((m) => m.text)).toEqual(['knight sacrifice on b5, move 10']);
    expect(find('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Bxc6 dxc6 5. d3 Bg4 6. h3 Bxf3 7. Qxf3 1-0', 'sacrifice')).toEqual([]);
  });

  it('calls a rook for a minor piece the exchange', () => {
    const exchange = '[FEN "6k1/1p3ppp/2n5/8/8/2R5/1B3PPP/6K1 w - - 0 1"]\n\n1. h3 h6 2. Rxc6 bxc6 3. Kh2 Kh7 4. g3 g6 1-0';
    expect(find(exchange, 'sacrifice').map((m) => m.text)).toEqual(['exchange sacrifice on c6, move 2']);
  });

  it('finds revealed checks, en passant and the kind of endgame', () => {
    const double = '[FEN "4k3/8/8/8/4N3/8/8/4R1K1 w - - 0 1"]\n\n1. Nf6+ Kd8 *';
    expect(detectMoments(parsePgn(double), info()).map((m) => m.tag)).toEqual(expect.arrayContaining(['discovered-check', 'double-check']));
    expect(find('1. e4 a6 2. e5 d5 3. exd6 *', 'en-passant')).toHaveLength(1);
    const rooks = '[FEN "r5k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1"]\n\n1. Rb1 Rc8 2. Rb2 Rc7 3. Rb3 Rc6 4. Rb4 Rc5 5. Rb2 Rc7 *';
    expect(find(rooks, 'endgame')).toEqual([expect.objectContaining({ kinds: ['rook'], text: 'rook endgame from move 1, 5 moves long' })]);
  });

  it('calls a queen given away in a lost game lost', () => {
    const pgn = '1. e4 e5 2. Qh5 Nf6 3. Qxh7 Rxh7 4. Nf3 Nc6 5. Nc3 d6 0-1';
    expect(find(pgn, 'queen-loss', { outcome: 'loss' })[0]).toMatchObject({ who: 'me', text: 'queen lost on h7, move 3' });
    expect(find(pgn, 'queen-sac', { outcome: 'loss' })).toEqual([]);
  });

  it('finds an underpromotion, and the clock at its lowest', () => {
    expect(find('[FEN "8/4P1k1/8/8/8/8/8/6K1 w - - 0 1"]\n\n1. e8=N+ Kf7 *', 'underpromotion')[0]).toMatchObject({ kinds: ['knight'], ply: 1 });
    const clocks = '1. e4 {[%clk 0:00:09.5]} e5 {[%clk 0:01:00]} 2. Nf3 {[%clk 0:00:02.1]} Nc6 {[%clk 0:00:59]} 3. Bb5 {[%clk 0:00:03]} *';
    expect(find(clocks, 'time-scramble')).toEqual([expect.objectContaining({ who: 'me', ms: 2100, ply: 3, text: 'clock down to 2.1 seconds on move 2' })]);
    expect(find(clocks, 'time-scramble', { timeClass: 'daily' })).toEqual([]);
  });
});

it('indexes a game, and skips one that can’t be read', () => {
  const pgn = `[ECOUrl "https://www.chess.com/openings/Philidor-Defense-3.d4-Bg4"]\n${SAMPLE_PGN}`;
  expect(indexGame(info({ pgn }), '2025/03')).toMatchObject({ id: 'g1', month: '2025/03', opponent: 'foe', opening: 'philidor defense', outcome: 'win' });
  expect(indexGame(info({ pgn: '1. e4 Ke4' }), '2025/03')).toBeNull();
});

it('reads opening names from Chess.com’s links', () => {
  expect(openingName({ ECOUrl: 'https://www.chess.com/openings/Kings-Indian-Defense-Classical-Variation...6.Be2' })).toBe('kings indian defense classical variation');
  expect(openingName({})).toBe('');
});
