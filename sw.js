// Queen Aurora — service worker: aplikasi tetap terbuka cepat dan bisa dipakai tanpa internet.
// Musik tidak pernah melewati atau disimpan oleh service worker.
const VERSION = 'qa-1.11.1';
const APP_VERSION = '1.11.1';
const SHELL = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './js/app.js', './js/ui.js', './js/views.js', './js/db.js', './js/library.js', './js/metadata.js',
  './js/queue.js', './js/player.js', './js/playlists.js', './js/audio.js', './js/visualizer.js', './js/radiodir.js', './js/i18n.js', './js/lang-en.js', './js/board.js', './js/streaming.js', './js/streamhost.js', './js/net.js', './campaigns.json', './js/updates.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png', './icons/favicon-64.png',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== 'qa-meta').map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => { if (e.data === 'skip-waiting') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const req = e.request; const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return; // radio & sumber luar: langsung ke jaringan
  if (req.headers.has('range')) return;
  // catatan perubahan selalu diambil terbaru dari jaringan
  if (url.pathname.endsWith('/changelog.json') || url.pathname.endsWith('/campaigns.json')) { e.respondWith(fetch(req, { cache: 'no-store' }).catch(() => caches.match(req, { ignoreSearch: true }))); return; }
  // halaman: jaringan dulu (agar pembaruan cepat), cadangan dari cache bila offline
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((r) => { const copy = r.clone(); caches.open(VERSION).then((c) => c.put('./index.html', copy)); return r; }).catch(() => caches.match('./index.html')));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((r) => {
    if (r.ok && r.type === 'basic') { const copy = r.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
    return r;
  })));
});

// ---------------------------------------------------------------- pemberitahuan pembaruan di latar belakang
const cmpVer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };
async function checkForUpdate() {
  try { await self.registration.update(); } catch (e) {}
  const r = await fetch('./changelog.json?t=' + Date.now(), { cache: 'no-store' });
  const { releases = [] } = await r.json();
  const latest = releases[0];
  if (!latest || cmpVer(latest.version, APP_VERSION) <= 0) return;
  const meta = await caches.open('qa-meta'); const seen = await meta.match('notified');
  if (seen && (await seen.text()) === latest.version) return;
  if (self.Notification && Notification.permission !== 'granted') return;
  const langHit = await meta.match('lang'); const en = langHit && (await langHit.text()) === 'en';
  const x = en && latest.en ? latest.en : latest;
  await self.registration.showNotification(en ? `Queen Aurora ${latest.version} is available` : `Queen Aurora ${latest.version} tersedia`, {
    body: `${x.title ? x.title + ': ' : ''}${(x.items || []).slice(0, 3).join(' · ')}`,
    icon: './icons/icon-192.png', badge: './icons/favicon-64.png', tag: 'qa-update', data: { url: './?update=1' },
  });
  await meta.put('notified', new Response(latest.version));
}
self.addEventListener('periodicsync', (e) => { if (e.tag === 'qa-update-check') e.waitUntil(checkForUpdate().catch(() => {})); });
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    for (const c of cs) if ('focus' in c) { c.postMessage('show-update'); return c.focus(); }
    return self.clients.openWindow((e.notification.data && e.notification.data.url) || './');
  }));
});
