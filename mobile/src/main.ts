import "./styles.css";
import {
  openRearCamera,
  renderSimulatedCameraFrame,
  sampleSimulatedDetections
} from "./cameraFeed.ts";
import {
  AGE_PROFILES,
  TIER_LIST,
  type AgeProfile,
  type FrenchBundle,
  type GraphArtifact,
  type MechanismNode,
  type NormalizedBox,
  type ObservableIndexEntry,
  type Stage1ObjectEntry,
  type Stage2StateCandidate,
  type TrackedObject
} from "./types.ts";
import {
  computeNodeDepths,
  computeStrictObjectOverlayRect,
  escapeHtml,
  formatScienceText,
  isLiveARTargetVisible,
  resolveCalloutLabel,
  viewportTapToSourceCrop
} from "./vision/pipeline.ts";
import type { Stage1EmbeddingEntry } from "./vision/cropMatcher.ts";
import { buildWonderHuntPrompt, SpeechNarrator } from "./speech.ts";
import { findNearestToReticle, IoUTracker } from "./vision/tracker.ts";
import { VisionEngine } from "./vision/visionEngine.ts";

const AGE_STORAGE_KEY = "mechanism_atlas_age_idx";
const ONBOARDED_STORAGE_KEY = "mechanism_atlas_onboarded";
type FeedMode = "idle" | "camera" | "photo" | "sim";

function isReturningExplorer(): boolean {
  try {
    return localStorage.getItem(ONBOARDED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function markOnboarded(): void {
  try {
    localStorage.setItem(ONBOARDED_STORAGE_KEY, "1");
  } catch {
    // Ignore private mode storage errors
  }
  el.launchAgeCard.hidden = true;
}

function loadSavedAgeIndex(): number {
  try {
    const raw = localStorage.getItem(AGE_STORAGE_KEY);
    if (raw !== null) {
      const idx = Number(raw);
      if (Number.isInteger(idx) && idx >= 0 && idx < AGE_PROFILES.length) {
        return idx;
      }
    }
  } catch {
    // Ignore storage errors in private mode
  }
  return 2; // Default: Ages 11-13
}

const initialAgeIdx = loadSavedAgeIndex();

const state = {
  allGraph: null as GraphArtifact | null,
  canonGraph: null as GraphArtifact | null,
  fr: null as FrenchBundle | null,
  observableIndex: [] as ObservableIndexEntry[],
  stage1Objects: [] as Stage1ObjectEntry[],
  stage2States: {} as Record<string, Stage2StateCandidate[]>,
  corpus: "all" as "all" | "canon",
  ageProfileIndex: initialAgeIdx,
  feedMode: "idle" as FeedMode,
  cameraStream: null as MediaStream | null,
  rafId: null as number | null,
  detectInFlight: false,
  lastDetectTimeMs: 0,
  inspecting: false,
  liveTrackAR: true,
  arActive: false,
  lastLockedSeenMs: null as number | null,
  targetInFrame: false,
  lockedObjectId: null as string | null,
  lockedBox: null as NormalizedBox | null,
  tracks: [] as TrackedObject[],
  nearestTrack: null as TrackedObject | null,
  selectedMechanismId: null as string | null,
  selectedTrigger: null as { object: string; state: string; visual_cue: string } | null,
  tierIndex: initialAgeIdx,
  answerRevealed: false,
  activePanel: "none" as "none" | "how" | "curiosity" | "deeper",
  cardObjectId: null as string | null,
  cardSiblings: [] as Stage2StateCandidate[],
  cardSiblingIndex: 0,
  activePinIndex: 0,
  tourRunning: false,
  falsePositiveLog: [] as Array<{ object: string; at: string }>
};

const narrator = new SpeechNarrator();

// N=2 consecutive frame confirmation (~200 ms at ~100 ms/frame CPU SIMD) eliminates single-frame flicker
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
  tapScanRing: document.getElementById("tap-scan-ring") as HTMLElement,
  tapScanLabel: document.getElementById("tap-scan-label") as HTMLElement,
  arLayer: document.getElementById("ar-layer") as HTMLElement,
  arTargetBox: document.getElementById("ar-target-box") as HTMLElement,
  arLockedCard: document.getElementById("ar-locked-card") as HTMLElement,
  arSvgImg: document.getElementById("ar-svg-img") as HTMLImageElement,
  arPinsLayer: document.getElementById("ar-pins-layer") as HTMLElement,
  arFocusCaption: document.getElementById("ar-focus-caption") as HTMLElement,
  btnPinPrev: document.getElementById("btn-pin-prev") as HTMLButtonElement,
  btnPinNext: document.getElementById("btn-pin-next") as HTMLButtonElement,
  btnCaptionSpeak: document.getElementById("btn-caption-speak") as HTMLButtonElement,
  captionNum: document.getElementById("caption-num") as HTMLElement,
  captionText: document.getElementById("caption-text") as HTMLElement,
  arControlsBar: document.getElementById("ar-controls-bar") as HTMLElement,
  btnHideAr: document.getElementById("btn-hide-ar") as HTMLButtonElement,
  statusDot: document.getElementById("status-dot") as HTMLElement,
  statusText: document.getElementById("status-text") as HTMLElement,
  btnHudAge: document.getElementById("btn-hud-age") as HTMLButtonElement,
  photoInput: document.getElementById("photo-input") as HTMLInputElement,
  btnOpenMap: document.getElementById("btn-open-map") as HTMLButtonElement,
  launchCard: document.getElementById("launch-card") as HTMLElement,
  launchAgeCard: document.getElementById("launch-age-card") as HTMLElement,
  launchAgePills: document.querySelectorAll<HTMLButtonElement>("#launch-age-pills .age-pill"),
  hudAgePills: document.querySelectorAll<HTMLButtonElement>("#hud-age-pills .age-pill"),
  agePickerCount: document.getElementById("age-picker-count") as HTMLElement,
  agePickerTagline: document.getElementById("age-picker-tagline") as HTMLElement,
  agePopover: document.getElementById("age-popover") as HTMLElement,
  agePopoverSummary: document.getElementById("age-popover-summary") as HTMLElement,
  btnCloseAgePopover: document.getElementById("btn-close-age-popover") as HTMLButtonElement,
  btnToggleCorpus: document.getElementById("btn-toggle-corpus") as HTMLButtonElement,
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
  sheetScroll: document.getElementById("sheet-scroll") as HTMLElement,
  sheetObjectPill: document.getElementById("sheet-object-pill") as HTMLElement,
  cardSwitcher: document.getElementById("card-switcher") as HTMLElement,
  cardDots: document.getElementById("card-dots") as HTMLElement,
  cardTopic: document.getElementById("card-topic") as HTMLElement,
  btnCardPrev: document.getElementById("btn-card-prev") as HTMLButtonElement,
  btnCardNext: document.getElementById("btn-card-next") as HTMLButtonElement,
  sparkCard: document.getElementById("spark-card") as HTMLElement,
  btnExpandSheet: document.getElementById("btn-expand-sheet") as HTMLButtonElement,
  btnWrongObject: document.getElementById("btn-wrong-object") as HTMLButtonElement,
  btnCloseSheet: document.getElementById("btn-close-sheet") as HTMLButtonElement,
  sparkKindPill: document.getElementById("spark-kind-pill") as HTMLElement,
  cardHook: document.getElementById("card-hook") as HTMLElement,
  sparkRevealRow: document.getElementById("spark-reveal-row") as HTMLElement,
  btnRevealAnswer: document.getElementById("btn-reveal-answer") as HTMLButtonElement,
  cardAnswerBox: document.getElementById("card-answer-box") as HTMLElement,
  cardAnswerText: document.getElementById("card-answer-text") as HTMLElement,
  pullChips: document.querySelectorAll<HTMLButtonElement>("#pull-chips .pull-chip"),
  panelHow: document.getElementById("panel-how") as HTMLElement,
  panelCuriosity: document.getElementById("panel-curiosity") as HTMLElement,
  panelDeeper: document.getElementById("panel-deeper") as HTMLElement,
  btnFooterAr: document.getElementById("btn-footer-ar") as HTMLButtonElement,
  btnFooterArLabel: document.getElementById("btn-footer-ar-label") as HTMLElement,
  cardDiagramBox: document.getElementById("card-diagram-box") as HTMLElement,
  cardDiagramStatus: document.getElementById("card-diagram-status") as HTMLElement,
  cardSvgImg: document.getElementById("card-svg-img") as HTMLImageElement,
  cardPinsLayer: document.getElementById("card-pins-layer") as HTMLElement,
  btnCardPinPrev: document.getElementById("btn-card-pin-prev") as HTMLButtonElement,
  btnCardPinNext: document.getElementById("btn-card-pin-next") as HTMLButtonElement,
  btnCardCaptionSpeak: document.getElementById("btn-card-caption-speak") as HTMLButtonElement,
  cardCaptionNum: document.getElementById("card-caption-num") as HTMLElement,
  cardCaptionText: document.getElementById("card-caption-text") as HTMLElement,
  curiosityText: document.getElementById("curiosity-text") as HTMLElement,
  mechTitle: document.getElementById("mech-title") as HTMLElement,
  tierRange: document.getElementById("tier-range") as HTMLInputElement,
  tierButtons: document.querySelectorAll<HTMLButtonElement>(".tier-btn"),
  tierSyncLabel: document.getElementById("tier-sync-label") as HTMLElement,
  btnListen: document.getElementById("btn-listen") as HTMLButtonElement,
  btnTourPins: document.getElementById("btn-tour-pins") as HTMLButtonElement,
  audioStatus: document.getElementById("audio-status") as HTMLElement,
  explanationText: document.getElementById("explanation-text") as HTMLElement,
  mythBox: document.getElementById("myth-box") as HTMLElement,
  mythList: document.getElementById("myth-list") as HTMLElement,
  wonderHuntCard: document.getElementById("wonder-hunt-card") as HTMLElement,
  wonderHuntText: document.getElementById("wonder-hunt-text") as HTMLElement,
  btnWonderHunt: document.getElementById("btn-wonder-hunt") as HTMLButtonElement,
  observableCards: document.getElementById("observable-cards") as HTMLElement,
  prereqRow: document.getElementById("prereq-row") as HTMLElement,
  unlocksRow: document.getElementById("unlocks-row") as HTMLElement,
  provenanceBody: document.getElementById("provenance-body") as HTMLElement,
  mapSheet: document.getElementById("map-sheet") as HTMLElement,
  mapSheetSubtitle: document.getElementById("map-sheet-subtitle") as HTMLElement,
  btnCloseMap: document.getElementById("btn-close-map") as HTMLButtonElement,
  mapSearchInput: document.getElementById("map-search-input") as HTMLInputElement,
  mapShowAllAges: document.getElementById("map-show-all-ages") as HTMLInputElement,
  mapSheetBody: document.getElementById("map-sheet-body") as HTMLElement
};

const vision = new VisionEngine((status) => {
  // Never overwrite live camera telemetry during silent background Stage 2 preload
  if (status.stage === "stage2" && state.feedMode !== "idle" && !tapScanInFlight) {
    return;
  }
  setHudStatus(
    status.detail,
    status.state === "ready" ? "ready" : status.state === "error" ? "idle" : "loading"
  );
});

function currentAgeProfile(): AgeProfile {
  return AGE_PROFILES[state.ageProfileIndex];
}

function setHudStatus(text: string, mode: "ready" | "paused" | "loading" | "idle"): void {
  el.statusText.textContent = text;
  el.statusDot.classList.toggle("is-ready", mode === "ready");
  el.statusDot.classList.toggle("is-paused", mode === "paused");
}

function corpusNodes(): MechanismNode[] {
  const graph = state.corpus === "canon" ? state.canonGraph : state.allGraph;
  return graph ? graph.nodes : [];
}

function ageFilteredNodes(includeAllAges = false): MechanismNode[] {
  const nodes = corpusNodes();
  if (includeAllAges) return nodes;
  const maxAge = currentAgeProfile().maxAge;
  return nodes.filter((n) => n.min_age <= maxAge);
}

function corpusNodesMap(): Map<string, MechanismNode> {
  return new Map(corpusNodes().map((n) => [n.id, n]));
}

function prettySnake(id: string): string {
  return id
    .split("_")
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");
}

function objectLabel(objectId: string): string {
  return state.fr?.objects[objectId] ?? prettySnake(objectId);
}

function stateLabel(stateId: string): string {
  return state.fr?.states[stateId] ?? prettySnake(stateId);
}

function applyFrenchOverlay(fr: FrenchBundle): void {
  state.fr = fr;
  const localizeGraph = (graph: GraphArtifact | null) => {
    if (!graph) return;
    for (const node of graph.nodes) {
      const fm = fr.mechanisms[node.id];
      if (!fm) continue;
      node.title = fm.title;
      if (fm.card) node.card = fm.card;
      node.safety.rules = [...fm.safety_rules];
      node.common_myths = [...fm.common_myths];
      node.explanations = { ...node.explanations, ...fm.explanations };
      for (const obs of node.observables) {
        const key = `${obs.object}::${obs.state}`;
        if (fm.observables[key]) {
          obs.visual_cue = fm.observables[key];
        }
      }
      if (node.ar_overlay && fm.callouts) {
        for (const callout of node.ar_overlay.callouts) {
          const translated = fm.callouts[callout.id];
          if (translated) {
            callout.labels = { ...callout.labels, ...translated };
          }
        }
      }
    }
  };

  localizeGraph(state.allGraph);
  localizeGraph(state.canonGraph);

  for (const entry of state.observableIndex) {
    const cue = fr.mechanisms[entry.mechanism_id]?.observables?.[`${entry.object}::${entry.state}`];
    if (cue) entry.visual_cue = cue;
  }

  for (const item of state.stage1Objects) {
    if (fr.objects[item.object]) {
      item.display_name = fr.objects[item.object];
    }
  }

  for (const [objId, candidates] of Object.entries(state.stage2States)) {
    for (const cand of candidates) {
      const fm = fr.mechanisms[cand.mechanism_id];
      if (!fm) continue;
      cand.mechanism_title = fm.title;
      const cue = fm.observables?.[`${objId}::${cand.state}`];
      if (cue) cand.visual_cue = cue;
    }
  }
}

function getStatesForObject(objectId: string, respectAge = true): Stage2StateCandidate[] {
  const nodesMap = corpusNodesMap();
  const maxAge = currentAgeProfile().maxAge;
  const candidates: Stage2StateCandidate[] = [];

  for (const entry of state.observableIndex) {
    if (entry.object !== objectId) continue;
    const node = nodesMap.get(entry.mechanism_id);
    if (!node) continue;
    if (respectAge && node.min_age > maxAge) continue;

    const precompiled = state.stage2States[objectId]?.find(
      (c) => c.state === entry.state && c.mechanism_id === entry.mechanism_id
    );
    candidates.push(
      precompiled ?? {
        state: entry.state,
        visual_cue: entry.visual_cue,
        clip_prompt: `a photo of ${prettySnake(entry.object).toLowerCase()}: ${entry.visual_cue.toLowerCase()}`,
        mechanism_id: entry.mechanism_id,
        mechanism_title: node.title,
        min_age: node.min_age,
        status: entry.status
      }
    );
  }
  if (objectId === "refrigerator") {
    candidates.sort((a, b) =>
      a.mechanism_id === "vapor_compression_cycle"
        ? -1
        : b.mechanism_id === "vapor_compression_cycle"
        ? 1
        : 0
    );
  }
  return candidates;
}

function applyAgeProfile(idx: number): void {
  state.ageProfileIndex = Math.max(0, Math.min(AGE_PROFILES.length - 1, idx));
  try {
    localStorage.setItem(AGE_STORAGE_KEY, String(state.ageProfileIndex));
  } catch {
    // Ignore storage error
  }

  const profile = currentAgeProfile();
  // Sync default explanation depth tier to chosen Explorer Age
  setTierIndex(profile.tierIndex);

  el.btnHudAge.textContent = profile.shortLabel;
  el.launchAgePills.forEach((b) =>
    b.classList.toggle("is-active", Number(b.dataset.ageIdx) === state.ageProfileIndex)
  );
  el.hudAgePills.forEach((b) =>
    b.classList.toggle("is-active", Number(b.dataset.ageIdx) === state.ageProfileIndex)
  );

  const count = ageFilteredNodes(false).length;
  el.agePickerCount.textContent = `${count} mécanisme${count > 1 ? "s" : ""}`;
  el.agePickerTagline.textContent = profile.tagline;
  el.agePopoverSummary.textContent = `${profile.label} : ${count} mécanismes actifs`;
  el.dockNodeCount.textContent = String(count);

  // Reset tracker so dots immediately reflect new age filter
  tracker.reset();
  state.tracks = [];
  state.nearestTrack = null;
  renderTracks();

  if (!el.mapSheet.hidden) {
    renderMapSheet(el.mapSearchInput.value);
  }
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
  el.agePopover.hidden = true;
  setHudStatus("Démarrage caméra…", "loading");

  try {
    state.cameraStream = await openRearCamera(el.cameraVideo);
    state.feedMode = "camera";
    el.cameraVideo.hidden = false;
    el.launchCard.hidden = true;
    el.bottomDock.hidden = false;

    vision.warmupStage1().catch((err) => {
      setHudStatus(`IA hors ligne (${String(err).slice(0, 22)})`, "idle");
    });

    scheduleFrameLoop();
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Accès caméra refusé";
    setHudStatus("Caméra indisponible", "idle");
    showAbstention(`${msg}. Utilisez « Prendre / choisir une photo » ou « Aperçu avec scène simulée ».`);
  }
}

function startSimulatedStream(): void {
  stopFeed();
  hideAbstention();
  hideStage2Sheet();
  el.agePopover.hidden = true;
  state.feedMode = "sim";
  el.simCanvas.hidden = false;
  el.launchCard.hidden = true;
  el.bottomDock.hidden = false;
  setHudStatus(`Scène · ${currentAgeProfile().shortLabel}`, "ready");
  scheduleFrameLoop();
}

async function analyzeUploadedPhoto(file: File): Promise<void> {
  if (state.inspecting) closeInspector();
  stopFeed();
  hideAbstention();
  hideStage2Sheet();
  el.agePopover.hidden = true;

  const url = URL.createObjectURL(file);
  el.capturedPhoto.src = url;
  await new Promise<void>((resolve, reject) => {
    el.capturedPhoto.onload = () => resolve();
    el.capturedPhoto.onerror = () => reject(new Error("Impossible de décoder l'image"));
  });

  state.feedMode = "photo";
  el.capturedPhoto.hidden = false;
  el.launchCard.hidden = true;
  el.bottomDock.hidden = false;
  setHudStatus("Analyse de la photo…", "loading");

  try {
    const viewRect = el.viewfinder.getBoundingClientRect();
    const { detections, filteredByAgeCount, latencyMs } = await vision.detectFrame(
      el.capturedPhoto,
      state.stage1Objects,
      { width: viewRect.width || 390, height: viewRect.height || 844 },
      currentAgeProfile().maxAge
    );
    const now = performance.now();
    tracker.reset();
    let confirmed: TrackedObject[] = [];
    for (let i = 0; i < 3; i++) {
      confirmed = tracker.update(detections, now + i * 50);
    }
    state.tracks = confirmed;
    state.nearestTrack = findNearestToReticle(confirmed);
    renderTracks();

    if (confirmed.length === 0) {
      setHudStatus(`IA ${latencyMs} ms · 0 résultat`, "ready");
      showAbstention(
        filteredByAgeCount > 0
          ? `${filteredByAgeCount} objet(s) masqué(s) par le filtre ${currentAgeProfile().label}. Touchez le badge d'âge en haut pour afficher les niveaux avancés.`
          : "Aucun objet scientifique détecté automatiquement. Touchez directement un objet sur la photo pour lancer le scan tactile."
      );
    } else {
      setHudStatus(
        `IA ${latencyMs} ms · ${confirmed.length} détecté${confirmed.length > 1 ? "s" : ""}`,
        "ready"
      );
    }
  } catch (err) {
    setHudStatus("Échec de l'analyse", "idle");
    showAbstention(err instanceof Error ? err.message : "Erreur d'inférence sur l'appareil");
  }
}

function scheduleFrameLoop(): void {
  const tick = (nowMs: number) => {
    const shouldDetectWhileInspecting = state.inspecting && state.liveTrackAR;
    const activeDetection = !state.inspecting || shouldDetectWhileInspecting;
    // Run slightly slower (120 ms) while live-tracking AR to keep thermals cool
    const intervalMs = state.inspecting ? 120 : 85;

    if (state.feedMode === "sim") {
      if (!state.inspecting || state.liveTrackAR) {
        renderSimulatedCameraFrame(el.simCanvas, nowMs);
      }
      if (activeDetection && nowMs - state.lastDetectTimeMs >= intervalMs) {
        state.lastDetectTimeMs = nowMs;
        const { detections, filteredByAgeCount } = sampleSimulatedDetections(
          nowMs,
          state.stage1Objects,
          currentAgeProfile().maxAge
        );
        state.tracks = tracker.update(detections, nowMs);
        state.nearestTrack = findNearestToReticle(state.tracks);
        if (state.inspecting) {
          syncLiveLockedOverlay();
        } else {
          renderTracks();
          const hiddenNote =
            filteredByAgeCount > 0 ? ` · ${filteredByAgeCount} masqué${filteredByAgeCount > 1 ? "s" : ""}` : "";
          setHudStatus(
            `Scène · ${state.tracks.length} détecté${state.tracks.length > 1 ? "s" : ""}${hiddenNote}`,
            "ready"
          );
        }
      }
    } else if (state.feedMode === "camera") {
      if (
        vision.stage1Ready &&
        activeDetection &&
        !state.detectInFlight &&
        el.cameraVideo.readyState >= 2 &&
        nowMs - state.lastDetectTimeMs >= intervalMs
      ) {
        state.detectInFlight = true;
        state.lastDetectTimeMs = nowMs;
        const viewRect = el.viewfinder.getBoundingClientRect();
        vision
          .detectFrame(
            el.cameraVideo,
            state.stage1Objects,
            { width: viewRect.width || 390, height: viewRect.height || 844 },
            currentAgeProfile().maxAge
          )
          .then(({ detections, rawLabels, filteredByAgeCount, latencyMs }) => {
            if (state.feedMode !== "camera") return;
            state.tracks = tracker.update(detections, performance.now());
            state.nearestTrack = findNearestToReticle(state.tracks);

            if (state.inspecting) {
              syncLiveLockedOverlay();
              setHudStatus(`AR direct · ${latencyMs} ms`, "ready");
            } else {
              renderTracks();
              const summary =
                state.tracks.length > 0
                  ? `${state.tracks.length} détecté${state.tracks.length > 1 ? "s" : ""}`
                  : filteredByAgeCount > 0
                  ? `${filteredByAgeCount} >${currentAgeProfile().maxAge} ans`
                  : rawLabels.length > 0
                  ? "touchez un objet"
                  : "recherche…";
              setHudStatus(`IA ${latencyMs} ms · ${summary}`, "ready");
            }
          })
          .catch((err) => {
            const msg = err instanceof Error ? err.message : String(err);
            setHudStatus(`Err : ${msg.slice(0, 24)}`, "idle");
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

/* ---------- Strict Object-Locked 2D AR Positioning & Presence ---------- */

function canLiveTrackObject(objectId: string | null): boolean {
  if (!objectId) return false;
  if (objectId === "sky") return true;
  const entry = state.stage1Objects.find((o) => o.object === objectId);
  return Boolean(entry && entry.detector_aliases.length > 0);
}

function syncARLayer(node: MechanismNode | null): void {
  const sheetExpanded = el.inspectorSheet.dataset.snap === "expanded";
  const hasOverlay = Boolean(node?.ar_overlay);

  // Strict spatial AR rule: NEVER show AR overlay or brackets if object is out of frame or sheet is expanded!
  if (!node || !state.targetInFrame || !state.lockedBox || sheetExpanded) {
    el.arLayer.hidden = true;
    el.arTargetBox.hidden = true;
    el.arLockedCard.classList.remove("is-visible");
    el.arLockedCard.hidden = true;
    el.arFocusCaption.hidden = true;
    el.arControlsBar.hidden = true;
  } else {
    el.arLayer.hidden = false;
    el.arTargetBox.hidden = false;
    el.arTargetBox.style.left = `${state.lockedBox.x * 100}%`;
    el.arTargetBox.style.top = `${state.lockedBox.y * 100}%`;
    el.arTargetBox.style.width = `${state.lockedBox.w * 100}%`;
    el.arTargetBox.style.height = `${state.lockedBox.h * 100}%`;

    // On-demand AR: transparent glowing blueprint fades & scales smoothly onto the object!
    if (state.arActive && hasOverlay) {
      const rect = computeStrictObjectOverlayRect(state.lockedBox, 0.11, 0.48);
      el.arLockedCard.style.left = `${rect.x * 100}%`;
      el.arLockedCard.style.top = `${rect.y * 100}%`;
      el.arLockedCard.style.width = `${rect.w * 100}%`;
      el.arLockedCard.style.height = `${rect.h * 100}%`;
      const wasHidden = el.arLockedCard.hidden;
      el.arLockedCard.hidden = false;
      if (wasHidden) {
        requestAnimationFrame(() => el.arLockedCard.classList.add("is-visible"));
      } else {
        el.arLockedCard.classList.add("is-visible");
      }
      el.arControlsBar.hidden = false;
      el.arFocusCaption.hidden = (node.ar_overlay?.callouts.length ?? 0) === 0;
    } else {
      el.arLockedCard.classList.remove("is-visible");
      el.arLockedCard.hidden = true;
      el.arControlsBar.hidden = true;
      el.arFocusCaption.hidden = true;
    }
  }

  // Keep footer AR icon tab ALWAYS visible whenever a schematic exists!
  if (!node || !hasOverlay) {
    el.btnFooterAr.hidden = true;
    el.cardDiagramBox.hidden = true;
    return;
  }

  const canProjectOnCamera = state.targetInFrame && state.lockedBox !== null;
  const isArShowing = state.arActive && canProjectOnCamera && !sheetExpanded;
  el.btnFooterAr.hidden = false;
  el.btnFooterAr.classList.toggle("is-active", isArShowing);
  el.btnFooterArLabel.textContent = isArShowing ? "AR" : canProjectOnCamera ? "AR" : "Schéma";

  const pinCount = node.ar_overlay!.callouts.length;
  if (isArShowing) {
    el.cardDiagramStatus.textContent = "Sur l'objet · aussi ici";
  } else if (state.lockedObjectId && !state.targetInFrame) {
    el.cardDiagramStatus.textContent = "Hors champ · schéma ici";
  } else {
    el.cardDiagramStatus.textContent = `Schéma (1–${pinCount})`;
  }
}

function syncLiveLockedOverlay(): void {
  if (!state.lockedObjectId || !state.liveTrackAR) return;
  const nowMs = performance.now();
  const match = state.tracks.find((t) => t.ontologyObject === state.lockedObjectId);
  if (match) {
    state.lockedBox = match.box;
    state.lastLockedSeenMs = nowMs;
    state.targetInFrame = true;
  } else {
    // Generous 2000 ms hysteresis absorbs real-phone detector dips while still hiding AR cleanly when panning away!
    state.targetInFrame = isLiveARTargetVisible(state.lastLockedSeenMs, nowMs, 2000);
  }
  const node = state.selectedMechanismId
    ? corpusNodesMap().get(state.selectedMechanismId) ?? null
    : null;
  syncARLayer(node);
}

/* ---------- Anchor Dots & Tap-to-Inspect ---------- */

function renderTracks(): void {
  if (state.inspecting) {
    el.anchorLayer.innerHTML = "";
    el.reticlePill.hidden = true;
    return;
  }

  const activeObjects = new Set(state.tracks.map((t) => t.ontologyObject));
  // Remove dots for objects that left the frame
  el.anchorLayer.querySelectorAll<HTMLButtonElement>(".anchor-dot").forEach((node) => {
    if (!activeObjects.has(node.dataset.object ?? "")) {
      node.remove();
    }
  });

  // Reuse existing DOM nodes in-place so pointerdown->click is NEVER dropped mid-frame on iPhone Safari!
  for (const track of state.tracks) {
    const states = getStatesForObject(track.ontologyObject, true);
    const isMulti = states.length > 1;
    const dotLabel = objectLabel(track.ontologyObject);
    let btn = el.anchorLayer.querySelector<HTMLButtonElement>(
      `.anchor-dot[data-object="${track.ontologyObject}"]`
    );

    if (!btn) {
      btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.object = track.ontologyObject;
      btn.innerHTML = `
        <span class="anchor-dot-ring"></span>
        <span class="anchor-dot-core"></span>
        <span class="anchor-dot-tag"></span>
      `;
      const objId = track.ontologyObject;
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const latest = state.tracks.find((t) => t.ontologyObject === objId);
        if (latest) void handleTrackTap(latest);
      });
      el.anchorLayer.appendChild(btn);
    }

    btn.className = `anchor-dot${isMulti ? " is-multi" : ""}`;
    btn.style.left = `${track.centerX * 100}%`;
    btn.style.top = `${track.centerY * 100}%`;
    btn.setAttribute("aria-label", `${dotLabel} ${Math.round(track.score * 100)}%`);
    const tagEl = btn.querySelector(".anchor-dot-tag");
    if (tagEl) {
      tagEl.textContent = `${dotLabel} · ${Math.round(track.score * 100)}%`;
    }
  }

  if (state.nearestTrack) {
    const states = getStatesForObject(state.nearestTrack.ontologyObject, true);
    const label = objectLabel(state.nearestTrack.ontologyObject);
    el.reticlePill.textContent =
      states.length > 1
        ? `${label} · ${states.length} cartes`
        : `${label} · toucher`;
    el.reticlePill.hidden = false;
  } else {
    el.reticlePill.hidden = true;
  }
}

async function handleTrackTap(track: TrackedObject): Promise<void> {
  hideAbstention();
  el.agePopover.hidden = true;
  const candidates = getStatesForObject(track.ontologyObject, true);
  const label = objectLabel(track.ontologyObject);

  if (candidates.length === 0) {
    showAbstention(
      state.corpus === "canon"
        ? `Aucun nœud validé ne couvre encore : ${label}.`
        : `${label} dépasse votre filtre d'âge (${currentAgeProfile().label}).`
    );
    return;
  }

  if (candidates.length === 1) {
    const only = candidates[0];
    openInspector(
      only.mechanism_id,
      { object: track.ontologyObject, state: only.state, visual_cue: only.visual_cue },
      track.box,
      track.ontologyObject
    );
    return;
  }

  // Multi-phenomenon object: use Stage 2 CLIP to rank the best matching card first if available,
  // then open DIRECTLY into Card 1 with the 1/N switcher tabs at the top (zero modal friction!)
  let orderedCandidates = [...candidates];
  if (track.ontologyObject === "refrigerator") {
    orderedCandidates.sort((a, b) =>
      a.mechanism_id === "vapor_compression_cycle"
        ? -1
        : b.mechanism_id === "vapor_compression_cycle"
        ? 1
        : 0
    );
  }

  const captureSource =
    state.feedMode === "camera"
      ? el.cameraVideo
      : state.feedMode === "photo"
      ? el.capturedPhoto
      : null;

  if (captureSource && vision.stage1Ready) {
    try {
      const { decision } = await vision.classifyStage2Crop(
        captureSource,
        track.box,
        orderedCandidates,
        track.ontologyObject
      );
      if (decision.kind === "resolved") {
        openInspector(
          decision.chosen.mechanism_id,
          {
            object: track.ontologyObject,
            state: decision.chosen.state,
            visual_cue: decision.chosen.visual_cue
          },
          track.box,
          track.ontologyObject
        );
        return;
      }
      if (decision.kind === "disambiguate" && decision.ranked.length > 0) {
        orderedCandidates = decision.ranked.map((r) => r.candidate);
      }
    } catch {
      // Fall through cleanly to top card with sibling switcher
    }
  }

  const first = orderedCandidates[0];
  openInspector(
    first.mechanism_id,
    {
      object: track.ontologyObject,
      state: first.state,
      visual_cue: first.visual_cue
    },
    track.box,
    track.ontologyObject
  );
}

function showTapAnywhereDisambiguation(
  candidates: Array<{ entry: Stage1EmbeddingEntry; score: number }>,
  viewportBox: NormalizedBox,
  latencyMs: number
): void {
  el.stage2Badge.textContent = `Scan tactile (${latencyMs} ms) · Confirmer`;
  el.stage2Heading.textContent = "Quel objet avez-vous touché ?";
  el.stage2List.innerHTML = candidates
    .map(
      ({ entry, score }, idx) => `
      <button type="button" class="stage2-option" data-tap-idx="${idx}">
        <div class="stage2-option-top">
          <strong>${escapeHtml(objectLabel(entry.object))}</strong>
          <span class="stage2-score">${Math.round(score * 100)}%</span>
        </div>
        <p>Dès ${entry.min_age} ans · Touchez pour explorer son mécanisme</p>
      </button>`
    )
    .join("");

  el.stage2List.querySelectorAll<HTMLButtonElement>(".stage2-option").forEach((btn) => {
    btn.addEventListener("click", () => {
      const chosen = candidates[Number(btn.dataset.tapIdx)].entry;
      hideStage2Sheet();
      const syntheticTrack: TrackedObject = {
        trackId: -1,
        ontologyObject: chosen.object,
        displayName: objectLabel(chosen.object),
        score: 0.8,
        box: viewportBox,
        centerX: viewportBox.x + viewportBox.w / 2,
        centerY: viewportBox.y + viewportBox.h / 2,
        hits: 1,
        missed: 0,
        confirmed: true
      };
      void handleTrackTap(syntheticTrack);
    });
  });

  el.stage2Sheet.hidden = false;
  el.bottomDock.hidden = true;
}

let tapScanInFlight = false;

async function handleTapAnywhere(tapNormX: number, tapNormY: number): Promise<void> {
  if (tapScanInFlight) return;
  hideAbstention();
  hideStage2Sheet();
  el.agePopover.hidden = true;

  // In simulated feed mode, empty taps demonstrate calibrated abstention directly
  if (state.feedMode !== "camera" && state.feedMode !== "photo") {
    showAbstention();
    return;
  }

  const source = state.feedMode === "camera" ? el.cameraVideo : el.capturedPhoto;
  const mediaW =
    source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
  const mediaH =
    source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
  const viewRect = el.viewfinder.getBoundingClientRect();
  const fitMode = state.feedMode === "camera" ? "cover" : "contain";

  const mapped = viewportTapToSourceCrop(
    tapNormX,
    tapNormY,
    mediaW,
    mediaH,
    viewRect.width || 390,
    viewRect.height || 844,
    fitMode
  );
  if (!mapped) {
    showAbstention("Touchez directement un objet dans l'image.");
    return;
  }

  tapScanInFlight = true;
  el.tapScanRing.style.left = `${tapNormX * 100}%`;
  el.tapScanRing.style.top = `${tapNormY * 100}%`;
  el.tapScanLabel.textContent = "Analyse en cours…";
  el.tapScanRing.hidden = false;

  try {
    const { decision, latencyMs } = await vision.matchTapAnywhere(
      source,
      mapped.sourceCrop,
      currentAgeProfile().maxAge
    );
    el.tapScanRing.hidden = true;

    if (decision.kind === "abstain") {
      setHudStatus(`Scan tactile ${latencyMs} ms · hors carte`, "ready");
      showAbstention(decision.reason);
      return;
    }

    if (decision.kind === "filtered_by_age") {
      const frName = objectLabel(decision.entry.object);
      setHudStatus(`Scan tactile ${latencyMs} ms · filtré`, "ready");
      showAbstention(
        `Ressemble à : ${frName} (dès ${decision.entry.min_age} ans) — masqué par votre filtre ${currentAgeProfile().label}. Touchez le badge d'âge en haut pour débloquer.`
      );
      return;
    }

    if (decision.kind === "disambiguate") {
      setHudStatus(`Scan tactile ${latencyMs} ms · choisir`, "ready");
      showTapAnywhereDisambiguation(decision.candidates, mapped.viewportBox, latencyMs);
      return;
    }

    // Resolved cleanly! Route through standard single-state vs Stage 2 handler
    const frName = objectLabel(decision.entry.object);
    setHudStatus(`Scan tactile ${latencyMs} ms · ${frName}`, "ready");
    const syntheticTrack: TrackedObject = {
      trackId: -1,
      ontologyObject: decision.entry.object,
      displayName: frName,
      score: decision.score,
      box: mapped.viewportBox,
      centerX: mapped.viewportBox.x + mapped.viewportBox.w / 2,
      centerY: mapped.viewportBox.y + mapped.viewportBox.h / 2,
      hits: 1,
      missed: 0,
      confirmed: true
    };
    await handleTrackTap(syntheticTrack);
  } catch (err) {
    el.tapScanRing.hidden = true;
    const msg = err instanceof Error ? err.message : String(err);
    setHudStatus(`Erreur scan tactile`, "idle");
    showAbstention(`Scan tactile indisponible : ${msg.slice(0, 60)}`);
  } finally {
    tapScanInFlight = false;
  }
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
    detail ?? "Touchez un point lumineux ou prenez une photo d'un objet suivi.";
  el.abstentionPill.hidden = false;
}

function hideAbstention(): void {
  el.abstentionPill.hidden = true;
}

/* ---------- AR Overlay & Mobile Bottom Sheet ---------- */

function setSheetSnap(snap: "peek" | "expanded"): void {
  el.inspectorSheet.dataset.snap = snap;
  el.btnExpandSheet.setAttribute("aria-label", snap === "expanded" ? "Réduire" : "Agrandir");
  el.btnExpandSheet.setAttribute("title", snap === "expanded" ? "Réduire" : "Agrandir");
  const node = state.selectedMechanismId
    ? corpusNodesMap().get(state.selectedMechanismId) ?? null
    : null;
  syncARLayer(node);
}

function setActivePanel(panel: "none" | "how" | "curiosity" | "deeper"): void {
  state.activePanel = state.activePanel === panel ? "none" : panel;
  el.panelHow.hidden = state.activePanel !== "how";
  el.panelCuriosity.hidden = state.activePanel !== "curiosity";
  el.panelDeeper.hidden = state.activePanel !== "deeper";
  el.pullChips.forEach((chip) => {
    chip.classList.toggle("is-active", chip.dataset.panel === state.activePanel);
  });

  if (state.activePanel !== "none") {
    if (!state.arActive) {
      setSheetSnap("expanded");
    }
    const targetPanel =
      state.activePanel === "how"
        ? el.panelHow
        : state.activePanel === "curiosity"
        ? el.panelCuriosity
        : el.panelDeeper;
    window.setTimeout(() => {
      targetPanel.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  } else {
    setSheetSnap("peek");
  }
}

function renderCardSwitcher(
  objectId: string | null,
  activeMechanismId: string,
  activeState: string | null
): void {
  state.cardObjectId = objectId;
  if (!objectId) {
    state.cardSiblings = [];
    state.cardSiblingIndex = 0;
    el.cardSwitcher.hidden = true;
    el.cardDots.innerHTML = "";
    el.cardTopic.textContent = "";
    return;
  }
  const siblings = getStatesForObject(objectId, true);
  state.cardSiblings = siblings;
  if (siblings.length <= 1) {
    state.cardSiblingIndex = 0;
    el.cardSwitcher.hidden = true;
    el.cardDots.innerHTML = "";
    el.cardTopic.textContent = "";
    return;
  }

  let activeIdx = siblings.findIndex(
    (cand) =>
      cand.mechanism_id === activeMechanismId &&
      (!activeState || cand.state === activeState)
  );
  if (activeIdx < 0) activeIdx = 0;
  state.cardSiblingIndex = activeIdx;

  el.cardSwitcher.hidden = false;
  el.cardTopic.textContent = stateLabel(siblings[activeIdx].state);
  el.cardDots.innerHTML = siblings
    .map(
      (cand, idx) =>
        `<button type="button" class="pager-dot${
          idx === activeIdx ? " is-active" : ""
        }" role="tab" aria-selected="${idx === activeIdx}" aria-label="${escapeHtml(
          stateLabel(cand.state)
        )}" data-sibling-idx="${idx}"></button>`
    )
    .join("");

  el.cardDots.querySelectorAll<HTMLButtonElement>(".pager-dot").forEach((dot) => {
    dot.addEventListener("click", () => {
      const targetIdx = Number(dot.dataset.siblingIdx);
      if (targetIdx === state.cardSiblingIndex) return;
      jumpToSiblingCard(targetIdx, targetIdx > state.cardSiblingIndex ? "right" : "left");
    });
  });
}

function jumpToSiblingCard(targetIdx: number, slideDir: "left" | "right"): void {
  const siblings = state.cardSiblings;
  if (siblings.length <= 1 || !state.cardObjectId) return;
  const wrapped = ((targetIdx % siblings.length) + siblings.length) % siblings.length;
  const cand = siblings[wrapped];
  openInspector(
    cand.mechanism_id,
    { object: state.cardObjectId, state: cand.state, visual_cue: cand.visual_cue },
    state.lockedBox,
    state.lockedObjectId,
    slideDir
  );
}

function openInspector(
  mechanismId: string,
  trigger: { object: string; state: string; visual_cue: string } | null,
  anchorBox: NormalizedBox | null = null,
  lockedObjectId: string | null = null,
  slideDir: "left" | "right" | null = null
): void {
  const nodesMap = corpusNodesMap();
  const node = nodesMap.get(mechanismId);
  if (!node) {
    showAbstention("Mécanisme absent du corpus actif.");
    return;
  }

  state.selectedMechanismId = mechanismId;
  state.selectedTrigger = trigger;
  state.inspecting = true;
  state.activePinIndex = 0;
  state.arActive = false; // Strict on-demand AR: never overwhelms camera until user taps CTA
  state.activePanel = "none";
  stopNarrationUI();
  state.lockedObjectId = lockedObjectId;
  state.lockedBox = anchorBox;
  state.lastLockedSeenMs = anchorBox ? performance.now() : null;
  state.targetInFrame = anchorBox !== null;
  // Only live-track via Stage 1 when the object is genuinely tracked by Stage 1 COCO/Sky!
  // Tap-Anywhere objects & static photos stay cleanly anchored on their tapped box without expiring.
  state.liveTrackAR =
    canLiveTrackObject(lockedObjectId) &&
    (state.feedMode === "camera" || state.feedMode === "sim");

  if (!state.liveTrackAR && state.feedMode === "camera" && !el.cameraVideo.paused) {
    el.cameraVideo.pause();
    setHudStatus("Image figée", "paused");
  } else if (state.liveTrackAR) {
    setHudStatus("Objet suivi", "ready");
  }

  hideAbstention();
  hideStage2Sheet();
  el.agePopover.hidden = true;
  el.bottomDock.hidden = true;
  el.reticlePill.hidden = true;
  renderTracks();

  // Chrome object title + multi-phenomenon switcher + icon actions
  const objId = lockedObjectId ?? trigger?.object ?? node.observables[0]?.object ?? null;
  el.sheetObjectPill.textContent = objId ? objectLabel(objId) : node.title;
  el.btnWrongObject.hidden = lockedObjectId === null;
  renderCardSwitcher(objId, mechanismId, trigger?.state ?? null);

  // Single-Focus Socratic Spark Card (starts super light: 1 question OR 1 short surprising fact!)
  const card = node.card ?? {
    kind: "fact" as const,
    hook: node.explanations[TIER_LIST[state.tierIndex].key] ?? node.title,
    answer: node.explanations[TIER_LIST[state.tierIndex].key] ?? "",
    curiosity: node.common_myths[0] ?? ""
  };
  const isQuestion = card.kind === "question";
  state.answerRevealed = !isQuestion;
  el.sparkKindPill.textContent = isQuestion ? "Question" : "Fait";
  el.sparkKindPill.classList.toggle("is-fact", !isQuestion);
  el.cardHook.innerHTML = formatScienceText(card.hook);
  el.cardAnswerText.innerHTML = formatScienceText(card.answer);
  el.sparkRevealRow.hidden = !isQuestion;
  el.cardAnswerBox.hidden = true;

  // Trigger subtle directional slide animation when swiping between sibling cards
  el.sparkCard.classList.remove("slide-left", "slide-right");
  if (slideDir) {
    void el.sparkCard.offsetWidth; // Restart keyframe cleanly
    el.sparkCard.classList.add(slideDir === "right" ? "slide-right" : "slide-left");
  }

  // Reset progressive disclosure panels (all closed on initial tap!)
  el.panelHow.hidden = true;
  el.panelCuriosity.hidden = true;
  el.panelDeeper.hidden = true;
  el.pullChips.forEach((chip) => chip.classList.remove("is-active"));

  el.mechTitle.textContent = node.title;

  el.inspectorSheet.hidden = false;
  el.inspectorSheet.dataset.snap = "peek";
  el.sheetScroll.scrollTop = 0;
  el.btnExpandSheet.setAttribute("aria-label", "Agrandir");
  el.btnExpandSheet.setAttribute("title", "Agrandir");

  renderExplanation(node);
  renderAROverlay(node);

  // Populate Panel B (Le saviez-vous ? / Curiosity + Common Myths)
  el.curiosityText.innerHTML = formatScienceText(card.curiosity);
  if (node.common_myths.length > 0) {
    el.mythBox.hidden = false;
    el.mythList.innerHTML = node.common_myths
      .map((m) => `<li>${formatScienceText(m)}</li>`)
      .join("");
  } else {
    el.mythBox.hidden = true;
  }

  // Populate Panel C (Aller plus loin: Wonder Hunt, Observables, Prerequisite DAG, Sources)
  renderWonderHunt(node);
  el.observableCards.innerHTML = node.observables
    .map((obs) => {
      const active =
        trigger && trigger.object === obs.object && trigger.state === obs.state;
      return `
        <div class="obs-card${active ? " is-active" : ""}">
          <strong>${escapeHtml(objectLabel(obs.object))}</strong>
          <span class="obs-state">${escapeHtml(stateLabel(obs.state))}</span>
          <p>${escapeHtml(obs.visual_cue)}</p>
        </div>`;
    })
    .join("");

  if (node.prerequisites.length > 0) {
    el.prereqRow.innerHTML =
      `<span class="dag-row-label">S'appuie sur :</span>` +
      node.prerequisites
        .map((pid) => {
          const p = nodesMap.get(pid);
          return `<button type="button" class="dag-chip" data-jump="${pid}">${escapeHtml(
            p ? p.title : pid
          )}</button>`;
        })
        .join("");
  } else {
    el.prereqRow.innerHTML = `<span class="dag-row-label">Concept de base (Niveau 0)</span>`;
  }

  const unlocks = corpusNodes().filter((n) => n.prerequisites.includes(node.id));
  el.unlocksRow.innerHTML =
    unlocks.length > 0
      ? `<span class="dag-row-label">Débloque :</span>` +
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
      openInspector(btn.dataset.jump!, null, state.lockedBox, null);
    });
  });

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
    <div>Identifiant : <code>${escapeHtml(node.id)}</code>${
      node.wikidata_id ? ` · Wikidata <code>${escapeHtml(node.wikidata_id)}</code>` : ""
    }</div>
    <div>Auteur : <code>${escapeHtml(node.audit.created_by)}</code> (${escapeHtml(
      node.audit.created_at
    )})</div>
    <div>Relecteur : <code>${escapeHtml(node.audit.reviewed_by ?? "en attente de relecture humaine")}</code></div>
    <ul>${srcList || "<li>Aucune source</li>"}</ul>
  `;
}

function closeInspector(): void {
  stopNarrationUI();
  el.inspectorSheet.hidden = true;
  el.inspectorSheet.dataset.snap = "closed";
  el.arLayer.hidden = true;
  state.selectedMechanismId = null;
  state.inspecting = false;
  state.arActive = false;
  state.targetInFrame = false;
  state.lastLockedSeenMs = null;
  state.lockedObjectId = null;
  state.lockedBox = null;

  if (state.feedMode === "camera") {
    el.cameraVideo.play().catch(() => {});
    setHudStatus("Scan IA en cours…", "ready");
  } else if (state.feedMode === "sim") {
    setHudStatus(`Scène · ${currentAgeProfile().shortLabel}`, "ready");
  }

  if (state.feedMode !== "idle") {
    el.bottomDock.hidden = false;
  }
  renderTracks();
}

function setListenPlaying(playing: boolean): void {
  el.btnListen.classList.toggle("is-playing", playing);
  const speakSvg = el.btnListen.querySelector<SVGElement>(".icon-speak");
  const stopSvg = el.btnListen.querySelector<SVGElement>(".icon-stop");
  speakSvg?.toggleAttribute("hidden", playing);
  stopSvg?.toggleAttribute("hidden", !playing);
  el.btnListen.setAttribute("aria-label", playing ? "Arrêter" : "Écouter");
}

function setTourPlaying(playing: boolean): void {
  el.btnTourPins.classList.toggle("is-playing", playing);
  const playSvg = el.btnTourPins.querySelector<SVGElement>(".icon-play");
  const stopSvg = el.btnTourPins.querySelector<SVGElement>(".icon-stop");
  playSvg?.toggleAttribute("hidden", playing);
  stopSvg?.toggleAttribute("hidden", !playing);
  el.btnTourPins.setAttribute("aria-label", playing ? "Arrêter la visite" : "Visite guidée");
}

function stopNarrationUI(): void {
  narrator.stop();
  state.tourRunning = false;
  setListenPlaying(false);
  setTourPlaying(false);
  el.audioStatus.hidden = true;
}

function renderWonderHunt(node: MechanismNode): void {
  const currentObj = state.selectedTrigger?.object;
  const otherNames = node.observables
    .filter((o) => o.object !== currentObj)
    .map((o) => objectLabel(o.object));
  const prompt = buildWonderHuntPrompt(otherNames, state.tierIndex);
  if (prompt) {
    el.wonderHuntText.textContent = prompt;
    el.wonderHuntCard.hidden = false;
  } else {
    el.wonderHuntCard.hidden = true;
  }
}

function renderExplanation(node: MechanismNode): void {
  const tier = TIER_LIST[state.tierIndex];
  const copy = node.explanations[tier.key];
  el.explanationText.innerHTML = copy
    ? formatScienceText(copy)
    : `<em>Aucune explication rédigée pour le niveau ${tier.label}.</em>`;
  el.tierSyncLabel.textContent = "";
  const hasPins = Boolean(node.ar_overlay && node.ar_overlay.callouts.length > 0);
  el.btnTourPins.hidden = !hasPins;
  renderWonderHunt(node);
}

function renderAROverlay(node: MechanismNode): void {
  if (!node.ar_overlay) {
    el.cardDiagramBox.hidden = true;
    syncARLayer(node);
    return;
  }
  const src = `./${node.ar_overlay.asset}`;
  el.arSvgImg.src = src;
  el.arSvgImg.style.opacity = "0.9";
  el.cardSvgImg.src = src;
  el.cardDiagramBox.hidden = false;
  syncARLayer(node);
  renderARPins(node);
}

function focusAndSpeakPin(node: MechanismNode, idx: number, speak = true): void {
  const callouts = node.ar_overlay?.callouts ?? [];
  if (callouts.length === 0) return;
  const wrapped = ((idx % callouts.length) + callouts.length) % callouts.length;
  state.activePinIndex = wrapped;
  renderARPins(node);
  if (speak) {
    const label = resolveCalloutLabel(callouts[wrapped], state.tierIndex);
    const rate = state.tierIndex === 0 ? 0.9 : 0.98;
    el.audioStatus.textContent = `Étape ${wrapped + 1} sur ${callouts.length}`;
    el.audioStatus.hidden = false;
    narrator.speakSingle(`Étape ${wrapped + 1}. ${label}`, {
      rate,
      onEnd: () => {
        if (!state.tourRunning) el.audioStatus.hidden = true;
      }
    });
  }
}

function populatePinLayer(container: HTMLElement, node: MechanismNode): void {
  container.innerHTML = "";
  const callouts = node.ar_overlay?.callouts ?? [];
  callouts.forEach((callout, idx) => {
    const isActive = idx === state.activePinIndex;
    const pin = document.createElement("div");
    pin.className = `ar-pin${isActive ? " is-active" : ""}`;
    pin.style.left = `${callout.position[0] * 100}%`;
    pin.style.top = `${callout.position[1] * 100}%`;
    pin.dataset.pinIdx = String(idx);

    const label = resolveCalloutLabel(callout, state.tierIndex);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ar-pin-btn";
    btn.textContent = String(idx + 1);
    btn.setAttribute("aria-label", `Point ${idx + 1} : ${label}`);
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      focusAndSpeakPin(node, idx, true);
    });
    pin.appendChild(btn);
    container.appendChild(pin);
  });
}

function renderARPins(node: MechanismNode): void {
  el.arPinsLayer.innerHTML = "";
  el.cardPinsLayer.innerHTML = "";
  if (!node.ar_overlay) {
    el.arFocusCaption.hidden = true;
    return;
  }

  const callouts = node.ar_overlay.callouts;
  if (callouts.length === 0) {
    el.arFocusCaption.hidden = true;
    return;
  }
  if (state.activePinIndex >= callouts.length) {
    state.activePinIndex = 0;
  }

  const activeCallout = callouts[state.activePinIndex];
  const activeLabel = resolveCalloutLabel(activeCallout, state.tierIndex);
  const formattedLabel = formatScienceText(activeLabel);

  // Sync both the live AR caption pill AND the embedded card caption bar
  el.captionNum.textContent = String(state.activePinIndex + 1);
  el.captionText.innerHTML = formattedLabel;
  el.cardCaptionNum.textContent = String(state.activePinIndex + 1);
  el.cardCaptionText.innerHTML = formattedLabel;

  populatePinLayer(el.arPinsLayer, node);
  populatePinLayer(el.cardPinsLayer, node);
  syncARLayer(node);
}

function setTierIndex(idx: number): void {
  stopNarrationUI();
  state.tierIndex = Math.max(0, Math.min(TIER_LIST.length - 1, idx));
  el.tierRange.value = String(state.tierIndex);
  el.tierButtons.forEach((btn) => {
    btn.classList.toggle("is-active", Number(btn.dataset.tier) === state.tierIndex);
  });
  if (state.selectedMechanismId) {
    const node = corpusNodesMap().get(state.selectedMechanismId);
    if (node) {
      renderExplanation(node);
      renderARPins(node);
    }
  }
}

/* ---------- Mobile Mechanism Map Sheet ---------- */

function renderMapSheet(filter = ""): void {
  const showAllAges = el.mapShowAllAges.checked;
  const nodes = ageFilteredNodes(showAllAges);
  const q = filter.trim().toLowerCase();
  const filtered = q
    ? nodes.filter(
        (n) =>
          n.title.toLowerCase().includes(q) ||
          n.id.includes(q) ||
          n.observables.some(
            (o) =>
              o.object.includes(q) ||
              objectLabel(o.object).toLowerCase().includes(q) ||
              o.state.includes(q) ||
              stateLabel(o.state).toLowerCase().includes(q) ||
              o.visual_cue.toLowerCase().includes(q)
          )
      )
    : nodes;

  const obsCount = nodes.reduce((sum, n) => sum + n.observables.length, 0);
  const ageLabel = showAllAges ? "Tous les âges" : currentAgeProfile().label;
  el.mapSheetSubtitle.textContent = `${nodes.length} mécanismes · ${obsCount} états · ${ageLabel}`;

  if (filtered.length === 0) {
    el.mapSheetBody.innerHTML = `<p style="color:var(--ink-mid);font-size:0.88rem;">Aucun mécanisme trouvé pour ${escapeHtml(ageLabel)}. Cochez « Afficher tous les âges » ci-dessus pour tout parcourir.</p>`;
    return;
  }

  const depths = computeNodeDepths(corpusNodes());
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
      const list = byDepth.get(d)!.sort((a, b) => a.title.localeCompare(b.title, "fr"));
      return `
        <div class="depth-group">
          <h3 class="depth-group-title">Niveau ${d}${d === 0 ? " · Concepts de base" : ""}</h3>
          <div class="map-node-list">
            ${list
              .map(
                (n) => `
                <button type="button" class="map-node-card" data-map-id="${n.id}">
                  <div class="map-node-top">
                    <strong>${escapeHtml(n.title)}</strong>
                    <span class="map-node-meta">Dès ${n.min_age} ans${n.ar_overlay ? " · AR" : ""}</span>
                  </div>
                  <p class="map-node-sub">${escapeHtml(
                    n.observables.map((o) => objectLabel(o.object)).join(", ")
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
      const node = corpusNodesMap().get(id);
      el.mapSheet.hidden = true;
      el.launchCard.hidden = true;
      openInspector(id, node?.observables[0] ?? null, null, null);
    });
  });
}

/* ---------- Bootstrapping ---------- */

async function init(): Promise<void> {
  try {
    const [allRes, canonRes, obsRes, s1Res, s2Res, frRes] = await Promise.all([
      fetch("./edge-bundle/all.json"),
      fetch("./edge-bundle/canon.json"),
      fetch("./edge-bundle/observable_index.json"),
      fetch("./edge-bundle/stage1_objects.json"),
      fetch("./edge-bundle/stage2_states.json"),
      fetch("./edge-bundle/fr.json")
    ]);

    state.allGraph = await allRes.json();
    state.canonGraph = await canonRes.json();
    state.observableIndex = await obsRes.json();
    state.stage1Objects = (await s1Res.json()).objects ?? [];
    state.stage2States = (await s2Res.json()).multi_state_objects ?? {};

    if (frRes.ok) {
      const frData = (await frRes.json()) as FrenchBundle;
      applyFrenchOverlay(frData);
    }

    applyAgeProfile(state.ageProfileIndex);
    setHudStatus(`Prêt · ${ageFilteredNodes(false).length} mécanismes`, "ready");

    // Staggered sequential background preload:
    // 1. Warm Stage 1 (EfficientDet-Lite0, 4.4 MB) right after launch paint
    // 2. Once Stage 1 is ready, silently preload Stage 2 (MobileCLIP-S0 FP16, 22 MB)
    //    so the very first Tap-Anywhere or multi-state tap responds instantly (~350ms)!
    window.setTimeout(() => {
      vision
        .warmupStage1()
        .then(() => {
          window.setTimeout(() => {
            vision.warmupStage2().catch(() => {
              // Silent background preload; will retry on tap if needed
            });
          }, 600);
        })
        .catch(() => {
          // Silent preload fallback; surfaced if camera starts
        });
    }, 350);
  } catch (err) {
    setHudStatus("Bundle manquant", "idle");
    console.error(err);
    return;
  }

  // Age-first pickers (launch screen + HUD popover)
  el.launchAgePills.forEach((btn) => {
    btn.addEventListener("click", () => applyAgeProfile(Number(btn.dataset.ageIdx)));
  });
  el.hudAgePills.forEach((btn) => {
    btn.addEventListener("click", () => {
      applyAgeProfile(Number(btn.dataset.ageIdx));
      el.agePopover.hidden = true;
    });
  });
  el.btnHudAge.addEventListener("click", () => {
    el.agePopover.hidden = !el.agePopover.hidden;
  });
  el.btnCloseAgePopover.addEventListener("click", () => {
    el.agePopover.hidden = true;
  });

  if (isReturningExplorer()) {
    el.launchAgeCard.hidden = true;
  }

  el.btnStartCamera.addEventListener("click", () => {
    markOnboarded();
    void startLiveCamera();
  });
  el.btnStartSim.addEventListener("click", () => {
    markOnboarded();
    startSimulatedStream();
  });

  el.photoInput.addEventListener("change", () => {
    const file = el.photoInput.files?.[0];
    if (file) {
      markOnboarded();
      void analyzeUploadedPhoto(file);
      el.photoInput.value = "";
    }
  });

  el.btnSwitchSource.addEventListener("click", () => {
    stopFeed();
    state.feedMode = "idle";
    el.bottomDock.hidden = true;
    el.launchCard.hidden = false;
    setHudStatus(`Prêt · ${ageFilteredNodes(false).length} mécanismes`, "ready");
  });

  el.reticlePill.addEventListener("click", (e) => {
    e.stopPropagation();
    if (state.nearestTrack) void handleTrackTap(state.nearestTrack);
  });

  el.btnInspectReticle.addEventListener("click", () => {
    if (state.nearestTrack) {
      void handleTrackTap(state.nearestTrack);
    } else if (state.feedMode === "camera" || state.feedMode === "photo") {
      // Tap-anywhere center shutter scan across all 37 ontology objects!
      void handleTapAnywhere(0.5, 0.44);
    } else {
      showAbstention("Visez près d'un point lumineux ou augmentez votre filtre d'âge.");
    }
  });

  // Tapping anywhere on live camera / photo runs MobileCLIP-S0 Tap-Anywhere crop matcher!
  el.viewfinder.addEventListener("click", (e) => {
    const target = e.target as HTMLElement;
    if (
      state.feedMode === "idle" ||
      state.inspecting ||
      target.closest(".anchor-dot") ||
      target.closest(".top-hud") ||
      target.closest(".bottom-dock") ||
      target.closest(".reticle-pill") ||
      target.closest(".stage2-sheet") ||
      target.closest(".abstention-pill") ||
      target.closest(".age-popover") ||
      target.closest(".launch-card")
    ) {
      return;
    }
    const rect = el.viewfinder.getBoundingClientRect();
    const tapNormX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const tapNormY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    void handleTapAnywhere(tapNormX, tapNormY);
  });

  el.btnCloseAbstention.addEventListener("click", () => hideAbstention());
  el.btnCloseStage2.addEventListener("click", () => hideStage2Sheet());
  el.btnCloseSheet.addEventListener("click", () => closeInspector());

  // "Wrong object?" quick false-positive feedback & dismissal
  el.btnWrongObject.addEventListener("click", () => {
    if (state.lockedObjectId) {
      state.falsePositiveLog.push({
        object: state.lockedObjectId,
        at: new Date().toISOString()
      });
    }
    closeInspector();
    showAbstention("Fausse détection ignorée. Reculez légèrement ou recentrez l'objet.");
  });

  el.btnExpandSheet.addEventListener("click", () => {
    const expanded = el.inspectorSheet.dataset.snap === "expanded";
    setSheetSnap(expanded ? "peek" : "expanded");
  });

  // Touch drag on bottom sheet chrome
  let touchStartY = 0;
  el.sheetChrome.addEventListener("touchstart", (e) => {
    touchStartY = e.touches[0]?.clientY ?? 0;
  });
  el.sheetChrome.addEventListener("touchend", (e) => {
    const endY = e.changedTouches[0]?.clientY ?? touchStartY;
    const dy = endY - touchStartY;
    if (dy < -36) {
      setSheetSnap("expanded");
    } else if (dy > 55) {
      if (el.inspectorSheet.dataset.snap === "expanded") {
        setSheetSnap("peek");
      } else {
        closeInspector();
      }
    }
  });

  // Card pager arrows (‹ / ›) + horizontal touch swipe between object phenomenon cards!
  el.btnCardPrev.addEventListener("click", () => {
    jumpToSiblingCard(state.cardSiblingIndex - 1, "left");
  });
  el.btnCardNext.addEventListener("click", () => {
    jumpToSiblingCard(state.cardSiblingIndex + 1, "right");
  });

  let swipeStartX = 0;
  let swipeStartY = 0;
  el.sheetScroll.addEventListener(
    "touchstart",
    (e) => {
      swipeStartX = e.touches[0]?.clientX ?? 0;
      swipeStartY = e.touches[0]?.clientY ?? 0;
    },
    { passive: true }
  );
  el.sheetScroll.addEventListener(
    "touchend",
    (e) => {
      if (state.cardSiblings.length <= 1) return;
      const dx = (e.changedTouches[0]?.clientX ?? swipeStartX) - swipeStartX;
      const dy = (e.changedTouches[0]?.clientY ?? swipeStartY) - swipeStartY;
      // Strict horizontal lock so vertical reading scroll never triggers accidental card switches
      if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        if (dx < 0) {
          jumpToSiblingCard(state.cardSiblingIndex + 1, "right");
        } else {
          jumpToSiblingCard(state.cardSiblingIndex - 1, "left");
        }
      }
    },
    { passive: true }
  );

  // Socratic "Voir la réponse" reveal button
  el.btnRevealAnswer.addEventListener("click", () => {
    state.answerRevealed = true;
    el.sparkRevealRow.hidden = true;
    el.cardAnswerBox.hidden = false;
  });

  // Progressive disclosure pull chips ("Comment", "Mythe", "Plus")
  el.pullChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      const panel = chip.dataset.panel as "how" | "curiosity" | "deeper";
      setActivePanel(panel);
    });
  });

  // On-Demand AR CTA: if target is in frame, toggles live AR on the object; if out of frame, opens embedded card diagram!
  const toggleOnDemandAR = (forceOff = false) => {
    if (!state.selectedMechanismId) return;
    const node = corpusNodesMap().get(state.selectedMechanismId);
    if (!node || !node.ar_overlay) return;

    if (!forceOff && (!state.targetInFrame || !state.lockedBox)) {
      if (state.activePanel !== "how") {
        setActivePanel("how");
      }
      window.setTimeout(() => {
        el.cardDiagramBox.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 80);
      return;
    }

    state.arActive = forceOff ? false : !state.arActive;
    if (state.arActive && state.targetInFrame) {
      setSheetSnap("peek");
    }
    syncARLayer(node);
  };
  el.btnFooterAr.addEventListener("click", () => toggleOnDemandAR(false));
  el.btnHideAr.addEventListener("click", () => toggleOnDemandAR(true));

  // Context-smart Voice Read-Aloud icon button (iOS Safari safe: no redundant cancel() before speak!)
  el.btnListen.addEventListener("click", () => {
    if (narrator.isSpeaking && !state.tourRunning) {
      stopNarrationUI();
      return;
    }
    if (!state.selectedMechanismId) return;
    const node = corpusNodesMap().get(state.selectedMechanismId);
    if (!node) return;

    let spoken = "";
    if (state.activePanel === "how") {
      const tier = TIER_LIST[state.tierIndex];
      spoken = `${node.title}. ${node.explanations[tier.key] ?? ""}`;
    } else if (state.activePanel === "curiosity") {
      const parts = [node.card?.curiosity, node.common_myths[0]].filter(Boolean);
      spoken = parts.join(" ");
    } else if (node.card) {
      spoken =
        node.card.kind === "question" && state.answerRevealed
          ? `${node.card.hook} ${node.card.answer}`
          : node.card.hook;
    } else {
      const tier = TIER_LIST[state.tierIndex];
      spoken = `${node.title}. ${node.explanations[tier.key] ?? ""}`;
    }
    if (!spoken.trim()) return;

    state.tourRunning = false;
    setTourPlaying(false);
    setListenPlaying(true);

    const rate = state.tierIndex === 0 ? 0.9 : 0.98;
    narrator.speakSingle(spoken, {
      rate,
      onEnd: () => stopNarrationUI()
    });
  });

  // Guided Pin Tour icon button
  el.btnTourPins.addEventListener("click", () => {
    if (state.tourRunning) {
      stopNarrationUI();
      return;
    }
    if (!state.selectedMechanismId) return;
    const node = corpusNodesMap().get(state.selectedMechanismId);
    if (!node || !node.ar_overlay || node.ar_overlay.callouts.length === 0) return;

    const tier = TIER_LIST[state.tierIndex];
    const intro = node.explanations[tier.key] ?? "";
    const pinLabels = node.ar_overlay.callouts.map((c) =>
      resolveCalloutLabel(c, state.tierIndex)
    );
    const rate = state.tierIndex === 0 ? 0.9 : 0.98;

    state.tourRunning = true;
    setListenPlaying(false);
    setTourPlaying(true);
    el.audioStatus.hidden = false;

    narrator.startGuidedTour(intro, pinLabels, rate, {
      onIntroStart: () => {
        el.audioStatus.textContent = "Intro…";
      },
      onPinStep: (pinIdx) => {
        state.activePinIndex = pinIdx;
        renderARPins(node);
        el.audioStatus.textContent = `${pinIdx + 1} / ${pinLabels.length}`;
      },
      onComplete: () => stopNarrationUI()
    });
  });

  // Docked Active Pin Caption navigation (< / speak / >) — both live AR bar and embedded card bar!
  const stepPin = (delta: number, e: Event) => {
    e.stopPropagation();
    if (!state.selectedMechanismId) return;
    const node = corpusNodesMap().get(state.selectedMechanismId);
    if (node) focusAndSpeakPin(node, state.activePinIndex + delta, true);
  };
  el.btnPinPrev.addEventListener("click", (e) => stepPin(-1, e));
  el.btnPinNext.addEventListener("click", (e) => stepPin(1, e));
  el.btnCaptionSpeak.addEventListener("click", (e) => stepPin(0, e));
  el.btnCardPinPrev.addEventListener("click", (e) => stepPin(-1, e));
  el.btnCardPinNext.addEventListener("click", (e) => stepPin(1, e));
  el.btnCardCaptionSpeak.addEventListener("click", (e) => stepPin(0, e));

  // Wonder Hunt CTA -> return straight to camera to hunt for another object sharing this mechanism!
  el.btnWonderHunt.addEventListener("click", () => {
    closeInspector();
  });

  el.tierRange.addEventListener("input", () => setTierIndex(Number(el.tierRange.value)));
  el.tierButtons.forEach((btn) => {
    btn.addEventListener("click", () => setTierIndex(Number(btn.dataset.tier)));
  });

  const openMap = () => {
    el.agePopover.hidden = true;
    renderMapSheet(el.mapSearchInput.value);
    el.mapSheet.hidden = false;
  };
  el.btnOpenMap.addEventListener("click", openMap);
  el.btnDockMap.addEventListener("click", openMap);
  el.btnCloseMap.addEventListener("click", () => {
    el.mapSheet.hidden = true;
  });
  el.mapSearchInput.addEventListener("input", () => renderMapSheet(el.mapSearchInput.value));
  el.mapShowAllAges.addEventListener("change", () => renderMapSheet(el.mapSearchInput.value));

  el.btnToggleCorpus.addEventListener("click", () => {
    state.corpus = state.corpus === "all" ? "canon" : "all";
    el.btnToggleCorpus.textContent =
      state.corpus === "all"
        ? "Corpus : Tous"
        : `Corpus : Validés (${state.canonGraph?.meta.node_count ?? 0})`;
    applyAgeProfile(state.ageProfileIndex);
  });

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

void init();
