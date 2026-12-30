/* Time tree service worker: keeps the app on the device so it opens without internet.
   Change VERSION whenever you upload new app files, so devices pick up the update.
   Requests to GitHub (your data) are never stored here: they always go to GitHub. */
const VERSION = 'time-tree-2.38.0';
const CDN = 'time-tree-cdn-3'; // Google's fonts (renamed in 1.9.0 to drop copies that may be broken)
const SHELL = ['./', 'index.html', 'app.js', 'store.js', 'logic.js', 'icons.js', 'qr.js', 'manifest.webmanifest',
  'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];
// The icon and flag fonts never change, so they have a place of their own: an update doesn't download them again,
// and an update still installs if one of them is missing.
const FONTS = 'time-tree-fonts-1', FONT_FILES = ['font-icons.woff2', 'font-symbols.woff2', 'font-flags.woff2'];
const CDN_HOSTS = /^(fonts\.googleapis\.com|fonts\.gstatic\.com)$/;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() =>
    Promise.race([Promise.allSettled(FONT_FILES.map(u => cacheFirst(new Request(u), FONTS))), new Promise(r => setTimeout(r, 20000))])));
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    // only Time tree's own old copies: another app of yours may live on the same web address
    for (const k of await caches.keys()) if (k.startsWith('time-tree-') && k !== VERSION && k !== CDN && k !== FONTS) await caches.delete(k);
    await self.clients.claim();
  })());
});
// a sprint's message in the corner: its buttons, or a click on it, bring Time tree to the front
self.addEventListener('notificationclick', e => {
  if (e.notification.tag !== 'time-tree-sprint') return;
  e.notification.close();
  e.waitUntil((async () => {
    const l = await self.clients.matchAll({ type: 'window' }), c = l.find(x => x.focused) || l[0];
    if (!c) return self.clients.openWindow('./#sprint');
    for (const x of l) x.postMessage({ sprint: x === c ? e.action || 'open' : 'open' });
    return c.focus().catch(() => {});
  })());
});
self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });

async function cacheFirst(req, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(req, { ignoreSearch: name === VERSION });
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

// Google's fonts: keep only complete, successful downloads, never an error page. Font files never change, so a
// kept copy is used as it is; a style sheet is used from the copy and refreshed in the background.
async function fromGoogle(req, url, e) {
  const cache = await caches.open(CDN);
  const hit = await cache.match(req.url);
  const net = (async () => {
    try {
      const res = await fetch(req.url, { mode: 'cors', credentials: 'omit' });
      if (res.ok) { await cache.put(req.url, res.clone()); return res; }
    } catch (err) { /* try the plain way below */ }
    return fetch(req); // not kept
  })();
  if (!hit) return net;
  if (url.hostname === 'fonts.googleapis.com') e.waitUntil(net.catch(() => {}));
  return hit;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    if (url.pathname.endsWith('.woff2')) { e.respondWith(cacheFirst(req, FONTS)); return; }
    if (req.mode === 'navigate') { e.respondWith(caches.open(VERSION).then(c => c.match('index.html')).then(r => r || fetch(req))); return; }
    e.respondWith(cacheFirst(req, VERSION));
    return;
  }
  if (CDN_HOSTS.test(url.hostname)) e.respondWith(fromGoogle(req, url, e));
});
