import { describe, expect, it } from "vitest";
import {
  ATLAS_MISSIONS,
  computeMissionProgress,
  DEMO_KITCHEN_OBJECTS,
  missionById,
  missionTargetObjects
} from "./atlasMissions.ts";

describe("Themed Atlas discovery missions", () => {
  it("defines 3 cohesive themed missions covering all 10 Gold-Standard household objects", () => {
    expect(ATLAS_MISSIONS).toHaveLength(3);
    const covered = new Set(ATLAS_MISSIONS.flatMap((m) => m.objects));
    const gold10Objects = [
      "refrigerator",
      "microwave_oven",
      "pot_of_water",
      "glass_of_water",
      "drinking_straw",
      "toaster",
      "sink",
      "bar_magnet",
      "party_balloon",
      "sky"
    ];
    for (const obj of gold10Objects) {
      expect(covered.has(obj), `missing ${obj}`).toBe(true);
    }
  });

  it("computes live mission stamp progress and completion cleanly", () => {
    const kitchen = missionById("kitchen")!;
    const discovered = new Set(["refrigerator", "toaster"]);
    const p1 = computeMissionProgress(kitchen, (id) => discovered.has(id));
    expect(p1.unlocked).toBe(2);
    expect(p1.total).toBe(5);
    expect(p1.completed).toBe(false);

    const p2 = computeMissionProgress(kitchen, () => true);
    expect(p2.completed).toBe(true);
    expect(missionTargetObjects("kitchen").has("microwave_oven")).toBe(true);
    expect(missionTargetObjects(null).size).toBe(0);
    expect(DEMO_KITCHEN_OBJECTS.has("refrigerator")).toBe(true);
  });
});
