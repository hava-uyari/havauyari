/* Marmara Hava — service worker
   Uygulama kabuğunu önbelleğe alır, bildirim tıklamalarını yönetir. */

const VERSION = 'mh-v2.0.0';
const SHELL = [
  './',
  './index.html',
  './css/styles.css',
  './js/app.js',
  './js/api.js',
  './js/config.js',
  './js/effects.js',
  './js/icons.js',
  './js/logic.js',
  './js/map.js',
  './js/notify.js',
  './js/provinces.js',
  './vendor/leaflet/leaflet.js',
  './vendor/leaflet/leaflet.css',
  './data/tr-provinces.geojson',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await Promise.allSettled(SHELL.map(u => cache.add(new Request(u, { cache: 'reload' }))));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // API ve karo istekleri: ağ öncelikli, çevrimdışıysa önbellek
  const isApi = /open-meteo\.com|openweathermap\.org|rainviewer\.com|arcgisonline\.com/.test(url.hostname);
  if (isApi) {
    e.respondWith((async () => {
      try {
        return await fetch(req);
      } catch {
        const cached = await caches.match(req);
        return cached || Response.error();
      }
    })());
    return;
  }

  // sayfa gezinmesi: ağ öncelikli
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        return await fetch(req);
      } catch {
        return (await caches.match('./index.html')) || Response.error();
      }
    })());
    return;
  }

  // kod / stil: ağ öncelikli (güncellemeler hemen görünsün), çevrimdışıysa önbellek
  const fresh = /\.(?:js|css|webmanifest)$/.test(url.pathname);
  if (fresh) {
    e.respondWith((async () => {
      try {
        // HTTP önbelleğini atla, sunucuyla doğrula (304 ise hızlı kalır)
        const res = await fetch(new Request(req, { cache: 'no-cache' }));
        if (res.ok) {
          const cache = await caches.open(VERSION);
          cache.put(req, res.clone());
        }
        return res;
      } catch {
        return (await caches.match(req)) || Response.error();
      }
    })());
    return;
  }

  // görsel / veri: önbellek öncelikli
  e.respondWith((async () => {
    const cached = await caches.match(req);
    if (cached) return cached;
    try {
      const res = await fetch(req);
      if (res.ok && url.origin === location.origin) {
        const cache = await caches.open(VERSION);
        cache.put(req, res.clone());
      }
      return res;
    } catch {
      return cached || Response.error();
    }
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const data = e.notification.data || {};
  const target = data.url || './';
  e.waitUntil((async () => {
    const list = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) {
      if ('focus' in c) {
        await c.focus();
        if (data.lat && data.lon) {
          c.postMessage({ type: 'mh:goto', lat: data.lat, lon: data.lon, name: data.name });
        }
        return;
      }
    }
    if (clients.openWindow) await clients.openWindow(target);
  })());
});

// Sunucu tarafı push ileride eklenirse hazır
self.addEventListener('push', (e) => {
  let payload = {};
  try { payload = e.data ? e.data.json() : {}; } catch { /* düz metin */ }
  const title = payload.title || 'Marmara Hava uyarısı';
  const body = payload.body || 'Yaklaşan hava olayı için haritayı aç.';
  e.waitUntil(self.registration.showNotification(title, {
    body,
    icon: './icons/icon-192.png',
    badge: './icons/badge-96.png',
    vibrate: [90, 60, 90],
    data: { url: './', ...(payload.data || {}) },
    lang: 'tr'
  }));
});
