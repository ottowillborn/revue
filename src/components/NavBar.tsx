import { useGame } from '../store/game';
import { Icon } from './icons';

export function NavBar() {
  const game = useGame((s) => s.game)!;
  const index = useGame((s) => s.index);
  const { step, goto, flip } = useGame.getState();
  const n = game.plies.length;
  const btn =
    'grid h-10 flex-1 place-items-center rounded-md text-ink-300 hover:bg-ink-800 hover:text-ink-100 disabled:opacity-30 disabled:hover:bg-transparent';
  return (
    <div className="mt-2 flex items-center gap-1" role="toolbar" aria-label="Move navigation">
      <button type="button" className={btn} onClick={() => goto(0)} disabled={index === 0} aria-label="First move (Home)" title="First (Home)">
        <Icon name="first" />
      </button>
      <button type="button" className={btn} onClick={() => step(-1)} disabled={index === 0} aria-label="Previous move (←)" title="Previous (←)">
        <Icon name="prev" />
      </button>
      <button type="button" className={btn} onClick={() => step(1)} disabled={index === n} aria-label="Next move (→)" title="Next (→)">
        <Icon name="next" />
      </button>
      <button type="button" className={btn} onClick={() => goto(n)} disabled={index === n} aria-label="Last move (End)" title="Last (End)">
        <Icon name="last" />
      </button>
      <button type="button" className={btn} onClick={flip} aria-label="Flip board (F)" title="Flip board (F)">
        <Icon name="flip" />
      </button>
    </div>
  );
}
