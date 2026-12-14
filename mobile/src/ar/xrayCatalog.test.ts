import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { cleanTextForSpeech } from "../speech.ts";
import {
  allXRayHotspotStrings,
  resolveXRayBoostLabel,
  resolveXRayHotspots,
  resolveXRaySceneKind
} from "./xrayCatalog.ts";
import type { Experience } from "../experiences.ts";
import type { MechanismNode } from "../types.ts";

describe("X-Ray Catalog & Audio Manifest Parity", () => {
  it("maps every hero X-Ray hotspot caption to a pre-rendered neural French MP3 clip", () => {
    const manifestPath = resolve(process.cwd(), "public/audio/manifest.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf-8")) as {
      clips: Record<string, string>;
    };
    const allHotspots = allXRayHotspotStrings();
    expect(allHotspots.length).toBeGreaterThanOrEqual(54);
    const missing = allHotspots.filter((text) => !manifest.clips[cleanTextForSpeech(text)]);
    expect(missing).toEqual([]);
  });

  it("maps all flagship & everyday objects cleanly without scientific mismatches", () => {
    const fakeNode = { id: "m" } as MechanismNode;
    const mk = (object: string, mechanism_id: string) => ({ object, mechanism_id } as Experience);

    // Core hero scenes
    expect(resolveXRaySceneKind(fakeNode, mk("refrigerator", "vapor_compression_cycle"))).toBe("refrigerator");
    expect(resolveXRayBoostLabel("refrigerator")).toBe("Refroidir +");
    expect(resolveXRaySceneKind(fakeNode, mk("pot_of_water", "convection_and_buoyancy"))).toBe("pot_kettle");
    expect(resolveXRaySceneKind(fakeNode, mk("sky", "rayleigh_scattering"))).toBe("sky_rayleigh");
    expect(resolveXRayBoostLabel("sky_rayleigh")).toBe("Coucher +");
    expect(resolveXRaySceneKind(fakeNode, mk("glass_of_water", "refraction_and_dispersion"))).toBe("water_refraction");

    // Fixed scientific mismatches
    expect(resolveXRaySceneKind(fakeNode, mk("sky", "refraction_and_dispersion"))).toBe("prism_optics");
    expect(resolveXRaySceneKind(fakeNode, mk("wireless_charger", "electromagnetic_induction"))).toBe("wireless_qi");
    expect(resolveXRayBoostLabel("wireless_qi")).toBe("Charger +");
    expect(resolveXRaySceneKind(fakeNode, mk("induction_cooktop", "electromagnetic_induction"))).toBe("magnet_induction");

    // New everyday bespoke X-Ray scenes
    expect(resolveXRaySceneKind(fakeNode, mk("drinking_straw", "atmospheric_pressure"))).toBe("straw_pressure");
    expect(resolveXRaySceneKind(fakeNode, mk("party_balloon", "air_is_matter"))).toBe("balloon_pressure");
    expect(resolveXRaySceneKind(fakeNode, mk("bar_magnet", "magnetism_basics"))).toBe("magnet_field");
    expect(resolveXRaySceneKind(fakeNode, mk("sink", "atmospheric_pressure"))).toBe("sink_siphon");
    expect(resolveXRaySceneKind(fakeNode, mk("hair_dryer", "joule_heating_radiation"))).toBe("hair_dryer_flow");
  });

  it("provides >= 3 non-empty hotspots for every single one of the 45 experiences", () => {
    const expPath = resolve(process.cwd(), "public/edge-bundle/experiences.fr.json");
    const { experiences } = JSON.parse(readFileSync(expPath, "utf-8")) as { experiences: Experience[] };
    expect(experiences.length).toBeGreaterThanOrEqual(45);

    for (const exp of experiences) {
      const node = { id: exp.mechanism_id } as MechanismNode;
      const kind = resolveXRaySceneKind(node, exp);
      for (const tierIndex of [0, 3]) {
        const hotspots = resolveXRayHotspots(node, kind, tierIndex, []);
        expect(hotspots.length, `${exp.id} tier=${tierIndex}`).toBeGreaterThanOrEqual(3);
        for (const hs of hotspots) {
          expect(hs.label.trim().length, `${exp.id} empty hotspot`).toBeGreaterThan(8);
        }
      }
    }
  });
});
