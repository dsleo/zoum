import type { Experience } from "../experiences.ts";
import type { ARCallout, MechanismNode } from "../types.ts";
import { resolveCalloutLabel } from "../vision/pipeline.ts";
import type { XRayHotspot, XRaySceneKind } from "./xrayCanvas.ts";

/**
 * Single source of truth for all 9 procedural 60 FPS X-Ray hero scenes,
 * their French boost CTA labels, and their age-calibrated hotspot captions.
 */
export const XRAY_HOTSPOT_STRINGS: Record<
  Exclude<XRaySceneKind, "generic">,
  { coords: Array<[number, number]>; young: [string, string, string]; older: [string, string, string] }
> = {
  refrigerator: {
    // True thermodynamic cycle order: 1. Evaporator (inside) -> 2. Compressor (bottom pump) -> 3. Condenser (rear grille)
    coords: [
      [0.48, 0.34],
      [0.70, 0.81],
      [0.86, 0.42]
    ],
    young: [
      "Prend la chaleur des aliments",
      "La pompe pousse la chaleur vers dehors",
      "Rejette la chaleur dans la pièce"
    ],
    older: [
      "Évaporateur : le liquide devient gaz et prend la chaleur",
      "Compresseur : pompe qui serre le gaz pour le faire chauffer",
      "Condenseur : le gaz redevient liquide et libère la chaleur"
    ]
  },
  microwave: {
    coords: [
      [0.86, 0.46],
      [0.50, 0.52],
      [0.50, 0.78]
    ],
    young: [
      "Envoie des micro-ondes invisibles",
      "Les molécules d’eau s’agitent très vite",
      "L’eau chauffe vite, l’assiette peut aussi chauffer !"
    ],
    older: [
      "Le magnétron émet des ondes à 2,45 GHz",
      "Les dipôles d’eau oscillent et dissipent de l’énergie",
      "L’eau absorbe mieux l’énergie, puis chauffe le récipient"
    ]
  },
  pot_kettle: {
    coords: [
      [0.50, 0.87],
      [0.27, 0.54],
      [0.52, 0.20]
    ],
    young: [
      "Le feu chauffe le fond de la casserole",
      "L’eau chaude monte, l’eau froide redescend",
      "Les bulles de vapeur montent et s’échappent"
    ],
    older: [
      "La plaque chauffe le fond par conduction",
      "L’eau chaude moins dense monte : c’est la convection",
      "À 100 °C, l’eau bout et devient gaz (vapeur)"
    ]
  },
  toaster: {
    coords: [
      [0.16, 0.48],
      [0.31, 0.34],
      [0.50, 0.56]
    ],
    young: [
      "Les fils rouges deviennent brûlants",
      "Des rayons de chaleur traversent l’air jusqu’au pain",
      "La surface du pain dore et devient croustillante"
    ],
    older: [
      "Le courant chauffe les fils résistifs par effet Joule",
      "Le rayonnement infrarouge voyage dans l’air sans contact",
      "L’infrarouge chauffe la surface du pain et la fait dorer"
    ]
  },
  radiator: {
    coords: [
      [0.50, 0.64],
      [0.50, 0.24],
      [0.24, 0.89]
    ],
    young: [
      "Le radiateur réchauffe l’air qui le touche",
      "L’air chaud, plus léger, monte vers le plafond",
      "L’air frais arrive par le bas pour être réchauffé"
    ],
    older: [
      "Les ailettes chaudes chauffent l’air à leur contact",
      "L’air dilaté, moins dense, s’élève par convection",
      "L’air plus frais est aspiré en bas et boucle le courant"
    ]
  },
  water_refraction: {
    coords: [
      [0.55, 0.45],
      [0.71, 0.29],
      [0.42, 0.63]
    ],
    young: [
      "À la surface de l’eau, la lumière change de vitesse",
      "Le rayon lumineux se plie en sortant de l’eau",
      "Nos yeux voient la paille déplacée comme si elle était cassée"
    ],
    older: [
      "Surface eau-air : la lumière change de milieu et de vitesse",
      "Le rayon se réfracte en s’éloignant de la normale",
      "L’œil prolonge le rayon droit : image apparente décalée"
    ]
  },
  magnet_induction: {
    coords: [
      [0.50, 0.80],
      [0.23, 0.53],
      [0.50, 0.27]
    ],
    young: [
      "La bobine crée un champ magnétique qui change vite",
      "Des boucles magnétiques invisibles traversent le verre",
      "Elles font tourner des courants qui chauffent le métal"
    ],
    older: [
      "La bobine parcourue par un courant alternatif crée un champ variable",
      "Les lignes de champ magnétique forment des boucles fermées",
      "Des courants induits circulent dans le métal et le chauffent"
    ]
  },
  sky_rayleigh: {
    coords: [
      [0.23, 0.34],
      [0.52, 0.46],
      [0.80, 0.58]
    ],
    young: [
      "La lumière blanche du Soleil contient toutes les couleurs",
      "L’air renvoie surtout le bleu dans tout le ciel",
      "Au coucher, le rouge traverse tout l’air jusqu’à nos yeux"
    ],
    older: [
      "La lumière solaire mêle ondes bleues courtes et rouges longues",
      "Les molécules d’air diffusent bien plus le bleu (Rayleigh)",
      "En traversant plus d’air le soir, seul le rouge-orangé reste"
    ]
  },
  spoon_conduction: {
    coords: [
      [0.18, 0.50],
      [0.50, 0.50],
      [0.82, 0.50]
    ],
    young: [
      "Côté chaud : les petits grains de métal vibrent très vite",
      "La chaleur passe de proche en proche le long du métal",
      "Le manche se réchauffe jusqu’au bout"
    ],
    older: [
      "Extrémité chaude : forte agitation des atomes du métal",
      "Les électrons libres transportent vite l’énergie thermique",
      "Le flux de chaleur atteint le manche par conduction"
    ]
  }
};

export function resolveXRaySceneKind(node: MechanismNode | null, exp: Experience | undefined): XRaySceneKind {
  if (!node || !exp) return "generic";
  if (exp.object === "refrigerator" && exp.mechanism_id === "vapor_compression_cycle") return "refrigerator";
  if (exp.object === "microwave_oven" && exp.mechanism_id === "dielectric_heating") return "microwave";
  if (exp.object === "pot_of_water" || exp.object === "tea_kettle") return "pot_kettle";
  if (exp.object === "toaster") return "toaster";
  if (exp.object === "radiator") return "radiator";
  if (exp.object === "glass_of_water" && exp.mechanism_id === "refraction_and_dispersion") return "water_refraction";
  if (exp.mechanism_id === "electromagnetic_induction") return "magnet_induction";
  if (exp.object === "sky") return "sky_rayleigh";
  if (exp.object === "metal_spoon" || exp.object === "cast_iron_pan") return "spoon_conduction";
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
    case "magnet_induction":
      return "Puissance +";
    case "sky_rayleigh":
      return "Coucher +";
    default:
      return "Chauffer +";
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

  return callouts.map((c, i) => ({
    index: i,
    nx: c.position[0],
    ny: c.position[1],
    label: resolveCalloutLabel(c, tierIndex)
  }));
}

export function allXRayHotspotStrings(): string[] {
  const out: string[] = [];
  for (const spec of Object.values(XRAY_HOTSPOT_STRINGS)) {
    out.push(...spec.young, ...spec.older);
  }
  return out;
}
