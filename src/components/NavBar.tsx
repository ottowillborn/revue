import { useGame } from '../store/game';
import { useUi } from '../store/ui';
import { useReview } from '../store/review';
import { Icon } from './icons';
import { nextKeyMoment } from '../store/actions';

export function NavBar() {
  const game = useGame((s) => s.game)!;
  const index = useGame((s) => s.index);
  const line = useUi((s) => s.sideline);
  const hasNextKey = useReview((s) => s.review?.keyMoments.some((p) => p > index) ?? false);
  const { step, goto, flip } = useGame.getState();
  const ui = useUi.getState;
  const n = game.plies.length;
  const atStart = line ? false : index === 0;
  const atEnd = line ? line.cursor === line.moves.length : index === n;
  const btn =
    'grid h-10 flex-1 place-items-center pointer-coarse:h-11 short:h-9 rounded-md text-ink-300 transition-colors hover:bg-ink-800 hover:text-ink-100 disabled:opacity-30 disabled:hover:bg-transparent';
  return (
    <div className="mt-2 flex items-center gap-1 short:mt-1" role="toolbar" aria-label="Move navigation">
      <button type="button" className={btn} onClick={() => (ui().exitLine(), goto(0))} disabled={atStart} aria-label="First move" title="First (Home)">
        <Icon name="first" />
      </button>
      <button
        type="button"
        className={btn}
        onClick={() => (line ? (line.cursor > 0 ? ui().stepLine(-1) : ui().exitLine()) : step(-1))}
        disabled={atStart}
        aria-label="Previous move"
        title="Previous (←)"
      >
        <Icon name="prev" />
      </button>
      <button type="button" className={btn} onClick={() => (line ? ui().stepLine(1) : step(1))} disabled={atEnd} aria-label="Next move" title="Next (→)">
        <Icon name="next" />
      </button>
      <button type="button" className={btn} onClick={() => (ui().exitLine(), goto(n))} disabled={!line && index === n} aria-label="Last move" title="Last (End)">
        <Icon name="last" />
      </button>
      <button type="button" className={btn} onClick={nextKeyMoment} disabled={!hasNextKey} aria-label="Next key moment" title="Next key moment (Space)">
        <Icon name="skip" />
      </button>
      <button type="button" className={btn} onClick={flip} aria-label="Flip board" title="Flip board (F)">
        <Icon name="flip" />
      </button>
    </div>
  );
}
