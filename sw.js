// SmartTech AI - Service Worker v1
// Clean Code: User sees only output, backend hidden

const CACHE_NAME = 'smarttech-ai-v1';
const FILES_TO_CACHE = [
  './',
  './index.html',
  './manifest.json',
  './favicon.png'
];

// Install - Save files
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(FILES_TO_CACHE);
    })
  );
  self.skipWaiting();
});

// Activate - Clean old cache
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      );
    })
  );
  self.clients.claim();
});

// Fetch - Offline First
self.addEventListener('fetch', (event) => {
  // Don't cache AI API calls - always go online for fresh answers
  if (event.request.url.includes('pollinations') || 
      event.request.url.includes('generativelanguage') ||
      event.request.url.includes('api.')) {
    return;
  }
  event.respondWith(
    caches.match(event.request).then((cached) => {
      return cached || fetch(event.request).then((response) => {
        // Save new files for offline
        if (event.request.method === 'GET' && response.status === 200) {
          let copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      }).catch(() => {
        // Offline fallback
        if (event.request.destination === 'document') {
          return caches.match('./index.html');
        }
      });
    })
  );
});
