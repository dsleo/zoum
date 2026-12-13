import { frPunct, LessonReader } from './lessonFlow.ts';
import { renderAtlasGraphMap, type AtlasCarouselHandle, type AtlasObjectCluster } from './atlasMap.ts';
import { DiscoveryProgress } from './discoveryProgress.ts';
import "@fontsource/outfit/latin-400.css";
import "@fontsource/outfit/latin-600.css";
import "@fontsource/outfit/latin-700.css";
import "@fontsource/outfit/latin-800.css";
import "./styles.css";
import {
  isExperienceEligible,
  isYoungAutonomousKid,
  orderObjectCandidates,
  searchExperiences,
  shouldShowDiscoveryModalFirst,
  type Experience
} from './experiences.ts';
import { HybridPatchTracker } from './ar/patchTracker.ts';
import { XRayRenderer, type XRayHotspot, type XRaySceneKind } from './ar/xrayCanvas.ts';
import { XRaySoundFX } from './ar/xraySound.ts';
import { fetchJson } from './network.ts';
import { manageOverlayFocus } from './overlayFocus.ts';
import { prepareOffline } from './offline.ts';
import {
  attachCameraStream,
  renderSimulatedCameraFrame,
  requestRearCameraStream,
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
type CardReturnTarget = "viewfinder" | "atlas" | "xray";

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
  xrayEntryOrigin: "sheet" as "direct" | "sheet",
  xrayPeel: 0.9,
  xrayBoost: 0,
  xrayFadeAlpha: 1,
  xrayDissolving: false,
  xrayTiltX: 0,
  xrayTiltY: 0,
  xrayGyroLastBeta: null as number | null,
  xrayGyroLastGamma: null as number | null,
  xrayGyroDeltaX: 0,
  xrayGyroDeltaY: 0,
  xrayPointerX: null as number | null,
  xrayPointerY: null as number | null,
  xrayPointerActive: false,
  xrayGyroBound: false,
  xrayPhotoRafId: null as number | null,
  atlasCarouselDomain: "heat_and_matter" as string,
  cardReturnTo: "viewfinder" as CardReturnTarget,
  atlasScrollTop: 0,
  feedEpoch: 0
};

let atlasCarouselHandle: AtlasCarouselHandle | null = null;

const narrator = new SpeechNarrator();
const patchTracker = new HybridPatchTracker();
const xraySound = new XRaySoundFX();
const discoveryProgress = new DiscoveryProgress();
let unlockToastTimer: number | null = null;
let pendingMissionCluster: AtlasObjectCluster | null = null;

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
  xrayCanvas: document.getElementById("xray-canvas") as HTMLCanvasElement,
  xrayObjectLabel: document.getElementById("xray-object-label") as HTMLElement,
  btnHideAr: document.getElementById("btn-hide-ar") as HTMLButtonElement,
  arFocusCaption: document.getElementById("ar-focus-caption") as HTMLElement,
  btnPinPrev: document.getElementById("btn-pin-prev") as HTMLButtonElement,
  btnPinNext: document.getElementById("btn-pin-next") as HTMLButtonElement,
  btnCaptionSpeak: document.getElementById("btn-caption-speak") as HTMLButtonElement,
  captionNum: document.getElementById("caption-num") as HTMLElement,
  captionText: document.getElementById("caption-text") as HTMLElement,
  xrayPeelSlider: document.getElementById("xray-peel-slider") as HTMLInputElement,
  btnXrayBoost: document.getElementById("btn-xray-boost") as HTMLButtonElement,
  xrayBoostLabel: document.getElementById("xray-boost-label") as HTMLElement,
  btnXrayListen: document.getElementById("btn-xray-listen") as HTMLButtonElement,
  btnXrayFiche: document.getElementById("btn-xray-fiche") as HTMLButtonElement,
  statusDot: document.getElementById("status-dot") as HTMLElement,
  statusText: document.getElementById("status-text") as HTMLElement,
  btnHudHome: document.getElementById("btn-hud-home") as HTMLButtonElement,
  btnSourceSwitcher: document.getElementById("btn-source-switcher") as HTMLButtonElement,
  sourcePopover: document.getElementById("source-popover") as HTMLElement,
  btnHudProfile: document.getElementById("btn-hud-profile") as HTMLButtonElement,
  hudProfileLabel: document.getElementById("hud-profile-label") as HTMLElement,
  photoInput: document.getElementById("photo-input") as HTMLInputElement,
  launchCard: document.getElementById("launch-card") as HTMLElement,
  btnHomeProfile: document.getElementById("btn-home-profile") as HTMLButtonElement,
  homeProfileLabel: document.getElementById("home-profile-label") as HTMLElement,
  btnHomeAtlas: document.getElementById("btn-home-atlas") as HTMLButtonElement,
  btnHomeOfflineTrigger: document.getElementById("btn-home-offline-trigger") as HTMLButtonElement,
  homeOfflineNote: document.getElementById("home-offline-note") as HTMLElement,
  modeButtons: document.querySelectorAll<HTMLButtonElement>('.mode-choice'),
  launchTitle: document.getElementById("launch-title") as HTMLElement,
  launchCopy: document.getElementById("launch-copy") as HTMLElement,
  agePickerLabel: document.getElementById("age-picker-label") as HTMLElement,
  btnStartCamera: document.getElementById("btn-start-camera") as HTMLButtonElement,
  btnStartCameraLabel: document.getElementById("btn-start-camera-label") as HTMLElement,
  btnStartSim: document.getElementById("btn-start-sim") as HTMLButtonElement,
  btnStartSimLabel: document.getElementById("btn-start-sim-label") as HTMLElement,
  settingsBackdrop: document.getElementById("settings-backdrop") as HTMLElement,
  settingsSheet: document.getElementById("settings-sheet") as HTMLElement,
  btnCloseSettings: document.getElementById("btn-close-settings") as HTMLButtonElement,
  settingsAgePills: document.querySelectorAll<HTMLButtonElement>("#settings-age-pills .age-pill"),
  btnToggleCorpus: document.getElementById("btn-toggle-corpus") as HTMLButtonElement,
  btnPrepareOffline: document.getElementById("btn-prepare-offline") as HTMLButtonElement,
  offlineStatus: document.getElementById("offline-status") as HTMLElement,
  abstentionPill: document.getElementById("abstention-pill") as HTMLElement,
  abstentionDetail: document.getElementById("abstention-detail") as HTMLElement,
  btnCloseAbstention: document.getElementById("btn-close-abstention") as HTMLButtonElement,
  stage2Sheet: document.getElementById("stage2-sheet") as HTMLElement,
  stage2Badge: document.getElementById("stage2-badge") as HTMLElement,
  stage2Heading: document.getElementById("stage2-heading") as HTMLElement,
  stage2List: document.getElementById("stage2-list") as HTMLElement,
  btnCloseStage2: document.getElementById("btn-close-stage2") as HTMLButtonElement,
  bottomDock: document.getElementById("bottom-dock") as HTMLElement,
  btnInspectReticle: document.getElementById("btn-inspect-reticle") as HTMLButtonElement,
  unlockToast: document.getElementById("unlock-toast") as HTMLButtonElement,
  unlockToastText: document.getElementById("unlock-toast-text") as HTMLElement,
  discoveryModal: document.getElementById("discovery-modal") as HTMLElement,
  discoveryModalObject: document.getElementById("discovery-modal-object") as HTMLElement,
  discoveryModalTitle: document.getElementById("discovery-modal-title") as HTMLElement,
  discoveryModalList: document.getElementById("discovery-modal-list") as HTMLElement,
  btnCloseDiscoveryModal: document.getElementById("btn-close-discovery-modal") as HTMLButtonElement,
  atlasMissionModal: document.getElementById("atlas-mission-modal") as HTMLElement,
  atlasMissionThumb: document.getElementById("atlas-mission-thumb") as HTMLImageElement,
  atlasMissionTitle: document.getElementById("atlas-mission-title") as HTMLElement,
  atlasMissionCopy: document.getElementById("atlas-mission-copy") as HTMLElement,
  btnCloseMissionModal: document.getElementById("btn-close-mission-modal") as HTMLButtonElement,
  btnMissionCamera: document.getElementById("btn-mission-camera") as HTMLButtonElement,
  btnMissionPeek: document.getElementById("btn-mission-peek") as HTMLButtonElement,
  sheetBackdrop: document.getElementById("sheet-backdrop") as HTMLElement,
  inspectorSheet: document.getElementById("inspector-sheet") as HTMLElement,
  sheetChrome: document.getElementById("sheet-chrome") as HTMLElement,
  sheetHandle: document.getElementById("sheet-handle") as HTMLElement,
  sheetScroll: document.getElementById("sheet-scroll") as HTMLElement,
  btnSheetBack: document.getElementById("btn-sheet-back") as HTMLButtonElement,
  sheetBackLabel: document.getElementById("sheet-back-label") as HTMLElement,
  sheetObjectPill: document.getElementById("sheet-object-pill") as HTMLElement,
  btnSheetProfile: document.getElementById("btn-sheet-profile") as HTMLButtonElement,
  sheetProfileLabel: document.getElementById("sheet-profile-label") as HTMLElement,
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
  btnMapProfile: document.getElementById("btn-map-profile") as HTMLButtonElement,
  mapProfileLabel: document.getElementById("map-profile-label") as HTMLElement,
  btnCloseMap: document.getElementById("btn-close-map") as HTMLButtonElement,
  mapSheetTitle: document.getElementById("map-sheet-title") as HTMLElement,
  mapSearchInput: document.getElementById("map-search-input") as HTMLInputElement,
  atlasPager: document.getElementById("atlas-pager") as HTMLElement,
  atlasPagerDots: document.getElementById("atlas-pager-dots") as HTMLElement,
  btnAtlasPrev: document.getElementById("btn-atlas-prev") as HTMLButtonElement,
  btnAtlasNext: document.getElementById("btn-atlas-next") as HTMLButtonElement,
  mapSheetBody: document.getElementById("map-sheet-body") as HTMLElement
};

const xrayRenderer = new XRayRenderer(el.xrayCanvas);

function syncBackgroundInert(): void {
  const modalOpen =
    !el.inspectorSheet.hidden ||
    !el.mapSheet.hidden ||
    !el.settingsSheet.hidden ||
    !el.discoveryModal.hidden ||
    !el.atlasMissionModal.hidden;
  el.viewfinder.inert = modalOpen;
}

function showUnlockToast(objId: string): void {
  const eligible = supportedObjectIds();
  const total = eligible.size || 37;
  const unlocked = discoveryProgress.discoveredObjectCount(eligible);
  el.unlockToastText.textContent = `Débloqué : ${objectLabel(objId)} (${unlocked}/${total})`;
  el.unlockToast.hidden = false;
  xraySound.playHotspotPop(0);
  if (unlockToastTimer !== null) window.clearTimeout(unlockToastTimer);
  unlockToastTimer = window.setTimeout(() => {
    el.unlockToast.hidden = true;
    unlockToastTimer = null;
  }, 3200);
}

function closeAtlasMissionModal(): void {
  el.atlasMissionModal.hidden = true;
  pendingMissionCluster = null;
  syncBackgroundInert();
}

function openAtlasMissionModal(cluster: AtlasObjectCluster): void {
  pendingMissionCluster = cluster;
  el.atlasMissionTitle.textContent = cluster.label;
  el.atlasMissionCopy.textContent =
    learningMode === "kid" || state.ageProfileIndex === 0
      ? "Trouve cet objet autour de toi avec la caméra pour l’ajouter à tes découvertes\u00A0!"
      : "Pointez cet objet avec la caméra pour l’ajouter à vos découvertes\u00A0!";
  if (cluster.thumb) {
    el.atlasMissionThumb.src = cluster.thumb;
    el.atlasMissionThumb.hidden = false;
  } else {
    el.atlasMissionThumb.hidden = true;
  }
  el.atlasMissionModal.hidden = false;
  syncBackgroundInert();
  pushNavHistory("mission");
}

function pushNavHistory(tag: string): void {
  try {
    window.history.pushState({ atlasNav: tag }, "");
  } catch {
    // Ignore restricted history contexts
  }
}

function syncSourcePopoverActive(): void {
  el.sourcePopover.querySelectorAll<HTMLButtonElement>("[data-source-action]").forEach((btn) => {
    const action = btn.dataset.sourceAction;
    btn.classList.toggle("is-active", action === state.feedMode);
  });
}

function toggleSourcePopover(force?: boolean): void {
  const nextOpen = force !== undefined ? force : el.sourcePopover.hidden;
  el.sourcePopover.hidden = !nextOpen;
  el.btnSourceSwitcher.setAttribute("aria-expanded", String(nextOpen));
  if (nextOpen) syncSourcePopoverActive();
}

function openSettings(focusOffline = false): void {
  toggleSourcePopover(false);
  el.settingsBackdrop.hidden = false;
  el.settingsSheet.hidden = false;
  syncBackgroundInert();
  pushNavHistory("settings");
  if (focusOffline) {
    requestAnimationFrame(() => el.btnPrepareOffline.focus({ preventScroll: true }));
  }
}

function closeSettings(): void {
  el.settingsBackdrop.hidden = true;
  el.settingsSheet.hidden = true;
  syncBackgroundInert();
}

function openAtlas(): void {
  toggleSourcePopover(false);
  closeSettings();
  renderMapSheet(el.mapSearchInput.value);
  el.mapSheet.hidden = false;
  el.mapSheetBody.scrollTop = state.atlasScrollTop;
  syncBackgroundInert();
  pushNavHistory("atlas");
}

function closeAtlas(): void {
  state.atlasScrollTop = el.mapSheetBody.scrollTop;
  el.mapSheet.hidden = true;
  if (state.feedMode === "idle") {
    el.launchCard.hidden = false;
    el.bottomDock.hidden = true;
  } else if (!state.inspecting) {
    el.bottomDock.hidden = false;
  }
  syncBackgroundInert();
}

function goHome(): void {
  if (state.inspecting) closeInspector("close");
  toggleSourcePopover(false);
  closeSettings();
  el.mapSheet.hidden = true;
  hideAbstention();
  hideStage2Sheet();
  stopFeed();
  state.feedMode = "idle";
  el.bottomDock.hidden = true;
  el.launchCard.hidden = false;
  setHudStatus(`Prêt · ${ageFilteredNodes(false).length} mécanismes`, "ready");
  syncBackgroundInert();
}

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

  const isYoungExplorer = state.ageProfileIndex === 0;
  const modeShort = learningMode === "duo" ? "Duo" : "Enfant";
  const profileChipText = `${modeShort} · ${profile.shortLabel}`;
  el.homeProfileLabel.textContent = profileChipText;
  el.hudProfileLabel.textContent = profileChipText;
  el.sheetProfileLabel.textContent = profile.shortLabel;
  el.mapProfileLabel.textContent = profile.shortLabel;

  el.modeButtons.forEach(b => {
    const selected = b.dataset.mode === learningMode;
    b.classList.toggle('is-selected', selected);
    b.setAttribute('aria-pressed', String(selected));
  });
  el.launchTitle.textContent = learningMode === "duo"
    ? "Les sciences autour de vous"
    : isYoungExplorer || state.ageProfileIndex === 1
      ? "Secrets des objets"
      : "Les sciences autour de toi";
  el.launchCopy.textContent = learningMode === 'duo'
    ? "Pointez un objet du quotidien pour découvrir ensemble comment il fonctionne."
    : "Pointe un objet autour de toi pour voir ce qui se cache dedans.";
  el.btnStartCameraLabel.textContent = "Explore le monde";
  el.btnStartSimLabel.textContent = isYoungExplorer ? "Essayer la démo" : "Scène démo";
  el.agePickerLabel.textContent = isYoungExplorer ? "Pour quel âge ?" : "Tranche d’âge";
  el.stage2Badge.textContent = isYoungExplorer ? "Objet à choisir" : "Objet à identifier";
  el.stage2Heading.textContent = isYoungExplorer ? "Quel objet vois-tu ?" : "Choisissez l’objet scanné";
  el.mapSheetTitle.textContent = "Mes découvertes";
  el.mapSearchInput.placeholder = isYoungExplorer
    ? "Air, eau, lumière, frigo…"
    : "Frigo, ciel, micro-ondes, paille…";

  const ageChoices = ["5–7", "8–10", "11–13", "13–18", "18+"];
  el.settingsAgePills.forEach((b) => {
    const idxVal = Number(b.dataset.ageIdx);
    const active = idxVal === state.ageProfileIndex;
    b.setAttribute("aria-pressed", String(active));
    b.classList.toggle("is-active", active);
    b.textContent = isYoungExplorer
      ? ageChoices[idxVal] ?? b.textContent
      : ["5–7", "8–10", "11–13", "Lycée", "Fac"][idxVal] ?? b.textContent;
  });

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
  stopXRayPhotoLoop();
  patchTracker.reset();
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
  const prevFeed = state.feedMode;
  const requestEpoch = state.feedEpoch;
  toggleSourcePopover(false);
  closeSettings();
  hideAbstention();
  hideStage2Sheet();
  setHudStatus("Démarrage caméra…", "loading");

  try {
    const stream = await requestRearCameraStream();
    if (requestEpoch !== state.feedEpoch) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    stopFeed();
    state.cameraStream = stream;
    state.feedMode = "camera";
    el.launchCard.hidden = true;
    el.bottomDock.hidden = false;
    await attachCameraStream(el.cameraVideo, stream);
    syncSourcePopoverActive();
    setHudStatus(vision.liveDetectionReady ? "IA prête" : "Caméra", "ready");
    if (prevFeed === "idle") pushNavHistory("viewfinder");

    vision.warmupStage1().catch((err) => {
      setHudStatus(`IA hors ligne (${String(err).slice(0, 22)})`, "idle");
    });

    scheduleFrameLoop();
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Accès caméra refusé";
    setHudStatus("Caméra indisponible", "idle");
    showAbstention(`${msg}. Utilisez « Photo » ou « Scène démo » pour explorer.`);
  }
}

function startSimulatedStream(): void {
  const prevFeed = state.feedMode;
  stopFeed();
  toggleSourcePopover(false);
  closeSettings();
  hideAbstention();
  hideStage2Sheet();
  state.feedMode = "sim";
  el.simCanvas.hidden = false;
  el.launchCard.hidden = true;
  el.bottomDock.hidden = false;
  syncSourcePopoverActive();
  setHudStatus("Scène démo", "ready");
  if (prevFeed === "idle") pushNavHistory("viewfinder");
  scheduleFrameLoop();
}

async function analyzeUploadedPhoto(file: File): Promise<void> {
  toggleSourcePopover(false);
  closeSettings();
  hideAbstention();

  // Validate and decode offscreen BEFORE touching any active camera/sim stream
  if (!file.type.startsWith('image/') || file.size > 30 * 1024 * 1024) {
    throw new Error('Choisissez une image de moins de 30 Mo.');
  }
  const url = URL.createObjectURL(file);
  try {
    const probe = new Image();
    await new Promise<void>((resolve, reject) => {
      probe.onload = () => resolve();
      probe.onerror = () => reject(new Error("Impossible de décoder l'image"));
      probe.src = url;
    });
    if (state.inspecting) closeInspector("close");
    const prevFeed = state.feedMode;
    stopFeed();
    hideStage2Sheet();
    const epoch = state.feedEpoch;

    await new Promise<void>((resolve, reject) => {
      el.capturedPhoto.onload = () => resolve();
      el.capturedPhoto.onerror = () => reject(new Error("Impossible d'afficher l'image"));
      el.capturedPhoto.src = url;
    });
    if (epoch !== state.feedEpoch) return;
    state.feedMode = "photo";
    el.capturedPhoto.hidden = false;
    el.launchCard.hidden = true;
    el.bottomDock.hidden = false;
    syncSourcePopoverActive();
    if (prevFeed === "idle") pushNavHistory("viewfinder");
  } finally {
    URL.revokeObjectURL(url);
    el.capturedPhoto.onload = null;
    el.capturedPhoto.onerror = null;
  }

  setHudStatus("Photo · analyse…", "loading");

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
    // Run slightly slower (120 ms MediaPipe / 550 ms pure-WASM CPU CLIP) to keep thermals cool
    const baseInterval = vision.stage1ClipFallback ? 550 : state.inspecting ? 160 : 120;
    const intervalMs = Math.max(baseInterval, (vision.lastLatencyMs ?? 0) * 2);

    if (state.feedMode === "sim") {
      const simViewRect = el.viewfinder.getBoundingClientRect();
      const simW = simViewRect.width || 390;
      const simH = simViewRect.height || 844;
      if (!state.inspecting || state.liveTrackAR) {
        renderSimulatedCameraFrame(el.simCanvas, nowMs, simW, simH);
      }
      if (activeDetection && nowMs - state.lastDetectTimeMs >= intervalMs) {
        state.lastDetectTimeMs = nowMs;
        const { detections, filteredByAgeCount } = sampleSimulatedDetections(
          nowMs,
          stage1ObjectsForCorpus(),
          currentAgeProfile().maxAge,
          simW,
          simH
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
    } else if (state.feedMode === "camera" && !document.hidden && el.mapSheet.hidden && el.settingsSheet.hidden) {
      if (
        vision.liveDetectionReady &&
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

    if (state.arActive && !el.arLayer.hidden && !document.hidden) {
      renderXRayFrame(nowMs);
    }

    state.rafId = requestAnimationFrame(tick);
  };
  state.rafId = requestAnimationFrame(tick);
}

/* ---------- Full-Screen Atelier Superhero X-Ray Vision ---------- */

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

function resolveXRaySceneKind(node: MechanismNode | null, exp: Experience | undefined): XRaySceneKind {
  if (!node || !exp) return "generic";
  if (exp.object === "refrigerator" && exp.mechanism_id === "vapor_compression_cycle") {
    return "refrigerator";
  }
  if (exp.object === "microwave_oven" && exp.mechanism_id === "dielectric_heating") {
    return "microwave";
  }
  if (exp.object === "pot_of_water" || exp.object === "tea_kettle") {
    return "pot_kettle";
  }
  if (exp.object === "toaster") {
    return "toaster";
  }
  if (exp.object === "radiator") {
    return "radiator";
  }
  if (exp.object === "glass_of_water" && exp.mechanism_id === "refraction_and_dispersion") {
    return "water_refraction";
  }
  if (exp.mechanism_id === "electromagnetic_induction") {
    return "magnet_induction";
  }
  if (exp.object === "sky") {
    return "sky_rayleigh";
  }
  if (exp.object === "metal_spoon" || exp.object === "cast_iron_pan") {
    return "spoon_conduction";
  }
  return "generic";
}

function resolveXRayBoostLabel(kind: XRaySceneKind): string {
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

function resolveXRayHotspots(node: MechanismNode | null, kind: XRaySceneKind): XRayHotspot[] {
  if (!node) return [];
  const callouts = lessonCallouts(node);
  const young = state.tierIndex <= 1;

  if (kind === "refrigerator") {
    // True thermodynamic cycle order: 1. Evaporator (inside) -> 2. Compressor (bottom pump) -> 3. Condenser (rear grille)
    const coords: Array<[number, number]> = [
      [0.48, 0.34],
      [0.70, 0.81],
      [0.86, 0.42]
    ];
    const defaults = young
      ? [
          "Prend la chaleur des aliments",
          "La pompe pousse la chaleur vers dehors",
          "Rejette la chaleur dans la pièce"
        ]
      : [
          "Évaporateur : le liquide devient gaz et prend la chaleur",
          "Compresseur : pompe qui serre le gaz pour le faire chauffer",
          "Condenseur : le gaz redevient liquide et libère la chaleur"
        ];
    return coords.map(([nx, ny], i) => ({
      index: i,
      nx,
      ny,
      label: callouts[i] ? resolveCalloutLabel(callouts[i], state.tierIndex) : defaults[i]
    }));
  }

  if (kind === "microwave") {
    const labels = young
      ? [
          "Envoie des micro-ondes invisibles",
          "Les molécules d’eau s’agitent très vite",
          "L’eau chauffe vite, l’assiette peut aussi chauffer !"
        ]
      : [
          "Le magnétron émet des ondes à 2,45 GHz",
          "Les dipôles d’eau oscillent et dissipent de l’énergie",
          "L’eau absorbe mieux l’énergie, puis chauffe le récipient"
        ];
    return [
      { index: 0, nx: 0.86, ny: 0.46, label: labels[0] },
      { index: 1, nx: 0.50, ny: 0.52, label: labels[1] },
      { index: 2, nx: 0.50, ny: 0.78, label: labels[2] }
    ];
  }

  if (kind === "pot_kettle") {
    const labels = young
      ? [
          "Le feu chauffe le fond de la casserole",
          "L’eau chaude monte, l’eau froide redescend",
          "Les bulles de vapeur montent et s’échappent"
        ]
      : [
          "La plaque chauffe le fond par conduction",
          "L’eau chaude moins dense monte : c’est la convection",
          "À 100 °C, l’eau bout et devient gaz (vapeur)"
        ];
    return [
      { index: 0, nx: 0.50, ny: 0.87, label: labels[0] },
      { index: 1, nx: 0.27, ny: 0.54, label: labels[1] },
      { index: 2, nx: 0.52, ny: 0.20, label: labels[2] }
    ];
  }

  if (kind === "toaster") {
    const labels = young
      ? [
          "Les fils rouges deviennent brûlants",
          "Des rayons de chaleur traversent l’air jusqu’au pain",
          "La surface du pain dore et devient croustillante"
        ]
      : [
          "Le courant chauffe les fils résistifs par effet Joule",
          "Le rayonnement infrarouge voyage dans l’air sans contact",
          "L’infrarouge chauffe la surface du pain et la fait dorer"
        ];
    return [
      { index: 0, nx: 0.16, ny: 0.48, label: labels[0] },
      { index: 1, nx: 0.31, ny: 0.34, label: labels[1] },
      { index: 2, nx: 0.50, ny: 0.56, label: labels[2] }
    ];
  }

  if (kind === "radiator") {
    const labels = young
      ? [
          "Le radiateur réchauffe l’air qui le touche",
          "L’air chaud, plus léger, monte vers le plafond",
          "L’air frais arrive par le bas pour être réchauffé"
        ]
      : [
          "Les ailettes chaudes chauffent l’air à leur contact",
          "L’air dilaté, moins dense, s’élève par convection",
          "L’air plus frais est aspiré en bas et boucle le courant"
        ];
    return [
      { index: 0, nx: 0.50, ny: 0.64, label: labels[0] },
      { index: 1, nx: 0.50, ny: 0.24, label: labels[1] },
      { index: 2, nx: 0.24, ny: 0.89, label: labels[2] }
    ];
  }

  if (kind === "water_refraction") {
    const labels = young
      ? [
          "À la surface de l’eau, la lumière change de vitesse",
          "Le rayon lumineux se plie en sortant de l’eau",
          "Nos yeux voient la paille déplacée comme si elle était cassée"
        ]
      : [
          "Surface eau-air : la lumière change de milieu et de vitesse",
          "Le rayon se réfracte en s’éloignant de la normale",
          "L’œil prolonge le rayon droit : image apparente décalée"
        ];
    return [
      { index: 0, nx: 0.55, ny: 0.45, label: labels[0] },
      { index: 1, nx: 0.71, ny: 0.29, label: labels[1] },
      { index: 2, nx: 0.42, ny: 0.63, label: labels[2] }
    ];
  }

  if (kind === "magnet_induction") {
    const labels = young
      ? [
          "La bobine crée un champ magnétique qui change vite",
          "Des boucles magnétiques invisibles traversent le verre",
          "Elles font tourner des courants qui chauffent le métal"
        ]
      : [
          "La bobine parcourue par un courant alternatif crée un champ variable",
          "Les lignes de champ magnétique forment des boucles fermées",
          "Des courants induits circulent dans le métal et le chauffent"
        ];
    return [
      { index: 0, nx: 0.50, ny: 0.80, label: labels[0] },
      { index: 1, nx: 0.23, ny: 0.53, label: labels[1] },
      { index: 2, nx: 0.50, ny: 0.27, label: labels[2] }
    ];
  }

  if (kind === "sky_rayleigh") {
    const labels = young
      ? [
          "La lumière blanche du Soleil contient toutes les couleurs",
          "L’air renvoie surtout le bleu dans tout le ciel",
          "Au coucher, le rouge traverse tout l’air jusqu’à nos yeux"
        ]
      : [
          "La lumière solaire mêle ondes bleues courtes et rouges longues",
          "Les molécules d’air diffusent bien plus le bleu (Rayleigh)",
          "En traversant plus d’air le soir, seul le rouge-orangé reste"
        ];
    return [
      { index: 0, nx: 0.23, ny: 0.34, label: labels[0] },
      { index: 1, nx: 0.52, ny: 0.46, label: labels[1] },
      { index: 2, nx: 0.80, ny: 0.58, label: labels[2] }
    ];
  }

  if (kind === "spoon_conduction") {
    const labels = young
      ? [
          "Côté chaud : les petits grains de métal vibrent très vite",
          "La chaleur passe de proche en proche le long du métal",
          "Le manche se réchauffe jusqu’au bout"
        ]
      : [
          "Extrémité chaude : forte agitation des atomes du métal",
          "Les électrons libres transportent vite l’énergie thermique",
          "Le flux de chaleur atteint le manche par conduction"
        ];
    return [
      { index: 0, nx: 0.18, ny: 0.50, label: labels[0] },
      { index: 1, nx: 0.50, ny: 0.50, label: labels[1] },
      { index: 2, nx: 0.82, ny: 0.50, label: labels[2] }
    ];
  }

  return callouts.map((c, i) => ({
    index: i,
    nx: c.position[0],
    ny: c.position[1],
    label: resolveCalloutLabel(c, state.tierIndex)
  }));
}

function sampleLiveLuma(): ReturnType<HybridPatchTracker["sampleSource"]> {
  const viewRect = el.viewfinder.getBoundingClientRect();
  const viewW = viewRect.width || 390;
  const viewH = viewRect.height || 844;
  if (state.feedMode === "camera" && el.cameraVideo.readyState >= 2) {
    return patchTracker.sampleSource(el.cameraVideo, viewW, viewH);
  }
  if (state.feedMode === "sim") {
    return patchTracker.sampleSource(el.simCanvas, viewW, viewH);
  }
  return null;
}

function bindGyroscopeOnce(): void {
  if (state.xrayGyroBound || typeof window === "undefined" || !("DeviceOrientationEvent" in window)) return;
  const attach = () => {
    if (state.xrayGyroBound) return;
    state.xrayGyroBound = true;
    window.addEventListener("deviceorientation", (ev) => {
      if (!state.arActive) return;
      const beta = typeof ev.beta === "number" ? ev.beta : null;
      const gamma = typeof ev.gamma === "number" ? ev.gamma : null;
      if (beta === null || gamma === null) return;
      if (state.xrayGyroLastBeta !== null && state.xrayGyroLastGamma !== null) {
        const dGamma = Math.max(-8, Math.min(8, gamma - state.xrayGyroLastGamma));
        const dBeta = Math.max(-8, Math.min(8, beta - state.xrayGyroLastBeta));
        // Compensate angular phone turn in normalized viewport space (~60 deg horizontal FOV)
        state.xrayGyroDeltaX += (-dGamma / 60) * 0.45;
        state.xrayGyroDeltaY += (dBeta / 80) * 0.45;
      }
      state.xrayGyroLastBeta = beta;
      state.xrayGyroLastGamma = gamma;
      state.xrayTiltX = Math.max(-1, Math.min(1, gamma / 32));
      state.xrayTiltY = Math.max(-1, Math.min(1, (beta - 45) / 32));
    });
  };
  const maybeReq = (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }).requestPermission;
  if (typeof maybeReq === "function") {
    maybeReq().then((res) => {
      if (res === "granted") attach();
    }).catch(() => {});
  } else {
    attach();
  }
}

function stopXRayPhotoLoop(): void {
  if (state.xrayPhotoRafId !== null) {
    cancelAnimationFrame(state.xrayPhotoRafId);
    state.xrayPhotoRafId = null;
  }
}

function ensureXRayPhotoLoop(): void {
  if (state.feedMode !== "photo" || state.xrayPhotoRafId !== null) return;
  const step = (nowMs: number) => {
    if (!state.arActive || state.feedMode !== "photo") {
      state.xrayPhotoRafId = null;
      return;
    }
    renderXRayFrame(nowMs);
    state.xrayPhotoRafId = requestAnimationFrame(step);
  };
  state.xrayPhotoRafId = requestAnimationFrame(step);
}

function renderXRayFrame(nowMs: number): void {
  if (!state.arActive || !state.lockedBox || !state.selectedMechanismId) return;
  const node = corpusNodesMap().get(state.selectedMechanismId) ?? null;
  const exp = selectedExperience();
  const kind = resolveXRaySceneKind(node, exp);
  const hotspots = resolveXRayHotspots(node, kind);

  // Smoothly decay interactive turbo boost (~4 seconds of playful energy per tap)
  if (state.xrayBoost > 0) {
    state.xrayBoost = Math.max(0, state.xrayBoost - 0.0065);
  }

  // Advance 60 FPS patch optical flow + gyro delta between 6 Hz COCO detector updates
  if (state.feedMode === "camera" || state.feedMode === "sim") {
    const luma = sampleLiveLuma();
    const tracked = patchTracker.step(luma, state.xrayGyroDeltaX, state.xrayGyroDeltaY);
    state.xrayGyroDeltaX = 0;
    state.xrayGyroDeltaY = 0;
    if (tracked) {
      state.lockedBox = tracked;
    }
  }

  // Smart look-away detection on live camera: allow a brief wiggle grace, then gracefully dissolve!
  if (state.feedMode === "camera" && state.liveTrackAR && state.lastLockedSeenMs !== null) {
    const missedMs = nowMs - state.lastLockedSeenMs;
    const cx = state.lockedBox.x + state.lockedBox.w * 0.5;
    const cy = state.lockedBox.y + state.lockedBox.h * 0.5;
    const driftedOut = cx < 0.04 || cx > 0.96 || cy < 0.04 || cy > 0.96;
    const fastLookAway = missedMs > 480 && (patchTracker.confidence < 0.48 || driftedOut);
    const hardTimeout = missedMs > 1450;

    if (fastLookAway || hardTimeout) {
      if (!state.xrayDissolving) {
        state.xrayDissolving = true;
        xraySound.playDeactivate();
      }
      state.xrayFadeAlpha = Math.max(0, state.xrayFadeAlpha - 0.048);
      if (state.xrayFadeAlpha <= 0.02) {
        state.xrayDissolving = false;
        state.xrayFadeAlpha = 1;
        state.targetInFrame = false;
        if (state.xrayEntryOrigin === "direct") {
          closeInspector();
        } else {
          state.arActive = false;
          el.arLayer.hidden = true;
          el.viewfinder.dataset.xrayActive = "false";
          el.inspectorSheet.hidden = false;
          el.inspectorSheet.dataset.arActive = "false";
          syncARLayer(node);
        }
        return;
      }
    } else if (state.xrayFadeAlpha < 1) {
      state.xrayDissolving = false;
      state.xrayFadeAlpha = Math.min(1, state.xrayFadeAlpha + 0.12);
    }
  } else {
    state.xrayDissolving = false;
    state.xrayFadeAlpha = 1;
  }

  const viewRect = el.viewfinder.getBoundingClientRect();
  const viewW = viewRect.width || 390;
  const viewH = viewRect.height || 844;
  xrayRenderer.resize(viewW, viewH);

  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  xrayRenderer.render(
    {
      kind,
      box: state.lockedBox,
      peel: state.xrayPeel,
      boost: state.xrayBoost,
      activeHotspot: hotspots.length > 0 ? Math.min(state.activePinIndex, hotspots.length - 1) : -1,
      hotspots,
      tiltX: state.xrayTiltX,
      tiltY: state.xrayTiltY,
      pointerX: state.xrayPointerX,
      pointerY: state.xrayPointerY,
      pointerActive: state.xrayPointerActive,
      fallbackImg: el.cardSvgImg,
      fadeAlpha: state.xrayFadeAlpha,
      reducedMotion
    },
    nowMs
  );
}

function syncXRayCaption(node: MechanismNode | null): void {
  const exp = selectedExperience();
  const kind = resolveXRaySceneKind(node, exp);
  const hotspots = resolveXRayHotspots(node, kind);
  if (!state.arActive || hotspots.length === 0) {
    el.arFocusCaption.hidden = true;
    return;
  }
  const idx = ((state.activePinIndex % hotspots.length) + hotspots.length) % hotspots.length;
  state.activePinIndex = idx;
  el.captionNum.textContent = String(idx + 1);
  el.captionText.innerHTML = formatScienceText(hotspots[idx].label);
  el.arFocusCaption.hidden = false;
}

function syncARLayer(node: MechanismNode | null): void {
  const exp = selectedExperience();
  const illustration = node ? resolveARIllustration(node) : null;
  const kind = resolveXRaySceneKind(node, exp);
  const hasOverlay = Boolean(illustration) || kind !== "generic";
  const canProjectOnCamera = state.targetInFrame && state.lockedBox !== null;

  if (state.arActive && (!node || !hasOverlay || !canProjectOnCamera)) {
    state.arActive = false;
  }

  const isArShowing = Boolean(node && hasOverlay && state.arActive && canProjectOnCamera);
  el.inspectorSheet.dataset.arActive = String(isArShowing);
  el.inspectorSheet.setAttribute("aria-modal", String(!isArShowing));
  el.viewfinder.dataset.xrayActive = String(isArShowing);

  if (isArShowing && node) {
    const objId = state.lockedObjectId ?? state.selectedTrigger?.object ?? null;
    el.xrayObjectLabel.textContent = objId ? objectLabel(objId) : node.title;
    const isHero = kind !== "generic";
    el.btnXrayBoost.hidden = !isHero;
    el.xrayBoostLabel.textContent = resolveXRayBoostLabel(kind);
    el.btnXrayFiche.hidden = state.xrayEntryOrigin === "sheet";
    el.arLayer.hidden = false;
    el.sheetBackdrop.hidden = true;
    el.inspectorSheet.hidden = true;
    syncBackgroundInert();
    syncXRayCaption(node);
    renderXRayFrame(performance.now());
    ensureXRayPhotoLoop();
  } else {
    el.arLayer.hidden = true;
    el.arFocusCaption.hidden = true;
    stopXRayPhotoLoop();
    if (state.inspecting && el.inspectorSheet.hidden) {
      el.sheetBackdrop.hidden = false;
      el.inspectorSheet.hidden = false;
      syncBackgroundInert();
    }
  }

  if (!node || !hasOverlay) {
    el.btnFooterAr.hidden = true;
    el.cardDiagramBox.hidden = true;
    return;
  }

  const arLabel = "Rayons X";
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
    const luma = state.arActive ? sampleLiveLuma() : null;
    patchTracker.fuseDetectorBox(match.box, nowMs, luma ?? undefined);
    state.lockedBox = patchTracker.currentBox ?? match.box;
    state.lastLockedSeenMs = nowMs;
    state.targetInFrame = true;
    state.xrayDissolving = false;
  } else if (!state.arActive) {
    // When on the card sheet, keep brief 1.8s hysteresis for the "Rayons X" button availability
    state.targetInFrame = isLiveARTargetVisible(state.lastLockedSeenMs, nowMs, 1800);
  }
  const node = state.selectedMechanismId
    ? corpusNodesMap().get(state.selectedMechanismId) ?? null
    : null;
  if (!state.arActive || match) syncARLayer(node);
}

/* ---------- Anchor Dots & Tap-to-Inspect ---------- */

function renderTracks(): void {
  if (state.inspecting) {
    el.anchorLayer.innerHTML = "";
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
    const tagW = Math.min(126, Math.max(72, dotLabel.length * 7.6 + 24));
    const tagH = dotLabel.length > 13 ? 46 : 34;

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
        const dotBox = { x1: ox - 26, y1: oy - 26, x2: ox + 26, y2: oy + 26 };
        if (overlaps(cand, dotBox)) penalty += 70;
      }
      for (const prev of placedTags) {
        if (overlaps(cand, prev)) penalty += 60;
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
    placedTags.push({ x1: best.x1 - 8, y1: best.y1 - 8, x2: best.x2 + 8, y2: best.y2 + 8 });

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
  toggleSourcePopover(false);
  closeSettings();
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
  toggleSourcePopover(false);
  closeSettings();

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
  syncBackgroundInert();
}

function openDiscoveryModal(
  objectId: string,
  candidates: Stage2StateCandidate[],
  anchorBox: NormalizedBox | null,
  lockedObjectId: string | null,
  currentState?: string | null,
  returnToOverride?: CardReturnTarget
): void {
  hideAbstention();
  hideStage2Sheet();
  toggleSourcePopover(false);
  closeSettings();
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
    const activityKind = learningMode === "duo" && exp?.flow.follow_up ? ACTIVITY_KIND_LABELS[exp.flow.follow_up.kind] : null;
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
      const preserveReturn: CardReturnTarget = returnToOverride ?? (state.inspecting ? state.cardReturnTo : "viewfinder");
      if (preserveReturn === "atlas") {
        el.mapSheet.hidden = true;
      }
      openInspector(
        chosen.mechanism_id,
        { object: objectId, state: chosen.state, visual_cue: chosen.visual_cue },
        anchorBox,
        lockedObjectId,
        !state.inspecting && preserveReturn === "viewfinder",
        preserveReturn
      );
    });
  });

  el.discoveryModal.hidden = false;
  syncBackgroundInert();
  pushNavHistory("discovery");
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
    state.lockedObjectId,
    false,
    state.cardReturnTo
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
  lockedObjectId: string | null = null,
  allowDirectXRay = true,
  returnTo: CardReturnTarget = "viewfinder"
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
  state.cardReturnTo = returnTo;
  state.activePinIndex = 0;
  stopNarrationUI();
  stopPinLoop();
  state.lockedObjectId = lockedObjectId;
  state.lockedBox = anchorBox;
  state.lastLockedSeenMs = anchorBox ? performance.now() : null;
  state.targetInFrame = anchorBox !== null;
  // Live-track COCO/Sky objects via Stage 1; hybrid patch optical flow keeps X-Ray smooth at 60 FPS
  state.liveTrackAR =
    state.lockedTrackId !== null && canLiveTrackObject(lockedObjectId) &&
    (state.feedMode === "camera" || state.feedMode === "sim");

  if (anchorBox) {
    const initialLuma = sampleLiveLuma();
    patchTracker.lock(anchorBox, performance.now(), initialLuma ?? undefined);
    xrayRenderer.resetSmoothing();
  } else {
    patchTracker.reset();
  }

  // Young autonomous kids (5–7 & 8–10 in Enfant mode) tapping a live object launch STRAIGHT into Full-Screen X-Ray!
  const directXRay =
    allowDirectXRay &&
    returnTo === "viewfinder" &&
    isYoungAutonomousKid(learningMode, state.tierIndex) &&
    anchorBox !== null &&
    (state.feedMode === "camera" || state.feedMode === "sim");

  state.arActive = directXRay;
  state.xrayEntryOrigin = directXRay ? "direct" : "sheet";
  if (directXRay) {
    state.cardReturnTo = "xray";
  }
  state.xrayPeel = 0.9;
  state.xrayBoost = 0;
  state.xrayFadeAlpha = 1;
  state.xrayDissolving = false;
  el.xrayPeelSlider.value = "90";

  if (!state.liveTrackAR && !directXRay && state.feedMode === "camera" && !el.cameraVideo.paused) {
    el.cameraVideo.pause();
    setHudStatus("Image figée", "paused");
  } else if (directXRay) {
    setHudStatus("Rayons X", "ready");
  }

  hideAbstention();
  hideStage2Sheet();
  toggleSourcePopover(false);
  closeSettings();
  el.discoveryModal.hidden = true;
  el.bottomDock.hidden = true;
  renderTracks();

  const objId = lockedObjectId ?? trigger?.object ?? node.observables[0]?.object ?? null;
  const shouldRecordDiscovery = returnTo === "atlas" || state.feedMode !== "sim";
  if (shouldRecordDiscovery) {
    const unlock = discoveryProgress.recordDiscovery(objId, requested.id);
    if (unlock.isNewObject && objId && returnTo !== "atlas") {
      showUnlockToast(objId);
    }
  }
  state.cardObjectId = objId;
  state.cardSiblings = objId ? getStatesForObject(objId, true) : [];
  state.cardSiblingIndex = Math.max(
    0,
    state.cardSiblings.findIndex(e => e.mechanism_id === mechanismId && e.state === trigger?.state)
  );
  el.sheetObjectPill.textContent = objId ? objectLabel(objId) : node.title;
  el.btnSheetBack.hidden = state.cardReturnTo === "viewfinder";
  el.sheetBackLabel.textContent = state.cardReturnTo === "atlas" ? "Découvertes" : "Rayons X";
  el.inspectorSheet.dataset.from = returnTo === "atlas" ? "atlas" : state.feedMode;

  lessonReader.open(requested, node, state.tierIndex, state.cardSiblings.length);

  el.sheetBackdrop.hidden = directXRay;
  el.inspectorSheet.hidden = directXRay;
  el.inspectorSheet.dataset.snap = "peek";
  el.inspectorSheet.dataset.arActive = String(directXRay);
  el.sheetScroll.scrollTop = 0;
  syncBackgroundInert();
  pushNavHistory(directXRay ? "xray" : "card");

  if (directXRay) {
    xraySound.playActivate();
    bindGyroscopeOnce();
  }

  renderAROverlay(node);
  requestAnimationFrame(syncSheetScrollFade);
}

function closeInspector(mode: "back" | "close" = "close"): void {
  const returnTarget = state.cardReturnTo;
  stopNarrationUI();
  stopPinLoop();
  stopXRayPhotoLoop();
  patchTracker.reset();
  el.discoveryModal.hidden = true;
  el.sheetBackdrop.hidden = true;
  el.inspectorSheet.hidden = true;
  el.inspectorSheet.dataset.snap = "closed";
  el.inspectorSheet.dataset.arActive = "false";
  el.arLayer.hidden = true;
  el.viewfinder.dataset.xrayActive = "false";
  state.selectedMechanismId = null;
  state.inspecting = false;
  state.arActive = false;
  state.cardReturnTo = "viewfinder";
  state.xrayBoost = 0;
  state.xrayPointerActive = false;
  state.targetInFrame = false;
  state.lastLockedSeenMs = null;
  state.lockedObjectId = null;
  state.lockedBox = null;

  if (returnTarget === "atlas") {
    renderMapSheet(el.mapSearchInput.value);
    el.mapSheet.hidden = false;
    el.mapSheetBody.scrollTop = state.atlasScrollTop;
    syncBackgroundInert();
    renderTracks();
    return;
  }

  if (state.feedMode === "camera") {
    el.cameraVideo.play().catch(() => {});
    setHudStatus("Caméra", "ready");
  } else if (state.feedMode === "sim") {
    setHudStatus("Scène démo", "ready");
  }

  if (state.feedMode === "idle") {
    el.launchCard.hidden = false;
    el.bottomDock.hidden = true;
  } else {
    el.bottomDock.hidden = false;
  }
  syncBackgroundInert();
  renderTracks();
  void mode;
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

  if (!narrator.canSpeak(text)) {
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
  const exp = selectedExperience();
  const kind = resolveXRaySceneKind(node, exp);
  const initialCount = Math.max(lessonCallouts(node).length, resolveXRayHotspots(node, kind).length);
  if (initialCount <= 1) return;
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
    const latestExp = selectedExperience();
    const latestKind = resolveXRaySceneKind(node, latestExp);
    const count = state.arActive
      ? resolveXRayHotspots(node, latestKind).length
      : lessonCallouts(node).length;
    if (count <= 1) return;
    state.activePinIndex = (state.activePinIndex + 1) % count;
    if (state.arActive) {
      syncXRayCaption(node);
    } else {
      renderARPins(node);
    }
  }, 3600);
}

function renderAROverlay(node: MechanismNode): void {
  stopPinLoop();
  const src = resolveARIllustration(node);
  if (!src) {
    el.cardDiagramBox.hidden = true;
    syncARLayer(node);
    return;
  }
  el.cardSvgImg.hidden = false;
  el.diagramError.hidden = true;
  const trigger = state.selectedTrigger;
  el.cardSvgImg.src = src;
  el.cardSvgImg.alt = trigger
    ? `Schéma animé : ${objectLabel(trigger.object)}, ${stateLabel(trigger.state)}`
    : `Schéma animé : ${node.title}`;
  el.cardDiagramBox.hidden = false;
  syncARLayer(node);
  renderARPins(node);
  startPinLoop(node);
}

function focusAndSpeakPin(node: MechanismNode, idx: number, speak = true, focusedContainer?: HTMLElement): void {
  stopPinLoop();
  const exp = selectedExperience();
  const kind = resolveXRaySceneKind(node, exp);
  const hotspots = state.arActive ? resolveXRayHotspots(node, kind) : [];
  const callouts = lessonCallouts(node);
  const count = state.arActive ? hotspots.length : callouts.length;
  if (count === 0) return;

  const wrapped = ((idx % count) + count) % count;
  state.activePinIndex = wrapped;
  if (state.arActive) {
    syncXRayCaption(node);
  } else {
    renderARPins(node);
  }
  if (focusedContainer) {
    focusedContainer.querySelector<HTMLButtonElement>(`.ar-pin[data-pin-idx="${wrapped}"] .ar-pin-btn`)?.focus({ preventScroll: true });
  }
  if (speak) {
    stopNarrationUI();
    const label = state.arActive
      ? hotspots[wrapped].label
      : resolveCalloutLabel(callouts[wrapped], state.tierIndex);
    const rate = state.tierIndex === 0 ? 0.88 : state.tierIndex === 1 ? 0.94 : 0.98;
    el.audioStatus.textContent = `Étape ${wrapped + 1} sur ${count}`;
    el.audioStatus.hidden = state.arActive;
    narrator.speakSingle(label, {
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
  el.cardPinsLayer.innerHTML = "";
  const callouts = lessonCallouts(node);
  const hasPins = Boolean(node.ar_overlay && callouts.length);
  el.cardCaptionBar.hidden = !hasPins;
  if (!hasPins) {
    el.cardCaptionText.textContent = '';
  } else {
    if (state.activePinIndex >= callouts.length) {
      state.activePinIndex = 0;
    }
    const activeLabel = resolveCalloutLabel(callouts[state.activePinIndex], state.tierIndex);
    const formattedLabel = formatScienceText(activeLabel);
    el.cardCaptionNum.textContent = String(state.activePinIndex + 1);
    el.cardCaptionText.innerHTML = formattedLabel;
    populatePinLayer(el.cardPinsLayer, node);
  }
  syncXRayCaption(node);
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

const ACTIVITY_KIND_LABELS: Record<string, string> = {
  observation: "Atelier à deux",
  experiment: "Atelier à deux",
  model: "Atelier à deux"
};

function syncCarouselPagerDots(activeDomain: string): void {
  el.atlasPagerDots.querySelectorAll<HTMLButtonElement>(".atlas-pager-dot").forEach((btn) => {
    const active = btn.dataset.domain === activeDomain;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
}

function openAtlasCluster(cluster: AtlasObjectCluster): void {
  const nodesMap = corpusNodesMap();
  state.atlasScrollTop = el.mapSheetBody.scrollTop;
  state.lockedTrackId = null;
  if (cluster.experiences.length > 1 && shouldShowDiscoveryModalFirst(learningMode, state.ageProfileIndex)) {
    const candidates: Stage2StateCandidate[] = cluster.experiences.map((exp) => ({
      state: exp.state,
      visual_cue: "",
      clip_prompt: "",
      mechanism_id: exp.mechanism_id,
      mechanism_title: nodesMap.get(exp.mechanism_id)?.title ?? exp.title,
      min_age: exp.min_age,
      status: nodesMap.get(exp.mechanism_id)?.audit.status ?? "ai_draft"
    }));
    openDiscoveryModal(cluster.objectId, candidates, null, null, null, "atlas");
    return;
  }
  const chosen = cluster.experiences[0];
  el.mapSheet.hidden = true;
  openInspector(chosen.mechanism_id, { object: chosen.object, state: chosen.state, visual_cue: "" }, null, null, false, "atlas");
}

function renderMapSheet(filter = ""): void {
  const nodesMap = corpusNodesMap();
  const aliases = new Map(state.stage1Objects.map(o => [o.object, [...o.synonyms, o.display_name, ...(state.fr?.object_aliases?.[o.object] ?? [])]]));
  const searched = searchExperiences(eligibleExperiences(false), filter, state.fr?.objects ?? {}, aliases, nodesMap);
  const isSearching = filter.trim().length > 0;

  const uniqueObjects = new Set(searched.map(e => e.object));
  const unlockedCount = discoveryProgress.discoveredObjectCount(uniqueObjects);
  el.mapSheetBody.dataset.view = isSearching ? "list" : "map";
  el.mapSheetSubtitle.textContent = isSearching
    ? `${searched.length} résultat${searched.length > 1 ? "s" : ""} · ${currentAgeProfile().label}`
    : `${unlockedCount} / ${uniqueObjects.size} débloqués · ${currentAgeProfile().label}`;

  if (!isSearching) {
    atlasCarouselHandle = renderAtlasGraphMap(el.mapSheetBody, searched, nodesMap, {
      domainNames: state.fr?.domains ?? {},
      objectLabel,
      learningMode,
      activeDomain: state.atlasCarouselDomain,
      isObjectDiscovered: (objId) => discoveryProgress.isObjectDiscovered(objId),
      onActiveDomainChange: (domain) => {
        state.atlasCarouselDomain = domain;
        syncCarouselPagerDots(domain);
      },
      onSelectObject: (cluster) => {
        if (!cluster.unlocked) {
          openAtlasMissionModal(cluster);
          return;
        }
        openAtlasCluster(cluster);
      }
    });

    const domains = atlasCarouselHandle.domains;
    if (domains.length > 0 && !domains.includes(state.atlasCarouselDomain)) {
      state.atlasCarouselDomain = domains[0];
    }
    el.atlasPager.hidden = domains.length <= 1;
    el.atlasPagerDots.innerHTML = domains
      .map((d) => {
        const label = state.fr?.domains[d] ?? prettySnake(d);
        const active = d === state.atlasCarouselDomain;
        return `<button type="button" class="atlas-pager-dot${active ? " is-active" : ""}" data-domain="${escapeHtml(d)}" aria-label="${escapeHtml(label)}" aria-pressed="${active ? "true" : "false"}"></button>`;
      })
      .join("");

    el.atlasPagerDots.querySelectorAll<HTMLButtonElement>(".atlas-pager-dot").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.domain;
        if (!target) return;
        state.atlasCarouselDomain = target;
        syncCarouselPagerDots(target);
        atlasCarouselHandle?.scrollToDomain(target, true);
      });
    });
    return;
  }

  atlasCarouselHandle = null;
  el.atlasPager.hidden = true;

  el.mapSheetBody.innerHTML = searched.length ? searched.map(e => {
    const domain = nodesMap.get(e.mechanism_id)?.domain ?? "other";
    const domainName = state.fr?.domains[domain] ?? prettySnake(domain);
    const activityKind = learningMode === "duo" && e.flow.follow_up ? ACTIVITY_KIND_LABELS[e.flow.follow_up.kind] : null;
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
    const e = searched.find(item => item.id === button.dataset.experience)!;
    state.atlasScrollTop = el.mapSheetBody.scrollTop;
    el.mapSheet.hidden = true;
    state.lockedTrackId = null;
    openInspector(e.mechanism_id, { object: e.object, state: e.state, visual_cue: '' }, null, null, false, "atlas");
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
  el.btnPrepareOffline.onclick = () => {
    void prepareOffline(el.offlineStatus, el.btnPrepareOffline).then(() => {
      if (el.offlineStatus.textContent?.includes("prêts hors ligne")) {
        el.homeOfflineNote.textContent = "100 % sur votre appareil · Prêt hors ligne ✓";
      }
    });
  };
  el.btnHomeOfflineTrigger.addEventListener("click", () => openSettings(true));
  el.cardSvgImg.onload = () => {
    if (el.cardSvgImg.naturalWidth && el.cardSvgImg.naturalHeight) el.cardSvgImg.parentElement!.style.aspectRatio = `${el.cardSvgImg.naturalWidth}/${el.cardSvgImg.naturalHeight}`;
  };
  el.cardSvgImg.onerror = () => {
    el.cardSvgImg.hidden = true;
    el.cardPinsLayer.replaceChildren();
    el.arLayer.hidden = true; state.arActive = false;
    el.diagramError.hidden = false;
    el.inspectorSheet.dataset.arActive = 'false';
    el.sheetBackdrop.hidden = false;
    el.inspectorSheet.hidden = false;
    syncBackgroundInert();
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

  const openLessonCardFromXRay = () => {
    stopNarrationUI();
    state.arActive = false;
    el.arLayer.hidden = true;
    el.viewfinder.dataset.xrayActive = "false";
    el.sheetBackdrop.hidden = false;
    el.inspectorSheet.hidden = false;
    el.inspectorSheet.dataset.arActive = "false";
    syncBackgroundInert();
    setSheetSnap("peek");
    const node = state.selectedMechanismId ? corpusNodesMap().get(state.selectedMechanismId) ?? null : null;
    syncARLayer(node);
    requestAnimationFrame(syncSheetScrollFade);
  };

  const closeXRayOverlay = () => {
    if (state.xrayEntryOrigin === "direct") {
      closeInspector("close");
    } else {
      openLessonCardFromXRay();
    }
  };

  manageOverlayFocus([
    { element: el.mapSheet, close: closeAtlas },
    { element: el.inspectorSheet, close: () => closeInspector("close") },
    { element: el.arLayer, close: closeXRayOverlay },
    { element: el.sourcePopover, close: () => toggleSourcePopover(false) },
    { element: el.stage2Sheet, close: hideStage2Sheet },
    { element: el.discoveryModal, close: closeDiscoveryModal },
    { element: el.atlasMissionModal, close: closeAtlasMissionModal },
    { element: el.settingsSheet, close: closeSettings }
  ]);

  el.modeButtons.forEach(button => button.addEventListener('click', () => {
    learningMode = button.dataset.mode === 'kid' ? 'kid' : 'duo';
    try {
      localStorage.setItem(MODE_STORAGE_KEY, learningMode);
    } catch {
      // Ignore private mode storage errors
    }
    lessonReader.setMode(learningMode);
    applyAgeProfile(state.ageProfileIndex, state.inspecting);
  }));
  lessonReader.setMode(learningMode);

  // Unified Profile & Settings Sheet triggers (Home, Viewfinder HUD, Lesson Sheet, Atlas)
  el.btnHomeProfile.addEventListener("click", () => openSettings(false));
  el.btnHudProfile.addEventListener("click", () => openSettings(false));
  el.btnSheetProfile.addEventListener("click", () => openSettings(false));
  el.btnMapProfile.addEventListener("click", () => openSettings(false));
  el.btnCloseSettings.addEventListener("click", closeSettings);
  el.settingsBackdrop.addEventListener("click", closeSettings);

  el.settingsAgePills.forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextIdx = Number(btn.dataset.ageIdx);
      const nextProfile = AGE_PROFILES[Math.max(0, Math.min(AGE_PROFILES.length - 1, nextIdx))];
      const openExp = state.inspecting ? selectedExperience() : undefined;
      const openNode = openExp ? corpusNodesMap().get(openExp.mechanism_id) : undefined;
      const keepOpen = Boolean(
        openExp && openNode && isExperienceEligible(openExp, openNode, nextProfile.maxAge, state.corpus === "canon")
      );
      applyAgeProfile(nextIdx, keepOpen);
    });
  });

  el.btnHomeAtlas.addEventListener("click", openAtlas);

  el.btnStartCamera.addEventListener("click", () => {
    void startLiveCamera();
  });
  el.btnStartSim.addEventListener("click", () => {
    startSimulatedStream();
  });

  el.photoInput.addEventListener("change", () => {
    const file = el.photoInput.files?.[0];
    if (file) {
      void analyzeUploadedPhoto(file).catch(() => {
        showAbstention("Cette photo ne peut pas être ouverte. Choisissez une image JPEG ou PNG, puis réessayez.");
      });
      el.photoInput.value = "";
    }
  });

  // Viewfinder Top HUD: Home ← & Live Source Switcher ▾
  el.btnHudHome.addEventListener("click", goHome);
  el.btnSourceSwitcher.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleSourcePopover();
  });
  el.sourcePopover.querySelectorAll<HTMLButtonElement>("[data-source-action]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const action = btn.dataset.sourceAction;
      toggleSourcePopover(false);
      if (action === "camera") void startLiveCamera();
      else if (action === "sim") startSimulatedStream();
      else if (action === "home") goHome();
    });
  });

  el.btnInspectReticle.addEventListener("click", () => {
    if (state.nearestTrack) {
      void handleTrackTap(state.nearestTrack);
    } else if (state.feedMode === "camera" || state.feedMode === "photo") {
      // Tap-anywhere center shutter scan across all 37 ontology objects!
      void handleTapAnywhere(0.5, 0.44);
    } else {
      showAbstention("Visez près d'un point lumineux ou changez votre tranche d’âge.");
    }
  });

  // Tapping anywhere on live camera / photo runs MobileCLIP-S0 Tap-Anywhere crop matcher!
  el.viewfinder.addEventListener("click", (e) => {
    const target = e.target as HTMLElement;
    if (!el.sourcePopover.hidden && !target.closest(".source-popover") && !target.closest("#btn-source-switcher")) {
      toggleSourcePopover(false);
      return;
    }
    if (
      state.feedMode === "idle" ||
      state.inspecting ||
      target.closest(".anchor-dot") ||
      target.closest(".top-hud") ||
      target.closest(".bottom-dock") ||
      target.closest(".source-popover") ||
      target.closest(".stage2-sheet") ||
      target.closest(".abstention-pill") ||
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
  el.btnCloseMissionModal.addEventListener("click", () => closeAtlasMissionModal());
  el.atlasMissionModal.addEventListener("click", (e) => {
    if (e.target === el.atlasMissionModal) closeAtlasMissionModal();
  });
  el.btnMissionCamera.addEventListener("click", () => {
    closeAtlasMissionModal();
    closeAtlas();
    void startLiveCamera();
  });
  el.btnMissionPeek.addEventListener("click", () => {
    const cluster = pendingMissionCluster;
    closeAtlasMissionModal();
    if (!cluster) return;
    discoveryProgress.recordDiscovery(cluster.objectId, null);
    openAtlasCluster(cluster);
  });
  el.sheetBackdrop.addEventListener("click", () => closeInspector("close"));
  el.btnCloseSheet.addEventListener("click", () => closeInspector("close"));
  el.btnSheetBack.addEventListener("click", () => {
    if (state.cardReturnTo === "xray" && state.lockedBox && state.targetInFrame) {
      enterXRayFromSheet("direct");
    } else {
      closeInspector("back");
    }
  });

  // Full-screen Atelier Superhero X-Ray Vision controls
  const enterXRayFromSheet = (origin: "direct" | "sheet" = "sheet") => {
    if (!state.selectedMechanismId) return;
    const node = corpusNodesMap().get(state.selectedMechanismId);
    if (!node) return;
    if (!state.targetInFrame || !state.lockedBox) {
      window.setTimeout(() => {
        el.cardDiagramBox.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 80);
      return;
    }
    state.arActive = true;
    state.xrayEntryOrigin = origin;
    state.xrayPeel = 0.9;
    state.xrayBoost = 0;
    state.xrayFadeAlpha = 1;
    state.xrayDissolving = false;
    el.xrayPeelSlider.value = "90";
    xrayRenderer.resetSmoothing();
    xraySound.playActivate();
    bindGyroscopeOnce();
    syncARLayer(node);
    pushNavHistory("xray");
  };

  const triggerXRayBoost = () => {
    if (!state.selectedMechanismId) return;
    const node = corpusNodesMap().get(state.selectedMechanismId) ?? null;
    const kind = resolveXRaySceneKind(node, selectedExperience());
    state.xrayBoost = 1;
    xraySound.playBoost(kind);
    el.btnXrayBoost.classList.add("is-boosted");
    window.setTimeout(() => el.btnXrayBoost.classList.remove("is-boosted"), 650);
  };

  el.btnFooterAr.addEventListener("click", () => enterXRayFromSheet("sheet"));
  el.btnHideAr.addEventListener("click", () => closeXRayOverlay());
  el.btnXrayFiche.addEventListener("click", () => openLessonCardFromXRay());
  el.btnXrayBoost.addEventListener("click", () => triggerXRayBoost());

  // Browser Back / OS swipe-back pops the top surface cleanly without leaving the app
  window.addEventListener("popstate", () => {
    if (!el.settingsSheet.hidden) { closeSettings(); return; }
    if (!el.atlasMissionModal.hidden) { closeAtlasMissionModal(); return; }
    if (!el.sourcePopover.hidden) { toggleSourcePopover(false); return; }
    if (!el.discoveryModal.hidden) { closeDiscoveryModal(); return; }
    if (!el.stage2Sheet.hidden) { hideStage2Sheet(); return; }
    if (!el.arLayer.hidden) { closeXRayOverlay(); return; }
    if (!el.inspectorSheet.hidden) { closeInspector("close"); return; }
    if (!el.mapSheet.hidden) { closeAtlas(); return; }
    if (state.feedMode !== "idle") { goHome(); }
  });

  el.xrayPeelSlider.addEventListener("input", () => {
    state.xrayPeel = Number(el.xrayPeelSlider.value) / 100;
    xraySound.playSliderTick();
  });

  el.btnXrayListen.addEventListener("click", () => {
    const exp = selectedExperience();
    if (!exp) return;
    const tier = TIER_LIST[state.tierIndex].key;
    const sharing = exp.flow.sharing[tier];
    const spoken = `${exp.title} ${sharing.script}`;
    speakSection("xray_full", spoken, el.btnXrayListen);
  });

  // Interactive X-Ray Canvas: drag for finger X-Ray flashlight; tap hotspots or boost interior!
  let xrayDownX = 0;
  let xrayDownY = 0;
  el.xrayCanvas.addEventListener("pointerdown", (e) => {
    const rect = el.xrayCanvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    xrayDownX = x;
    xrayDownY = y;
    state.xrayPointerX = x;
    state.xrayPointerY = y;
    state.xrayPointerActive = true;
    try {
      el.xrayCanvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
  });
  el.xrayCanvas.addEventListener("pointermove", (e) => {
    if (!state.xrayPointerActive) return;
    const rect = el.xrayCanvas.getBoundingClientRect();
    state.xrayPointerX = e.clientX - rect.left;
    state.xrayPointerY = e.clientY - rect.top;
  });
  el.xrayCanvas.addEventListener("pointerup", (e) => {
    if (!state.xrayPointerActive) return;
    const rect = el.xrayCanvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    state.xrayPointerActive = false;
    state.xrayPointerX = null;
    state.xrayPointerY = null;
    if (Math.hypot(x - xrayDownX, y - xrayDownY) <= 14 && state.selectedMechanismId) {
      const node = corpusNodesMap().get(state.selectedMechanismId) ?? null;
      const exp = selectedExperience();
      const kind = resolveXRaySceneKind(node, exp);
      const hotspots = resolveXRayHotspots(node, kind);
      const hit = xrayRenderer.hitTest(x, y, hotspots);
      xrayRenderer.triggerTapRipple(x, y);
      if (hit.kind === "hotspot" && node) {
        xraySound.playHotspotPop(hit.index);
        focusAndSpeakPin(node, hit.index, true);
      } else if (hit.kind === "portal") {
        triggerXRayBoost();
      }
    }
  });
  el.xrayCanvas.addEventListener("pointercancel", () => {
    state.xrayPointerActive = false;
    state.xrayPointerX = null;
    state.xrayPointerY = null;
  });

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
      setSheetSnap("expanded");
    } else if (dy > 48) {
      if (el.inspectorSheet.dataset.snap === "expanded") {
        setSheetSnap("peek");
      } else {
        closeInspector();
      }
    } else if (Math.abs(dy) <= 10 && dragStartedOnHandle) {
      const expanded = el.inspectorSheet.dataset.snap === "expanded";
      setSheetSnap(expanded ? "peek" : "expanded");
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

  el.unlockToast.addEventListener("click", () => {
    if (unlockToastTimer !== null) {
      window.clearTimeout(unlockToastTimer);
      unlockToastTimer = null;
    }
    el.unlockToast.hidden = true;
    if (state.inspecting) closeInspector("close");
    openAtlas();
  });
  el.btnCloseMap.addEventListener("click", closeAtlas);
  el.mapSearchInput.addEventListener("input", () => renderMapSheet(el.mapSearchInput.value));
  const stepAtlasCarousel = (delta: number) => {
    const domains = atlasCarouselHandle?.domains ?? [];
    if (domains.length <= 1) return;
    const cur = Math.max(0, domains.indexOf(state.atlasCarouselDomain));
    const next = domains[(cur + delta + domains.length) % domains.length];
    state.atlasCarouselDomain = next;
    syncCarouselPagerDots(next);
    atlasCarouselHandle?.scrollToDomain(next, true);
  };
  el.btnAtlasPrev.addEventListener("click", () => stepAtlasCarousel(-1));
  el.btnAtlasNext.addEventListener("click", () => stepAtlasCarousel(1));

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
  void narrator.loadAudioManifest();
}

window.addEventListener("pagehide", () => { stopPinLoop(); narrator.stop(); stopFeed(); vision.dispose(); });
void init();
