import type { Experience } from "../experiences.ts";
import type { ARCallout, MechanismNode } from "../types.ts";
import { resolveCalloutLabel } from "../vision/pipeline.ts";
import type { XRayHotspot, XRaySceneKind } from "./xrayCanvas.ts";
import hotspotConfig from "./xrayHotspots.json";

export interface HotspotSpec {
  coords: number[][];
  young: string[];
  older: string[];
}

/**
 * Single source of truth (backed by `xrayHotspots.json`, also read by `tools/generate_audio.py`)
 * for all 16 bespoke 60 FPS X-Ray hero scenes and mechanism-level fallbacks so all 45/45
 * experiences always display 3 clear, age-calibrated X-Ray hotspots.
 */
export const XRAY_HOTSPOT_STRINGS: Record<
  Exclude<XRaySceneKind, "generic">,
  HotspotSpec
> = hotspotConfig.hero as Record<Exclude<XRaySceneKind, "generic">, HotspotSpec>;

export const MECHANISM_FALLBACK_HOTSPOTS: Record<string, HotspotSpec> =
  hotspotConfig.mechanismFallbacks as Record<string, HotspotSpec>;

export function resolveXRaySceneKind(node: MechanismNode | null, exp: Experience | undefined): XRaySceneKind {
  if (!node || !exp) return "generic";

  // Check mechanism-specific & scientifically distinct scenes BEFORE broad object fallbacks!
  if (exp.object === "refrigerator" && exp.mechanism_id === "vapor_compression_cycle") return "refrigerator";
  if (exp.object === "microwave_oven" && exp.mechanism_id === "dielectric_heating") return "microwave";
  if (exp.object === "pot_of_water" || exp.object === "tea_kettle") return "pot_kettle";
  if (exp.object === "toaster") return "toaster";
  if (exp.object === "radiator") return "radiator";

  // Rainbow (`refraction_and_dispersion` on sky or glass_prism) uses dispersive prism optics, NEVER blue-sky Rayleigh
  if (exp.object === "glass_of_water" && exp.mechanism_id === "refraction_and_dispersion") return "water_refraction";
  if (exp.mechanism_id === "refraction_and_dispersion") return "prism_optics";

  // Wireless Qi charging is cool/gentle magnetic coupling WITHOUT heating metal (distinct from stovetop induction)
  if (exp.object === "wireless_charger") return "wireless_qi";
  if (exp.mechanism_id === "electromagnetic_induction") return "magnet_induction";

  if (exp.object === "sky") return "sky_rayleigh";
  if (exp.object === "metal_spoon" || exp.object === "cast_iron_pan") return "spoon_conduction";

  // Everyday household X-Ray scenes
  if (exp.object === "drinking_straw") return "straw_pressure";
  if (
    exp.object === "party_balloon" ||
    exp.object === "suction_cup" ||
    exp.object === "bicycle_pump" ||
    exp.object === "sports_ball" ||
    exp.object === "bicycle"
  ) {
    return "balloon_pressure";
  }
  if (exp.object === "bar_magnet" || exp.mechanism_id === "magnetism_basics") return "magnet_field";
  if (exp.object === "sink") return "sink_siphon";
  if (exp.object === "hair_dryer") return "hair_dryer_flow";

  return "generic";
}

export function resolveXRayBoostLabel(kind: XRaySceneKind): string {
  switch (kind) {
    case "refrigerator":
      return "Refroidir +";
    case "microwave":
    case "pot_kettle":
    case "radiator":
    case "spoon_conduction":
      return "Chauffer +";
    case "toaster":
      return "Griller +";
    case "water_refraction":
      return "Incliner +";
    case "prism_optics":
      return "Prisme +";
    case "magnet_induction":
      return "Puissance +";
    case "wireless_qi":
      return "Charger +";
    case "sky_rayleigh":
      return "Coucher +";
    case "straw_pressure":
      return "Aspirer +";
    case "balloon_pressure":
      return "Gonfler +";
    case "magnet_field":
      return "Aimanter +";
    case "sink_siphon":
      return "Couler +";
    case "hair_dryer_flow":
      return "Souffler +";
    default:
      return "Activer +";
  }
}

export function resolveXRayHotspots(
  node: MechanismNode | null,
  kind: XRaySceneKind,
  tierIndex: number,
  callouts: ARCallout[]
): XRayHotspot[] {
  if (!node) return [];
  const young = tierIndex <= 1;

  if (kind !== "generic") {
    const spec = XRAY_HOTSPOT_STRINGS[kind];
    const defaults = young ? spec.young : spec.older;
    return spec.coords.map(([nx, ny], i) => ({
      index: i,
      nx,
      ny,
      label: kind === "refrigerator" && callouts[i] ? resolveCalloutLabel(callouts[i], tierIndex) : defaults[i]
    }));
  }

  if (callouts.length > 0) {
    return callouts.map((c, i) => ({
      index: i,
      nx: c.position[0],
      ny: c.position[1],
      label: resolveCalloutLabel(c, tierIndex)
    }));
  }

  const mechFallback = MECHANISM_FALLBACK_HOTSPOTS[node.id];
  if (mechFallback) {
    const labels = young ? mechFallback.young : mechFallback.older;
    return mechFallback.coords.map(([nx, ny], i) => ({
      index: i,
      nx,
      ny,
      label: labels[i]
    }));
  }

  return [];
}

export function allXRayHotspotStrings(): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const collect = (spec: HotspotSpec) => {
    for (const text of [...spec.young, ...spec.older]) {
      if (!seen.has(text)) {
        seen.add(text);
        out.push(text);
      }
    }
  };
  for (const spec of Object.values(XRAY_HOTSPOT_STRINGS)) collect(spec);
  for (const spec of Object.values(MECHANISM_FALLBACK_HOTSPOTS)) collect(spec);
  return out;
}
