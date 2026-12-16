import type { RawDetection, Stage1ObjectEntry } from "./types.ts";

export type DemoSceneId = "kitchen" | "garden";

export interface SimulatedStreamObject {
  ontologyObject: string;
  /** Exact normalized [0..1] bounding box in 756x1344 demo photo space. */
  baseBox: { x: number; y: number; w: number; h: number };
  score: number;
}

const DEMO_PHOTO_ASPECT = 756 / 1344;

export const SIMULATED_KITCHEN_OBJECTS: SimulatedStreamObject[] = [
  {
    ontologyObject: "refrigerator",
    baseBox: { x: 0.005, y: 0.335, w: 0.35, h: 0.62 },
    score: 0.94
  },
  {
    ontologyObject: "microwave_oven",
    baseBox: { x: 0.562, y: 0.322, w: 0.326, h: 0.11 },
    score: 0.91
  },
  {
    ontologyObject: "pot_of_water",
    baseBox: { x: 0.525, y: 0.57, w: 0.205, h: 0.075 },
    score: 0.88
  },
  {
    ontologyObject: "glass_of_water",
    baseBox: { x: 0.892, y: 0.562, w: 0.088, h: 0.074 },
    score: 0.86
  },
  {
    ontologyObject: "metal_spoon",
    baseBox: { x: 0.452, y: 0.61, w: 0.044, h: 0.044 },
    score: 0.87
  },
  {
    ontologyObject: "sky",
    baseBox: { x: 0.19, y: 0.135, w: 0.615, h: 0.125 },
    score: 0.92
  }
];

export const SIMULATED_GARDEN_OBJECTS: SimulatedStreamObject[] = [
  {
    ontologyObject: "airplane",
    baseBox: { x: 0.175, y: 0.112, w: 0.20, h: 0.05 },
    score: 0.92
  },
  {
    ontologyObject: "kite",
    baseBox: { x: 0.695, y: 0.212, w: 0.145, h: 0.082 },
    score: 0.91
  },
  {
    ontologyObject: "sky",
    baseBox: { x: 0.42, y: 0.17, w: 0.20, h: 0.095 },
    score: 0.93
  },
  {
    ontologyObject: "party_balloon",
    baseBox: { x: 0.132, y: 0.504, w: 0.106, h: 0.08 },
    score: 0.90
  },
  {
    ontologyObject: "soap_bubble",
    baseBox: { x: 0.662, y: 0.448, w: 0.158, h: 0.092 },
    score: 0.88
  },
  {
    ontologyObject: "pond_surface",
    baseBox: { x: 0.56, y: 0.74, w: 0.36, h: 0.115 },
    score: 0.89
  }
];

/** Backwards-compatible alias for the default kitchen demo objects. */
export const SIMULATED_MOBILE_OBJECTS = SIMULATED_KITCHEN_OBJECTS;

export const DEMO_SCENES: Readonly<Record<DemoSceneId, {
  id: DemoSceneId;
  label: string;
  ctaLabel: string;
  photoSrc: string;
  objects: SimulatedStreamObject[];
  bgTop: string;
  bgMid: string;
  bgBot: string;
}>> = {
  kitchen: {
    id: "kitchen",
    label: "Cuisine",
    ctaLabel: "Essayer dans la cuisine démo",
    photoSrc: "./demo/kitchen-scene.webp",
    objects: SIMULATED_KITCHEN_OBJECTS,
    bgTop: "#bbb6ac",
    bgMid: "#cbc6bc",
    bgBot: "#7b7468"
  },
  garden: {
    id: "garden",
    label: "Parc & Jardin",
    ctaLabel: "Essayer dans le parc démo",
    photoSrc: "./demo/garden-scene.webp",
    objects: SIMULATED_GARDEN_OBJECTS,
    bgTop: "#5a97dd",
    bgMid: "#82a866",
    bgBot: "#5c6747"
  }
};

export function demoSceneForObject(objectId: string): DemoSceneId | null {
  if (SIMULATED_KITCHEN_OBJECTS.some((o) => o.ontologyObject === objectId)) return "kitchen";
  if (SIMULATED_GARDEN_OBJECTS.some((o) => o.ontologyObject === objectId)) return "garden";
  return null;
}

const demoPhotoCache = new Map<DemoSceneId, { img: HTMLImageElement; ready: boolean }>();

function ensureDemoPhoto(scene: DemoSceneId): HTMLImageElement | null {
  if (typeof Image === "undefined") return null;
  let entry = demoPhotoCache.get(scene);
  if (!entry) {
    const img = new Image();
    img.decoding = "async";
    const record = { img, ready: false };
    img.onload = () => {
      record.ready = true;
    };
    img.onerror = () => {
      demoPhotoCache.delete(scene);
    };
    img.src = DEMO_SCENES[scene].photoSrc;
    demoPhotoCache.set(scene, record);
    entry = record;
  }
  return entry.ready && entry.img.naturalWidth > 0 ? entry.img : null;
}

export interface SimulatedCameraOptions {
  reducedMotion?: boolean;
  scene?: DemoSceneId;
}

export interface RearCameraOptions {
  onTrackEnded?: () => void;
}

/**
 * Shared projection rect placing the 756x1344 kitchen photograph inside any viewport size `(viewW, viewH)`
 * with subtle handheld sway. Used identically by both the renderer and the detection projector so
 * anchor dots and X-Ray cutaways never drift across aspect ratios or browser chrome heights.
 */
export function computeDemoPhotoRect(
  viewW: number,
  viewH: number,
  timeMs: number,
  photoAspect = DEMO_PHOTO_ASPECT,
  options?: SimulatedCameraOptions
): { x: number; y: number; w: number; h: number } {
  const safeW = Math.max(1, viewW);
  const safeH = Math.max(1, viewH);
  const viewAspect = safeW / safeH;

  // Always fit full photo width when viewport is taller than 9:16 (modern phones),
  // or cover width cleanly when viewport is shorter (e.g. Safari with open bars / 16:9),
  // keeping all 6 kitchen objects inside the visible viewport!
  const overscan = 1.018;
  let drawW: number;
  let drawH: number;
  if (viewAspect <= photoAspect) {
    drawW = safeW * overscan;
    drawH = drawW / photoAspect;
  } else {
    // Shorter/wider viewport: fit height with slight overscan if still wide enough, else cover width
    drawW = safeW * overscan;
    drawH = drawW / photoAspect;
    if (drawH > safeH * 1.18) {
      drawH = safeH * 1.12;
      drawW = drawH * photoAspect;
    }
  }

  const reducedMotion = options?.reducedMotion === true;
  const swayX = reducedMotion ? 0 : Math.sin(timeMs / 950) * (safeW * 0.006);
  const swayY = reducedMotion ? 0 : Math.cos(timeMs / 1200) * (safeH * 0.003);
  return {
    x: (safeW - drawW) / 2 + swayX,
    y: (safeH - drawH) / 2 + swayY,
    w: drawW,
    h: drawH
  };
}

export function renderSimulatedCameraFrame(
  canvas: HTMLCanvasElement,
  timeMs: number,
  options?: SimulatedCameraOptions
): void;
export function renderSimulatedCameraFrame(
  canvas: HTMLCanvasElement,
  timeMs: number,
  viewportW?: number,
  viewportH?: number,
  options?: SimulatedCameraOptions
): void;
export function renderSimulatedCameraFrame(
  canvas: HTMLCanvasElement,
  timeMs: number,
  viewportWOrOptions?: number | SimulatedCameraOptions,
  viewportH?: number,
  optionsArg?: SimulatedCameraOptions
): void {
  const viewportW = typeof viewportWOrOptions === "number" ? viewportWOrOptions : undefined;
  const options =
    typeof viewportWOrOptions === "object" && viewportWOrOptions !== null
      ? viewportWOrOptions
      : optionsArg;
  const effectiveTimeMs = options?.reducedMotion ? 0 : timeMs;

  // Keep canvas buffer aspect locked 1:1 to actual viewfinder CSS aspect so object-fit: cover never crops!
  if (viewportW && viewportH && viewportW > 0 && viewportH > 0) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.min(900, Math.round(viewportW * dpr));
    const targetH = Math.max(1, Math.round(targetW * (viewportH / viewportW)));
    if (Math.abs(canvas.width - targetW) > 2 || Math.abs(canvas.height - targetH) > 2) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;

  ctx.save();
  ctx.clearRect(0, 0, w, h);

  const sceneId: DemoSceneId = options?.scene ?? "kitchen";
  const sceneSpec = DEMO_SCENES[sceneId];
  const img = ensureDemoPhoto(sceneId);
  if (img) {
    const aspect = img.naturalWidth / img.naturalHeight;
    const rect = computeDemoPhotoRect(w, h, effectiveTimeMs, aspect, options);

    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, sceneSpec.bgTop);
    bgGrad.addColorStop(0.55, sceneSpec.bgMid);
    bgGrad.addColorStop(1, sceneSpec.bgBot);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h);
  } else {
    const fallbackGrad = ctx.createLinearGradient(0, 0, 0, h);
    fallbackGrad.addColorStop(0, sceneSpec.bgTop);
    fallbackGrad.addColorStop(1, sceneSpec.bgBot);
    ctx.fillStyle = fallbackGrad;
    ctx.fillRect(0, 0, w, h);
  }

  ctx.restore();
}

/**
 * Generates realistic jittered Stage 1 detections projected through the exact same
 * `computeDemoPhotoRect()` used by `renderSimulatedCameraFrame()`, guaranteeing pixel-accurate
 * anchor dots and X-Ray cutaways on every phone screen aspect ratio.
 */
export function sampleSimulatedDetections(
  timeMs: number,
  stage1Objects: Stage1ObjectEntry[],
  maxAge = 99,
  viewportW = 390,
  viewportH = 844,
  options?: SimulatedCameraOptions
): { detections: RawDetection[]; filteredByAgeCount: number } {
  const byId = new Map(stage1Objects.map((o) => [o.object, o]));
  const safeW = Math.max(1, viewportW);
  const safeH = Math.max(1, viewportH);
  const reducedMotion = options?.reducedMotion === true;
  const effectiveTimeMs = reducedMotion ? 0 : timeMs;
  const rect = computeDemoPhotoRect(safeW, safeH, effectiveTimeMs, DEMO_PHOTO_ASPECT, { reducedMotion });

  const sceneId: DemoSceneId = options?.scene ?? "kitchen";
  const sceneObjects = DEMO_SCENES[sceneId].objects;
  const detections: RawDetection[] = [];
  let filteredByAgeCount = 0;

  for (const item of sceneObjects) {
    const entry = byId.get(item.ontologyObject);
    if (!entry) continue;
    if (entry.min_age > maxAge) {
      filteredByAgeCount += 1;
      continue;
    }
    const jitterX = reducedMotion ? 0 : Math.sin(timeMs * 0.043 + item.baseBox.x * 20) * 0.002;
    const jitterY = reducedMotion ? 0 : Math.cos(timeMs * 0.051 + item.baseBox.y * 20) * 0.002;
    const vx = (rect.x + item.baseBox.x * rect.w) / safeW + jitterX;
    const vy = (rect.y + item.baseBox.y * rect.h) / safeH + jitterY;
    const vw = (item.baseBox.w * rect.w) / safeW;
    const vh = (item.baseBox.h * rect.h) / safeH;

    // Skip if cropped completely outside the current viewport
    if (vx + vw < 0.02 || vx > 0.98 || vy + vh < 0.02 || vy > 0.98) continue;

    detections.push({
      rawLabel: entry.detector_aliases[0] ?? entry.object,
      ontologyObject: entry.object,
      displayName: entry.requires_confirmation ? entry.detection_name ?? entry.display_name : entry.display_name,
      score: item.score,
      box: {
        x: Math.max(0, Math.min(0.98, vx)),
        y: Math.max(0, Math.min(0.98, vy)),
        w: Math.max(0.02, Math.min(1 - Math.max(0, vx), vw)),
        h: Math.max(0.02, Math.min(1 - Math.max(0, vy), vh))
      }
    });
  }
  return { detections, filteredByAgeCount };
}

const NON_FALLBACK_CAMERA_ERRORS = new Set([
  "NotAllowedError",
  "PermissionDeniedError",
  "SecurityError",
  "NotFoundError",
  "DevicesNotFoundError"
]);

/**
 * Listens for unexpected track termination (e.g. iOS Safari camera kill after backgrounding)
 * on every video track of `stream`, invoking `onEnded` at most once.
 * Returns a clean unsubscribe function.
 */
export function watchCameraStreamEnded(
  stream: MediaStream,
  onEnded: () => void
): () => void {
  const tracks = stream.getVideoTracks();
  let fired = false;
  const handleEnded = () => {
    if (fired) return;
    fired = true;
    onEnded();
  };
  for (const track of tracks) {
    track.addEventListener("ended", handleEnded);
  }
  return () => {
    for (const track of tracks) {
      track.removeEventListener("ended", handleEnded);
    }
  };
}

/** Returns true if the stream exists and has at least one live video track. */
export function isCameraStreamLive(stream: MediaStream | null): boolean {
  return stream !== null && stream.getVideoTracks().some((t) => t.readyState === "live");
}

export async function requestRearCameraStream(
  options?: RearCameraOptions
): Promise<MediaStream> {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error("API caméra indisponible dans ce navigateur.");
  }

  // On portrait phones (especially iOS Safari), avoid forcing BOTH width & height into a
  // cropped 16:9 box — letting Safari pick its native 4:3 wide sensor in the device's
  // natural orientation avoids digital zoom and top/bottom letterboxing.
  const isPortrait = typeof window !== "undefined" && window.innerHeight > window.innerWidth;

  const constraintTiers: MediaStreamConstraints[] = [
    {
      video: isPortrait
        ? {
            facingMode: { ideal: "environment" },
            width: { ideal: 960 }
          }
        : {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 }
          },
      audio: false
    },
    {
      video: {
        facingMode: { ideal: "environment" }
      },
      audio: false
    },
    {
      video: true,
      audio: false
    }
  ];

  let lastError: unknown = null;
  for (const constraints of constraintTiers) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      if (options?.onTrackEnded) {
        watchCameraStreamEnded(stream, options.onTrackEnded);
      }
      return stream;
    } catch (err) {
      lastError = err;
      const errName = err instanceof Error ? err.name : (err as { name?: string } | null)?.name;
      if (errName && NON_FALLBACK_CAMERA_ERRORS.has(errName)) {
        throw err;
      }
    }
  }
  throw lastError ?? new Error("Caméra indisponible.");
}

/**
 * Computes exact CSS pixel dimensions for a `<video>` element to cover `(viewW, viewH)`
 * while matching its intrinsic stream aspect ratio 1:1. Sizing the `<video>` box itself to
 * exact cover bounds bypasses iOS Safari WebKit bugs where `object-fit: cover` on live
 * `MediaStream` tracks falls back to pillarboxed / shrunken `contain` rendering.
 */
export function computeVideoCoverDimensions(
  videoW: number,
  videoH: number,
  viewW: number,
  viewH: number
): { width: number; height: number } | null {
  if (videoW <= 0 || videoH <= 0 || viewW <= 0 || viewH <= 0) return null;
  const mediaAspect = videoW / videoH;
  const viewAspect = viewW / viewH;
  if (mediaAspect > viewAspect) {
    return {
      width: Math.ceil(viewH * mediaAspect),
      height: Math.ceil(viewH)
    };
  }
  return {
    width: Math.ceil(viewW),
    height: Math.ceil(viewW / mediaAspect)
  };
}

export function syncVideoCoverLayout(
  videoEl: HTMLVideoElement,
  viewW: number,
  viewH: number
): void {
  const dims = computeVideoCoverDimensions(videoEl.videoWidth, videoEl.videoHeight, viewW, viewH);
  if (!dims) {
    resetVideoCoverLayout(videoEl);
    return;
  }
  videoEl.style.left = "50%";
  videoEl.style.top = "50%";
  videoEl.style.right = "auto";
  videoEl.style.bottom = "auto";
  videoEl.style.width = `${dims.width}px`;
  videoEl.style.height = `${dims.height}px`;
  videoEl.style.transform = "translate(-50%, -50%)";
}

export function resetVideoCoverLayout(videoEl: HTMLVideoElement): void {
  videoEl.style.left = "";
  videoEl.style.top = "";
  videoEl.style.right = "";
  videoEl.style.bottom = "";
  videoEl.style.width = "";
  videoEl.style.height = "";
  videoEl.style.transform = "";
}

export async function attachCameraStream(
  videoEl: HTMLVideoElement,
  stream: MediaStream,
  onDimensionsChange?: () => void
): Promise<void> {
  videoEl.muted = true;
  videoEl.autoplay = true;
  videoEl.playsInline = true;
  videoEl.setAttribute("playsinline", "");
  videoEl.setAttribute("webkit-playsinline", "");
  videoEl.hidden = false;
  videoEl.srcObject = stream;
  if (onDimensionsChange) {
    const refresh = () => onDimensionsChange();
    videoEl.onloadedmetadata = refresh;
    videoEl.onloadeddata = refresh;
    videoEl.onplaying = refresh;
    videoEl.onresize = refresh;
  }
  await videoEl.play();
  if (onDimensionsChange) onDimensionsChange();
}
