import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App, { preloadFirstPage, preloadPages } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { initAccount } from './store/account';
import { restoreSavedGamesIfOffline, startAutoRefresh, useRecent } from './store/recent';
import { useSaved } from './store/saved';
import { initInstall } from './store/install';
import './store/prefs';
import './store/gameSounds';
import './store/newGames';
import './store/streak';
import { followFlags } from './store/flags';
import { startFlagBridge } from './store/flagBridge';
import { startReviewNow } from './store/reviewNow';
import { initNav } from './store/nav';
import { liftSplash } from './splash';
import { Tutorial } from './components/tutorial/Tutorial';
import { AutoplayChip, ShortcutsHelp } from './components/ShortcutsHelp';

initInstall();
preloadFirstPage();
initNav();
initAccount();
startAutoRefresh();
followFlags();
startFlagBridge();
restoreSavedGamesIfOffline();
startReviewNow();
// Back online while the saved list is shown: fetch the live one.
window.addEventListener('online', () => {
  if (useSaved.getState().showingSaved) void useRecent.getState().refresh();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary onReset={() => location.reload()}>
      <App />
      <ShortcutsHelp />
      <Tutorial />
      <AutoplayChip />
    </ErrorBoundary>
  </StrictMode>,
);

void liftSplash().then(preloadPages);

// Dev-only handle for inspecting state from the console.
if (import.meta.env.DEV) {
  void Promise.all([import('./store/game'), import('./store/analysis')]).then(([g, a]) => {
    (window as unknown as { __pm: unknown }).__pm = { game: g.useGame, analysis: a.useAnalysis };
  });
}

// Offline support (production builds only; dev uses Vite's live server).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch((err: unknown) => {
      console.warn('Offline mode unavailable:', err);
    });
  });
}
