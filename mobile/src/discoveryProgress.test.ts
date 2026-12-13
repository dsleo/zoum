import { beforeEach, describe, expect, it } from "vitest";
import { DiscoveryProgress } from "./discoveryProgress.ts";

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length(): number { return this.map.size; }
  clear(): void { this.map.clear(); }
  getItem(key: string): string | null { return this.map.get(key) ?? null; }
  key(index: number): string | null { return [...this.map.keys()][index] ?? null; }
  removeItem(key: string): void { this.map.delete(key); }
  setItem(key: string, value: string): void { this.map.set(key, value); }
}

describe("DiscoveryProgress", () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, "localStorage", {
      value: new MemoryStorage(),
      configurable: true
    });
  });

  it("records first-time unlocks once and persists across instances", () => {
    const p1 = new DiscoveryProgress();
    expect(p1.isObjectDiscovered("refrigerator")).toBe(false);

    const first = p1.recordDiscovery("refrigerator", "refrigerator__warm_rear_panel");
    expect(first).toEqual({ isNewObject: true, isNewExperience: true });
    expect(p1.isObjectDiscovered("refrigerator")).toBe(true);
    expect(p1.totalDiscoveredObjects()).toBe(1);

    // Second discovery on same object unlocks new phenomenon but not new object
    const second = p1.recordDiscovery("refrigerator", "refrigerator__cold_air_sinking_bottom");
    expect(second).toEqual({ isNewObject: false, isNewExperience: true });

    // Persists across reload
    const p2 = new DiscoveryProgress();
    expect(p2.isObjectDiscovered("refrigerator")).toBe(true);
    expect(p2.isExperienceDiscovered("refrigerator__warm_rear_panel")).toBe(true);
    expect(p2.discoveredObjectCount(["refrigerator", "toaster", "sky"])).toBe(1);
  });
});
