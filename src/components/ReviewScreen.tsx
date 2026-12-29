import { useMemo } from 'react';
import type { Key } from '@lichess-org/chessground/types';
import { useGame } from '../store/game';
import { nextKeyMoment } from '../store/actions';
import { useUi } from '../store/ui';
import { useRetry } from '../store/retry';
import { useKeyboard } from '../hooks/useKeyboard';
import { useDisplayed } from '../hooks/useDisplayed';
import { legalDests, moveLabel, playFromTo } from '../lib/chessutil';
import { fenAt } from '../lib/types';
import { BoardArea } from './BoardArea';
import { MoveList } from './MoveList';
import { NavBar } from './NavBar';
import { EvalGraph } from './EvalGraph';
import { CoachPanel } from './CoachPanel';
import { Summary } from './Summary';
import { RetryBoard, RetryPanel } from './Retry';
import { ModeSwitch } from './ModeSwitch';

/**
 * Explore: any legal move dragged on the board. Replaying the game's own next
 * move just steps forward; anything else starts (or extends) a side line.
 */
function exploreMove(orig: Key, dest: Key) {
  const ui = useUi.getState();
  const { game, index, goto } = useGame.getState();
  if (!game) return;
  const line = ui.sideline;
  const fen = line ? (line.cursor === 0 ? line.startFen : line.moves[line.cursor - 1]!.after) : fenAt(game, index);
  const mv = playFromTo(fen, orig, dest);
  if (!mv) return;
  if (line) {
    ui.pushLineMove({ san: mv.san, uci: mv.uci, after: mv.after });
    return;
  }
  const next = game.plies[index];
  if (next && next.uci === mv.uci) {
    goto(index + 1);
    return;
  }
  const last = index > 0 ? game.plies[index - 1] : undefined;
  ui.startLine(
    {
      baseIndex: index,
      startFen: fen,
      moves: [{ san: mv.san, uci: mv.uci, after: mv.after }],
      source: 'explore',
      title: last ? `after ${moveLabel(last.before)} ${last.san}` : 'from the start',
    },
    1,
  );
}

export function ReviewScreen() {
  const game = useGame((s) => s.game)!;
  const retry = useRetry((s) => s.active);
  const { step, goto, flip } = useGame.getState();
  const ui = useUi.getState;
  const d = useDisplayed();
  const dests = useMemo(() => (retry || d.previewing ? undefined : legalDests(d.fen)), [retry, d.previewing, d.fen]);

  useKeyboard({
    left: (r) => {
      if (useRetry.getState().active) return;
      const line = ui().sideline;
      if (line) {
        if (line.cursor > 0) ui().stepLine(-1);
        else ui().exitLine();
      } else step(-1, !r);
    },
    right: (r) => {
      if (useRetry.getState().active) return;
      if (ui().sideline) ui().stepLine(1);
      else step(1, !r);
    },
    home: () => {
      if (useRetry.getState().active) return;
      ui().exitLine();
      goto(0);
    },
    end: () => {
      if (useRetry.getState().active) return;
      ui().exitLine();
      goto(game.plies.length);
    },
    flip: () => flip(),
    space: () => {
      if (useRetry.getState().active) {
        const r = useRetry.getState();
        if (r.status === 'correct' || r.status === 'revealed') r.next();
        return;
      }
      nextKeyMoment();
    },
    escape: () => {
      if (useRetry.getState().active) useRetry.getState().exit();
      else ui().exitLine();
    },
  });

  return (
    <div className="mx-auto grid w-full max-w-[1180px] gap-3 px-2 py-3 sm:px-4 lg:grid-cols-[minmax(0,1fr)_minmax(320px,390px)] lg:gap-5">
      <section aria-label="Board" className="mx-auto w-full lg:max-w-[min(100%,calc(100dvh-9.5rem))]">
        {retry ? <RetryBoard /> : <BoardArea dests={dests} onMove={exploreMove} />}
        {!retry && <NavBar />}
      </section>
      <aside className="flex min-w-0 flex-col gap-3">
        <ModeSwitch />
        {retry ? (
          <>
            <RetryPanel />
            <MoveList />
          </>
        ) : (
          <>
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
          </>
        )}
      </aside>
    </div>
  );
}
