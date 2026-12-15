import { describe, expect, it } from "vitest";
import {
  evaluateTapLookAway,
  findReacquiredLockedTrack,
  SteadyReticleMonitor
} from "./cameraLifecycle.ts";
import { computeVideoCoverDimensions } from "./cameraFeed.ts";
import type { TrackedObject } from "./types.ts";

function makeTrack(id: number, obj: string, cx: number, cy: number): TrackedObject {
  return {
    trackId: id,
    ontologyObject: obj,
    displayName: obj,
    score: 0.85,
    box: { x: cx - 0.1, y: cy - 0.1, w: 0.2, h: 0.2 },
    centerX: cx,
    centerY: cy,
    hits: 2,
    missed: 0,
    confirmed: true
  };
}

describe("cameraLifecycle helpers", () => {
  it("re-acquires the same ontologyObject nearest to lockedBox when IoU trackId resets after wobble", () => {
    const lockedBox = { x: 0.35, y: 0.35, w: 0.2, h: 0.2 }; // center (0.45, 0.45)
    const tracks = [
      makeTrack(14, "microwave_oven", 0.8, 0.2),
      makeTrack(15, "refrigerator", 0.48, 0.46)
    ];

    // Exact trackId hit when still present
    expect(findReacquiredLockedTrack(tracks, 14, "microwave_oven", lockedBox)?.trackId).toBe(14);

    // Track 3 expired during wobble; Track 15 is new refrigerator near same spot
    const reacquired = findReacquiredLockedTrack(tracks, 3, "refrigerator", lockedBox);
    expect(reacquired?.trackId).toBe(15);

    // Reject if same object is way across the room (> 0.48 distance)
    const farTracks = [makeTrack(99, "refrigerator", 0.95, 0.95)];
    expect(findReacquiredLockedTrack(farTracks, 3, "refrigerator", { x: 0.05, y: 0.05, w: 0.1, h: 0.1 })).toBeNull();
  });

  it("dissolves tap-scanned X-Ray only when off-screen or low patch confidence persists >= 780 ms", () => {
    const state = { lowConfSinceMs: null as number | null };
    const centerBox = { x: 0.3, y: 0.3, w: 0.3, h: 0.3 };

    expect(evaluateTapLookAway(1000, 0.82, centerBox, state)).toBe(false);
    expect(evaluateTapLookAway(1100, 0.25, centerBox, state)).toBe(false);
    expect(evaluateTapLookAway(1500, 0.25, centerBox, state)).toBe(false);
    expect(evaluateTapLookAway(1890, 0.25, centerBox, state)).toBe(true);

    // Off-screen dissolves right away
    expect(evaluateTapLookAway(2000, 0.9, { x: 0.96, y: 0.3, w: 0.1, h: 0.1 }, { lowConfSinceMs: null })).toBe(true);
  });

  it("triggers steady-reticle auto-assist only after holding steady past holdDurationMs and cooldownMs", () => {
    const mon = new SteadyReticleMonitor(1000, 3000, 12);
    const frameA = new Uint8Array(64).fill(128);
    const frameB = new Uint8Array(64).fill(130);
    const shaken = new Uint8Array(64).fill(230);

    expect(mon.update(frameA, 4000)).toBe(false);
    expect(mon.update(frameB, 4500)).toBe(false);
    expect(mon.update(shaken, 4800)).toBe(false); // camera moved -> resets hold clock
    expect(mon.update(shaken, 5200)).toBe(false); // only 400 ms steady
    expect(mon.update(shaken, 5900)).toBe(true);  // > 1000 ms steady!
    mon.markTriggered(5900);
    expect(mon.update(shaken, 7200)).toBe(false); // within 3000 ms cooldown
    expect(mon.update(shaken, 9100)).toBe(true);  // cooldown elapsed & still steady
  });

  it("computes exact cover dimensions matching stream aspect ratio to prevent iOS Safari side bands", () => {
    // Portrait 720x1280 (9:16 = 0.5625) inside tall iPhone 390x844 (0.462)
    const portrait = computeVideoCoverDimensions(720, 1280, 390, 844)!;
    expect(portrait.height).toBe(844);
    expect(portrait.width).toBe(Math.ceil(844 * (720 / 1280)));
    expect(portrait.width).toBeGreaterThanOrEqual(390);

    // Landscape 1280x720 (16:9) inside tall iPhone 390x844 -> scales width to match aspect with zero pillarbox
    const landscape = computeVideoCoverDimensions(1280, 720, 390, 844)!;
    expect(landscape.height).toBe(844);
    expect(landscape.width).toBe(Math.ceil(844 * (1280 / 720)));

    // Very tall stream inside landscape viewport -> scales height to cover cleanly
    const tallInWide = computeVideoCoverDimensions(720, 1280, 844, 390)!;
    expect(tallInWide.width).toBe(844);
    expect(tallInWide.height).toBe(Math.ceil(844 / (720 / 1280)));

    expect(computeVideoCoverDimensions(0, 0, 390, 844)).toBeNull();
  });
});
