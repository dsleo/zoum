export async function fetchJson<T>(path: string): Promise<T> {
  const response = await fetch(path, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`Chargement impossible (${response.status}). Vérifie ta connexion puis réessaie.`);
  return response.json() as Promise<T>;
}

export async function fetchBytes(path: string): Promise<ArrayBuffer> {
  const response = await fetch(path, { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error('Le scan doit être téléchargé. Vérifie ta connexion puis réessaie.');
  return response.arrayBuffer();
}
