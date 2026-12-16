import {
  TIER_LIST,
  type ARCallout,
  type NormalizedBox,
  type ScoredStage2Candidate,
  type Stage1ObjectEntry,
  type Stage2Decision,
  type Stage2StateCandidate
} from "../types.ts";

type KatexLike = {
  renderToString(expr: string, options: Record<string, unknown>): string;
};

let katexRuntime: KatexLike | null = null;
let katexLoadPromise: Promise<boolean> | null = null;

export function isKatexLoaded(): boolean {
  return katexRuntime !== null;
}

/** Lazily loads KaTeX + stylesheet only when Lycée/Fac math is actually displayed. */
export function ensureKatexLoaded(): Promise<boolean> {
  if (katexRuntime) return Promise.resolve(true);
  if (!katexLoadPromise) {
    katexLoadPromise = Promise.all([
      import("katex"),
      import("katex/dist/katex.min.css").catch(() => undefined)
    ])
      .then(([mod]) => {
        katexRuntime = (mod.default ?? mod) as KatexLike;
        return true;
      })
      .catch(() => {
        katexLoadPromise = null;
        return false;
      });
  }
  return katexLoadPromise;
}

export interface DetectionGuardRule {
  minScore: number;
  minArea?: number;
  maxAspectRatio?: number;
}

export interface AmbiguousAliasRule {
  ontologyObject: string;
  minScore: number;
  minArea?: number;
}

/**
 * Ambiguous COCO aliases that map loosely to a specialized physics object
 * (e.g., COCO "oven" → induction_cooktop, COCO "bowl" → pot_of_water).
 * These require stricter confidence/geometry guards and explicit confirmation
 * or CLIP verification rather than firing casual confident green dots.
 */
export const AMBIGUOUS_COCO_ALIASES: Readonly<Record<string, AmbiguousAliasRule>> = {
  oven: { ontologyObject: "induction_cooktop", minScore: 0.65, minArea: 0.02 },
  bowl: { ontologyObject: "pot_of_water", minScore: 0.68, minArea: 0.012 }
};

/** Returns true when a raw COCO detector label is an ambiguous proxy for an ontology object. */
export function isAmbiguousCocoAlias(
  rawLabel: string,
  entry?: Pick<Stage1ObjectEntry, "object" | "requires_confirmation"> | null
): boolean {
  const norm = rawLabel.trim().toLowerCase();
  const rule = AMBIGUOUS_COCO_ALIASES[norm];
  if (!rule) return false;
  return entry ? rule.ontologyObject === entry.object : true;
}

/**
 * Returns true when a Stage 1 detection should be confirmed or verified via MobileCLIP
 * before treating it as a confident match (ambiguous COCO aliases or `requires_confirmation`).
 */
export function requiresClipVerification(
  rawLabel: string,
  entry: Pick<Stage1ObjectEntry, "object" | "requires_confirmation">
): boolean {
  return Boolean(entry.requires_confirmation) || isAmbiguousCocoAlias(rawLabel, entry);
}

/** A library entry is camera-linked only when one of its objects has a capture path. */
export function hasCameraCaptureAnchor(
  observables: ReadonlyArray<{ object: string }>,
  captureObjectIds: ReadonlySet<string>
): boolean {
  return observables.some((observable) => captureObjectIds.has(observable.object));
}

/**
 * Calibrated per-class thresholds and geometry priors for live 39-class YOLO26n v3 FP16 streaming.
 * True positives in v3_final cluster tightly around 0.45–0.99, while indoor clutter (cabinet edges,
 * dark rectangles, wall switches) triggers weak 0.28–0.42 boxes; raising the live floor to 0.45
 * cuts false positives sharply while preserving high recall on genuine objects.
 */
export const CLASS_DETECTION_GUARDS: Record<string, DetectionGuardRule> = {
  refrigerator: { minScore: 0.48, minArea: 0.025, maxAspectRatio: 2.2 },
  microwave_oven: { minScore: 0.46, minArea: 0.01 },
  glass_of_water: { minScore: 0.44, minArea: 0.003 },
  plastic_bottle: { minScore: 0.45, minArea: 0.003 },
  metal_spoon: { minScore: 0.44, minArea: 0.002 },
  pot_of_water: { minScore: 0.45, minArea: 0.006 },
  induction_cooktop: { minScore: 0.46, minArea: 0.012 },
  toaster: { minScore: 0.45, minArea: 0.008 },
  hair_dryer: { minScore: 0.45, minArea: 0.006 },
  tv_screen: { minScore: 0.48, minArea: 0.015 },
  laptop_screen: { minScore: 0.48, minArea: 0.015 },
  sink: { minScore: 0.48, minArea: 0.015 },
  radiator: { minScore: 0.46, minArea: 0.01 },
  air_conditioner: { minScore: 0.46, minArea: 0.01 },
  wireless_charger: { minScore: 0.48, minArea: 0.004 },
  kite: { minScore: 0.44, minArea: 0.005 },
  airplane: { minScore: 0.44, minArea: 0.005 },
  soap_bubble: { minScore: 0.38, minArea: 0.003 },
  flashlight: { minScore: 0.38, minArea: 0.003 },
  bicycle_pump: { minScore: 0.38, minArea: 0.004 },
  drinking_straw: { minScore: 0.38, minArea: 0.002 }
};

export function passesDetectionGuard(
  ontologyObject: string,
  score: number,
  box: NormalizedBox,
  rawLabel?: string
): boolean {
  const rule = CLASS_DETECTION_GUARDS[ontologyObject] ?? { minScore: 0.45, minArea: 0.003 };
  if (score < rule.minScore) return false;

  const area = box.w * box.h;
  if (rule.minArea !== undefined && area < rule.minArea) return false;

  if (rule.maxAspectRatio !== undefined && box.h > 0) {
    const aspect = box.w / box.h;
    if (aspect > rule.maxAspectRatio) return false;
  }

  if (rawLabel) {
    const aliasRule = AMBIGUOUS_COCO_ALIASES[rawLabel.trim().toLowerCase()];
    if (aliasRule && aliasRule.ontologyObject === ontologyObject) {
      if (score < aliasRule.minScore) return false;
      if (aliasRule.minArea !== undefined && area < aliasRule.minArea) return false;
    }
  }
  return true;
}

/** Returns true if an ontology object has at least one mechanism appropriate for `maxAge`. */
export function isObjectAllowedForAge(
  entry: Stage1ObjectEntry,
  maxAge: number
): boolean {
  return entry.min_age <= maxAge;
}

/**
 * Maps a raw Stage 1 detector label (e.g., COCO "cup" or open-vocab "fridge")
 * deterministically to a canonical ontology object entry in stage1_objects.json.
 */
export function mapDetectorLabelToOntology(
  rawLabel: string,
  stage1Objects: Stage1ObjectEntry[]
): Stage1ObjectEntry | null {
  const norm = rawLabel.trim().toLowerCase();
  if (!norm) return null;

  for (const entry of stage1Objects) {
    if (entry.detector_aliases.some((a) => a.toLowerCase() === norm)) {
      return entry;
    }
  }
  for (const entry of stage1Objects) {
    if (
      entry.object.toLowerCase() === norm ||
      entry.object.replaceAll("_", " ") === norm ||
      entry.display_name.toLowerCase() === norm
    ) {
      return entry;
    }
  }
  for (const entry of stage1Objects) {
    if (entry.synonyms.some((s) => s.toLowerCase() === norm)) {
      return entry;
    }
  }
  return null;
}

/**
 * Computes the exact pixel source rectangle (sx, sy, sw, sh) visible on screen
 * when a media element of size (mediaW, mediaH) fills (viewW, viewH) via `object-fit: cover`.
 * Feeding ONLY this visible crop into Stage 1 gives maximum pixel resolution on screen objects
 * and makes detector output coordinates 1:1 with the phone viewport.
 */
export function computeCoverSourceCrop(
  mediaW: number,
  mediaH: number,
  viewW: number,
  viewH: number
): { sx: number; sy: number; sw: number; sh: number } {
  if (mediaW <= 0 || mediaH <= 0 || viewW <= 0 || viewH <= 0) {
    return { sx: 0, sy: 0, sw: Math.max(1, mediaW), sh: Math.max(1, mediaH) };
  }
  const mediaAspect = mediaW / mediaH;
  const viewAspect = viewW / viewH;

  if (mediaAspect > viewAspect) {
    // Media is wider than viewport -> crop left/right symmetrically
    const sw = mediaH * viewAspect;
    return { sx: (mediaW - sw) / 2, sy: 0, sw, sh: mediaH };
  }
  // Media is taller than viewport -> crop top/bottom symmetrically
  const sh = mediaW / viewAspect;
  return { sx: 0, sy: (mediaH - sh) / 2, sw: mediaW, sh };
}

/**
 * Projects a normalized bounding box from a media element rendered via `object-fit: contain`
 * (e.g., uploaded photos) into displayed viewport coordinates [0..1].
 */
export function mapContainBoxToViewport(
  box: NormalizedBox,
  mediaW: number,
  mediaH: number,
  viewW: number,
  viewH: number
): NormalizedBox {
  if (mediaW <= 0 || mediaH <= 0 || viewW <= 0 || viewH <= 0) {
    return box;
  }
  const scale = Math.min(viewW / mediaW, viewH / mediaH);
  const renderedW = mediaW * scale;
  const renderedH = mediaH * scale;
  const offsetX = (viewW - renderedW) / 2;
  const offsetY = (viewH - renderedH) / 2;

  return {
    x: (box.x * renderedW + offsetX) / viewW,
    y: (box.y * renderedH + offsetY) / viewH,
    w: Math.max(0.02, (box.w * renderedW) / viewW),
    h: Math.max(0.02, (box.h * renderedH) / viewH)
  };
}

/**
 * Maps a viewport tap point (nx, ny in [0..1]) into a square crop box in the
 * underlying source media's normalized [0..1] coordinates (accounting for cover vs contain).
 */
export function viewportTapToSourceCrop(
  tapNormX: number,
  tapNormY: number,
  mediaW: number,
  mediaH: number,
  viewW: number,
  viewH: number,
  fitMode: "cover" | "contain",
  cropFraction = 0.42
): { sourceCrop: NormalizedBox; viewportBox: NormalizedBox } | null {
  if (mediaW <= 0 || mediaH <= 0 || viewW <= 0 || viewH <= 0) return null;

  const scale =
    fitMode === "cover"
      ? Math.max(viewW / mediaW, viewH / mediaH)
      : Math.min(viewW / mediaW, viewH / mediaH);
  const renderedW = mediaW * scale;
  const renderedH = mediaH * scale;
  const offsetX = (viewW - renderedW) / 2;
  const offsetY = (viewH - renderedH) / 2;

  const tapPxX = tapNormX * viewW;
  const tapPxY = tapNormY * viewH;

  // Reject taps on black letterbox bars outside an uploaded photo
  if (
    fitMode === "contain" &&
    (tapPxX < offsetX ||
      tapPxX > offsetX + renderedW ||
      tapPxY < offsetY ||
      tapPxY > offsetY + renderedH)
  ) {
    return null;
  }

  const mediaCenterX = (tapPxX - offsetX) / renderedW;
  const mediaCenterY = (tapPxY - offsetY) / renderedH;

  const boxPx = Math.min(renderedW, renderedH) * cropFraction;
  const normW = Math.min(0.85, boxPx / renderedW);
  const normH = Math.min(0.85, boxPx / renderedH);

  const sx = Math.max(0, Math.min(1 - normW, mediaCenterX - normW / 2));
  const sy = Math.max(0, Math.min(1 - normH, mediaCenterY - normH / 2));

  const viewWFrac = Math.min(0.8, boxPx / viewW);
  const viewHFrac = Math.min(0.6, boxPx / viewH);
  const vx = Math.max(0.04, Math.min(0.96 - viewWFrac, tapNormX - viewWFrac / 2));
  const vy = Math.max(0.1, Math.min(0.86 - viewHFrac, tapNormY - viewHFrac / 2));

  return {
    sourceCrop: { x: sx, y: sy, w: normW, h: normH },
    viewportBox: { x: vx, y: vy, w: viewWFrac, h: viewHFrac }
  };
}

/**
 * Projects a normalized bounding box from raw video/image coordinates [0..1]
 * into displayed CSS viewport coordinates [0..1] under `object-fit: cover`.
 */
export function mapVideoBoxToViewport(
  box: NormalizedBox,
  mediaW: number,
  mediaH: number,
  viewW: number,
  viewH: number
): NormalizedBox {
  if (mediaW <= 0 || mediaH <= 0 || viewW <= 0 || viewH <= 0) {
    return box;
  }
  const scale = Math.max(viewW / mediaW, viewH / mediaH);
  const renderedW = mediaW * scale;
  const renderedH = mediaH * scale;
  const offsetX = (viewW - renderedW) / 2;
  const offsetY = (viewH - renderedH) / 2;

  const px1 = box.x * renderedW + offsetX;
  const py1 = box.y * renderedH + offsetY;
  const px2 = (box.x + box.w) * renderedW + offsetX;
  const py2 = (box.y + box.h) * renderedH + offsetY;

  const x1 = Math.max(0, Math.min(1, px1 / viewW));
  const y1 = Math.max(0, Math.min(1, py1 / viewH));
  const x2 = Math.max(0, Math.min(1, px2 / viewW));
  const y2 = Math.max(0, Math.min(1, py2 / viewH));

  return {
    x: x1,
    y: y1,
    w: Math.max(0.02, x2 - x1),
    h: Math.max(0.02, y2 - y1)
  };
}

/**
 * Computes a Box-Locked 2D overlay rectangle directly over a detected object's
 * normalized bounding box while clamping safely between the top HUD and bottom sheet
 * so schematic labels always remain readable on a mobile screen.
 */
export function computeBoxLockedOverlayRect(
  box: NormalizedBox | null,
  safeTop = 0.12,
  safeBottom = 0.47
): NormalizedBox {
  const maxH = Math.max(0.2, safeBottom - safeTop);
  if (!box) {
    return { x: 0.04, y: safeTop, w: 0.92, h: maxH };
  }

  // Expand slightly around small objects so 3:2 schematic remains legible,
  // while keeping its center locked to the detected object.
  const targetW = Math.min(0.92, Math.max(0.56, box.w * 1.12));
  const targetH = Math.min(maxH, Math.max(0.24, box.h * 0.92));

  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;

  const x = Math.max(0.04, Math.min(0.96 - targetW, cx - targetW / 2));
  const y = Math.max(safeTop, Math.min(safeBottom - targetH, cy - targetH / 2));

  return { x, y, w: targetW, h: targetH };
}

/**
 * Computes a strict object-anchored AR overlay rect hugging the detected object's
 * actual bounding box on screen (never drifting far from the object).
 */
export function computeStrictObjectOverlayRect(
  box: NormalizedBox,
  _safeTop = 0.08,
  _safeBottom = 0.56
): NormalizedBox {
  // The illustration is fitted to the detector's box. Never enlarge or move it
  // into a "safe" region: doing so makes a shape overlay visibly float off target.
  return { ...box };
}

/**
 * Returns true if the locked live-camera object was seen within the grace window
 * (`graceMs`, default 700 ms). Once the user moves the camera away beyond the grace
 * window, live AR hides cleanly instead of floating over an empty wall.
 */
export function isLiveARTargetVisible(
  lastSeenMs: number | null,
  nowMs: number,
  graceMs = 700
): boolean {
  if (lastSeenMs === null) return false;
  return nowMs - lastSeenMs <= graceMs;
}

/**
 * Pads a normalized bounding box by `padRatio` (default 10% per Architecture Spec 3.3)
 * and clamps cleanly to [0..1].
 */
export function padNormalizedBox(box: NormalizedBox, padRatio = 0.1): NormalizedBox {
  const padX = box.w * padRatio;
  const padY = box.h * padRatio;
  const x1 = Math.max(0, box.x - padX);
  const y1 = Math.max(0, box.y - padY);
  const x2 = Math.min(1, box.x + box.w + padX);
  const y2 = Math.min(1, box.y + box.h + padY);
  return {
    x: x1,
    y: y1,
    w: Math.max(0.02, x2 - x1),
    h: Math.max(0.02, y2 - y1)
  };
}

export function evaluateStage2Scores(
  candidates: Stage2StateCandidate[],
  scoresByPrompt: Record<string, number>,
  options: { autoResolveThreshold?: number; minMargin?: number; abstainFloor?: number } = {}
): Stage2Decision {
  const autoResolveThreshold = options.autoResolveThreshold ?? 0.68;
  const minMargin = options.minMargin ?? 0.16;
  const abstainFloor = options.abstainFloor ?? 0.12;

  if (candidates.length === 0) {
    return { kind: "abstain", reason: "Aucun état visuel candidat dans le graphe actif." };
  }

  const ranked: ScoredStage2Candidate[] = candidates
    .map((candidate) => ({
      candidate,
      score: scoresByPrompt[candidate.clip_prompt] ?? scoresByPrompt[candidate.state] ?? 0
    }))
    .sort((a, b) => b.score - a.score);

  const top = ranked[0];
  const second = ranked[1];

  if (top.score < abstainFloor) {
    return {
      kind: "abstain",
      reason: "Confiance visuelle insuffisante sous le seuil calibré."
    };
  }

  const margin = second ? top.score - second.score : 1.0;
  if (top.score >= autoResolveThreshold && margin >= minMargin) {
    return { kind: "resolved", chosen: top.candidate, score: top.score, ranked };
  }

  return { kind: "disambiguate", ranked: ranked.slice(0, 3) };
}

export function resolveCalloutLabel(callout: ARCallout, tierIndex: number): string {
  const clamped = Math.max(0, Math.min(TIER_LIST.length - 1, tierIndex));
  const key = TIER_LIST[clamped].key;
  if (callout.labels[key]) return callout.labels[key]!;

  for (let delta = 1; delta < TIER_LIST.length; delta++) {
    if (clamped - delta >= 0) {
      const lower = callout.labels[TIER_LIST[clamped - delta].key];
      if (lower) return lower;
    }
    if (clamped + delta < TIER_LIST.length) {
      const higher = callout.labels[TIER_LIST[clamped + delta].key];
      if (higher) return higher;
    }
  }
  return Object.values(callout.labels)[0] ?? callout.id;
}

export function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function formatFrenchPunctuation(text: string): string {
  return text.replace(/ ([?!:;»])/g, "\u00A0$1").replace(/(«) /g, "$1\u00A0");
}

export function formatScienceText(raw: string): string {
  const formatPlain = (segment: string) =>
    escapeHtml(formatFrenchPunctuation(segment.replaceAll("\\$", "$")));

  // Match $$...$$ or $...$ while ignoring escaped \$ delimiters and empty/whitespace-only spans.
  const tokenPattern = /(?<!\\)\$\$([\s\S]+?)(?<!\\)\$\$|(?<!\\)\$(?!\$)((?:\\\$|[^$])+?)(?<!\\)\$/g;
  let result = "";
  let lastIndex = 0;

  for (const match of raw.matchAll(tokenPattern)) {
    const start = match.index ?? 0;
    const displayExpr = match[1];
    const inlineExpr = match[2];
    const expr = (displayExpr ?? inlineExpr ?? "").trim();
    if (!expr) continue;

    result += formatPlain(raw.slice(lastIndex, start));
    if (katexRuntime) {
      result += katexRuntime.renderToString(expr, {
        displayMode: displayExpr !== undefined,
        throwOnError: false,
        strict: "ignore",
        trust: false,
        maxExpand: 200,
        output: "htmlAndMathml"
      });
    } else {
      result += `<span class="katex-pending">${escapeHtml(expr)}</span>`;
    }
    lastIndex = start + match[0].length;
  }

  result += formatPlain(raw.slice(lastIndex));
  return result;
}
