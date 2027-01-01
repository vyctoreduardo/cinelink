// Sempre busca a versão mais nova na rede (sem cache do navegador); o cache só é usado offline.
const C = 'cinelink-v122';
const F = ['./', 'index.html', 'tally.html', 'app.js', 'internet.js', 'luts.js', 'achar.js', 'protocol.js', 'outputs.js', 'transports.js', 'marcas.js', 'ble-android.js', 'ui.js', 'davinci/VMSLink-Marcacoes.py', 'fonts/manrope-latin.woff2', 'manifest.webmanifest', 'icon.svg', 'icon-preto.svg', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(C).then((c) => c.addAll(F.map((f) => new Request(f, { cache: 'reload' }))))); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== C).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request, { cache: 'no-store' }).then((r) => { const c = r.clone(); caches.open(C).then((ca) => ca.put(e.request, c)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
