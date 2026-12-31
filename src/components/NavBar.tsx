import { useGame } from '../store/game';
import { useUi } from '../store/ui';
import { useShortcuts } from '../store/shortcuts';
import { keyTitle } from '../hooks/shortcuts';
import { Icon } from './icons';
import { jumpMoment, useMoments } from '../store/keyMoments';

export function NavBar() {
  const game = useGame((s) => s.game)!;
  const index = useGame((s) => s.index);
  const line = useUi((s) => s.sideline);
  const hasNextKey = useMoments().some((m) => m.ply > index);
  const { step, goto, flip } = useGame.getState();
  const ui = useUi.getState;
  const n = game.plies.length;
  const atStart = line ? false : index === 0;
  const atEnd = line ? line.cursor === line.moves.length : index === n;
  const btn =
    'grid h-10 flex-1 place-items-center pointer-coarse:h-11 short:h-9 rounded-md text-ink-300 hover:bg-ink-800 hover:text-ink-100 disabled:opacity-30 disabled:hover:bg-transparent [&_svg]:transition-transform [&_svg]:duration-150';
  // The arrow leans the way it steps.
  const back = `${btn} enabled:hover:[&_svg]:-translate-x-0.5`;
  const forward = `${btn} enabled:hover:[&_svg]:translate-x-0.5`;
  return (
    <div className="mt-2 flex items-center gap-1 short:mt-1" role="toolbar" aria-label="Move navigation" onClickCapture={() => useShortcuts.getState().stopAutoplay()}>
      <button type="button" className={back} onClick={() => (ui().exitLine(), goto(0))} disabled={atStart} aria-label="First move" title={keyTitle('First', 'Home')}>
        <Icon name="first" />
      </button>
      <button
        type="button"
        className={back}
        onClick={() => (line ? (line.cursor > 0 ? ui().stepLine(-1) : ui().exitLine()) : step(-1))}
        disabled={atStart}
        aria-label="Previous move"
        title={keyTitle('Previous', '←')}
      >
        <Icon name="prev" />
      </button>
      <button type="button" className={forward} onClick={() => (line ? ui().stepLine(1) : step(1))} disabled={atEnd} aria-label="Next move" title={keyTitle('Next', '→')}>
        <Icon name="next" />
      </button>
      <button type="button" className={forward} onClick={() => (ui().exitLine(), goto(n))} disabled={!line && index === n} aria-label="Last move" title={keyTitle('Last', 'End')}>
        <Icon name="last" />
      </button>
      <button type="button" className={forward} onClick={() => jumpMoment(1)} disabled={!hasNextKey} aria-label="Next key moment" title={keyTitle('Next key moment', 'K')}>
        <Icon name="skip" />
      </button>
      <button type="button" className={btn} onClick={flip} aria-label="Flip board" title={keyTitle('Flip board', 'F')}>
        <Icon name="flip" />
      </button>
    </div>
  );
}
