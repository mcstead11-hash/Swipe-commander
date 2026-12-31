// Offline support. Kept deliberately small and hand-written.
// - The page itself (navigations): network first, cached copy when offline.
//   This keeps auto-update working: a new deploy is always fetched when online.
// - Built assets (hashed file names under assets/): cache first, they never change;
//   capped so old builds' files age out.
// - Card images from Scryfall: cache first, capped so the cache can't grow forever.
// - Everything else (version.json, Scryfall/EDHREC APIs, sync) is left alone;
//   the app already caches card data in IndexedDB.
const SHELL = 'sf-shell-v1';
const ASSETS = 'sf-assets-v1';
const IMAGES = 'sf-images-v1';
const IMAGE_CAP = 600;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keep = [SHELL, ASSETS, IMAGES];
    for (const k of await caches.keys()) if (!keep.includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function trim(cache, cap) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - cap; i++) await cache.delete(keys[i]);
}

async function cacheFirst(req, name, cap) {
  const cache = await caches.open(name);
  const hit = await cache.match(req);
  // A picture first shown by a plain <img> is saved without permission to draw it on a canvas
  // ("opaque"). The Share picture needs that permission, so it fetches its own copy, which replaces it.
  if (hit && !(hit.type === 'opaque' && req.mode === 'cors')) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') {
    cache.put(req, res.clone()).then(() => trim(cache, cap)).catch(() => {});
  }
  return res;
}

async function networkFirst(req) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(req, { cache: 'no-store' });
    if (res.ok) cache.put('./', res.clone()).catch(() => {});
    return res;
  } catch (err) {
    const hit = await cache.match('./');
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (req.mode === 'navigate' && url.origin === location.origin) return e.respondWith(networkFirst(req));
  if (url.origin === location.origin && url.pathname.includes('/assets/')) return e.respondWith(cacheFirst(req, ASSETS, 40));
  if (url.hostname === 'cards.scryfall.io') return e.respondWith(cacheFirst(req, IMAGES, IMAGE_CAP));
});
