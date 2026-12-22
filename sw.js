// Pamięć podręczna aplikacji: działa bez internetu.
const V = 'ksiazki-v7';
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'vendor/html5-qrcode.min.js'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V && k !== V + '-ext').map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // wyszukiwanie książek zawsze z sieci
  if (/googleapis\.com\/books|openlibrary\.org\/(search|api)/.test(url.href)) return;
  if (url.origin === location.origin) {
    // najpierw sieć (świeża wersja), gdy brak sieci: kopia
    e.respondWith(fetch(req, { cache: 'no-cache' }).then((r) => { const c = r.clone(); caches.open(V).then((ca) => ca.put(req, c)); return r; }).catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
    return;
  }
  // czcionki i okładki: z kopii, w tle odświeżaj
  if (req.destination === 'image' || req.destination === 'font' || req.destination === 'style') {
    e.respondWith(caches.open(V + '-ext').then((ca) => ca.match(req).then((hit) => {
      const net = fetch(req).then((r) => { if (r.ok || r.type === 'opaque') ca.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    })));
  }
});
