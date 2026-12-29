import { MotionConfig } from 'motion/react';
import { useGame } from './store/game';
import './store/analysis';
import './store/review';
import { ImportView } from './components/ImportView';
import { ReviewScreen } from './components/ReviewScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Settings } from './components/Settings';
import { OfflineBadge } from './components/OfflineBadge';
import { Icon } from './components/icons';

export default function App() {
  const game = useGame((s) => s.game);
  const closeGame = useGame((s) => s.closeGame);
  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-screen flex-col">
        <header className="sticky top-0 z-40 flex items-center justify-between border-b border-ink-800 bg-ink-950/90 px-4 py-2.5 backdrop-blur">
          <div className="flex items-center gap-1">
            {game && (
              <button
                type="button"
                onClick={closeGame}
                className="-ml-2 flex items-center gap-0.5 rounded-md py-1.5 pl-1 pr-2.5 text-sm text-ink-300 hover:bg-ink-800 hover:text-ink-100"
              >
                <Icon name="back" className="h-4 w-4" />
                Back
              </button>
            )}
            <button type="button" onClick={closeGame} className="flex items-center gap-2" aria-label="ReVue: home">
              <img src="/favicon.svg" alt="" className="h-6 w-6" />
              <span className="font-semibold tracking-tight">ReVue</span>
            </button>
          </div>
          <div className="flex items-center gap-1">
            <OfflineBadge />
            <Settings />
          </div>
        </header>
        <main className="flex-1">
          <ErrorBoundary onReset={closeGame}>{game ? <ReviewScreen key={game.key} /> : <ImportView />}</ErrorBoundary>
        </main>
        <footer className="flex flex-col gap-1 px-4 py-3 pb-8 sm:pb-3 text-xs text-ink-400 sm:grid sm:grid-cols-[1fr_auto_1fr] sm:items-center">
          <span aria-hidden="true" />
          <span className="text-center">Not affiliated with Chess.com or Lichess. · GPL-3.0 · Engine: Stockfish 19 (lite)</span>
        </footer>
        {/* Always on screen, lower-left. */}
        <span
          className="pointer-events-none fixed bottom-2 left-2 z-40 rounded bg-ink-950/80 px-1.5 py-0.5 font-mono text-[11px] text-ink-400 tabular"
        >
          v{__APP_VERSION__}
        </span>
      </div>
    </MotionConfig>
  );
}
