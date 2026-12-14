const LEGACY_RUNTIME_PREFIX = 'atlas-runtime-';
const LEGACY_OFFLINE_PREFIX = 'atlas-offline-';
const RUNTIME_VERSION = 'v3';

function getScopeUrl() {
  return new URL('./', self.registration?.scope || self.location.href).href;
}

function getScopeSlug(scopeUrl = getScopeUrl()) {
  return new URL('./', scopeUrl).pathname
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '') || 'root';
}

function getCacheConfig() {
  const scopeUrl = getScopeUrl();
  const slug = getScopeSlug(scopeUrl);
  return {
    scopeUrl,
    slug,
    runtimePrefix: `zoum-runtime-${slug}-`,
    runtimeCacheName: `zoum-runtime-${slug}-${RUNTIME_VERSION}`,
    offlinePrefix: `zoum-offline-${slug}-`
  };
}

function extractAssetUrls(html, scopeUrl) {
  const urls = new Set();
  const re = /(?:src|href)=["']([^"']*assets\/[^"'?#]+)["']/gi;
  let match;
  while ((match = re.exec(html)) !== null) {
    try {
      urls.add(new URL(match[1], scopeUrl).href);
    } catch {
      // Ignore malformed URLs in HTML
    }
  }
  return urls;
}

function getAssetStem(urlString) {
  try {
    const pathname = new URL(urlString).pathname;
    const idx = pathname.lastIndexOf('/assets/');
    if (idx === -1) return null;
    const filename = pathname.slice(idx + '/assets/'.length);
    const match = /^(.+)-[A-Za-z0-9_-]{6,}(\.[a-z0-9]+)$/i.exec(filename);
    return match ? `${match[1]}${match[2]}` : null;
  } catch {
    return null;
  }
}

async function pruneSupersededAssets(cache, htmlResponse, scopeUrl) {
  const html = await htmlResponse.text();
  const activeEntryUrls = extractAssetUrls(html, scopeUrl);
  if (activeEntryUrls.size === 0) return;

  const keys = await cache.keys();
  const cachedUrls = new Set(keys.map(req => req.url));
  const entryChanged = [...activeEntryUrls].some(u => !cachedUrls.has(u));
  const activeStems = new Set([...activeEntryUrls].map(getAssetStem).filter(Boolean));

  for (const req of keys) {
    let pathname = '';
    try {
      pathname = new URL(req.url).pathname;
    } catch {
      continue;
    }
    if (!pathname.includes('/assets/')) continue;
    if (activeEntryUrls.has(req.url)) continue;
    if (entryChanged) {
      await cache.delete(req);
    } else {
      const stem = getAssetStem(req.url);
      if (stem && activeStems.has(stem)) {
        await cache.delete(req);
      }
    }
  }
}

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
    const { scopeUrl, runtimePrefix, runtimeCacheName, offlinePrefix } = getCacheConfig();
    const readyKey = new URL('./offline-ready', scopeUrl).href;
    const names = await caches.keys();

    let hasReadyScopedOffline = false;
    for (const name of names) {
      if (!name.startsWith(offlinePrefix)) continue;
      const cache = await caches.open(name);
      if (await cache.match(readyKey)) {
        hasReadyScopedOffline = true;
        break;
      }
    }

    for (const name of names) {
      const isOldScopedRuntime = name.startsWith(runtimePrefix) && name !== runtimeCacheName;
      const isLegacyRuntime = name.startsWith(LEGACY_RUNTIME_PREFIX);
      // Keep legacy atlas-offline-* packs until a scoped zoum-offline-* pack is ready.
      const isSupersededLegacyOffline = hasReadyScopedOffline && name.startsWith(LEGACY_OFFLINE_PREFIX);
      if (isOldScopedRuntime || isLegacyRuntime || isSupersededLegacyOffline) {
        await caches.delete(name);
      }
    }

    const runtime = await caches.open(runtimeCacheName);
    const cachedHtml = await runtime.match(scopeUrl, { ignoreVary: true });
    if (cachedHtml) {
      await pruneSupersededAssets(runtime, cachedHtml.clone(), scopeUrl).catch(() => {});
    }

    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const reqUrl = new URL(event.request.url);
  const { scopeUrl, runtimeCacheName, offlinePrefix } = getCacheConfig();
  if (
    event.request.method !== 'GET' ||
    reqUrl.origin !== self.location.origin ||
    !reqUrl.href.startsWith(scopeUrl)
  ) {
    return;
  }

  event.respondWith((async () => {
    const url = new URL(event.request.url);
    const isNavigate = event.request.mode === 'navigate';
    if (isNavigate) url.search = '';
    const cacheKey = url.href;
    const navFallbackKey = isNavigate && url.pathname.endsWith('/index.html') ? scopeUrl : null;
    const readyKey = new URL('./offline-ready', scopeUrl).href;

    const isManifestOrSw =
      url.pathname.endsWith('/offline-manifest.json') || url.pathname.endsWith('/sw.js');
    const bypassCacheFirst =
      isManifestOrSw ||
      event.request.cache === 'reload' ||
      event.request.cache === 'no-store';

    // Check active verified offline packs (scoped first, then legacy atlas-offline-*).
    const allCacheNames = await caches.keys();
    const offlineCandidates = [
      ...allCacheNames.filter(name => name.startsWith(offlinePrefix)).reverse(),
      ...allCacheNames.filter(name => name.startsWith(LEGACY_OFFLINE_PREFIX)).reverse()
    ];

    let preparedResponse = null;
    for (const name of offlineCandidates) {
      const cache = await caches.open(name);
      if (!await cache.match(readyKey)) continue;
      const hit = await cache.match(cacheKey, { ignoreVary: true })
        || (navFallbackKey ? await cache.match(navFallbackKey, { ignoreVary: true }) : null);
      if (hit) {
        preparedResponse = hit;
        // Serve verified offline pack CACHE-FIRST so ML models, WASM, audio, JSON & SVGs
        // load instantaneously offline and on slow cellular networks.
        if (!bypassCacheFirst) {
          return maybeSliceRange(hit, event.request);
        }
        break;
      }
    }

    try {
      const fresh = await fetch(event.request);
      if (
        fresh.status === 200 &&
        !isManifestOrSw &&
        event.request.cache !== 'no-store' &&
        event.request.cache !== 'reload'
      ) {
        const runtime = await caches.open(runtimeCacheName);
        await runtime.put(cacheKey, fresh.clone()).catch(() => {});
        const contentType = fresh.headers.get('content-type') || '';
        if (isNavigate || contentType.includes('text/html')) {
          event.waitUntil(pruneSupersededAssets(runtime, fresh.clone(), scopeUrl).catch(() => {}));
        }
      }
      return fresh;
    } catch {
      if (!isNavigate && bypassCacheFirst) {
        return new Response('Hors ligne : impossible de télécharger ce fichier. Connecte-toi puis réessaie.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }
      const runtime = await caches.open(runtimeCacheName);
      const fallback = preparedResponse
        || await runtime.match(cacheKey, { ignoreVary: true })
        || (navFallbackKey ? await runtime.match(navFallbackKey, { ignoreVary: true }) : null);
      if (fallback) return maybeSliceRange(fallback, event.request);
      return new Response('Hors ligne : ce fichier n’est pas encore enregistré. Connecte-toi et prépare le mode hors ligne.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
  })());
});
