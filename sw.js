// Fa aprire l'app senza connessione. Prima la rete, cosi' gli aggiornamenti arrivano subito.
const CACHE = 'siamopari-v0.1.0';
const SHELL = ['./', 'index.html', 'styles.css', 'js/app.js', 'js/core.js', 'js/store.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(k => k.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(keys => Promise.all(keys.filter(k => k.startsWith('siamopari-') && k !== CACHE).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).catch(async () => (await caches.open(CACHE)).match(e.request, { ignoreSearch: true }).then(r => r || Response.error())));
});
