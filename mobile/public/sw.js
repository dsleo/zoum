const RUNTIME_CACHE = 'atlas-runtime-v2';

const isContentHashed = pathname =>
  pathname.includes('/assets/') || /\/audio\/[a-f0-9]{12}\.mp3$/i.test(pathname);

async function maybeSliceRange(response, request) {
  const rangeHeader = request.headers.get('range');
  if (!rangeHeader || response.status !== 200) return response;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match || (match[1] === '' && match[2] === '')) return response;
  const buf = await response.arrayBuffer();
  const total = buf.byteLength;
  let start;
  let end;
  if (match[1] === '') {
    const suffix = Number(match[2]);
    if (suffix <= 0) {
      return new Response(null, {
        status: 416,
        headers: { 'Content-Range': `bytes */${total}`, 'Accept-Ranges': 'bytes' }
      });
    }
    start = Math.max(0, total - suffix);
    end = total - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === '' ? total - 1 : Math.min(Number(match[2]), total - 1);
  }
  if (total === 0 || Number.isNaN(start) || Number.isNaN(end) || start < 0 || start >= total || start > end) {
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': `bytes */${total}`, 'Accept-Ranges': 'bytes' }
    });
  }
  const chunk = buf.slice(start, end + 1);
  const headers = new Headers(response.headers);
  headers.delete('content-encoding');
  headers.set('content-range', `bytes ${start}-${end}/${total}`);
  headers.set('content-length', String(chunk.byteLength));
  headers.set('accept-ranges', 'bytes');
  return new Response(chunk, { status: 206, statusText: 'Partial Content', headers });
}

self.addEventListener('install', () => { self.skipWaiting(); });

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('atlas-runtime-') && name !== RUNTIME_CACHE) {
        await caches.delete(name);
      }
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const url = new URL(event.request.url);
    const isNavigate = event.request.mode === 'navigate';
    if (isNavigate) url.search = '';
    const cacheKey = url.href;
    const scopeUrl = new URL('./', self.registration.scope).href;
    const navFallbackKey = isNavigate && url.pathname.endsWith('/index.html') ? scopeUrl : null;
    const contentHashed = isContentHashed(url.pathname);
    const offline = (await caches.keys()).filter(name => name.startsWith('atlas-offline-'));
    let preparedResponse = null;
    for (const name of offline.reverse()) {
      const cache = await caches.open(name);
      if (!await cache.match(new URL('./offline-ready', self.registration.scope).href)) continue;
      const hit = await cache.match(cacheKey, { ignoreVary: true })
        || (navFallbackKey ? await cache.match(navFallbackKey, { ignoreVary: true }) : null);
      if (hit && !preparedResponse) preparedResponse = hit;
      // Only genuinely content-hashed Vite bundles and hashed MP3 clips are served cache-first.
      // Unhashed /models/, /mediapipe/, /ort/ stay network-first with prepared offline fallback.
      if (hit && contentHashed) return maybeSliceRange(hit, event.request);
    }
    try {
      const fresh = await fetch(event.request);
      if (fresh.status === 200) {
        const cache = await caches.open(RUNTIME_CACHE);
        await cache.put(cacheKey, fresh.clone()).catch(() => {});
      }
      return fresh;
    } catch {
      const fallback = preparedResponse
        || await caches.match(cacheKey, { ignoreVary: true })
        || (navFallbackKey ? await caches.match(navFallbackKey, { ignoreVary: true }) : null);
      if (fallback) return maybeSliceRange(fallback, event.request);
      return new Response('Ce fichier n’est pas encore prêt hors ligne. Reconnectez-vous et préparez les découvertes.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
  })());
});
