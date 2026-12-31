import { useRetry } from '../store/retry';
import { useReview } from '../store/review';
import { useAnalysis } from '../store/analysis';
import { playerSide } from '../store/player';
import { RETRY_LABELS } from '../lib/review/config';

/** Review ⇄ Retry. Retry unlocks once the analysis is complete. */
export function ModeSwitch() {
  const active = useRetry((s) => s.active);
  const complete = useReview((s) => s.review?.complete ?? false);
  const status = useAnalysis((s) => s.status);
  const counts = useReview((s) => s.review?.counts);
  const n = (side: 'w' | 'b') => (counts ? [...RETRY_LABELS].reduce((a, l) => a + counts[side][l], 0) : 0);
  const tab = (on: boolean) =>
    `flex-1 whitespace-nowrap rounded-md px-3 py-1.5 text-sm pointer-coarse:py-2.5 font-medium disabled:opacity-40 ${on ? 'bg-ink-700 text-ink-100' : 'text-ink-400 hover:text-ink-100'}`;
  return (
    <div className="flex gap-1 rounded-lg bg-ink-900 p-1" role="tablist" aria-label="Mode">
      <button type="button" role="tab" aria-selected={!active} className={tab(!active)} onClick={() => active && useRetry.getState().exit()}>
        Review
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={active}
        className={tab(active)}
        disabled={!complete}
        title={complete ? undefined : status === 'running' ? 'Available when the analysis finishes' : undefined}
        onClick={() => {
          if (active) return;
          // Your own mistakes; when we can't tell which side is yours, the side with more to retry.
          useRetry.getState().start(playerSide() ?? (n('b') > n('w') ? 'b' : 'w'));
        }}
      >
        Retry<span className="hidden min-[360px]:inline"> mistakes</span>{complete ? ` (${n('w')} · ${n('b')})` : ''}
      </button>
    </div>
  );
}
