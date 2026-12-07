const CACHE_NAME = "mechanism-atlas-mobile-v10";
const MODEL_CACHE = "mechanism-atlas-models-v3";

const PRECACHE = [
  "./",
  "./manifest.webmanifest",
  "./icon.svg",
  "./edge-bundle/all.json",
  "./edge-bundle/canon.json",
  "./edge-bundle/observable_index.json",
  "./edge-bundle/stage1_objects.json",
  "./edge-bundle/stage2_states.json",
  "./edge-bundle/fr.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE_NAME && k !== MODEL_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Cache-First for immutable heavy ML weights & WASM runtime (instant cold start on repeat visits!)
  if (
    url.pathname.includes("/models/") ||
    url.pathname.includes("/mediapipe/") ||
    url.pathname.includes("/ort/")
  ) {
    event.respondWith(
      caches.open(MODEL_CACHE).then(async (cache) => {
        const cached = await cache.match(event.request);
        if (cached) return cached;
        const fresh = await fetch(event.request);
        if (fresh.ok) cache.put(event.request, fresh.clone()).catch(() => {});
        return fresh;
      })
    );
    return;
  }

  // Network-First with cache fallback for app shell & edge bundle
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(event.request, clone)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
