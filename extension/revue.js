/**
 * On ReVue: hands the page the games flagged on Chess.com, and forgets each
 * once the page says it is saved (src/store/flagBridge.ts). Also the game of a
 * "Review now", when the page asks for it (src/store/reviewNow.ts).
 */
(() => {
  const PREFIX = 'flag:';

  async function send() {
    const all = await chrome.storage.local.get(null);
    const flags = Object.entries(all)
      .filter(([k]) => k.startsWith(PREFIX))
      .map(([k, v]) => ({ key: k.slice(PREFIX.length), flagged: v.flagged, at: v.at }));
    if (flags.length) window.postMessage({ type: 'revue:flags', flags }, location.origin);
  }

  async function saved(flags) {
    const all = await chrome.storage.local.get(null);
    // One changed since it was sent (Undo) has another time, and stays.
    const done = flags.filter((f) => all[PREFIX + f.key]?.at === f.at).map((f) => PREFIX + f.key);
    if (done.length) await chrome.storage.local.remove(done);
  }

  async function sendReview(key) {
    const { review } = await chrome.storage.local.get('review');
    if (review?.key === key) window.postMessage({ type: 'revue:review', ...review }, location.origin);
  }

  const quietly = (p) => void p.catch(() => {}); // The extension was updated or removed under this page.

  window.addEventListener('message', (e) => {
    if (e.source !== window || e.origin !== location.origin) return;
    if (e.data?.type === 'revue:ready') quietly(send());
    if (e.data?.type === 'revue:get-review') quietly(sendReview(e.data.key));
    if (e.data?.type === 'revue:flags-saved' && Array.isArray(e.data.flags)) quietly(saved(e.data.flags));
  });
  chrome.storage.onChanged.addListener((changes) => {
    if (Object.entries(changes).some(([k, c]) => k.startsWith(PREFIX) && c.newValue)) quietly(send());
  });
  quietly(send());
  // The page may have asked before this script was there. The version lets it offer an update.
  window.postMessage({ type: 'revue:extension', version: chrome.runtime.getManifest().version }, location.origin);
})();
