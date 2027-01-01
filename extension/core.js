/**
 * What the Chess.com page is showing, and when to ask. No DOM or extension
 * APIs, so it is unit tested (src/lib/extension.test.ts). Content scripts
 * aren't modules: this is shared through a global.
 */
globalThis.ReVueFlag = (() => {
  /** A game opened when it was already over shows its result within this long; a live one takes longer. */
  const ALREADY_OVER_MS = 3000;

  /** A prompt left unanswered comes back when the game's page is loaded again within this long. */
  const ASK_AGAIN_MS = 10 * 60_000;

  /** "live/123" or "daily/123" from a Chess.com game (or its analysis) link. The same as gameKey in src/lib/flags.ts. */
  function gameKey(url) {
    const m = /\/game\/(?:(live|daily)\/)?(\d+)/.exec(url ?? '');
    return m && `${m[1] ?? 'live'}/${m[2]}`;
  }

  /**
   * Call on every look at the page; returns the game to ask about when it has
   * just ended, otherwise null. `path`: the page's. `over`: the game-over
   * dialog is showing. `links`: the dialog's links, for pages whose own
   * address doesn't name the game.
   */
  function createWatcher() {
    let last = null; // previous path
    let opened = null; // { key, at } of a game page reached other than by playing it
    const asked = new Set();
    return function look({ path, over, links, now }) {
      const onPage = gameKey(path);
      if (path !== last) {
        if (onPage && gameKey(last) !== onPage) opened = /^\/play\b/.test(last ?? '') ? null : { key: onPage, at: now };
        last = path;
      }
      if (!over) return null;
      const key = onPage ?? links.map(gameKey).find(Boolean) ?? null;
      if (!key || asked.has(key)) return null;
      asked.add(key);
      return opened?.key === key && now - opened.at < ALREADY_OVER_MS ? null : key;
    };
  }

  /** On page load: the game to ask about again. `pending`: the last one asked about and not answered, { key, at }. */
  function askAgain(pending, { path, now }) {
    return pending && pending.key === gameKey(path) && now - pending.at < ASK_AGAIN_MS ? pending.key : null;
  }

  return { ALREADY_OVER_MS, ASK_AGAIN_MS, gameKey, createWatcher, askAgain };
})();
