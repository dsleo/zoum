import type * as ORT from "onnxruntime-web";
import type {
  ClassCandidate,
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
  passesDetectionGuard,
  viewportTapToSourceCrop
} from "./pipeline.ts";
import {
  computeLetterbox,
  decodeYoloOutput,
  YOLO_INPUT_SIZE,
  YOLO_LETTERBOX_RGB
} from "./yoloDecoder.ts";

export interface VisionStatus {
  stage: "stage1" | "stage2";
  state: "idle" | "loading" | "ready" | "error";
  detail: string;
  delegate?: "CPU";
}

export interface TapMatchResult {
  object: string;
  displayName: string;
  score: number;
  box: NormalizedBox;
  latencyMs: number;
  decision: Extract<TapAnywhereDecision, { kind: "resolved" }>;
}

export interface CenterReticleOptions {
  maxAge?: number;
  viewportRect?: { width: number; height: number };
  cropFraction?: number;
  minCosine?: number;
  autoResolveCosine?: number;
  autoResolveMargin?: number;
}

const YOLO_MODEL_URL = "./models/zoum_yolo26n_v3_384_fp16.onnx";
const YOLO_RAW_CONF_FLOOR = 0.36;
const YOLO_NMS_IOU = 0.35;
const YOLO_CROSS_CLASS_IOU = 0.50;
const YOLO_MAX_RESULTS = 6;

function getSourceDimensions(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement
): { width: number; height: number; isImage: boolean } {
  if (typeof HTMLVideoElement !== "undefined" && source instanceof HTMLVideoElement) {
    return { width: source.videoWidth, height: source.videoHeight, isImage: false };
  }
  if (typeof HTMLImageElement !== "undefined" && source instanceof HTMLImageElement) {
    return { width: source.naturalWidth, height: source.naturalHeight, isImage: true };
  }
  return { width: source.width, height: source.height, isImage: false };
}

/**
 * Unified Pure-WASM ONNX Stage 1 Engine (`zoum_yolo26n_v3_384_fp16.onnx`, 4.95 MB, 39 Zoum classes).
 *
 * Runs single-threaded `onnxruntime-web` WASM SIMD (zero MediaPipe, zero WebGL context-loss hazards):
 * - ~56 ms median per 384x384 frame on Apple M2 single-threaded Chromium WASM (faster than EfficientDet-Lite0)
 * - Live bounding-box detection & instant X-Ray tracking across all 39 physical Zoum objects
 * - Retains lazy-loaded `MobileCLIP-S0` for `sky`, Tap-Anywhere, and Steady-Reticle fallback
 */
export class VisionEngine {
  private yoloSession: ORT.InferenceSession | null = null;
  private ortModule: typeof ORT | null = null;
  private loadingPromise: Promise<ORT.InferenceSession | null> | null = null;
  private runQueue: Promise<unknown> = Promise.resolve();
  private readonly onStatus: (status: VisionStatus) => void;
  private readonly frameCanvas: HTMLCanvasElement;
  private readonly frameCtx: CanvasRenderingContext2D;
  /** Reusable 1.77 MB CHW float32 buffer (3 × 384 × 384) to eliminate per-frame GC churn. */
  private readonly inputTensorData = new Float32Array(3 * YOLO_INPUT_SIZE * YOLO_INPUT_SIZE);
  private readonly clipMatcher: MobileClipCropMatcher;
  private disposed = false;

  public stage1Ready = false;
  public stage1ClipFallback = false;
  public lastLatencyMs: number | null = null;
  public delegate: "CPU" = "CPU";
  public lastRawLabels: string[] = [];

  constructor(onStatus: (status: VisionStatus) => void) {
    this.onStatus = onStatus;
    this.frameCanvas = document.createElement("canvas");
    this.frameCanvas.width = YOLO_INPUT_SIZE;
    this.frameCanvas.height = YOLO_INPUT_SIZE;
    const fCtx = this.frameCanvas.getContext("2d", { willReadFrequently: true });
    if (!fCtx) throw new Error("2D frame canvas unavailable");
    this.frameCtx = fCtx;

    this.clipMatcher = new MobileClipCropMatcher(
      (msg) => {
        this.onStatus({ stage: "stage2", state: "loading", detail: msg });
      },
      (task) => this.enqueueRun(task)
    );
  }

  public async warmupStage1(): Promise<void> {
    await this.ensureDetector();
  }

  public get liveDetectionReady(): boolean {
    return this.stage1Ready || (this.stage1ClipFallback && this.clipMatcher.ready);
  }

  private enqueueRun<T>(task: () => Promise<T>): Promise<T> {
    const next = this.runQueue.then(task, task);
    this.runQueue = next.then(() => undefined, () => undefined);
    return next;
  }

  private activateLiveClipFallback(): void {
    const session = this.yoloSession;
    this.yoloSession = null;
    this.loadingPromise = null;
    this.stage1Ready = false;
    this.stage1ClipFallback = true;
    if (session && typeof session.release === "function") {
      void session.release().catch(() => {});
    }
    this.onStatus({
      stage: "stage1",
      state: "loading",
      detail: "Chargement IA (CPU)…"
    });
    void this.clipMatcher
      .ensureReady()
      .then(() => {
        if (!this.stage1ClipFallback || this.disposed) return;
        this.onStatus({
          stage: "stage1",
          state: "ready",
          delegate: "CPU",
          detail: "IA prête (CPU)"
        });
      })
      .catch(() => {
        if (!this.stage1ClipFallback || this.disposed) return;
        this.onStatus({
          stage: "stage1",
          state: "ready",
          detail: "Caméra · touche un objet"
        });
      });
  }

  private async ensureDetector(): Promise<ORT.InferenceSession | null> {
    if (this.disposed || this.stage1ClipFallback) return null;
    if (this.yoloSession) return this.yoloSession;
    if (this.loadingPromise) return this.loadingPromise;

    this.loadingPromise = (async () => {
      this.onStatus({
        stage: "stage1",
        state: "loading",
        detail: "Chargement IA (5 Mo)…"
      });

      const ortModule = (await import(
        /* @vite-ignore */ new URL("./ort/ort.wasm.min.mjs", window.location.href).href
      )) as typeof ORT;
      ortModule.env.wasm.wasmPaths = new URL("./ort/", window.location.href).href;
      ortModule.env.wasm.numThreads = 1;

      const session = await ortModule.InferenceSession.create(YOLO_MODEL_URL, {
        executionProviders: ["wasm"]
      });

      if (this.disposed) {
        if (typeof session.release === "function") {
          void session.release().catch(() => {});
        }
        return null;
      }

      this.ortModule = ortModule;
      this.yoloSession = session;
      this.stage1Ready = true;
      this.onStatus({
        stage: "stage1",
        state: "ready",
        delegate: "CPU",
        detail: "IA prête (39 objets)"
      });
      return session;
    })();

    try {
      return await this.loadingPromise;
    } catch (err) {
      this.loadingPromise = null;
      const message = err instanceof Error ? err.message : String(err);
      this.onStatus({
        stage: "stage1",
        state: "error",
        detail: `Erreur IA : ${message.slice(0, 28)}`
      });
      this.activateLiveClipFallback();
      return null;
    }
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
    const session = await this.ensureDetector();
    if (!session || !this.ortModule) {
      if (this.stage1ClipFallback && this.clipMatcher.ready) {
        return this.detectFrameWithClipFallback(source, stage1Objects, viewportRect, maxAge);
      }
      return { detections: [], rawLabels: [], filteredByAgeCount: 0, latencyMs: 0 };
    }

    const { width: srcW, height: srcH, isImage: isContainPhoto } = getSourceDimensions(source);
    if (srcW <= 0 || srcH <= 0) {
      return { detections: [], rawLabels: [], filteredByAgeCount: 0, latencyMs: 0 };
    }

    // Determine visible source rectangle (full image for contain photos; exact cover viewport for live video)
    const crop = isContainPhoto
      ? { sx: 0, sy: 0, sw: srcW, sh: srcH }
      : computeCoverSourceCrop(srcW, srcH, viewportRect.width, viewportRect.height);

    const letterbox = computeLetterbox(crop.sw, crop.sh, YOLO_INPUT_SIZE);
    if (this.frameCanvas.width !== YOLO_INPUT_SIZE || this.frameCanvas.height !== YOLO_INPUT_SIZE) {
      this.frameCanvas.width = YOLO_INPUT_SIZE;
      this.frameCanvas.height = YOLO_INPUT_SIZE;
    }

    // Draw aspect-preserving letterbox with standard YOLO gray padding (114, 114, 114)
    this.frameCtx.fillStyle = `rgb(${YOLO_LETTERBOX_RGB},${YOLO_LETTERBOX_RGB},${YOLO_LETTERBOX_RGB})`;
    this.frameCtx.fillRect(0, 0, YOLO_INPUT_SIZE, YOLO_INPUT_SIZE);
    this.frameCtx.drawImage(
      source,
      crop.sx,
      crop.sy,
      crop.sw,
      crop.sh,
      letterbox.padX,
      letterbox.padY,
      letterbox.resizedW,
      letterbox.resizedH
    );

    const rgba = this.frameCtx.getImageData(0, 0, YOLO_INPUT_SIZE, YOLO_INPUT_SIZE).data;
    const chw = this.inputTensorData;
    const planeSize = YOLO_INPUT_SIZE * YOLO_INPUT_SIZE;
    for (let i = 0; i < planeSize; i++) {
      const p = i * 4;
      chw[i] = rgba[p] * (1 / 255);
      chw[planeSize + i] = rgba[p + 1] * (1 / 255);
      chw[2 * planeSize + i] = rgba[p + 2] * (1 / 255);
    }

    const ort = this.ortModule;
    const { outData, outDims, inferMs } = await this.enqueueRun(async () => {
      if (!this.yoloSession) {
        return { outData: new Float32Array(0), outDims: [] as number[], inferMs: 0 };
      }
      const t0 = performance.now();
      const inputName = this.yoloSession.inputNames[0] ?? "images";
      const tensor = new ort.Tensor("float32", chw, [1, 3, YOLO_INPUT_SIZE, YOLO_INPUT_SIZE]);
      const outputs = await this.yoloSession.run({ [inputName]: tensor });
      const outName = this.yoloSession.outputNames[0] ?? "output0";
      const outTensor = outputs[outName];
      const inferMsLocal = Math.round(performance.now() - t0);
      return {
        outData: outTensor.data as Float32Array,
        outDims: [...outTensor.dims],
        inferMs: inferMsLocal
      };
    });

    this.lastLatencyMs = inferMs;

    const decoded = decodeYoloOutput(outData, outDims, letterbox, {
      confThreshold: YOLO_RAW_CONF_FLOOR,
      iouThreshold: YOLO_NMS_IOU,
      crossClassIouThreshold: YOLO_CROSS_CLASS_IOU,
      maxPerClass: 1,
      maxDetections: YOLO_MAX_RESULTS
    });

    const rawLabels: string[] = [];
    const detections: RawDetection[] = [];
    let filteredByAgeCount = 0;

    for (const det of decoded) {
      rawLabels.push(`${det.label} ${Math.round(det.score * 100)}%`);

      const mapped = mapDetectorLabelToOntology(det.label, stage1Objects);
      if (!mapped || mapped.continuous_detection === false) continue;

      const projected = isContainPhoto
        ? mapContainBoxToViewport(
            det.box,
            srcW,
            srcH,
            viewportRect.width,
            viewportRect.height
          )
        : det.box;

      if (!passesDetectionGuard(mapped.object, det.score, det.box, det.label)) continue;

      if (!isObjectAllowedForAge(mapped, maxAge)) {
        filteredByAgeCount += 1;
        continue;
      }

      const classCandidates: ClassCandidate[] = [];
      for (const tc of det.topClasses) {
        const candEntry = mapDetectorLabelToOntology(tc.label, stage1Objects);
        if (!candEntry || candEntry.continuous_detection === false) continue;
        if (!isObjectAllowedForAge(candEntry, maxAge)) continue;
        if (classCandidates.some((existing) => existing.ontologyObject === candEntry.object)) continue;
        classCandidates.push({
          ontologyObject: candEntry.object,
          displayName: candEntry.requires_confirmation
            ? candEntry.detection_name ?? candEntry.display_name
            : candEntry.display_name,
          score: tc.score
        });
      }

      detections.push({
        rawLabel: det.label,
        ontologyObject: mapped.object,
        displayName: mapped.requires_confirmation
          ? mapped.detection_name ?? mapped.display_name
          : mapped.display_name,
        score: det.score,
        box: projected,
        classCandidates: classCandidates.length > 0 ? classCandidates : undefined
      });
    }

    this.lastRawLabels = rawLabels;
    return {
      detections,
      rawLabels,
      filteredByAgeCount,
      latencyMs: Math.round(performance.now() - totalStart)
    };
  }

  /**
   * Pure-WASM CPU live continuous detection fallback if Stage 1 YOLO fails to initialize.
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
    const { width: srcW, height: srcH, isImage: isContainPhoto } = getSourceDimensions(source);
    if (srcW <= 0 || srcH <= 0) {
      return { detections: [], rawLabels: [], filteredByAgeCount: 0, latencyMs: 0 };
    }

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
          displayName: entry.requires_confirmation
            ? entry.detection_name ?? entry.display_name
            : entry.display_name,
          score: decision.score,
          box: { x: 0.2, y: 0.2, w: 0.6, h: 0.6 }
        });
      }
    }

    this.lastRawLabels = rawLabels;
    return { detections, rawLabels, filteredByAgeCount, latencyMs };
  }

  /**
   * Tap-Anywhere Precompiled MobileCLIP-S0 Crop Matcher (all 40 ontology objects + calibrated background abstention).
   */
  public async matchTapAnywhere(
    source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    sourceCrop: NormalizedBox,
    maxAge: number,
    allowedObjectIds?: readonly string[],
    rankingOptions?: {
      minCosine?: number;
      autoResolveCosine?: number;
      autoResolveMargin?: number;
    }
  ): Promise<{ decision: TapAnywhereDecision; latencyMs: number }> {
    // Download model & embeddings outside the WASM lock so live YOLO keeps running smoothly.
    if (typeof this.clipMatcher.ensureReady === "function") {
      await this.clipMatcher.ensureReady();
    }
    return this.enqueueRun(() =>
      this.clipMatcher.matchTapAnywhere(
        source,
        sourceCrop,
        maxAge,
        allowedObjectIds,
        rankingOptions
      )
    );
  }

  /**
   * Hands-free Steady-Reticle Auto-Assist across all 40 ontology objects (including `sky`).
   */
  public async classifyCenterReticle(
    source: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement,
    allowedObjectIds: readonly string[],
    options: CenterReticleOptions = {}
  ): Promise<TapMatchResult | null> {
    if (allowedObjectIds.length === 0) return null;

    const { width: srcW, height: srcH, isImage } = getSourceDimensions(source);
    if (srcW <= 0 || srcH <= 0) return null;

    const viewW = options.viewportRect?.width ?? srcW;
    const viewH = options.viewportRect?.height ?? srcH;
    const fitMode = isImage ? "contain" : "cover";

    const mapped = viewportTapToSourceCrop(
      0.5,
      0.5,
      srcW,
      srcH,
      viewW,
      viewH,
      fitMode,
      options.cropFraction ?? 0.42
    );
    if (!mapped) return null;

    const { decision, latencyMs } = await this.matchTapAnywhere(
      source,
      mapped.sourceCrop,
      options.maxAge ?? 99,
      allowedObjectIds,
      {
        minCosine: options.minCosine ?? 0.21,
        autoResolveCosine: options.autoResolveCosine ?? 0.265,
        autoResolveMargin: options.autoResolveMargin ?? 0.028
      }
    );

    if (decision.kind !== "resolved") return null;

    return {
      object: decision.entry.object,
      displayName: decision.entry.display_name,
      score: decision.score,
      box: mapped.viewportBox,
      latencyMs,
      decision
    };
  }

  /**
   * 1-Shot MobileCLIP-S0 tiebreaker for a hesitating tracked bounding box.
   * Restricted strictly to the track's 2–3 competing candidate classes so inference is
   * decisive when visual cues distinguish them, and abstains cleanly when genuinely ambiguous.
   */
  public async verifyTrackCandidates(
    source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    viewportBox: NormalizedBox,
    candidateObjectIds: readonly string[],
    viewportRect: { width: number; height: number },
    maxAge: number
  ): Promise<{ object: string; score: number; latencyMs: number } | null> {
    if (candidateObjectIds.length < 2) return null;

    const { width: srcW, height: srcH, isImage: isContainPhoto } = getSourceDimensions(source);
    if (srcW <= 0 || srcH <= 0) return null;

    // Expand crop slightly (+10% margin) around the tracked box so CLIP sees appliance context
    const padX = viewportBox.w * 0.1;
    const padY = viewportBox.h * 0.1;
    const vx1 = Math.max(0, viewportBox.x - padX);
    const vy1 = Math.max(0, viewportBox.y - padY);
    const vx2 = Math.min(1, viewportBox.x + viewportBox.w + padX);
    const vy2 = Math.min(1, viewportBox.y + viewportBox.h + padY);
    const vw = Math.max(0.05, vx2 - vx1);
    const vh = Math.max(0.05, vy2 - vy1);

    let sourceCrop: NormalizedBox;
    if (isContainPhoto) {
      sourceCrop = { x: vx1, y: vy1, w: vw, h: vh };
    } else {
      const cover = computeCoverSourceCrop(srcW, srcH, viewportRect.width, viewportRect.height);
      const sx1 = Math.max(0, Math.min(srcW, cover.sx + vx1 * cover.sw));
      const sy1 = Math.max(0, Math.min(srcH, cover.sy + vy1 * cover.sh));
      const sx2 = Math.max(0, Math.min(srcW, cover.sx + (vx1 + vw) * cover.sw));
      const sy2 = Math.max(0, Math.min(srcH, cover.sy + (vy1 + vh) * cover.sh));
      sourceCrop = {
        x: sx1 / srcW,
        y: sy1 / srcH,
        w: Math.max(0.04, (sx2 - sx1) / srcW),
        h: Math.max(0.04, (sy2 - sy1) / srcH)
      };
    }

    const { decision, latencyMs } = await this.matchTapAnywhere(
      source,
      sourceCrop,
      maxAge,
      candidateObjectIds,
      {
        minCosine: 0.21,
        autoResolveCosine: 0.255,
        autoResolveMargin: 0.032
      }
    );

    if (decision.kind === "resolved") {
      return {
        object: decision.entry.object,
        score: decision.score,
        latencyMs
      };
    }
    return null;
  }

  public dispose(): void {
    this.disposed = true;
    const session = this.yoloSession;
    this.yoloSession = null;
    this.ortModule = null;
    this.loadingPromise = null;
    this.stage1Ready = false;
    this.stage1ClipFallback = false;
    if (session && typeof session.release === "function") {
      void session.release().catch(() => {});
    }
    this.clipMatcher.dispose();
  }
}
