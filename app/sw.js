// Prima la rete (per ricevere gli aggiornamenti), poi la copia salvata quando manca la connessione.
const CACHE = 'fisco-v24';
const FILES = ['./', 'index.html', 'style.css', 'js/app.js', 'js/calc.js', 'js/store.js', 'js/backup.js', 'js/noipa.js', 'js/andamento.js', 'js/dichiarazione.js', 'js/scadenze.js', 'js/guida.js', 'js/estratto.js', 'js/banca.js', 'js/sync.js', 'js/rinnovi.js', 'vendor/pdf.min.mjs', 'vendor/pdf.worker.min.mjs', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
