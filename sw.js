// Topping Speed: service worker.
// Network first: every file is checked with GitHub Pages on each load, so the iPad
// never mixes old and new game files after an update. A copy of each file is
// kept, so the game still starts without a connection.
// To turn it off for one load, open the game with ?nosw in the link.

const CACHE = 'topping-speed-v1';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Firebase and other hosts go straight through

  event.respondWith((async () => {
    try {
      // 'no-cache' = ask the server whether the file changed (cheap when it hasn't).
      const res = await fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' });
      if (res.ok && res.type === 'basic') {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req.url, copy)).catch(() => {});
      }
      return res;
    } catch (err) {
      const cached = await caches.match(req.url);
      if (cached) return cached;
      throw err;
    }
  })());
});
