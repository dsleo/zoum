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
  mechanismIds: Set<string>;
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

const DOMAIN_STYLES: Record<
  string,
  { accent: string; thread: string; subtitle: string }
> = {
  heat_and_matter: {
    accent: "#ad4029",
    thread: "#d94f30",
    subtitle: "Chaud, froid, vapeur & matière"
  },
  light_and_optics: {
    accent: "#8a610c",
    thread: "#d69e24",
    subtitle: "Couleurs, reflets & rayons"
  },
  fluids_and_pressure: {
    accent: "#2d6447",
    thread: "#3f7d5b",
    subtitle: "Air, eau, pression & vol"
  },
  electricity_and_magnetism: {
    accent: "#294f9f",
    thread: "#3b66c2",
    subtitle: "Ondes, aimants & courants"
  }
};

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
 * Renders an interactive, tactile Atelier Pop-Up constellation graph of everyday objects
 * grouped into 4 domain islands with curved SVG connections between objects that share
 * a mechanism or prerequisite relationship in the knowledge graph.
 */
export function renderAtlasGraphMap(
  container: HTMLElement,
  experiences: Experience[],
  nodesMap: Map<string, MechanismNode>,
  options: {
    domainNames: Record<string, string>;
    objectLabel: (id: string) => string;
    learningMode: "duo" | "kid";
    onSelectObject: (cluster: AtlasObjectCluster) => void;
  }
): void {
  // Group experiences by physical object (so Réfrigérateur / Verre d'eau appear as one rich node)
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
      '<p class="map-empty-state">Aucun objet trouvé pour ce filtre. Essayez «\u00A0Tous\u00A0» ou cochez «\u00A0Afficher tous les âges\u00A0».</p>';
    return;
  }

  // Group into ordered domain islands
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

  // Build prerequisite adjacency lookup from the real mechanism DAG
  const prereqPairs = new Set<string>();
  for (const node of nodesMap.values()) {
    for (const pre of node.prerequisites ?? []) {
      prereqPairs.add(`${pre}->${node.id}`);
      prereqPairs.add(`${node.id}->${pre}`);
    }
  }

  const STAGE_W = 360;
  const htmlParts: string[] = ['<div class="atlas-constellation">'];

  for (const domain of orderedDomains) {
    const clusters = islands.get(domain)!;
    // Place flagship / multi-discovery hubs first so they anchor the visual rhythm
    clusters.sort((a, b) => {
      const scoreA = a.experiences.length * 3 + (a.hasActivity ? 1 : 0);
      const scoreB = b.experiences.length * 3 + (b.hasActivity ? 1 : 0);
      return scoreB - scoreA || a.label.localeCompare(b.label, "fr");
    });

    const style = DOMAIN_STYLES[domain] ?? {
      accent: "#294f9f",
      thread: "#4b6cb7",
      subtitle: "Découvertes du quotidien"
    };
    const domainTitle = options.domainNames[domain] ?? domain;

    // Position nodes in organic staggered 3-column constellation rows (zero overlap)
    const cols = clusters.length <= 2 ? clusters.length : 3;
    const rowPitch = 114;
    const topPad = 56;
    const positioned: PositionedNode[] = clusters.map((cluster, idx) => {
      const row = Math.floor(idx / cols);
      const col = idx % cols;
      const itemsInRow = Math.min(cols, clusters.length - row * cols);
      const xSpacing = STAGE_W / (itemsInRow + 1);
      // Gentle alternating horizontal & vertical constellation sway
      const rowSway = itemsInRow === 3 ? (row % 2 === 1 ? 8 : -6) : 0;
      const colArc = itemsInRow === 3 ? (col === 1 ? -11 : 7) : col === 0 ? -4 : 6;
      const cx = Math.max(54, Math.min(STAGE_W - 54, Math.round(xSpacing * (col + 1) + rowSway)));
      const cy = Math.round(topPad + row * rowPitch + colArc);
      return {
        cluster,
        cx,
        cy,
        isHub: cluster.experiences.length > 1
      };
    });

    const rowsCount = Math.ceil(clusters.length / cols);
    const stageH = Math.max(140, topPad + (rowsCount - 1) * rowPitch + 72);

    // Build clean, airy curved SVG graph edges (capped to nearest 2 links per node so dense
    // islands read like a calm star-chart instead of a spiderweb):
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
    const connected = new Set<number>();
    for (const edge of candidateEdges) {
      if (degree[edge.i] >= 2 || degree[edge.j] >= 2) continue;
      degree[edge.i] += 1;
      degree[edge.j] += 1;
      connected.add(edge.i);
      connected.add(edge.j);
      const a = positioned[edge.i];
      const b = positioned[edge.j];
      const mx = (a.cx + b.cx) / 2;
      const my = (a.cy + b.cy) / 2 - (edge.sharedMech ? 14 : -12);
      const cls = edge.sharedMech ? "atlas-edge is-shared" : "atlas-edge is-prereq";
      edgePaths.push(
        `<path class="${cls}" d="M ${a.cx} ${a.cy} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${b.cx} ${b.cy}" stroke="${style.thread}" />`
      );
    }

    // Connect any standalone node softly to its nearest neighbor so the island feels cohesive
    for (let i = 0; i < positioned.length; i++) {
      if (connected.has(i) || positioned.length < 2) continue;
      let bestJ = i === 0 ? 1 : i - 1;
      let bestDist = Infinity;
      for (let j = 0; j < positioned.length; j++) {
        if (i === j) continue;
        const d = Math.hypot(positioned[i].cx - positioned[j].cx, positioned[i].cy - positioned[j].cy);
        if (d < bestDist) {
          bestDist = d;
          bestJ = j;
        }
      }
      const a = positioned[i];
      const b = positioned[bestJ];
      const mx = (a.cx + b.cx) / 2;
      const my = (a.cy + b.cy) / 2 + 10;
      edgePaths.push(
        `<path class="atlas-edge is-soft" d="M ${a.cx} ${a.cy} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${b.cx} ${b.cy}" stroke="${style.thread}" />`
      );
    }

    const nodesHtml = positioned
      .map((p) => {
        const leftPct = ((p.cx / STAGE_W) * 100).toFixed(2);
        const topPct = ((p.cy / stageH) * 100).toFixed(2);
        const count = p.cluster.experiences.length;
        const labelShort = shortMapLabel(p.cluster.label);
        const ariaLabel =
          count > 1
            ? `${p.cluster.label} (${count} découvertes)`
            : `${p.cluster.label} : ${p.cluster.experiences[0].title}`;
        return `<button type="button" class="atlas-node${p.isHub ? " is-hub" : ""}" data-atlas-object="${escapeHtml(p.cluster.objectId)}" style="left:${leftPct}%;top:${topPct}%" aria-label="${escapeHtml(ariaLabel)}">
          <span class="atlas-node-medallion">
            ${p.cluster.thumb ? `<img class="atlas-node-thumb" src="${escapeHtml(p.cluster.thumb)}" alt="" aria-hidden="true" loading="lazy" />` : `<span class="atlas-node-dot" aria-hidden="true"></span>`}
            ${count > 1 ? `<span class="atlas-node-count" aria-hidden="true">${count}</span>` : ""}
            ${p.cluster.hasActivity ? `<span class="atlas-node-star" title="Atelier à deux" aria-hidden="true">★</span>` : ""}
          </span>
          <span class="atlas-node-label">${escapeHtml(labelShort)}</span>
        </button>`;
      })
      .join("");

    htmlParts.push(`
      <section class="atlas-island" data-domain="${escapeHtml(domain)}" aria-label="${escapeHtml(domainTitle)}">
        <header class="atlas-island-head">
          <div class="atlas-island-title-wrap">
            <span class="domain-dot" data-domain="${escapeHtml(domain)}" aria-hidden="true"></span>
            <h3>${escapeHtml(domainTitle)}</h3>
          </div>
          <span class="atlas-island-count">${clusters.length} objet${clusters.length > 1 ? "s" : ""}</span>
        </header>
        <p class="atlas-island-sub">${escapeHtml(style.subtitle)}</p>
        <div class="atlas-stage" style="height:${stageH}px">
          <svg class="atlas-edges-svg" viewBox="0 0 ${STAGE_W} ${stageH}" preserveAspectRatio="none" aria-hidden="true">
            <circle cx="${STAGE_W * 0.5}" cy="${stageH * 0.5}" r="${Math.min(STAGE_W, stageH) * 0.42}" fill="none" stroke="${style.thread}" stroke-opacity="0.14" stroke-width="1.2" stroke-dasharray="3 6" />
            ${edgePaths.join("")}
          </svg>
          ${nodesHtml}
        </div>
      </section>
    `);
  }

  htmlParts.push("</div>");
  container.innerHTML = htmlParts.join("");

  container.querySelectorAll<HTMLButtonElement>("[data-atlas-object]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const objId = btn.dataset.atlasObject;
      const cluster = objId ? byObject.get(objId) : undefined;
      if (cluster) options.onSelectObject(cluster);
    });
  });
}
