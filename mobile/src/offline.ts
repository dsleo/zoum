interface OfflineManifest { revision: string; assets: Array<{ url: string; bytes: number; sha256: string }> }

export async function prepareOffline(status: HTMLElement, button: HTMLButtonElement): Promise<void> {
  button.disabled = true;
  try {
    if (!('serviceWorker' in navigator) || !('caches' in window)) throw new Error('Ce navigateur ne permet pas la préparation hors ligne.');
    const response = await fetch('./offline-manifest.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('La préparation hors ligne est disponible dans la version construite de l’application.');
    const manifest = await response.json() as OfflineManifest;
    await navigator.serviceWorker.register('./sw.js');
    await navigator.serviceWorker.ready;
    const cache = await caches.open(`atlas-offline-${manifest.revision}`);
    // Publish completeness last. An interrupted or quota-limited preparation never reports success.
    await cache.delete(new URL('./offline-ready', location.href).href);
    for (let i = 0; i < manifest.assets.length; i++) {
      const item = manifest.assets[i];
      status.textContent = `Préparation ${i + 1}/${manifest.assets.length} · ${Math.ceil(manifest.assets.reduce((n, a) => n + a.bytes, 0) / 1e6)} Mo maximum`;
      const url = new URL(item.url, location.href).href;
      const existing = await cache.match(url);
      if (existing) {
        const existingHash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await existing.arrayBuffer()))].map(x => x.toString(16).padStart(2, '0')).join('');
        if (existingHash === item.sha256) continue;
        await cache.delete(url);
      }
      const asset = await fetch(url, { signal: AbortSignal.timeout(120000) });
      if (!asset.ok) throw new Error('Un fichier manque. Reconnectez-vous puis reprenez la préparation.');
      const bytes = await asset.arrayBuffer();
      const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(x => x.toString(16).padStart(2, '0')).join('');
      if (hash !== item.sha256) throw new Error('Une nouvelle version est disponible. Relancez la préparation pour obtenir les fichiers cohérents.');
      const headers = new Headers(asset.headers);
      headers.delete('content-encoding'); headers.delete('content-length'); headers.delete('vary');
      await cache.put(url, new Response(bytes, { headers }));
    }
    await cache.put(new URL('./offline-ready', location.href).href, new Response(manifest.revision));
    status.textContent = 'Toutes les découvertes et les scans sont prêts hors ligne. La lecture audio dépend des voix locales installées.';
    button.textContent = 'Vérifier la préparation hors ligne';
    for (const name of await caches.keys()) if (name.startsWith('atlas-offline-') && name !== `atlas-offline-${manifest.revision}`) await caches.delete(name);
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : 'Préparation interrompue. Libérez de l’espace ou reconnectez-vous, puis réessayez.';
    button.textContent = 'Reprendre la préparation hors ligne';
  } finally { button.disabled = false; }
}
