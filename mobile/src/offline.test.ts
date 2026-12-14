import { afterEach, describe, expect, it } from "vitest";
import { getOfflineCachePrefix, getOfflineScopeSlug, isOfflinePackReady } from "./offline.ts";

class MemoryCache {
  private entries = new Map<string, Response>();

  async match(request: RequestInfo | URL): Promise<Response | undefined> {
    const key = typeof request === "string" ? request : request instanceof URL ? request.href : request.url;
    const hit = this.entries.get(key);
    return hit ? hit.clone() : undefined;
  }

  async put(request: RequestInfo | URL, response: Response): Promise<void> {
    const key = typeof request === "string" ? request : request instanceof URL ? request.href : request.url;
    this.entries.set(key, response.clone());
  }
}

class MemoryCacheStorage {
  private stores = new Map<string, MemoryCache>();

  async keys(): Promise<string[]> {
    return [...this.stores.keys()];
  }

  async open(name: string): Promise<MemoryCache> {
    let store = this.stores.get(name);
    if (!store) {
      store = new MemoryCache();
      this.stores.set(name, store);
    }
    return store;
  }

  async delete(name: string): Promise<boolean> {
    return this.stores.delete(name);
  }
}

const originalCachesDescriptor = Object.getOwnPropertyDescriptor(globalThis, "caches");
const originalLocationDescriptor = Object.getOwnPropertyDescriptor(globalThis, "location");

afterEach(() => {
  if (originalCachesDescriptor) {
    Object.defineProperty(globalThis, "caches", originalCachesDescriptor);
  } else {
    delete (globalThis as Record<string, unknown>).caches;
  }
  if (originalLocationDescriptor) {
    Object.defineProperty(globalThis, "location", originalLocationDescriptor);
  } else {
    delete (globalThis as Record<string, unknown>).location;
  }
});

describe("getOfflineScopeSlug", () => {
  it("normalizes GitHub Pages subpath scopes cleanly", () => {
    expect(getOfflineScopeSlug("https://dsleo.github.io/laser/")).toBe("laser");
    expect(getOfflineScopeSlug("https://dsleo.github.io/laser/index.html")).toBe("laser");
    expect(getOfflineScopeSlug("https://dsleo.github.io/team_a/zoum.app/index.html")).toBe("team-a-zoum-app");
  });

  it("falls back to root for origin-root deployments", () => {
    expect(getOfflineScopeSlug("http://127.0.0.1:4173/")).toBe("root");
    expect(getOfflineScopeSlug("http://127.0.0.1:4173/index.html")).toBe("root");
  });

  it("builds subpath-scoped cache prefixes that isolate sibling repos", () => {
    expect(getOfflineCachePrefix("https://dsleo.github.io/laser/")).toBe("zoum-offline-laser-");
    expect(getOfflineCachePrefix("https://dsleo.github.io/other-app/")).toBe("zoum-offline-other-app-");
  });
});

describe("isOfflinePackReady", () => {
  it("returns not ready safely when CacheStorage is unavailable", async () => {
    delete (globalThis as Record<string, unknown>).caches;
    const status = await isOfflinePackReady("https://dsleo.github.io/laser/");
    expect(status).toEqual({ ready: false, revision: null });
  });

  it("ignores sibling scopes and incomplete offline caches without offline-ready marker", async () => {
    const storage = new MemoryCacheStorage();
    const sibling = await storage.open("zoum-offline-other-app-rev999");
    await sibling.put("https://dsleo.github.io/other-app/offline-ready", new Response("rev999"));
    await storage.open("zoum-offline-laser-partial123");

    Object.defineProperty(globalThis, "caches", { value: storage, configurable: true });
    Object.defineProperty(globalThis, "location", {
      value: { href: "https://dsleo.github.io/laser/index.html" },
      configurable: true
    });

    const status = await isOfflinePackReady();
    expect(status).toEqual({ ready: false, revision: null });
  });

  it("detects a ready scoped offline pack and returns its latest revision", async () => {
    const storage = new MemoryCacheStorage();
    const older = await storage.open("zoum-offline-laser-abc111");
    await older.put("https://dsleo.github.io/laser/offline-ready", new Response("abc111"));

    const latest = await storage.open("zoum-offline-laser-def222");
    await latest.put("https://dsleo.github.io/laser/offline-ready", new Response("def222"));

    Object.defineProperty(globalThis, "caches", { value: storage, configurable: true });
    Object.defineProperty(globalThis, "location", {
      value: { href: "https://dsleo.github.io/laser/index.html" },
      configurable: true
    });

    const status = await isOfflinePackReady();
    expect(status).toEqual({ ready: true, revision: "def222" });
  });
});
