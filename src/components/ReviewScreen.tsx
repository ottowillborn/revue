import { useGame } from '../store/game';
import { nextKeyMoment } from '../store/actions';
import { useUi } from '../store/ui';
import { useKeyboard } from '../hooks/useKeyboard';
import { BoardArea } from './BoardArea';
import { MoveList } from './MoveList';
import { NavBar } from './NavBar';
import { EvalGraph } from './EvalGraph';
import { CoachPanel } from './CoachPanel';
import { Summary } from './Summary';

export function ReviewScreen() {
  const game = useGame((s) => s.game)!;
  const { step, goto, flip } = useGame.getState();
  const ui = useUi.getState;

  useKeyboard({
    left: (r) => {
      const line = ui().sideline;
      if (line) {
        if (line.cursor > 0) ui().stepLine(-1);
        else ui().exitLine();
      } else step(-1, !r);
    },
    right: (r) => {
      if (ui().sideline) ui().stepLine(1);
      else step(1, !r);
    },
    home: () => {
      ui().exitLine();
      goto(0);
    },
    end: () => {
      ui().exitLine();
      goto(game.plies.length);
    },
    flip: () => flip(),
    space: () => nextKeyMoment(),
    escape: () => ui().exitLine(),
  });

  return (
    <div className="mx-auto grid w-full max-w-[1180px] gap-3 px-2 py-3 sm:px-4 lg:grid-cols-[minmax(0,1fr)_minmax(320px,390px)] lg:gap-5">
      <section aria-label="Board" className="mx-auto w-full lg:max-w-[min(100%,calc(100dvh-9.5rem))]">
        <BoardArea />
        <NavBar />
      </section>
      <aside className="flex min-w-0 flex-col gap-3">
        {/* Mobile: the coach sits right under the board; desktop: findings first. */}
        <div className="order-3 lg:order-1">
          <Summary />
        </div>
        <div className="order-2 lg:order-2">
          <EvalGraph />
        </div>
        <div className="order-1 lg:order-3">
          <CoachPanel />
        </div>
        <div className="order-4">
          <MoveList />
        </div>
      </aside>
    </div>
  );
}
