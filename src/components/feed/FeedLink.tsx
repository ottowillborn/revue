import { useMemo } from 'react';
import { loadProgress } from '../../lib/feed/feed';
import { useAccount } from '../../store/account';
import { useFeed } from '../../store/feed';
import { useTrainPlayer } from '../../store/train';

/** Dashboard link to the puzzle feed. */
export function FeedLink() {
  const setView = useAccount((s) => s.setView);
  const player = useTrainPlayer();
  const played = useFeed((s) => s.progress);
  // The feed reads the saved progress only once it is opened.
  const best = useMemo(() => Math.max(loadProgress(player).best, useFeed.getState().player === player ? played.best : 0), [player, played]);
  return (
    <button
      type="button"
      onClick={() => setView('feed')}
      className="flex w-full items-center justify-between gap-3 rounded-xl border border-ember-dim bg-ink-900 px-4 py-3 text-left hover:border-ember hover:bg-ink-800 pointer-coarse:min-h-11"
    >
      <span className="min-w-0">
        <span className="block text-sm font-medium text-ink-100">Puzzles</span>
        <span className="block text-xs text-ink-400">Endless, at your level, with your own mistakes mixed in</span>
      </span>
      {best > 0 && (
        <span className="shrink-0 text-sm text-ink-300">
          best <span className="font-mono text-ink-100 tabular">{best}</span> in a row
        </span>
      )}
    </button>
  );
}
