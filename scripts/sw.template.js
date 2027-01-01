// ReVue service worker (generated at build time from scripts/sw.template.js).
// Precaches the whole app, the opening book and the Stockfish engine so a
// loaded copy keeps working offline. Beyond the app's own files, runtime calls
// go to the Chess.com public API and Supabase (both cross-origin, never cached).
const CACHE = 'revue-__VERSION__';
/** Path to content hash. */
const ASSETS = __ASSETS__;
/** In each cache: the ASSETS it was made from. */
const LIST = './precached.json';
/** A navigation that takes longer than this gets the cached page, which is at most one visit old. */
const NAVIGATE_MS = 4000;

const ours = async () => (await caches.keys()).filter((k) => k.startsWith('revue-'));

/** A file already here with the same content, from this or an earlier version. */
async function already(path, hash) {
  for (const name of await ours()) {
    const cache = await caches.open(name);
    const hit = await cache.match(path, { ignoreVary: true });
    if (!hit) continue;
    // Vite's file names change with the content.
    if (path.startsWith('./assets/')) return hit;
    const list = await cache.match(LIST);
    if (list && (await list.json())[path] === hash) return hit;
  }
  return undefined;
}

async function install() {
  const cache = await caches.open(CACHE);
  // First, so that an install cut short goes on where it stopped.
  await cache.put(LIST, new Response(JSON.stringify(ASSETS)));
  await Promise.all(
    Object.entries(ASSETS).map(async ([path, hash]) => {
      const have = await already(path, hash);
      if (have) return cache.put(path, have);
      // The other files keep their name when they change: ask whether the browser's copy is still right.
      const res = await fetch(new Request(path, path.startsWith('./assets/') ? {} : { cache: 'no-cache' }));
      if (!res.ok) throw new Error(`${path}: ${res.status}`);
      await cache.put(path, res);
    }),
  );
  await self.skipWaiting();
}

async function activate() {
  // The version before stays, for tabs still open on it. Listed oldest first.
  const others = (await ours()).filter((k) => k !== CACHE);
  await Promise.all(others.slice(0, -1).map((k) => caches.delete(k)));
  await self.clients.claim();
}

self.addEventListener('install', (event) => event.waitUntil(install()));
self.addEventListener('activate', (event) => event.waitUntil(activate()));

const page = async () => (await caches.open(CACHE)).match('./', { ignoreVary: true });

/** Network first so updates arrive; the cached page when offline, or when the connection is too slow. */
async function navigate(req) {
  const online = fetch(req);
  online.catch(() => {});
  const cached = await page();
  if (!cached) return online;
  const late = new Promise((resolve) => setTimeout(resolve, NAVIGATE_MS, cached));
  return Promise.race([online.then((res) => (res.status >= 500 ? cached : res)), late]).catch(() => cached);
}

/** Cache first: this version's files, then the one before's. */
async function asset(event) {
  const req = event.request;
  const cache = await caches.open(CACHE);
  const options = { ignoreSearch: true, ignoreVary: true };
  const hit = (await cache.match(req, options)) ?? (await caches.match(req, options));
  if (hit) return hit;
  const res = await fetch(req);
  if (res.status === 200) event.waitUntil(cache.put(req, res.clone()).catch(() => {}));
  return res;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(req.mode === 'navigate' ? navigate(req) : asset(event));
});
