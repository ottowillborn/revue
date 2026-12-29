import { useMemo } from 'react';
import type { Key } from '@lichess-org/chessground/types';
import { useGame } from '../store/game';
import { fenAt } from '../lib/types';
import { inCheck, turnOf } from '../lib/chessutil';
import { Chessboard } from './Chessboard';
import { useKeyboard } from '../hooks/useKeyboard';
import { MoveList } from './MoveList';
import { NavBar } from './NavBar';
import { useAnalysis } from '../store/analysis';

export function ReviewScreen() {
  const game = useGame((s) => s.game)!;
  const index = useGame((s) => s.index);
  const orientation = useGame((s) => s.orientation);
  const animate = useGame((s) => s.animate);
  const { step, goto, flip } = useGame.getState();

  useKeyboard({
    left: (r) => step(-1, !r),
    right: (r) => step(1, !r),
    home: () => goto(0),
    end: () => goto(game.plies.length),
    flip: () => flip(),
  });

  const fen = fenAt(game, index);
  const ply = index > 0 ? game.plies[index - 1] : undefined;
  const lastMove = useMemo(() => (ply ? ([ply.from, ply.to] as Key[]) : undefined), [ply]);
  const check = useMemo(() => inCheck(fen), [fen]);

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-4 px-3 py-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="mx-auto w-full max-w-[min(100%,calc(100vh-11rem))]">
        <div className="board-square overflow-hidden rounded-md">
          <Chessboard
            fen={fen}
            orientation={orientation}
            turnColor={turnOf(fen)}
            lastMove={lastMove}
            check={check}
            animate={animate}
          />
        </div>
        <NavBar />
      </div>
      <div>
        <AnalysisStatus />
        <MoveList />
      </div>
    </div>
  );
}

function AnalysisStatus() {
  const done = useAnalysis((s) => s.done);
  const total = useAnalysis((s) => s.total);
  const status = useAnalysis((s) => s.status);
  return (
    <p className="mb-2 text-sm text-ink-300" data-testid="analysis-status">
      {status === 'running' ? `Analyzing ${done}/${total}` : status === 'done' ? 'Analysis complete' : status}
    </p>
  );
}
