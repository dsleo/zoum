const PROGRESS_STORAGE_KEY = "mechanism_atlas_discovered_v1";

export interface DiscoveryProgressData {
  objects: string[];
  experiences: string[];
}

export class DiscoveryProgress {
  private discoveredObjects: Set<string>;
  private discoveredExperiences: Set<string>;

  constructor() {
    const loaded = this.load();
    this.discoveredObjects = new Set(loaded.objects);
    this.discoveredExperiences = new Set(loaded.experiences);
  }

  private load(): DiscoveryProgressData {
    try {
      const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
      if (!raw) return { objects: [], experiences: [] };
      const parsed = JSON.parse(raw) as Partial<DiscoveryProgressData>;
      return {
        objects: Array.isArray(parsed.objects) ? parsed.objects.filter((s): s is string => typeof s === "string") : [],
        experiences: Array.isArray(parsed.experiences) ? parsed.experiences.filter((s): s is string => typeof s === "string") : []
      };
    } catch {
      return { objects: [], experiences: [] };
    }
  }

  private save(): void {
    try {
      const payload: DiscoveryProgressData = {
        objects: [...this.discoveredObjects],
        experiences: [...this.discoveredExperiences]
      };
      localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore private mode storage errors
    }
  }

  public isObjectDiscovered(objectId: string): boolean {
    return this.discoveredObjects.has(objectId);
  }

  public isExperienceDiscovered(experienceId: string): boolean {
    return this.discoveredExperiences.has(experienceId);
  }

  /**
   * Records a newly discovered object & experience.
   * Returns `{ isNewObject, isNewExperience }` so the UI can celebrate first-time unlocks.
   */
  public recordDiscovery(
    objectId: string | null,
    experienceId: string | null
  ): { isNewObject: boolean; isNewExperience: boolean } {
    let isNewObject = false;
    let isNewExperience = false;
    if (objectId && !this.discoveredObjects.has(objectId)) {
      this.discoveredObjects.add(objectId);
      isNewObject = true;
    }
    if (experienceId && !this.discoveredExperiences.has(experienceId)) {
      this.discoveredExperiences.add(experienceId);
      isNewExperience = true;
    }
    if (isNewObject || isNewExperience) {
      this.save();
    }
    return { isNewObject, isNewExperience };
  }

  public discoveredObjectCount(eligibleObjectIds: Iterable<string>): number {
    let count = 0;
    for (const id of eligibleObjectIds) {
      if (this.discoveredObjects.has(id)) count += 1;
    }
    return count;
  }

  public totalDiscoveredObjects(): number {
    return this.discoveredObjects.size;
  }
}
