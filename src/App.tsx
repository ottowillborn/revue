import { MotionConfig } from 'motion/react';
import { useGame } from './store/game';
import './store/analysis';
import './store/review';
import { ImportView } from './components/ImportView';
import { ReviewScreen } from './components/ReviewScreen';

export default function App() {
  const game = useGame((s) => s.game);
  const closeGame = useGame((s) => s.closeGame);
  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-screen flex-col">
        <header className="flex items-center justify-between border-b border-ink-800 px-4 py-2.5">
          <button type="button" onClick={closeGame} className="flex items-center gap-2" aria-label="Postmortem: new game">
            <img src="/favicon.svg" alt="" className="h-6 w-6" />
            <span className="font-semibold tracking-tight">Postmortem</span>
          </button>
          {game && (
            <button type="button" onClick={closeGame} className="rounded-md px-3 py-1.5 text-sm text-ink-300 hover:bg-ink-800 hover:text-ink-100">
              New game
            </button>
          )}
        </header>
        <main className="flex-1">{game ? <ReviewScreen key={game.key} /> : <ImportView />}</main>
        <footer className="px-4 py-3 text-center text-xs text-ink-400">
          Not affiliated with Chess.com or Lichess. · GPL-3.0 · Engine: Stockfish 19 (lite)
        </footer>
      </div>
    </MotionConfig>
  );
}
