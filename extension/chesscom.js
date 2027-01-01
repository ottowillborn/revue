/**
 * On chess.com: when a game ends, offers to review it in ReVue now, or to flag
 * it for later. "Review now" opens a ReVue tab, which asks revue.js for the game
 * left in the extension's storage under "review". A flag
 * waits in the extension's storage (one "flag:<game>" entry each) until ReVue
 * is open in this browser; see revue.js.
 */
(() => {
  const { gameKey, createWatcher, askAgain } = globalThis.ReVueFlag;
  // Chess.com has renamed the parts of this dialog before, but kept this prefix.
  const GAME_OVER = '[class*="game-over-modal"], [data-cy*="game-over-modal"]';
  const REVUE = 'https://revue-kappa.vercel.app/';
  /** Opening a tab is only allowed for about 5 seconds after the click. */
  const FETCH_MS = 3500;
  const LOOK_EVERY_MS = 500;
  const FLAGGED_SHOWN_MS = 6000;
  const ANSWERED_KEPT = 50;

  // The eye and its blink are ReVue's (src/components/Eye.tsx, index.html).
  const EYE = `
    <svg viewBox="0 0 64 64" width="36" height="36" class="eye" aria-hidden="true">
      <path class="eye-top" d="M5 32Q32 6 59 32" />
      <path class="eye-low" d="M5 32Q32 58 59 32" />
      <g class="eye-iris"><circle cx="32" cy="32" r="9" /><circle cx="32" cy="32" r="4" /></g>
    </svg>`;
  const CSS = `
    :host { all: initial; }
    .card {
      position: fixed; z-index: 2147483647; left: 16px; bottom: 16px;
      display: flex; align-items: center; gap: 2px; padding: 5px;
      border: 1px solid #39414b; border-radius: 14px; background: #111418; color: #e6e9ed;
      box-shadow: 0 10px 30px rgb(0 0 0 / 0.5);
      font: 600 15px/1.2 Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      animation: rise 220ms ease-out;
    }
    @media (max-width: 640px) { .card { left: 50%; transform: translateX(-50%); animation: none; } }
    @keyframes rise { from { opacity: 0; transform: translateY(8px); } }
    .main { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 12px 0 8px; white-space: nowrap; }
    button { all: unset; box-sizing: border-box; cursor: pointer; border-radius: 10px; }
    button:hover { background: #1c2127; }
    button:focus-visible { outline: 2px solid #f2a65a; }
    .action { padding: 12px; color: #f2a65a; white-space: nowrap; }
    .action:disabled { cursor: default; background: none; color: #a5aeb9; }
    .close { display: grid; place-items: center; width: 36px; height: 44px; color: #a5aeb9; }
    .close svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
    .eye { flex: none; fill: none; stroke: #e6e9ed; stroke-width: 2.25; stroke-linecap: round; }
    .eye path { vector-effect: non-scaling-stroke; }
    .eye circle { stroke-width: 3.5; }
    .eye circle + circle { fill: #f2a65a; stroke: none; }
    .eye-top, .eye-low, .eye-iris { transform-origin: 32px 32px; animation: 2600ms ease-in-out infinite both; }
    .eye-top { animation-name: eye-top; }
    .eye-low { animation-name: eye-low; }
    .eye-iris { animation-name: eye-iris; }
    @keyframes eye-top {
      0%, 12%, 24%, 62%, 73%, 75%, 87%, 100% { transform: scaleY(1); }
      16%, 17%, 66%, 67%, 79%, 80% { transform: scaleY(-0.45); }
    }
    @keyframes eye-low {
      0%, 12%, 24%, 62%, 73%, 75%, 87%, 100% { transform: scaleY(1); }
      16%, 17%, 66%, 67%, 79%, 80% { transform: scaleY(0.45); }
    }
    @keyframes eye-iris {
      0%, 12%, 24%, 62%, 73%, 75%, 87%, 100% { transform: none; }
      16%, 17%, 66%, 67%, 79%, 80% { transform: translateY(5.85px) scaleY(0); }
    }
    @media (prefers-reduced-motion: reduce) { .card, .eye * { animation: none; } }`;

  /** The prompt on screen, if any. */
  let shown = null;

  function hide() {
    clearTimeout(shown?.timer);
    shown?.host.remove();
    shown = null;
  }

  /** Queues the choice for ReVue. */
  const save = (key, flagged) => chrome.storage.local.set({ [`flag:${key}`]: { flagged, at: Date.now() } });

  /** Games already flagged or dismissed aren't asked about again after a reload. */
  async function answered(key) {
    const { answered: list = [], pending } = await chrome.storage.local.get(['answered', 'pending']);
    if (pending?.key === key) await chrome.storage.local.remove('pending');
    if (!list.includes(key)) await chrome.storage.local.set({ answered: [key, ...list].slice(0, ANSWERED_KEPT) });
  }

  /**
   * The finished game as Chess.com's own game page loads it: moves, headers and
   * clocks, before the public API has it. Undocumented, so it is passed on as it
   * is and read by ReVue (src/lib/pageGame.ts), which finds the game itself when
   * this is null.
   */
  async function fetchGame(key) {
    try {
      const res = await fetch(`/callback/${key.replace('/', '/game/')}`, { signal: AbortSignal.timeout(FETCH_MS) });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  }

  /** The side at the bottom of the board: the player's, unless they turned it. */
  const bottomSide = () => (document.querySelector('wc-chess-board, chess-board, .board')?.classList.contains('flipped') ? 'b' : 'w');

  function button(className, content, onClick, label) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = className;
    b.innerHTML = content;
    if (label) b.setAttribute('aria-label', label);
    b.addEventListener('click', onClick);
    return b;
  }

  function ask(key) {
    hide();
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
    root.adoptedStyleSheets = [sheet];
    const card = document.createElement('div');
    card.className = 'card';
    card.setAttribute('role', 'status');
    root.append(card);
    const mine = (shown = { key, host, timer: 0 });

    const close = button(
      'close',
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>',
      () => {
        hide();
        void answered(key).catch(() => {});
      },
      'Dismiss',
    );
    const note = (text) => {
      const el = document.createElement('span');
      el.className = 'main';
      el.innerHTML = EYE;
      el.append(text);
      return el;
    };
    /** Saves, then shows `next`; says so when the extension was updated or removed under this page. */
    const choose = async (flagged, next) => {
      try {
        await save(key, flagged);
        await answered(key);
      } catch {
        card.replaceChildren(note('Couldn’t flag. Reload the page.'), close);
        return;
      }
      if (shown === mine) next();
    };
    const reviewNow = async (e) => {
      const b = e.currentTarget;
      b.disabled = true;
      b.textContent = 'Opening…';
      const bottom = bottomSide();
      const data = await fetchGame(key);
      try {
        await chrome.storage.local.set({ review: { key, data, bottom, at: Date.now() } });
      } catch {
        // ReVue looks the game up itself.
      }
      if (!window.open(`${REVUE}#review=${key}`, '_blank')) {
        b.disabled = false;
        b.textContent = 'Blocked. Try again';
        return;
      }
      if (shown === mine) hide();
      void answered(key).catch(() => {});
    };
    const offer = () => {
      clearTimeout(mine.timer);
      card.replaceChildren(
        button('main', `${EYE}Flag for ReVue`, () => void choose(true, done)),
        button('action', 'Review now', (e) => void reviewNow(e)),
        close,
      );
    };
    const done = () => {
      card.replaceChildren(note('Flagged for ReVue'), button('action', 'Undo', () => void choose(false, offer)), close);
      mine.timer = setTimeout(hide, FLAGGED_SHOWN_MS);
    };
    offer();
    document.documentElement.append(host);
  }

  const look = createWatcher();
  setInterval(() => {
    const dialog = [...document.querySelectorAll(GAME_OVER)].filter((el) => el.checkVisibility());
    const links = dialog.flatMap((el) => [...el.querySelectorAll('a[href]')].map((a) => a.href));
    const path = location.pathname;
    const key = look({ path, over: dialog.length > 0, links, now: Date.now() });
    // The next game has started.
    const current = gameKey(path);
    if (shown && current && current !== shown.key) hide();
    if (!key) return;
    chrome.storage.local
      .get('answered')
      .then(({ answered: list = [] }) => {
        if (list.includes(key) || shown?.key === key) return;
        ask(key);
        return chrome.storage.local.set({ pending: { key, at: Date.now() } });
      })
      .catch(() => {});
  }, LOOK_EVERY_MS);

  // Reloaded before answering. Chess.com may not show its dialog again, so this doesn't wait for it.
  chrome.storage.local
    .get('pending')
    .then(({ pending }) => {
      const key = askAgain(pending, { path: location.pathname, now: Date.now() });
      if (key && !shown) ask(key);
    })
    .catch(() => {});
})();
