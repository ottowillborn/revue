import { useEffect, useMemo, useState } from 'react';
import { useLearn } from '../store/learn';
import { useTrain, useTrainPlayer } from '../store/train';
import { addDays, isDue, startOfDay } from '../lib/train/schedule';

/** Local midnight of today; changes when the day does, also in a tab left open overnight. */
export function useToday(): number {
  const [today, setToday] = useState(() => startOfDay(Date.now()));
  useEffect(() => {
    const check = () => setToday(startOfDay(Date.now()));
    const timer = window.setTimeout(check, addDays(Date.now(), 1) - Date.now() + 50);
    // A sleeping device runs timers late.
    document.addEventListener('visibilitychange', check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [today]);
  return today;
}

/** What the player has to train: puzzles, opening slips and learned lines due by the end of today, and tomorrow. */
export function useDue(): { today: number; tomorrow: number; lines: number } {
  const items = useTrain((s) => s.items);
  const progress = useLearn((s) => s.progress);
  const player = useTrainPlayer();
  const now = useToday();
  return useMemo(() => {
    const end = addDays(now, 1);
    const after = addDays(now, 2);
    const lines = Object.values(progress);
    let today = lines.filter((s) => isDue(s, now)).length;
    let tomorrow = lines.filter((s) => s.due >= end && s.due < after).length;
    const due = today;
    for (const { username, srs } of items) {
      if (username !== player) continue;
      if (srs.due < end) today++;
      else if (srs.due < after) tomorrow++;
    }
    return { today, tomorrow, lines: due };
  }, [items, progress, player, now]);
}
