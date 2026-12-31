import type { Replay } from '../../hooks/useReplay';
import { keyTitle } from '../../hooks/shortcuts';
import { Icon } from '../icons';

/** The "Retry" button beside them: narrow, so all fit in one row on a phone. */
export const RETRY =
  'inline-flex items-center justify-center rounded-lg border border-ink-700 px-3 py-2 text-sm text-ink-100 hover:bg-ink-800 pointer-coarse:min-h-11';

/** Back and forward through a finished puzzle's moves. */
export function StepButtons({ replay }: { replay: Replay }) {
  const btn =
    'grid h-9 w-11 place-items-center rounded-lg border border-ink-700 text-ink-100 hover:bg-ink-800 disabled:opacity-30 pointer-coarse:h-11';
  return (
    <div className="ml-auto flex gap-1">
      <button type="button" className={btn} onClick={() => replay.step(-1)} disabled={!replay.canBack} aria-label="Previous move" title={keyTitle('Previous move', '←')}>
        <Icon name="prev" className="h-4 w-4" />
      </button>
      <button type="button" className={btn} onClick={() => replay.step(1)} disabled={!replay.canForward} aria-label="Next move" title={keyTitle('Next move', '→')}>
        <Icon name="next" className="h-4 w-4" />
      </button>
    </div>
  );
}

export function StepHint({ replay }: { replay: Replay }) {
  return (
    <p className="mt-2 text-xs text-ink-400">
      Move any piece to try another line.
      <span className="hidden pointer-fine:inline">{replay.branch ? ' ← → to step · Esc to go back' : ' ← → to step · Enter or Space for next'}</span>
    </p>
  );
}
