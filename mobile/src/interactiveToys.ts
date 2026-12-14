/**
 * Lightweight, tactile 1-slider "Et si… ?" micro-toys embedded on flagship lesson cards.
 * Pure inline SVG + zero dependencies + 100% offline + Atelier Pop-Up warm cut-paper palette.
 */

export interface InteractiveToySpec {
  id: string;
  eyebrow: string;
  label: string;
  minLabel: string;
  maxLabel: string;
  initialValue: number; // 0..100
  renderSvg: (value: number) => string;
  describeValue: (value: number, young: boolean) => string;
  formatValueText: (value: number) => string;
}

export type InteractiveToy = InteractiveToySpec;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mixHex(c1: [number, number, number], c2: [number, number, number], t: number): string {
  const r = Math.round(lerp(c1[0], c2[0], t));
  const g = Math.round(lerp(c1[1], c2[1], t));
  const b = Math.round(lerp(c1[2], c2[2], t));
  return `rgb(${r}, ${g}, ${b})`;
}

const SKY_RAYLEIGH_TOY: InteractiveToySpec = {
  id: "sky_sun_height",
  eyebrow: "Teste en direct",
  label: "Hauteur du Soleil",
  minLabel: "Midi",
  maxLabel: "Coucher",
  initialValue: 20,
  renderSvg(value: number): string {
    const t = Math.max(0, Math.min(1, value / 100));
    const skyTop = mixHex([41, 79, 159], [37, 34, 29], t);
    const skyBot = mixHex([158, 206, 245], [173, 64, 41], t);
    const sunY = lerp(38, 128, t);
    const sunX = lerp(92, 46, t);
    const sunColor = mixHex([232, 185, 73], [173, 64, 41], t);
    const beamColor = mixHex([232, 185, 73], [173, 64, 41], t);
    const blueAlpha = (1 - t * 0.65).toFixed(2);
    const pathLen = Math.round(lerp(1, 5, t) * 10) / 10;

    return `<svg viewBox="0 0 360 170" width="100%" role="img" aria-label="Simulation de la couleur du ciel selon la hauteur du Soleil">
      <defs>
        <linearGradient id="toySkyGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${skyTop}"/>
          <stop offset="100%" stop-color="${skyBot}"/>
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="360" height="170" rx="14" fill="url(#toySkyGrad)"/>
      <!-- Atmosphere air layer band -->
      <path d="M0 116 Q180 96 360 116 V170 H0 Z" fill="rgba(255,248,235,0.16)"/>
      <!-- Ground silhouette -->
      <path d="M0 144 Q180 132 360 144 V170 H0 Z" fill="#3f7d5b"/>
      <!-- Sun -->
      <circle cx="${sunX.toFixed(1)}" cy="${sunY.toFixed(1)}" r="${(20 + t * 4).toFixed(1)}" fill="${sunColor}" opacity="0.28"/>
      <circle cx="${sunX.toFixed(1)}" cy="${sunY.toFixed(1)}" r="14" fill="${sunColor}"/>
      <!-- Direct beam toward observer on right -->
      <line x1="${(sunX + 12).toFixed(1)}" y1="${sunY.toFixed(1)}" x2="294" y2="132" stroke="${beamColor}" stroke-width="5" stroke-linecap="round" stroke-dasharray="9 6"/>
      <!-- Scattered blue rays bouncing off air molecules -->
      <g stroke="#9ad0ff" stroke-width="2.4" stroke-linecap="round" opacity="${blueAlpha}">
        <line x1="168" y1="${lerp(82, 128, t).toFixed(1)}" x2="152" y2="${lerp(54, 98, t).toFixed(1)}"/>
        <line x1="168" y1="${lerp(82, 128, t).toFixed(1)}" x2="196" y2="${lerp(56, 102, t).toFixed(1)}"/>
        <line x1="226" y1="${lerp(106, 130, t).toFixed(1)}" x2="218" y2="${lerp(74, 98, t).toFixed(1)}"/>
        <line x1="226" y1="${lerp(106, 130, t).toFixed(1)}" x2="250" y2="${lerp(82, 106, t).toFixed(1)}"/>
      </g>
      <!-- Observer silhouette -->
      <circle cx="304" cy="126" r="7" fill="#25221d"/>
      <path d="M296 146 Q304 133 312 146 Z" fill="#294f9f"/>
      <!-- Compact air-thickness badge -->
      <rect x="234" y="12" width="114" height="26" rx="13" fill="#fff8eb"/>
      <text x="291" y="29" text-anchor="middle" font-size="11.5" font-weight="700" fill="#25221d" font-family="Outfit, system-ui, sans-serif">Air traversé : ×${pathLen.toFixed(1)}</text>
    </svg>`;
  },
  describeValue(value: number, young: boolean): string {
    if (value < 35) {
      return young
        ? "Soleil haut : le trajet est court, l’air diffuse le bleu partout !"
        : "Soleil haut : trajet atmosphérique court, le bleu diffusé colore tout le ciel.";
    }
    if (value < 75) {
      return young
        ? "Le Soleil baisse : la lumière traverse plus d’air et devient dorée."
        : "Le Soleil descend : la couche d’air s’épaissit et filtre de plus en plus le bleu.";
    }
    return young
      ? "Coucher du Soleil : presque tout le bleu a rebondi ailleurs, il reste l’orange et le rouge !"
      : "À l’horizon, le trajet dans l’air est 5× plus long : seul le rouge-orangé traverse directement.";
  },
  formatValueText(value: number): string {
    if (value <= 20) return "Midi";
    if (value >= 80) return "Coucher";
    if (value < 55) return "Après-midi";
    return "Fin de journée";
  }
};

const POLARIZATION_TOY: InteractiveToySpec = {
  id: "lcd_polarizer_angle",
  eyebrow: "Teste en direct",
  label: "Tourner le filtre polarisant",
  minLabel: "0°",
  maxLabel: "90°",
  initialValue: 15,
  renderSvg(value: number): string {
    const deg = Math.round((value / 100) * 90);
    const rad = (deg * Math.PI) / 180;
    const transmit = Math.cos(rad) ** 2;
    const pct = Math.round(transmit * 100);
    const screenFill = mixHex([37, 34, 29], [232, 185, 73], transmit);
    const barAlpha = (0.2 + transmit * 0.8).toFixed(2);

    return `<svg viewBox="0 0 360 170" width="100%" role="img" aria-label="Simulation de la lumière transmise selon l’angle d’un filtre polarisant">
      <rect x="0" y="0" width="360" height="170" rx="14" fill="#fbf3e3"/>
      <!-- LCD monitor frame -->
      <rect x="24" y="24" width="184" height="118" rx="14" fill="#25221d"/>
      <rect x="34" y="34" width="164" height="98" rx="8" fill="#e8b949"/>
      <!-- Vertical polarized waves on LCD -->
      <g stroke="#294f9f" stroke-width="2" opacity="0.32">
        <line x1="56" y1="42" x2="56" y2="124"/><line x1="86" y1="42" x2="86" y2="124"/>
        <line x1="116" y1="42" x2="116" y2="124"/><line x1="146" y1="42" x2="146" y2="124"/>
        <line x1="176" y1="42" x2="176" y2="124"/>
      </g>
      <!-- Rotatable polarized lens resting over right half of screen -->
      <g transform="translate(132 83) rotate(${deg})">
        <circle cx="0" cy="0" r="44" fill="${screenFill}" stroke="#294f9f" stroke-width="4.5"/>
        <g stroke="#294f9f" stroke-width="1.8" opacity="0.45">
          <line x1="-22" y1="-34" x2="-22" y2="34"/>
          <line x1="0" y1="-39" x2="0" y2="39"/>
          <line x1="22" y1="-34" x2="22" y2="34"/>
        </g>
      </g>
      <!-- Transmission gauge on right -->
      <rect x="228" y="30" width="112" height="106" rx="14" fill="#fff8eb" stroke="#dfd1b9" stroke-width="2"/>
      <text x="284" y="54" text-anchor="middle" font-size="11" font-weight="700" fill="#574f43" font-family="Outfit, system-ui, sans-serif">ANGLE ${deg}°</text>
      <text x="284" y="92" text-anchor="middle" font-size="28" font-weight="800" fill="#294f9f" font-family="Outfit, system-ui, sans-serif">${pct}%</text>
      <rect x="244" y="106" width="80" height="12" rx="6" fill="#f3ead9"/>
      <rect x="244" y="106" width="${(80 * transmit).toFixed(1)}" height="12" rx="6" fill="#ad4029" opacity="${barAlpha}"/>
    </svg>`;
  },
  describeValue(value: number, young: boolean): string {
    const deg = Math.round((value / 100) * 90);
    const pct = Math.round(Math.cos((deg * Math.PI) / 180) ** 2 * 100);
    if (deg < 15) {
      return young
        ? `Filtre aligné (${deg}°) : presque toute la lumière passe !`
        : `Filtres alignés (${deg}°) : ${pct} % de la lumière traverse.`;
    }
    if (deg > 78) {
      return young
        ? `Filtre tourné à ${deg}° : les barreaux bloquent la lumière, l’écran devient noir !`
        : `Filtres croisés (${deg}°) : la loi de Malus donne ${pct} % — extinction !`;
    }
    return `À ${deg}°, seule une partie de la lumière passe (${pct} %).`;
  },
  formatValueText(value: number): string {
    return `${Math.round((value / 100) * 90)}°`;
  }
};

const BENT_STRAW_TOY: InteractiveToySpec = {
  id: "bent_straw_water",
  eyebrow: "Teste en direct",
  label: "Niveau d’eau dans le verre",
  minLabel: "Vide",
  maxLabel: "Plein",
  initialValue: 65,
  renderSvg(value: number): string {
    const t = Math.max(0, Math.min(1, value / 100));
    const waterTop = lerp(146, 56, t);
    const hasWater = t > 0.05;
    // Upper straw runs from (222, 16) down to (134, 146): x(y) = 222 - (y - 16) * 0.677
    const hitX = 222 - (waterTop - 16) * 0.677;
    // Apparent bent underwater segment shifts outward (left) & looks shallower
    const appEndX = hitX - (146 - waterTop) * 0.88 - (hasWater ? 8 : 0);
    const appEndY = lerp(146, waterTop + (146 - waterTop) * 0.82, hasWater ? 1 : 0);

    return `<svg viewBox="0 0 360 170" width="100%" role="img" aria-label="Simulation d’une paille dans un verre selon le niveau d’eau">
      <rect x="0" y="0" width="360" height="170" rx="14" fill="#fbf3e3"/>
      <!-- Glass body -->
      <path d="M110 30 H246 L234 152 Q232 160 222 160 H134 Q124 160 122 152 Z" fill="#fff8eb" stroke="#294f9f" stroke-width="3"/>
      ${
        hasWater
          ? `<path d="M${(110 + (waterTop - 30) * 0.09).toFixed(1)} ${waterTop.toFixed(1)} H${(246 - (waterTop - 30) * 0.09).toFixed(1)} L234 152 Q232 158 222 158 H134 Q124 158 122 152 Z" fill="#8bc2ec" opacity="0.68"/>
             <line x1="${(112 + (waterTop - 30) * 0.09).toFixed(1)}" y1="${waterTop.toFixed(1)}" x2="${(244 - (waterTop - 30) * 0.09).toFixed(1)}" y2="${waterTop.toFixed(1)}" stroke="#294f9f" stroke-width="2"/>`
          : ""
      }
      <!-- Real straight straw (faint dashed under water when filled) -->
      <line x1="${hitX.toFixed(1)}" y1="${waterTop.toFixed(1)}" x2="134" y2="146" stroke="#ad4029" stroke-width="9" stroke-linecap="round" opacity="${hasWater ? "0.28" : "1"}"/>
      ${
        hasWater
          ? `<!-- Apparent shifted/bent straw seen through water -->
             <line x1="${(hitX - 6).toFixed(1)}" y1="${waterTop.toFixed(1)}" x2="${Math.max(128, appEndX).toFixed(1)}" y2="${appEndY.toFixed(1)}" stroke="#ad4029" stroke-width="10" stroke-linecap="round"/>
             <line x1="${(hitX - 6).toFixed(1)}" y1="${waterTop.toFixed(1)}" x2="${Math.max(128, appEndX).toFixed(1)}" y2="${appEndY.toFixed(1)}" stroke="#fff8eb" stroke-width="7" stroke-linecap="round" stroke-dasharray="6 8"/>
             <!-- Refracted golden light ray from underwater straw to eye -->
             <path d="M${Math.max(134, (hitX + appEndX) * 0.5).toFixed(1)} ${((waterTop + appEndY) * 0.5).toFixed(1)} L${(hitX + 26).toFixed(1)} ${waterTop.toFixed(1)} L312 52" fill="none" stroke="#e8b949" stroke-width="3.2" stroke-linecap="round" stroke-dasharray="6 4"/>`
          : ""
      }
      <!-- Upper straw in air -->
      <line x1="222" y1="16" x2="${hitX.toFixed(1)}" y2="${waterTop.toFixed(1)}" stroke="#ad4029" stroke-width="10" stroke-linecap="round"/>
      <line x1="222" y1="16" x2="${hitX.toFixed(1)}" y2="${waterTop.toFixed(1)}" stroke="#fff8eb" stroke-width="7" stroke-linecap="round" stroke-dasharray="6 8"/>
      <!-- Viewer eye on right -->
      <path d="M306 52 Q322 40 338 52 Q322 64 306 52 Z" fill="#fff8eb" stroke="#294f9f" stroke-width="2.5"/>
      <circle cx="322" cy="52" r="4.5" fill="#294f9f"/>
    </svg>`;
  },
  describeValue(value: number, young: boolean): string {
    if (value < 10) {
      return young
        ? "Sans eau, la lumière va tout droit : la paille paraît bien droite !"
        : "Verre vide : aucune interface eau-air, la paille apparaît parfaitement droite.";
    }
    return young
      ? "Avec l’eau, la lumière change de direction à la surface : la paille semble cassée !"
      : "À l’interface eau-air, le rayon lumineux se réfracte et décale l’image virtuelle de la paille.";
  },
  formatValueText(value: number): string {
    if (value <= 10) return "Vide";
    if (value >= 90) return "Plein";
    return `Rempli à ${Math.round(value)} %`;
  }
};

const PUMP_COMPRESSION_TOY: InteractiveToySpec = {
  id: "air_compression",
  eyebrow: "Teste en direct",
  label: "Appuyer sur le piston",
  minLabel: "Relâché",
  maxLabel: "Comprimé",
  initialValue: 25,
  renderSvg(value: number): string {
    const t = Math.max(0, Math.min(1, value / 100));
    const pistonX = lerp(96, 206, t);
    const tempC = Math.round(lerp(20, 68, t));
    const chamberColor = mixHex([232, 238, 251], [231, 134, 98], t);
    const barColor = mixHex([41, 79, 159], [173, 64, 41], t);
    const chamberW = 286 - pistonX;
    // 8 deterministic particles squeezed into [pistonX + 12 .. 278]
    const seeds: Array<[number, number]> = [
      [0.14, 0.25], [0.36, 0.72], [0.52, 0.32], [0.78, 0.66],
      [0.24, 0.56], [0.64, 0.80], [0.85, 0.28], [0.44, 0.48]
    ];
    const dots = seeds
      .map(([fx, fy]) => {
        const cx = pistonX + 12 + fx * Math.max(24, chamberW - 22);
        const cy = 48 + fy * 74;
        return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5" fill="#fff8eb" stroke="#25221d" stroke-width="1.8"/>`;
      })
      .join("");

    return `<svg viewBox="0 0 360 170" width="100%" role="img" aria-label="Simulation de la compression de l’air dans un cylindre">
      <rect x="0" y="0" width="360" height="170" rx="14" fill="#fbf3e3"/>
      <!-- Pump cylinder -->
      <rect x="82" y="38" width="210" height="94" rx="14" fill="#fff8eb" stroke="#294f9f" stroke-width="3.5"/>
      <!-- Compressed air zone -->
      <rect x="${pistonX.toFixed(1)}" y="42" width="${Math.max(12, 288 - pistonX).toFixed(1)}" height="86" rx="10" fill="${chamberColor}"/>
      ${dots}
      <!-- Piston rod & plunger -->
      <rect x="26" y="79" width="${(pistonX - 26).toFixed(1)}" height="12" rx="6" fill="#25221d"/>
      <rect x="18" y="56" width="14" height="58" rx="7" fill="#ad4029"/>
      <rect x="${(pistonX - 10).toFixed(1)}" y="42" width="16" height="86" rx="6" fill="#294f9f"/>
      <!-- Thermometer badge on right -->
      <rect x="304" y="38" width="38" height="94" rx="14" fill="#fff8eb" stroke="#dfd1b9" stroke-width="2"/>
      <rect x="318" y="${lerp(100, 50, t).toFixed(1)}" width="10" height="${lerp(20, 70, t).toFixed(1)}" rx="5" fill="${barColor}"/>
      <circle cx="323" cy="118" r="9" fill="${barColor}"/>
      <text x="187" y="154" text-anchor="middle" font-size="12" font-weight="700" fill="#25221d" font-family="Outfit, system-ui, sans-serif">Air comprimé ≈ ${tempC} °C</text>
    </svg>`;
  },
  describeValue(value: number, young: boolean): string {
    if (value < 30) {
      return young
        ? "L’air a plein de place : la pompe reste fraîche."
        : "Grand volume : pression normale et température ambiante.";
    }
    if (value < 75) {
      return young
        ? "Tu serres l’air : ses petits grains s’agitent plus vite !"
        : "Le volume diminue : la pression monte et le travail mécanique réchauffe l’air.";
    }
    return young
      ? "L’air est très écrasé : les chocs s’emballent et le bout de la pompe devient chaud !"
      : "Compression rapide : la pression et l’énergie interne augmentent nettement.";
  },
  formatValueText(value: number): string {
    if (value <= 15) return "Relâché";
    if (value >= 85) return "Comprimé";
    return `Comprimé à ${Math.round(value)} %`;
  }
};

const PRISM_DISPERSION_TOY: InteractiveToySpec = {
  id: "prism_angle",
  eyebrow: "Teste en direct",
  label: "Incliner le rayon lumineux",
  minLabel: "Bas",
  maxLabel: "Haut",
  initialValue: 50,
  renderSvg(value: number): string {
    const t = Math.max(0, Math.min(1, value / 100));
    const startY = lerp(132, 62, t);
    const hitY = lerp(96, 76, t);
    const spread = lerp(0.85, 1.25, t);
    const exitBase = lerp(84, 114, t);
    const colors: Array<[string, number]> = [
      ["#ad4029", -14],
      ["#e8b949", -4],
      ["#3f7d5b", 6],
      ["#294f9f", 16],
      ["#8a5ec9", 25]
    ];
    const rays = colors
      .map(([col, offset], i) => {
        const yIn = hitY + 4 + i * 2.5;
        const yOut = Math.min(160, Math.max(24, exitBase + offset * spread));
        return `<path d="M138 ${hitY.toFixed(1)} L214 ${yIn.toFixed(1)} L336 ${yOut.toFixed(1)}" fill="none" stroke="${col}" stroke-width="4.5" stroke-linecap="round"/>`;
      })
      .join("");

    return `<svg viewBox="0 0 360 170" width="100%" role="img" aria-label="Simulation de la dispersion de la lumière blanche par un prisme">
      <rect x="0" y="0" width="360" height="170" rx="14" fill="#25221d"/>
      <!-- Incoming white beam -->
      <line x1="18" y1="${startY.toFixed(1)}" x2="138" y2="${hitY.toFixed(1)}" stroke="#fff8eb" stroke-width="6.5" stroke-linecap="round"/>
      ${rays}
      <!-- Glass prism -->
      <polygon points="104,148 180,22 256,148" fill="rgba(255, 248, 235, 0.18)" stroke="#fff8eb" stroke-width="3" stroke-linejoin="round"/>
      <line x1="178" y1="34" x2="130" y2="138" stroke="#fff8eb" stroke-width="3" stroke-linecap="round" opacity="0.45"/>
    </svg>`;
  },
  describeValue(value: number, young: boolean): string {
    return young
      ? "Toutes les couleurs sont déviées vers le bas : le bleu tourne toujours plus que le rouge !"
      : `À chaque inclinaison (${Math.round(lerp(25, 65, value / 100))}°), le verre dévie toujours davantage le bleu/violet que le rouge.`;
  },
  formatValueText(value: number): string {
    return `${Math.round(lerp(25, 65, value / 100))}°`;
  }
};

export function interactiveToyForExperience(experienceId: string): InteractiveToySpec | null {
  switch (experienceId) {
    case "sky__blue_sky":
    case "sky__red_sunset":
      return SKY_RAYLEIGH_TOY;
    case "tv_screen__darkening_through_polarized_glasses":
    case "laptop_screen__polarized_backlight_display":
      return POLARIZATION_TOY;
    case "glass_of_water__bent_straw":
      return BENT_STRAW_TOY;
    case "bicycle_pump__warm_cylinder_after_pumping":
    case "plastic_bottle__capped_resists_crushing":
      return PUMP_COMPRESSION_TOY;
    case "glass_prism__rainbow_band_on_wall":
      return PRISM_DISPERSION_TOY;
    default:
      return null;
  }
}
