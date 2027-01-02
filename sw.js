/* ==========================================================================
   Service worker: persistent static cache for GitHub Pages.
   GitHub Pages only sends Cache-Control: max-age=600, so returning visitors
   re-download the whole engine, models and audio after 10 minutes. Asset URLs
   are versioned (?v=N), which makes cache-first safe; HTML stays network-first
   so new deploys are picked up immediately.
   ========================================================================== */
const CACHE = 'blacksite-static-v1';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function cachePut(req, res) {
  if (!res || !res.ok || res.type !== 'basic') return;
  const copy = res.clone();
  caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/sw.js')) return;

  // Page navigations: network-first (instant deploys) with offline cache fallback
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          cachePut(req, res);
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(req, { ignoreSearch: true });
          return cached || (await caches.match('./')) || Response.error();
        })
    );
    return;
  }

  // Versioned static assets: cache-first, populated on first fetch
  event.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        cachePut(req, res);
        return res;
      });
    })
  );
});
