/* 离线缓存：首次打开后可以离线看，联网时自动更新 */
const CACHE = 'ul-site-1798818334351';
const SHELL = [
  './',
  './index.html',
  './assets/style.css',
  './assets/theme.css',
  './assets/app.js',
  './assets/content.json',
  './icon.png',
  './manifest.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()).catch(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  /* 星海推演是独立应用，不走站点的离线缓存（否则更新后手机一直拿到旧 js/css） */
  if (url.pathname.startsWith('/wargame')) return;

  const isFresh = request.mode === 'navigate' || url.pathname.endsWith('content.json');

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (isFresh) {
      try {
        const fresh = await fetch(request);
        if (fresh && fresh.ok) cache.put(request, fresh.clone());
        return fresh;
      } catch {
        const cached = await cache.match(request, { ignoreSearch: true });
        return cached || new Response('离线状态，暂时看不到内容。', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } });
      }
    }
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) {
      fetch(request).then((fresh) => { if (fresh && fresh.ok) cache.put(request, fresh.clone()); }).catch(() => {});
      return cached;
    }
    try {
      const fresh = await fetch(request);
      if (fresh && fresh.ok) cache.put(request, fresh.clone());
      return fresh;
    } catch {
      const fallback = await cache.match('./index.html');
      return fallback || new Response('离线状态', { status: 503 });
    }
  })());
});
