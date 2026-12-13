import type { RawDetection, Stage1ObjectEntry } from "./types.ts";

export interface SimulatedStreamObject {
  ontologyObject: string;
  /** Exact normalized [0..1] bounding box in `./demo/kitchen-scene.jpg` (756x1344) photo space. */
  baseBox: { x: number; y: number; w: number; h: number };
  score: number;
}

const DEMO_PHOTO_ASPECT = 756 / 1344;

/**
 * Exact photo-space bounding boxes measured directly on `./demo/kitchen-scene.jpg` (756x1344).
 * Projected at runtime through `computeDemoPhotoRect()` so dots & X-Ray cutaways stay
 * pixel-aligned on every phone screen ratio (iPhone SE, Safari address bar, Pro Max, Android).
 */
export const SIMULATED_MOBILE_OBJECTS: SimulatedStreamObject[] = [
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

let demoPhotoImg: HTMLImageElement | null = null;
let demoPhotoReady = false;

function ensureDemoPhoto(): HTMLImageElement | null {
  if (typeof Image === "undefined") return null;
  if (!demoPhotoImg) {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      demoPhotoReady = true;
    };
    img.src = "./demo/kitchen-scene.jpg";
    demoPhotoImg = img;
  }
  return demoPhotoReady && demoPhotoImg.naturalWidth > 0 ? demoPhotoImg : null;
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
  photoAspect = DEMO_PHOTO_ASPECT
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

  const swayX = Math.sin(timeMs / 950) * (safeW * 0.006);
  const swayY = Math.cos(timeMs / 1200) * (safeH * 0.003);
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
  viewportW?: number,
  viewportH?: number
): void {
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

  const img = ensureDemoPhoto();
  if (img) {
    const aspect = img.naturalWidth / img.naturalHeight;
    const rect = computeDemoPhotoRect(w, h, timeMs, aspect);

    // Seamless warm ceiling, wall & tile-floor backdrop around the photo on extra-tall/wide screens
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, "#bbb6ac");
    bgGrad.addColorStop(0.55, "#cbc6bc");
    bgGrad.addColorStop(1, "#7b7468");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h);
  } else {
    const fallbackGrad = ctx.createLinearGradient(0, 0, 0, h);
    fallbackGrad.addColorStop(0, "#d8d3c9");
    fallbackGrad.addColorStop(1, "#8d867a");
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
  viewportH = 844
): { detections: RawDetection[]; filteredByAgeCount: number } {
  const byId = new Map(stage1Objects.map((o) => [o.object, o]));
  const safeW = Math.max(1, viewportW);
  const safeH = Math.max(1, viewportH);
  const rect = computeDemoPhotoRect(safeW, safeH, timeMs, DEMO_PHOTO_ASPECT);

  const detections: RawDetection[] = [];
  let filteredByAgeCount = 0;

  for (const item of SIMULATED_MOBILE_OBJECTS) {
    const entry = byId.get(item.ontologyObject);
    if (!entry) continue;
    if (entry.min_age > maxAge) {
      filteredByAgeCount += 1;
      continue;
    }
    const jitterX = Math.sin(timeMs * 0.043 + item.baseBox.x * 20) * 0.002;
    const jitterY = Math.cos(timeMs * 0.051 + item.baseBox.y * 20) * 0.002;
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

export async function requestRearCameraStream(): Promise<MediaStream> {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error("API caméra indisponible dans ce navigateur.");
  }
  return navigator.mediaDevices.getUserMedia({
    video: {
      facingMode: { ideal: "environment" }
    },
    audio: false
  });
}

export async function attachCameraStream(
  videoEl: HTMLVideoElement,
  stream: MediaStream
): Promise<void> {
  videoEl.hidden = false;
  videoEl.muted = true;
  videoEl.playsInline = true;
  videoEl.srcObject = stream;
  await videoEl.play();
}

export async function openRearCamera(videoEl: HTMLVideoElement): Promise<MediaStream> {
  const stream = await requestRearCameraStream();
  await attachCameraStream(videoEl, stream);
  return stream;
}
