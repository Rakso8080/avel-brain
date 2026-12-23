/* Retire the old GitHub Pages service worker for AVEL BRAIN.
 * The local edition moved to the Next.js server at /local behind the access
 * gate. If an old client still registers /avel-brain/sw.js, this worker takes
 * over, deletes the old app-shell caches and unregisters itself.
 */
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key.indexOf('avel-brain') === 0).map((key) => caches.delete(key)));
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      await self.registration.unregister();
      await Promise.all(
        clients.map((client) => (client.navigate ? client.navigate(client.url).catch(() => {}) : Promise.resolve()))
      );
    })()
  );
});
