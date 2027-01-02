import { useEffect, useRef } from 'react';
import { MotionConfig } from 'motion/react';
import { useGame } from './store/game';
import './store/analysis';
import './store/review';
import './store/engineMoments';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Settings } from './components/Settings';
import { OfflineBadge } from './components/OfflineBadge';
import { Eye, Loading } from './components/Eye';
import { ExtensionHint } from './components/ExtensionHint';
import { Icon } from './components/icons';
import { AccountMenu } from './components/Account';
import { Landing } from './components/Landing';
import { lazyPage } from './components/lazyPage';
import { TutorialDialog } from './components/tutorial/Tutorial';
import { PRIMARY } from './components/train/shared';
import { storedUser } from './lib/supabase';
import { pageTitle } from './lib/pageTitle';
import type { Route } from './store/nav';
import { useReviewNow } from './store/reviewNow';
import { useAccount, type View } from './store/account';
import { useTrain } from './store/train';
import { useLadder } from './store/ladder';
import { useDue } from './hooks/useDue';
import { useLearn } from './store/learn';
import { useMates } from './store/mates';

const ReviewScreen = lazyPage(() => import('./components/ReviewScreen').then((m) => m.ReviewScreen));
const Dashboard = lazyPage(() => import('./components/Dashboard').then((m) => m.Dashboard));
const ImportView = lazyPage(() => import('./components/ImportView').then((m) => m.ImportView));
const TrainPage = lazyPage(() => import('./components/train/TrainPage').then((m) => m.TrainPage));
const FeedPage = lazyPage(() => import('./components/feed/FeedPage').then((m) => m.FeedPage));
const SearchPage = lazyPage(() => import('./components/search/SearchPage').then((m) => m.SearchPage));
const LadderPage = lazyPage(() => import('./components/ladder/LadderPage').then((m) => m.LadderPage));

const ignore = () => {}; // Shown, or tried again, when the page is opened.

/** Starts loading the page a visit will most likely show, before the account is known. */
export function preloadFirstPage() {
  const route = (history.state as { route?: Route } | null)?.route;
  if (route?.game) void ReviewScreen.preload().catch(ignore);
  else if (route?.view === 'feed') void FeedPage.preload().catch(ignore);
  else if (route?.view === 'search') void SearchPage.preload().catch(ignore);
  else if (route?.view === 'train') void TrainPage.preload().catch(ignore);
  else if (route?.view === 'ladder') void LadderPage.preload().catch(ignore);
  else if (route?.view === 'analyze' || !useAccount.getState().enabled) void ImportView.preload().catch(ignore);
  else if (storedUser()) void Dashboard.preload().catch(ignore);
}

/** The other pages, once there is nothing better to do: they then open at once, also after a new release has replaced them. */
export async function preloadPages() {
  for (const page of [Dashboard, ImportView, ReviewScreen, FeedPage, TrainPage, LadderPage, SearchPage, TutorialDialog]) {
    await new Promise<void>((r) => ('requestIdleCallback' in window ? requestIdleCallback(() => r(), { timeout: 3000 }) : setTimeout(r, 200)));
    await page.preload().catch(ignore);
  }
}

/** The account's linked player isn't known and couldn't be looked up. */
function AccountError({ error }: { error: string }) {
  return (
    <div role="alert" className="mx-auto max-w-lg px-4 py-16 text-center">
      <p className="text-sm text-ink-300">{error}</p>
      <button type="button" onClick={() => void useAccount.getState().loadProfile()} className={`${PRIMARY} mt-4`}>
        Try again
      </button>
    </div>
  );
}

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
        // Tapped again while practising a checkmate: back to the list.
        useMates.getState().stop();
        setView(to);
      }}
      aria-label={due ? `${label}, ${due} due` : label}
      title={due ? `${label}: ${due} due` : label}
      aria-current={current && !inGame ? 'page' : undefined}
      className="nav-link flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1.5 text-sm text-ink-300 hover:bg-ink-800 hover:text-ink-100 aria-[current=page]:text-ink-100 pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:max-[429px]:min-w-9 pointer-coarse:max-[429px]:px-1 md:px-3"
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

/** With how much is due there today. */
function TrainLink() {
  return <NavLink to="train" label="Train" icon="train" due={useDue().today} />;
}

export default function App() {
  const game = useGame((s) => s.game);
  const closeGame = useGame((s) => s.closeGame);
  const view = useAccount((s) => s.view);
  const setView = useAccount((s) => s.setView);
  const accounts = useAccount((s) => s.enabled);
  const status = useAccount((s) => s.status);
  const unread = useAccount((s) => (s.status === 'signedIn' && !s.profileLoaded ? s.error : null));
  const opening = useLearn((s) => (view === 'train' ? (s.opening?.name ?? null) : null));
  const reviewNow = useReviewNow();
  const main = useRef<HTMLElement>(null);
  const rendered = useRef(false);
  const title = pageTitle({ view, game, opening });
  const shown = `${view}|${game?.key ?? ''}|${opening ?? ''}`;
  useEffect(() => void (document.title = title), [title]);
  useEffect(() => {
    const first = !rendered.current;
    rendered.current = true;
    // What was clicked is gone with its page: the keyboard goes on from the new one.
    if (!first && document.activeElement === document.body) main.current?.focus({ preventScroll: true });
  }, [shown]);
  // Train and the ladder are also reached from the feed, and a search from Analyze.
  const cameFrom = useRef<View>('home');
  const lastView = useRef(view);
  useEffect(() => {
    const from = lastView.current;
    lastView.current = view;
    if (from === view) return;
    const inside = (from === 'feed' && (view === 'train' || view === 'ladder')) || (from === 'analyze' && view === 'search');
    cameFrom.current = inside ? from : 'home';
  }, [view]);
  const goHome = () => setView('home');
  // Back leaves the open game, or the opening being learned, for the page it was opened from.
  const back = () => {
    const learn = useLearn.getState();
    if (game) closeGame();
    else if (learn.session) learn.end();
    else if (view === 'train' && useMates.getState().playing) useMates.getState().stop();
    else if (view === 'train' && useTrain.getState().session) useTrain.getState().end();
    else if (view === 'ladder' && useLadder.getState().playing) useLadder.getState().stop();
    else if (learn.opening && learn.from === 'train') learn.close();
    else setView(cameFrom.current);
  };
  // One puzzle fills the screen, and the feed does its own scrolling.
  const full = view === 'feed' && !game && reviewNow.status !== 'opening';
  const page = view === 'feed' ? (
    <FeedPage />
  ) : view === 'search' ? (
    <SearchPage />
  ) : view === 'train' ? (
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
  ) : unread ? (
    <AccountError error={unread} />
  ) : (
    <Dashboard />
  );
  return (
    <MotionConfig reducedMotion="user">
      <div className={`flex flex-col ${full ? 'h-dvh overflow-hidden' : 'min-h-screen'}`}>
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
            {/* In the sticky header, so it's visible without covering content. Phones under 360px have no room for it, nor have tablets beside the links' labels. */}
            <span className="relative top-px ml-0.5 hidden shrink-0 text-xs text-ink-400 tabular-nums min-[360px]:inline md:max-lg:hidden">v{__APP_VERSION__}</span>
            <span className="contents max-[479px]:hidden">
              <ExtensionHint />
            </span>
          </div>
          <div className="flex items-center sm:gap-1">
            <OfflineBadge />
            {accounts && <NavLink to="analyze" label="Analyze" icon="search" />}
            <NavLink to="feed" label="Puzzles" icon="target" />
            <TrainLink />
            {status === 'signedIn' && <NavLink to="ladder" label="Ladder" icon="ladder" />}
            <AccountMenu />
            <Settings />
          </div>
        </header>
        <main ref={main} tabIndex={-1} className={`flex-1 outline-none ${full ? 'min-h-0' : ''}`}>
          <ErrorBoundary onReset={goHome} page={shown}>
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
        {!full && (
          <footer className="px-4 py-3 text-xs text-ink-400">
            <p className="text-center">Not affiliated with Chess.com or Lichess. · GPL-3.0 · Engine: Stockfish 19 (lite)</p>
          </footer>
        )}
      </div>
    </MotionConfig>
  );
}
