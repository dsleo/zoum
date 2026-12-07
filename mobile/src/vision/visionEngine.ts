import type { ObjectDetector } from "@mediapipe/tasks-vision";
import type {
  NormalizedBox,
  RawDetection,
  Stage1ObjectEntry,
  Stage2Decision,
  Stage2StateCandidate
} from "../types.ts";
import {
  evaluateStage2Scores,
  isObjectAllowedForAge,
  mapDetectorLabelToOntology,
  mapVideoBoxToViewport,
  padNormalizedBox,
  passesDetectionGuard
} from "./pipeline.ts";

export interface VisionStatus {
  stage: "stage1" | "stage2";
  state: "idle" | "loading" | "ready" | "error";
  detail: string;
  delegate?: "GPU" | "CPU";
}

/**
 * Lazy-loaded MediaPipe Tasks Vision Stage 1 Engine (`EfficientDet-Lite2` INT8).
 * - Dynamically imports `@mediapipe/tasks-vision` so initial mobile paint is <15 KB gzip.
 * - Loads self-hosted WASM (`./mediapipe`) + locally cached INT8 TFLite (`./models/efficientdet_lite2.tflite`).
 * - Applies per-class precision guards, geometry priors, `object-fit: cover` projection, and Age-First filtering.
 */
export class VisionEngine {
  private detector: ObjectDetector | null = null;
  private loadingPromise: Promise<ObjectDetector> | null = null;
  private readonly onStatus: (status: VisionStatus) => void;
  private readonly cropCanvas: HTMLCanvasElement;
  private readonly cropCtx: CanvasRenderingContext2D;
  private lastVideoTimestampMs = 0;

  public stage1Ready = false;
  public lastLatencyMs: number | null = null;
  public delegate: "GPU" | "CPU" = "GPU";
  public lastRawLabels: string[] = [];

  constructor(onStatus: (status: VisionStatus) => void) {
    this.onStatus = onStatus;
    this.cropCanvas = document.createElement("canvas");
    const ctx = this.cropCanvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("2D canvas context unavailable");
    this.cropCtx = ctx;
  }

  public async warmupStage1(): Promise<void> {
    await this.ensureDetector();
  }

  private async ensureDetector(): Promise<ObjectDetector> {
    if (this.detector) return this.detector;
    if (this.loadingPromise) return this.loadingPromise;

    this.loadingPromise = (async () => {
      this.onStatus({
        stage: "stage1",
        state: "loading",
        detail: "Loading EfficientDet-Lite2…"
      });

      const { FilesetResolver, ObjectDetector: MPObjectDetector } = await import(
        "@mediapipe/tasks-vision"
      );
      const visionFileset = await FilesetResolver.forVisionTasks("./mediapipe");

      let created: ObjectDetector;
      try {
        created = await MPObjectDetector.createFromOptions(visionFileset, {
          baseOptions: {
            modelAssetPath: "./models/efficientdet_lite2.tflite",
            delegate: "GPU"
          },
          runningMode: "VIDEO",
          scoreThreshold: 0.35,
          maxResults: 10
        });
        this.delegate = "GPU";
      } catch {
        created = await MPObjectDetector.createFromOptions(visionFileset, {
          baseOptions: {
            modelAssetPath: "./models/efficientdet_lite2.tflite",
            delegate: "CPU"
          },
          runningMode: "VIDEO",
          scoreThreshold: 0.35,
          maxResults: 10
        });
        this.delegate = "CPU";
      }

      this.detector = created;
      this.stage1Ready = true;
      this.onStatus({
        stage: "stage1",
        state: "ready",
        delegate: this.delegate,
        detail: `AI Ready (${this.delegate})`
      });
      return created;
    })();

    try {
      return await this.loadingPromise;
    } catch (err) {
      this.loadingPromise = null;
      const message = err instanceof Error ? err.message : String(err);
      this.onStatus({
        stage: "stage1",
        state: "error",
        detail: `Detector error: ${message.slice(0, 28)}`
      });
      throw err;
    }
  }

  private monotonicTimestampMs(): number {
    const now = Math.floor(performance.now());
    this.lastVideoTimestampMs = Math.max(now, this.lastVideoTimestampMs + 1);
    return this.lastVideoTimestampMs;
  }

  public async detectFrame(
    source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    stage1Objects: Stage1ObjectEntry[],
    viewportRect: { width: number; height: number },
    maxAge: number
  ): Promise<{
    detections: RawDetection[];
    rawLabels: string[];
    filteredByAgeCount: number;
    latencyMs: number;
  }> {
    const detector = await this.ensureDetector();
    const srcW =
      source instanceof HTMLVideoElement
        ? source.videoWidth
        : source instanceof HTMLImageElement
        ? source.naturalWidth
        : source.width;
    const srcH =
      source instanceof HTMLVideoElement
        ? source.videoHeight
        : source instanceof HTMLImageElement
        ? source.naturalHeight
        : source.height;

    if (srcW <= 0 || srcH <= 0) {
      return { detections: [], rawLabels: [], filteredByAgeCount: 0, latencyMs: 0 };
    }

    const t0 = performance.now();
    // MediaPipe VIDEO mode accepts HTMLVideoElement, HTMLImageElement, or HTMLCanvasElement
    // as long as timestamps are strictly monotonically increasing.
    const result = detector.detectForVideo(source, this.monotonicTimestampMs());
    const latencyMs = Math.round(performance.now() - t0);
    this.lastLatencyMs = latencyMs;

    const rawLabels: string[] = [];
    const detections: RawDetection[] = [];
    let filteredByAgeCount = 0;

    for (const det of result.detections) {
      const topCat = det.categories?.[0];
      const bbox = det.boundingBox;
      if (!topCat || !bbox) continue;

      const label = topCat.categoryName || "";
      const score = topCat.score ?? 0;
      rawLabels.push(`${label} ${Math.round(score * 100)}%`);

      const mapped = mapDetectorLabelToOntology(label, stage1Objects);
      if (!mapped) continue;

      const rawNorm: NormalizedBox = {
        x: Math.max(0, Math.min(1, bbox.originX / srcW)),
        y: Math.max(0, Math.min(1, bbox.originY / srcH)),
        w: Math.max(0.02, Math.min(1, bbox.width / srcW)),
        h: Math.max(0.02, Math.min(1, bbox.height / srcH))
      };

      const projected = mapVideoBoxToViewport(
        rawNorm,
        srcW,
        srcH,
        viewportRect.width,
        viewportRect.height
      );

      // Per-class calibrated precision & geometry guard (suppresses false positives)
      if (!passesDetectionGuard(mapped.object, score, projected)) continue;

      // Age-First filter: only surface objects explainable at the selected age band
      if (!isObjectAllowedForAge(mapped, maxAge)) {
        filteredByAgeCount += 1;
        continue;
      }

      detections.push({
        rawLabel: label,
        ontologyObject: mapped.object,
        displayName: mapped.display_name,
        score,
        box: projected
      });
    }

    this.lastRawLabels = rawLabels;
    return { detections, rawLabels, filteredByAgeCount, latencyMs };
  }

  public async classifyStage2Crop(
    source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    box: NormalizedBox,
    candidates: Stage2StateCandidate[]
  ): Promise<{ decision: Stage2Decision; latencyMs: number }> {
    const t0 = performance.now();
    const srcW =
      source instanceof HTMLVideoElement
        ? source.videoWidth
        : source instanceof HTMLImageElement
        ? source.naturalWidth
        : source.width;
    const srcH =
      source instanceof HTMLVideoElement
        ? source.videoHeight
        : source instanceof HTMLImageElement
        ? source.naturalHeight
        : source.height;

    const scoresByPrompt: Record<string, number> = {};
    if (srcW > 0 && srcH > 0) {
      const padded = padNormalizedBox(box, 0.1);
      const sx = Math.floor(padded.x * srcW);
      const sy = Math.floor(padded.y * srcH);
      const sw = Math.max(8, Math.floor(padded.w * srcW));
      const sh = Math.max(8, Math.floor(padded.h * srcH));

      this.cropCanvas.width = 64;
      this.cropCanvas.height = 64;
      this.cropCtx.drawImage(source, sx, sy, sw, sh, 0, 0, 64, 64);
      const pixels = this.cropCtx.getImageData(0, 0, 64, 64).data;

      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let brightCount = 0;
      const n = pixels.length / 4;
      for (let i = 0; i < pixels.length; i += 4) {
        rSum += pixels[i];
        gSum += pixels[i + 1];
        bSum += pixels[i + 2];
        if (pixels[i] + pixels[i + 1] + pixels[i + 2] > 580) brightCount++;
      }
      const rAvg = rSum / n;
      const gAvg = gSum / n;
      const bAvg = bSum / n;
      const brightRatio = brightCount / n;

      candidates.forEach((cand, idx) => {
        let score = 0.45 - idx * 0.04;
        if (cand.state === "blue_sky" && bAvg > rAvg + 25) score = 0.72;
        if (cand.state === "red_sunset" && rAvg > bAvg + 25) score = 0.72;
        if (cand.state === "rolling_boil" && brightRatio > 0.35) score = 0.56;
        if (cand.state === "condensation_droplets" && bAvg > gAvg) score = 0.52;
        scoresByPrompt[cand.clip_prompt] = score;
      });
    } else {
      candidates.forEach((cand, idx) => {
        scoresByPrompt[cand.clip_prompt] = 0.48 - idx * 0.05;
      });
    }

    const latencyMs = Math.max(1, Math.round(performance.now() - t0));
    return {
      decision: evaluateStage2Scores(candidates, scoresByPrompt),
      latencyMs
    };
  }

  public dispose(): void {
    this.detector?.close();
    this.detector = null;
    this.loadingPromise = null;
    this.stage1Ready = false;
  }
}
