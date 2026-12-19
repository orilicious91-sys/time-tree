/* Time tree service worker: keeps the app on the device so it opens without internet.
   Change VERSION whenever you upload new app files, so devices pick up the update.
   Requests to GitHub (your data) are never stored here: they always go to GitHub. */
const VERSION = 'time-tree-1.1.0';
const CDN = 'time-tree-cdn-1';
const SHELL = ['./', 'index.html', 'app.js', 'store.js', 'logic.js', 'qr.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];
const CDN_HOSTS = /^(fonts\.googleapis\.com|fonts\.gstatic\.com)$/;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))));
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION && k !== CDN) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });

async function cacheFirst(req, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(req, { ignoreSearch: name === VERSION });
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
  return res;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    if (req.mode === 'navigate') { e.respondWith(caches.open(VERSION).then(c => c.match('index.html')).then(r => r || fetch(req))); return; }
    e.respondWith(cacheFirst(req, VERSION));
    return;
  }
  if (CDN_HOSTS.test(url.hostname)) e.respondWith(cacheFirst(req, CDN));
});
