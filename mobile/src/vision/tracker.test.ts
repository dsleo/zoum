import { describe, expect, it } from "vitest";
import type { RawDetection } from "../types.ts";
import { computeIoU, findNearestToReticle, IoUTracker } from "./tracker.ts";

function makeDet(
  ontologyObject: string,
  x: number,
  y: number,
  w = 0.2,
  h = 0.2,
  score = 0.85
): RawDetection {
  return {
    rawLabel: ontologyObject,
    ontologyObject,
    displayName: ontologyObject,
    score,
    box: { x, y, w, h }
  };
}

describe("IoUTracker", () => {
  it("computes exact IoU for identical and disjoint boxes", () => {
    const a = { x: 0.2, y: 0.2, w: 0.2, h: 0.2 };
    expect(computeIoU(a, a)).toBeCloseTo(1.0);
    expect(computeIoU(a, { x: 0.7, y: 0.7, w: 0.2, h: 0.2 })).toBe(0);
  });

  it("enforces N=3 consecutive frame hysteresis before showing a dot", () => {
    const tracker = new IoUTracker({ confirmFrames: 3, maxMissedFrames: 5 });
    const det = [makeDet("refrigerator", 0.3, 0.3)];

    expect(tracker.update(det, 0)).toHaveLength(0);
    expect(tracker.update(det, 50)).toHaveLength(0);
    const confirmed = tracker.update(det, 100);
    expect(confirmed).toHaveLength(1);
    expect(confirmed[0].ontologyObject).toBe("refrigerator");
    expect(confirmed[0].hits).toBe(3);
  });

  it("drops unconfirmed single-frame flicker immediately", () => {
    const tracker = new IoUTracker({ confirmFrames: 3, maxMissedFrames: 5 });
    tracker.update([makeDet("microwave_oven", 0.4, 0.4)], 0);
    tracker.update([], 50); // Missed before confirmation -> dropped
    expect(tracker.update([makeDet("microwave_oven", 0.4, 0.4)], 100)).toHaveLength(0);
  });

  it("keeps a confirmed dot alive for M=5 missed frames then removes on frame 6", () => {
    const tracker = new IoUTracker({ confirmFrames: 3, maxMissedFrames: 5 });
    const det = [makeDet("glass_of_water", 0.4, 0.4)];
    tracker.update(det, 0);
    tracker.update(det, 50);
    const initial = tracker.update(det, 100);
    expect(initial).toHaveLength(1);
    const trackId = initial[0].trackId;

    for (let miss = 1; miss <= 5; miss++) {
      const kept = tracker.update([], 100 + miss * 50);
      expect(kept).toHaveLength(1);
      expect(kept[0].trackId).toBe(trackId);
      expect(kept[0].missed).toBe(miss);
    }

    // 6th missed frame drops track
    expect(tracker.update([], 400)).toHaveLength(0);
  });

  it("maintains stable track IDs across slight motion and finds nearest to reticle", () => {
    const tracker = new IoUTracker({ confirmFrames: 1 });
    const frame1 = tracker.update(
      [makeDet("refrigerator", 0.1, 0.1), makeDet("microwave_oven", 0.42, 0.42)],
      0
    );
    const frame2 = tracker.update(
      [makeDet("refrigerator", 0.11, 0.11), makeDet("microwave_oven", 0.43, 0.41)],
      60
    );
    expect(frame2.map((t) => t.trackId)).toEqual(frame1.map((t) => t.trackId));

    const nearest = findNearestToReticle(frame2);
    expect(nearest?.ontologyObject).toBe("microwave_oven");
  });

  it("re-associates a shifted same-class box by proximity and never emits duplicate pins for the same object", () => {
    const tracker = new IoUTracker({ confirmFrames: 1, maxMissedFrames: 3 });
    const f1 = tracker.update([makeDet("refrigerator", 0.1, 0.2, 0.2, 0.3, 0.88)], 0);
    expect(f1).toHaveLength(1);
    const origId = f1[0].trackId;

    // Box shifts past IoU < 0.25 (e.g. panning across fridge door) -> reuses same track instead of duplicating
    const f2 = tracker.update([makeDet("refrigerator", 0.28, 0.22, 0.2, 0.3, 0.84)], 80);
    expect(f2).toHaveLength(1);
    expect(f2[0].trackId).toBe(origId);

    // Even if two disjoint detections of the same class arrive simultaneously, only 1 confirmed pin is emitted
    const f3 = tracker.update(
      [makeDet("refrigerator", 0.28, 0.22, 0.2, 0.3, 0.85), makeDet("refrigerator", 0.72, 0.22, 0.2, 0.3, 0.62)],
      160
    );
    expect(f3.filter((t) => t.ontologyObject === "refrigerator")).toHaveLength(1);
    expect(f3[0].score).toBeCloseTo(0.85, 2);
  });
});
