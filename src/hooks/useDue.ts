import { useMemo } from 'react';
import { useLearn } from '../store/learn';
import { useTrain, useTrainPlayer } from '../store/train';
import { addDays, isDue } from '../lib/train/schedule';

/** What the player has to train: puzzles, opening slips and learned lines due by the end of today, and tomorrow. */
export function useDue(): { today: number; tomorrow: number; lines: number } {
  const items = useTrain((s) => s.items);
  const progress = useLearn((s) => s.progress);
  const player = useTrainPlayer();
  return useMemo(() => {
    const now = Date.now();
    const next = addDays(now, 1);
    const lines = Object.values(progress);
    const all = [...items.filter((i) => i.username === player).map((i) => i.srs), ...lines];
    const today = all.filter((s) => isDue(s, now)).length;
    return { today, tomorrow: all.filter((s) => isDue(s, next)).length - today, lines: lines.filter((s) => isDue(s, now)).length };
  }, [items, progress, player]);
}
