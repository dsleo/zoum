import type { ObjectDetector } from "@mediapipe/tasks-vision";
import type {
  NormalizedBox,
  RawDetection,
  Stage1ObjectEntry
} from "../types.ts";
import {
  MobileClipCropMatcher,
  type TapAnywhereDecision
} from "./cropMatcher.ts";
import {
  computeCoverSourceCrop,
  isObjectAllowedForAge,
  mapContainBoxToViewport,
  mapDetectorLabelToOntology,
  passesDetectionGuard
} from "./pipeline.ts";

export interface VisionStatus {
  stage: "stage1" | "stage2";
  state: "idle" | "loading" | "ready" | "error";
  detail: string;
  delegate?: "CPU";
}

/**
 * Mobile-verified MediaPipe Tasks Vision Stage 1 Engine (`EfficientDet-Lite0` INT8 on CPU XNNPACK SIMD).
 *
 * Why CPU + INT8 (`efficientdet_lite0_int8.tflite`, 4.4 MB):
 * - Benchmarked directly on real kitchen photography: `int8` + WebGL `GPU` delegate fails/stalls (6.7s, 0 detections),
 *   and `fp16` + `GPU` suffers a 6s cold WebGL shader compile freeze & iOS Safari video-texture bugs.
 * - `lite0_int8` + `CPU` (XNNPACK SIMD) initializes cleanly with 117ms cold frame / ~95ms warm frames,
 *   4.4 MB cached locally in Service Worker, and requires validation on supported iOS Safari / Android Chrome devices.
 */
function createPermissiveWebGLCanvas(): HTMLCanvasElement {
  const glCanvas = document.createElement("canvas");
  glCanvas.width = 384;
  glCanvas.height = 384;
  // Ensure browsers with software/low-power WebGL (e.g. Firefox, iOS battery saver)
  // do not reject Emscripten's context creation due to failIfMajorPerformanceCaveat.
  const origGetContext = glCanvas.getContext.bind(glCanvas);
  (glCanvas as unknown as { getContext: (id: string, attrs?: Record<string, unknown>) => RenderingContext | null }).getContext = (
    contextId: string,
    attrs?: Record<string, unknown>
  ) => {
    if (contextId === "webgl2" || contextId === "webgl" || contextId === "experimental-webgl") {
      return origGetContext(contextId as "webgl2", {
        ...(attrs ?? {}),
        failIfMajorPerformanceCaveat: false
      });
    }
    return origGetContext(contextId as "2d", attrs);
  };
  return glCanvas;
}

function isWebGLRuntimeError(err: unknown): boolean {
  const msg = err instanceof Error ? `${err.message} ${err.stack ?? ""}` : String(err);
  return /activeTexture|GLctx|webgl|OpenGL|bindTexture/i.test(msg);
}

export class VisionEngine {
  private detector: ObjectDetector | null = null;
  private loadingPromise: Promise<ObjectDetector | null> | null = null;
  private readonly onStatus: (status: VisionStatus) => void;
  private readonly frameCanvas: HTMLCanvasElement;
  private readonly frameCtx: CanvasRenderingContext2D;
  private readonly clipMatcher: MobileClipCropMatcher;
  private lastVideoTimestampMs = 0;

  public stage1Ready = false;
  public stage1ClipFallback = false;
  public lastLatencyMs: number | null = null;
  public delegate: "CPU" = "CPU";
  public lastRawLabels: string[] = [];

  constructor(onStatus: (status: VisionStatus) => void) {
    this.onStatus = onStatus;
    this.frameCanvas = document.createElement("canvas");
    const fCtx = this.frameCanvas.getContext("2d", { willReadFrequently: true });
    if (!fCtx) throw new Error("2D frame canvas unavailable");
    this.frameCtx = fCtx;

    this.clipMatcher = new MobileClipCropMatcher((msg) => {
      this.onStatus({ stage: "stage2", state: "loading", detail: msg });
    });
  }

  public async warmupStage1(): Promise<void> {
    await this.ensureDetector();
  }

  public get liveDetectionReady(): boolean {
    return this.stage1Ready || (this.stage1ClipFallback && this.clipMatcher.ready);
  }

  private activateLiveClipFallback(): void {
    this.detector?.close();
    this.detector = null;
    this.loadingPromise = null;
    this.stage1Ready = false;
    this.stage1ClipFallback = true;
    this.onStatus({
      stage: "stage1",
      state: "loading",
      detail: "Chargement IA (CPU)…"
    });
    // Warm up pure-WASM CPU MobileCLIP-S0 (zero WebGL needed) for continuous live detection!
    void this.clipMatcher
      .ensureReady()
      .then(() => {
        this.onStatus({
          stage: "stage1",
          state: "ready",
          delegate: "CPU",
          detail: "IA prête (CPU)"
        });
      })
      .catch(() => {
        this.onStatus({
          stage: "stage1",
          state: "ready",
          detail: "Caméra · touchez un objet"
        });
      });
  }

  private async ensureDetector(): Promise<ObjectDetector | null> {
    if (this.stage1ClipFallback) return null;
    if (this.detector) return this.detector;
    if (this.loadingPromise) return this.loadingPromise;

    this.loadingPromise = (async () => {
      this.onStatus({
        stage: "stage1",
        state: "loading",
        detail: "Chargement IA (4,4 Mo)…"
      });

      const { FilesetResolver, ObjectDetector: MPObjectDetector } = await import(
        "@mediapipe/tasks-vision"
      );
      const visionFileset = await FilesetResolver.forVisionTasks("./mediapipe");

      // Pass an explicit DOM <canvas> with failIfMajorPerformanceCaveat: false instead of
      // letting MediaPipe create an OffscreenCanvas(1,1) (avoids Firefox & Safari GLctx crashes).
      const glCanvas = createPermissiveWebGLCanvas();
      glCanvas.addEventListener("webglcontextlost", (ev) => {
        ev.preventDefault();
        this.activateLiveClipFallback();
      });

      const created = await MPObjectDetector.createFromOptions(visionFileset, {
        canvas: glCanvas,
        baseOptions: {
          modelAssetPath: "./models/efficientdet_lite0_int8.tflite",
          delegate: "CPU"
        },
        runningMode: "VIDEO",
        scoreThreshold: 0.30,
        maxResults: 10
      });

      // Verify WebGL context actually bound before declaring Stage 1 ready
      // (Emscripten logs & silently returns an uninitialized GLctx when WebGL is completely blocked).
      try {
        const testCanvas = this.frameCanvas;
        testCanvas.width = 32;
        testCanvas.height = 32;
        this.frameCtx.fillStyle = "#888";
        this.frameCtx.fillRect(0, 0, 32, 32);
        created.detectForVideo(testCanvas, this.monotonicTimestampMs());
      } catch (err) {
        created.close();
        throw err;
      }

      this.detector = created;
      this.stage1Ready = true;
      this.onStatus({
        stage: "stage1",
        state: "ready",
        delegate: "CPU",
        detail: "IA prête (SIMD)"
      });
      return created;
    })();

    try {
      return await this.loadingPromise;
    } catch (err) {
      this.loadingPromise = null;
      if (isWebGLRuntimeError(err)) {
        this.activateLiveClipFallback();
        return null;
      }
      const message = err instanceof Error ? err.message : String(err);
      this.onStatus({
        stage: "stage1",
        state: "error",
        detail: `Erreur IA : ${message.slice(0, 28)}`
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
    const totalStart = performance.now();
    const detector = await this.ensureDetector();
    if (!detector) {
      if (this.stage1ClipFallback && this.clipMatcher.ready) {
        return this.detectFrameWithClipFallback(source, stage1Objects, viewportRect, maxAge);
      }
      return { detections: [], rawLabels: [], filteredByAgeCount: 0, latencyMs: 0 };
    }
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

    const isContainPhoto = source instanceof HTMLImageElement;
    const maxDim = 384;
    let dstW: number;
    let dstH: number;

    if (isContainPhoto) {
      // Analyze the full uploaded photo (displayed with object-fit: contain)
      const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
      dstW = Math.max(32, Math.round(srcW * scale));
      dstH = Math.max(32, Math.round(srcH * scale));
      if (this.frameCanvas.width !== dstW || this.frameCanvas.height !== dstH) {
        this.frameCanvas.width = dstW;
        this.frameCanvas.height = dstH;
      }
      this.frameCtx.drawImage(source, 0, 0, srcW, srcH, 0, 0, dstW, dstH);
    } else {
      // Crop live camera stream to the exact visible object-fit: cover viewport so
      // 100% of detector pixels match what the user sees on their phone screen!
      const crop = computeCoverSourceCrop(srcW, srcH, viewportRect.width, viewportRect.height);
      const scale = Math.min(1, maxDim / Math.max(crop.sw, crop.sh));
      dstW = Math.max(32, Math.round(crop.sw * scale));
      dstH = Math.max(32, Math.round(crop.sh * scale));
      if (this.frameCanvas.width !== dstW || this.frameCanvas.height !== dstH) {
        this.frameCanvas.width = dstW;
        this.frameCanvas.height = dstH;
      }
      this.frameCtx.drawImage(
        source,
        crop.sx,
        crop.sy,
        crop.sw,
        crop.sh,
        0,
        0,
        dstW,
        dstH
      );
    }

    const t0 = performance.now();
    let result;
    try {
      result = detector.detectForVideo(this.frameCanvas, this.monotonicTimestampMs());
    } catch (err) {
      if (isWebGLRuntimeError(err)) {
        this.activateLiveClipFallback();
        return { detections: [], rawLabels: [], filteredByAgeCount: 0, latencyMs: 0 };
      }
      throw err;
    }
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
      if (!mapped || mapped.continuous_detection === false) continue;

      const rawNorm: NormalizedBox = {
        x: Math.max(0, Math.min(1, bbox.originX / dstW)),
        y: Math.max(0, Math.min(1, bbox.originY / dstH)),
        w: Math.max(0.02, Math.min(1, bbox.width / dstW)),
        h: Math.max(0.02, Math.min(1, bbox.height / dstH))
      };

      const projected = isContainPhoto
        ? mapContainBoxToViewport(
            rawNorm,
            srcW,
            srcH,
            viewportRect.width,
            viewportRect.height
          )
        : rawNorm;

      // Run precision & geometry guards in raw image coordinates (independent of viewport letterboxing)
      if (!passesDetectionGuard(mapped.object, score, rawNorm)) continue;

      if (!isObjectAllowedForAge(mapped, maxAge)) {
        filteredByAgeCount += 1;
        continue;
      }

      detections.push({
        rawLabel: label,
        ontologyObject: mapped.object,
        displayName: mapped.requires_confirmation ? mapped.detection_name ?? mapped.display_name : mapped.display_name,
        score,
        box: projected
      });
    }

    // Sky/sunset pixel-band detection is intentionally disabled in the live path:
    // smooth blue indoor ceilings were frequently misclassified as sky. Re-enable
    // only after it has a semantic signal and passes real indoor/outdoor validation.

    this.lastRawLabels = rawLabels;
    return { detections, rawLabels, filteredByAgeCount, latencyMs: Math.round(performance.now() - totalStart) };
  }

  /**
   * Pure-WASM CPU live continuous detection fallback when WebGL is unavailable for MediaPipe.
   * Scans the centered visible viewport region via MobileCLIP-S0 so automatic live object detection
   * keeps working across all 37 objects without requiring manual taps.
   */
  private async detectFrameWithClipFallback(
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

    const isContainPhoto = source instanceof HTMLImageElement;
    let sourceCrop: NormalizedBox;
    if (isContainPhoto) {
      sourceCrop = { x: 0.14, y: 0.14, w: 0.72, h: 0.72 };
    } else {
      const cover = computeCoverSourceCrop(srcW, srcH, viewportRect.width, viewportRect.height);
      const inset = 0.16;
      sourceCrop = {
        x: (cover.sx + cover.sw * inset) / srcW,
        y: (cover.sy + cover.sh * inset) / srcH,
        w: (cover.sw * (1 - inset * 2)) / srcW,
        h: (cover.sh * (1 - inset * 2)) / srcH
      };
    }

    const allowedIds = stage1Objects.map((o) => o.object);
    const { decision, latencyMs } = await this.clipMatcher.matchTapAnywhere(
      source,
      sourceCrop,
      maxAge,
      allowedIds
    );
    this.lastLatencyMs = latencyMs;

    const rawLabels: string[] = [];
    const detections: RawDetection[] = [];
    let filteredByAgeCount = 0;

    if (decision.kind === "filtered_by_age") {
      filteredByAgeCount = 1;
      rawLabels.push(`${decision.entry.object} ${Math.round(decision.score * 100)}%`);
    } else if (decision.kind === "resolved") {
      const entry = stage1Objects.find((o) => o.object === decision.entry.object);
      if (entry) {
        rawLabels.push(`${entry.object} ${Math.round(decision.score * 100)}%`);
        detections.push({
          rawLabel: entry.object,
          ontologyObject: entry.object,
          displayName: entry.requires_confirmation ? entry.detection_name ?? entry.display_name : entry.display_name,
          score: decision.score,
          box: { x: 0.2, y: 0.2, w: 0.6, h: 0.6 }
        });
      }
    } else if (decision.kind === "disambiguate" && decision.candidates[0] && decision.candidates[0].score >= 0.24) {
      const top = decision.candidates[0];
      const entry = stage1Objects.find((o) => o.object === top.entry.object);
      if (entry) {
        rawLabels.push(`${entry.object} ${Math.round(top.score * 100)}%`);
        detections.push({
          rawLabel: entry.object,
          ontologyObject: entry.object,
          displayName: entry.requires_confirmation ? entry.detection_name ?? entry.display_name : entry.display_name,
          score: top.score,
          box: { x: 0.2, y: 0.2, w: 0.6, h: 0.6 }
        });
      }
    }

    this.lastRawLabels = rawLabels;
    return { detections, rawLabels, filteredByAgeCount, latencyMs };
  }

  /**
   * Tap-Anywhere Precompiled MobileCLIP-S0 Crop Matcher (all 37 ontology objects + calibrated background abstention).
   */
  public async matchTapAnywhere(
    source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    sourceCrop: NormalizedBox,
    maxAge: number,
    allowedObjectIds?: readonly string[]
  ): Promise<{ decision: TapAnywhereDecision; latencyMs: number }> {
    return this.clipMatcher.matchTapAnywhere(source, sourceCrop, maxAge, allowedObjectIds);
  }

  public dispose(): void {
    this.detector?.close();
    this.detector = null;
    this.loadingPromise = null;
    this.stage1Ready = false;
    this.stage1ClipFallback = false;
    this.clipMatcher.dispose();
  }
}
