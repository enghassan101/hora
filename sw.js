/* Hora offline cache: app shell first, network for weather and photos with a cached fallback. */
const VERSION = "hora-1.1.0";
const SHELL = [
  "./", "index.html", "landing.css", "landing.js", "manifest.webmanifest",
  "app/", "app/index.html", "app/app.css", "app/app.js", "app/core.js",
  "app/data/cities.js", "app/data/photos.js", "app/data/countries.js", "app/data/dots.js",
  "fonts/space-grotesk.woff2", "fonts/space-mono.woff2", "fonts/orbitron.woff2",
  "icons/icon.svg", "icons/icon-192.png"
];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== "hora-media").map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  if (url.origin === location.origin) {
    // shell: cache first, refresh in the background
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => {
      const net = fetch(e.request).then(r => { if (r.ok) caches.open(VERSION).then(c => c.put(e.request, r.clone())); return r; }).catch(() => hit);
      return hit || net;
    }));
  } else if (url.hostname.endsWith("wikimedia.org")) {
    // photos: keep the ones already seen for offline use
    e.respondWith(caches.open("hora-media").then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(r => { c.put(e.request, r.clone()); return r; }))));
  }
});
