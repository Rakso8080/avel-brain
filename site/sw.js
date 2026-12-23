/* AVEL BRAIN — Local Edition service worker.
 * The access code is checked by the server before any page loads, so this
 * worker never handles pages, API calls or the access gate. It caches static
 * app files after an authorised load to make the app faster.
 * When site files change, bump CACHE and the ?v= entries in CORE together
 * with the asset links in index.html.
 */
const CACHE = 'avel-brain-v14';
const CORE = [
  '/local/styles.css?v=14',
  '/local/visuals.js?v=14',
  '/local/app.js?v=14',
  '/local/manifest.webmanifest',
  '/local/icon.svg',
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
  // Pages, API calls and the gate always go to the server.
  if (req.mode === 'navigate' || url.pathname.startsWith('/api/') || url.pathname === '/access') return;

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
