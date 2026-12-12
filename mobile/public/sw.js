const RUNTIME_CACHE = 'atlas-runtime-v1';
self.addEventListener('install', event => { self.skipWaiting(); });
self.addEventListener('activate', event => { event.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const url = new URL(event.request.url);
    if (event.request.mode === 'navigate') url.search = '';
    const key = event.request.mode === 'navigate' ? url.href : event.request;
    const offline = (await caches.keys()).filter(name => name.startsWith('atlas-offline-'));
    let preparedResponse = null;
    for (const name of offline.reverse()) {
      const cache = await caches.open(name);
      if (!await cache.match(new URL('./offline-ready', self.registration.scope).href)) continue;
      const hit = await cache.match(key, { ignoreVary: true });
      if (hit && !preparedResponse) preparedResponse = hit;
      // Vite asset filenames contain content hashes. Serve a verified prepared
      // module directly rather than attempting a network request during startup.
      if (hit && ['/assets/', '/models/', '/mediapipe/', '/ort/'].some(part => url.pathname.includes(part))) return hit;
    }
    try {
      const fresh = await fetch(event.request);
      if (fresh.ok) {
        const cache = await caches.open(RUNTIME_CACHE);
        await cache.put(key, fresh.clone()).catch(() => {});
      }
      return fresh;
    } catch {
      return preparedResponse || await caches.match(key, { ignoreVary: true }) || new Response('Ce fichier n’est pas encore prêt hors ligne. Reconnectez-vous et préparez les découvertes.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
  })());
});
