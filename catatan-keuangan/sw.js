// Membuat aplikasi tetap bisa dibuka tanpa internet.
//  - Di laptop (localhost): selalu ambil file terbaru, supaya perubahan kode langsung terlihat.
//  - Di hosting: tampilkan dari simpanan agar cepat, lalu periksa versi baru di latar belakang.
const CACHE = 'catatan-keuangan';
const LOCAL = ['localhost', '127.0.0.1'].includes(self.location.hostname);
const FILES = [
  './', 'config.js', 'manifest.webmanifest', 'css/app.css', 'vendor/exceljs.min.js', 'vendor/plus-jakarta-sans.woff2',
  'icons/icon.svg', 'icons/icon-192.png',
  ...['app', 'charts', 'drive', 'excel-client', 'excel-worker', 'excel', 'forms', 'icons', 'logic', 'merge', 'schema', 'split', 'store', 'sync', 'syncer', 'theme', 'ui', 'util'].map((f) => `js/${f}.js`),
  ...['common', 'beranda', 'transaksi', 'anggaran', 'laporan', 'neraca', 'kelola', 'pengaturan'].map((f) => `js/views/${f}.js`),
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  const key = e.request.mode === 'navigate' ? new URL('./', self.registration.scope).href : url.origin + url.pathname;
  e.respondWith(LOCAL ? networkFirst(e.request, key) : cacheFirst(e, key));
});

async function networkFirst(request, key) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(request);
    if (res.ok) await cache.put(key, res.clone());
    return res;
  } catch (err) {
    const saved = await cache.match(key);
    if (saved) return saved;
    throw err;
  }
}
async function cacheFirst(e, key) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(key);
  const fresh = fetch(key, { cache: 'no-cache' }).then(async (res) => {
    if (!res.ok) return res;
    const old = await cache.match(key); // diambil ulang: isi `saved` sudah terpakai untuk menjawab halaman
    const changed = old && !(await sameFile(old, res.clone()));
    await cache.put(key, res.clone());
    if (changed) for (const c of await self.clients.matchAll()) c.postMessage('versi-baru');
    return res;
  });
  if (!saved) return fresh;
  e.waitUntil(fresh.catch(() => {})); // gagal hanya bila sedang offline
  return saved;
}
async function sameFile(a, b) {
  const tag = a.headers.get('etag');
  if (tag && tag === b.headers.get('etag')) return true;
  const [x, y] = await Promise.all([a.text(), b.text()]);
  return x === y;
}
