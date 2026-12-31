import type { Game, Side } from '../lib/types';
import { useAccount } from './account';
import { useGame } from './game';
import { useRecent } from './recent';

/** The side played by one of `names` according to the PGN headers, if exactly one side matches. */
export function sideByName(game: Pick<Game, 'white' | 'black'>, names: readonly (string | null | undefined)[]): Side | null {
  const known = new Set(names.filter((n): n is string => !!n).map((n) => n.toLowerCase()));
  const w = known.has(game.white.toLowerCase());
  const b = known.has(game.black.toLowerCase());
  return w === b ? null : w ? 'w' : 'b';
}

/** Whose review this is: the listed player, or a pasted game's player with your username. Null when unknown. */
export function usePlayerSide(): Side | null {
  const game = useGame((s) => s.game);
  const player = useGame((s) => s.player);
  const linked = useAccount((s) => s.chesscom);
  const username = useRecent((s) => s.username);
  return player ?? (game && sideByName(game, [linked || username]));
}

export function playerSide(): Side | null {
  const { game, player } = useGame.getState();
  return player ?? (game && sideByName(game, [useAccount.getState().chesscom || useRecent.getState().username]));
}
