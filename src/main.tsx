import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { initAccount } from './store/account';
import { startAutoRefresh } from './store/recent';

initAccount();
startAutoRefresh();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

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
