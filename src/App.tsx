import { MotionConfig } from 'motion/react';
import { useGame } from './store/game';
import './store/analysis';
import './store/review';
import { ImportView } from './components/ImportView';
import { ReviewScreen } from './components/ReviewScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Settings } from './components/Settings';
import { OfflineBadge } from './components/OfflineBadge';

export default function App() {
  const game = useGame((s) => s.game);
  const closeGame = useGame((s) => s.closeGame);
  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-screen flex-col">
        <header className="flex items-center justify-between border-b border-ink-800 px-4 py-2.5">
          <button type="button" onClick={closeGame} className="flex items-center gap-2" aria-label="ReVue: new game">
            <img src="/favicon.svg" alt="" className="h-6 w-6" />
            <span className="font-semibold tracking-tight">ReVue</span>
          </button>
          <div className="flex items-center gap-1">
            <OfflineBadge />
            <Settings />
            {game && (
              <button type="button" onClick={closeGame} className="rounded-md px-3 py-1.5 text-sm text-ink-300 hover:bg-ink-800 hover:text-ink-100">
                New game
              </button>
            )}
          </div>
        </header>
        <main className="flex-1">
          <ErrorBoundary onReset={closeGame}>{game ? <ReviewScreen key={game.key} /> : <ImportView />}</ErrorBoundary>
        </main>
        <footer className="flex flex-col-reverse gap-1 px-4 py-3 text-xs text-ink-400 sm:grid sm:grid-cols-[1fr_auto_1fr] sm:items-center">
          <span className="font-mono tabular" title={`ReVue ${__APP_VERSION__}`}>
            v{__APP_VERSION__}
          </span>
          <span className="text-center">Not affiliated with Chess.com or Lichess. · GPL-3.0 · Engine: Stockfish 19 (lite)</span>
        </footer>
      </div>
    </MotionConfig>
  );
}
