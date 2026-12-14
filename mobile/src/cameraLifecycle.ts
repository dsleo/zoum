import type { NormalizedBox, TrackedObject } from "./types.ts";

/**
 * Re-acquires a live locked object when its IoU `trackId` was briefly lost during
 * hand shake, matching by `ontologyObject` nearest to the previous locked box.
 */
export function findReacquiredLockedTrack(
  tracks: readonly TrackedObject[],
  lockedTrackId: number | null,
  lockedObjectId: string | null,
  lockedBox: NormalizedBox | null
): TrackedObject | null {
  if (lockedTrackId !== null) {
    const exact = tracks.find((t) => t.trackId === lockedTrackId);
    if (exact) return exact;
  }
  if (!lockedObjectId) return null;

  const sameObject = tracks.filter((t) => t.ontologyObject === lockedObjectId);
  if (sameObject.length === 0) return null;
  if (!lockedBox) return sameObject[0];

  const refCx = lockedBox.x + lockedBox.w * 0.5;
  const refCy = lockedBox.y + lockedBox.h * 0.5;
  let best: TrackedObject | null = null;
  let bestDist = Infinity;

  for (const cand of sameObject) {
    const d = Math.hypot(cand.centerX - refCx, cand.centerY - refCy);
    if (d < bestDist) {
      bestDist = d;
      best = cand;
    }
  }
  return best && bestDist <= 0.48 ? best : null;
}

export interface TapLookAwayState {
  lowConfSinceMs: number | null;
}

/**
 * Evaluates whether a tap-scanned live X-Ray portal (tracked via optical flow without a COCO box)
 * has drifted off-screen or lost visual patch lock on a blank wall.
 */
export function evaluateTapLookAway(
  nowMs: number,
  patchConfidence: number,
  lockedBox: NormalizedBox,
  trackerState: TapLookAwayState
): boolean {
  const cx = lockedBox.x + lockedBox.w * 0.5;
  const cy = lockedBox.y + lockedBox.h * 0.5;
  const driftedOut = cx < 0.04 || cx > 0.96 || cy < 0.04 || cy > 0.96;
  if (driftedOut) return true;

  if (patchConfidence < 0.42) {
    if (trackerState.lowConfSinceMs === null) {
      trackerState.lowConfSinceMs = nowMs;
      return false;
    }
    return nowMs - trackerState.lowConfSinceMs >= 780;
  }

  trackerState.lowConfSinceMs = null;
  return false;
}

/**
 * Zero-allocation handheld steadiness detector that enables hands-free MobileCLIP
 * classification of all 37 ontology objects when the child holds steady on an object.
 */
export class SteadyReticleMonitor {
  private prevLuma: Uint8Array | null = null;
  private steadySinceMs: number | null = null;
  private lastTriggerMs = 0;

  constructor(
    private readonly holdDurationMs = 1050,
    private readonly cooldownMs = 3400,
    private readonly maxMeanDiff = 10.5
  ) {}

  public reset(nowMs?: number): void {
    this.steadySinceMs = null;
    if (nowMs !== undefined) {
      this.lastTriggerMs = nowMs;
    }
  }

  public markTriggered(nowMs: number): void {
    this.lastTriggerMs = nowMs;
    this.steadySinceMs = null;
  }

  public update(luma: Uint8Array | null, nowMs: number): boolean {
    if (!luma || luma.length === 0) {
      this.steadySinceMs = null;
      return false;
    }
    if (!this.prevLuma || this.prevLuma.length !== luma.length) {
      this.prevLuma = new Uint8Array(luma);
      this.steadySinceMs = nowMs;
      return false;
    }

    let sumDiff = 0;
    // Sample every 4th pixel for O(1) negligible cost (~1,800 samples per frame)
    let samples = 0;
    for (let i = 0; i < luma.length; i += 4) {
      sumDiff += Math.abs(luma[i] - this.prevLuma[i]);
      samples += 1;
    }
    this.prevLuma.set(luma);

    const meanDiff = samples > 0 ? sumDiff / samples : 1;
    if (meanDiff > this.maxMeanDiff) {
      this.steadySinceMs = nowMs;
      return false;
    }
    if (this.steadySinceMs === null) {
      this.steadySinceMs = nowMs;
      return false;
    }
    if (nowMs - this.lastTriggerMs < this.cooldownMs) {
      return false;
    }
    return nowMs - this.steadySinceMs >= this.holdDurationMs;
  }
}
