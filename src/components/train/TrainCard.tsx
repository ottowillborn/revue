import { useMemo } from 'react';
import { useAccount } from '../../store/account';
import { useTrain, useTrainPlayer } from '../../store/train';
import { dueItems } from '../../lib/train/schedule';

/** Dashboard link to Train with the number of items due today. */
export function TrainCard() {
  const items = useTrain((s) => s.items);
  const setView = useAccount((s) => s.setView);
  const player = useTrainPlayer();
  const { due, total } = useMemo(() => {
    const own = items.filter((i) => i.username === player);
    return { due: dueItems(own, Date.now()).length, total: own.length };
  }, [items, player]);
  return (
    <button
      type="button"
      onClick={() => setView('train')}
      className="flex w-full items-center justify-between gap-3 rounded-xl border border-ink-700 bg-ink-900 px-4 py-3 text-left hover:border-ink-600 hover:bg-ink-800 pointer-coarse:min-h-11"
    >
      <span className="min-w-0">
        <span className="block text-sm font-medium text-ink-100">Train</span>
        <span className="block text-xs text-ink-400">
          {total ? 'Puzzles from your mistakes and an opening drill' : 'Puzzles appear here as your games are analyzed'}
        </span>
      </span>
      <span className="shrink-0 text-sm text-ink-300">
        <span className="font-mono text-ink-100 tabular">{due}</span> due
      </span>
    </button>
  );
}
