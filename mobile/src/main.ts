import { frPunct, LessonReader } from './lessonFlow.ts';
import "@fontsource/outfit/latin-400.css";
import "@fontsource/outfit/latin-600.css";
import "@fontsource/outfit/latin-700.css";
import "@fontsource/outfit/latin-800.css";
import "./styles.css";
import {
  isExperienceEligible,
  orderObjectCandidates,
  searchExperiences,
  shouldShowDiscoveryModalFirst,
  type Experience
} from './experiences.ts';
import { fetchJson } from './network.ts';
import { manageOverlayFocus } from './overlayFocus.ts';
import { prepareOffline } from './offline.ts';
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
  computeStrictObjectOverlayRect,
  escapeHtml,
  formatScienceText,
  isLiveARTargetVisible,
  resolveCalloutLabel,
  viewportTapToSourceCrop
} from "./vision/pipeline.ts";
import type { Stage1EmbeddingEntry } from "./vision/cropMatcher.ts";
import { SpeechNarrator } from "./speech.ts";
import { findNearestToReticle, IoUTracker } from "./vision/tracker.ts";
import { VisionEngine } from "./vision/visionEngine.ts";

const AGE_STORAGE_KEY = "mechanism_atlas_age_idx";
const ONBOARDED_STORAGE_KEY = "mechanism_atlas_onboarded";
const MODE_STORAGE_KEY = 'mechanism_atlas_mode';
type LearningMode = 'duo' | 'kid';
function loadSavedLearningMode(): LearningMode {
  try {
    return localStorage.getItem(MODE_STORAGE_KEY) === 'kid' ? 'kid' : 'duo';
  } catch {
    return 'duo';
  }
}

let learningMode: LearningMode = loadSavedLearningMode();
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
document.documentElement.dataset.ageTheme = "atelier";

const state = {
  allGraph: null as GraphArtifact | null,
  canonGraph: null as GraphArtifact | null,
  fr: null as FrenchBundle | null,
  observableIndex: [] as ObservableIndexEntry[],
  stage1Objects: [] as Stage1ObjectEntry[],
  corpus: (import.meta.env.VITE_CONTENT_MODE === "reviewed" ? "canon" : "all") as "all" | "canon",
  experiences: [] as Experience[],
  lockedTrackId: null as number | null,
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
  cardObjectId: null as string | null,
  cardSiblings: [] as Stage2StateCandidate[],
  cardSiblingIndex: 0,
  activePinIndex: 0,
  tourRunning: false,
  activeSpeakSection: null as string | null,
  activeSpeakBtn: null as HTMLButtonElement | null,
  pinLoopTimer: null as number | null,
  pinLoopPaused: false,
  arSvgAspect: null as number | null,
  mapDomainFilter: "all" as string,
  feedEpoch: 0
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
  arSvgWrap: document.getElementById("ar-svg-wrap") as HTMLElement,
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
  launchCard: document.getElementById("launch-card") as HTMLElement,
  modeButtons: document.querySelectorAll<HTMLButtonElement>('.mode-choice'),
  launchTitle: document.getElementById("launch-title") as HTMLElement,
  launchCopy: document.getElementById("launch-copy") as HTMLElement,
  launchDisclosure: document.getElementById("launch-disclosure") as HTMLElement,
  launchAgeCard: document.getElementById("launch-age-card") as HTMLElement,
  agePickerLabel: document.getElementById("age-picker-label") as HTMLElement,
  agePopoverCopy: document.getElementById("age-popover-copy") as HTMLElement,
  btnStartCamera: document.getElementById("btn-start-camera") as HTMLButtonElement,
  btnStartSim: document.getElementById("btn-start-sim") as HTMLButtonElement,
  dockMapLabel: document.getElementById("dock-map-label") as HTMLElement,
  launchAgePills: document.querySelectorAll<HTMLButtonElement>("#launch-age-pills .age-pill"),
  hudAgePills: document.querySelectorAll<HTMLButtonElement>("#hud-age-pills .age-pill"),
  agePickerCount: document.getElementById("age-picker-count") as HTMLElement,
  agePickerTagline: document.getElementById("age-picker-tagline") as HTMLElement,
  agePopover: document.getElementById("age-popover") as HTMLElement,
  agePopoverSummary: document.getElementById("age-popover-summary") as HTMLElement,
  btnCloseAgePopover: document.getElementById("btn-close-age-popover") as HTMLButtonElement,
  btnToggleCorpus: document.getElementById("btn-toggle-corpus") as HTMLButtonElement,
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
  discoveryModal: document.getElementById("discovery-modal") as HTMLElement,
  discoveryModalObject: document.getElementById("discovery-modal-object") as HTMLElement,
  discoveryModalTitle: document.getElementById("discovery-modal-title") as HTMLElement,
  discoveryModalList: document.getElementById("discovery-modal-list") as HTMLElement,
  btnCloseDiscoveryModal: document.getElementById("btn-close-discovery-modal") as HTMLButtonElement,
  inspectorSheet: document.getElementById("inspector-sheet") as HTMLElement,
  sheetChrome: document.getElementById("sheet-chrome") as HTMLElement,
  sheetHandle: document.getElementById("sheet-handle") as HTMLElement,
  sheetScroll: document.getElementById("sheet-scroll") as HTMLElement,
  sheetObjectPill: document.getElementById("sheet-object-pill") as HTMLElement,
  btnArReturn: document.getElementById("btn-ar-return") as HTMLButtonElement,
  btnCloseSheet: document.getElementById("btn-close-sheet") as HTMLButtonElement,
  btnFooterAr: document.getElementById("btn-footer-ar") as HTMLButtonElement,
  btnFooterArLabel: document.getElementById("btn-footer-ar-label") as HTMLElement,
  cardDiagramHead: document.getElementById("card-diagram-head") as HTMLElement,
  cardDiagramBox: document.getElementById("card-diagram-box") as HTMLElement,
  diagramStorage: document.getElementById("lesson-diagram-storage") as HTMLElement,
  diagramError: document.getElementById("diagram-error") as HTMLElement,
  cardCaptionBar: document.getElementById("card-caption-bar") as HTMLElement,
  cardSvgImg: document.getElementById("card-svg-img") as HTMLImageElement,
  cardPinsLayer: document.getElementById("card-pins-layer") as HTMLElement,
  btnCardPinPrev: document.getElementById("btn-card-pin-prev") as HTMLButtonElement,
  btnCardPinNext: document.getElementById("btn-card-pin-next") as HTMLButtonElement,
  btnCardCaptionSpeak: document.getElementById("btn-card-caption-speak") as HTMLButtonElement,
  cardCaptionNum: document.getElementById("card-caption-num") as HTMLElement,
  cardCaptionText: document.getElementById("card-caption-text") as HTMLElement,
  audioStatus: document.getElementById("audio-status") as HTMLElement,
  mapSheet: document.getElementById("map-sheet") as HTMLElement,
  mapSheetSubtitle: document.getElementById("map-sheet-subtitle") as HTMLElement,
  btnCloseMap: document.getElementById("btn-close-map") as HTMLButtonElement,
  mapSheetTitle: document.getElementById("map-sheet-title") as HTMLElement,
  mapSearchInput: document.getElementById("map-search-input") as HTMLInputElement,
  mapDomainFilters: document.getElementById("map-domain-filters") as HTMLElement,
  mapShowAllAges: document.getElementById("map-show-all-ages") as HTMLInputElement,
  mapSheetBody: document.getElementById("map-sheet-body") as HTMLElement
};

function syncSheetScrollFade(): void {
  const s = el.sheetScroll;
  const hasMore = !el.inspectorSheet.hidden && s.scrollHeight - s.scrollTop - s.clientHeight > 10;
  el.inspectorSheet.classList.toggle("has-more-below", hasMore);
}

const lessonReader = new LessonReader(
  document.getElementById('lesson-reader')!,
  el.cardDiagramBox,
  el.diagramStorage,
  document.getElementById('lesson-actions')!,
  {
    close: closeInspector,
    stop: stopNarrationUI,
    speak: speakSection,
    openPicker: openCurrentObjectDiscoveryPicker,
    nextSibling: openNextSiblingDiscovery,
    format: formatScienceText,
    label: objectLabel,
    mode: learningMode,
    onStageChange: stage => {
      el.inspectorSheet.dataset.lessonStage = stage;
      requestAnimationFrame(syncSheetScrollFade);
    }
  }
);

const vision = new VisionEngine((status) => {
  // Keep model loading status from overwriting the live camera telemetry.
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
  const childStatus = state.ageProfileIndex === 0
    ? mode === "loading"
      ? "Je regarde…"
      : mode === "paused"
        ? "Image arrêtée"
        : mode === "ready"
          ? "Prêt à explorer"
          : text.includes("Caméra")
            ? "Caméra indisponible"
            : "On réessaie ?"
    : text;
  el.statusText.textContent = childStatus;
  el.statusDot.classList.toggle("is-ready", mode === "ready");
  el.statusDot.classList.toggle("is-paused", mode === "paused");
}

function corpusNodes(): MechanismNode[] {
  const graph = state.corpus === "canon" ? state.canonGraph : state.allGraph;
  return graph ? graph.nodes : [];
}

/** Objects enter every recognition path only when the active corpus defines an observable state. */
function eligibleExperiences(includeAllAges = false): Experience[] {
  const nodes = corpusNodesMap();
  return state.experiences.filter(e => isExperienceEligible(e, nodes.get(e.mechanism_id), includeAllAges ? 99 : currentAgeProfile().maxAge, state.corpus === 'canon') && (state.corpus !== 'canon' || state.stage1Objects.some(c => c.object === e.object && c.recognition_review === 'validated')));
}

function selectedExperience(): Experience | undefined {
  return state.experiences.find(e => e.object === state.selectedTrigger?.object && e.state === state.selectedTrigger?.state && e.mechanism_id === state.selectedMechanismId);
}

function lessonCallouts(_node: MechanismNode) {
  return selectedExperience()?.visual.callouts ?? [];
}

function supportedObjectIds(): Set<string> {
  return new Set(eligibleExperiences().map(e => e.object));
}

function stage1ObjectsForCorpus(): Stage1ObjectEntry[] {
  const supported = supportedObjectIds();
  return state.stage1Objects.filter((entry) => supported.has(entry.object));
}

function ageFilteredNodes(includeAllAges = false): MechanismNode[] {
  const nodes = corpusNodes();
  if (includeAllAges) return nodes;
  const maxAge = currentAgeProfile().maxAge;
  return nodes.filter((n) => state.experiences.some(e => e.mechanism_id === n.id && isExperienceEligible(e, n, maxAge, state.corpus === "canon")));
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

}

function getStatesForObject(objectId: string, respectAge = true): Stage2StateCandidate[] {
  const nodesMap = corpusNodesMap();
  const maxAge = currentAgeProfile().maxAge;
  const candidates: Stage2StateCandidate[] = [];

  for (const entry of state.observableIndex) {
    if (entry.object !== objectId) continue;
    const node = nodesMap.get(entry.mechanism_id);
    if (!node) continue;
    const experience = state.experiences.find(e => e.object === entry.object && e.state === entry.state && e.mechanism_id === node.id);
    if (!experience || !isExperienceEligible(experience, node, respectAge ? maxAge : 99, state.corpus === 'canon')) continue;

    candidates.push(
      {
        state: entry.state,
        visual_cue: entry.visual_cue,
        clip_prompt: `a photo of ${prettySnake(entry.object).toLowerCase()}: ${entry.visual_cue.toLowerCase()}`,
        mechanism_id: entry.mechanism_id,
        mechanism_title: node.title,
        min_age: experience.min_age,
        status: entry.status
      }
    );
  }
  return orderObjectCandidates(objectId, candidates);
}

function applyAgeProfile(idx: number, preserveLesson = false): void {
  if (!el.discoveryModal.hidden) closeDiscoveryModal();
  if (state.inspecting && !preserveLesson) closeInspector();
  state.ageProfileIndex = Math.max(0, Math.min(AGE_PROFILES.length - 1, idx));
  document.documentElement.dataset.ageTheme = "atelier";
  try {
    localStorage.setItem(AGE_STORAGE_KEY, String(state.ageProfileIndex));
  } catch {
    // Ignore storage error
  }

  const profile = currentAgeProfile();
  // Sync default explanation depth tier to chosen Explorer Age
  setTierIndex(profile.tierIndex);

  el.btnHudAge.textContent = profile.shortLabel;
  const isYoungExplorer = state.ageProfileIndex === 0;
  el.modeButtons.forEach(b => { const selected = b.dataset.mode === learningMode; b.classList.toggle('is-selected', selected); b.setAttribute('aria-pressed', String(selected)); });
  el.launchTitle.textContent = learningMode === "duo" ? "Les sciences à deux" : isYoungExplorer ? "Les secrets des objets" : "Atlas des Mécanismes";
  el.launchCopy.textContent = learningMode === 'duo'
    ? "L’adulte découvre une idée, puis la partage avec l’enfant."
    : "Choisis un objet et découvre ce qui s’y passe.";
  el.launchDisclosure.textContent = learningMode === 'duo' ? "Démo : contenus en cours de relecture. Explorez ensemble." : "Démo : contenus en cours de relecture.";
  el.btnStartCamera.textContent = isYoungExplorer ? "Explorer avec la caméra" : "Lancer la caméra";
  el.btnStartSim.textContent = isYoungExplorer ? "Voir un exemple" : "Démo";
  el.dockMapLabel.textContent = isYoungExplorer ? "Objets" : "Carte";
  el.agePickerLabel.textContent = isYoungExplorer ? "Pour quel âge ?" : "Filtre d'âge";
  el.agePopoverCopy.textContent = isYoungExplorer
    ? "Choisis un âge pour adapter les découvertes."
    : "Adapte les mots et les invitations à l’âge de la personne qui explore.";
  el.stage2Badge.textContent = isYoungExplorer ? "Objet à choisir" : "Objet à identifier";
  el.stage2Heading.textContent = isYoungExplorer ? "Quel objet vois-tu ?" : "Choisissez l’objet scanné";
  el.mapSheetTitle.textContent = isYoungExplorer ? "La carte des découvertes" : "Carte des mécanismes";
  el.btnCloseMap.textContent = isYoungExplorer ? "Retour" : "Terminé";
  el.mapSearchInput.placeholder = isYoungExplorer
    ? "Chercher un objet : air, eau, lumière…"
    : "Chercher frigo, ciel, micro-ondes, paille…";
  el.mapSheet.querySelector(".map-age-toggle span")!.textContent = isYoungExplorer
    ? "Autres âges aussi"
    : "Afficher tous les âges";
  el.launchAgePills.forEach((b) => {
    b.setAttribute("aria-pressed", String(Number(b.dataset.ageIdx) === state.ageProfileIndex));
    b.classList.toggle("is-active", Number(b.dataset.ageIdx) === state.ageProfileIndex);
  });
  el.hudAgePills.forEach((b) => {
    b.setAttribute("aria-pressed", String(Number(b.dataset.ageIdx) === state.ageProfileIndex));
    b.classList.toggle("is-active", Number(b.dataset.ageIdx) === state.ageProfileIndex);
  });
  const ageChoices = ["5–7", "8–10", "11–13", "13–18", "18+"];
  for (const pill of [...el.launchAgePills, ...el.hudAgePills]) {
    pill.textContent = isYoungExplorer
      ? ageChoices[Number(pill.dataset.ageIdx)] ?? pill.textContent
      : ["5–7", "8–10", "11–13", "Lycée", "Fac"][Number(pill.dataset.ageIdx)] ?? pill.textContent;
  }

  const count = new Set(eligibleExperiences().map(e => e.object)).size;
  el.agePickerCount.textContent = isYoungExplorer
    ? `${count} découvertes`
    : `${count} objets à explorer`;
  el.agePickerTagline.textContent = isYoungExplorer
    ? "Chaleur, air, lumière et aimants à découvrir"
    : profile.tagline;
  el.agePopoverSummary.textContent = isYoungExplorer
    ? `${count} découvertes pour toi`
    : `${profile.label} : ${count} objets à explorer`;
  el.dockNodeCount.textContent = String(count);

  // Global age changes refresh detection; in-lesson age changes retain the selected target.
  if (!preserveLesson) {
    tracker.reset();
    state.tracks = [];
    state.nearestTrack = null;
    renderTracks();
  }

  if (!el.mapSheet.hidden) {
    renderMapSheet(el.mapSearchInput.value);
  }
}

/* ---------- Feed Lifecycle & Throttled Stage 1 Loop ---------- */

function stopFeed(): void {
  stopPinLoop();
  el.discoveryModal.hidden = true;
  state.feedEpoch += 1;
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
    const epoch = state.feedEpoch;
    const stream = await openRearCamera(el.cameraVideo);
    if (epoch !== state.feedEpoch) { stream.getTracks().forEach(track => track.stop()); return; }
    state.cameraStream = stream;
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

  state.feedMode = 'idle';
  const epoch = state.feedEpoch;
  el.launchCard.hidden = false;
  if (!file.type.startsWith('image/') || file.size > 30 * 1024 * 1024) throw new Error('Choisissez une image de moins de 30 Mo.');
  const url = URL.createObjectURL(file);
  try {
    await new Promise<void>((resolve, reject) => {
      el.capturedPhoto.onload = () => resolve();
      el.capturedPhoto.onerror = () => reject(new Error("Impossible de décoder l'image"));
      el.capturedPhoto.src = url;
    });
  } finally { URL.revokeObjectURL(url); el.capturedPhoto.onload = null; el.capturedPhoto.onerror = null; }

  if (epoch !== state.feedEpoch) return;
  state.feedMode = "photo";
  el.capturedPhoto.hidden = false;
  el.launchCard.hidden = true;
  el.bottomDock.hidden = false;
  setHudStatus("Analyse de la photo…", "loading");

  try {
    const viewRect = el.viewfinder.getBoundingClientRect();
    const { detections, filteredByAgeCount, latencyMs } = await vision.detectFrame(
      el.capturedPhoto,
      stage1ObjectsForCorpus(),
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
    const intervalMs = Math.max(state.inspecting ? 160 : 120, (vision.lastLatencyMs ?? 0) * 2);

    if (state.feedMode === "sim") {
      if (!state.inspecting || state.liveTrackAR) {
        renderSimulatedCameraFrame(el.simCanvas, nowMs);
      }
      if (activeDetection && nowMs - state.lastDetectTimeMs >= intervalMs) {
        state.lastDetectTimeMs = nowMs;
        const { detections, filteredByAgeCount } = sampleSimulatedDetections(
          nowMs,
          stage1ObjectsForCorpus(),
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
    } else if (state.feedMode === "camera" && !document.hidden && el.mapSheet.hidden && el.agePopover.hidden) {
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
            stage1ObjectsForCorpus(),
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
  if (!supportedObjectIds().has(objectId)) return false;
  if (objectId === "sky") return false;
  const entry = state.stage1Objects.find((o) => o.object === objectId);
  return Boolean(entry?.continuous_detection);
}

function resolveARIllustration(node: MechanismNode): string | null {
  return selectedExperience() ? `./${selectedExperience()!.visual.asset}` : node.ar_overlay ? `./${node.ar_overlay.asset}` : null;
}

function computeReadableARCardRect(rawBox: NormalizedBox, viewW: number, viewH: number): NormalizedBox {
  const rect = computeStrictObjectOverlayRect(rawBox);
  const minW = Math.min(0.72, 248 / viewW);
  const minH = Math.min(0.32, 168 / viewH);
  const w = Math.max(rect.w, minW);
  const h = Math.max(rect.h, minH);
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  const x = Math.max(0.04, Math.min(0.96 - w, cx - w / 2));
  const y = Math.max(0.13, Math.min(0.76 - h, cy - h / 2));
  return { x, y, w, h };
}

function fitArSvgWrap(rect: NormalizedBox, viewW: number, viewH: number): void {
  const aspect = state.arSvgAspect ?? 3 / 2;
  const boxW = Math.max(1, rect.w * viewW);
  const boxH = Math.max(1, rect.h * viewH);
  const boxAspect = boxW / boxH;
  if (boxAspect > aspect) {
    const fittedW = boxH * aspect;
    el.arSvgWrap.style.width = `${(fittedW / boxW) * 100}%`;
    el.arSvgWrap.style.height = "100%";
  } else {
    const fittedH = boxW / aspect;
    el.arSvgWrap.style.width = "100%";
    el.arSvgWrap.style.height = `${(fittedH / boxH) * 100}%`;
  }
}

function syncARLayer(node: MechanismNode | null): void {
  const sheetExpanded = el.inspectorSheet.dataset.snap === "expanded";
  const illustration = node ? resolveARIllustration(node) : null;
  const hasOverlay = Boolean(illustration);
  const canProjectOnCamera = state.targetInFrame && state.lockedBox !== null;

  // Read viewport geometry ONCE before DOM writes to avoid forced synchronous reflow.
  const viewRect = canProjectOnCamera && !sheetExpanded ? el.viewfinder.getBoundingClientRect() : null;
  const viewW = viewRect?.width || 390;
  const viewH = viewRect?.height || 844;

  // Never trap the sheet in its compact AR dock if the object leaves the frame or has no overlay.
  if (state.arActive && (!node || !hasOverlay || !canProjectOnCamera)) {
    state.arActive = false;
  }

  const isArShowing = Boolean(node && hasOverlay && state.arActive && canProjectOnCamera && !sheetExpanded);
  el.inspectorSheet.dataset.arActive = String(isArShowing);
  el.inspectorSheet.setAttribute("aria-modal", String(!isArShowing));
  el.arFocusCaption.dataset.arActive = String(isArShowing);

  // Strict spatial AR rule: NEVER show AR overlay or brackets if object is out of frame or sheet is expanded!
  if (!node || !canProjectOnCamera || !state.lockedBox || sheetExpanded) {
    el.arLayer.hidden = true;
    el.arTargetBox.hidden = true;
    el.arLockedCard.classList.remove("is-visible");
    el.arLockedCard.hidden = true;
    el.arFocusCaption.hidden = true;
    el.arControlsBar.hidden = true;
  } else {
    el.arLayer.hidden = false;
    el.arTargetBox.hidden = false;
    el.arTargetBox.style.transform = `translate3d(${(state.lockedBox.x * viewW).toFixed(1)}px, ${(state.lockedBox.y * viewH).toFixed(1)}px, 0)`;
    el.arTargetBox.style.width = `${(state.lockedBox.w * viewW).toFixed(1)}px`;
    el.arTargetBox.style.height = `${(state.lockedBox.h * viewH).toFixed(1)}px`;

    // On-demand AR: readable schematic centered over the detected object without squashing slim boxes.
    if (isArShowing) {
      const cardRect = computeReadableARCardRect(state.lockedBox, viewW, viewH);
      el.arLockedCard.style.transform = `translate3d(${(cardRect.x * viewW).toFixed(1)}px, ${(cardRect.y * viewH).toFixed(1)}px, 0)`;
      el.arLockedCard.style.width = `${(cardRect.w * viewW).toFixed(1)}px`;
      el.arLockedCard.style.height = `${(cardRect.h * viewH).toFixed(1)}px`;
      fitArSvgWrap(cardRect, viewW, viewH);
      const wasHidden = el.arLockedCard.hidden;
      el.arLockedCard.hidden = false;
      if (wasHidden) {
        requestAnimationFrame(() => el.arLockedCard.classList.add("is-visible"));
      } else {
        el.arLockedCard.classList.add("is-visible");
      }
      el.arControlsBar.hidden = false;
      el.arFocusCaption.hidden = lessonCallouts(node).length === 0;
    } else {
      el.arLockedCard.classList.remove("is-visible");
      el.arLockedCard.hidden = true;
      el.arControlsBar.hidden = true;
      el.arFocusCaption.hidden = true;
    }
  }

  if (!node || !hasOverlay) {
    el.btnFooterAr.hidden = true;
    el.cardDiagramBox.hidden = true;
    return;
  }

  const arLabel = isArShowing ? "Masquer AR" : "Sur l’objet";
  el.cardDiagramHead.hidden = false;
  el.btnFooterAr.hidden = !canProjectOnCamera;
  el.btnFooterAr.classList.toggle("is-active", isArShowing);
  el.btnFooterAr.setAttribute("aria-pressed", String(isArShowing));
  el.btnFooterAr.setAttribute("aria-label", arLabel);
  el.btnFooterArLabel.textContent = arLabel;
}

function syncLiveLockedOverlay(): void {
  if (!state.lockedObjectId || !state.liveTrackAR) return;
  const nowMs = performance.now();
  const match = state.tracks.find((t) => t.trackId === state.lockedTrackId);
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

  const activeObjects = new Set(state.tracks.map((t) => String(t.trackId)));
  // Remove dots for objects that left the frame
  el.anchorLayer.querySelectorAll<HTMLButtonElement>(".anchor-dot").forEach((node) => {
    if (!activeObjects.has(node.dataset.track ?? "")) {
      node.remove();
    }
  });

  // Lightweight 2D collision avoidance so anchor pills never cover another object's pulsing dot.
  const viewRect = el.viewfinder.getBoundingClientRect();
  const viewW = viewRect.width || 390;
  const viewH = viewRect.height || 844;
  const placedTags: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  const overlaps = (a: { x1: number; y1: number; x2: number; y2: number }, b: { x1: number; y1: number; x2: number; y2: number }) =>
    a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;

  // Reuse existing DOM nodes in-place so pointerdown->click is NEVER dropped mid-frame on iPhone Safari!
  state.tracks.forEach((track) => {
    const states = getStatesForObject(track.ontologyObject, true);
    const isMulti = states.length > 1;
    const dotLabel = state.stage1Objects.find(e => e.object === track.ontologyObject)?.requires_confirmation ? track.displayName : objectLabel(track.ontologyObject);
    let btn = el.anchorLayer.querySelector<HTMLButtonElement>(
      `.anchor-dot[data-track="${track.trackId}"]`
    );

    if (!btn) {
      btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.object = track.ontologyObject;
      btn.dataset.track = String(track.trackId);
      btn.innerHTML = `
        <span class="anchor-dot-ring"></span>
        <span class="anchor-dot-core"></span>
        <span class="anchor-dot-tag"></span>
      `;
      const trackId = track.trackId;
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const latest = state.tracks.find((t) => t.trackId === trackId);
        if (latest) void handleTrackTap(latest);
      });
      el.anchorLayer.appendChild(btn);
    }

    const dotPxX = track.centerX * viewW;
    const dotPxY = track.centerY * viewH;
    const tagW = Math.min(116, Math.max(66, dotLabel.length * 7.2 + 20));
    const tagH = dotLabel.length > 14 ? 44 : 32;

    const candidateRect = (above: boolean, dx: number) => {
      const cx = Math.max(tagW / 2 + 8, Math.min(viewW - tagW / 2 - 8, dotPxX + dx));
      const y1 = above ? dotPxY - 26 - tagH : dotPxY + 22;
      return { x1: cx - tagW / 2, y1, x2: cx + tagW / 2, y2: y1 + tagH, dx: cx - dotPxX };
    };

    const scoreCandidate = (cand: { x1: number; y1: number; x2: number; y2: number }, above: boolean) => {
      let penalty = above ? 1 : 0;
      if (cand.y1 < 74) penalty += 100;
      if (cand.y2 > viewH - 154) penalty += 100;
      for (const other of state.tracks) {
        if (other.trackId === track.trackId) continue;
        const ox = other.centerX * viewW;
        const oy = other.centerY * viewH;
        const dotBox = { x1: ox - 24, y1: oy - 24, x2: ox + 24, y2: oy + 24 };
        if (overlaps(cand, dotBox)) penalty += 50;
      }
      for (const prev of placedTags) {
        if (overlaps(cand, prev)) penalty += 25;
      }
      return penalty;
    };

    const options = [
      { above: false, dx: 0 },
      { above: true, dx: 0 },
      { above: false, dx: 42 },
      { above: false, dx: -42 },
      { above: true, dx: 42 },
      { above: true, dx: -42 }
    ];
    let best = { ...candidateRect(false, 0), above: false, score: Infinity };
    for (const opt of options) {
      const cand = candidateRect(opt.above, opt.dx);
      const s = scoreCandidate(cand, opt.above);
      if (s < best.score) best = { ...cand, above: opt.above, score: s };
    }
    placedTags.push({ x1: best.x1 - 4, y1: best.y1 - 4, x2: best.x2 + 4, y2: best.y2 + 4 });

    btn.className = `anchor-dot${isMulti ? " is-multi" : ""}${best.above ? " tag-above" : ""}`;
    btn.style.left = `${track.centerX * 100}%`;
    btn.style.top = `${track.centerY * 100}%`;
    btn.setAttribute("aria-label", dotLabel);
    const tagEl = btn.querySelector<HTMLElement>(".anchor-dot-tag");
    if (tagEl) {
      tagEl.textContent = dotLabel;
      tagEl.style.transform = Math.abs(best.dx) > 1 ? `translateX(${Math.round(best.dx)}px)` : "";
    }
  });

  if (state.nearestTrack) {
    const states = getStatesForObject(state.nearestTrack.ontologyObject, true);
    const label = state.stage1Objects.find(e => e.object === state.nearestTrack?.ontologyObject)?.requires_confirmation ? state.nearestTrack.displayName : objectLabel(state.nearestTrack.ontologyObject);
    const showCount = states.length > 1 && shouldShowDiscoveryModalFirst(learningMode, state.ageProfileIndex);
    el.reticlePill.textContent = state.ageProfileIndex === 0 || !shouldShowDiscoveryModalFirst(learningMode, state.ageProfileIndex)
      ? `${label} · touche`
      : showCount
        ? `${label} · ${states.length} découvertes`
        : `${label} · toucher`;
    el.reticlePill.hidden = false;
  } else {
    el.reticlePill.hidden = true;
  }
}

async function handleTrackTap(track: TrackedObject, confirmed = false): Promise<void> {
  const capture = state.stage1Objects.find(e => e.object === track.ontologyObject);
  if (!confirmed && capture?.requires_confirmation && state.feedMode !== 'sim') {
    el.stage2Heading.textContent = 'Quel objet souhaites-tu comprendre ?';
    el.stage2Badge.textContent = 'Le type exact reste à confirmer';
    el.stage2List.innerHTML = `<button type="button" class="stage2-option" id="confirm-object">${escapeHtml(objectLabel(track.ontologyObject))}</button><button type="button" class="stage2-option" id="reject-object">Un autre objet · continuer à chercher</button>`;
    document.getElementById('confirm-object')!.onclick = () => { hideStage2Sheet(); void handleTrackTap(track, true); };
    document.getElementById('reject-object')!.onclick = () => { hideStage2Sheet(); showAbstention('Essaie une photo plus proche, ou retrouve ton objet dans la recherche.'); };
    el.stage2Sheet.hidden = false;
    return;
  }
  state.lockedTrackId = track.trackId >= 0 ? track.trackId : null;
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

  if (candidates.length === 1 || !shouldShowDiscoveryModalFirst(learningMode, state.ageProfileIndex)) {
    const strongest = candidates[0];
    openInspector(
      strongest.mechanism_id,
      { object: track.ontologyObject, state: strongest.state, visual_cue: strongest.visual_cue },
      track.box,
      track.ontologyObject
    );
    return;
  }

  // Adults (Duo) and high school+ learners pick from the clean multi-discovery modal.
  openDiscoveryModal(
    track.ontologyObject,
    candidates,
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
      ({ entry }, idx) => `
      <button type="button" class="stage2-option" data-tap-idx="${idx}">
        <div class="stage2-option-top">
          <strong>${escapeHtml(objectLabel(entry.object))}</strong>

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

  const scanEpoch = state.feedEpoch;
  tapScanInFlight = true;
  el.tapScanRing.style.left = `${tapNormX * 100}%`;
  el.tapScanRing.style.top = `${tapNormY * 100}%`;
  el.tapScanLabel.textContent = "Analyse en cours…";
  el.tapScanRing.hidden = false;

  try {
    const { decision, latencyMs } = await vision.matchTapAnywhere(
      source,
      mapped.sourceCrop,
      99,
      [...supportedObjectIds()]
    );
    el.tapScanRing.hidden = true;
    if (scanEpoch !== state.feedEpoch) return;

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

    // Resolved object match: open its linked explanation and object-level lesson switcher.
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

/* ---------- Multi-Discovery Selection Modal ---------- */

function closeDiscoveryModal(): void {
  el.discoveryModal.hidden = true;
  if (state.feedMode !== "idle" && el.inspectorSheet.hidden && el.stage2Sheet.hidden) {
    el.bottomDock.hidden = false;
  }
}

function openDiscoveryModal(
  objectId: string,
  candidates: Stage2StateCandidate[],
  anchorBox: NormalizedBox | null,
  lockedObjectId: string | null,
  currentState?: string | null
): void {
  hideAbstention();
  hideStage2Sheet();
  el.agePopover.hidden = true;
  el.bottomDock.hidden = true;

  const isYoung = learningMode === "kid" || state.ageProfileIndex === 0;
  el.discoveryModalObject.textContent = objectLabel(objectId);
  el.discoveryModalTitle.textContent = isYoung
    ? "Que veux-tu explorer\u00A0?"
    : "Que souhaitez-vous explorer\u00A0?";

  const allExps = eligibleExperiences();
  el.discoveryModalList.innerHTML = candidates.map((cand, idx) => {
    const exp = allExps.find(
      (e) => e.mechanism_id === cand.mechanism_id && e.object === objectId && e.state === cand.state
    );
    const title = exp ? exp.title : cand.mechanism_title;
    const thumb = exp?.visual?.asset ? `./${exp.visual.asset}` : null;
    const activityKind = exp?.flow.follow_up ? ACTIVITY_KIND_LABELS[exp.flow.follow_up.kind] : null;
    const isCurrent = Boolean(currentState && cand.state === currentState);
    return `<button type="button" class="discovery-option${isCurrent ? " is-current" : ""}" data-discovery-idx="${idx}"${isCurrent ? ' aria-current="true"' : ""}>
      ${thumb ? `<img class="discovery-option-thumb" src="${escapeHtml(thumb)}" alt="" aria-hidden="true" loading="lazy" />` : ""}
      <span class="discovery-option-copy">
        <span class="discovery-option-title">${escapeHtml(frPunct(title))}</span>
        ${activityKind || isCurrent ? `<span class="discovery-option-meta">
          ${activityKind ? `<span class="discovery-option-badge">${escapeHtml(activityKind)}</span>` : ""}
          ${isCurrent ? `<span class="discovery-option-current">En cours</span>` : ""}
        </span>` : ""}
      </span>
      <span class="discovery-option-arrow" aria-hidden="true">→</span>
    </button>`;
  }).join("");

  el.discoveryModalList.querySelectorAll<HTMLButtonElement>(".discovery-option").forEach((btn) => {
    btn.addEventListener("click", () => {
      const chosen = candidates[Number(btn.dataset.discoveryIdx)];
      el.discoveryModal.hidden = true;
      openInspector(
        chosen.mechanism_id,
        { object: objectId, state: chosen.state, visual_cue: chosen.visual_cue },
        anchorBox,
        lockedObjectId
      );
    });
  });

  el.discoveryModal.hidden = false;
}

function openCurrentObjectDiscoveryPicker(): void {
  if (!state.cardObjectId || state.cardSiblings.length <= 1) return;
  openDiscoveryModal(
    state.cardObjectId,
    state.cardSiblings,
    state.lockedBox,
    state.lockedObjectId,
    state.selectedTrigger?.state ?? null
  );
}

function openNextSiblingDiscovery(): void {
  if (!state.cardObjectId || state.cardSiblings.length <= 1) return;
  const nextIdx = (state.cardSiblingIndex + 1) % state.cardSiblings.length;
  const next = state.cardSiblings[nextIdx];
  openInspector(
    next.mechanism_id,
    { object: state.cardObjectId, state: next.state, visual_cue: next.visual_cue },
    state.lockedBox,
    state.lockedObjectId
  );
}

/* ---------- AR Overlay & Mobile Bottom Sheet ---------- */

function setSheetSnap(snap: "peek" | "expanded"): void {
  if (snap === "expanded" && state.arActive) {
    state.arActive = false;
  }
  el.inspectorSheet.dataset.snap = snap;
  el.inspectorSheet.dataset.arActive = String(state.arActive);
  const node = state.selectedMechanismId
    ? corpusNodesMap().get(state.selectedMechanismId) ?? null
    : null;
  syncARLayer(node);
}

function openInspector(
  mechanismId: string,
  trigger: { object: string; state: string; visual_cue: string } | null,
  anchorBox: NormalizedBox | null = null,
  lockedObjectId: string | null = null
): void {
  const nodesMap = corpusNodesMap();
  const sourceNode = nodesMap.get(mechanismId);
  const available = eligibleExperiences().filter(e => e.mechanism_id === mechanismId);
  const requested = trigger ? available.find(e => e.object === trigger?.object && e.state === trigger?.state) : available.find(e => e.object === state.selectedTrigger?.object) ?? available[0];
  const node = sourceNode;
  if (!node || !requested) {
    showAbstention("Mécanisme absent du corpus actif.");
    return;
  }

  const changesObject = !trigger || trigger.object !== requested.object;
  trigger = { object: requested.object, state: requested.state, visual_cue: node.observables.find(o => o.object === requested.object && o.state === requested.state)?.visual_cue ?? '' };
  if (changesObject) { anchorBox = null; lockedObjectId = null; state.lockedTrackId = null; }
  state.selectedMechanismId = mechanismId;
  state.selectedTrigger = trigger;
  state.inspecting = true;
  state.activePinIndex = 0;
  state.arActive = false; // Strict on-demand AR: never overwhelms camera until user taps CTA
  el.inspectorSheet.dataset.arActive = "false";
  stopNarrationUI();
  stopPinLoop();
  state.lockedObjectId = lockedObjectId;
  state.lockedBox = anchorBox;
  state.lastLockedSeenMs = anchorBox ? performance.now() : null;
  state.targetInFrame = anchorBox !== null;
  // Only live-track via Stage 1 when the object is genuinely tracked by Stage 1 COCO/Sky!
  // Tap-Anywhere objects & static photos stay cleanly anchored on their tapped box without expiring.
  state.liveTrackAR =
    state.lockedTrackId !== null && canLiveTrackObject(lockedObjectId) &&
    (state.feedMode === "camera" || state.feedMode === "sim");

  if (!state.liveTrackAR && state.feedMode === "camera" && !el.cameraVideo.paused) {
    el.cameraVideo.pause();
    setHudStatus("Image figée", "paused");
  } else if (state.liveTrackAR) {
    setHudStatus("Objet suivi", "ready");
  }

  hideAbstention();
  hideStage2Sheet();
  el.discoveryModal.hidden = true;
  el.agePopover.hidden = true;
  el.bottomDock.hidden = true;
  el.reticlePill.hidden = true;
  renderTracks();

  const objId = lockedObjectId ?? trigger?.object ?? node.observables[0]?.object ?? null;
  state.cardObjectId = objId;
  state.cardSiblings = objId ? getStatesForObject(objId, true) : [];
  state.cardSiblingIndex = Math.max(
    0,
    state.cardSiblings.findIndex(e => e.mechanism_id === mechanismId && e.state === trigger?.state)
  );
  el.sheetObjectPill.textContent = objId ? objectLabel(objId) : node.title;

  lessonReader.open(requested, node, state.tierIndex, state.cardSiblings.length);

  el.inspectorSheet.hidden = false;
  el.inspectorSheet.dataset.snap = "peek";
  el.inspectorSheet.dataset.arActive = "false";
  el.sheetScroll.scrollTop = 0;

  renderAROverlay(node);
  requestAnimationFrame(syncSheetScrollFade);
}

function closeInspector(): void {
  stopNarrationUI();
  stopPinLoop();
  el.discoveryModal.hidden = true;
  el.inspectorSheet.hidden = true;
  el.inspectorSheet.dataset.snap = "closed";
  el.inspectorSheet.dataset.arActive = "false";
  el.arLayer.hidden = true;
  state.selectedMechanismId = null;
  state.inspecting = false;
  state.arActive = false;
  state.arSvgAspect = null;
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

function resetSectionAudioButton(btn: HTMLButtonElement): void {
  btn.classList.remove("is-playing");
  btn.setAttribute("aria-pressed", "false");
  const originalLabel = btn.dataset.originalAriaLabel;
  if (originalLabel) btn.setAttribute("aria-label", originalLabel);
  btn.querySelector<SVGElement>(".icon-speak")?.removeAttribute("hidden");
  btn.querySelector<SVGElement>(".icon-stop")?.setAttribute("hidden", "");
  const textEl = btn.querySelector<HTMLElement>(".kid-audio-label");
  if (textEl) textEl.textContent = "Écouter";
}

function stopNarrationUI(): void {
  narrator.stop();
  state.tourRunning = false;
  if (state.activeSpeakBtn) {
    resetSectionAudioButton(state.activeSpeakBtn);
  }
  state.activeSpeakSection = null;
  state.activeSpeakBtn = null;
  el.audioStatus.hidden = true;
}

function speakSection(sectionId: string, text: string, button: HTMLButtonElement): void {
  const alreadyPlayingSame = state.activeSpeakSection === sectionId && narrator.isSpeaking;
  stopNarrationUI();
  if (alreadyPlayingSame || !text.trim()) return;

  if (!narrator.localVoiceAvailable) {
    el.audioStatus.hidden = false;
    el.audioStatus.textContent = "Ajoutez une voix française dans les réglages de votre appareil.";
    return;
  }

  if (!button.dataset.originalAriaLabel) {
    button.dataset.originalAriaLabel = button.getAttribute("aria-label") ?? "Écouter";
  }
  state.activeSpeakSection = sectionId;
  state.activeSpeakBtn = button;
  button.classList.add("is-playing");
  button.setAttribute("aria-pressed", "true");
  button.setAttribute("aria-label", "Arrêter la lecture");
  button.querySelector<SVGElement>(".icon-speak")?.setAttribute("hidden", "");
  button.querySelector<SVGElement>(".icon-stop")?.removeAttribute("hidden");
  const textEl = button.querySelector<HTMLElement>(".kid-audio-label");
  if (textEl) textEl.textContent = "Arrêter";

  const rate = state.tierIndex === 0 ? 0.88 : state.tierIndex === 1 ? 0.94 : 0.98;
  narrator.speakSingle(text, {
    rate,
    onEnd: () => stopNarrationUI()
  });
}

function stopPinLoop(): void {
  if (state.pinLoopTimer !== null) {
    window.clearInterval(state.pinLoopTimer);
    state.pinLoopTimer = null;
  }
  state.pinLoopPaused = true;
}

function startPinLoop(node: MechanismNode): void {
  stopPinLoop();
  const callouts = lessonCallouts(node);
  if (callouts.length <= 1) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  state.pinLoopPaused = false;
  state.pinLoopTimer = window.setInterval(() => {
    if (
      !state.inspecting ||
      document.hidden ||
      state.pinLoopPaused ||
      state.tourRunning ||
      state.selectedMechanismId !== node.id
    ) {
      return;
    }
    const latestCallouts = lessonCallouts(node);
    if (latestCallouts.length <= 1) return;
    state.activePinIndex = (state.activePinIndex + 1) % latestCallouts.length;
    renderARPins(node);
  }, 3400);
}

function renderAROverlay(node: MechanismNode): void {
  stopPinLoop();
  const src = resolveARIllustration(node);
  state.arSvgAspect = null;
  if (!src) {
    el.cardDiagramBox.hidden = true;
    syncARLayer(node);
    return;
  }
  el.arSvgImg.hidden = false;
  el.cardSvgImg.hidden = false;
  el.diagramError.hidden = true;
  el.arSvgImg.src = src;
  if (el.arSvgImg.complete && el.arSvgImg.naturalWidth > 0 && el.arSvgImg.naturalHeight > 0) {
    state.arSvgAspect = el.arSvgImg.naturalWidth / el.arSvgImg.naturalHeight;
  }
  const trigger = state.selectedTrigger;
  el.arSvgImg.alt = trigger
    ? `Illustration AR : ${objectLabel(trigger.object)}, ${stateLabel(trigger.state)}`
    : `Illustration AR : ${node.title}`;
  el.arSvgImg.style.opacity = "0.86";
  el.cardSvgImg.src = src;
  el.cardSvgImg.alt = el.arSvgImg.alt;
  el.cardDiagramBox.hidden = false;
  syncARLayer(node);
  renderARPins(node);
  startPinLoop(node);
}

function focusAndSpeakPin(node: MechanismNode, idx: number, speak = true, focusedContainer?: HTMLElement): void {
  stopPinLoop();
  const callouts = lessonCallouts(node);
  if (callouts.length === 0) return;
  const wrapped = ((idx % callouts.length) + callouts.length) % callouts.length;
  state.activePinIndex = wrapped;
  renderARPins(node);
  if (focusedContainer) {
    focusedContainer.querySelector<HTMLButtonElement>(`.ar-pin[data-pin-idx="${wrapped}"] .ar-pin-btn`)?.focus({ preventScroll: true });
  }
  if (speak) {
    stopNarrationUI();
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
  const callouts = lessonCallouts(node);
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
      focusAndSpeakPin(node, idx, true, container);
    });
    pin.appendChild(btn);
    container.appendChild(pin);
  });
}

function renderARPins(node: MechanismNode): void {
  el.arPinsLayer.innerHTML = "";
  el.cardPinsLayer.innerHTML = "";
  const hasPins = Boolean(node.ar_overlay && lessonCallouts(node).length);
  el.cardCaptionBar.hidden = !hasPins;
  if (!hasPins) {
    el.cardCaptionText.textContent = '';
    el.captionText.textContent = '';
  }
  if (!node.ar_overlay) {
    el.arFocusCaption.hidden = true;
    return;
  }

  const callouts = lessonCallouts(node);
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
  lessonReader.updateTier(state.tierIndex);
  if (state.selectedMechanismId) {
    const node = corpusNodesMap().get(state.selectedMechanismId);
    if (node) renderARPins(node);
  }
}

/* ---------- Mobile Mechanism Map Sheet ---------- */

const DOMAIN_SHORT_LABELS: Record<string, string> = {
  heat_and_matter: "Chaleur",
  light_and_optics: "Lumière",
  fluids_and_pressure: "Fluides",
  electricity_and_magnetism: "Électricité"
};

const ACTIVITY_KIND_LABELS: Record<string, string> = {
  observation: "Observation",
  experiment: "Expérience",
  model: "Modèle"
};

function renderMapSheet(filter = "", restoreDomainFocus?: string): void {
  const nodesMap = corpusNodesMap();
  const aliases = new Map(state.stage1Objects.map(o => [o.object, [...o.synonyms, o.display_name, ...(state.fr?.object_aliases?.[o.object] ?? [])]]));
  const searched = searchExperiences(eligibleExperiences(el.mapShowAllAges.checked), filter, state.fr?.objects ?? {}, aliases, nodesMap);

  const domainCounts = new Map<string, number>();
  for (const e of searched) {
    const dom = nodesMap.get(e.mechanism_id)?.domain ?? "other";
    domainCounts.set(dom, (domainCounts.get(dom) ?? 0) + 1);
  }
  if (state.mapDomainFilter !== "all" && !domainCounts.has(state.mapDomainFilter)) {
    state.mapDomainFilter = "all";
  }

  const baseOrder = ["heat_and_matter", "light_and_optics", "fluids_and_pressure", "electricity_and_magnetism"];
  const extraDomains = [...domainCounts.keys()].filter((d) => !baseOrder.includes(d));
  const domainOrder = [...baseOrder, ...extraDomains];
  const filterChips = [
    { key: "all", label: "Tous", count: searched.length },
    ...domainOrder
      .filter((d) => (domainCounts.get(d) ?? 0) > 0)
      .map((d) => ({ key: d, label: DOMAIN_SHORT_LABELS[d] ?? state.fr?.domains[d] ?? prettySnake(d), count: domainCounts.get(d) ?? 0 }))
  ];

  el.mapDomainFilters.hidden = searched.length === 0;
  el.mapDomainFilters.innerHTML = searched.length === 0
    ? ""
    : filterChips.map((chip) => {
        const active = state.mapDomainFilter === chip.key;
        return `<button type="button" class="map-domain-chip${active ? " is-active" : ""}" data-domain-filter="${escapeHtml(chip.key)}" aria-pressed="${active ? "true" : "false"}">${chip.key !== "all" ? `<span class="domain-dot" data-domain="${escapeHtml(chip.key)}" aria-hidden="true"></span>` : ""}<span>${escapeHtml(chip.label)}</span><span class="chip-count">${chip.count}</span></button>`;
      }).join("");

  el.mapDomainFilters.querySelectorAll<HTMLButtonElement>("[data-domain-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const chosen = btn.dataset.domainFilter ?? "all";
      state.mapDomainFilter = chosen;
      renderMapSheet(el.mapSearchInput.value, chosen);
    });
  });

  if (restoreDomainFocus) {
    el.mapDomainFilters
      .querySelector<HTMLButtonElement>(`[data-domain-filter="${CSS.escape(restoreDomainFocus)}"]`)
      ?.focus({ preventScroll: true });
  }

  const results = state.mapDomainFilter === "all"
    ? searched
    : searched.filter((e) => (nodesMap.get(e.mechanism_id)?.domain ?? "other") === state.mapDomainFilter);

  const ageSuffix = el.mapShowAllAges.checked ? "Tous les âges" : currentAgeProfile().label;
  el.mapSheetSubtitle.textContent = `${new Set(results.map(e => e.object)).size} objets · ${results.length} découvertes · ${ageSuffix}`;
  el.mapSheetBody.innerHTML = results.length ? results.map(e => {
    const domain = nodesMap.get(e.mechanism_id)?.domain ?? "other";
    const domainName = state.fr?.domains[domain] ?? prettySnake(domain);
    const activityKind = e.flow.follow_up ? ACTIVITY_KIND_LABELS[e.flow.follow_up.kind] : null;
    const showAgeBadge = e.min_age > 5;
    const ageLabel = `Dès ${e.min_age}\u00A0ans`;
    return `<button type="button" class="map-node-card" data-experience="${escapeHtml(e.id)}" data-domain="${escapeHtml(domain)}">
      <div class="map-node-top">
        <strong>${escapeHtml(objectLabel(e.object))}</strong>
        ${activityKind || showAgeBadge ? `<span class="map-card-badges">
          ${activityKind ? `<span class="map-activity-badge">${escapeHtml(activityKind)}</span>` : ""}
          ${showAgeBadge ? `<span class="map-age-badge">${escapeHtml(ageLabel)}</span>` : ""}
        </span>` : ""}
      </div>
      <p class="map-node-sub">${escapeHtml(frPunct(e.title))}</p>
      <div class="map-node-foot">
        <span class="domain-dot" data-domain="${escapeHtml(domain)}" aria-hidden="true"></span>
        <span class="map-domain-name">${escapeHtml(domainName)}</span>
      </div>
    </button>`;
  }).join('') : '<p class="map-empty-state">Aucune découverte trouvée. Essaie un nom comme «\u00A0frigo\u00A0», «\u00A0cuillère\u00A0» ou «\u00A0micro-ondes\u00A0».</p>';

  el.mapSheetBody.querySelectorAll<HTMLButtonElement>('[data-experience]').forEach(button => button.onclick = () => {
    const e = results.find(item => item.id === button.dataset.experience)!;
    el.mapSheet.hidden = true;
    el.launchCard.hidden = true;
    state.lockedTrackId = null;
    openInspector(e.mechanism_id, { object: e.object, state: e.state, visual_cue: '' });
  });
}

/* ---------- Bootstrapping ---------- */

async function loadBundle(): Promise<void> {
  setHudStatus("Chargement des découvertes…", "loading");
  const retry = document.getElementById('btn-retry-bundle') as HTMLButtonElement;
  retry.hidden = true;
  try {
    const [all, canon, obs, stage1, fr, experiences] = await Promise.all([
      fetchJson<GraphArtifact>('./edge-bundle/all.json'), fetchJson<GraphArtifact>('./edge-bundle/canon.json'),
      fetchJson<ObservableIndexEntry[]>('./edge-bundle/observable_index.json'), fetchJson<{ objects: Stage1ObjectEntry[] }>('./edge-bundle/stage1_objects.json'),
      fetchJson<FrenchBundle>('./edge-bundle/fr.json'), fetchJson<{ experiences: Experience[] }>('./edge-bundle/experiences.fr.json')
    ]);
    if (!Array.isArray(all.nodes) || !Array.isArray(experiences.experiences) || !Array.isArray(stage1.objects)) throw new Error('Données incomplètes');
    state.allGraph = all; state.canonGraph = canon; state.observableIndex = obs;
    state.stage1Objects = stage1.objects; state.experiences = experiences.experiences;
    applyFrenchOverlay(fr);
    applyAgeProfile(state.ageProfileIndex);
    setHudStatus('Découvertes prêtes', 'ready');
  } catch (error) {
    retry.hidden = false;
    document.getElementById('offline-status')!.textContent = 'Les découvertes ne sont pas chargées. Reconnectez-vous puis réessayez.';
    setHudStatus('Chargement à réessayer', 'idle');
    console.error(error);
  }
}

async function init(): Promise<void> {
  void loadBundle();
  document.getElementById('btn-retry-bundle')!.onclick = () => { void loadBundle(); };
  document.querySelectorAll<HTMLButtonElement>('[data-photo-picker]').forEach(button => button.onclick = () => el.photoInput.click());
  document.getElementById('btn-prepare-offline')!.onclick = () => { void prepareOffline(document.getElementById('offline-status')!, document.getElementById('btn-prepare-offline') as HTMLButtonElement); };
  el.cardSvgImg.onload = () => {
    if (el.cardSvgImg.naturalWidth && el.cardSvgImg.naturalHeight) el.cardSvgImg.parentElement!.style.aspectRatio = `${el.cardSvgImg.naturalWidth}/${el.cardSvgImg.naturalHeight}`;
  };
  el.arSvgImg.onload = () => {
    state.arSvgAspect =
      el.arSvgImg.naturalWidth > 0 && el.arSvgImg.naturalHeight > 0
        ? el.arSvgImg.naturalWidth / el.arSvgImg.naturalHeight
        : 3 / 2;
    if (state.lockedBox && state.arActive) {
      const viewRect = el.viewfinder.getBoundingClientRect();
      const viewW = viewRect.width || 390;
      const viewH = viewRect.height || 844;
      fitArSvgWrap(computeReadableARCardRect(state.lockedBox, viewW, viewH), viewW, viewH);
    }
  };
  for (const img of [el.cardSvgImg, el.arSvgImg]) img.onerror = () => {
    img.hidden = true;
    el.cardPinsLayer.replaceChildren(); el.arPinsLayer.replaceChildren();
    el.arLayer.hidden = true; state.arActive = false;
    el.diagramError.hidden = false;
    el.inspectorSheet.dataset.arActive = 'false';
    setSheetSnap('expanded');
  };
  el.sheetScroll.addEventListener("scroll", syncSheetScrollFade, { passive: true });
  window.addEventListener("resize", () => {
    syncSheetScrollFade();
    if (state.lockedBox && state.arActive) {
      const node = state.selectedMechanismId ? corpusNodesMap().get(state.selectedMechanismId) ?? null : null;
      syncARLayer(node);
    }
  });
  manageOverlayFocus([
    { element: el.inspectorSheet, close: closeInspector },
    { element: el.agePopover, close: () => { el.agePopover.hidden = true; } },
    { element: el.stage2Sheet, close: hideStage2Sheet },
    { element: el.discoveryModal, close: closeDiscoveryModal },
    { element: el.mapSheet, close: () => { el.mapSheet.hidden = true; } }
  ]);
  el.modeButtons.forEach(button => button.addEventListener('click', () => {
    learningMode = button.dataset.mode === 'kid' ? 'kid' : 'duo';
    try {
      localStorage.setItem(MODE_STORAGE_KEY, learningMode);
    } catch {
      // Ignore private mode storage errors
    }
    lessonReader.setMode(learningMode);
    applyAgeProfile(state.ageProfileIndex);
  }));
  lessonReader.setMode(learningMode);

  // Age-first pickers (launch screen + HUD popover)
  el.launchAgePills.forEach((btn) => {
    btn.addEventListener("click", () => applyAgeProfile(Number(btn.dataset.ageIdx)));
  });
  el.hudAgePills.forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextIdx = Number(btn.dataset.ageIdx);
      const nextProfile = AGE_PROFILES[Math.max(0, Math.min(AGE_PROFILES.length - 1, nextIdx))];
      const openExp = state.inspecting ? selectedExperience() : undefined;
      const openNode = openExp ? corpusNodesMap().get(openExp.mechanism_id) : undefined;
      const keepOpen = Boolean(
        openExp && openNode && isExperienceEligible(openExp, openNode, nextProfile.maxAge, state.corpus === "canon")
      );
      applyAgeProfile(nextIdx, keepOpen);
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
      void analyzeUploadedPhoto(file).catch(() => { showAbstention("Cette photo ne peut pas être ouverte. Choisissez une image JPEG ou PNG, puis réessayez."); });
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
  el.btnCloseDiscoveryModal.addEventListener("click", () => closeDiscoveryModal());
  el.discoveryModal.addEventListener("click", (e) => {
    if (e.target === el.discoveryModal) closeDiscoveryModal();
  });
  el.btnCloseSheet.addEventListener("click", () => closeInspector());

  // On-Demand AR CTA: if target is in frame, toggles live AR on the object; if out of frame, scrolls to card diagram.
  const toggleOnDemandAR = (forceOff = false) => {
    if (!state.selectedMechanismId) return;
    const node = corpusNodesMap().get(state.selectedMechanismId);
    if (!node || !resolveARIllustration(node)) return;

    if (!forceOff && (!state.targetInFrame || !state.lockedBox)) {
      window.setTimeout(() => {
        el.cardDiagramBox.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 80);
      return;
    }

    state.arActive = forceOff ? false : !state.arActive;
    el.inspectorSheet.dataset.arActive = String(state.arActive);
    if (state.arActive && state.targetInFrame) {
      setSheetSnap("peek");
    }
    syncARLayer(node);
    requestAnimationFrame(syncSheetScrollFade);
  };
  el.btnArReturn.addEventListener("click", () => toggleOnDemandAR(true));
  el.btnFooterAr.addEventListener("click", () => toggleOnDemandAR(false));
  el.btnHideAr.addEventListener("click", () => toggleOnDemandAR(true));

  // Direct vertical drag on bottom sheet chrome (touch + pointer) to expand, peek, or close
  let dragStartY = Number.NaN;
  let dragStartedOnHandle = false;
  el.sheetChrome.addEventListener("pointerdown", (e) => {
    const target = e.target as HTMLElement;
    if (target.closest("button, select, summary")) {
      dragStartY = Number.NaN;
      return;
    }
    dragStartY = e.clientY;
    dragStartedOnHandle = Boolean(target.closest("#sheet-handle"));
    try {
      el.sheetChrome.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointerId
    }
  });
  const finishChromeDrag = (endY: number) => {
    if (!Number.isFinite(dragStartY)) return;
    const dy = endY - dragStartY;
    dragStartY = Number.NaN;
    if (dy < -32) {
      if (state.arActive) toggleOnDemandAR(true);
      setSheetSnap("expanded");
    } else if (dy > 48) {
      if (el.inspectorSheet.dataset.snap === "expanded") {
        setSheetSnap("peek");
      } else if (!state.arActive) {
        closeInspector();
      }
    } else if (Math.abs(dy) <= 10) {
      if (state.arActive) {
        toggleOnDemandAR(true);
      } else if (dragStartedOnHandle) {
        const expanded = el.inspectorSheet.dataset.snap === "expanded";
        setSheetSnap(expanded ? "peek" : "expanded");
      }
    }
  };
  el.sheetChrome.addEventListener("pointerup", (e) => finishChromeDrag(e.clientY));
  el.sheetChrome.addEventListener("pointercancel", () => { dragStartY = Number.NaN; });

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

  const openMap = () => {
    el.agePopover.hidden = true;
    renderMapSheet(el.mapSearchInput.value);
    el.mapSheet.hidden = false;
  };
  el.btnDockMap.addEventListener("click", openMap);
  el.btnCloseMap.addEventListener("click", () => {
    el.mapSheet.hidden = true;
  });
  el.mapSearchInput.addEventListener("input", () => renderMapSheet(el.mapSearchInput.value));
  el.mapShowAllAges.addEventListener("change", () => renderMapSheet(el.mapSearchInput.value));

  el.btnToggleCorpus.addEventListener("click", () => {
    if (import.meta.env.VITE_CONTENT_MODE === "reviewed") return;
    if (state.inspecting) closeInspector();
    state.corpus = state.corpus === "all" ? "canon" : "all";
    el.btnToggleCorpus.textContent =
      state.corpus === "all"
        ? "Démo : tout le catalogue"
        : `Corpus : Validés (${state.canonGraph?.meta.node_count ?? 0})`;
    applyAgeProfile(state.ageProfileIndex);
  });

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

window.addEventListener("pagehide", () => { stopPinLoop(); narrator.stop(); stopFeed(); vision.dispose(); });
void init();
