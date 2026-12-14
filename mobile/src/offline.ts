interface OfflineManifest { revision: string; assets: Array<{ url: string; bytes: number; sha256: string }> }

export function getOfflineScopeSlug(baseUrl: string = globalThis.location?.href ?? 'https://localhost/'): string {
  return new URL('./', baseUrl).pathname.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'root';
}

export function getOfflineCachePrefix(baseUrl?: string): string {
  return `zoum-offline-${getOfflineScopeSlug(baseUrl)}-`;
}

export async function isOfflinePackReady(
  baseUrl: string = globalThis.location?.href ?? 'https://localhost/'
): Promise<{ ready: boolean; revision: string | null }> {
  const cacheStorage = globalThis.caches;
  if (!cacheStorage) {
    return { ready: false, revision: null };
  }
  try {
    const prefix = getOfflineCachePrefix(baseUrl);
    const readyKey = new URL('./offline-ready', baseUrl).href;
    const names = (await cacheStorage.keys()).filter(name => name.startsWith(prefix)).reverse();
    for (const name of names) {
      const cache = await cacheStorage.open(name);
      const marker = await cache.match(readyKey);
      if (marker) {
        const markerRevision = (await marker.text()).trim();
        const revision = markerRevision || name.slice(prefix.length) || null;
        return { ready: true, revision };
      }
    }
    return { ready: false, revision: null };
  } catch {
    return { ready: false, revision: null };
  }
}

export async function prepareOffline(status: HTMLElement, button: HTMLButtonElement): Promise<void> {
  button.disabled = true;
  try {
    if (!('serviceWorker' in navigator) || !globalThis.caches) {
      throw new Error('Ce navigateur ne permet pas la préparation hors ligne sur ton appareil.');
    }
    if (!globalThis.crypto?.subtle) {
      throw new Error('Le mode hors ligne nécessite une connexion HTTPS sécurisée.');
    }
    const response = await fetch('./offline-manifest.json', { cache: 'no-store' });
    if (!response.ok) {
      throw new Error('La préparation hors ligne est disponible dans la version construite de l’application.');
    }
    const manifest = await response.json() as OfflineManifest;
    await navigator.serviceWorker.register('./sw.js');
    await navigator.serviceWorker.ready;
    const prefix = getOfflineCachePrefix(location.href);
    const cacheName = `${prefix}${manifest.revision}`;
    const cache = await caches.open(cacheName);
    // Publish completeness last. An interrupted or quota-limited preparation never reports success.
    await cache.delete(new URL('./offline-ready', location.href).href);
    const totalMb = Math.ceil(manifest.assets.reduce((n, a) => n + a.bytes, 0) / 1e6);
    let completed = 0;

    const cacheAsset = async (item: OfflineManifest['assets'][number]): Promise<void> => {
      const url = new URL(item.url, location.href).href;
      const existing = await cache.match(url);
      if (existing) {
        const existingHash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await existing.arrayBuffer()))].map(x => x.toString(16).padStart(2, '0')).join('');
        if (existingHash === item.sha256) {
          completed++;
          status.textContent = `Préparation ${completed}/${manifest.assets.length} · ${totalMb} Mo maximum`;
          return;
        }
        await cache.delete(url);
      }
      // Bust GitHub Pages max-age=600 HTTP cache so fresh deploys never fail SHA-256 verification.
      const asset = await fetch(url, { cache: 'reload', signal: AbortSignal.timeout(120000) });
      if (!asset.ok) throw new Error('Un fichier manque. Connecte-toi puis reprends la préparation.');
      const buf = await asset.arrayBuffer();
      const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(x => x.toString(16).padStart(2, '0')).join('');
      if (hash !== item.sha256) {
        throw new Error('Une nouvelle version est disponible. Réessaie la préparation pour enregistrer les fichiers à jour.');
      }
      const headers = new Headers(asset.headers);
      headers.delete('content-encoding');
      headers.delete('vary');
      headers.set('content-length', String(buf.byteLength));
      headers.set('accept-ranges', 'bytes');
      await cache.put(url, new Response(buf, { status: 200, headers }));
      completed++;
      status.textContent = `Préparation ${completed}/${manifest.assets.length} · ${totalMb} Mo maximum`;
    };

    const runQueue = async (items: OfflineManifest['assets'], maxConcurrency: number): Promise<void> => {
      let nextIdx = 0;
      const workerCount = Math.min(maxConcurrency, items.length);
      const worker = async () => {
        while (nextIdx < items.length) {
          const item = items[nextIdx++];
          await cacheAsset(item);
        }
      };
      await Promise.all(Array.from({ length: workerCount }, () => worker()));
    };

    const isLargeAsset = (a: OfflineManifest['assets'][number]) =>
      a.bytes > 2_000_000 || ['/models/', '/mediapipe/', '/ort/'].some(part => a.url.includes(part));
    const smallAssets = manifest.assets.filter(a => !isLargeAsset(a));
    const largeAssets = manifest.assets.filter(isLargeAsset);

    // Fetch small assets (audio, SVGs, JSON, bundles) concurrently, then large ML/WASM
    // binaries one at a time to avoid iOS Safari Jetsam memory spikes.
    await runQueue(smallAssets, 8);
    await runQueue(largeAssets, 1);

    await cache.put(new URL('./offline-ready', location.href).href, new Response(manifest.revision));
    status.textContent = 'Toutes les découvertes, les voix et les scans sont prêts hors ligne sur ton appareil.';
    button.textContent = 'Vérifier la préparation hors ligne';
    for (const name of await caches.keys()) {
      if ((name.startsWith(prefix) && name !== cacheName) || name.startsWith('atlas-offline-')) {
        await caches.delete(name);
      }
    }
  } catch (error) {
    status.textContent = error instanceof Error
      ? error.message
      : 'Préparation interrompue. Libère un peu d’espace sur ton appareil ou connecte-toi, puis réessaie.';
    button.textContent = 'Reprendre la préparation hors ligne';
  } finally {
    button.disabled = false;
  }
}
