/* KFM Radio: always loads the newest version, keeps a copy for offline use.
   Only handles KFM's own files; the stream and other services are left alone. */
const CACHE = 'kfm-v6';
const ASSETS = ['./', 'app.js', 'manifest.json', 'icon_fond_fonce.png', 'baloo2-latin.woff2', 'baloo2-latin-ext.woff2', 'poppins-500.woff2', 'poppins-700.woff2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('kfm-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request).catch(() =>
      caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())
    )
  );
});
