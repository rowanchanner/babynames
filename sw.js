const CACHE = 'flosbaby-v2';
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './names.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  // Never cache the names API — always go to network, fall back gracefully.
  if (req.url.includes('randomuser.me')) {
    e.respondWith(fetch(req).catch(() => new Response('{"results":[]}', {
      headers: { 'Content-Type': 'application/json' },
    })));
    return;
  }

  // Cache-first for the app shell.
  e.respondWith(
    caches.match(req).then((cached) =>
      cached ||
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        return res;
      }).catch(() => caches.match('./index.html'))
    )
  );
});
