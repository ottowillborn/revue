import { useEffect } from 'react';
import { useAccount } from '../../store/account';
import { useLadder } from '../../store/ladder';

/** Dashboard link to the puzzle ladder with the player's points. */
export function LadderCard() {
  const load = useLadder((s) => s.load);
  const status = useLadder((s) => s.status);
  const results = useLadder((s) => s.results);
  const total = useLadder((s) => s.puzzles.length);
  const setView = useAccount((s) => s.setView);
  useEffect(() => void load(), [load]);
  const points = [...results.values()].reduce((n, r) => n + r.points, 0);
  return (
    <button
      type="button"
      onClick={() => setView('ladder')}
      className="flex w-full items-center justify-between gap-3 rounded-xl border border-ink-700 bg-ink-900 px-4 py-3 text-left hover:border-ink-600 hover:bg-ink-800 pointer-coarse:min-h-11"
    >
      <span className="min-w-0">
        <span className="block text-sm font-medium text-ink-100">Puzzle ladder</span>
        <span className="block text-xs text-ink-400">
          {results.size ? `${results.size} of ${total} puzzles done` : 'Timed puzzles, from easy to hard'}
        </span>
      </span>
      {status === 'ready' && (
        <span className="shrink-0 text-sm text-ink-300">
          <span className="font-mono text-ink-100 tabular">{points.toLocaleString()}</span> pts
        </span>
      )}
    </button>
  );
}
