const CACHE_PREFIX = "sift-pwa-";
let ACTIVE_CACHE = `${CACHE_PREFIX}1.2.0`;

self.addEventListener("message", event => {
  if (event.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    let version = "1.2.0";
    try {
      const res = await fetch("./version.json", { cache: "no-store" });
      const data = await res.json();
      if (data?.version) version = data.version;
    } catch {}

    ACTIVE_CACHE = `${CACHE_PREFIX}${version}`;
    const cache = await caches.open(ACTIVE_CACHE);
    await cache.addAll([
      "./index.html",
      "./scenes.html",
      "./version.json",
      "./manifest.webmanifest",
      "../src/filter.js",
      "../data/categories.json",
      "../assets/logo.png"
    ]);
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(k => k.startsWith(CACHE_PREFIX) && k !== ACTIVE_CACHE)
        .map(k => caches.delete(k))
    );
    await self.clients.claim();
    const clients = await self.clients.matchAll({ type: "window" });
    clients.forEach(c => c.postMessage({ type: "ACTIVATED", cache: ACTIVE_CACHE }));
  })());
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);

  // Always check network first for version.json and HTML so updates are detected reliably
  if (url.pathname.endsWith("/version.json") || url.pathname.endsWith(".html")) {
    event.respondWith(
      fetch(event.request)
        .then(res => {
          const copy = res.clone();
          caches.keys().then(keys => {
            const target = keys.find(k => k.startsWith(CACHE_PREFIX));
            if (target) caches.open(target).then(c => c.put(event.request, copy));
          });
          return res;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then(cached => cached || fetch(event.request))
  );
});
