import { useMemo } from 'react';
import type { Key } from '@lichess-org/chessground/types';
import { useGame } from '../store/game';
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
import { KeyMoments } from './KeyMoments';
import { jumpMoment } from '../store/keyMoments';
import { RetryBoard, RetryPanel } from './Retry';
import { ModeSwitch } from './ModeSwitch';

/**
 * Explore: any legal move dragged on the board. Replaying the game's own next
 * move just steps forward; anything else starts (or extends) a side line.
 */
function exploreMove(orig: Key, dest: Key, promotion?: string) {
  const ui = useUi.getState();
  const { game, index, goto } = useGame.getState();
  if (!game) return;
  const line = ui.sideline;
  const fen = line ? (line.cursor === 0 ? line.startFen : line.moves[line.cursor - 1]!.after) : fenAt(game, index);
  const mv = playFromTo(fen, orig, dest, promotion);
  if (!mv) return;
  if (line) {
    // Along the line: keep the moves after it.
    if (line.moves[line.cursor]?.uci === mv.uci) ui.stepLine(1);
    else ui.pushLineMove({ san: mv.san, uci: mv.uci, after: mv.after });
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

const BOARD_CAP =
  'max-w-[min(100%,calc(100dvh-9.5rem))] short:max-w-[min(100%,calc(100dvh-8.5rem))] md:portrait:max-w-[min(100%,calc(100dvh-22rem))]';

/** Its own component, so that a step or a graph hover doesn't re-render the whole screen. */
function ExploreBoard() {
  const d = useDisplayed();
  const dests = useMemo(() => (d.previewing ? undefined : legalDests(d.fen)), [d.previewing, d.fen]);
  return <BoardArea dests={dests} onMove={exploreMove} />;
}

export function ReviewScreen() {
  const game = useGame((s) => s.game)!;
  const retry = useRetry((s) => s.active);
  const { step, goto, flip } = useGame.getState();
  const ui = useUi.getState;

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
      }
      // Outside retry, Space is auto-play (useKeyboard's default).
    },
    momentNext: () => {
      if (!useRetry.getState().active) jumpMoment(1);
    },
    momentPrev: () => {
      if (!useRetry.getState().active) jumpMoment(-1);
    },
    escape: () => {
      if (useRetry.getState().active) useRetry.getState().exit();
      else ui().exitLine();
    },
  });

  return (
    <div className="enter-fade mx-auto grid w-full max-w-[1180px] grid-cols-[minmax(0,1fr)] gap-3 px-2 py-3 sm:px-4 wide:grid-cols-[minmax(0,1fr)_minmax(280px,390px)] wide:gap-5">
      <section aria-label="Board" className="w-full wide:sticky wide:top-14 wide:self-start">
        {/* Capped by the viewport height so the whole board and its controls always fit on screen. */}
        <div className={`mx-auto w-full ${BOARD_CAP}`}>
          {retry ? <RetryBoard /> : <ExploreBoard />}
        </div>
        {/* On short screens the nav uses the column's full width, so its buttons stay big enough to tap. */}
        {!retry && (
          <div className={`mx-auto w-full ${BOARD_CAP} short:max-w-none`}>
            <NavBar />
          </div>
        )}
      </section>
      <aside className="flex min-w-0 flex-col gap-3">
        {/* Desktop: mode switch on top. Phones (either orientation): it's used once or twice a game, so it goes low. */}
        <div className="order-4 lg:order-first">
          <ModeSwitch />
        </div>
        {retry ? (
          <>
            <div className="order-1">
              <RetryPanel />
            </div>
            <div className="order-5">
              <MoveList />
            </div>
          </>
        ) : (
          <>
            {/* The moments that mattered come first; numbers further down. Phones: the
                Debrief sits right under the board (it changes with every move). */}
            <div className="order-2 empty:hidden lg:order-1">
              <KeyMoments />
            </div>
            <div className="order-1 lg:order-2">
              <CoachPanel />
            </div>
            <div className="order-3">
              <EvalGraph />
            </div>
            <div className="order-3 lg:order-4">
              <Summary />
            </div>
            <div className="order-5 lg:order-5">
              <MoveList />
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
