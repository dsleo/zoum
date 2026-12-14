import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { cleanTextForSpeech } from "../speech.ts";
import { allXRayHotspotStrings, resolveXRayBoostLabel, resolveXRaySceneKind } from "./xrayCatalog.ts";
import type { Experience } from "../experiences.ts";
import type { MechanismNode } from "../types.ts";

describe("X-Ray Catalog & Audio Manifest Parity", () => {
  it("maps every hero X-Ray hotspot caption to a pre-rendered neural French MP3 clip", () => {
    const manifestPath = resolve(process.cwd(), "public/audio/manifest.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf-8")) as {
      clips: Record<string, string>;
    };
    const allHotspots = allXRayHotspotStrings();
    expect(allHotspots.length).toBe(54);
    const missing = allHotspots.filter((text) => !manifest.clips[cleanTextForSpeech(text)]);
    expect(missing).toEqual([]);
  });

  it("maps flagship objects cleanly to bespoke 60 FPS hero X-Ray scene kinds and French boost labels", () => {
    const fakeNode = { id: "m" } as MechanismNode;
    const mk = (object: string, mechanism_id: string) => ({ object, mechanism_id } as Experience);

    expect(resolveXRaySceneKind(fakeNode, mk("refrigerator", "vapor_compression_cycle"))).toBe("refrigerator");
    expect(resolveXRayBoostLabel("refrigerator")).toBe("Refroidir +");
    expect(resolveXRaySceneKind(fakeNode, mk("pot_of_water", "convection_and_buoyancy"))).toBe("pot_kettle");
    expect(resolveXRaySceneKind(fakeNode, mk("sky", "rayleigh_scattering"))).toBe("sky_rayleigh");
    expect(resolveXRayBoostLabel("sky_rayleigh")).toBe("Coucher +");
    expect(resolveXRaySceneKind(fakeNode, mk("glass_of_water", "refraction_and_dispersion"))).toBe("water_refraction");
    expect(resolveXRaySceneKind(fakeNode, mk("drinking_straw", "atmospheric_pressure"))).toBe("generic");
  });
});
