import { currentStreak } from '../../lib/streak';
import { startOfDay } from '../../lib/train/schedule';
import { useStreak } from '../../store/streak';

/** "3-day streak", from the second day on. */
export function StreakText({ className }: { className: string }) {
  const streak = useStreak((s) => s.streak);
  const now = Date.now();
  const days = currentStreak(streak, now);
  if (days < 2) return null;
  const today = streak.last === startOfDay(now);
  return (
    <span className={className} title={today ? 'You trained today' : 'Train today to keep it going'}>
      <span className={`font-mono tabular ${today ? 'text-ember' : ''}`}>{days}</span>-day streak
    </span>
  );
}
