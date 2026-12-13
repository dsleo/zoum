import type { RawDetection, Stage1ObjectEntry } from "./types.ts";

export interface SimulatedStreamObject {
  ontologyObject: string;
  baseBox: { x: number; y: number; w: number; h: number };
  score: number;
}

/**
 * Portrait 9:16 mobile kitchen & window scene rendered onto a live canvas
 * when hardware camera is unavailable (e.g., headless iPhone E2E tests or offline demo).
 * Emits realistic handheld jitter detections into the exact same IoUTracker + 1-Euro pipeline.
 */
export const SIMULATED_MOBILE_OBJECTS: SimulatedStreamObject[] = [
  {
    ontologyObject: "refrigerator",
    baseBox: { x: 0.05, y: 0.2, w: 0.34, h: 0.56 },
    score: 0.91
  },
  {
    ontologyObject: "microwave_oven",
    baseBox: { x: 0.44, y: 0.22, w: 0.48, h: 0.2 },
    score: 0.87
  },
  {
    ontologyObject: "pot_of_water",
    baseBox: { x: 0.46, y: 0.47, w: 0.28, h: 0.16 },
    score: 0.84
  },
  {
    ontologyObject: "glass_of_water",
    baseBox: { x: 0.77, y: 0.5, w: 0.17, h: 0.17 },
    score: 0.82
  },
  {
    ontologyObject: "metal_spoon",
    baseBox: { x: 0.41, y: 0.52, w: 0.08, h: 0.14 },
    score: 0.86
  },
  {
    ontologyObject: "sky",
    baseBox: { x: 0.12, y: 0.04, w: 0.76, h: 0.13 },
    score: 0.89
  }
];

export function renderSimulatedCameraFrame(
  canvas: HTMLCanvasElement,
  timeMs: number
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  // Subtle handheld micro-sway so 1-Euro filter & tracker operate on real motion
  const swayX = Math.sin(timeMs / 950) * 4.5;
  const swayY = Math.cos(timeMs / 1200) * 3.5;

  ctx.save();
  ctx.clearRect(0, 0, w, h);

  // Warm kitchen wall backdrop
  const wallGrad = ctx.createLinearGradient(0, 0, 0, h);
  wallGrad.addColorStop(0, "#d9d1c5");
  wallGrad.addColorStop(0.65, "#c9bfb0");
  wallGrad.addColorStop(1, "#6f6559");
  ctx.fillStyle = wallGrad;
  ctx.fillRect(0, 0, w, h);

  ctx.translate(swayX, swayY);

  // Upper transom window showing blue-to-sunset sky (y: 4%..17%)
  const skyGrad = ctx.createLinearGradient(0, h * 0.04, 0, h * 0.17);
  skyGrad.addColorStop(0, "#2f6db8");
  skyGrad.addColorStop(0.65, "#78b1e2");
  skyGrad.addColorStop(1, "#eba972");
  ctx.fillStyle = skyGrad;
  ctx.fillRect(w * 0.1, h * 0.04, w * 0.8, h * 0.13);
  ctx.strokeStyle = "#48423b";
  ctx.lineWidth = 4;
  ctx.strokeRect(w * 0.1, h * 0.04, w * 0.8, h * 0.13);

  // Countertop (y: 66%)
  ctx.fillStyle = "#47413a";
  ctx.fillRect(w * 0.39, h * 0.65, w * 0.62, h * 0.04);
  ctx.fillStyle = "#6c6255";
  ctx.fillRect(w * 0.39, h * 0.69, w * 0.62, h * 0.32);

  // Refrigerator (left column, x: 5%..39%, y: 20%..76%)
  const fridgeGrad = ctx.createLinearGradient(w * 0.05, 0, w * 0.39, 0);
  fridgeGrad.addColorStop(0, "#f2eee6");
  fridgeGrad.addColorStop(1, "#d5cec2");
  ctx.fillStyle = fridgeGrad;
  roundRect(ctx, w * 0.05, h * 0.2, w * 0.34, h * 0.56, 12);
  ctx.fill();
  ctx.strokeStyle = "#91897d";
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(w * 0.05, h * 0.39);
  ctx.lineTo(w * 0.39, h * 0.39);
  ctx.stroke();
  ctx.fillStyle = "#877f75";
  ctx.fillRect(w * 0.34, h * 0.27, 6, h * 0.08);
  ctx.fillRect(w * 0.34, h * 0.43, 6, h * 0.11);

  // Microwave Oven on shelf (x: 44%..92%, y: 22%..42%)
  ctx.fillStyle = "#2b323b";
  roundRect(ctx, w * 0.44, h * 0.22, w * 0.48, h * 0.2, 10);
  ctx.fill();
  ctx.fillStyle = "#161d24";
  roundRect(ctx, w * 0.47, h * 0.245, w * 0.3, h * 0.15, 5);
  ctx.fill();
  ctx.strokeStyle = "#4b5563";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Digital timer
  ctx.fillStyle = "#1c382f";
  ctx.fillRect(w * 0.8, h * 0.255, w * 0.09, h * 0.032);
  ctx.fillStyle = "#7be0b4";
  ctx.font = "600 11px monospace";
  ctx.fillText("1:30", w * 0.81, h * 0.277);

  // Induction burner glass + Steel Pot of Water (x: 46%..74%, y: 47%..63%)
  ctx.fillStyle = "#1c222a";
  ctx.fillRect(w * 0.43, h * 0.625, w * 0.33, h * 0.025);
  ctx.fillStyle = "#9fa9b3";
  roundRect(ctx, w * 0.48, h * 0.5, w * 0.24, h * 0.13, 6);
  ctx.fill();
  ctx.strokeStyle = "#5c6670";
  ctx.lineWidth = 2;
  ctx.stroke();
  // Animated steam wisps
  ctx.strokeStyle = "rgba(255,255,255,0.62)";
  ctx.lineWidth = 2.5;
  for (let i = 0; i < 3; i++) {
    const bx = w * (0.54 + i * 0.06);
    const wave = Math.sin(timeMs / 400 + i * 1.4) * 5;
    ctx.beginPath();
    ctx.moveTo(bx, h * 0.49);
    ctx.quadraticCurveTo(bx + wave, h * 0.455, bx - wave * 0.6, h * 0.425);
    ctx.stroke();
  }

  // Iced Glass of Water with bent straw (x: 77%..94%, y: 50%..67%)
  ctx.fillStyle = "rgba(128,196,238,0.48)";
  ctx.beginPath();
  ctx.moveTo(w * 0.78, h * 0.51);
  ctx.lineTo(w * 0.93, h * 0.51);
  ctx.lineTo(w * 0.91, h * 0.65);
  ctx.lineTo(w * 0.8, h * 0.65);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#eef6fb";
  ctx.lineWidth = 2;
  ctx.stroke();
  // Refracted straw
  ctx.strokeStyle = "#f2ca5c";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(w * 0.9, h * 0.465);
  ctx.lineTo(w * 0.855, h * 0.555);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(w * 0.843, h * 0.562);
  ctx.lineTo(w * 0.825, h * 0.642);
  ctx.stroke();

  ctx.restore();
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Generates realistic jittered Stage 1 detections corresponding to the simulated mobile stream
 * so the real IoUTracker + 1-Euro Filter + N=3/M=5 Hysteresis are exercised end-to-end.
 */
export function sampleSimulatedDetections(
  timeMs: number,
  stage1Objects: Stage1ObjectEntry[],
  maxAge = 99
): { detections: RawDetection[]; filteredByAgeCount: number } {
  const byId = new Map(stage1Objects.map((o) => [o.object, o]));
  const swayX = (Math.sin(timeMs / 950) * 4.5) / 390;
  const swayY = (Math.cos(timeMs / 1200) * 3.5) / 844;

  const detections: RawDetection[] = [];
  let filteredByAgeCount = 0;

  for (const item of SIMULATED_MOBILE_OBJECTS) {
    const entry = byId.get(item.ontologyObject);
    if (!entry) continue;
    if (entry.min_age > maxAge) {
      filteredByAgeCount += 1;
      continue;
    }
    const jitterX = Math.sin(timeMs * 0.043 + item.baseBox.x * 20) * 0.006;
    const jitterY = Math.cos(timeMs * 0.051 + item.baseBox.y * 20) * 0.006;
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
