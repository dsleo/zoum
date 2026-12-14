import type { Experience } from "./experiences.ts";
import type { MechanismNode } from "./types.ts";
import { escapeHtml } from "./vision/pipeline.ts";

export interface AtlasObjectCluster {
  objectId: string;
  label: string;
  domain: string;
  experiences: Experience[];
  thumb: string | null;
  hasActivity: boolean;
  unlocked: boolean;
  mechanismIds: Set<string>;
}

export interface AtlasCarouselHandle {
  domains: string[];
  scrollToDomain: (domain: string, smooth?: boolean) => void;
}

interface PositionedNode {
  cluster: AtlasObjectCluster;
  cx: number; // 0..360 SVG space
  cy: number; // px in island SVG space
  isHub: boolean;
}

const DOMAIN_ORDER = [
  "heat_and_matter",
  "light_and_optics",
  "fluids_and_pressure",
  "electricity_and_magnetism"
] as const;

const DOMAIN_THREADS: Record<string, string> = {
  heat_and_matter: "var(--accent-copper)",
  light_and_optics: "var(--accent-sunflower-ink)",
  fluids_and_pressure: "var(--accent-teal)",
  electricity_and_magnetism: "var(--accent-cobalt)"
};

let activeScrollDebounce: number | null = null;

function shortMapLabel(full: string): string {
  if (full.length <= 16) return full;
  const map: Record<string, string> = {
    "Four à micro-ondes": "Micro-ondes",
    "Plaque à induction": "Induction",
    "Lampe de poche": "Lampe torche",
    "Ballon de baudruche": "Ballon",
    "Bouteille en plastique": "Bouteille",
    "Cuillère en métal": "Cuillère",
    "Goutte de savon": "Bulle de savon",
    "Bulle de savon": "Bulle de savon",
    "Disque compact": "CD irisé",
    "Prisme en verre": "Prisme",
    "Aile d’avion": "Avion",
    "Carrelage froid": "Carrelage",
    "Flaque d’huile": "Flaque d’huile",
    "Casserole d’eau": "Casserole",
    "Verre d’eau": "Verre d’eau"
  };
  return map[full] ?? full;
}

/**
 * Renders a horizontal swipeable carousel of Atelier Pop-Up domain maps.
 * Edges use a single clean solid style connecting objects that share a physical
 * mechanism or direct prerequisite link in the knowledge graph.
 */
export function renderAtlasGraphMap(
  container: HTMLElement,
  experiences: Experience[],
  nodesMap: Map<string, MechanismNode>,
  options: {
    domainNames: Record<string, string>;
    objectLabel: (id: string) => string;
    learningMode: "duo" | "kid";
    activeDomain?: string;
    highlightedObjects?: ReadonlySet<string>;
    isObjectDiscovered: (objectId: string) => boolean;
    onSelectObject: (cluster: AtlasObjectCluster) => void;
    onActiveDomainChange?: (domain: string) => void;
  }
): AtlasCarouselHandle {
  if (activeScrollDebounce !== null) {
    window.clearTimeout(activeScrollDebounce);
    activeScrollDebounce = null;
  }

  const byObject = new Map<string, AtlasObjectCluster>();
  for (const exp of experiences) {
    const node = nodesMap.get(exp.mechanism_id);
    const domain = node?.domain ?? "other";
    let cluster = byObject.get(exp.object);
    if (!cluster) {
      cluster = {
        objectId: exp.object,
        label: options.objectLabel(exp.object),
        domain,
        experiences: [],
        thumb: exp.visual?.asset ? `./${exp.visual.asset}` : null,
        hasActivity: false,
        unlocked: options.isObjectDiscovered(exp.object),
        mechanismIds: new Set<string>()
      };
      byObject.set(exp.object, cluster);
    }
    cluster.experiences.push(exp);
    cluster.mechanismIds.add(exp.mechanism_id);
    if (options.learningMode === "duo" && exp.flow.follow_up) {
      cluster.hasActivity = true;
    }
    if (!cluster.thumb && exp.visual?.asset) {
      cluster.thumb = `./${exp.visual.asset}`;
    }
  }

  const allClusters = [...byObject.values()];
  if (allClusters.length === 0) {
    container.innerHTML =
      '<p class="map-empty-state">Aucun objet disponible pour cette tranche d’âge. Change l’âge ou cherche un autre objet.</p>';
    return { domains: [], scrollToDomain: () => {} };
  }

  const islands = new Map<string, AtlasObjectCluster[]>();
  for (const c of allClusters) {
    const list = islands.get(c.domain) ?? [];
    list.push(c);
    islands.set(c.domain, list);
  }

  const orderedDomains = [
    ...DOMAIN_ORDER.filter((d) => islands.has(d)),
    ...[...islands.keys()].filter((d) => !(DOMAIN_ORDER as readonly string[]).includes(d))
  ];

  const prereqPairs = new Set<string>();
  for (const node of nodesMap.values()) {
    for (const pre of node.prerequisites ?? []) {
      prereqPairs.add(`${pre}->${node.id}`);
      prereqPairs.add(`${node.id}->${pre}`);
    }
  }

  const STAGE_W = 360;
  const remPx =
    typeof window !== "undefined"
      ? parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
      : 16;
  const scaleRem = Math.max(1, remPx / 16);
  const rowPitch = Math.round(112 * scaleRem);
  const htmlParts: string[] = ['<div class="atlas-carousel" id="atlas-carousel" role="region" aria-label="Cartes des domaines">'];

  orderedDomains.forEach((domain, slideIndex) => {
    const clusters = islands.get(domain)!;
    clusters.sort((a, b) => {
      const scoreA = a.experiences.length * 3 + (a.hasActivity ? 1 : 0);
      const scoreB = b.experiences.length * 3 + (b.hasActivity ? 1 : 0);
      return scoreB - scoreA || a.label.localeCompare(b.label, "fr");
    });

    const threadColor = DOMAIN_THREADS[domain] ?? "var(--accent-cobalt)";
    const domainTitle = options.domainNames[domain] ?? domain;

    const cols = clusters.length <= 2 ? clusters.length : 3;
    const topPad = Math.round(56 * scaleRem);
    const positioned: PositionedNode[] = clusters.map((cluster, idx) => {
      const row = Math.floor(idx / cols);
      const col = idx % cols;
      const itemsInRow = Math.min(cols, clusters.length - row * cols);
      const xSpacing = STAGE_W / (itemsInRow + 1);
      const rowSway = itemsInRow === 3 ? (row % 2 === 1 ? 8 : -6) : 0;
      const colArc = itemsInRow === 3 ? (col === 1 ? -10 : 7) : col === 0 ? -4 : 6;
      const cx = Math.max(66, Math.min(STAGE_W - 66, Math.round(xSpacing * (col + 1) + rowSway)));
      const cy = Math.round(topPad + row * rowPitch + colArc);
      return {
        cluster,
        cx,
        cy,
        isHub: cluster.experiences.length > 1
      };
    });

    const rowsCount = Math.ceil(clusters.length / cols);
    const stageH = Math.max(220, topPad + (rowsCount - 1) * rowPitch + Math.round(76 * scaleRem));

    // Draw clean, uniform solid curved edges ONLY for real mechanism/prerequisite links
    // (capped to nearest 2 connections per node so islands stay airy and legible)
    const candidateEdges: Array<{ i: number; j: number; dist: number; sharedMech: boolean }> = [];
    for (let i = 0; i < positioned.length; i++) {
      for (let j = i + 1; j < positioned.length; j++) {
        const a = positioned[i];
        const b = positioned[j];
        let sharedMech = false;
        let linkedPrereq = false;
        for (const ma of a.cluster.mechanismIds) {
          if (b.cluster.mechanismIds.has(ma)) {
            sharedMech = true;
            break;
          }
          for (const mb of b.cluster.mechanismIds) {
            if (prereqPairs.has(`${ma}->${mb}`)) {
              linkedPrereq = true;
            }
          }
        }
        if (!sharedMech && !linkedPrereq) continue;
        const dist = Math.hypot(a.cx - b.cx, a.cy - b.cy);
        if (dist > 220) continue;
        candidateEdges.push({ i, j, dist, sharedMech });
      }
    }
    candidateEdges.sort((a, b) => Number(b.sharedMech) - Number(a.sharedMech) || a.dist - b.dist);

    const degree = new Array<number>(positioned.length).fill(0);
    const edgePaths: string[] = [];
    for (const edge of candidateEdges) {
      if (degree[edge.i] >= 2 || degree[edge.j] >= 2) continue;
      degree[edge.i] += 1;
      degree[edge.j] += 1;
      const a = positioned[edge.i];
      const b = positioned[edge.j];
      const mx = (a.cx + b.cx) / 2;
      const my = (a.cy + b.cy) / 2 - 12;
      edgePaths.push(
        `<path class="atlas-edge" d="M ${a.cx} ${a.cy} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${b.cx} ${b.cy}" style="stroke:${threadColor}" />`
      );
    }

    const unlockedInIsland = clusters.filter((c) => c.unlocked).length;
    const nodesHtml = positioned
      .map((p) => {
        const leftPct = ((p.cx / STAGE_W) * 100).toFixed(2);
        const topPct = ((p.cy / stageH) * 100).toFixed(2);
        const count = p.cluster.experiences.length;
        const labelShort = shortMapLabel(p.cluster.label);
        const unlocked = p.cluster.unlocked;
        const isMissionTarget = options.highlightedObjects?.has(p.cluster.objectId) ?? false;
        const ariaLabel = unlocked
          ? count > 1
            ? `${p.cluster.label} (${count} découvertes)`
            : `${p.cluster.label} : ${p.cluster.experiences[0].title}`
          : `${p.cluster.label} — à débloquer en explorant`;
        return `<button type="button" class="atlas-node${p.isHub ? " is-hub" : ""}${unlocked ? " is-unlocked" : " is-locked"}${isMissionTarget ? " is-mission-target" : ""}" data-atlas-object="${escapeHtml(p.cluster.objectId)}" data-unlocked="${unlocked ? "true" : "false"}" style="left:${leftPct}%;top:${topPct}%" aria-label="${escapeHtml(ariaLabel)}">
          <span class="atlas-node-medallion">
            ${p.cluster.thumb ? `<img class="atlas-node-thumb" src="${escapeHtml(p.cluster.thumb)}" alt="" aria-hidden="true" loading="lazy" />` : `<span class="atlas-node-dot" aria-hidden="true"></span>`}
            ${isMissionTarget ? `<span class="atlas-node-mission-pip" title="Dans cette mission" aria-hidden="true">★</span>` : ""}
            ${unlocked
              ? `${count > 1 ? `<span class="atlas-node-count" aria-hidden="true">${count}</span>` : ""}${p.cluster.hasActivity ? `<span class="atlas-node-star" title="Atelier à deux" aria-hidden="true">★</span>` : ""}`
              : `<span class="atlas-node-lock" aria-hidden="true">?</span>`}
          </span>
          <span class="atlas-node-label">${escapeHtml(labelShort)}</span>
        </button>`;
      })
      .join("");

    htmlParts.push(`
      <section class="atlas-island atlas-island-slide" data-domain="${escapeHtml(domain)}" data-slide-index="${slideIndex}" aria-label="${escapeHtml(domainTitle)}">
        <header class="atlas-island-head">
          <div class="atlas-island-title-wrap">
            <span class="domain-dot" data-domain="${escapeHtml(domain)}" aria-hidden="true"></span>
            <h3>${escapeHtml(domainTitle)}</h3>
          </div>
          <span class="atlas-island-progress"><span aria-hidden="true">${unlockedInIsland} / ${clusters.length}</span><span class="sr-only">${unlockedInIsland} sur ${clusters.length} débloqués</span></span>
        </header>
        <div class="atlas-stage-scroll">
          <div class="atlas-stage" style="height:${stageH}px">
            <svg class="atlas-edges-svg" viewBox="0 0 ${STAGE_W} ${stageH}" preserveAspectRatio="none" aria-hidden="true">
              ${edgePaths.join("")}
            </svg>
            ${nodesHtml}
          </div>
        </div>
      </section>
    `);
  });

  htmlParts.push("</div>");
  container.innerHTML = htmlParts.join("");

  const carousel = container.querySelector<HTMLElement>("#atlas-carousel")!;
  const slides = [...carousel.querySelectorAll<HTMLElement>(".atlas-island-slide")];

  const scrollToDomain = (domain: string, smooth = true) => {
    const target = slides.find((s) => s.dataset.domain === domain);
    if (!target) return;
    const targetLeft = Math.max(0, target.offsetLeft - (carousel.clientWidth - target.clientWidth) / 2);
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    carousel.scrollTo({ left: targetLeft, behavior: smooth && !reduced ? "smooth" : "auto" });
  };

  carousel.querySelectorAll<HTMLButtonElement>("[data-atlas-object]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const objId = btn.dataset.atlasObject;
      const cluster = objId ? byObject.get(objId) : undefined;
      if (cluster) options.onSelectObject(cluster);
    });
  });

  let lastReportedDomain = options.activeDomain && orderedDomains.includes(options.activeDomain)
    ? options.activeDomain
    : orderedDomains[0];

  const detectCenteredSlide = () => {
    activeScrollDebounce = null;
    if (!carousel.isConnected) return;
    const center = carousel.scrollLeft + carousel.clientWidth / 2;
    let bestDomain = lastReportedDomain;
    let bestDist = Infinity;
    for (const slide of slides) {
      const slideCenter = slide.offsetLeft + slide.clientWidth / 2;
      const dist = Math.abs(slideCenter - center);
      if (dist < bestDist) {
        bestDist = dist;
        bestDomain = slide.dataset.domain ?? bestDomain;
      }
    }
    if (bestDomain && bestDomain !== lastReportedDomain) {
      lastReportedDomain = bestDomain;
      options.onActiveDomainChange?.(bestDomain);
    }
  };

  carousel.addEventListener(
    "scroll",
    () => {
      if (activeScrollDebounce !== null) window.clearTimeout(activeScrollDebounce);
      activeScrollDebounce = window.setTimeout(detectCenteredSlide, 70);
    },
    { passive: true }
  );

  if (lastReportedDomain && lastReportedDomain !== orderedDomains[0]) {
    requestAnimationFrame(() => scrollToDomain(lastReportedDomain, false));
  }

  return { domains: orderedDomains, scrollToDomain };
}
