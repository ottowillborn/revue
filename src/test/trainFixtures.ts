import type { RecentGame } from '../lib/chesscom';
import type { Game } from '../lib/types';
import type { MoveReview, Review } from '../lib/review/review';
import { emptyCounts } from '../lib/review/review';
import { OpeningBook, bookKey } from '../lib/review/book';
import { uciLineToSan } from '../lib/chessutil';
import { SAMPLE_PGN } from '../lib/sample';

/** Test helpers: the sample game as a listed Chess.com game, with a hand-made review. */
export function sampleInfo(id = 'g1', userColor: 'w' | 'b' = 'b'): RecentGame {
  return {
    id,
    url: `https://www.chess.com/game/live/${id}`,
    pgn: SAMPLE_PGN,
    endTime: 1_700_000_000,
    timeClass: 'blitz',
    timeControl: '180',
    rated: true,
    white: { username: 'Morphy', rating: 2600, result: 'win' },
    black: { username: 'Duke', rating: 1800, result: 'checkmated' },
    userColor,
    outcome: userColor === 'w' ? 'win' : 'loss',
  };
}

/** A review where every move is "best" unless overridden by index. */
export function fakeReview(game: Game, over: Record<number, Partial<MoveReview> & { bestUci?: string[] }> = {}): Review {
  const moves = game.plies.map((p, i): MoveReview => {
    const o = over[i] ?? {};
    const line = o.bestUci ? uciLineToSan(p.before, o.bestUci).map(({ san, uci }) => ({ san, uci })) : [{ san: p.san, uci: p.uci }];
    const { bestUci: _ignored, ...rest } = o;
    return {
      ply: p.ply,
      color: p.color,
      san: p.san,
      uci: p.uci,
      label: 'best',
      loss: 0,
      pointsLost: 0,
      accuracy: 100,
      winBefore: 50,
      winAfter: 50,
      playedBest: !o.bestUci,
      best: line[0],
      bestLine: line,
      bestWin: 50,
      sacrifice: 0,
      ...rest,
    };
  });
  return {
    moves,
    whiteWins: game.plies.map(() => 50).concat(50),
    accuracy: { w: 90, b: 60 },
    counts: { w: emptyCounts(), b: emptyCounts() },
    opening: null,
    complete: true,
    keyMoments: [],
    moments: [],
  };
}

/** A book with the start, the game's first `plies` positions, and any `extra` FENs. */
export function bookOf(game: Game, plies: number, extra: string[] = []): OpeningBook {
  const positions: Record<string, number> = { [bookKey(game.startFen)]: -1 };
  for (const p of game.plies.slice(0, plies)) positions[bookKey(p.after)] = -1;
  for (const f of extra) positions[bookKey(f)] = -1;
  return new OpeningBook({ names: [], positions });
}
