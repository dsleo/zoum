/**
 * Lightweight, tactile 1-slider "Et si… ?" micro-toys embedded on flagship lesson cards.
 * Pure inline SVG + zero dependencies + 100% offline + Atelier Pop-Up CSS token palette.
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

function mixRgb(c1: [number, number, number], c2: [number, number, number], t: number): string {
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
    const skyTop = mixRgb([41, 79, 159], [37, 34, 29], t);
    const skyBot = mixRgb([158, 206, 245], [173, 64, 41], t);
    const sunY = lerp(38, 128, t);
    const sunX = lerp(92, 46, t);
    const sunColor = mixRgb([232, 185, 73], [173, 64, 41], t);
    const beamColor = mixRgb([232, 185, 73], [173, 64, 41], t);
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
      <path d="M0 116 Q180 96 360 116 V170 H0 Z" fill="var(--bg-sheet)" fill-opacity="0.16"/>
      <path d="M0 144 Q180 132 360 144 V170 H0 Z" fill="var(--accent-sage)"/>
      <circle cx="${sunX.toFixed(1)}" cy="${sunY.toFixed(1)}" r="${(20 + t * 4).toFixed(1)}" fill="${sunColor}" opacity="0.28"/>
      <circle cx="${sunX.toFixed(1)}" cy="${sunY.toFixed(1)}" r="14" fill="${sunColor}"/>
      <line x1="${(sunX + 12).toFixed(1)}" y1="${sunY.toFixed(1)}" x2="294" y2="132" stroke="${beamColor}" stroke-width="5" stroke-linecap="round" stroke-dasharray="9 6"/>
      <g stroke="var(--accent-cobalt-tint)" stroke-width="2.4" stroke-linecap="round" opacity="${blueAlpha}">
        <line x1="168" y1="${lerp(82, 128, t).toFixed(1)}" x2="152" y2="${lerp(54, 98, t).toFixed(1)}"/>
        <line x1="168" y1="${lerp(82, 128, t).toFixed(1)}" x2="196" y2="${lerp(56, 102, t).toFixed(1)}"/>
        <line x1="226" y1="${lerp(106, 130, t).toFixed(1)}" x2="218" y2="${lerp(74, 98, t).toFixed(1)}"/>
        <line x1="226" y1="${lerp(106, 130, t).toFixed(1)}" x2="250" y2="${lerp(82, 106, t).toFixed(1)}"/>
      </g>
      <circle cx="304" cy="126" r="7" fill="var(--ink-dark)"/>
      <path d="M296 146 Q304 133 312 146 Z" fill="var(--accent-cobalt)"/>
      <rect x="234" y="12" width="114" height="26" rx="13" fill="var(--bg-sheet)"/>
      <text x="291" y="29" text-anchor="middle" font-size="11.5" font-weight="700" fill="var(--ink-dark)" font-family="var(--font-sans)">Air traversé : ×${pathLen.toFixed(1)}</text>
    </svg>`;
  },
  describeValue(value: number, young: boolean): string {
    if (value < 35) {
      return young
        ? "Soleil haut : le trajet est court, l’air diffuse le bleu partout\u00A0!"
        : "Soleil haut : trajet atmosphérique court, le bleu diffusé colore tout le ciel.";
    }
    if (value < 75) {
      return young
        ? "Le Soleil baisse : la lumière traverse plus d’air et devient dorée."
        : "Le Soleil descend : la couche d’air s’épaissit et filtre de plus en plus le bleu.";
    }
    return young
      ? "Coucher du Soleil : presque tout le bleu a rebondi ailleurs, il reste l’orange et le rouge\u00A0!"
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
    const screenFill = mixRgb([37, 34, 29], [232, 185, 73], transmit);
    const barAlpha = (0.2 + transmit * 0.8).toFixed(2);

    return `<svg viewBox="0 0 360 170" width="100%" role="img" aria-label="Simulation de la lumière transmise selon l’angle d’un filtre polarisant">
      <rect x="0" y="0" width="360" height="170" rx="14" fill="var(--surface-paper)"/>
      <rect x="24" y="24" width="184" height="118" rx="14" fill="var(--ink-dark)"/>
      <rect x="34" y="34" width="164" height="98" rx="8" fill="var(--accent-sunflower)"/>
      <g stroke="var(--accent-cobalt)" stroke-width="2" opacity="0.32">
        <line x1="56" y1="42" x2="56" y2="124"/><line x1="86" y1="42" x2="86" y2="124"/>
        <line x1="116" y1="42" x2="116" y2="124"/><line x1="146" y1="42" x2="146" y2="124"/>
        <line x1="176" y1="42" x2="176" y2="124"/>
      </g>
      <g transform="translate(132 83) rotate(${deg})">
        <circle cx="0" cy="0" r="44" fill="${screenFill}" stroke="var(--accent-cobalt)" stroke-width="4.5"/>
        <g stroke="var(--accent-cobalt)" stroke-width="1.8" opacity="0.45">
          <line x1="-22" y1="-34" x2="-22" y2="34"/>
          <line x1="0" y1="-39" x2="0" y2="39"/>
          <line x1="22" y1="-34" x2="22" y2="34"/>
        </g>
      </g>
      <rect x="228" y="30" width="112" height="106" rx="14" fill="var(--bg-sheet)" stroke="var(--border-sheet)" stroke-width="2"/>
      <text x="284" y="54" text-anchor="middle" font-size="11" font-weight="700" fill="var(--ink-mid)" font-family="var(--font-sans)">ANGLE ${deg}°</text>
      <text x="284" y="92" text-anchor="middle" font-size="28" font-weight="800" fill="var(--accent-cobalt)" font-family="var(--font-sans)">${pct}%</text>
      <rect x="244" y="106" width="80" height="12" rx="6" fill="var(--bg-sheet-card)"/>
      <rect x="244" y="106" width="${(80 * transmit).toFixed(1)}" height="12" rx="6" fill="var(--accent-copper)" opacity="${barAlpha}"/>
    </svg>`;
  },
  describeValue(value: number, young: boolean): string {
    const deg = Math.round((value / 100) * 90);
    const pct = Math.round(Math.cos((deg * Math.PI) / 180) ** 2 * 100);
    if (deg < 15) {
      return young
        ? `Filtre aligné (${deg}°) : presque toute la lumière passe\u00A0!`
        : `Filtres alignés (${deg}°) : ${pct} % de la lumière traverse.`;
    }
    if (deg > 78) {
      return young
        ? `Filtre tourné à ${deg}° : les barreaux bloquent la lumière, l’écran devient noir\u00A0!`
        : `Filtres croisés (${deg}°) : la loi de Malus donne ${pct} % — extinction\u00A0!`;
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
    const hitX = 222 - (waterTop - 16) * 0.677;
    const appEndX = hitX - (146 - waterTop) * 0.88 - (hasWater ? 8 : 0);
    const appEndY = lerp(146, waterTop + (146 - waterTop) * 0.82, hasWater ? 1 : 0);

    return `<svg viewBox="0 0 360 170" width="100%" role="img" aria-label="Simulation d’une paille dans un verre selon le niveau d’eau">
      <rect x="0" y="0" width="360" height="170" rx="14" fill="var(--surface-paper)"/>
      <path d="M110 30 H246 L234 152 Q232 160 222 160 H134 Q124 160 122 152 Z" fill="var(--bg-sheet)" stroke="var(--accent-cobalt)" stroke-width="3"/>
      ${
        hasWater
          ? `<path d="M${(110 + (waterTop - 30) * 0.09).toFixed(1)} ${waterTop.toFixed(1)} H${(246 - (waterTop - 30) * 0.09).toFixed(1)} L234 152 Q232 158 222 158 H134 Q124 158 122 152 Z" fill="var(--accent-cobalt-border)" opacity="0.72"/>
             <line x1="${(112 + (waterTop - 30) * 0.09).toFixed(1)}" y1="${waterTop.toFixed(1)}" x2="${(244 - (waterTop - 30) * 0.09).toFixed(1)}" y2="${waterTop.toFixed(1)}" stroke="var(--accent-cobalt)" stroke-width="2"/>`
          : ""
      }
      <line x1="${hitX.toFixed(1)}" y1="${waterTop.toFixed(1)}" x2="134" y2="146" stroke="var(--accent-copper)" stroke-width="9" stroke-linecap="round" opacity="${hasWater ? "0.28" : "1"}"/>
      ${
        hasWater
          ? `<line x1="${(hitX - 6).toFixed(1)}" y1="${waterTop.toFixed(1)}" x2="${Math.max(128, appEndX).toFixed(1)}" y2="${appEndY.toFixed(1)}" stroke="var(--accent-copper)" stroke-width="10" stroke-linecap="round"/>
             <line x1="${(hitX - 6).toFixed(1)}" y1="${waterTop.toFixed(1)}" x2="${Math.max(128, appEndX).toFixed(1)}" y2="${appEndY.toFixed(1)}" stroke="var(--bg-sheet)" stroke-width="7" stroke-linecap="round" stroke-dasharray="6 8"/>
             <path d="M${Math.max(134, (hitX + appEndX) * 0.5).toFixed(1)} ${((waterTop + appEndY) * 0.5).toFixed(1)} L${(hitX + 26).toFixed(1)} ${waterTop.toFixed(1)} L312 52" fill="none" stroke="var(--accent-sunflower)" stroke-width="3.2" stroke-linecap="round" stroke-dasharray="6 4"/>`
          : ""
      }
      <line x1="222" y1="16" x2="${hitX.toFixed(1)}" y2="${waterTop.toFixed(1)}" stroke="var(--accent-copper)" stroke-width="10" stroke-linecap="round"/>
      <line x1="222" y1="16" x2="${hitX.toFixed(1)}" y2="${waterTop.toFixed(1)}" stroke="var(--bg-sheet)" stroke-width="7" stroke-linecap="round" stroke-dasharray="6 8"/>
      <path d="M306 52 Q322 40 338 52 Q322 64 306 52 Z" fill="var(--bg-sheet)" stroke="var(--accent-cobalt)" stroke-width="2.5"/>
      <circle cx="322" cy="52" r="4.5" fill="var(--accent-cobalt)"/>
    </svg>`;
  },
  describeValue(value: number, young: boolean): string {
    if (value < 10) {
      return young
        ? "Sans eau, la lumière va tout droit : la paille paraît bien droite\u00A0!"
        : "Verre vide : aucune interface eau-air, la paille apparaît parfaitement droite.";
    }
    return young
      ? "Avec l’eau, la lumière change de direction à la surface : la paille semble cassée\u00A0!"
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
    const chamberColor = mixRgb([232, 238, 251], [231, 134, 98], t);
    const barColor = mixRgb([41, 79, 159], [173, 64, 41], t);
    const chamberW = 286 - pistonX;
    const seeds: Array<[number, number]> = [
      [0.14, 0.25], [0.36, 0.72], [0.52, 0.32], [0.78, 0.66],
      [0.24, 0.56], [0.64, 0.80], [0.85, 0.28], [0.44, 0.48]
    ];
    const dots = seeds
      .map(([fx, fy]) => {
        const cx = pistonX + 12 + fx * Math.max(24, chamberW - 22);
        const cy = 48 + fy * 74;
        return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5" fill="var(--bg-sheet)" stroke="var(--ink-dark)" stroke-width="1.8"/>`;
      })
      .join("");

    return `<svg viewBox="0 0 360 170" width="100%" role="img" aria-label="Simulation de la compression de l’air dans un cylindre">
      <rect x="0" y="0" width="360" height="170" rx="14" fill="var(--surface-paper)"/>
      <rect x="82" y="38" width="210" height="94" rx="14" fill="var(--bg-sheet)" stroke="var(--accent-cobalt)" stroke-width="3.5"/>
      <rect x="${pistonX.toFixed(1)}" y="42" width="${Math.max(12, 288 - pistonX).toFixed(1)}" height="86" rx="10" fill="${chamberColor}"/>
      ${dots}
      <rect x="26" y="79" width="${(pistonX - 26).toFixed(1)}" height="12" rx="6" fill="var(--ink-dark)"/>
      <rect x="18" y="56" width="14" height="58" rx="7" fill="var(--accent-copper)"/>
      <rect x="${(pistonX - 10).toFixed(1)}" y="42" width="16" height="86" rx="6" fill="var(--accent-cobalt)"/>
      <rect x="304" y="38" width="38" height="94" rx="14" fill="var(--bg-sheet)" stroke="var(--border-sheet)" stroke-width="2"/>
      <rect x="318" y="${lerp(100, 50, t).toFixed(1)}" width="10" height="${lerp(20, 70, t).toFixed(1)}" rx="5" fill="${barColor}"/>
      <circle cx="323" cy="118" r="9" fill="${barColor}"/>
      <text x="187" y="154" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ink-dark)" font-family="var(--font-sans)">Air comprimé ≈ ${tempC} °C</text>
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
        ? "Tu serres l’air : ses petits grains s’agitent plus vite\u00A0!"
        : "Le volume diminue : la pression monte et le travail mécanique réchauffe l’air.";
    }
    return young
      ? "L’air est très écrasé : les chocs s’emballent et le bout de la pompe devient chaud\u00A0!"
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
      ["var(--accent-copper)", -14],
      ["var(--accent-sunflower)", -4],
      ["var(--accent-sage)", 6],
      ["var(--accent-cobalt)", 16],
      ["var(--accent-cobalt-tint)", 25]
    ];
    const rays = colors
      .map(([col, offset], i) => {
        const yIn = hitY + 4 + i * 2.5;
        const yOut = Math.min(160, Math.max(24, exitBase + offset * spread));
        return `<path d="M138 ${hitY.toFixed(1)} L214 ${yIn.toFixed(1)} L336 ${yOut.toFixed(1)}" fill="none" stroke="${col}" stroke-width="4.5" stroke-linecap="round"/>`;
      })
      .join("");

    return `<svg viewBox="0 0 360 170" width="100%" role="img" aria-label="Simulation de la dispersion de la lumière blanche par un prisme">
      <rect x="0" y="0" width="360" height="170" rx="14" fill="var(--ink-dark)"/>
      <line x1="18" y1="${startY.toFixed(1)}" x2="138" y2="${hitY.toFixed(1)}" stroke="var(--bg-sheet)" stroke-width="6.5" stroke-linecap="round"/>
      ${rays}
      <polygon points="104,148 180,22 256,148" fill="var(--bg-sheet)" fill-opacity="0.18" stroke="var(--bg-sheet)" stroke-width="3" stroke-linejoin="round"/>
      <line x1="178" y1="34" x2="130" y2="138" stroke="var(--bg-sheet)" stroke-width="3" stroke-linecap="round" opacity="0.45"/>
    </svg>`;
  },
  describeValue(value: number, young: boolean): string {
    return young
      ? "Toutes les couleurs sont déviées vers le bas : le bleu tourne toujours plus que le rouge\u00A0!"
      : `À chaque inclinaison (${Math.round(lerp(25, 65, value / 100))}°), le verre dévie toujours davantage le bleu/violet que le rouge.`;
  },
  formatValueText(value: number): string {
    return `${Math.round(lerp(25, 65, value / 100))}°`;
  }
};

const STRAW_SUCTION_TOY: InteractiveToySpec = {
  id: "straw_suction",
  eyebrow: "Teste en direct",
  label: "Aspirer dans la paille",
  minLabel: "Repos",
  maxLabel: "Forte aspiration",
  initialValue: 55,
  renderSvg(value: number): string {
    const t = Math.max(0, Math.min(1, value / 100));
    const colTop = lerp(96, 28, t);
    const pStrawPct = Math.round(lerp(100, 62, t));
    return `<svg viewBox="0 0 360 170" width="100%" role="img" aria-label="Simulation de la montée du liquide dans une paille grâce à la pression de l’air">
      <rect x="0" y="0" width="360" height="170" rx="14" fill="var(--surface-paper)"/>
      <path d="M116 62 H244 L232 152 Q230 158 220 158 H140 Q130 158 128 152 Z" fill="var(--bg-sheet)" stroke="var(--accent-cobalt)" stroke-width="3"/>
      <path d="M122 96 H238 L232 152 Q230 157 220 157 H140 Q130 157 128 152 Z" fill="var(--accent-cobalt-border)" opacity="0.82"/>
      <rect x="172" y="16" width="16" height="132" rx="6" fill="var(--bg-sheet-card)" stroke="var(--accent-cobalt)" stroke-width="2.5"/>
      <rect x="174" y="${colTop.toFixed(1)}" width="12" height="${(146 - colTop).toFixed(1)}" rx="4" fill="var(--accent-copper)"/>
      <g stroke="var(--accent-cobalt)" stroke-width="2.6" stroke-linecap="round">
        <line x1="138" y1="54" x2="138" y2="88"/><path d="M132 82 L138 90 L144 82" fill="none"/>
        <line x1="222" y1="54" x2="222" y2="88"/><path d="M216 82 L222 90 L228 82" fill="none"/>
      </g>
      <rect x="16" y="16" width="96" height="44" rx="12" fill="var(--bg-sheet)" stroke="var(--border-sheet)" stroke-width="2"/>
      <text x="64" y="34" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--ink-mid)" font-family="var(--font-sans)">AIR PAILLE</text>
      <text x="64" y="51" text-anchor="middle" font-size="14" font-weight="800" fill="var(--accent-copper)" font-family="var(--font-sans)">${pStrawPct} %</text>
      <rect x="248" y="16" width="96" height="44" rx="12" fill="var(--bg-sheet)" stroke="var(--border-sheet)" stroke-width="2"/>
      <text x="296" y="34" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--ink-mid)" font-family="var(--font-sans)">AIR DEHORS</text>
      <text x="296" y="51" text-anchor="middle" font-size="14" font-weight="800" fill="var(--accent-cobalt)" font-family="var(--font-sans)">100 %</text>
    </svg>`;
  },
  describeValue(value: number, young: boolean): string {
    if (value < 20) {
      return young
        ? "Sans aspirer, la pression est la même dedans et dehors : le liquide reste en bas."
        : "Équilibre des pressions : la colonne reste au même niveau que la surface du verre.";
    }
    return young
      ? "Plus tu retires de l’air en haut, plus l’air extérieur pousse la boisson tout en haut\u00A0!"
      : "La dépression au sommet crée un écart de pression qui pousse le liquide vers le haut.";
  },
  formatValueText(value: number): string {
    return `Aspiration ${Math.round(value)} %`;
  }
};

const MAGNET_DISTANCE_TOY: InteractiveToySpec = {
  id: "magnet_distance",
  eyebrow: "Teste en direct",
  label: "Approcher le trombone de l’aimant",
  minLabel: "Loin",
  maxLabel: "Tout près",
  initialValue: 45,
  renderSvg(value: number): string {
    const t = Math.max(0, Math.min(1, value / 100));
    const clipX = lerp(280, 152, t);
    const aligned = t > 0.35;
    const needles = [0, 1, 2].map((i) => {
      const cy = 44 + i * 40;
      const angle = aligned ? (i - 1) * -8 : (i * 55 - 40);
      return `<g transform="translate(226 ${cy}) rotate(${angle})">
        <circle cx="0" cy="0" r="11" fill="var(--bg-sheet)" stroke="var(--border-sheet)" stroke-width="1.8"/>
        <polygon points="-7,0 0,-3 0,3" fill="var(--accent-copper)"/>
        <polygon points="7,0 0,-3 0,3" fill="var(--accent-cobalt)"/>
      </g>`;
    }).join("");

    return `<svg viewBox="0 0 360 170" width="100%" role="img" aria-label="Simulation de la force magnétique selon la distance à l’aimant">
      <rect x="0" y="0" width="360" height="170" rx="14" fill="var(--surface-paper)"/>
      <path d="M132 62 C180 28, 250 38, 286 64 M132 108 C180 142, 250 132, 286 106" fill="none" stroke="var(--accent-cobalt)" stroke-width="2" stroke-dasharray="6 5" opacity="${(0.35 + t * 0.55).toFixed(2)}"/>
      <rect x="28" y="62" width="52" height="46" rx="8" fill="var(--accent-copper)"/>
      <rect x="78" y="62" width="52" height="46" rx="8" fill="var(--accent-cobalt)"/>
      <text x="54" y="90" text-anchor="middle" font-size="18" font-weight="800" fill="var(--bg-sheet)" font-family="var(--font-sans)">N</text>
      <text x="104" y="90" text-anchor="middle" font-size="18" font-weight="800" fill="var(--bg-sheet)" font-family="var(--font-sans)">S</text>
      ${needles}
      <g transform="translate(${clipX.toFixed(1)} 85)">
        <rect x="-18" y="-10" width="36" height="20" rx="10" fill="var(--bg-sheet-card)" stroke="var(--ink-dark)" stroke-width="3"/>
        <path d="M-8 0 H8" stroke="var(--accent-sunflower)" stroke-width="3" stroke-linecap="round"/>
      </g>
      <rect x="24" y="132" width="128" height="24" rx="12" fill="var(--bg-sheet)"/>
      <text x="88" y="148" text-anchor="middle" font-size="11" font-weight="700" fill="var(--ink-dark)" font-family="var(--font-sans)">Force : ${t > 0.72 ? "très forte\u00A0!" : t > 0.35 ? "moyenne" : "faible"}</text>
    </svg>`;
  },
  describeValue(value: number, young: boolean): string {
    if (value < 35) {
      return young
        ? "Trop loin : les boucles de l’aimant sont faibles, le fer bouge à peine."
        : "À grande distance, le champ magnétique décroît vite : la force reste faible.";
    }
    if (value > 72) {
      return young
        ? "Tout près : les boussoles pointent toutes vers le pôle et l’objet se colle d’un coup\u00A0!"
        : "Tout près du pôle, le gradient de champ est intense : les domaines du fer s’alignent et collent.";
    }
    return young
      ? "Plus on approche, plus l’attraction invisible tire fort."
      : "En se rapprochant, la densité des lignes de champ augmente nettement.";
  },
  formatValueText(value: number): string {
    return value > 72 ? "Tout près" : value < 35 ? "Loin" : "Distance moyenne";
  }
};

const BALLOON_PRESSURE_TOY: InteractiveToySpec = {
  id: "balloon_inflate",
  eyebrow: "Teste en direct",
  label: "Ajouter de l’air dans le ballon",
  minLabel: "Peu gonflé",
  maxLabel: "Très tendu",
  initialValue: 45,
  renderSvg(value: number): string {
    const t = Math.max(0, Math.min(1, value / 100));
    const rx = lerp(42, 82, t);
    const ry = lerp(34, 62, t);
    const count = Math.round(lerp(5, 13, t));
    const pts: Array<[number, number]> = [
      [-0.5, -0.35], [0.45, -0.3], [0.0, 0.0], [-0.45, 0.35], [0.5, 0.3],
      [-0.2, -0.55], [0.22, 0.52], [-0.62, 0.05], [0.64, -0.02],
      [0.15, -0.25], [-0.15, 0.25], [0.42, 0.52], [-0.42, -0.5]
    ];
    const dots = pts.slice(0, count).map(([fx, fy]) =>
      `<circle cx="${(180 + fx * rx).toFixed(1)}" cy="${(82 + fy * ry).toFixed(1)}" r="4.2" fill="var(--bg-sheet)" stroke="var(--ink-dark)" stroke-width="1.4"/>`
    ).join("");

    return `<svg viewBox="0 0 360 170" width="100%" role="img" aria-label="Simulation de l’air qui pousse les parois d’un ballon">
      <rect x="0" y="0" width="360" height="170" rx="14" fill="var(--surface-paper)"/>
      <ellipse cx="180" cy="82" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="var(--accent-copper)" fill-opacity="${(0.24 + t * 0.22).toFixed(2)}" stroke="var(--accent-copper)" stroke-width="3.5"/>
      <polygon points="174,${(82 + ry + 6).toFixed(1)} 180,${(82 + ry).toFixed(1)} 186,${(82 + ry + 6).toFixed(1)}" fill="var(--accent-copper)"/>
      ${dots}
      <g stroke="var(--accent-sunflower)" stroke-width="2.6" stroke-linecap="round" opacity="${(0.4 + t * 0.6).toFixed(2)}">
        <line x1="${(180 - rx + 12).toFixed(1)}" y1="82" x2="${(180 - rx + 2).toFixed(1)}" y2="82"/>
        <line x1="${(180 + rx - 12).toFixed(1)}" y1="82" x2="${(180 + rx - 2).toFixed(1)}" y2="82"/>
        <line x1="180" y1="${(82 - ry + 12).toFixed(1)}" x2="180" y2="${(82 - ry + 2).toFixed(1)}"/>
      </g>
    </svg>`;
  },
  describeValue(value: number, young: boolean): string {
    if (value < 30) {
      return young
        ? "Peu d’air dedans : le ballon reste souple et mou."
        : "Peu de molécules enfermées : les chocs suffisent juste à équilibrer l’air extérieur.";
    }
    return young
      ? "Plus il y a d’air dedans, plus les chocs poussent fort la paroi vers l’extérieur\u00A0!"
      : "Davantage de molécules par unité de volume : la pression interne tend fortement l’élastique.";
  },
  formatValueText(value: number): string {
    return `Air ${Math.round(value)} %`;
  }
};

const HAIR_DRYER_TOY: InteractiveToySpec = {
  id: "hair_dryer_heat",
  eyebrow: "Teste en direct",
  label: "Puissance de chauffage",
  minLabel: "Air froid",
  maxLabel: "Air très chaud",
  initialValue: 60,
  renderSvg(value: number): string {
    const t = Math.max(0, Math.min(1, value / 100));
    const coilCol = mixRgb([41, 79, 159], [231, 111, 81], t);
    const jetCol = mixRgb([122, 168, 224], [232, 185, 73], t);
    const temp = Math.round(lerp(22, 72, t));
    return `<svg viewBox="0 0 360 170" width="100%" role="img" aria-label="Simulation de l’air réchauffé par effet Joule dans un sèche-cheveux">
      <rect x="0" y="0" width="360" height="170" rx="14" fill="var(--surface-paper)"/>
      <path d="M52 50 H176 L216 62 V102 L176 114 H104 L94 150 H66 L74 114 H52 Z" fill="var(--bg-sheet)" stroke="var(--accent-cobalt)" stroke-width="3" stroke-linejoin="round"/>
      <circle cx="84" cy="82" r="20" fill="var(--accent-cobalt-tint)" stroke="var(--accent-cobalt)" stroke-width="2.5"/>
      <line x1="84" y1="64" x2="84" y2="100" stroke="var(--accent-cobalt)" stroke-width="3" stroke-linecap="round"/>
      <line x1="66" y1="82" x2="102" y2="82" stroke="var(--accent-cobalt)" stroke-width="3" stroke-linecap="round"/>
      <polyline points="122,68 134,96 146,68 158,96 170,68 182,96" fill="none" stroke="${coilCol}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
      <g stroke="${jetCol}" stroke-width="4" stroke-linecap="round">
        <path d="M226 68 Q270 60 326 56" fill="none"/>
        <path d="M226 82 H334" fill="none"/>
        <path d="M226 96 Q270 104 326 108" fill="none"/>
      </g>
      <rect x="234" y="126" width="106" height="28" rx="14" fill="var(--bg-sheet)" stroke="var(--border-sheet)" stroke-width="2"/>
      <text x="287" y="144" text-anchor="middle" font-size="11.5" font-weight="700" fill="var(--ink-dark)" font-family="var(--font-sans)">Souffle ≈ ${temp} °C</text>
    </svg>`;
  },
  describeValue(value: number, young: boolean): string {
    if (value < 25) {
      return young
        ? "Sans courant dans les fils, l’hélice souffle seulement l’air frais de la pièce."
        : "Position air froid : seule la turbine tourne, la résistance Joule reste éteinte.";
    }
    return young
      ? "Le fil rougit vite et réchauffe l’air qui passe dessus : l’eau sèche bien plus vite\u00A0!"
      : "Effet Joule (P = R·I²) : l’air chaud transporte plus de vapeur et accélère l’évaporation.";
  },
  formatValueText(value: number): string {
    return value < 25 ? "Air froid" : `Chauffe ${Math.round(value)} %`;
  }
};

const FRIDGE_HEAT_PUMP_TOY: InteractiveToySpec = {
  id: "fridge_heat_pump",
  eyebrow: "Teste en direct",
  label: "Puissance de la pompe du frigo",
  minLabel: "Arrêt",
  maxLabel: "Plein froid",
  initialValue: 65,
  renderSvg(value: number): string {
    const t = Math.max(0, Math.min(1, value / 100));
    const insideTemp = Math.round(lerp(18, 4, t));
    const rearTemp = Math.round(lerp(20, 44, t));
    const insideCol = mixRgb([243, 234, 217], [158, 206, 245], t);
    const coilCol = mixRgb([122, 168, 224], [218, 86, 52], t);
    const waveAlpha = (0.12 + t * 0.88).toFixed(2);
    const pumpSpin = Math.round(t * 180);

    return `<svg viewBox="0 0 360 170" width="100%" role="img" aria-label="Simulation d’un réfrigérateur qui pompe la chaleur de l’intérieur vers la grille arrière">
      <rect x="0" y="0" width="360" height="170" rx="14" fill="var(--surface-paper)"/>
      <rect x="34" y="20" width="136" height="130" rx="14" fill="var(--bg-sheet)" stroke="var(--accent-cobalt)" stroke-width="3"/>
      <rect x="44" y="30" width="116" height="110" rx="9" fill="${insideCol}"/>
      <line x1="48" y1="78" x2="156" y2="78" stroke="var(--bg-sheet)" stroke-width="3"/>
      <circle cx="76" cy="62" r="10" fill="var(--accent-copper)"/>
      <rect x="102" y="48" width="28" height="24" rx="5" fill="var(--accent-sunflower)"/>
      <rect x="52" y="96" width="98" height="24" rx="12" fill="var(--bg-sheet)" stroke="var(--accent-cobalt)" stroke-width="1.8"/>
      <text x="101" y="112" text-anchor="middle" font-size="11" font-weight="800" fill="var(--accent-cobalt)" font-family="var(--font-sans)">Dedans : ${insideTemp} °C</text>

      <path d="M168 122 H214" fill="none" stroke="var(--accent-cobalt)" stroke-width="4" stroke-linecap="round"/>
      <g transform="translate(214 122) rotate(${pumpSpin})">
        <circle cx="0" cy="0" r="16" fill="var(--bg-sheet)" stroke="var(--accent-cobalt)" stroke-width="3"/>
        <line x1="-8" y1="0" x2="8" y2="0" stroke="var(--accent-copper)" stroke-width="3" stroke-linecap="round"/>
        <line x1="0" y1="-8" x2="0" y2="8" stroke="var(--accent-copper)" stroke-width="3" stroke-linecap="round"/>
      </g>

      <polyline points="230,122 252,122 252,36 268,48 252,60 268,72 252,84 268,96 252,108" fill="none" stroke="${coilCol}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
      <g stroke="${coilCol}" stroke-width="3" stroke-linecap="round" fill="none" opacity="${waveAlpha}">
        <path d="M282 48 Q294 42 290 56 Q286 70 298 64"/>
        <path d="M282 78 Q294 72 290 86 Q286 100 298 94"/>
        <path d="M308 58 Q320 52 316 66 Q312 80 324 74"/>
      </g>
      <rect x="234" y="132" width="112" height="26" rx="13" fill="var(--bg-sheet)" stroke="var(--border-sheet)" stroke-width="1.8"/>
      <text x="290" y="149" text-anchor="middle" font-size="11" font-weight="800" fill="var(--accent-copper)" font-family="var(--font-sans)">Derrière : ${rearTemp} °C</text>
    </svg>`;
  },
  describeValue(value: number, young: boolean): string {
    if (value < 18) {
      return young
        ? "Pompe arrêtée : la chaleur ne sort plus, le frigo et la grille arrière restent tièdes."
        : "Compresseur à l’arrêt : aucun transfert thermique forcé, l’enceinte revient à la température de la pièce.";
    }
    if (value < 65) {
      return young
        ? "La pompe sort la chaleur du frigo : dedans ça rafraîchit, et derrière ça commence à chauffer\u00A0!"
        : "Le fluide évaporé prélève la chaleur des aliments et la rejette dans la cuisine via le condenseur.";
    }
    return young
      ? "Plein froid dedans (4 °C) : toute la chaleur volée aux aliments sort par la grille chaude derrière\u00A0!"
      : "Plus le frigo refroidit l’intérieur, plus la grille arrière rejette de chaleur (chaleur extraite + travail électrique).";
  },
  formatValueText(value: number): string {
    return value < 18 ? "Pompe arrêtée" : `Pompe ${Math.round(value)} %`;
  }
};

const MICROWAVE_WATER_TOY: InteractiveToySpec = {
  id: "microwave_water_content",
  eyebrow: "Teste en direct",
  label: "Quantité d’eau dans le plat",
  minLabel: "Bol sec",
  maxLabel: "Soupe pleine d’eau",
  initialValue: 75,
  renderSvg(value: number): string {
    const t = Math.max(0, Math.min(1, value / 100));
    const foodTemp = Math.round(lerp(24, 82, t));
    const foodCol = mixRgb([217, 204, 184], [218, 86, 52], t);
    const steamAlpha = Math.max(0, (t - 0.25) / 0.75).toFixed(2);
    const wiggle = (t * 5).toFixed(1);

    return `<svg viewBox="0 0 360 170" width="100%" role="img" aria-label="Simulation des micro-ondes qui chauffent l’eau cachée dans un plat">
      <rect x="0" y="0" width="360" height="170" rx="14" fill="var(--surface-paper)"/>
      <rect x="26" y="18" width="214" height="134" rx="14" fill="var(--bg-sheet)" stroke="var(--accent-cobalt)" stroke-width="3"/>
      <g stroke="var(--accent-sunflower)" stroke-width="3" fill="none" stroke-linecap="round">
        <path d="M40 50 Q58 36 76 50 T112 50 T148 50"/>
        <path d="M40 76 Q58 62 76 76 T112 76 T148 76"/>
        <path d="M40 102 Q58 88 76 102 T112 102 T148 102"/>
      </g>
      <path d="M98 104 H206 L194 134 Q190 140 180 140 H124 Q114 140 110 134 Z" fill="var(--surface-paper)" stroke="var(--ink-dark)" stroke-width="2.5"/>
      <ellipse cx="152" cy="104" rx="52" ry="12" fill="${foodCol}" stroke="var(--ink-dark)" stroke-width="2"/>
      ${t > 0.12 ? `<g fill="var(--accent-cobalt)" opacity="${(0.35 + t * 0.65).toFixed(2)}">
        <circle cx="${(132 - Number(wiggle)).toFixed(1)}" cy="104" r="3.8"/>
        <circle cx="${(152 + Number(wiggle)).toFixed(1)}" cy="101" r="4.2"/>
        <circle cx="${(172 - Number(wiggle)).toFixed(1)}" cy="105" r="3.8"/>
      </g>` : ""}
      <g stroke="var(--accent-copper)" stroke-width="2.8" stroke-linecap="round" fill="none" opacity="${steamAlpha}">
        <path d="M132 86 Q126 70 134 56"/>
        <path d="M152 84 Q158 68 150 52"/>
        <path d="M172 86 Q166 70 174 56"/>
      </g>
      <rect x="252" y="34" width="94" height="102" rx="14" fill="var(--bg-sheet)" stroke="var(--border-sheet)" stroke-width="2"/>
      <text x="299" y="58" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--ink-mid)" font-family="var(--font-sans)">PLAT</text>
      <text x="299" y="92" text-anchor="middle" font-size="24" font-weight="800" fill="var(--accent-copper)" font-family="var(--font-sans)">${foodTemp}°C</text>
      <text x="299" y="118" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--accent-cobalt)" font-family="var(--font-sans)">Eau : ${Math.round(value)} %</text>
    </svg>`;
  },
  describeValue(value: number, young: boolean): string {
    if (value < 20) {
      return young
        ? "Presque pas d’eau : les vagues invisibles traversent le bol sec sans presque le chauffer\u00A0!"
        : "Milieu très sec : peu de molécules polaires à agiter, l’absorption diélectrique reste faible.";
    }
    if (value < 65) {
      return young
        ? "Un peu d’eau dans le plat : les gouttes s’agitent et le repas devient bien tiède."
        : "L’eau présente absorbe l’énergie des micro-ondes et transmet la chaleur au reste du plat.";
    }
    return young
      ? "Plein d’eau dans la soupe : les vagues la font danser très vite, ça fume déjà\u00A0!"
      : "Riche en eau : la rotation contrariée des molécules H₂O convertit vite l’onde en chaleur, qui gagne ensuite le bol.";
  },
  formatValueText(value: number): string {
    return value < 20 ? "Bol sec" : `Eau ${Math.round(value)} %`;
  }
};

const POT_CONVECTION_TOY: InteractiveToySpec = {
  id: "pot_convection_heat",
  eyebrow: "Teste en direct",
  label: "Feu sous la casserole",
  minLabel: "Feu éteint",
  maxLabel: "Feu fort",
  initialValue: 65,
  renderSvg(value: number): string {
    const t = Math.max(0, Math.min(1, value / 100));
    const waterTemp = Math.round(lerp(20, 96, t));
    const bottomCol = mixRgb([158, 206, 245], [218, 86, 52], t);
    const loopAlpha = (0.1 + t * 0.9).toFixed(2);
    const flameH = lerp(0, 18, t);

    return `<svg viewBox="0 0 360 170" width="100%" role="img" aria-label="Simulation des boucles de convection dans une casserole chauffée par le bas">
      <defs>
        <linearGradient id="toyPotWater" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stop-color="${bottomCol}"/>
          <stop offset="100%" stop-color="var(--accent-cobalt-tint)"/>
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="360" height="170" rx="14" fill="var(--surface-paper)"/>
      <rect x="76" y="34" width="168" height="94" rx="12" fill="url(#toyPotWater)" stroke="var(--ink-dark)" stroke-width="3"/>
      <line x1="244" y1="54" x2="292" y2="48" stroke="var(--ink-dark)" stroke-width="6" stroke-linecap="round"/>
      <g fill="none" stroke-width="3.2" stroke-linecap="round" opacity="${loopAlpha}">
        <path d="M160 116 V52" stroke="var(--accent-copper)"/>
        <polyline points="152,60 160,50 168,60" stroke="var(--accent-copper)"/>
        <path d="M150 52 C110 52 98 68 98 88 C98 106 116 116 146 116" stroke="var(--accent-cobalt)" stroke-dasharray="6 5"/>
        <path d="M170 52 C210 52 222 68 222 88 C222 106 204 116 174 116" stroke="var(--accent-cobalt)" stroke-dasharray="6 5"/>
      </g>
      <rect x="92" y="138" width="136" height="10" rx="5" fill="var(--ink-dark)"/>
      ${flameH > 2 ? `<g fill="var(--accent-copper)">
        <ellipse cx="122" cy="${(138 - flameH * 0.45).toFixed(1)}" rx="7" ry="${(flameH * 0.55).toFixed(1)}"/>
        <ellipse cx="160" cy="${(138 - flameH * 0.55).toFixed(1)}" rx="9" ry="${(flameH * 0.65).toFixed(1)}"/>
        <ellipse cx="198" cy="${(138 - flameH * 0.45).toFixed(1)}" rx="7" ry="${(flameH * 0.55).toFixed(1)}"/>
      </g>` : ""}
      <rect x="258" y="84" width="88" height="44" rx="12" fill="var(--bg-sheet)" stroke="var(--border-sheet)" stroke-width="2"/>
      <text x="302" y="102" text-anchor="middle" font-size="10" font-weight="700" fill="var(--ink-mid)" font-family="var(--font-sans)">EAU</text>
      <text x="302" y="121" text-anchor="middle" font-size="16" font-weight="800" fill="var(--accent-copper)" font-family="var(--font-sans)">${waterTemp} °C</text>
    </svg>`;
  },
  describeValue(value: number, young: boolean): string {
    if (value < 18) {
      return young
        ? "Feu éteint : l’eau reste immobile et calme au fond de la casserole."
        : "Sans source chaude au fond, aucun écart de masse volumique ne met l’eau en mouvement.";
    }
    if (value < 65) {
      return young
        ? "L’eau chaude du fond devient légère et monte doucement : le manège commence\u00A0!"
        : "L’eau chauffée au fond se dilate, monte au centre et l’eau plus fraîche redescend sur les bords.";
    }
    return young
      ? "Feu fort : l’eau chaude fonce vers le haut et tourne vite en boucle dans toute la casserole\u00A0!"
      : "Fort gradient thermique : les boucles de convection brassent rapidement toute la masse d’eau.";
  },
  formatValueText(value: number): string {
    return value < 18 ? "Feu éteint" : `Feu ${Math.round(value)} %`;
  }
};

const TOASTER_RADIATION_TOY: InteractiveToySpec = {
  id: "toaster_joule_glow",
  eyebrow: "Teste en direct",
  label: "Courant électrique dans les fils",
  minLabel: "Éteint",
  maxLabel: "Rouge vif",
  initialValue: 70,
  renderSvg(value: number): string {
    const t = Math.max(0, Math.min(1, value / 100));
    const coilCol = mixRgb([122, 134, 152], [228, 76, 40], t);
    const breadCol = mixRgb([246, 236, 214], [186, 114, 52], t);
    const rayAlpha = (t * 0.92).toFixed(2);
    const temp = Math.round(lerp(22, 720, t));

    return `<svg viewBox="0 0 360 170" width="100%" role="img" aria-label="Simulation des fils rouges d’un grille-pain qui dorent le pain à distance">
      <rect x="0" y="0" width="360" height="170" rx="14" fill="var(--surface-paper)"/>
      <rect x="44" y="20" width="210" height="130" rx="18" fill="var(--bg-sheet)" stroke="var(--accent-cobalt)" stroke-width="3"/>
      <polyline points="68,36 78,48 68,60 78,72 68,84 78,96 68,108 78,120 68,132" fill="none" stroke="${coilCol}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      <polyline points="230,36 220,48 230,60 220,72 230,84 220,96 230,108 220,120 230,132" fill="none" stroke="${coilCol}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      <g stroke="var(--accent-copper)" stroke-width="2.6" stroke-linecap="round" fill="none" opacity="${rayAlpha}">
        <path d="M84 54 Q96 48 108 54"/>
        <path d="M84 84 Q96 78 108 84"/>
        <path d="M84 114 Q96 108 108 114"/>
        <path d="M214 54 Q202 48 190 54"/>
        <path d="M214 84 Q202 78 190 84"/>
        <path d="M214 114 Q202 108 190 114"/>
      </g>
      <path d="M122 50 C122 36 176 36 176 50 L174 132 H124 Z" fill="${breadCol}" stroke="var(--ink-dark)" stroke-width="2.6" stroke-linejoin="round"/>
      <rect x="266" y="42" width="80" height="86" rx="14" fill="var(--bg-sheet)" stroke="var(--border-sheet)" stroke-width="2"/>
      <text x="306" y="66" text-anchor="middle" font-size="10" font-weight="700" fill="var(--ink-mid)" font-family="var(--font-sans)">FILS</text>
      <text x="306" y="96" text-anchor="middle" font-size="20" font-weight="800" fill="var(--accent-copper)" font-family="var(--font-sans)">${temp}°C</text>
      <text x="306" y="116" text-anchor="middle" font-size="9.5" font-weight="700" fill="var(--ink-mid)" font-family="var(--font-sans)">Sans contact</text>
    </svg>`;
  },
  describeValue(value: number, young: boolean): string {
    if (value < 18) {
      return young
        ? "Sans courant, les fils restent froids et gris : la tartine ne grille pas."
        : "Courant nul : pas d’effet Joule ni de rayonnement infrarouge intense.";
    }
    if (value < 65) {
      return young
        ? "Les fils chauffent et envoient déjà une douce chaleur invisible à travers l’air."
        : "L’effet Joule échauffe le fil en nichrome qui rayonne dans l’infrarouge sans toucher le pain.";
    }
    return young
      ? "Les fils brillent rouge vif comme des braises : leurs rayons dorent la tartine sans la toucher\u00A0!"
      : "À ~700 °C, le rayonnement infrarouge (loi de Stefan-Boltzmann) brunit rapidement la surface du pain à distance.";
  },
  formatValueText(value: number): string {
    return value < 18 ? "Éteint" : `Courant ${Math.round(value)} %`;
  }
};

const SINK_PTRAP_TOY: InteractiveToySpec = {
  id: "sink_ptrap_seal",
  eyebrow: "Teste en direct",
  label: "Hauteur d’eau dans le virage en U",
  minLabel: "Vide",
  maxLabel: "Plein d’eau",
  initialValue: 80,
  renderSvg(value: number): string {
    const t = Math.max(0, Math.min(1, value / 100));
    const sealed = t >= 0.45;
    const waterY = lerp(136, 86, t);
    const odorAlpha = sealed ? "0.18" : "0.95";

    return `<svg viewBox="0 0 360 170" width="100%" role="img" aria-label="Simulation du siphon en U sous un évier qui bloque les mauvaises odeurs grâce à l’eau">
      <rect x="0" y="0" width="360" height="170" rx="14" fill="var(--surface-paper)"/>
      <path d="M46 24 H136 L124 44 H58 Z" fill="var(--bg-sheet)" stroke="var(--accent-cobalt)" stroke-width="2.6"/>
      <path d="M80 44 V108 C80 144 176 144 176 108 V82 C176 62 212 62 212 82 H292" fill="none" stroke="var(--border-sheet)" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M80 44 V108 C80 144 176 144 176 108 V82 C176 62 212 62 212 82 H292" fill="none" stroke="var(--bg-sheet)" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/>
      ${t > 0.08 ? `<path d="M80 ${waterY.toFixed(1)} V108 C80 140 176 140 176 108 V${waterY.toFixed(1)}" fill="none" stroke="var(--accent-cobalt)" stroke-width="21" stroke-linecap="round" opacity="0.82"/>` : ""}
      <g stroke="var(--accent-sage)" stroke-width="3" stroke-linecap="round" fill="none" opacity="${odorAlpha}">
        <path d="M276 82 Q256 72 238 82"/>
        ${sealed
          ? `<line x1="192" y1="68" x2="206" y2="82" stroke="var(--accent-copper)" stroke-width="3.2"/><line x1="206" y1="68" x2="192" y2="82" stroke="var(--accent-copper)" stroke-width="3.2"/>`
          : `<path d="M168 78 Q132 52 94 34"/><path d="M90 22 Q82 12 96 8"/>`}
      </g>
      <rect x="226" y="114" width="120" height="36" rx="12" fill="var(--bg-sheet)" stroke="${sealed ? "var(--accent-sage)" : "var(--accent-copper)"}" stroke-width="2"/>
      <text x="286" y="136" text-anchor="middle" font-size="11.5" font-weight="800" fill="${sealed ? "var(--accent-sage)" : "var(--accent-copper)"}" font-family="var(--font-sans)">${sealed ? "Odeurs bloquées ✓" : "Odeurs passent !"}</text>
    </svg>`;
  },
  describeValue(value: number, young: boolean): string {
    if (value < 45) {
      return young
        ? "Il n’y a plus assez d’eau dans le virage : l’air des égouts remonte dans la pièce\u00A0!"
        : "Garde d’eau insuffisante : le passage gazeux est ouvert et les odeurs remontent.";
    }
    return young
      ? "La petite flaque bouche tout le virage en U : les mauvaises odeurs restent coincées dehors\u00A0!"
      : "La garde d’eau réalise un joint hydraulique étanche (ΔP = ρgh) qui bloque les gaz des canalisations.";
  },
  formatValueText(value: number): string {
    return value < 45 ? "Siphon vide" : "Bouchon d’eau actif";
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
    case "sky__rainbow_after_rain":
      return PRISM_DISPERSION_TOY;
    case "drinking_straw__liquid_rising_when_sipping":
      return STRAW_SUCTION_TOY;
    case "bar_magnet__sticking_to_steel_surface":
      return MAGNET_DISTANCE_TOY;
    case "party_balloon__inflated_springy_wall":
      return BALLOON_PRESSURE_TOY;
    case "hair_dryer__hot_air_nozzle_blast":
      return HAIR_DRYER_TOY;
    case "refrigerator__warm_rear_panel":
      return FRIDGE_HEAT_PUMP_TOY;
    case "microwave_oven__heating_food_while_plate_stays_cool":
      return MICROWAVE_WATER_TOY;
    case "pot_of_water__simmering_convection":
      return POT_CONVECTION_TOY;
    case "toaster__glowing_red_heating_coils":
      return TOASTER_RADIATION_TOY;
    case "sink__draining_water_and_p_trap":
      return SINK_PTRAP_TOY;
    default:
      return null;
  }
}
