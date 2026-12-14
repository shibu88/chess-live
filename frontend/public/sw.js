/* Chess Live service worker — hand-written, no build step.
 *
 * Goal: open fast and work offline by caching ONLY our own small app files
 * (the HTML shell, hashed JS/CSS and flags under /assets/, icons, favicon,
 * manifest, and the Stockfish engine). It must NEVER cache or intercept
 * Lichess — live data always goes straight to the network.
 *
 * How "never touch Lichess" is guaranteed: we only handle same-origin GET
 * requests. Anything cross-origin (lichess.org, image.lichess.org) is left
 * entirely to the browser's default fetch.
 *
 * Bump CACHE when shipping an update so old caches are cleared on activate.
 */
const CACHE = 'chess-live-v1';

// App shell precached on install so the first offline load has something to show.
const SHELL = [
  '/',
  '/index.html',
  '/offline.html',
  '/page.css',
  '/favicon.svg',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-192-maskable.png',
  '/icons/icon-512-maskable.png',
];

// Large optional ML assets (Maia "Predicted move"): never cached — they would
// bloat the cache and aren't part of the core app shell.
const SKIP_PREFIXES = ['/models/', '/ort/'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith('chess-live-') && k !== CACHE).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;

  // Only ever touch our own origin's GET requests. Lichess (and any other
  // cross-origin request) is left to the network, untouched and uncached.
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (SKIP_PREFIXES.some((p) => url.pathname.startsWith(p))) return;

  // Navigations (the SPA shell): network-first so a new deploy loads fresh,
  // falling back to the cached shell, then the offline page.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('/', copy)).catch(() => {});
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE);
          return (await cache.match('/')) || (await cache.match('/offline.html'));
        }),
    );
    return;
  }

  // Static assets (hashed JS/CSS/flags, icons, engine, …): cache-first, and
  // populate the cache on first fetch so later loads are instant/offline-safe.
  event.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        }),
    ),
  );
});
