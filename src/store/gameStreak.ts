import { create } from 'zustand';
import { gameStreak, type GameStreak } from '../lib/gameStreak';
import { useAccount } from './account';
import { useRecent } from './recent';

/** The linked player's win or loss streak. Kept while Analyze lists someone else's games. */
export const useGameStreak = create<{ player: string | null; streak: GameStreak | null }>(() => ({ player: null, streak: null }));

function follow() {
  const { chesscom } = useAccount.getState();
  const { player, streak } = useGameStreak.getState();
  const { listedFor, status, entries } = useRecent.getState();
  const listed = chesscom !== null && listedFor === chesscom && status === 'ready';
  const next = listed ? gameStreak(entries.map((e) => e.info), chesscom) : player === chesscom ? streak : null;
  // The list changes with every position analyzed; the streak rarely does.
  if (player === chesscom && next?.outcome === streak?.outcome && next?.games === streak?.games) return;
  useGameStreak.setState({ player: chesscom, streak: next });
}
follow();
useAccount.subscribe(follow);
useRecent.subscribe(follow);
