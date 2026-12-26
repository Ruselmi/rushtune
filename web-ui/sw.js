// Rushtify Service Worker v3.1 - Preserves Audio Cache & Serves Cached Tracks
const AUDIO_CACHE_NAME = 'aster-audio-cache-v1';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== AUDIO_CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.pathname.startsWith('/rushtify-audio-cache/')) {
    e.respondWith(
      caches.open(AUDIO_CACHE_NAME).then((cache) => cache.match(e.request)).then((res) => res || fetch(e.request))
    );
  }
  // Permintaan lain sengaja TIDAK di-respondWith: biarkan browser memakai
  // jalur jaringan native (lebih cepat, tanpa hop tambahan ke thread SW).
});
