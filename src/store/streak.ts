import { create } from 'zustand';
import { NO_STREAK, loadStreak, saveStreak, streakKey, trained, type Streak } from '../lib/streak';
import { useAccount } from './account';
import { useFeed } from './feed';
import { useLadder } from './ladder';
import { useLearn } from './learn';
import { useMates } from './mates';
import { useRecent } from './recent';
import { trainPlayer, useTrain } from './train';

const player = () => trainPlayer(useAccount.getState(), useRecent.getState());

export const useStreak = create<{ player: string | null; streak: Streak }>(() => ({ player: null, streak: NO_STREAK }));

function follow() {
  const p = player();
  if (p !== useStreak.getState().player) useStreak.setState({ player: p, streak: loadStreak(p) });
}
useStreak.setState({ player: player(), streak: loadStreak(player()) });
useAccount.subscribe(follow);
useRecent.subscribe(follow);

// Trained in another tab.
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    const { player: p } = useStreak.getState();
    if (e.key === streakKey(p)) useStreak.setState({ streak: loadStreak(p) });
  });

function count() {
  const { streak, player: p } = useStreak.getState();
  const next = trained(streak, Date.now());
  if (next === streak) return;
  useStreak.setState({ streak: next });
  saveStreak(p, next);
}
const answered = (s: { results: (boolean | null)[] } | null) => s?.results.filter((r) => r !== null).length ?? 0;
useTrain.subscribe((s, p) => {
  if (s.session !== p.session && answered(s.session) > answered(p.session)) count();
});
useLearn.subscribe((s, p) => {
  if (s.session !== p.session && answered(s.session) > answered(p.session)) count();
});
useFeed.subscribe((s, p) => {
  if (s.player === p.player && s.progress.played > p.progress.played) count();
});
useMates.subscribe((s, p) => {
  if (s.records !== p.records) count();
});
useLadder.subscribe((s, p) => {
  // `playing` tells a finished puzzle from results arriving with the account.
  if (s.playing && s.playing === p.playing && s.results.size > p.results.size) count();
});
