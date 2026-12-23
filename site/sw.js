/* AVEL BRAIN — Local Edition service worker.
 * Caches the app shell so the workspace can open without a network.
 * AI provider requests and other cross-origin calls are never cached.
 * When site files change, bump CACHE and the ?v= entries in CORE together
 * with the asset links in index.html.
 */
const CACHE = 'avel-brain-v12';
const CORE = [
  './',
  './index.html',
  './styles.css?v=12',
  './visuals.js?v=12',
  './app.js?v=12',
  './manifest.webmanifest',
  './icon.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(CORE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { cache: 'no-store' })
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches
              .open(CACHE)
              .then((cache) => cache.put('./index.html', copy))
              .catch(() => {});
          }
          return res;
        })
        .catch(() =>
          caches.match('./index.html').then((hit) => hit || new Response('Offline', { status: 503, headers: { 'content-type': 'text/plain' } }))
        )
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches
            .open(CACHE)
            .then((cache) => cache.put(req, copy))
            .catch(() => {});
        }
        return res;
      });
    })
  );
});
