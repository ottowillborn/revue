import { MotionConfig } from 'motion/react';
import { useGame } from './store/game';
import './store/analysis';
import './store/review';
import { ImportView } from './components/ImportView';
import { ReviewScreen } from './components/ReviewScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Settings } from './components/Settings';
import { OfflineBadge } from './components/OfflineBadge';
import { Eye, Loading } from './components/Eye';
import { ExtensionHint } from './components/ExtensionHint';
import { Icon } from './components/icons';
import { AccountMenu } from './components/Account';
import { Dashboard } from './components/Dashboard';
import { Landing } from './components/Landing';
import { useReviewNow } from './store/reviewNow';
import { useAccount, type View } from './store/account';
import { useTrain } from './store/train';
import { useLadder } from './store/ladder';
import { useDue } from './hooks/useDue';
import { useLearn } from './store/learn';
import { TrainPage } from './components/train/TrainPage';
import { LadderPage } from './components/ladder/LadderPage';

/** Header link: icon and label, or just the icon on phones and narrow windows. */
function NavLink({ to, label, icon, due = 0 }: { to: View; label: string; icon: string; due?: number }) {
  const current = useAccount((s) => s.view === to);
  const inGame = useGame((s) => s.game !== null);
  const setView = useAccount((s) => s.setView);
  return (
    <button
      type="button"
      onClick={() => {
        useLearn.getState().close();
        setView(to);
      }}
      aria-label={due ? `${label}, ${due} due` : label}
      title={due ? `${label}: ${due} due` : label}
      aria-current={current && !inGame ? 'page' : undefined}
      className="nav-link flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1.5 text-sm text-ink-300 hover:bg-ink-800 hover:text-ink-100 aria-[current=page]:text-ink-100 pointer-coarse:min-h-11 pointer-coarse:min-w-11 md:px-3"
    >
      <span className="relative">
        <Icon name={icon} className="h-5 w-5 md:h-4 md:w-4" />
        {/* Over the icon's corner, so the header doesn't move when it appears. */}
        {due > 0 && (
          <span
            aria-hidden
            className="absolute -top-1.5 left-3 min-w-3.5 rounded-full bg-ember px-1 text-center text-[9px] font-semibold leading-3.5 text-ink-950 tabular md:left-auto md:right-2.5"
          >
            {due > 99 ? '99+' : due}
          </span>
        )}
      </span>
      <span className="hidden md:inline">{label}</span>
    </button>
  );
}

function TrainLink() {
  return <NavLink to="train" label="Train" icon="target" due={useDue().today} />;
}

export default function App() {
  const game = useGame((s) => s.game);
  const closeGame = useGame((s) => s.closeGame);
  const view = useAccount((s) => s.view);
  const setView = useAccount((s) => s.setView);
  const accounts = useAccount((s) => s.enabled);
  const status = useAccount((s) => s.status);
  const reviewNow = useReviewNow();
  const goHome = () => setView('home');
  // Back leaves the open game, or the opening being learned, for the page it was opened from.
  const back = () => {
    const learn = useLearn.getState();
    if (game) closeGame();
    else if (learn.session) learn.end();
    else if (view === 'train' && useTrain.getState().session) useTrain.getState().end();
    else if (view === 'ladder' && useLadder.getState().playing) useLadder.getState().stop();
    else if (learn.opening && learn.from === 'train') learn.close();
    else setView('home');
  };
  const page = view === 'train' ? (
    <TrainPage />
  ) : view === 'ladder' && status === 'signedIn' ? (
    <LadderPage />
  ) : !accounts ? (
    <ImportView />
  ) : view === 'analyze' ? (
    <ImportView mode="analyze" />
  ) : status === 'loading' ? (
    <Loading className="mt-16" />
  ) : status === 'signedOut' ? (
    <Landing />
  ) : (
    <Dashboard />
  );
  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-screen flex-col">
        <header className="sticky top-0 z-40 flex items-center justify-between border-b border-ink-800 bg-ink-950/90 px-3 py-2.5 backdrop-blur sm:px-4 pointer-coarse:py-1 short:py-1">
          <div className="flex min-w-0 shrink-0 items-center gap-1 whitespace-nowrap">
            {/* Opens from zero width, sliding the logo over; closed, the logo sits flush left (-mr-1 cancels the gap). */}
            <button
              type="button"
              onClick={back}
              aria-label="Back"
              title="Back"
              className={`group flex h-8 items-center justify-center rounded-md text-ink-300 transition-[width,margin,opacity,visibility,scale,color,background-color] duration-200 ease-out hover:bg-ink-800 hover:text-ink-100 pointer-coarse:h-11 ${
                game || view !== 'home' ? '-ml-2 w-8 pointer-coarse:w-11' : 'invisible -mr-1 w-0 overflow-hidden opacity-0'
              }`}
            >
              <Icon name="back" className="h-5 w-5 shrink-0 transition-transform duration-150 group-hover:-translate-x-0.5" />
            </button>
            <button type="button" onClick={goHome} className="eye-host flex items-center gap-2 pointer-coarse:min-h-11" aria-label="ReVue: home">
              <Eye size={24} />
              <span className={`hidden font-semibold tracking-tight ${status === 'signedIn' ? 'sm:inline' : 'min-[380px]:inline'}`}>ReVue</span>
            </button>
            {/* In the sticky header, so it's visible without covering content. Phones under 360px have no room for it. */}
            <span className="relative top-px ml-0.5 hidden shrink-0 text-xs text-ink-400 tabular-nums min-[360px]:inline">v{__APP_VERSION__}</span>
            <ExtensionHint />
          </div>
          <div className="flex items-center sm:gap-1">
            <OfflineBadge />
            {accounts && <NavLink to="analyze" label="Analyze" icon="search" />}
            <TrainLink />
            {status === 'signedIn' && <NavLink to="ladder" label="Ladder" icon="ladder" />}
            <AccountMenu />
            <Settings />
          </div>
        </header>
        <main className="flex-1">
          <ErrorBoundary onReset={goHome}>
            {game ? (
              <ReviewScreen key={game.key} />
            ) : reviewNow.status === 'opening' ? (
              <Loading label="Opening your game…" className="mt-16" />
            ) : (
              <>
                {reviewNow.status === 'error' && (
                  <p role="alert" className="mx-auto mt-4 w-full max-w-4xl px-4 text-sm text-rose-300">
                    {reviewNow.error}
                  </p>
                )}
                {page}
              </>
            )}
          </ErrorBoundary>
        </main>
        <footer className="px-4 py-3 text-xs text-ink-400">
          <p className="text-center">Not affiliated with Chess.com or Lichess. · GPL-3.0 · Engine: Stockfish 19 (lite)</p>
        </footer>
      </div>
    </MotionConfig>
  );
}
