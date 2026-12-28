const CACHE_NAME = 'raboten-kalendar-v1.34.0';
const PRECACHE_URLS = [
  './',
  './index.html',
  './privacy.html',
  './manifest.webmanifest',
  './css/styles.css',
  './js/app.js',
  './js/calculator.js',
  './js/calendar.js',
  './js/db.js',
  './js/defaults.js',
  './js/pwa.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './data/shifts.json',
  './data/templates.json',
  './data/holidays.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // NEVER cache or intercept disk database API calls
  if (url.pathname.startsWith('/api/')) return;
  if (request.method !== 'GET') return;

  // Network-first (bypassing HTTP cache) with offline fallback for static UI assets
  event.respondWith(
    fetch(request, { cache: 'no-store' })
      .then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        if (request.mode === 'navigate') {
          return caches.match('./index.html');
        }
        return new Response('Offline', { status: 503 });
      })
  );
});
