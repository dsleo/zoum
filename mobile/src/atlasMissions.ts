export interface AtlasMission {
  id: string;
  title: string;
  shortTitle: string;
  primaryDomain: string;
  objects: readonly string[];
  accent: "copper" | "teal" | "cobalt";
}

export const ATLAS_MISSIONS: readonly AtlasMission[] = [
  {
    id: "kitchen",
    title: "Mission Cuisine",
    shortTitle: "Cuisine",
    primaryDomain: "heat_and_matter",
    objects: ["refrigerator", "microwave_oven", "pot_of_water", "toaster", "glass_of_water"],
    accent: "copper"
  },
  {
    id: "air",
    title: "Mission Air invisible",
    shortTitle: "Air invisible",
    primaryDomain: "fluids_and_pressure",
    objects: ["drinking_straw", "party_balloon", "sink", "bicycle_pump"],
    accent: "teal"
  },
  {
    id: "light_magnet",
    title: "Mission Lumière & Aimants",
    shortTitle: "Lumière & Aimants",
    primaryDomain: "light_and_optics",
    objects: ["sky", "bar_magnet", "glass_prism", "hair_dryer"],
    accent: "cobalt"
  }
];

export const DEMO_KITCHEN_OBJECTS = new Set<string>([
  "refrigerator",
  "microwave_oven",
  "pot_of_water",
  "glass_of_water",
  "metal_spoon",
  "sky"
]);

export interface MissionProgress {
  mission: AtlasMission;
  unlocked: number;
  total: number;
  completed: boolean;
}

export function computeMissionProgress(
  mission: AtlasMission,
  isObjectDiscovered: (objectId: string) => boolean
): MissionProgress {
  let unlocked = 0;
  for (const objId of mission.objects) {
    if (isObjectDiscovered(objId)) unlocked += 1;
  }
  const total = mission.objects.length;
  return {
    mission,
    unlocked,
    total,
    completed: total > 0 && unlocked >= total
  };
}

export function missionById(id: string | null | undefined): AtlasMission | null {
  if (!id) return null;
  return ATLAS_MISSIONS.find((m) => m.id === id) ?? null;
}

export function missionTargetObjects(missionId: string | null | undefined): Set<string> {
  const mission = missionById(missionId);
  return new Set(mission ? mission.objects : []);
}
