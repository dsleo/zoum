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
    expect(f3[0].trackId).toBe(origId);
    expect(f3[0].score).toBeGreaterThan(0.8);
  });

  it("keeps ONE single track without label flicker when rival classes compete on the same oven box", () => {
    const tracker = new IoUTracker({ confirmFrames: 2, maxMissedFrames: 5 });
    const box = { x: 0.3, y: 0.3, w: 0.35, h: 0.3 };

    const detWithRivals = (primary: string, scores: Array<[string, number]>): RawDetection => ({
      rawLabel: primary,
      ontologyObject: primary,
      displayName: primary,
      score: scores[0][1],
      box,
      classCandidates: scores.map(([ontologyObject, score]) => ({
        ontologyObject,
        displayName: ontologyObject,
        score
      }))
    });

    // Confirm on microwave_oven with close air_conditioner & radiator runner-ups
    tracker.update([detWithRivals("microwave_oven", [["microwave_oven", 0.56], ["air_conditioner", 0.49], ["radiator", 0.42]])], 0);
    const f2 = tracker.update([detWithRivals("air_conditioner", [["air_conditioner", 0.55], ["microwave_oven", 0.50], ["radiator", 0.43]])], 100);

    expect(f2).toHaveLength(1);
    const trackId = f2[0].trackId;
    expect(f2[0].uncertain).toBe(true);
    expect(f2[0].clipVerified).toBe(false);
    expect(f2[0].candidates?.map((c) => c.ontologyObject)).toEqual(
      expect.arrayContaining(["microwave_oven", "air_conditioner", "radiator"])
    );

    // Subsequent noisy flip to radiator must keep the exact same trackId and NOT spawn a second pin
    const f3 = tracker.update([detWithRivals("radiator", [["radiator", 0.54], ["microwave_oven", 0.48], ["air_conditioner", 0.46]])], 200);
    expect(f3).toHaveLength(1);
    expect(f3[0].trackId).toBe(trackId);
    expect(f3[0].ontologyObject).toBe(f2[0].ontologyObject);
    expect(f3[0].uncertain).toBe(true);

    // Two slightly offset overlapping boxes (IoU ~0.40) on the same appliance in one frame still produce ONE pin
    const f4 = tracker.update(
      [
        makeDet("microwave_oven", 0.3, 0.3, 0.35, 0.3, 0.58),
        makeDet("air_conditioner", 0.36, 0.32, 0.34, 0.28, 0.52)
      ],
      300
    );
    expect(f4).toHaveLength(1);
    expect(f4[0].trackId).toBe(trackId);
  });

  it("locks a track permanently when MobileCLIP resolves it, or keeps it calmly uncertain when CLIP abstains", () => {
    const tracker = new IoUTracker({ confirmFrames: 1, maxMissedFrames: 5 });
    const f1 = tracker.update(
      [
        {
          rawLabel: "microwave_oven",
          ontologyObject: "microwave_oven",
          displayName: "Four à micro-ondes",
          score: 0.55,
          box: { x: 0.25, y: 0.25, w: 0.4, h: 0.35 },
          classCandidates: [
            { ontologyObject: "microwave_oven", displayName: "Four à micro-ondes", score: 0.55 },
            { ontologyObject: "air_conditioner", displayName: "Climatiseur", score: 0.49 }
          ]
        }
      ],
      0
    );
    expect(f1).toHaveLength(1);
    expect(f1[0].uncertain).toBe(true);
    const id = f1[0].trackId;

    // Case A: CLIP cannot distinguish -> clipVerified=true, stays uncertain so modal opens on tap
    tracker.applyClipResolution(id, null);
    const afterAbstain = tracker.getConfirmedTracks();
    expect(afterAbstain[0].clipVerified).toBe(true);
    expect(afterAbstain[0].uncertain).toBe(true);

    // Case B: CLIP (or user choice in modal) resolves to microwave_oven -> permanently locked even if YOLO flips
    tracker.applyClipResolution(id, "microwave_oven", "Four à micro-ondes");
    const afterResolve = tracker.update(
      [makeDet("air_conditioner", 0.25, 0.25, 0.4, 0.35, 0.72)],
      120
    );
    expect(afterResolve).toHaveLength(1);
    expect(afterResolve[0].trackId).toBe(id);
    expect(afterResolve[0].ontologyObject).toBe("microwave_oven");
    expect(afterResolve[0].displayName).toBe("Four à micro-ondes");
    expect(afterResolve[0].uncertain).toBe(false);
    expect(afterResolve[0].clipVerified).toBe(true);
  });

  it("never flip-flops on alternating single-class bursts (AC <-> microwave) and stays sticky uncertain", () => {
    const tracker = new IoUTracker({ confirmFrames: 2, maxMissedFrames: 8 });
    // Burst 1: 3 frames of air_conditioner alone
    tracker.update([makeDet("air_conditioner", 0.25, 0.30, 0.45, 0.35, 0.52)], 0);
    const f2 = tracker.update([makeDet("air_conditioner", 0.25, 0.30, 0.45, 0.35, 0.50)], 100);
    expect(f2).toHaveLength(1);
    expect(f2[0].ontologyObject).toBe("air_conditioner");
    expect(f2[0].uncertain).toBe(false);
    const id = f2[0].trackId;

    // Burst 2: 6 frames of microwave_oven alone at the same location -> MUST become sticky uncertain, NOT silently flip!
    let latest = f2;
    for (let i = 0; i < 6; i++) {
      latest = tracker.update([makeDet("microwave_oven", 0.26, 0.31, 0.44, 0.34, 0.54)], 200 + i * 100);
      expect(latest).toHaveLength(1);
      expect(latest[0].trackId).toBe(id);
      expect(latest[0].uncertain).toBe(true);
      expect(latest[0].candidates?.map((c) => c.ontologyObject)).toEqual(
        expect.arrayContaining(["air_conditioner", "microwave_oven"])
      );
    }
  });

  it("remembers a recent spatial zone across brief disappearance so track rebirth never alternates AC <-> microwave", () => {
    const tracker = new IoUTracker({ confirmFrames: 2, maxMissedFrames: 3 });
    // Confirm air_conditioner
    tracker.update([makeDet("air_conditioner", 0.25, 0.30, 0.45, 0.35, 0.50)], 0);
    const confirmed = tracker.update([makeDet("air_conditioner", 0.25, 0.30, 0.45, 0.35, 0.51)], 100);
    expect(confirmed).toHaveLength(1);
    expect(confirmed[0].ontologyObject).toBe("air_conditioner");

    // Miss 4 frames (400 ms) so track expires into recentZones
    for (let m = 1; m <= 4; m++) {
      tracker.update([], 100 + m * 100);
    }
    expect(tracker.getConfirmedTracks()).toHaveLength(0);

    // 700 ms later, microwave_oven re-appears at nearly the same location -> immediately uncertain with both!
    tracker.update([makeDet("microwave_oven", 0.27, 0.32, 0.44, 0.34, 0.52)], 1200);
    const reborn = tracker.update([makeDet("microwave_oven", 0.27, 0.32, 0.44, 0.34, 0.53)], 1300);
    expect(reborn).toHaveLength(1);
    expect(reborn[0].uncertain).toBe(true);
    expect(reborn[0].candidates?.map((c) => c.ontologyObject)).toEqual(
      expect.arrayContaining(["air_conditioner", "microwave_oven"])
    );
  });

  it("merges adjacent upper-panel AC and lower-door microwave boxes on the same vertical oven", () => {
    const tracker = new IoUTracker({ confirmFrames: 1, maxMissedFrames: 5 });
    // Upper control bezel detected as air_conditioner
    const f1 = tracker.update([makeDet("air_conditioner", 0.25, 0.25, 0.50, 0.18, 0.52)], 0);
    expect(f1).toHaveLength(1);
    const id = f1[0].trackId;

    // Next frame: main oven door below bezel detected as microwave_oven (low IoU ~0.10, dist ~0.215)
    const f2 = tracker.update([makeDet("microwave_oven", 0.25, 0.38, 0.50, 0.35, 0.53)], 100);
    expect(f2).toHaveLength(1);
    expect(f2[0].trackId).toBe(id);
    expect(f2[0].uncertain).toBe(true);
    expect(f2[0].candidates?.map((c) => c.ontologyObject)).toEqual(
      expect.arrayContaining(["air_conditioner", "microwave_oven"])
    );
  });
});
