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
import { AccountMenu } from './components/Account';
import { Dashboard } from './components/Dashboard';
import { Landing } from './components/Landing';
import { useAccount } from './store/account';
import './store/train';
import { TrainPage } from './components/train/TrainPage';
import { LadderPage } from './components/ladder/LadderPage';

export default function App() {
  const game = useGame((s) => s.game);
  const closeGame = useGame((s) => s.closeGame);
  const view = useAccount((s) => s.view);
  const setView = useAccount((s) => s.setView);
  const accounts = useAccount((s) => s.enabled);
  const status = useAccount((s) => s.status);
  const goHome = () => setView('home');
  // Back leaves the open game for the page it was opened from.
  const back = () => (game ? closeGame() : setView('home'));
  const page = view === 'train' ? (
    <TrainPage />
  ) : view === 'ladder' && status === 'signedIn' ? (
    <LadderPage />
  ) : !accounts ? (
    <ImportView />
  ) : view === 'analyze' ? (
    <ImportView mode="analyze" />
  ) : status === 'loading' ? null : status === 'signedOut' ? (
    <Landing />
  ) : (
    <Dashboard />
  );
  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-screen flex-col">
        <header className="sticky top-0 z-40 flex items-center justify-between border-b border-ink-800 bg-ink-950/90 px-3 py-2.5 backdrop-blur sm:px-4 pointer-coarse:py-1 short:py-1">
          <div className="flex min-w-0 shrink-0 items-center gap-1 whitespace-nowrap">
            {/* Always takes its space, so the header doesn't shift when it appears. */}
            <button
              type="button"
              onClick={back}
              aria-label="Back"
              title="Back"
              className={`group -ml-2 flex items-center justify-center rounded-md p-1.5 text-ink-300 hover:bg-ink-800 hover:text-ink-100 pointer-coarse:min-h-11 pointer-coarse:min-w-11 ${
                game || view !== 'home' ? '' : 'invisible opacity-0'
              }`}
            >
              <Icon name="back" className="h-5 w-5 transition-transform duration-150 group-hover:-translate-x-0.5" />
            </button>
            <button type="button" onClick={goHome} className="flex items-center gap-2 pointer-coarse:min-h-11" aria-label="ReVue: home">
              <img src="/favicon.svg" alt="" className="h-6 w-6" />
              <span className={`hidden font-semibold tracking-tight ${status === 'signedIn' ? 'sm:inline' : 'min-[380px]:inline'}`}>ReVue</span>
            </button>
            {/* In the sticky header, so it's visible without covering content. Phones under 360px have no room for it. */}
            <span className="ml-1 hidden shrink-0 min-[360px]:inline font-mono text-[11px] text-ink-400 tabular sm:ml-1.5">v{__APP_VERSION__}</span>
          </div>
          <div className="flex items-center sm:gap-1">
            <OfflineBadge />
            {accounts && (
              <button
                type="button"
                onClick={() => setView('analyze')}
                aria-current={!game && view === 'analyze' ? 'page' : undefined}
                className="nav-link whitespace-nowrap rounded-md px-1.5 py-1.5 text-sm text-ink-300 hover:bg-ink-800 hover:text-ink-100 aria-[current=page]:text-ink-100 pointer-coarse:min-h-11 sm:px-3"
              >
                Analyze
              </button>
            )}
            <button
              type="button"
              onClick={() => setView('train')}
              aria-current={!game && view === 'train' ? 'page' : undefined}
              className="nav-link whitespace-nowrap rounded-md px-1.5 py-1.5 text-sm text-ink-300 hover:bg-ink-800 hover:text-ink-100 aria-[current=page]:text-ink-100 pointer-coarse:min-h-11 sm:px-3"
            >
              Train
            </button>
            {status === 'signedIn' && (
              <button
                type="button"
                onClick={() => setView('ladder')}
                aria-current={!game && view === 'ladder' ? 'page' : undefined}
                className="nav-link whitespace-nowrap rounded-md px-1.5 py-1.5 text-sm text-ink-300 hover:bg-ink-800 hover:text-ink-100 aria-[current=page]:text-ink-100 pointer-coarse:min-h-11 sm:px-3"
              >
                Ladder
              </button>
            )}
            <AccountMenu />
            <Settings />
          </div>
        </header>
        <main className="flex-1">
          <ErrorBoundary onReset={goHome}>
            {game ? <ReviewScreen key={game.key} /> : page}
          </ErrorBoundary>
        </main>
        <footer className="px-4 py-3 text-xs text-ink-400">
          <p className="text-center">Not affiliated with Chess.com or Lichess. · GPL-3.0 · Engine: Stockfish 19 (lite)</p>
        </footer>
      </div>
    </MotionConfig>
  );
}
