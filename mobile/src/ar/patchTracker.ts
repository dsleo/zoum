import type { NormalizedBox } from "../types.ts";

/**
 * Lightweight 60 FPS grayscale patch optical-flow tracker + spring smoother.
 * Bridges slow 6 Hz CPU object-detector updates on mobile browsers (iOS Safari + Android Chrome)
 * and keeps X-Ray overlays smoothly glued to real objects—including tap-anywhere objects.
 */
export interface PatchTrackerConfig {
  gridW: number;
  gridH: number;
  patchSize: number;
  searchRadius: number;
  /** Maximum average absolute pixel difference [0..255] accepted as a valid match. */
  maxMad: number;
  /** Minimum interior texture contrast (std-like MAD from mean) needed to trust optical flow. */
  minTexture: number;
}

const DEFAULT_CFG: PatchTrackerConfig = {
  gridW: 120,
  gridH: 160,
  patchSize: 20,
  searchRadius: 7,
  maxMad: 28,
  minTexture: 6
};

export interface FrameLuma {
  width: number;
  height: number;
  data: Uint8Array;
}

/** Downscale RGBA ImageData into a compact single-channel luma buffer. */
export function rgbaToLuma(rgba: Uint8ClampedArray, width: number, height: number, out?: Uint8Array): Uint8Array {
  const len = width * height;
  const buf = out && out.length === len ? out : new Uint8Array(len);
  for (let i = 0, p = 0; i < len; i++, p += 4) {
    // Fast integer luminance approximation (0.299 R + 0.587 G + 0.114 B)
    buf[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
  }
  return buf;
}

export class HybridPatchTracker {
  private readonly cfg: PatchTrackerConfig;
  private template: Uint8Array;
  private hasTemplate = false;
  private lowTextureSurface = false;
  private box: NormalizedBox | null = null;
  private targetBox: NormalizedBox | null = null;
  private lastConfidence = 0;
  private lastDetectorMs = 0;

  private readonly sampleCanvas: HTMLCanvasElement | null;
  private readonly sampleCtx: CanvasRenderingContext2D | null;
  private lumaBuf: Uint8Array;

  constructor(config: Partial<PatchTrackerConfig> = {}) {
    this.cfg = { ...DEFAULT_CFG, ...config };
    this.template = new Uint8Array(this.cfg.patchSize * this.cfg.patchSize);
    this.lumaBuf = new Uint8Array(this.cfg.gridW * this.cfg.gridH);

    if (typeof document !== "undefined") {
      this.sampleCanvas = document.createElement("canvas");
      this.sampleCanvas.width = this.cfg.gridW;
      this.sampleCanvas.height = this.cfg.gridH;
      this.sampleCtx = this.sampleCanvas.getContext("2d", { willReadFrequently: true });
    } else {
      this.sampleCanvas = null;
      this.sampleCtx = null;
    }
  }

  public get currentBox(): NormalizedBox | null {
    return this.box ? { ...this.box } : null;
  }

  public get confidence(): number {
    return this.lastConfidence;
  }

  public reset(): void {
    this.hasTemplate = false;
    this.lowTextureSurface = false;
    this.box = null;
    this.targetBox = null;
    this.lastConfidence = 0;
    this.lastDetectorMs = 0;
  }

  /** Lock onto an initial object box and capture its visual template if a frame is available. */
  public lock(box: NormalizedBox, nowMs: number, luma?: FrameLuma): void {
    this.box = { ...box };
    this.targetBox = { ...box };
    this.lastDetectorMs = nowMs;
    this.lastConfidence = 1;
    this.hasTemplate = false;
    if (luma) {
      this.captureTemplate(luma, box);
    }
  }

  /** Gently fuse a fresh detector box (e.g., EfficientDet at 6 Hz) without snapping/jittering. */
  public fuseDetectorBox(detBox: NormalizedBox, nowMs: number, luma?: FrameLuma): void {
    this.lastDetectorMs = nowMs;
    if (!this.box) {
      this.lock(detBox, nowMs, luma);
      return;
    }
    this.targetBox = { ...detBox };
    // Smoothly blend anchor toward detector while resisting noisy bounding-box size "breathing"
    const posBlend = 0.28;
    const sizeBlend = 0.12;
    const dw = detBox.w - this.box.w;
    const dh = detBox.h - this.box.h;
    const nextW = Math.abs(dw) > 0.018 ? this.box.w + dw * sizeBlend : this.box.w;
    const nextH = Math.abs(dh) > 0.018 ? this.box.h + dh * sizeBlend : this.box.h;
    const curCx = this.box.x + this.box.w * 0.5;
    const curCy = this.box.y + this.box.h * 0.5;
    const detCx = detBox.x + detBox.w * 0.5;
    const detCy = detBox.y + detBox.h * 0.5;
    const nextCx = curCx + (detCx - curCx) * posBlend;
    const nextCy = curCy + (detCy - curCy) * posBlend;
    this.box = {
      x: nextCx - nextW * 0.5,
      y: nextCy - nextH * 0.5,
      w: nextW,
      h: nextH
    };
    this.lastConfidence = Math.max(this.lastConfidence, 0.92);
    if (luma) {
      this.captureTemplate(luma, this.box);
    }
  }

  /** Sample a grayscale luma buffer from a live video or canvas element matching viewport cover framing. */
  public sampleSource(
    source: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement,
    viewW: number,
    viewH: number
  ): FrameLuma | null {
    if (!this.sampleCtx || !this.sampleCanvas) return null;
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
    if (srcW <= 0 || srcH <= 0 || viewW <= 0 || viewH <= 0) return null;

    const mediaAspect = srcW / srcH;
    const viewAspect = viewW / viewH;
    let sx = 0;
    let sy = 0;
    let sw = srcW;
    let sh = srcH;
    if (mediaAspect > viewAspect) {
      sw = srcH * viewAspect;
      sx = (srcW - sw) / 2;
    } else {
      sh = srcW / viewAspect;
      sy = (srcH - sh) / 2;
    }

    this.sampleCtx.drawImage(source, sx, sy, sw, sh, 0, 0, this.cfg.gridW, this.cfg.gridH);
    const img = this.sampleCtx.getImageData(0, 0, this.cfg.gridW, this.cfg.gridH);
    this.lumaBuf = rgbaToLuma(img.data, this.cfg.gridW, this.cfg.gridH, this.lumaBuf);
    return { width: this.cfg.gridW, height: this.cfg.gridH, data: this.lumaBuf };
  }

  /** Advance tracking by 1 frame (60 Hz) using fast coarse-to-fine patch matching + optional gyro delta. */
  public step(luma: FrameLuma | null, gyroDxNorm = 0, gyroDyNorm = 0): NormalizedBox | null {
    if (!this.box) return null;

    // Predict translation from device gyroscope first for zero-latency feel during hand turns
    if (Math.abs(gyroDxNorm) > 1e-5 || Math.abs(gyroDyNorm) > 1e-5) {
      this.box.x = clamp(this.box.x + gyroDxNorm, -0.25, 1.05);
      this.box.y = clamp(this.box.y + gyroDyNorm, -0.25, 1.05);
    }

    if (luma) {
      if (!this.hasTemplate) {
        this.captureTemplate(luma, this.box);
        if (this.lowTextureSurface) {
          // Smooth surfaces (e.g. white fridge door) lack center texture — don't falsely treat as look-away
          this.lastConfidence = Math.max(this.lastConfidence * 0.995, 0.58);
        }
      } else {
        const match = this.matchPatch(luma, this.box);
        if (match.valid) {
          // Deadband 1-grid-pixel quantization buzz so holding the phone still feels rock-solid
          const isMicroNoise = Math.abs(match.dxPx) <= 1 && Math.abs(match.dyPx) <= 1;
          if (!isMicroNoise) {
            this.box.x = clamp(this.box.x + match.dxNorm * 0.56, -0.25, 1.05);
            this.box.y = clamp(this.box.y + match.dyNorm * 0.56, -0.25, 1.05);
          }
          this.lastConfidence = clamp(1 - match.mad / this.cfg.maxMad, 0.35, 1);
          // Gently adapt template to gradual exposure/lighting shifts
          this.blendTemplate(luma, this.box, 0.06);
        } else {
          this.lastConfidence = Math.max(0.15, this.lastConfidence * 0.94);
        }
      }
    }

    // Gentle attraction to latest detector box size only when meaningfully different
    if (this.targetBox) {
      const pull = 0.035;
      const dw = this.targetBox.w - this.box.w;
      const dh = this.targetBox.h - this.box.h;
      if (Math.abs(dw) > 0.018) this.box.w += dw * pull;
      if (Math.abs(dh) > 0.018) this.box.h += dh * pull;
    }

    return { ...this.box };
  }

  public msSinceLastDetector(nowMs: number): number {
    return this.lastDetectorMs > 0 ? Math.max(0, nowMs - this.lastDetectorMs) : Infinity;
  }

  private patchOrigin(luma: FrameLuma, box: NormalizedBox): { px: number; py: number } {
    const half = this.cfg.patchSize >> 1;
    const cx = Math.round((box.x + box.w * 0.5) * luma.width);
    const cy = Math.round((box.y + box.h * 0.5) * luma.height);
    const px = clampInt(cx - half, 0, Math.max(0, luma.width - this.cfg.patchSize));
    const py = clampInt(cy - half, 0, Math.max(0, luma.height - this.cfg.patchSize));
    return { px, py };
  }

  private captureTemplate(luma: FrameLuma, box: NormalizedBox): void {
    const ps = this.cfg.patchSize;
    if (luma.width < ps || luma.height < ps) return;
    const { px, py } = this.patchOrigin(luma, box);
    let sum = 0;
    let idx = 0;
    for (let y = 0; y < ps; y++) {
      const row = (py + y) * luma.width + px;
      for (let x = 0; x < ps; x++) {
        const v = luma.data[row + x];
        this.template[idx++] = v;
        sum += v;
      }
    }
    const mean = sum / (ps * ps);
    let dev = 0;
    for (let i = 0; i < this.template.length; i++) {
      dev += Math.abs(this.template[i] - mean);
    }
    const texture = dev / (ps * ps);
    this.hasTemplate = texture >= this.cfg.minTexture;
    this.lowTextureSurface = !this.hasTemplate;
  }

  private blendTemplate(luma: FrameLuma, box: NormalizedBox, alpha: number): void {
    const ps = this.cfg.patchSize;
    const { px, py } = this.patchOrigin(luma, box);
    const inv = 1 - alpha;
    let idx = 0;
    for (let y = 0; y < ps; y++) {
      const row = (py + y) * luma.width + px;
      for (let x = 0; x < ps; x++) {
        this.template[idx] = Math.round(this.template[idx] * inv + luma.data[row + x] * alpha);
        idx++;
      }
    }
  }

  private evalMad(luma: FrameLuma, ox: number, oy: number): number {
    const ps = this.cfg.patchSize;
    let sad = 0;
    let idx = 0;
    // Subsample every 2nd pixel on coarse/fine check for < 0.4ms budget
    for (let y = 0; y < ps; y += 2) {
      const row = (oy + y) * luma.width + ox;
      idx = y * ps;
      for (let x = 0; x < ps; x += 2) {
        sad += Math.abs(luma.data[row + x] - this.template[idx + x]);
      }
    }
    const samples = (ps >> 1) * (ps >> 1);
    return sad / Math.max(1, samples);
  }

  private matchPatch(
    luma: FrameLuma,
    box: NormalizedBox
  ): { valid: boolean; dxPx: number; dyPx: number; dxNorm: number; dyNorm: number; mad: number } {
    const ps = this.cfg.patchSize;
    const r = this.cfg.searchRadius;
    const { px, py } = this.patchOrigin(luma, box);
    const maxX = luma.width - ps;
    const maxY = luma.height - ps;

    let bestDx = 0;
    let bestDy = 0;
    let bestMad = Infinity;

    // Coarse step-2 search
    for (let dy = -r; dy <= r; dy += 2) {
      const oy = py + dy;
      if (oy < 0 || oy > maxY) continue;
      for (let dx = -r; dx <= r; dx += 2) {
        const ox = px + dx;
        if (ox < 0 || ox > maxX) continue;
        const mad = this.evalMad(luma, ox, oy);
        if (mad < bestMad) {
          bestMad = mad;
          bestDx = dx;
          bestDy = dy;
        }
      }
    }

    // Fine 1-pixel refinement around best coarse candidate
    const cx = bestDx;
    const cy = bestDy;
    for (let dy = cy - 1; dy <= cy + 1; dy++) {
      const oy = py + dy;
      if (oy < 0 || oy > maxY) continue;
      for (let dx = cx - 1; dx <= cx + 1; dx++) {
        const ox = px + dx;
        if (ox < 0 || ox > maxX) continue;
        const mad = this.evalMad(luma, ox, oy);
        if (mad < bestMad) {
          bestMad = mad;
          bestDx = dx;
          bestDy = dy;
        }
      }
    }

    if (bestMad > this.cfg.maxMad) {
      return { valid: false, dxPx: 0, dyPx: 0, dxNorm: 0, dyNorm: 0, mad: bestMad };
    }
    return {
      valid: true,
      dxPx: bestDx,
      dyPx: bestDy,
      dxNorm: bestDx / luma.width,
      dyNorm: bestDy / luma.height,
      mad: bestMad
    };
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function clampInt(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v | 0));
}
