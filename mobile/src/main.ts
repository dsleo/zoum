import "./styles.css";
import {
  openRearCamera,
  renderSimulatedCameraFrame,
  sampleSimulatedDetections
} from "./cameraFeed.ts";
import {
  TIER_LIST,
  type GraphArtifact,
  type MechanismNode,
  type ObservableIndexEntry,
  type Stage1ObjectEntry,
  type Stage2StateCandidate,
  type TrackedObject
} from "./types.ts";
import {
  computeNodeDepths,
  escapeHtml,
  formatScienceText,
  resolveCalloutLabel
} from "./vision/pipeline.ts";
import { findNearestToReticle, IoUTracker } from "./vision/tracker.ts";
import { VisionEngine } from "./vision/visionEngine.ts";

const DOMAIN_TITLES: Record<string, string> = {
  heat_and_matter: "Heat & Matter",
  light_and_optics: "Light & Optics",
  electricity_and_magnetism: "Electricity & Magnetism",
  fluids_and_pressure: "Fluids & Pressure"
};

type FeedMode = "idle" | "camera" | "photo" | "sim";

const state = {
  allGraph: null as GraphArtifact | null,
  canonGraph: null as GraphArtifact | null,
  observableIndex: [] as ObservableIndexEntry[],
  stage1Objects: [] as Stage1ObjectEntry[],
  stage2States: {} as Record<string, Stage2StateCandidate[]>,
  corpus: "all" as "all" | "canon",
  feedMode: "idle" as FeedMode,
  cameraStream: null as MediaStream | null,
  rafId: null as number | null,
  detectInFlight: false,
  lastDetectTimeMs: 0,
  pausedForSheet: false,
  tracks: [] as TrackedObject[],
  nearestTrack: null as TrackedObject | null,
  selectedMechanismId: null as string | null,
  selectedTrigger: null as { object: string; state: string; visual_cue: string } | null,
  tierIndex: 2,
  showCallouts: true
};

const tracker = new IoUTracker({
  iouThreshold: 0.25,
  confirmFrames: 2,
  maxMissedFrames: 5
});

const el = {
  viewfinder: document.getElementById("viewfinder") as HTMLElement,
  cameraVideo: document.getElementById("camera-video") as HTMLVideoElement,
  capturedPhoto: document.getElementById("captured-photo") as HTMLImageElement,
  simCanvas: document.getElementById("sim-canvas") as HTMLCanvasElement,
  anchorLayer: document.getElementById("anchor-layer") as HTMLElement,
  arLayer: document.getElementById("ar-layer") as HTMLElement,
  arPrimitiveBadge: document.getElementById("ar-primitive-badge") as HTMLElement,
  arSvgImg: document.getElementById("ar-svg-img") as HTMLImageElement,
  arPinsLayer: document.getElementById("ar-pins-layer") as HTMLElement,
  btnToggleCallouts: document.getElementById("btn-toggle-callouts") as HTMLButtonElement,
  statusDot: document.getElementById("status-dot") as HTMLElement,
  statusText: document.getElementById("status-text") as HTMLElement,
  photoInput: document.getElementById("photo-input") as HTMLInputElement,
  btnOpenMap: document.getElementById("btn-open-map") as HTMLButtonElement,
  btnToggleCorpus: document.getElementById("btn-toggle-corpus") as HTMLButtonElement,
  launchCard: document.getElementById("launch-card") as HTMLElement,
  btnStartCamera: document.getElementById("btn-start-camera") as HTMLButtonElement,
  btnStartSim: document.getElementById("btn-start-sim") as HTMLButtonElement,
  reticlePill: document.getElementById("reticle-pill") as HTMLButtonElement,
  abstentionPill: document.getElementById("abstention-pill") as HTMLElement,
  abstentionDetail: document.getElementById("abstention-detail") as HTMLElement,
  btnCloseAbstention: document.getElementById("btn-close-abstention") as HTMLButtonElement,
  stage2Sheet: document.getElementById("stage2-sheet") as HTMLElement,
  stage2Badge: document.getElementById("stage2-badge") as HTMLElement,
  stage2Heading: document.getElementById("stage2-heading") as HTMLElement,
  stage2List: document.getElementById("stage2-list") as HTMLElement,
  btnCloseStage2: document.getElementById("btn-close-stage2") as HTMLButtonElement,
  bottomDock: document.getElementById("bottom-dock") as HTMLElement,
  btnSwitchSource: document.getElementById("btn-switch-source") as HTMLButtonElement,
  btnInspectReticle: document.getElementById("btn-inspect-reticle") as HTMLButtonElement,
  btnDockMap: document.getElementById("btn-dock-map") as HTMLButtonElement,
  dockNodeCount: document.getElementById("dock-node-count") as HTMLElement,
  inspectorSheet: document.getElementById("inspector-sheet") as HTMLElement,
  sheetChrome: document.getElementById("sheet-chrome") as HTMLElement,
  btnExpandSheet: document.getElementById("btn-expand-sheet") as HTMLButtonElement,
  btnCloseSheet: document.getElementById("btn-close-sheet") as HTMLButtonElement,
  safetyGate: document.getElementById("safety-gate") as HTMLElement,
  safetyBadge: document.getElementById("safety-badge") as HTMLElement,
  safetyList: document.getElementById("safety-list") as HTMLElement,
  metaDomain: document.getElementById("meta-domain") as HTMLElement,
  metaAudit: document.getElementById("meta-audit") as HTMLElement,
  metaAge: document.getElementById("meta-age") as HTMLElement,
  mechTitle: document.getElementById("mech-title") as HTMLElement,
  triggerPill: document.getElementById("trigger-pill") as HTMLElement,
  tierRange: document.getElementById("tier-range") as HTMLInputElement,
  tierButtons: document.querySelectorAll<HTMLButtonElement>(".tier-btn"),
  tierSyncLabel: document.getElementById("tier-sync-label") as HTMLElement,
  explanationText: document.getElementById("explanation-text") as HTMLElement,
  mythBox: document.getElementById("myth-box") as HTMLElement,
  mythList: document.getElementById("myth-list") as HTMLElement,
  observableCards: document.getElementById("observable-cards") as HTMLElement,
  prereqRow: document.getElementById("prereq-row") as HTMLElement,
  unlocksRow: document.getElementById("unlocks-row") as HTMLElement,
  provenanceBody: document.getElementById("provenance-body") as HTMLElement,
  mapSheet: document.getElementById("map-sheet") as HTMLElement,
  mapSheetSubtitle: document.getElementById("map-sheet-subtitle") as HTMLElement,
  btnCloseMap: document.getElementById("btn-close-map") as HTMLButtonElement,
  mapSearchInput: document.getElementById("map-search-input") as HTMLInputElement,
  mapSheetBody: document.getElementById("map-sheet-body") as HTMLElement
};

const vision = new VisionEngine((status) => {
  setHudStatus(
    status.detail,
    status.state === "ready" ? "ready" : status.state === "error" ? "idle" : "loading"
  );
});

function setHudStatus(text: string, mode: "ready" | "paused" | "loading" | "idle"): void {
  el.statusText.textContent = text;
  el.statusDot.classList.toggle("is-ready", mode === "ready");
  el.statusDot.classList.toggle("is-paused", mode === "paused");
}

function activeNodes(): MechanismNode[] {
  const graph = state.corpus === "canon" ? state.canonGraph : state.allGraph;
  return graph ? graph.nodes : [];
}

function activeNodesMap(): Map<string, MechanismNode> {
  return new Map(activeNodes().map((n) => [n.id, n]));
}

function prettySnake(id: string): string {
  return id
    .split("_")
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");
}

function getStatesForObject(objectId: string): Stage2StateCandidate[] {
  const nodesMap = activeNodesMap();
  const candidates: Stage2StateCandidate[] = [];
  for (const entry of state.observableIndex) {
    if (entry.object === objectId && nodesMap.has(entry.mechanism_id)) {
      const precompiled = state.stage2States[objectId]?.find(
        (c) => c.state === entry.state && c.mechanism_id === entry.mechanism_id
      );
      candidates.push(
        precompiled ?? {
          state: entry.state,
          visual_cue: entry.visual_cue,
          clip_prompt: `a photo of ${prettySnake(entry.object).toLowerCase()}: ${entry.visual_cue.toLowerCase()}`,
          mechanism_id: entry.mechanism_id,
          mechanism_title: nodesMap.get(entry.mechanism_id)!.title,
          status: entry.status
        }
      );
    }
  }
  return candidates;
}

/* ---------- Feed Lifecycle & Throttled Stage 1 Loop ---------- */

function stopFeed(): void {
  if (state.rafId !== null) {
    cancelAnimationFrame(state.rafId);
    state.rafId = null;
  }
  if (state.cameraStream) {
    state.cameraStream.getTracks().forEach((t) => t.stop());
    state.cameraStream = null;
  }
  el.cameraVideo.srcObject = null;
  el.cameraVideo.hidden = true;
  el.capturedPhoto.hidden = true;
  el.simCanvas.hidden = true;
  tracker.reset();
  state.tracks = [];
  state.nearestTrack = null;
  renderTracks();
}

async function startLiveCamera(): Promise<void> {
  stopFeed();
  hideAbstention();
  hideStage2Sheet();
  setHudStatus("Starting rear camera…", "loading");

  try {
    state.cameraStream = await openRearCamera(el.cameraVideo);
    state.feedMode = "camera";
    el.cameraVideo.hidden = false;
    el.launchCard.hidden = true;
    el.bottomDock.hidden = false;

    // Warm up Stage 1 ONNX model asynchronously while 60 FPS video preview runs immediately
    vision.warmupStage1().catch((err) => {
      setHudStatus(`Stage 1 offline (${err.message.slice(0, 28)})`, "idle");
    });

    scheduleFrameLoop();
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Camera access declined";
    setHudStatus("Camera unavailable — pick photo or tracker feed", "idle");
    showAbstention(`${msg}. Use "Snap / Pick Photo" or "Preview with Live Tracker Feed".`);
  }
}

function startSimulatedStream(): void {
  stopFeed();
  hideAbstention();
  hideStage2Sheet();
  state.feedMode = "sim";
  el.simCanvas.hidden = false;
  el.launchCard.hidden = true;
  el.bottomDock.hidden = false;
  setHudStatus("Tracker Live · 1-Euro + N=3/M=5", "ready");
  scheduleFrameLoop();
}

async function analyzeUploadedPhoto(file: File): Promise<void> {
  stopFeed();
  hideAbstention();
  hideStage2Sheet();

  const url = URL.createObjectURL(file);
  el.capturedPhoto.src = url;
  await new Promise<void>((resolve, reject) => {
    el.capturedPhoto.onload = () => resolve();
    el.capturedPhoto.onerror = () => reject(new Error("Could not decode image"));
  });

  state.feedMode = "photo";
  el.capturedPhoto.hidden = false;
  el.launchCard.hidden = true;
  el.bottomDock.hidden = false;
  setHudStatus("Running Stage 1 AI on photo…", "loading");

  try {
    const viewRect = el.viewfinder.getBoundingClientRect();
    const { detections, latencyMs } = await vision.detectFrame(
      el.capturedPhoto,
      state.stage1Objects,
      { width: viewRect.width || 390, height: viewRect.height || 844 },
      0.22
    );
    // Feed single photo detections 2x to immediately confirm dots through tracker
    const now = performance.now();
    tracker.reset();
    let confirmed: TrackedObject[] = [];
    for (let i = 0; i < 2; i++) {
      confirmed = tracker.update(detections, now + i * 50);
    }
    state.tracks = confirmed;
    state.nearestTrack = findNearestToReticle(confirmed);
    renderTracks();

    if (confirmed.length === 0) {
      setHudStatus(`Stage 1 (${latencyMs} ms) · 0 ontology matches`, "ready");
      showAbstention("No vetted ontology object detected in this photo.");
    } else {
      setHudStatus(`Stage 1 (${latencyMs} ms) · ${confirmed.length} detected`, "ready");
    }
  } catch (err) {
    setHudStatus("Photo ML failed — check network for initial weights", "idle");
    showAbstention(err instanceof Error ? err.message : "On-device inference error");
  }
}

function scheduleFrameLoop(): void {
  const tick = (nowMs: number) => {
    if (state.feedMode === "sim") {
      renderSimulatedCameraFrame(el.simCanvas, nowMs);
      if (!state.pausedForSheet && nowMs - state.lastDetectTimeMs >= 65) {
        state.lastDetectTimeMs = nowMs;
        const raw = sampleSimulatedDetections(nowMs, state.stage1Objects);
        state.tracks = tracker.update(raw, nowMs);
        state.nearestTrack = findNearestToReticle(state.tracks);
        renderTracks();
      }
    } else if (state.feedMode === "camera") {
      // Strictly wait for Stage 1 model warmup before running frames (prevents concurrent double-load OOM!)
      if (
        vision.stage1Ready &&
        !state.pausedForSheet &&
        !state.detectInFlight &&
        el.cameraVideo.readyState >= 2 &&
        nowMs - state.lastDetectTimeMs >= 90
      ) {
        state.detectInFlight = true;
        state.lastDetectTimeMs = nowMs;
        const viewRect = el.viewfinder.getBoundingClientRect();
        vision
          .detectFrame(
            el.cameraVideo,
            state.stage1Objects,
            { width: viewRect.width || 390, height: viewRect.height || 844 },
            0.25
          )
          .then(({ detections, rawLabels, latencyMs }) => {
            if (state.feedMode !== "camera") return;
            state.tracks = tracker.update(detections, performance.now());
            state.nearestTrack = findNearestToReticle(state.tracks);
            renderTracks();
            if (!state.pausedForSheet) {
              const summary =
                state.tracks.length > 0
                  ? `${state.tracks.length} locked`
                  : rawLabels.length > 0
                  ? `saw ${rawLabels[0]}`
                  : "scanning…";
              setHudStatus(`AI · ${latencyMs}ms · ${summary}`, "ready");
            }
          })
          .catch(() => {
            // Keep preview running gracefully
          })
          .finally(() => {
            state.detectInFlight = false;
          });
      }
    }
    state.rafId = requestAnimationFrame(tick);
  };
  state.rafId = requestAnimationFrame(tick);
}

/* ---------- Anchor Dots & Tap-to-Inspect Pipeline ---------- */

function renderTracks(): void {
  el.anchorLayer.innerHTML = "";
  if (state.pausedForSheet) {
    el.reticlePill.hidden = true;
    return;
  }

  for (const track of state.tracks) {
    const states = getStatesForObject(track.ontologyObject);
    const isMulti = states.length > 1;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `anchor-dot${isMulti ? " is-multi" : ""}`;
    btn.style.left = `${track.centerX * 100}%`;
    btn.style.top = `${track.centerY * 100}%`;
    btn.dataset.object = track.ontologyObject;
    btn.setAttribute(
      "aria-label",
      `${track.displayName}${isMulti ? ` (${states.length} states)` : ""}`
    );
    btn.innerHTML = `<span class="anchor-dot-ring"></span><span class="anchor-dot-core"></span>`;
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      handleTrackTap(track);
    });
    el.anchorLayer.appendChild(btn);
  }

  if (state.nearestTrack) {
    const states = getStatesForObject(state.nearestTrack.ontologyObject);
    el.reticlePill.textContent =
      states.length > 1
        ? `${state.nearestTrack.displayName} · ${states.length} states`
        : state.nearestTrack.displayName;
    el.reticlePill.hidden = false;
  } else {
    el.reticlePill.hidden = true;
  }
}

async function handleTrackTap(track: TrackedObject): Promise<void> {
  hideAbstention();
  const candidates = getStatesForObject(track.ontologyObject);

  if (candidates.length === 0) {
    showAbstention(
      state.corpus === "canon"
        ? `No human-reviewed Canon node covers ${track.displayName} yet. Switch to All for AI drafts.`
        : `No mechanism registered for ${track.displayName}.`
    );
    return;
  }

  // Single-state object -> bypass Stage 2 completely (<50 ms direct lookup)
  if (candidates.length === 1) {
    const only = candidates[0];
    openInspector(only.mechanism_id, {
      object: track.ontologyObject,
      state: only.state,
      visual_cue: only.visual_cue
    });
    return;
  }

  // Multi-state object -> Stage 2 Visual State Resolution
  const captureSource =
    state.feedMode === "camera"
      ? el.cameraVideo
      : state.feedMode === "photo"
      ? el.capturedPhoto
      : null;

  if (captureSource && vision.stage1Ready) {
    setHudStatus("Stage 2 CLIP matching visual state…", "loading");
    try {
      const { decision, latencyMs } = await vision.classifyStage2Crop(
        captureSource,
        track.box,
        candidates
      );
      if (decision.kind === "resolved") {
        setHudStatus(`Stage 2 CLIP (${latencyMs} ms) · ${Math.round(decision.score * 100)}%`, "ready");
        openInspector(decision.chosen.mechanism_id, {
          object: track.ontologyObject,
          state: decision.chosen.state,
          visual_cue: decision.chosen.visual_cue
        });
        return;
      }
      if (decision.kind === "disambiguate") {
        showStage2Sheet(
          track.displayName,
          track.ontologyObject,
          decision.ranked.map((r) => ({ candidate: r.candidate, score: r.score })),
          `Stage 2 CLIP (${latencyMs} ms) · Disambiguate`
        );
        return;
      }
      showAbstention(decision.reason);
      return;
    } catch {
      // Fall through cleanly to manual 2-option disambiguation chip
    }
  }

  // Fallback / simulated stream -> show Stage 2 disambiguation chip
  showStage2Sheet(
    track.displayName,
    track.ontologyObject,
    candidates.map((c, idx) => ({ candidate: c, score: idx === 0 ? 0.54 : 0.46 })),
    "Stage 2 · Choose Visual State"
  );
}

function showStage2Sheet(
  displayName: string,
  objectId: string,
  ranked: Array<{ candidate: Stage2StateCandidate; score: number }>,
  badgeText: string
): void {
  el.stage2Badge.textContent = badgeText;
  el.stage2Heading.textContent = `Which state of ${displayName}?`;
  el.stage2List.innerHTML = ranked
    .map(
      ({ candidate, score }, idx) => `
      <button type="button" class="stage2-option" data-stage2-idx="${idx}">
        <div class="stage2-option-top">
          <strong>${escapeHtml(prettySnake(candidate.state))}</strong>
          <span class="stage2-score">${Math.round(score * 100)}%</span>
        </div>
        <p>${escapeHtml(candidate.visual_cue)}</p>
      </button>`
    )
    .join("");

  el.stage2List.querySelectorAll<HTMLButtonElement>(".stage2-option").forEach((btn) => {
    btn.addEventListener("click", () => {
      const chosen = ranked[Number(btn.dataset.stage2Idx)].candidate;
      hideStage2Sheet();
      openInspector(chosen.mechanism_id, {
        object: objectId,
        state: chosen.state,
        visual_cue: chosen.visual_cue
      });
    });
  });

  el.stage2Sheet.hidden = false;
  el.bottomDock.hidden = true;
}

function hideStage2Sheet(): void {
  el.stage2Sheet.hidden = true;
  if (state.feedMode !== "idle" && el.inspectorSheet.hidden) {
    el.bottomDock.hidden = false;
  }
}

function showAbstention(detail?: string): void {
  hideStage2Sheet();
  el.abstentionDetail.textContent =
    detail ?? "Tap a pulsing anchor dot or snap a photo of a tracked object.";
  el.abstentionPill.hidden = false;
}

function hideAbstention(): void {
  el.abstentionPill.hidden = true;
}

/* ---------- AR Overlay & Mobile Bottom Sheet ---------- */

function openInspector(
  mechanismId: string,
  trigger: { object: string; state: string; visual_cue: string } | null
): void {
  const nodesMap = activeNodesMap();
  const node = nodesMap.get(mechanismId);
  if (!node) {
    showAbstention("Mechanism not in active corpus (switch Canon → All to inspect drafts).");
    return;
  }

  state.selectedMechanismId = mechanismId;
  state.selectedTrigger = trigger;
  state.pausedForSheet = true; // Pause Stage 1 detector to prevent thermal throttling!
  if (state.feedMode === "camera" && !el.cameraVideo.paused) {
    el.cameraVideo.pause();
  }
  setHudStatus("Paused · inspecting", "paused");

  hideAbstention();
  hideStage2Sheet();
  el.bottomDock.hidden = true;
  el.reticlePill.hidden = true;
  renderTracks();

  // 1. Safety Gate First
  if (node.safety.level !== "none" && node.safety.rules.length > 0) {
    el.safetyGate.hidden = false;
    el.safetyGate.classList.toggle("is-hazard", node.safety.level === "hazard");
    el.safetyBadge.innerHTML = `<span>${node.safety.level.toUpperCase()}</span>`;
    el.safetyList.innerHTML = node.safety.rules.map((r) => `<li>${escapeHtml(r)}</li>`).join("");
  } else {
    el.safetyGate.hidden = true;
  }

  // 2. Meta & Title
  el.metaDomain.textContent = DOMAIN_TITLES[node.domain] ?? node.domain;
  el.metaAudit.textContent =
    node.audit.status === "reviewed" ? "Vetted Canon" : `AI Draft`;
  el.metaAudit.className = `meta-pill ${
    node.audit.status === "reviewed" ? "is-reviewed" : "is-draft"
  }`;
  el.metaAge.textContent = `Age ${node.min_age}+`;
  el.mechTitle.textContent = node.title;

  if (trigger) {
    el.triggerPill.hidden = false;
    el.triggerPill.innerHTML = `Trigger: <strong>(${escapeHtml(trigger.object)}, ${escapeHtml(
      trigger.state
    )})</strong>`;
  } else {
    el.triggerPill.hidden = true;
  }

  // 3. Explanation & AR Overlay synced to tier
  renderExplanation(node);
  renderAROverlay(node);

  // 4. Common Myths
  if (node.common_myths.length > 0) {
    el.mythBox.hidden = false;
    el.mythList.innerHTML = node.common_myths
      .map((m) => `<li>${formatScienceText(m)}</li>`)
      .join("");
  } else {
    el.mythBox.hidden = true;
  }

  // 5. Shared-Mechanism Observables
  el.observableCards.innerHTML = node.observables
    .map((obs) => {
      const active =
        trigger && trigger.object === obs.object && trigger.state === obs.state;
      return `
        <div class="obs-card${active ? " is-active" : ""}">
          <strong>${escapeHtml(prettySnake(obs.object))}</strong>
          <span class="obs-state">${escapeHtml(obs.state)}</span>
          <p>${escapeHtml(obs.visual_cue)}</p>
        </div>`;
    })
    .join("");

  // 6. Prerequisites & Unlocks
  if (node.prerequisites.length > 0) {
    el.prereqRow.innerHTML =
      `<span class="dag-row-label">Builds on:</span>` +
      node.prerequisites
        .map((pid) => {
          const p = nodesMap.get(pid);
          return `<button type="button" class="dag-chip" data-jump="${pid}">${escapeHtml(
            p ? p.title : pid
          )}</button>`;
        })
        .join("");
  } else {
    el.prereqRow.innerHTML = `<span class="dag-row-label">Root prerequisite (Depth 0)</span>`;
  }

  const unlocks = activeNodes().filter((n) => n.prerequisites.includes(node.id));
  el.unlocksRow.innerHTML =
    unlocks.length > 0
      ? `<span class="dag-row-label">Unlocks:</span>` +
        unlocks
          .map(
            (u) =>
              `<button type="button" class="dag-chip" data-jump="${u.id}">${escapeHtml(
                u.title
              )}</button>`
          )
          .join("")
      : "";

  el.inspectorSheet.querySelectorAll<HTMLButtonElement>("[data-jump]").forEach((btn) => {
    btn.addEventListener("click", () => {
      openInspector(btn.dataset.jump!, null);
    });
  });

  // 7. Provenance & Sources
  const srcList = node.audit.sources
    .map((s) => {
      const line = [s.title, s.author, s.locator]
        .filter((part): part is string => Boolean(part))
        .map(escapeHtml)
        .join(" — ");
      return `<li>${line}</li>`;
    })
    .join("");
  el.provenanceBody.innerHTML = `
    <div>ID: <code>${escapeHtml(node.id)}</code>${
      node.wikidata_id ? ` · Wikidata <code>${escapeHtml(node.wikidata_id)}</code>` : ""
    }</div>
    <div>Author: <code>${escapeHtml(node.audit.created_by)}</code> (${escapeHtml(
      node.audit.created_at
    )})</div>
    <div>Reviewer: <code>${escapeHtml(node.audit.reviewed_by ?? "pending human review")}</code></div>
    <ul>${srcList || "<li>No sources</li>"}</ul>
  `;

  el.inspectorSheet.hidden = false;
  el.inspectorSheet.dataset.snap = "peek";
  el.btnExpandSheet.textContent = "Expand";
}

function closeInspector(): void {
  el.inspectorSheet.hidden = true;
  el.inspectorSheet.dataset.snap = "closed";
  el.arLayer.hidden = true;
  state.selectedMechanismId = null;
  state.pausedForSheet = false;

  if (state.feedMode === "camera") {
    el.cameraVideo.play().catch(() => {});
    setHudStatus("Stage 1 Active", "ready");
  } else if (state.feedMode === "sim") {
    setHudStatus("Tracker Live · 1-Euro + N=3/M=5", "ready");
  }

  if (state.feedMode !== "idle") {
    el.bottomDock.hidden = false;
  }
  renderTracks();
}

function renderExplanation(node: MechanismNode): void {
  const tier = TIER_LIST[state.tierIndex];
  const copy = node.explanations[tier.key];
  el.explanationText.innerHTML = copy
    ? formatScienceText(copy)
    : `<em>No explanation authored yet for ${tier.label}.</em>`;
  el.tierSyncLabel.textContent = node.ar_overlay
    ? "Live-syncing AR pins & text"
    : "Text projection";
}

function renderAROverlay(node: MechanismNode): void {
  if (!node.ar_overlay) {
    el.arLayer.hidden = true;
    return;
  }
  const ov = node.ar_overlay;
  el.arPrimitiveBadge.textContent = `${ov.primitive} · ${ov.anchor}`;
  el.arSvgImg.src = `./${ov.asset}`;
  el.arLayer.hidden = false;
  renderARPins(node);
}

function renderARPins(node: MechanismNode): void {
  el.arPinsLayer.innerHTML = "";
  if (!node.ar_overlay || !state.showCallouts) return;

  for (const callout of node.ar_overlay.callouts) {
    const pin = document.createElement("div");
    pin.className = "ar-pin";
    pin.style.left = `${callout.position[0] * 100}%`;
    pin.style.top = `${callout.position[1] * 100}%`;
    const label = resolveCalloutLabel(callout, state.tierIndex);
    pin.innerHTML = `
      <span class="ar-pin-dot"></span>
      <span class="ar-pin-label">${formatScienceText(label)}</span>
    `;
    el.arPinsLayer.appendChild(pin);
  }
}

function setTierIndex(idx: number): void {
  state.tierIndex = Math.max(0, Math.min(TIER_LIST.length - 1, idx));
  el.tierRange.value = String(state.tierIndex);
  el.tierButtons.forEach((btn) => {
    btn.classList.toggle("is-active", Number(btn.dataset.tier) === state.tierIndex);
  });
  if (state.selectedMechanismId) {
    const node = activeNodesMap().get(state.selectedMechanismId);
    if (node) {
      renderExplanation(node);
      renderARPins(node);
    }
  }
}

/* ---------- Mobile Mechanism Map Sheet ---------- */

function renderMapSheet(filter = ""): void {
  const nodes = activeNodes();
  const q = filter.trim().toLowerCase();
  const filtered = q
    ? nodes.filter(
        (n) =>
          n.title.toLowerCase().includes(q) ||
          n.id.includes(q) ||
          n.observables.some(
            (o) =>
              o.object.includes(q) ||
              o.state.includes(q) ||
              o.visual_cue.toLowerCase().includes(q)
          )
      )
    : nodes;

  const obsCount = nodes.reduce((sum, n) => sum + n.observables.length, 0);
  el.mapSheetSubtitle.textContent = `${nodes.length} mechanisms · ${obsCount} everyday states (${state.corpus})`;

  if (filtered.length === 0) {
    el.mapSheetBody.innerHTML = `<p style="color:var(--ink-mid);font-size:0.88rem;">No matching mechanisms in the ${state.corpus} corpus.</p>`;
    return;
  }

  const depths = computeNodeDepths(nodes);
  const byDepth = new Map<number, MechanismNode[]>();
  for (const n of filtered) {
    const d = depths.get(n.id) ?? 0;
    const list = byDepth.get(d) ?? [];
    list.push(n);
    byDepth.set(d, list);
  }

  const sortedDepths = Array.from(byDepth.keys()).sort((a, b) => a - b);
  el.mapSheetBody.innerHTML = sortedDepths
    .map((d) => {
      const list = byDepth.get(d)!.sort((a, b) => a.title.localeCompare(b.title));
      return `
        <div class="depth-group">
          <h3 class="depth-group-title">DAG Depth ${d}${d === 0 ? " · Root Concepts" : ""}</h3>
          <div class="map-node-list">
            ${list
              .map(
                (n) => `
                <button type="button" class="map-node-card" data-map-id="${n.id}">
                  <div class="map-node-top">
                    <strong>${escapeHtml(n.title)}</strong>
                    <span class="map-node-meta">Age ${n.min_age}+${n.ar_overlay ? " · AR" : ""}</span>
                  </div>
                  <p class="map-node-sub">${escapeHtml(
                    n.observables.map((o) => prettySnake(o.object)).join(", ")
                  )}</p>
                </button>`
              )
              .join("")}
          </div>
        </div>`;
    })
    .join("");

  el.mapSheetBody.querySelectorAll<HTMLButtonElement>(".map-node-card").forEach((card) => {
    card.addEventListener("click", () => {
      const id = card.dataset.mapId!;
      const node = activeNodesMap().get(id);
      el.mapSheet.hidden = true;
      el.launchCard.hidden = true;
      openInspector(id, node?.observables[0] ?? null);
    });
  });
}

/* ---------- Bootstrapping ---------- */

async function init(): Promise<void> {
  try {
    const [allRes, canonRes, obsRes, s1Res, s2Res] = await Promise.all([
      fetch("./edge-bundle/all.json"),
      fetch("./edge-bundle/canon.json"),
      fetch("./edge-bundle/observable_index.json"),
      fetch("./edge-bundle/stage1_objects.json"),
      fetch("./edge-bundle/stage2_states.json")
    ]);

    state.allGraph = await allRes.json();
    state.canonGraph = await canonRes.json();
    state.observableIndex = await obsRes.json();
    state.stage1Objects = (await s1Res.json()).objects ?? [];
    state.stage2States = (await s2Res.json()).multi_state_objects ?? {};

    el.dockNodeCount.textContent = String(state.allGraph?.meta.node_count ?? 0);
    setHudStatus(
      `Bundle Ready · ${state.allGraph?.meta.node_count ?? 0} nodes`,
      "ready"
    );
  } catch (err) {
    setHudStatus("Missing edge-bundle — run uv run tools/build.py", "idle");
    console.error(err);
    return;
  }

  // Event listeners
  el.btnStartCamera.addEventListener("click", () => {
    void startLiveCamera();
  });
  el.btnStartSim.addEventListener("click", () => startSimulatedStream());

  el.photoInput.addEventListener("change", () => {
    const file = el.photoInput.files?.[0];
    if (file) {
      void analyzeUploadedPhoto(file);
      el.photoInput.value = "";
    }
  });

  el.btnSwitchSource.addEventListener("click", () => {
    stopFeed();
    state.feedMode = "idle";
    el.bottomDock.hidden = true;
    el.launchCard.hidden = false;
    setHudStatus("Choose capture source", "ready");
  });

  el.reticlePill.addEventListener("click", (e) => {
    e.stopPropagation();
    if (state.nearestTrack) void handleTrackTap(state.nearestTrack);
  });

  el.btnInspectReticle.addEventListener("click", () => {
    if (state.nearestTrack) {
      void handleTrackTap(state.nearestTrack);
    } else {
      showAbstention("Aim the center reticle near a tracked pulsing dot.");
    }
  });

  // Tapping empty viewfinder -> Calibrated Abstention
  el.viewfinder.addEventListener("click", (e) => {
    const target = e.target as HTMLElement;
    if (
      state.feedMode === "idle" ||
      state.pausedForSheet ||
      target.closest(".anchor-dot") ||
      target.closest(".top-hud") ||
      target.closest(".bottom-dock") ||
      target.closest(".reticle-pill") ||
      target.closest(".stage2-sheet") ||
      target.closest(".abstention-pill") ||
      target.closest(".launch-card")
    ) {
      return;
    }
    showAbstention();
  });

  el.btnCloseAbstention.addEventListener("click", () => hideAbstention());
  el.btnCloseStage2.addEventListener("click", () => hideStage2Sheet());
  el.btnCloseSheet.addEventListener("click", () => closeInspector());

  el.btnExpandSheet.addEventListener("click", () => {
    const expanded = el.inspectorSheet.dataset.snap === "expanded";
    el.inspectorSheet.dataset.snap = expanded ? "peek" : "expanded";
    el.btnExpandSheet.textContent = expanded ? "Expand" : "Collapse";
  });

  // Touch drag-up / drag-down on sheet handle
  let touchStartY = 0;
  el.sheetChrome.addEventListener("touchstart", (e) => {
    touchStartY = e.touches[0]?.clientY ?? 0;
  });
  el.sheetChrome.addEventListener("touchend", (e) => {
    const endY = e.changedTouches[0]?.clientY ?? touchStartY;
    const dy = endY - touchStartY;
    if (dy < -36) {
      el.inspectorSheet.dataset.snap = "expanded";
      el.btnExpandSheet.textContent = "Collapse";
    } else if (dy > 55) {
      if (el.inspectorSheet.dataset.snap === "expanded") {
        el.inspectorSheet.dataset.snap = "peek";
        el.btnExpandSheet.textContent = "Expand";
      } else {
        closeInspector();
      }
    }
  });

  el.btnToggleCallouts.addEventListener("click", () => {
    state.showCallouts = !state.showCallouts;
    el.btnToggleCallouts.textContent = state.showCallouts ? "Hide pins" : "Show pins";
    if (state.selectedMechanismId) {
      const node = activeNodesMap().get(state.selectedMechanismId);
      if (node) renderARPins(node);
    }
  });

  el.tierRange.addEventListener("input", () => setTierIndex(Number(el.tierRange.value)));
  el.tierButtons.forEach((btn) => {
    btn.addEventListener("click", () => setTierIndex(Number(btn.dataset.tier)));
  });

  // Open / close full-screen Mobile Mechanism Map
  const openMap = () => {
    renderMapSheet(el.mapSearchInput.value);
    el.mapSheet.hidden = false;
  };
  el.btnOpenMap.addEventListener("click", openMap);
  el.btnDockMap.addEventListener("click", openMap);
  el.btnCloseMap.addEventListener("click", () => {
    el.mapSheet.hidden = true;
  });
  el.mapSearchInput.addEventListener("input", () => renderMapSheet(el.mapSearchInput.value));

  el.btnToggleCorpus.addEventListener("click", () => {
    state.corpus = state.corpus === "all" ? "canon" : "all";
    el.btnToggleCorpus.textContent =
      state.corpus === "all"
        ? "All"
        : `Canon (${state.canonGraph?.meta.node_count ?? 0})`;
    el.dockNodeCount.textContent = String(activeNodes().length);
    renderTracks();
    if (!el.mapSheet.hidden) renderMapSheet(el.mapSearchInput.value);
  });

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

void init();
