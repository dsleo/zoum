import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  boxIoU,
  computeLetterbox,
  decodeYoloOutput,
  YOLO_INPUT_SIZE,
  ZOUM_YOLO_39_CLASSES
} from "./yoloDecoder.ts";

describe("YOLO26n 39-Class Decoder & Letterbox Transform", () => {
  it("matches tools/zoum_classes.py ZOUM_39_CLASSES ordering bit-for-bit", () => {
    const pySource = readFileSync(resolve(process.cwd(), "../tools/zoum_classes.py"), "utf-8");
    const match = pySource.match(/ZOUM_39_CLASSES:\s*list\[str\]\s*=\s*\[([\s\S]*?)\]/);
    expect(match).not.toBeNull();
    const pyClasses = [...match![1].matchAll(/"([a-z0-9_]+)"/g)].map((m) => m[1]);
    expect(pyClasses).toHaveLength(39);
    expect(ZOUM_YOLO_39_CLASSES).toEqual(pyClasses);
  });

  it("computes aspect-preserving letterbox padding accurately for landscape and portrait crops", () => {
    const landscape = computeLetterbox(640, 360, 384);
    expect(landscape.resizedW).toBe(384);
    expect(landscape.resizedH).toBe(216);
    expect(landscape.padX).toBe(0);
    expect(landscape.padY).toBe(84);

    const portrait = computeLetterbox(390, 844, 384);
    expect(portrait.resizedH).toBe(384);
    expect(portrait.resizedW).toBe(177);
    expect(portrait.padY).toBe(0);
    expect(portrait.padX).toBe(103);
  });

  it("decodes transposed [1, 43, N] tensors, reverses letterbox padding, and applies class-aware NMS", () => {
    const numClasses = ZOUM_YOLO_39_CLASSES.length;
    const channels = 4 + numClasses;
    const numAnchors = 4;
    const data = new Float32Array(channels * numAnchors);
    const lb = computeLetterbox(640, 360, YOLO_INPUT_SIZE); // scale=0.6, padY=84

    const setAnchor = (
      a: number,
      cx: number,
      cy: number,
      w: number,
      h: number,
      clsId: number,
      score: number
    ) => {
      data[a] = cx;
      data[numAnchors + a] = cy;
      data[2 * numAnchors + a] = w;
      data[3 * numAnchors + a] = h;
      data[(4 + clsId) * numAnchors + a] = score;
    };

    const fridgeIdx = ZOUM_YOLO_39_CLASSES.indexOf("refrigerator");
    const phoneIdx = ZOUM_YOLO_39_CLASSES.indexOf("smartphone");

    // Anchor 0: centered refrigerator covering middle 50% of 640x360 image
    setAnchor(0, 192, 192, 192, 108, fridgeIdx, 0.88);
    // Anchor 1: overlapping lower-confidence duplicate of same refrigerator -> suppressed by NMS
    setAnchor(1, 196, 194, 190, 106, fridgeIdx, 0.72);
    // Anchor 2: smartphone next to fridge (low IoU with fridge) -> kept!
    setAnchor(2, 320, 192, 64, 54, phoneIdx, 0.64);
    // Anchor 3: below confidence floor -> rejected
    setAnchor(3, 100, 180, 60, 60, phoneIdx, 0.12);

    const decoded = decodeYoloOutput(data, [1, channels, numAnchors], lb, {
      confThreshold: 0.25,
      iouThreshold: 0.35
    });

    expect(decoded).toHaveLength(2);
    expect(decoded[0].label).toBe("refrigerator");
    expect(decoded[0].score).toBeCloseTo(0.88, 4);
    expect(decoded[0].box.x).toBeCloseTo(0.25, 2);
    expect(decoded[0].box.y).toBeCloseTo(0.25, 2);
    expect(decoded[0].box.w).toBeCloseTo(0.5, 2);
    expect(decoded[0].box.h).toBeCloseTo(0.5, 2);

    expect(decoded[1].label).toBe("smartphone");
    expect(decoded[1].score).toBeCloseTo(0.64, 4);
  });

  it("suppresses overlapping cross-class false positives and limits same-class duplicates to 1", () => {
    const numClasses = ZOUM_YOLO_39_CLASSES.length;
    const channels = 4 + numClasses;
    const numAnchors = 3;
    const data = new Float32Array(channels * numAnchors);
    const lb = computeLetterbox(640, 360, YOLO_INPUT_SIZE);
    const setAnchor = (a: number, cx: number, cy: number, w: number, h: number, clsId: number, score: number) => {
      data[a] = cx;
      data[numAnchors + a] = cy;
      data[2 * numAnchors + a] = w;
      data[3 * numAnchors + a] = h;
      data[(4 + clsId) * numAnchors + a] = score;
    };

    const fridgeIdx = ZOUM_YOLO_39_CLASSES.indexOf("refrigerator");
    const tvIdx = ZOUM_YOLO_39_CLASSES.indexOf("tv_screen");

    // Anchor 0: strong refrigerator
    setAnchor(0, 192, 192, 140, 160, fridgeIdx, 0.86);
    // Anchor 1: lower-score refrigerator sub-door nearby (low IoU, same class) -> capped by maxPerClass=1
    setAnchor(1, 192, 120, 130, 50, fridgeIdx, 0.61);
    // Anchor 2: overlapping tv_screen on the same physical box (high IoU, different class) -> suppressed by cross-class NMS
    setAnchor(2, 194, 194, 136, 152, tvIdx, 0.54);

    const decoded = decodeYoloOutput(data, [1, channels, numAnchors], lb);
    expect(decoded).toHaveLength(1);
    expect(decoded[0].label).toBe("refrigerator");
    // Suppressed overlapping rival class (tv_screen) is preserved in topClasses for temporal EMA voting
    expect(decoded[0].topClasses.map((c) => c.label)).toEqual(["refrigerator", "tv_screen"]);
    expect(decoded[0].topClasses[1].score).toBeCloseTo(0.54, 4);
  });

  it("collects up to top-3 competing classes on a single anchor for uncertainty detection", () => {
    const numClasses = ZOUM_YOLO_39_CLASSES.length;
    const channels = 4 + numClasses;
    const numAnchors = 1;
    const data = new Float32Array(channels * numAnchors);
    const lb = computeLetterbox(640, 360, YOLO_INPUT_SIZE);

    data[0] = 192;
    data[1] = 192;
    data[2] = 160;
    data[3] = 120;
    const mwIdx = ZOUM_YOLO_39_CLASSES.indexOf("microwave_oven");
    const acIdx = ZOUM_YOLO_39_CLASSES.indexOf("air_conditioner");
    const radIdx = ZOUM_YOLO_39_CLASSES.indexOf("radiator");
    const fridgeIdx = ZOUM_YOLO_39_CLASSES.indexOf("refrigerator");
    data[4 + mwIdx] = 0.56;
    data[4 + acIdx] = 0.51;
    data[4 + radIdx] = 0.44;
    data[4 + fridgeIdx] = 0.30; // 4th candidate -> trimmed to top-3

    const decoded = decodeYoloOutput(data, [1, channels, numAnchors], lb);
    expect(decoded).toHaveLength(1);
    expect(decoded[0].topClasses.map((c) => c.label)).toEqual([
      "microwave_oven",
      "air_conditioner",
      "radiator"
    ]);
  });

  it("computes IoU cleanly for identical, disjoint, and partial boxes", () => {
    const a = { x: 0.1, y: 0.1, w: 0.4, h: 0.4 };
    expect(boxIoU(a, a)).toBeCloseTo(1, 5);
    expect(boxIoU(a, { x: 0.6, y: 0.6, w: 0.2, h: 0.2 })).toBe(0);
    expect(boxIoU(a, { x: 0.3, y: 0.1, w: 0.4, h: 0.4 })).toBeCloseTo(1 / 3, 4);
  });
});
