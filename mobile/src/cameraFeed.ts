import type { RawDetection, Stage1ObjectEntry } from "./types.ts";

export interface SimulatedStreamObject {
  ontologyObject: string;
  baseBox: { x: number; y: number; w: number; h: number };
  score: number;
}

/**
 * Calibrated normalized bounding boxes matching the real-life kitchen photograph
 * (`./demo/kitchen-scene.jpg`, 756x1344 rendered aspect-preserving inside 9:19.5 viewport
 * with seamless ceiling/floor extension so all 6 objects remain unobstructed).
 */
export const SIMULATED_MOBILE_OBJECTS: SimulatedStreamObject[] = [
  {
    ontologyObject: "refrigerator",
    baseBox: { x: 0.01, y: 0.34, w: 0.34, h: 0.53 },
    score: 0.94
  },
  {
    ontologyObject: "microwave_oven",
    baseBox: { x: 0.56, y: 0.35, w: 0.33, h: 0.11 },
    score: 0.91
  },
  {
    ontologyObject: "pot_of_water",
    baseBox: { x: 0.52, y: 0.55, w: 0.21, h: 0.08 },
    score: 0.88
  },
  {
    ontologyObject: "glass_of_water",
    baseBox: { x: 0.87, y: 0.54, w: 0.10, h: 0.08 },
    score: 0.86
  },
  {
    ontologyObject: "metal_spoon",
    baseBox: { x: 0.44, y: 0.58, w: 0.07, h: 0.06 },
    score: 0.87
  },
  {
    ontologyObject: "sky",
    baseBox: { x: 0.19, y: 0.20, w: 0.61, h: 0.11 },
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

export function renderSimulatedCameraFrame(
  canvas: HTMLCanvasElement,
  timeMs: number
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  // Subtle handheld micro-sway so 1-Euro smoothing & X-Ray tracking operate on live motion
  const swayX = Math.sin(timeMs / 950) * (w * 0.009);
  const swayY = Math.cos(timeMs / 1200) * (h * 0.004);

  ctx.save();
  ctx.clearRect(0, 0, w, h);

  const img = ensureDemoPhoto();
  if (img) {
    const overscan = 1.022;
    const drawW = w * overscan;
    const drawH = drawW * (img.naturalHeight / img.naturalWidth);
    const drawX = (w - drawW) / 2 + swayX;
    const drawY = (h - drawH) / 2 + swayY;

    // Seamless warm ceiling & tile-floor extensions matching the photograph's top/bottom edges
    const topGrad = ctx.createLinearGradient(0, 0, 0, Math.max(1, drawY + 24));
    topGrad.addColorStop(0, "#bbb6ac");
    topGrad.addColorStop(1, "#cbc6bc");
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, w, Math.max(0, drawY + 24));

    const bottomStart = drawY + drawH - 24;
    const botGrad = ctx.createLinearGradient(0, bottomStart, 0, h);
    botGrad.addColorStop(0, "#8f887b");
    botGrad.addColorStop(1, "#7b7468");
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, bottomStart, w, Math.max(0, h - bottomStart));

    ctx.drawImage(img, drawX, drawY, drawW, drawH);
  } else {
    // Warm sunlit wall placeholder while the 147 KB demo photograph finishes decoding
    const fallbackGrad = ctx.createLinearGradient(0, 0, 0, h);
    fallbackGrad.addColorStop(0, "#d8d3c9");
    fallbackGrad.addColorStop(1, "#8d867a");
    ctx.fillStyle = fallbackGrad;
    ctx.fillRect(0, 0, w, h);
  }

  ctx.restore();
}

/**
 * Generates realistic jittered Stage 1 detections corresponding to the real-life kitchen demo
 * photograph so the real IoUTracker + 1-Euro Filter + N=2/M=5 Hysteresis are exercised end-to-end.
 */
export function sampleSimulatedDetections(
  timeMs: number,
  stage1Objects: Stage1ObjectEntry[],
  maxAge = 99
): { detections: RawDetection[]; filteredByAgeCount: number } {
  const byId = new Map(stage1Objects.map((o) => [o.object, o]));
  const swayX = Math.sin(timeMs / 950) * 0.009;
  const swayY = Math.cos(timeMs / 1200) * 0.004;

  const detections: RawDetection[] = [];
  let filteredByAgeCount = 0;

  for (const item of SIMULATED_MOBILE_OBJECTS) {
    const entry = byId.get(item.ontologyObject);
    if (!entry) continue;
    if (entry.min_age > maxAge) {
      filteredByAgeCount += 1;
      continue;
    }
    const jitterX = Math.sin(timeMs * 0.043 + item.baseBox.x * 20) * 0.004;
    const jitterY = Math.cos(timeMs * 0.051 + item.baseBox.y * 20) * 0.004;
    detections.push({
      rawLabel: entry.detector_aliases[0] ?? entry.object,
      ontologyObject: entry.object,
      displayName: entry.display_name,
      score: item.score,
      box: {
        x: Math.max(0, Math.min(0.95, item.baseBox.x + swayX + jitterX)),
        y: Math.max(0, Math.min(0.95, item.baseBox.y + swayY + jitterY)),
        w: item.baseBox.w,
        h: item.baseBox.h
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
