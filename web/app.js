const TIERS = [
  { key: "age_5_7", label: "5–7" },
  { key: "age_8_10", label: "8–10" },
  { key: "age_11_13", label: "11–13" },
  { key: "high_school", label: "High School" },
  { key: "undergrad", label: "Undergrad" }
];

const DOMAIN_META = {
  heat_and_matter: { title: "Heat & Matter", color: "oklch(57% 0.175 36)" },
  light_and_optics: { title: "Light & Optics", color: "oklch(49% 0.145 252)" },
  electricity_and_magnetism: { title: "Electricity & Magnetism", color: "oklch(52% 0.135 168)" },
  fluids_and_pressure: { title: "Fluids & Pressure", color: "oklch(54% 0.125 210)" }
};

/**
 * Curated everyday viewfinder scenes (Tier-1 2D prototype).
 * Coordinates [x, y] are percentages matching the illustrated SVG tableaux.
 */
const SCENES = {
  kitchen: {
    name: "Kitchen & Stove",
    anchors: [
      { object: "refrigerator", label: "Refrigerator", x: 15, y: 48 },
      { object: "microwave_oven", label: "Microwave Oven", x: 38, y: 31 },
      { object: "pot_of_water", label: "Pot of Water", x: 63, y: 44 },
      { object: "induction_cooktop", label: "Induction Cooktop", x: 63, y: 63 },
      { object: "metal_spoon", label: "Metal Spoon", x: 78, y: 54 },
      { object: "glass_of_water", label: "Glass of Water", x: 87, y: 60 }
    ],
    svg: `
      <svg viewBox="0 0 1200 750" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="kWall" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#e8e1d5"/>
            <stop offset="100%" stop-color="#d5cab9"/>
          </linearGradient>
          <linearGradient id="kCounter" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#5d574f"/>
            <stop offset="100%" stop-color="#3c3832"/>
          </linearGradient>
          <linearGradient id="kFridge" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#f2efe9"/>
            <stop offset="80%" stop-color="#ded8cd"/>
            <stop offset="100%" stop-color="#c3bbb0"/>
          </linearGradient>
        </defs>
        <!-- Warm kitchen wall & tiled backsplash -->
        <rect width="1200" height="750" fill="url(#kWall)"/>
        <rect x="290" y="340" width="910" height="165" fill="#ede7dc" opacity="0.72"/>
        <g stroke="#d3c9b9" stroke-width="1.5" opacity="0.7">
          <line x1="290" y1="395" x2="1200" y2="395"/>
          <line x1="290" y1="450" x2="1200" y2="450"/>
          <line x1="420" y1="340" x2="420" y2="505"/>
          <line x1="560" y1="340" x2="560" y2="505"/>
          <line x1="700" y1="340" x2="700" y2="505"/>
          <line x1="840" y1="340" x2="840" y2="505"/>
          <line x1="980" y1="340" x2="980" y2="505"/>
        </g>

        <!-- Countertop & lower cabinets -->
        <rect x="285" y="485" width="915" height="30" fill="url(#kCounter)"/>
        <rect x="285" y="515" width="915" height="235" fill="#776d60"/>
        <rect x="310" y="540" width="230" height="185" rx="4" fill="#6a6054" stroke="#544b41" stroke-width="2"/>
        <rect x="565" y="540" width="290" height="185" rx="4" fill="#6a6054" stroke="#544b41" stroke-width="2"/>
        <rect x="880" y="540" width="285" height="185" rx="4" fill="#6a6054" stroke="#544b41" stroke-width="2"/>

        <!-- Refrigerator (left, x~15%) -->
        <rect x="64" y="102" width="206" height="598" rx="14" fill="url(#kFridge)" stroke="#9a9387" stroke-width="3"/>
        <line x1="64" y1="305" x2="270" y2="305" stroke="#a69e92" stroke-width="3"/>
        <rect x="240" y="170" width="9" height="96" rx="4" fill="#8b847a"/>
        <rect x="240" y="340" width="9" height="130" rx="4" fill="#8b847a"/>
        <!-- Subtle warm rear coil hint -->
        <rect x="52" y="160" width="12" height="390" rx="4" fill="#c9724b" opacity="0.45"/>

        <!-- Upper shelf & Microwave Oven (x~38%, y~31%) -->
        <rect x="320" y="310" width="265" height="14" rx="3" fill="#5b5146"/>
        <rect x="336" y="164" width="234" height="146" rx="10" fill="#2c333c" stroke="#1a2027" stroke-width="3"/>
        <rect x="352" y="182" width="148" height="108" rx="5" fill="#182028" stroke="#4d5764" stroke-width="2"/>
        <!-- Perforated Faraday mesh pattern -->
        <g fill="#5b6673" opacity="0.45">
          <circle cx="378" cy="212" r="2"/><circle cx="398" cy="212" r="2"/><circle cx="418" cy="212" r="2"/><circle cx="438" cy="212" r="2"/><circle cx="458" cy="212" r="2"/>
          <circle cx="378" cy="236" r="2"/><circle cx="398" cy="236" r="2"/><circle cx="418" cy="236" r="2"/><circle cx="438" cy="236" r="2"/><circle cx="458" cy="236" r="2"/>
          <circle cx="378" cy="260" r="2"/><circle cx="398" cy="260" r="2"/><circle cx="418" cy="260" r="2"/><circle cx="438" cy="260" r="2"/><circle cx="458" cy="260" r="2"/>
        </g>
        <rect x="514" y="190" width="40" height="22" rx="3" fill="#203b31" stroke="#456e5f"/>
        <text x="520" y="206" fill="#7be0b4" font-family="monospace" font-size="13">01:30</text>
        <circle cx="534" cy="245" r="14" fill="#3f4956" stroke="#6d7887"/>

        <!-- Induction Cooktop glass surface (x~63%, y~63%) -->
        <polygon points="618,452 885,452 918,505 588,505" fill="#1e242c" stroke="#3d4652" stroke-width="2"/>
        <ellipse cx="755" cy="476" rx="92" ry="18" fill="none" stroke="#cf7650" stroke-width="2" stroke-dasharray="6 4"/>

        <!-- Steel Pot of Water simmering/boiling (x~63%, y~44%) -->
        <path d="M 676 340 L 676 462 Q 676 474 690 474 L 820 474 Q 834 474 834 462 L 834 340 Z" fill="#9ea8b2" stroke="#5f6973" stroke-width="3"/>
        <ellipse cx="755" cy="340" rx="79" ry="15" fill="#4f83a8" stroke="#6c7782" stroke-width="3"/>
        <path d="M 676 376 C 646 376 646 410 676 410" fill="none" stroke="#5f6973" stroke-width="7" stroke-linecap="round"/>
        <path d="M 834 376 C 864 376 864 410 834 410" fill="none" stroke="#5f6973" stroke-width="7" stroke-linecap="round"/>
        <!-- Steam plumes -->
        <g stroke="#ffffff" stroke-opacity="0.65" stroke-width="4" stroke-linecap="round" fill="none">
          <path d="M 720 318 Q 708 282 726 248 T 720 185"/>
          <path d="M 758 312 Q 772 272 752 232 T 764 166"/>
          <path d="M 792 320 Q 804 286 788 254 T 798 196"/>
        </g>

        <!-- Soup Bowl + Metal Spoon (x~78%, y~54%) -->
        <path d="M 885 432 Q 935 486 985 432 Z" fill="#c76847" stroke="#8f452d" stroke-width="2.5"/>
        <ellipse cx="935" cy="432" rx="50" ry="10" fill="#d9944c"/>
        <line x1="942" y1="432" x2="982" y2="362" stroke="#b9c3cc" stroke-width="7" stroke-linecap="round"/>

        <!-- Glass of Water with Straw & Condensation (x~87%, y~60%) -->
        <polygon points="1014,368 1076,368 1068,478 1022,478" fill="rgba(130,200,240,0.42)" stroke="#eef6fb" stroke-width="3"/>
        <polygon points="1018,408 1072,408 1068,478 1022,478" fill="rgba(76,168,224,0.52)"/>
        <!-- Refracted bent straw -->
        <line x1="1062" y1="330" x2="1044" y2="408" stroke="#f0c859" stroke-width="6" stroke-linecap="round"/>
        <line x1="1038" y1="412" x2="1031" y2="472" stroke="#f0c859" stroke-width="6" stroke-linecap="round"/>
        <!-- Condensation droplets -->
        <g fill="#ffffff" opacity="0.8">
          <circle cx="1028" cy="428" r="2.5"/><circle cx="1060" cy="438" r="2"/><circle cx="1048" cy="456" r="2.5"/>
        </g>
      </svg>
    `
  },
  window_sky: {
    name: "Sky & Patio",
    anchors: [
      { object: "sky", label: "Sky", x: 52, y: 24 },
      { object: "soap_bubble", label: "Soap Bubble", x: 31, y: 49 },
      { object: "glass_prism", label: "Glass Prism", x: 54, y: 66 },
      { object: "suction_cup", label: "Suction Cup", x: 18, y: 42 },
      { object: "heat_pump", label: "Heat Pump", x: 82, y: 69 },
      { object: "drinking_straw", label: "Drinking Straw", x: 70, y: 74 }
    ],
    svg: `
      <svg viewBox="0 0 1200 750" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#2c6db8"/>
            <stop offset="56%" stop-color="#7ab3e6"/>
            <stop offset="86%" stop-color="#f2b679"/>
            <stop offset="100%" stop-color="#e38252"/>
          </linearGradient>
          <radialGradient id="bubbleGrad" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stop-color="#ffffff" stop-opacity="0.85"/>
            <stop offset="35%" stop-color="#9be7ff" stop-opacity="0.38"/>
            <stop offset="70%" stop-color="#ff9ee2" stop-opacity="0.35"/>
            <stop offset="100%" stop-color="#ffd97d" stop-opacity="0.55"/>
          </radialGradient>
        </defs>
        <!-- Atmospheric sky gradient (blue zenith to amber sunset horizon) -->
        <rect width="1200" height="520" fill="url(#skyGrad)"/>
        <!-- Faint rainbow arc hint on right sky -->
        <path d="M 520 420 A 280 280 0 0 1 1080 420" fill="none" stroke="#ff6b57" stroke-width="5" opacity="0.28"/>
        <path d="M 526 420 A 274 274 0 0 1 1074 420" fill="none" stroke="#ffd166" stroke-width="5" opacity="0.28"/>
        <path d="M 532 420 A 268 268 0 0 1 1068 420" fill="none" stroke="#58b4ff" stroke-width="5" opacity="0.28"/>

        <!-- Distant hills & patio deck -->
        <path d="M 0 445 Q 260 390 540 432 T 1200 415 L 1200 520 L 0 520 Z" fill="#536b5e"/>
        <rect x="0" y="510" width="1200" height="240" fill="#cfc3b0"/>
        <line x1="0" y1="510" x2="1200" y2="510" stroke="#9b8f7c" stroke-width="4"/>

        <!-- Window frame on left with rubber Suction Cup (x~18%, y~42%) -->
        <rect x="0" y="0" width="280" height="520" fill="rgba(255,255,255,0.09)" stroke="#4c4740" stroke-width="16"/>
        <circle cx="216" cy="315" r="24" fill="rgba(235,244,250,0.75)" stroke="#627280" stroke-width="3"/>
        <path d="M 216 315 L 216 354 Q 216 368 202 368" fill="none" stroke="#4c5866" stroke-width="5" stroke-linecap="round"/>

        <!-- Floating Iridescent Soap Bubble (x~31%, y~49%) -->
        <circle cx="372" cy="368" r="64" fill="url(#bubbleGrad)" stroke="rgba(255,255,255,0.85)" stroke-width="2.5"/>
        <ellipse cx="350" cy="342" rx="18" ry="10" transform="rotate(-28 350 342)" fill="#ffffff" opacity="0.72"/>

        <!-- Patio wooden table with Glass Prism & Iced Drink Straw -->
        <rect x="520" y="512" width="380" height="22" rx="4" fill="#8b6b4d" stroke="#5e4630" stroke-width="2"/>
        <!-- Triangular Glass Prism casting rainbow band (x~54%, y~66%) -->
        <polygon points="648,430 600,512 696,512" fill="rgba(230,246,255,0.58)" stroke="#ffffff" stroke-width="3"/>
        <polygon points="678,476 768,512 732,512" fill="rgba(255,140,90,0.4)"/>
        <polygon points="676,482 752,512 712,512" fill="rgba(90,190,255,0.4)"/>

        <!-- Drink & Straw (x~70%, y~74%) -->
        <polygon points="814,446 864,446 856,512 822,512" fill="rgba(230,130,90,0.68)" stroke="#fff" stroke-width="2.5"/>
        <line x1="840" y1="506" x2="854" y2="396" stroke="#f7f4ec" stroke-width="7" stroke-linecap="round"/>

        <!-- Outdoor Heat Pump Fan Unit (x~82%, y~69%) -->
        <rect x="910" y="388" width="215" height="225" rx="10" fill="#e2ddd3" stroke="#857f75" stroke-width="3"/>
        <circle cx="998" cy="500" r="68" fill="#28313b" stroke="#6e7782" stroke-width="4"/>
        <!-- Fan blades -->
        <g fill="#5b6673">
          <ellipse cx="998" cy="466" rx="16" ry="30"/>
          <ellipse cx="968" cy="518" rx="16" ry="30" transform="rotate(120 968 518)"/>
          <ellipse cx="1028" cy="518" rx="16" ry="30" transform="rotate(240 1028 518)"/>
        </g>
        <circle cx="998" cy="500" r="14" fill="#a2adb8"/>
        <!-- Louver grille -->
        <g stroke="#969086" stroke-width="3">
          <line x1="1084" y1="420" x2="1112" y2="420"/>
          <line x1="1084" y1="440" x2="1112" y2="440"/>
          <line x1="1084" y1="460" x2="1112" y2="460"/>
          <line x1="1084" y1="480" x2="1112" y2="480"/>
        </g>
      </svg>
    `
  }
};

const state = {
  allGraph: null,
  canonGraph: null,
  observableIndex: [],
  stage1Objects: [],
  stage2States: {},
  corpus: "all", // "all" | "canon"
  mode: "viewfinder", // "viewfinder" | "graph"
  scene: "kitchen", // "kitchen" | "window_sky" | "camera"
  selectedMechanismId: null,
  selectedTrigger: null, // { object, state, visual_cue }
  tierIndex: 2, // 11-13 default
  showCallouts: true,
  cameraStream: null
};

const el = {
  tabViewfinder: document.getElementById("tab-viewfinder"),
  tabGraph: document.getElementById("tab-graph"),
  viewfinderPanel: document.getElementById("viewfinder-panel"),
  graphPanel: document.getElementById("graph-panel"),
  sceneButtons: document.querySelectorAll(".scene-btn"),
  sceneCanvas: document.getElementById("scene-canvas"),
  cameraVideo: document.getElementById("camera-video"),
  cameraDock: document.getElementById("camera-dock"),
  cameraDockChips: document.getElementById("camera-dock-chips"),
  viewfinderFrame: document.getElementById("viewfinder-frame"),
  anchorLayer: document.getElementById("anchor-layer"),
  reticlePill: document.getElementById("reticle-pill"),
  stageTelemetry: document.getElementById("stage-telemetry"),
  stage2Popover: document.getElementById("stage2-popover"),
  abstentionToast: document.getElementById("abstention-toast"),
  closeAbstention: document.getElementById("close-abstention"),
  arOverlayLayer: document.getElementById("ar-overlay-layer"),
  arMetaChip: document.getElementById("ar-meta-chip"),
  arSvgImg: document.getElementById("ar-svg-img"),
  arCalloutsLayer: document.getElementById("ar-callouts-layer"),
  toggleCallouts: document.getElementById("toggle-callouts"),
  closeOverlay: document.getElementById("close-overlay"),
  globalSearch: document.getElementById("global-search"),
  searchResults: document.getElementById("search-results"),
  btnCorpusAll: document.getElementById("btn-corpus-all"),
  btnCorpusCanon: document.getElementById("btn-corpus-canon"),
  countAll: document.getElementById("count-all"),
  countCanon: document.getElementById("count-canon"),
  dagColumns: document.getElementById("dag-columns"),
  dagEdgesSvg: document.getElementById("dag-edges-svg"),
  domainLegend: document.getElementById("domain-legend"),
  inspectorEmpty: document.getElementById("inspector-empty"),
  inspectorContent: document.getElementById("inspector-content"),
  quickPickList: document.getElementById("quick-pick-list"),
  safetyGate: document.getElementById("safety-gate"),
  safetyLevelTag: document.getElementById("safety-level-tag"),
  safetyRulesList: document.getElementById("safety-rules-list"),
  inspectorDomain: document.getElementById("inspector-domain"),
  inspectorAudit: document.getElementById("inspector-audit"),
  inspectorMinAge: document.getElementById("inspector-min-age"),
  inspectorTitle: document.getElementById("inspector-title"),
  triggerContext: document.getElementById("trigger-context"),
  tierRange: document.getElementById("tier-range"),
  tierStops: document.querySelectorAll(".tier-stop"),
  tierSyncHint: document.getElementById("tier-sync-hint"),
  explanationBody: document.getElementById("explanation-body"),
  mythCard: document.getElementById("myth-card"),
  mythList: document.getElementById("myth-list"),
  observableList: document.getElementById("observable-list"),
  prereqGroup: document.getElementById("prereq-group"),
  unlocksGroup: document.getElementById("unlocks-group"),
  auditBody: document.getElementById("audit-body")
};

function activeNodesList() {
  const graph = state.corpus === "canon" ? state.canonGraph : state.allGraph;
  return graph ? graph.nodes : [];
}

function activeNodesMap() {
  const map = new Map();
  for (const node of activeNodesList()) {
    map.set(node.id, node);
  }
  return map;
}

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * Lightweight readable inline math formatter for $...$ expressions (no heavy runtime required).
 */
function formatRichText(raw) {
  const escaped = escapeHtml(raw);
  return escaped.replace(/\$([^$]+)\$/g, (_, expr) => {
    const pretty = expr
      .replaceAll("\\text{", "")
      .replaceAll("\\mathbf{", "")
      .replaceAll("\\boldsymbol{", "")
      .replaceAll("\\frac{1}{2}", "½")
      .replaceAll("\\tfrac{1}{2}", "½")
      .replaceAll("\\frac{1}{3}", "⅓")
      .replaceAll("\\Delta", "Δ")
      .replaceAll("\\lambda", "λ")
      .replaceAll("\\omega", "ω")
      .replaceAll("\\theta", "θ")
      .replaceAll("\\rho", "ρ")
      .replaceAll("\\alpha", "α")
      .replaceAll("\\beta", "β")
      .replaceAll("\\gamma", "γ")
      .replaceAll("\\mu", "μ")
      .replaceAll("\\nu", "ν")
      .replaceAll("\\sigma", "σ")
      .replaceAll("\\varepsilon", "ε")
      .replaceAll("\\epsilon", "ε")
      .replaceAll("\\tau", "τ")
      .replaceAll("\\pi", "π")
      .replaceAll("\\Phi", "Φ")
      .replaceAll("\\Omega", "Ω")
      .replaceAll("\\nabla", "∇")
      .replaceAll("\\partial", "∂")
      .replaceAll("\\times", "×")
      .replaceAll("\\cdot", "·")
      .replaceAll("\\approx", "≈")
      .replaceAll("\\propto", "∝")
      .replaceAll("\\le", "≤")
      .replaceAll("\\ll", "≪")
      .replaceAll("\\gg", "≫")
      .replaceAll("\\sim", "~")
      .replaceAll("\\rightarrow", "→")
      .replaceAll("\\mathcal{E}", "ℰ")
      .replaceAll("\\,", " ")
      .replaceAll("{", "")
      .replaceAll("}", "");
    return `<span class="math-inline">${pretty}</span>`;
  });
}

function prettySnake(id) {
  return id
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function resolveCalloutLabel(callout, tierIndex) {
  const labels = callout.labels || {};
  const preferred = TIERS[tierIndex].key;
  if (labels[preferred]) return labels[preferred];
  // Fallback to closest lower or higher defined tier
  for (let delta = 1; delta < TIERS.length; delta++) {
    if (tierIndex - delta >= 0 && labels[TIERS[tierIndex - delta].key]) {
      return labels[TIERS[tierIndex - delta].key];
    }
    if (tierIndex + delta < TIERS.length && labels[TIERS[tierIndex + delta].key]) {
      return labels[TIERS[tierIndex + delta].key];
    }
  }
  return Object.values(labels)[0] || callout.id;
}

function getStatesForObject(objectId) {
  const nodesMap = activeNodesMap();
  const matches = [];
  for (const entry of state.observableIndex) {
    if (entry.object === objectId && nodesMap.has(entry.mechanism_id)) {
      matches.push({
        ...entry,
        mechanism_title: nodesMap.get(entry.mechanism_id).title
      });
    }
  }
  return matches;
}

/* ---------- Viewfinder & Scene Rendering ---------- */

function stopCamera() {
  if (state.cameraStream) {
    for (const track of state.cameraStream.getTracks()) {
      track.stop();
    }
    state.cameraStream = null;
  }
  el.cameraVideo.srcObject = null;
  el.cameraVideo.hidden = true;
}

async function startCamera() {
  el.sceneCanvas.innerHTML = "";
  el.anchorLayer.innerHTML = "";
  el.cameraDock.hidden = false;
  el.stageTelemetry.textContent = "Live camera · select an object below to pin Tier-1 AR";
  renderCameraDock();

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    el.sceneCanvas.innerHTML = `<div style="display:grid;place-items:center;height:100%;color:#e8e4dc;padding:2rem;text-align:center;">
      <div><strong>Camera unavailable in this browser context.</strong><p style="opacity:0.75;font-size:0.85rem;">Use HTTPS or localhost with camera permission, or select an illustrated scene above.</p></div>
    </div>`;
    return;
  }

  try {
    state.cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
      audio: false
    });
    el.cameraVideo.srcObject = state.cameraStream;
    el.cameraVideo.hidden = false;
    await el.cameraVideo.play();
  } catch (err) {
    el.sceneCanvas.innerHTML = `<div style="display:grid;place-items:center;height:100%;color:#e8e4dc;padding:2rem;text-align:center;">
      <div><strong>Camera permission declined or unavailable</strong><p style="opacity:0.75;font-size:0.85rem;">You can still pin any mechanism AR overlay below or switch back to a curated scene.</p></div>
    </div>`;
  }
}

function renderCameraDock() {
  const arNodes = activeNodesList().filter((n) => n.ar_overlay);
  el.cameraDockChips.innerHTML = arNodes
    .map(
      (n) =>
        `<button type="button" class="camera-dock-chip" data-mech="${n.id}">${escapeHtml(n.title)}</button>`
    )
    .join("");
  el.cameraDockChips.querySelectorAll(".camera-dock-chip").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const mechId = btn.dataset.mech;
      const node = activeNodesMap().get(mechId);
      const firstObs = node?.observables?.[0] || null;
      selectMechanism(mechId, firstObs, true);
    });
  });
}

function renderScene() {
  hideStage2Popover();
  hideAbstention();

  if (state.scene === "camera") {
    startCamera();
    return;
  }

  stopCamera();
  el.cameraDock.hidden = true;

  const sceneDef = SCENES[state.scene];
  el.sceneCanvas.innerHTML = sceneDef.svg;
  el.anchorLayer.innerHTML = "";
  el.stageTelemetry.textContent = `Stage 1 tracking ${sceneDef.anchors.length} ontology objects · tap a dot`;

  for (const anchor of sceneDef.anchors) {
    const states = getStatesForObject(anchor.object);
    const isMulti = states.length > 1;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `anchor-dot${isMulti ? " is-multi" : ""}`;
    btn.style.left = `${anchor.x}%`;
    btn.style.top = `${anchor.y}%`;
    btn.setAttribute(
      "aria-label",
      `${anchor.label}${isMulti ? ` (${states.length} visual states)` : ""}`
    );
    btn.innerHTML = `<span class="anchor-dot-ring"></span><span class="anchor-dot-core"></span>`;

    btn.addEventListener("mouseenter", () => {
      el.reticlePill.textContent = isMulti
        ? `${anchor.label} · ${states.length} states (Stage 2)`
        : `${anchor.label} · direct lookup`;
      el.reticlePill.hidden = false;
    });
    btn.addEventListener("mouseleave", () => {
      el.reticlePill.hidden = true;
    });
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      handleAnchorTap(anchor, btn);
    });

    el.anchorLayer.appendChild(btn);
  }
}

function handleAnchorTap(anchor, btnEl) {
  hideAbstention();
  el.anchorLayer.querySelectorAll(".anchor-dot").forEach((d) => d.classList.remove("is-selected"));
  btnEl.classList.add("is-selected");

  const states = getStatesForObject(anchor.object);
  if (states.length === 0) {
    showAbstention(
      state.corpus === "canon"
        ? `No human-reviewed Canon mechanism covers "${anchor.label}" yet (switch to All to inspect AI drafts).`
        : null
    );
    return;
  }

  if (states.length === 1) {
    hideStage2Popover();
    el.stageTelemetry.textContent = `Stage 1 direct lookup (<50 ms) → ${states[0].mechanism_id}`;
    selectMechanism(states[0].mechanism_id, states[0], true);
    return;
  }

  // Multi-state object -> Stage 2 Visual State Resolution disambiguation chip
  el.stageTelemetry.textContent = `Stage 2 state matcher · ${states.length} candidate visual states for ${anchor.label}`;
  showStage2Popover(anchor, states);
}

function showStage2Popover(anchor, states) {
  const pop = el.stage2Popover;
  // Simulated cosine similarity scores ordered deterministically for prototype feel
  const scores = [0.84, 0.62, 0.47, 0.31];
  pop.innerHTML = `
    <div class="stage2-header">
      <span class="stage2-eyebrow">Stage 2 · State Match</span>
      <button type="button" class="icon-close" id="close-stage2" aria-label="Close">&times;</button>
    </div>
    <p class="stage2-title">Which visual state of ${escapeHtml(anchor.label)} do you see?</p>
    <div class="stage2-options">
      ${states
        .map(
          (st, idx) => `
        <button type="button" class="stage2-option" data-idx="${idx}">
          <div class="stage2-opt-top">
            <span class="stage2-opt-state">${escapeHtml(prettySnake(st.state))}</span>
            <span class="stage2-opt-score">sim ${(scores[idx] ?? 0.28).toFixed(2)}</span>
          </div>
          <span class="stage2-opt-cue">${escapeHtml(st.visual_cue)}</span>
        </button>`
        )
        .join("")}
    </div>
  `;

  // Position cleanly inside frame bounds
  const leftPct = Math.min(Math.max(anchor.x, 24), 72);
  const topPct = Math.min(Math.max(anchor.y, 26), 68);
  pop.style.left = `${leftPct}%`;
  pop.style.top = `${topPct}%`;
  pop.style.transform = "translate(-50%, -50%)";
  pop.hidden = false;

  pop.querySelector("#close-stage2").addEventListener("click", (e) => {
    e.stopPropagation();
    hideStage2Popover();
  });
  pop.querySelectorAll(".stage2-option").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const chosen = states[Number(btn.dataset.idx)];
      hideStage2Popover();
      el.stageTelemetry.textContent = `Stage 2 resolved (${chosen.object}, ${chosen.state}) → ${chosen.mechanism_id}`;
      selectMechanism(chosen.mechanism_id, chosen, true);
    });
  });
}

function hideStage2Popover() {
  el.stage2Popover.hidden = true;
}

function showAbstention(customMsg = null) {
  hideStage2Popover();
  const p = el.abstentionToast.querySelector("p");
  p.textContent =
    customMsg ||
    "No ontology object was detected at that tap. Tap a pulsing anchor dot to inspect a tracked physical mechanism.";
  el.abstentionToast.hidden = false;
}

function hideAbstention() {
  el.abstentionToast.hidden = true;
}

/* ---------- AR Overlay Rendering ---------- */

function renderAROverlay(node) {
  if (!node || !node.ar_overlay) {
    el.arOverlayLayer.hidden = true;
    return;
  }

  const ov = node.ar_overlay;
  el.arMetaChip.textContent = `${ov.primitive} · ${ov.anchor}${ov.animation ? ` · ${ov.animation}` : ""}`;
  el.arSvgImg.src = `/${ov.asset}`;
  el.arSvgImg.alt = `${node.title} AR schematic`;
  el.arOverlayLayer.hidden = false;
  renderARCallouts(node);
}

function renderARCallouts(node) {
  el.arCalloutsLayer.innerHTML = "";
  if (!node || !node.ar_overlay || !state.showCallouts) return;

  for (const callout of node.ar_overlay.callouts || []) {
    const pin = document.createElement("div");
    pin.className = "ar-callout-pin";
    pin.style.left = `${callout.position[0] * 100}%`;
    pin.style.top = `${callout.position[1] * 100}%`;
    const labelText = resolveCalloutLabel(callout, state.tierIndex);
    pin.innerHTML = `
      <span class="ar-callout-dot"></span>
      <span class="ar-callout-label">${formatRichText(labelText)}</span>
    `;
    el.arCalloutsLayer.appendChild(pin);
  }
}

/* ---------- Pedagogical Inspector Rendering ---------- */

function selectMechanism(mechanismId, trigger = null, showOverlay = false) {
  const nodesMap = activeNodesMap();
  const node = nodesMap.get(mechanismId);
  if (!node) {
    if (state.corpus === "canon") {
      showAbstention("This mechanism is currently ai_draft. Switch to All to inspect it.");
    }
    return;
  }

  state.selectedMechanismId = mechanismId;
  state.selectedTrigger = trigger;

  el.inspectorEmpty.hidden = true;
  el.inspectorContent.hidden = false;

  // 1. Safety Gate First
  if (node.safety && node.safety.level !== "none" && node.safety.rules.length > 0) {
    el.safetyGate.hidden = false;
    el.safetyGate.classList.toggle("is-hazard", node.safety.level === "hazard");
    el.safetyLevelTag.innerHTML = `<span>${node.safety.level.toUpperCase()}</span>`;
    el.safetyRulesList.innerHTML = node.safety.rules
      .map((rule) => `<li>${escapeHtml(rule)}</li>`)
      .join("");
  } else {
    el.safetyGate.hidden = true;
  }

  // 2. Header & Audit Metadata
  const domainInfo = DOMAIN_META[node.domain] || { title: node.domain, color: "#444" };
  el.inspectorDomain.textContent = domainInfo.title;
  el.inspectorDomain.style.borderColor = domainInfo.color;
  el.inspectorAudit.textContent =
    node.audit.status === "reviewed" ? "Vetted Canon" : `AI Draft (${node.audit.status})`;
  el.inspectorAudit.className = `audit-chip ${
    node.audit.status === "reviewed" ? "is-reviewed" : "is-draft"
  }`;
  el.inspectorMinAge.textContent = `Age ${node.min_age}+`;
  el.inspectorTitle.textContent = node.title;

  if (trigger) {
    el.triggerContext.hidden = false;
    el.triggerContext.innerHTML = `Triggered by <strong>(${escapeHtml(trigger.object)}, ${escapeHtml(trigger.state)})</strong> — ${escapeHtml(trigger.visual_cue)}`;
  } else {
    el.triggerContext.hidden = true;
  }

  // 3. Explanation Text (synced with 5-tier slider)
  renderExplanationTier(node);

  // 4. Common Myths
  if (node.common_myths && node.common_myths.length > 0) {
    el.mythCard.hidden = false;
    el.mythList.innerHTML = node.common_myths
      .map((m) => `<li>${formatRichText(m)}</li>`)
      .join("");
  } else {
    el.mythCard.hidden = true;
  }

  // 5. Shared-Mechanism Observables
  el.observableList.innerHTML = node.observables
    .map((obs) => {
      const isActive =
        trigger && trigger.object === obs.object && trigger.state === obs.state;
      return `
        <div class="observable-row${isActive ? " is-active" : ""}">
          <strong>${escapeHtml(prettySnake(obs.object))}</strong>
          <span class="observable-state-tag">${escapeHtml(obs.state)}</span>
          <p>${escapeHtml(obs.visual_cue)}</p>
        </div>
      `;
    })
    .join("");

  // 6. Prerequisites & Unlocks
  const prereqs = node.prerequisites || [];
  if (prereqs.length > 0) {
    el.prereqGroup.innerHTML =
      `<span class="prereq-label">Builds on:</span>` +
      prereqs
        .map((pid) => {
          const pNode = nodesMap.get(pid);
          return `<button type="button" class="graph-link-chip" data-jump="${pid}">${escapeHtml(
            pNode ? pNode.title : pid
          )}</button>`;
        })
        .join("");
  } else {
    el.prereqGroup.innerHTML = `<span class="prereq-label">Builds on: <em>Root concept (Depth 0)</em></span>`;
  }

  const unlocks = activeNodesList().filter((n) => (n.prerequisites || []).includes(node.id));
  if (unlocks.length > 0) {
    el.unlocksGroup.innerHTML =
      `<span class="prereq-label">Unlocks:</span>` +
      unlocks
        .map(
          (u) =>
            `<button type="button" class="graph-link-chip" data-jump="${u.id}">${escapeHtml(
              u.title
            )}</button>`
        )
        .join("");
  } else {
    el.unlocksGroup.innerHTML = "";
  }

  el.inspectorContent.querySelectorAll("[data-jump]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.dataset.jump;
      const targetNode = activeNodesMap().get(targetId);
      selectMechanism(targetId, null, Boolean(targetNode?.ar_overlay && state.mode === "viewfinder"));
    });
  });

  // 7. Provenance & Sources
  const sourcesHtml = (node.audit.sources || [])
    .map((s) => {
      const parts = [
        `<strong>${escapeHtml(s.title)}</strong>`,
        s.author ? escapeHtml(s.author) : null,
        s.locator ? escapeHtml(s.locator) : null
      ].filter(Boolean);
      return `<li>${parts.join(" — ")}</li>`;
    })
    .join("");

  el.auditBody.innerHTML = `
    <div>ID: <code>${escapeHtml(node.id)}</code>${
      node.wikidata_id ? ` · Wikidata: <code>${escapeHtml(node.wikidata_id)}</code>` : ""
    }</div>
    <div>Created by <code>${escapeHtml(node.audit.created_by)}</code> on <code>${escapeHtml(
      node.audit.created_at
    )}</code></div>
    <div>Reviewed by: <code>${escapeHtml(node.audit.reviewed_by || "pending human review")}</code></div>
    <div>Sources:<ul>${sourcesHtml || "<li>None listed</li>"}</ul></div>
    ${node.audit.notes ? `<div>Review notes: ${escapeHtml(node.audit.notes)}</div>` : ""}
  `;

  // Sync AR overlay if requested & in viewfinder mode
  if (showOverlay && state.mode === "viewfinder") {
    renderAROverlay(node);
  } else if (state.mode === "viewfinder" && !node.ar_overlay) {
    el.arOverlayLayer.hidden = true;
  }

  // Highlight active node in DAG map if rendered
  highlightActiveDagNode();
}

function renderExplanationTier(node) {
  const tier = TIERS[state.tierIndex];
  const text = node.explanations[tier.key];
  el.explanationBody.innerHTML = text
    ? formatRichText(text)
    : `<em>No explanation authored yet for tier ${tier.label}.</em>`;

  el.tierSyncHint.textContent = node.ar_overlay
    ? "Live-syncing text & AR callouts"
    : "Text depth projection";
}

function setTierIndex(newIdx) {
  state.tierIndex = Math.max(0, Math.min(TIERS.length - 1, Number(newIdx)));
  el.tierRange.value = String(state.tierIndex);
  el.tierStops.forEach((btn) => {
    btn.classList.toggle("is-active", Number(btn.dataset.tierIndex) === state.tierIndex);
  });

  if (state.selectedMechanismId) {
    const node = activeNodesMap().get(state.selectedMechanismId);
    if (node) {
      renderExplanationTier(node);
      renderARCallouts(node);
    }
  }
}

/* ---------- Mechanism Map (Layered DAG) ---------- */

function computeDepths(nodes) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const memo = new Map();
  function depth(id) {
    if (memo.has(id)) return memo.get(id);
    const node = byId.get(id);
    if (!node || !node.prerequisites || node.prerequisites.length === 0) {
      memo.set(id, 0);
      return 0;
    }
    const d = 1 + Math.max(...node.prerequisites.map((p) => (byId.has(p) ? depth(p) : 0)));
    memo.set(id, d);
    return d;
  }
  for (const n of nodes) depth(n.id);
  return memo;
}

function renderDagMap() {
  const nodes = activeNodesList();
  el.domainLegend.innerHTML = Object.entries(DOMAIN_META)
    .map(
      ([, meta]) =>
        `<span class="legend-item"><span class="legend-swatch" style="background:${meta.color}"></span>${escapeHtml(
          meta.title
        )}</span>`
    )
    .join("");

  if (nodes.length === 0) {
    el.dagColumns.innerHTML = `<p style="grid-column:1/-1;color:var(--ink-secondary);">No nodes in this corpus yet. All initial seed mechanisms are <code>ai_draft</code>; switch to <strong>All</strong> to explore the full seeded DAG.</p>`;
    el.dagEdgesSvg.innerHTML = "";
    return;
  }

  const depths = computeDepths(nodes);
  const buckets = [0, 1, 2, 3].map((d) => ({
    depth: d,
    nodes: nodes
      .filter((n) => depths.get(n.id) === d)
      .sort((a, b) => a.domain.localeCompare(b.domain) || a.title.localeCompare(b.title))
  }));

  el.dagColumns.innerHTML = buckets
    .map(
      (b) => `
      <div class="dag-col">
        <h3 class="dag-col-title">Depth ${b.depth} ${b.depth === 0 ? "· Roots" : ""}</h3>
        <div class="dag-col-stack">
          ${b.nodes
            .map((n) => {
              const dm = DOMAIN_META[n.domain] || { color: "#555" };
              const isSelected = n.id === state.selectedMechanismId;
              return `
                <button type="button" class="dag-node-card${isSelected ? " is-selected" : ""}" data-dag-id="${n.id}">
                  <div class="dag-node-top">
                    <span class="dag-node-dot" style="background:${dm.color}"></span>
                    <span class="dag-node-title">${escapeHtml(n.title)}</span>
                  </div>
                  <div class="dag-node-meta">
                    age ${n.min_age}+ · ${n.observables.length} obs${n.ar_overlay ? " · AR" : ""}
                  </div>
                </button>`;
            })
            .join("")}
        </div>
      </div>`
    )
    .join("");

  el.dagColumns.querySelectorAll(".dag-node-card").forEach((card) => {
    card.addEventListener("click", () => {
      selectMechanism(card.dataset.dagId, null, false);
    });
  });

  requestAnimationFrame(drawDagEdges);
}

function drawDagEdges() {
  if (state.mode !== "graph") return;
  const viewport = el.dagEdgesSvg.parentElement;
  const vRect = viewport.getBoundingClientRect();
  const nodes = activeNodesList();
  const cards = new Map();
  el.dagColumns.querySelectorAll(".dag-node-card").forEach((c) => {
    cards.set(c.dataset.dagId, c.getBoundingClientRect());
  });

  const paths = [];
  for (const node of nodes) {
    const toRect = cards.get(node.id);
    if (!toRect) continue;
    for (const pid of node.prerequisites || []) {
      const fromRect = cards.get(pid);
      if (!fromRect) continue;
      const x1 = fromRect.right - vRect.left + viewport.scrollLeft;
      const y1 = fromRect.top - vRect.top + fromRect.height / 2;
      const x2 = toRect.left - vRect.left + viewport.scrollLeft;
      const y2 = toRect.top - vRect.top + toRect.height / 2;
      const midX = (x1 + x2) / 2;
      const isHighlighted =
        state.selectedMechanismId === node.id || state.selectedMechanismId === pid;
      paths.push(
        `<path d="M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}" fill="none" stroke="${
          isHighlighted ? "#c95b32" : "rgba(50,60,72,0.22)"
        }" stroke-width="${isHighlighted ? 2.4 : 1.5}" />`
      );
    }
  }
  el.dagEdgesSvg.innerHTML = paths.join("");
}

function highlightActiveDagNode() {
  el.dagColumns.querySelectorAll(".dag-node-card").forEach((card) => {
    card.classList.toggle("is-selected", card.dataset.dagId === state.selectedMechanismId);
  });
  drawDagEdges();
}

/* ---------- Search & Quick Picks ---------- */

function renderQuickPicks() {
  const featured = [
    { id: "vapor_compression_cycle", hint: "Fridge, heat pump & AC share one thermodynamic cycle" },
    { id: "dielectric_heating", hint: "Microwave oven (debunks the water-resonance myth)" },
    { id: "rayleigh_scattering", hint: "Why the daytime sky is blue & sunsets turn red" },
    { id: "electromagnetic_induction", hint: "Boiling steel pot on a cool glass cooktop" }
  ];
  const nodesMap = activeNodesMap();
  el.quickPickList.innerHTML = featured
    .filter((f) => nodesMap.has(f.id))
    .map(
      (f) => `
      <button type="button" class="quick-pick-btn" data-pick="${f.id}">
        <div>
          <strong>${escapeHtml(nodesMap.get(f.id).title)}</strong>
          <span>${escapeHtml(f.hint)}</span>
        </div>
        <span aria-hidden="true">&rarr;</span>
      </button>`
    )
    .join("");

  el.quickPickList.querySelectorAll(".quick-pick-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const node = activeNodesMap().get(btn.dataset.pick);
      selectMechanism(btn.dataset.pick, node?.observables?.[0] || null, true);
    });
  });
}

function handleSearch(query) {
  const q = query.trim().toLowerCase();
  if (!q) {
    el.searchResults.hidden = true;
    return;
  }

  const hits = [];
  for (const node of activeNodesList()) {
    const matchTitle = node.title.toLowerCase().includes(q) || node.id.includes(q);
    const matchingObs = node.observables.find(
      (o) =>
        o.object.includes(q) ||
        o.state.includes(q) ||
        o.visual_cue.toLowerCase().includes(q)
    );
    if (matchTitle || matchingObs) {
      hits.push({ node, obs: matchingObs || node.observables[0] });
    }
  }

  if (hits.length === 0) {
    el.searchResults.innerHTML = `<div class="search-item"><strong>No vetted match</strong><span>Try "sky", "microwave", "fridge", "soap", or "straw".</span></div>`;
  } else {
    el.searchResults.innerHTML = hits
      .slice(0, 8)
      .map(
        (h, i) => `
        <button type="button" class="search-item" data-hit="${i}">
          <strong>${escapeHtml(h.node.title)}</strong>
          <span>(${escapeHtml(h.obs.object)}, ${escapeHtml(h.obs.state)}) · ${escapeHtml(
          h.node.domain
        )}</span>
        </button>`
      )
      .join("");

    el.searchResults.querySelectorAll(".search-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        const hit = hits[Number(btn.dataset.hit)];
        el.searchResults.hidden = true;
        el.globalSearch.value = "";
        selectMechanism(hit.node.id, hit.obs, state.mode === "viewfinder");
      });
    });
  }
  el.searchResults.hidden = false;
}

/* ---------- Mode & Corpus Switching ---------- */

function setMode(mode) {
  state.mode = mode;
  const isViewfinder = mode === "viewfinder";
  el.tabViewfinder.classList.toggle("is-active", isViewfinder);
  el.tabViewfinder.setAttribute("aria-selected", String(isViewfinder));
  el.tabGraph.classList.toggle("is-active", !isViewfinder);
  el.tabGraph.setAttribute("aria-selected", String(!isViewfinder));
  el.viewfinderPanel.hidden = !isViewfinder;
  el.graphPanel.hidden = isViewfinder;

  if (!isViewfinder) {
    stopCamera();
    renderDagMap();
  } else {
    renderScene();
  }
}

function setCorpus(corpus) {
  state.corpus = corpus;
  el.btnCorpusAll.classList.toggle("is-active", corpus === "all");
  el.btnCorpusCanon.classList.toggle("is-active", corpus === "canon");
  renderQuickPicks();
  if (state.mode === "viewfinder") {
    renderScene();
  } else {
    renderDagMap();
  }
  if (state.selectedMechanismId && !activeNodesMap().has(state.selectedMechanismId)) {
    state.selectedMechanismId = null;
    el.inspectorContent.hidden = true;
    el.inspectorEmpty.hidden = false;
    el.arOverlayLayer.hidden = true;
  }
}

/* ---------- Bootstrapping ---------- */

async function init() {
  try {
    const [allRes, canonRes, obsRes, s1Res, s2Res] = await Promise.all([
      fetch("/dist/all.json"),
      fetch("/dist/canon.json"),
      fetch("/dist/observable_index.json"),
      fetch("/dist/stage1_objects.json"),
      fetch("/dist/stage2_states.json")
    ]);

    state.allGraph = await allRes.json();
    state.canonGraph = await canonRes.json();
    state.observableIndex = await obsRes.json();
    state.stage1Objects = (await s1Res.json()).objects || [];
    state.stage2States = (await s2Res.json()).multi_state_objects || {};
  } catch (err) {
    el.stageTelemetry.textContent = "Failed to load /dist/*.json — run uv run tools/build.py";
    console.error(err);
    return;
  }

  el.countAll.textContent = String(state.allGraph.meta.node_count);
  el.countCanon.textContent = String(state.canonGraph.meta.node_count);

  // Wire events
  el.tabViewfinder.addEventListener("click", () => setMode("viewfinder"));
  el.tabGraph.addEventListener("click", () => setMode("graph"));

  el.btnCorpusAll.addEventListener("click", () => setCorpus("all"));
  el.btnCorpusCanon.addEventListener("click", () => setCorpus("canon"));

  el.sceneButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      el.sceneButtons.forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      state.scene = btn.dataset.scene;
      el.arOverlayLayer.hidden = true;
      renderScene();
    });
  });

  // Clicking empty background in viewfinder -> Calibrated Abstention
  el.viewfinderFrame.addEventListener("click", (e) => {
    if (
      e.target.closest(".anchor-dot") ||
      e.target.closest(".stage2-popover") ||
      e.target.closest(".ar-frame") ||
      e.target.closest(".camera-dock") ||
      e.target.closest(".abstention-toast")
    ) {
      return;
    }
    if (!el.arOverlayLayer.hidden) {
      el.arOverlayLayer.hidden = true;
      return;
    }
    showAbstention();
  });

  el.closeAbstention.addEventListener("click", (e) => {
    e.stopPropagation();
    hideAbstention();
  });

  el.closeOverlay.addEventListener("click", (e) => {
    e.stopPropagation();
    el.arOverlayLayer.hidden = true;
  });

  el.toggleCallouts.addEventListener("click", (e) => {
    e.stopPropagation();
    state.showCallouts = !state.showCallouts;
    el.toggleCallouts.textContent = state.showCallouts ? "Hide labels" : "Show labels";
    const node = activeNodesMap().get(state.selectedMechanismId);
    renderARCallouts(node);
  });

  el.tierRange.addEventListener("input", (e) => setTierIndex(e.target.value));
  el.tierStops.forEach((btn) => {
    btn.addEventListener("click", () => setTierIndex(btn.dataset.tierIndex));
  });

  el.globalSearch.addEventListener("input", (e) => handleSearch(e.target.value));
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".search-field")) {
      el.searchResults.hidden = true;
    }
  });

  window.addEventListener("resize", drawDagEdges);

  // Register PWA service worker if supported
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  renderQuickPicks();
  renderScene();
}

init();
