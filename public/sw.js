// CP33 Map Service Worker — Offline-capable inside crowded convention halls while keeping updates fast
const CACHE_SHELL = 'cp33-shell-v3.18';
const CACHE_DATA = 'cp33-data-v3.18';
const CACHE_API = 'cp33-api-v3.18';
const CACHE_MEDIA = 'cp33-media-v3.18';
const ACTIVE_CACHES = new Set([CACHE_SHELL, CACHE_DATA, CACHE_API, CACHE_MEDIA]);

const PRECACHE_URLS = [
  '/',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/data/sections.json',
  '/data/booths.json',
  '/data/venue-extra.json',
  '/data/commercial-extra.json',
  '/data/cp33-samples.json',
  '/data/booth-promos.json',
  '/data/theme-aliases.json',
  '/data/booth-heat.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_DATA)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_URLS.map((url) =>
            cache.add(new Request(url, { cache: 'reload' })).catch(() => undefined)
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => (!ACTIVE_CACHES.has(key) ? caches.delete(key) : Promise.resolve()))
        )
      )
      .then(() => self.clients.claim())
  );
});

async function trimCache(cacheName, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length > maxEntries) {
      const dropCount = keys.length - maxEntries;
      await Promise.all(keys.slice(0, dropCount).map((req) => cache.delete(req)));
    }
  } catch {
    // Ignore storage trim errors
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;

  // 1. HTML Navigation: Network-First (always pulls newest deploy when online, falls back to cached shell offline)
  if (req.mode === 'navigate' || (sameOrigin && url.pathname === '/')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_SHELL).then((c) => c.put('/', copy)).catch(() => {});
          }
          return res;
        })
        .catch(async () => {
          const cached = (await caches.match('/')) || (await caches.match(req));
          return cached || new Response('离线状态下请先联网打开一次以缓存 CP33 地图数据', { status: 503 });
        })
    );
    return;
  }

  // 2. Hashed Vite static assets (/assets/*): Cache-First
  if (sameOrigin && url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_SHELL).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        });
      })
    );
    return;
  }

  // 3. Static venue datasets (/data/*) & icons: Stale-While-Revalidate
  if (
    sameOrigin &&
    (url.pathname.startsWith('/data/') ||
      url.pathname.startsWith('/icons/') ||
      url.pathname === '/favicon.svg' ||
      url.pathname === '/manifest.webmanifest')
  ) {
    event.respondWith(
      caches.open(CACHE_DATA).then(async (cache) => {
        const cached = await cache.match(req);
        const networkPromise = fetch(req)
          .then((res) => {
            if (res && res.ok) {
              cache.put(req, res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkPromise;
      })
    );
    return;
  }

  // 4. Live CPP Proxy APIs (/api/*): Network-First with Offline Cache Fallback (so browsed booths remain viewable offline!)
  if (sameOrigin && url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches
              .open(CACHE_API)
              .then((c) => c.put(req, copy))
              .then(() => trimCache(CACHE_API, 250))
              .catch(() => {});
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(req);
          if (cached) return cached;
          return new Response(
            JSON.stringify({ ok: false, error: '当前处于离线状态，且该摊位刊物尚未缓存' }),
            { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
          );
        })
    );
    return;
  }

  // 5. CPP CDN Cover Images (imagecdn3.allcpp.cn): Cache-First with background refresh + size cap
  if (url.hostname === 'imagecdn3.allcpp.cn') {
    event.respondWith(
      caches.open(CACHE_MEDIA).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        try {
          const res = await fetch(req);
          if (res && (res.ok || res.type === 'opaque')) {
            cache
              .put(req, res.clone())
              .then(() => trimCache(CACHE_MEDIA, 260))
              .catch(() => {});
          }
          return res;
        } catch {
          return new Response('', { status: 504 });
        }
      })
    );
  }
});
