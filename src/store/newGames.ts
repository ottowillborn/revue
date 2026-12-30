import { create } from 'zustand';
import { loadSeen, markOpened, saveSeen, type Seen } from '../lib/newGames';
import { useAccount } from './account';
import { useGame } from './game';
import { listedId, useRecent } from './recent';

/** The signed-in player's opened games, for the "new" dots; and the game just closed, to point it out in the list. */
export const useNewGames = create<{ player: string | null; seen: Seen | null; justClosed: string | null }>(() => ({
  player: null,
  seen: null,
  justClosed: null,
}));

useAccount.subscribe((s) => {
  if (s.chesscom !== useNewGames.getState().player)
    useNewGames.setState({ player: s.chesscom, seen: s.chesscom ? loadSeen(s.chesscom, Date.now()) : null });
});

let timer: ReturnType<typeof setTimeout> | undefined;
useGame.subscribe((s, p) => {
  if (s.game === p.game) return;
  if (s.game) {
    const { player, seen } = useNewGames.getState();
    const id = listedId(s.game);
    if (player && seen && id && useRecent.getState().listedFor === player) {
      const next = markOpened(seen, id);
      if (next !== seen) {
        useNewGames.setState({ seen: next });
        saveSeen(player, next);
      }
    }
  }
  clearTimeout(timer);
  useNewGames.setState({ justClosed: s.game || !p.game ? null : (listedId(p.game) ?? null) });
  if (!s.game) timer = setTimeout(() => useNewGames.setState({ justClosed: null }), 1600);
});
