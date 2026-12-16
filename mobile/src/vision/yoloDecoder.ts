import type { NormalizedBox } from "../types.ts";

/**
 * Exact 39-class index mapping trained into `zoum_yolo26n_v3_384_fp16.onnx`
 * (must stay bit-for-bit identical to `ZOUM_39_CLASSES` in `tools/zoum_classes.py`).
 */
export const ZOUM_YOLO_39_CLASSES: readonly string[] = [
  "aerosol_can",
  "air_conditioner",
  "airplane",
  "bar_magnet",
  "bicycle_pump",
  "cast_iron_pan",
  "compact_disc",
  "drinking_straw",
  "flashlight",
  "glass_of_water",
  "glass_prism",
  "hair_dryer",
  "heat_pump",
  "hot_air_balloon",
  "induction_cooktop",
  "kite",
  "laptop_screen",
  "metal_spoon",
  "microwave_oven",
  "party_balloon",
  "plastic_bottle",
  "pond_surface",
  "pot_of_water",
  "radiator",
  "radio_antenna",
  "refrigerator",
  "sink",
  "soap_bubble",
  "suction_cup",
  "tea_kettle",
  "toaster",
  "tv_screen",
  "wireless_charger",
  "smartphone",
  "remote_control",
  "sports_ball",
  "boat",
  "car",
  "bicycle"
] as const;

export const YOLO_INPUT_SIZE = 384;
export const YOLO_LETTERBOX_RGB = 114;

export interface LetterboxTransform {
  srcW: number;
  srcH: number;
  inputSize: number;
  scale: number;
  resizedW: number;
  resizedH: number;
  padX: number;
  padY: number;
}

export interface YoloClassScore {
  classId: number;
  label: string;
  score: number;
}

export interface DecodedYoloDetection {
  classId: number;
  label: string;
  score: number;
  box: NormalizedBox;
  /** Top competing classes (up to 3) emitted for this same anchor box. */
  topClasses: YoloClassScore[];
}

/**
 * Computes exact aspect-preserving letterbox geometry matching Ultralytics YOLO export
 * (`tools/yolo_eval_full.py` & `tools/yolo_train_and_export.py`).
 */
export function computeLetterbox(
  srcW: number,
  srcH: number,
  inputSize = YOLO_INPUT_SIZE
): LetterboxTransform {
  const safeW = Math.max(1, srcW);
  const safeH = Math.max(1, srcH);
  const scale = Math.min(inputSize / safeW, inputSize / safeH);
  const resizedW = Math.max(1, Math.round(safeW * scale));
  const resizedH = Math.max(1, Math.round(safeH * scale));
  const padX = Math.floor((inputSize - resizedW) / 2);
  const padY = Math.floor((inputSize - resizedH) / 2);
  return { srcW: safeW, srcH: safeH, inputSize, scale, resizedW, resizedH, padX, padY };
}

/** Computes IoU between two normalized `[0..1]` boxes. */
export function boxIoU(a: NormalizedBox, b: NormalizedBox): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const interW = Math.max(0, x2 - x1);
  const interH = Math.max(0, y2 - y1);
  const inter = interW * interH;
  if (inter <= 0) return 0;
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}

/**
 * Decodes raw YOLO26n ONNX output tensor `[1, 4 + numClasses, numAnchors]` into
 * normalized `[0..1]` source-crop boxes with class-aware greedy NMS.
 */
export function decodeYoloOutput(
  data: Float32Array,
  dims: readonly number[],
  letterbox: LetterboxTransform,
  options: {
    classes?: readonly string[];
    confThreshold?: number;
    iouThreshold?: number;
    crossClassIouThreshold?: number;
    maxPerClass?: number;
    maxDetections?: number;
  } = {}
): DecodedYoloDetection[] {
  const classes = options.classes ?? ZOUM_YOLO_39_CLASSES;
  const confThreshold = options.confThreshold ?? 0.36;
  const iouThreshold = options.iouThreshold ?? 0.35;
  const crossClassIouThreshold = options.crossClassIouThreshold ?? 0.50;
  const maxPerClass = options.maxPerClass ?? 1;
  const maxDetections = options.maxDetections ?? 6;

  if (dims.length !== 3 || dims[0] !== 1) return [];
  const channels = dims[1];
  const numAnchors = dims[2];
  const numClasses = channels - 4;
  if (numClasses <= 0 || numAnchors <= 0 || data.length < channels * numAnchors) {
    return [];
  }

  const candidates: DecodedYoloDetection[] = [];
  const invScale = 1 / letterbox.scale;
  const runnerUpFloor = Math.min(0.22, confThreshold * 0.6);

  for (let a = 0; a < numAnchors; a++) {
    let bestClass = -1;
    let bestScore = confThreshold;

    for (let c = 0; c < numClasses; c++) {
      const score = data[(4 + c) * numAnchors + a];
      if (score >= bestScore) {
        bestScore = score;
        bestClass = c;
      }
    }
    if (bestClass < 0 || bestClass >= classes.length) continue;

    // Collect top-3 competing classes for this same spatial anchor so temporal EMA smoothing
    // can track close runner-ups (e.g., microwave_oven vs air_conditioner vs radiator).
    const topClasses: YoloClassScore[] = [{ classId: bestClass, label: classes[bestClass], score: bestScore }];
    for (let c = 0; c < numClasses; c++) {
      if (c === bestClass || c >= classes.length) continue;
      const s = data[(4 + c) * numAnchors + a];
      if (s < runnerUpFloor) continue;
      if (topClasses.length < 3 || s > topClasses[topClasses.length - 1].score) {
        topClasses.push({ classId: c, label: classes[c], score: s });
        topClasses.sort((u, v) => v.score - u.score);
        if (topClasses.length > 3) topClasses.length = 3;
      }
    }

    const cx = data[a];
    const cy = data[numAnchors + a];
    const bw = data[2 * numAnchors + a];
    const bh = data[3 * numAnchors + a];
    if (bw <= 1 || bh <= 1) continue;

    const x1Px = (cx - bw * 0.5 - letterbox.padX) * invScale;
    const y1Px = (cy - bh * 0.5 - letterbox.padY) * invScale;
    const x2Px = (cx + bw * 0.5 - letterbox.padX) * invScale;
    const y2Px = (cy + bh * 0.5 - letterbox.padY) * invScale;

    const x1 = Math.max(0, Math.min(1, x1Px / letterbox.srcW));
    const y1 = Math.max(0, Math.min(1, y1Px / letterbox.srcH));
    const x2 = Math.max(0, Math.min(1, x2Px / letterbox.srcW));
    const y2 = Math.max(0, Math.min(1, y2Px / letterbox.srcH));
    const w = x2 - x1;
    const h = y2 - y1;
    if (w < 0.015 || h < 0.015) continue;

    candidates.push({
      classId: bestClass,
      label: classes[bestClass],
      score: bestScore,
      box: { x: x1, y: y1, w, h },
      topClasses
    });
  }

  candidates.sort((a, b) => b.score - a.score);

  const kept: DecodedYoloDetection[] = [];
  const countByClass = new Map<number, number>();
  for (const cand of candidates) {
    if (maxPerClass > 0 && (countByClass.get(cand.classId) ?? 0) >= maxPerClass) {
      continue;
    }
    let suppressed = false;
    for (const prev of kept) {
      const iou = boxIoU(prev.box, cand.box);
      if (prev.classId === cand.classId) {
        if (iou > iouThreshold) {
          suppressed = true;
          break;
        }
      } else if (crossClassIouThreshold > 0 && iou > crossClassIouThreshold) {
        // Fold competing class scores from the suppressed overlapping anchor into `prev.topClasses`
        // so downstream temporal EMA voting sees close rivals even across neighboring anchors.
        for (const rival of cand.topClasses) {
          const existing = prev.topClasses.find((entry) => entry.classId === rival.classId);
          if (existing) {
            if (rival.score > existing.score) existing.score = rival.score;
          } else {
            prev.topClasses.push({ ...rival });
          }
        }
        prev.topClasses.sort((u, v) => v.score - u.score);
        if (prev.topClasses.length > 3) prev.topClasses.length = 3;
        suppressed = true;
        break;
      }
    }
    if (!suppressed) {
      kept.push(cand);
      countByClass.set(cand.classId, (countByClass.get(cand.classId) ?? 0) + 1);
      if (kept.length >= maxDetections) break;
    }
  }

  return kept;
}
