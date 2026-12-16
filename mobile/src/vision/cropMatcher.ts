import { fetchJson, fetchBytes } from "../network.ts";
import type * as ORT from "onnxruntime-web";
import type { NormalizedBox, Stage2Decision, Stage2StateCandidate } from "../types.ts";
import { padNormalizedBox } from "./pipeline.ts";

export interface Stage1EmbeddingEntry {
  index: number;
  object: string;
  display_name: string;
  min_age: number;
  is_background: boolean;
}

export interface Stage1EmbeddingMeta {
  model: string;
  manifest_sha256?: string;
  dtype: string;
  dim: number;
  count: number;
  entries: Stage1EmbeddingEntry[];
}

export interface Stage2EmbeddingEntry {
  index: number;
  state: string;
  mechanism_id: string;
  mechanism_title: string;
  visual_cue: string;
  min_age: number;
}

export interface Stage2EmbeddingMeta {
  model: string;
  manifest_sha256?: string;
  dtype: string;
  dim: number;
  count: number;
  multi_state_objects: Record<string, Stage2EmbeddingEntry[]>;
}

export type TapAnywhereDecision =
  | {
      kind: "resolved";
      entry: Stage1EmbeddingEntry;
      score: number;
      topCandidates: Array<{ entry: Stage1EmbeddingEntry; score: number }>;
    }
  | {
      kind: "disambiguate";
      candidates: Array<{ entry: Stage1EmbeddingEntry; score: number }>;
    }
  | {
      kind: "filtered_by_age";
      entry: Stage1EmbeddingEntry;
      score: number;
    }
  | {
      kind: "abstain";
      reason: string;
      topScore: number;
    };

export function dotProduct(
  matrix: Float32Array,
  rowIndex: number,
  vec: Float32Array,
  dim: number
): number {
  let sum = 0;
  const offset = rowIndex * dim;
  for (let i = 0; i < dim; i++) {
    sum += matrix[offset + i] * vec[i];
  }
  return sum;
}

/**
 * Pure, unit-tested Stage 1 Tap-Anywhere ranking against precompiled MobileCLIP-S0 embeddings.
 * Uses calibrated negative background classes to abstain honestly on blank walls/floors/furniture.
 */
export function rankStage1Embedding(
  imageEmb: Float32Array,
  matrix: Float32Array,
  entries: Stage1EmbeddingEntry[],
  dim: number,
  maxAge: number,
  options: {
    minCosine?: number;
    autoResolveCosine?: number;
    autoResolveMargin?: number;
    allowedObjectIds?: readonly string[];
  } = {}
): TapAnywhereDecision {
  const minCosine = options.minCosine ?? 0.195;
  const autoResolveCosine = options.autoResolveCosine ?? 0.245;
  const autoResolveMargin = options.autoResolveMargin ?? 0.022;

  const allowedObjectIds = options.allowedObjectIds
    ? new Set(options.allowedObjectIds)
    : null;
  // Keep the calibrated background prompts, but never let Stage 1 rank an object
  // that has no observable phenomenon in the currently selected corpus.
  const eligibleEntries = allowedObjectIds
    ? entries.filter((entry) => entry.is_background || allowedObjectIds.has(entry.object))
    : entries;
  const allScored = eligibleEntries.map((entry) => ({
    entry,
    score: dotProduct(matrix, entry.index, imageEmb, dim)
  }));
  allScored.sort((a, b) => b.score - a.score);

  if (allScored.length === 0) {
    return { kind: "abstain", reason: "Aucun vecteur précompilé chargé.", topScore: 0 };
  }

  const bestOverall = allScored[0];
  // Calibrated Abstention: background prompt won OR similarity below floor
  if (bestOverall.entry.is_background) {
    return {
      kind: "abstain",
      reason: "Ressemble plutôt à l'arrière-plan qu'à un objet scientifique répertorié.",
      topScore: bestOverall.score
    };
  }

  if (bestOverall.score < minCosine) {
    return {
      kind: "abstain",
      reason: "Ressemblance visuelle insuffisante sous le seuil calibré.",
      topScore: bestOverall.score
    };
  }

  // Age-First filter check on the genuinely matched object
  if (bestOverall.entry.min_age > maxAge) {
    return {
      kind: "filtered_by_age",
      entry: bestOverall.entry,
      score: bestOverall.score
    };
  }

  const allowedOntology = allScored.filter(
    (s) => !s.entry.is_background && s.entry.min_age <= maxAge
  );
  const top1 = allowedOntology[0];
  const top2 = allowedOntology[1];
  const margin = top2 ? top1.score - top2.score : 1.0;

  if (top1.score >= autoResolveCosine && margin >= autoResolveMargin) {
    return {
      kind: "resolved",
      entry: top1.entry,
      score: top1.score,
      topCandidates: allowedOntology.slice(0, 3)
    };
  }

  return {
    kind: "disambiguate",
    candidates: allowedOntology.slice(0, 3)
  };
}

/**
 * Pure, unit-tested Stage 2 multi-state visual ranking against precompiled MobileCLIP-S0 state embeddings.
 */
export function rankStage2Embeddings(
  imageEmb: Float32Array,
  matrix: Float32Array,
  stateEntries: Stage2EmbeddingEntry[],
  candidates: Stage2StateCandidate[],
  dim: number,
  options: { temperature?: number; autoResolveProb?: number; minMargin?: number } = {}
): Stage2Decision {
  const temperature = options.temperature ?? 0.05;
  const autoResolveProb = options.autoResolveProb ?? 0.68;
  const minMargin = options.minMargin ?? 0.2;

  const entryByKey = new Map(
    stateEntries.map((e) => [`${e.state}::${e.mechanism_id}`, e])
  );

  const rawSims: Array<{ candidate: Stage2StateCandidate; sim: number }> = [];
  for (const cand of candidates) {
    const e = entryByKey.get(`${cand.state}::${cand.mechanism_id}`);
    if (!e) continue;
    rawSims.push({
      candidate: cand,
      sim: dotProduct(matrix, e.index, imageEmb, dim)
    });
  }

  if (rawSims.length === 0) {
    return { kind: "abstain", reason: "Aucun état visuel précompilé pour cet objet." };
  }

  // Temperature-scaled softmax over candidate visual states
  const maxLogit = Math.max(...rawSims.map((r) => r.sim / temperature));
  const exps = rawSims.map((r) => Math.exp(r.sim / temperature - maxLogit));
  const expSum = exps.reduce((a, b) => a + b, 0);

  const ranked = rawSims
    .map((r, i) => ({ candidate: r.candidate, score: exps[i] / expSum }))
    .sort((a, b) => b.score - a.score);

  const top = ranked[0];
  const second = ranked[1];
  const margin = second ? top.score - second.score : 1.0;

  if (top.score >= autoResolveProb && margin >= minMargin) {
    return { kind: "resolved", chosen: top.candidate, score: top.score, ranked };
  }
  return { kind: "disambiguate", ranked: ranked.slice(0, 3) };
}

/**
 * Lazy-loaded MobileCLIP-S0 Vision-Only Engine (22.9 MB FP16 ONNX, ZERO text encoder on phone).
 * Runs ONLY on tap (never continuously), using single-threaded WASM for 100% iOS Safari safety.
 */
export class MobileClipCropMatcher {
  private session: ORT.InferenceSession | null = null;
  private ortModule: typeof ORT | null = null;
  private loadingPromise: Promise<void> | null = null;
  private runQueue: Promise<unknown> = Promise.resolve();

  private s1Meta: Stage1EmbeddingMeta | null = null;
  private s1Matrix: Float32Array | null = null;
  private s2Meta: Stage2EmbeddingMeta | null = null;
  private s2Matrix: Float32Array | null = null;

  private readonly cropCanvas: HTMLCanvasElement;
  private readonly cropCtx: CanvasRenderingContext2D;
  /** Reusable 768 KB CHW float32 input buffer (3 × 256 × 256) to avoid per-crop GC churn. */
  private readonly inputTensorData = new Float32Array(3 * 256 * 256);
  private readonly onStatus?: (msg: string) => void;
  private readonly runOrtExclusive?: <T>(task: () => Promise<T>) => Promise<T>;

  public ready = false;

  constructor(
    onStatus?: (msg: string) => void,
    runOrtExclusive?: <T>(task: () => Promise<T>) => Promise<T>
  ) {
    this.onStatus = onStatus;
    this.runOrtExclusive = runOrtExclusive;
    this.cropCanvas = document.createElement("canvas");
    this.cropCanvas.width = 256;
    this.cropCanvas.height = 256;
    const ctx = this.cropCanvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("2D crop canvas unavailable");
    this.cropCtx = ctx;
  }

  public async ensureReady(): Promise<void> {
    if (this.ready && this.session) return;
    if (this.loadingPromise) return this.loadingPromise;

    this.loadingPromise = (async () => {
      if (!globalThis.crypto?.subtle) {
        throw new Error("Le scan visuel nécessite une connexion HTTPS sécurisée.");
      }
      this.onStatus?.("Chargement scan…");

      const [ortModule, meta, binary, manifest, modelBytes] = await Promise.all([
        import(/* @vite-ignore */ new URL('./ort/ort.wasm.min.mjs', window.location.href).href),
        fetchJson<Stage1EmbeddingMeta>('./edge-bundle/stage1_embeddings.json'),
        fetchBytes('./edge-bundle/stage1_embeddings.bin'),
        fetchBytes('./edge-bundle/stage1_objects.json'),
        fetchBytes('./models/mobileclip_s0_vision_fp16.onnx')
      ]);
      const ort = ortModule as typeof ORT;
      const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', manifest))].map(x => x.toString(16).padStart(2, '0')).join('');
      if (meta.manifest_sha256 !== hash || binary.byteLength !== meta.count * meta.dim * 4 || meta.dim !== 512 || meta.entries.some((e, i) => e.index !== i)) throw new Error('Les fichiers du scan ne correspondent pas. Réessaie en ligne pour préparer les découvertes sur ton appareil.');
      ort.env.wasm.wasmPaths = new URL('./ort/', window.location.href).href;
      ort.env.wasm.numThreads = 1;
      this.ortModule = ort;
      this.s1Meta = meta;
      this.s1Matrix = new Float32Array(binary);
      if (!this.s1Matrix.every(Number.isFinite)) throw new Error('Les données du scan sont incomplètes.');

      const createSession = () =>
        ort.InferenceSession.create(new Uint8Array(modelBytes), {
          executionProviders: ["wasm"]
        });
      this.session = this.runOrtExclusive
        ? await this.runOrtExclusive(createSession)
        : await createSession();
      this.ready = true;
    })();

    try {
      await this.loadingPromise;
    } catch (err) {
      this.loadingPromise = null;
      throw err;
    }
  }

  private enqueueRun<T>(task: () => Promise<T>): Promise<T> {
    const next = this.runQueue.then(task, task);
    this.runQueue = next.then(() => undefined, () => undefined);
    return next;
  }

  /**
   * Extracts a square crop around `box` (normalized [0..1] in `source`), resizes to 256x256,
   * rescales to [0, 1] CHW (matching Xenova/mobileclip_s0 preprocessor_config.json),
   * and returns the L2-normalized 512-dim image embedding.
   */
  public async encodeCrop(
    source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    box: NormalizedBox,
    padRatio = 0.1
  ): Promise<{ embedding: Float32Array; latencyMs: number }> {
    await this.ensureReady();

    return this.enqueueRun(async () => {
      const session = this.session;
      const ort = this.ortModule;
      if (!session || !ort) {
        throw new Error("Session de scan fermée.");
      }

      const srcW =
        typeof HTMLVideoElement !== "undefined" && source instanceof HTMLVideoElement
          ? source.videoWidth
          : typeof HTMLImageElement !== "undefined" && source instanceof HTMLImageElement
          ? source.naturalWidth
          : source.width;
      const srcH =
        typeof HTMLVideoElement !== "undefined" && source instanceof HTMLVideoElement
          ? source.videoHeight
          : typeof HTMLImageElement !== "undefined" && source instanceof HTMLImageElement
          ? source.naturalHeight
          : source.height;

      if (srcW <= 0 || srcH <= 0) {
        throw new Error("Image source invalide.");
      }

      const padded = padNormalizedBox(box, padRatio);
      const sx = Math.max(0, Math.min(srcW - 1, Math.floor(padded.x * srcW)));
      const sy = Math.max(0, Math.min(srcH - 1, Math.floor(padded.y * srcH)));
      const sw = Math.max(1, Math.min(srcW - sx, Math.max(16, Math.floor(padded.w * srcW))));
      const sh = Math.max(1, Math.min(srcH - sy, Math.max(16, Math.floor(padded.h * srcH))));

      this.cropCtx.drawImage(source, sx, sy, sw, sh, 0, 0, 256, 256);
      const rgba = this.cropCtx.getImageData(0, 0, 256, 256).data;

      // CHW float32 in [0..1] (do_normalize: false, do_rescale: true) — reuses preallocated buffer
      const chw = this.inputTensorData;
      const planeSize = 256 * 256;
      for (let i = 0; i < planeSize; i++) {
        const p = i * 4;
        chw[i] = rgba[p] / 255.0;
        chw[planeSize + i] = rgba[p + 1] / 255.0;
        chw[2 * planeSize + i] = rgba[p + 2] / 255.0;
      }

      const t0 = performance.now();
      const tensor = new ort.Tensor("float32", chw, [1, 3, 256, 256]);
      const inputName = session.inputNames[0] ?? "pixel_values";
      const outputs = await session.run({ [inputName]: tensor });
      const outName = session.outputNames.includes("image_embeds")
        ? "image_embeds"
        : session.outputNames[0];
      const raw = outputs[outName].data as Float32Array;

      // L2 normalize
      let normSq = 0;
      for (let i = 0; i < raw.length; i++) normSq += raw[i] * raw[i];
      const norm = Math.max(Math.sqrt(normSq), 1e-8);
      const embedding = new Float32Array(raw.length);
      for (let i = 0; i < raw.length; i++) embedding[i] = raw[i] / norm;

      const latencyMs = Math.round(performance.now() - t0);
      return { embedding, latencyMs };
    });
  }

  public dispose(): void {
    const session = this.session;
    this.session = null;
    this.ortModule = null;
    this.loadingPromise = null;
    this.s1Meta = null;
    this.s1Matrix = null;
    this.s2Meta = null;
    this.s2Matrix = null;
    this.ready = false;
    if (session && typeof session.release === "function") {
      void session.release().catch(() => {});
    }
  }

  public async matchTapAnywhere(
    source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    cropBox: NormalizedBox,
    maxAge: number,
    allowedObjectIds?: readonly string[],
    rankingOptions?: {
      minCosine?: number;
      autoResolveCosine?: number;
      autoResolveMargin?: number;
    }
  ): Promise<{ decision: TapAnywhereDecision; latencyMs: number }> {
    const { embedding, latencyMs } = await this.encodeCrop(source, cropBox, 0.0);
    const decision = rankStage1Embedding(
      embedding,
      this.s1Matrix!,
      this.s1Meta!.entries,
      this.s1Meta!.dim,
      maxAge,
      { ...rankingOptions, allowedObjectIds }
    );
    return { decision, latencyMs };
  }

  public async matchStage2State(
    source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    box: NormalizedBox,
    objectId: string,
    candidates: Stage2StateCandidate[]
  ): Promise<{ decision: Stage2Decision; latencyMs: number }> {
    const { embedding, latencyMs } = await this.encodeCrop(source, box, 0.1);
    if (!this.s2Meta || !this.s2Matrix) {
      const [meta, binary] = await Promise.all([fetchJson<Stage2EmbeddingMeta>('./edge-bundle/stage2_embeddings.json'), fetchBytes('./edge-bundle/stage2_embeddings.bin')]);
      if (binary.byteLength !== meta.count * meta.dim * 4) throw new Error('Matrice des états invalide');
      this.s2Meta = meta; this.s2Matrix = new Float32Array(binary);
    }
    const entries = this.s2Meta.multi_state_objects[objectId] ?? [];
    const decision = rankStage2Embeddings(
      embedding,
      this.s2Matrix!,
      entries,
      candidates,
      this.s2Meta!.dim
    );
    return { decision, latencyMs };
  }
}
