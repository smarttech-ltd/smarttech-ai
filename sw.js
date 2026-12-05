// sw.js - SmartTech AI v18.1 - PWA Service Worker - Auto Location Safe, Offline Safe
const CACHE_NAME = 'smarttech-v18-1';
const CORE_FILES = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.json',
  './favicon.png'
];

// Install - Cache core files, skip waiting so new version activates fast
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(CORE_FILES).catch(() => {
        // If one file fails (e.g. favicon), don't break install
        return Promise.resolve();
      });
    })
  );
});

// Activate - Delete old caches, claim clients immediately
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Fetch - Smart strategy:
// 1. /api/chat -> NEVER cache, always network (needs live AI, live time, live weather, live location)
// 2. Weather / Geocoding / IP location APIs -> NEVER cache, always network (location changes)
// 3. Images from pollinations -> Network first, cache fallback
// 4. Core files -> Cache first, network fallback (offline support)
self.addEventListener('fetch', (e) => {
  const url = e.request.url;

  // NEVER cache API, Weather, Location - these must be fresh for user's real location
  if (
    url.includes('/api/chat') ||
    url.includes('open-meteo.com') ||
    url.includes('ipapi.co') ||
    url.includes('bigdatacloud.net') ||
    url.includes('geocoding-api.open-meteo.com') ||
    url.includes('api.groq.com') ||
    url.includes('tesseract')
  ) {
    e.respondWith(
      fetch(e.request).catch(() => {
        return new Response(JSON.stringify({ reply: 'You are offline. Please check internet for live answers. Time and weather need internet.' }), {
          headers: { 'Content-Type': 'application/json' }
        });
      })
    );
    return;
  }

  // AI Images - Network first, cache as fallback
  if (url.includes('image.pollinations.ai')) {
    e.respondWith(
      fetch(e.request).then((res) => {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(e.request, copy));
        return res;
      }).catch(() => caches.match(e.request))
    );
    return;
  }

  // Core app files - Cache first for offline, then network
  e.respondWith(
    caches.match(e.request).then((cached) => {
      if (cached) {
        // Update cache in background for next time
        fetch(e.request).then((res) => {
          if (res && res.status === 200) {
            caches.open(CACHE_NAME).then((cache) => cache.put(e.request, res));
          }
        }).catch(() => {});
        return cached;
      }
      return fetch(e.request).then((res) => {
        if (res && res.status === 200 && e.request.method === 'GET') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(e.request, copy));
        }
        return res;
      }).catch(() => {
        // Offline fallback - if trying to load page, show index
        if (e.request.mode === 'navigate') {
          return caches.match('./index.html');
        }
        return new Response('Offline', { status: 503 });
      });
    })
  );
});

// Handle messages from app.js - e.g. skip waiting, clear cache
self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (e.data && e.data.type === 'CLEAR_CACHE') {
    caches.keys().then((keys) => {
      keys.forEach((k) => caches.delete(k));
    });
  }
});
