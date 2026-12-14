// Minimal service worker so browsers offer "Install app". It deliberately caches nothing: all data is private and live.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
