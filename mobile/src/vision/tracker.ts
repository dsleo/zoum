import type { ClassCandidate, NormalizedBox, RawDetection, TrackedObject } from "../types.ts";
import { BoxOneEuroFilter } from "./oneEuroFilter.ts";

export interface TrackerConfig {
  /** Minimum IoU to associate a new detection with an existing physical track. */
  iouThreshold: number;
  /** Consecutive detected frames required before showing the viewfinder dot (N). */
  confirmFrames: number;
  /** Consecutive missed frames tolerated before fading out the dot (M). */
  maxMissedFrames: number;
  minCutoff: number;
  beta: number;
  /** EMA smoothing factor for incoming class scores (lower = calmer label transitions). */
  classEmaAlpha: number;
  /** Minimum EMA margin by which a rival class must beat the current label before switching. */
  labelSwitchMargin: number;
  /** Consecutive frames a rival class must hold the lead before replacing a locked label. */
  labelSwitchFrames: number;
  /** Minimum EMA margin between top-1 and top-2 classes to consider the label confident. */
  certaintyMargin: number;
}

export const DEFAULT_TRACKER_CONFIG: TrackerConfig = {
  iouThreshold: 0.25,
  confirmFrames: 4,
  maxMissedFrames: 3,
  minCutoff: 1.2,
  beta: 4.5,
  classEmaAlpha: 0.25,
  labelSwitchMargin: 0.12,
  labelSwitchFrames: 4,
  certaintyMargin: 0.14
};

export function computeIoU(a: NormalizedBox, b: NormalizedBox): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);

  const interW = Math.max(0, x2 - x1);
  const interH = Math.max(0, y2 - y1);
  const interArea = interW * interH;
  if (interArea <= 0) return 0;

  const unionArea = a.w * a.h + b.w * b.h - interArea;
  return unionArea > 0 ? interArea / unionArea : 0;
}

interface InternalTrack {
  trackId: number;
  ontologyObject: string;
  displayName: string;
  score: number;
  box: NormalizedBox;
  filter: BoxOneEuroFilter;
  hits: number;
  missed: number;
  confirmed: boolean;
  /** Per-class EMA score map for temporal label smoothing on this physical object. */
  classEma: Map<string, number>;
  displayNames: Map<string, string>;
  pendingLabel: string | null;
  pendingCount: number;
  /** Set once 1-shot MobileCLIP tiebreaker has been evaluated on this track. */
  clipVerified: boolean;
  /** Set when MobileCLIP decisively locked this track's label. */
  clipLocked: boolean;
}

/**
 * Class-agnostic spatial IoU tracker with 1-Euro coordinate smoothing, N/M hysteresis,
 * and temporal EMA class voting + label-switch hysteresis.
 *
 * One physical object in the scene always maps to ONE calm track (preventing competing labels
 * like `air_conditioner` / `radiator` / `microwave_oven` from flickering at the same location).
 */
export class IoUTracker {
  private readonly cfg: TrackerConfig;
  private nextId = 1;
  private tracks: InternalTrack[] = [];

  constructor(config: Partial<TrackerConfig> = {}) {
    this.cfg = { ...DEFAULT_TRACKER_CONFIG, ...config };
  }

  private getIncomingCandidates(det: RawDetection): ClassCandidate[] {
    if (det.classCandidates && det.classCandidates.length > 0) {
      return det.classCandidates;
    }
    return [{ ontologyObject: det.ontologyObject, displayName: det.displayName, score: det.score }];
  }

  private updateClassVoting(track: InternalTrack, det: RawDetection): void {
    const alpha = this.cfg.classEmaAlpha;
    const decay = 1 - alpha;
    const incoming = this.getIncomingCandidates(det);
    const seenThisFrame = new Map<string, number>();

    for (const cand of incoming) {
      const prev = seenThisFrame.get(cand.ontologyObject) ?? 0;
      if (cand.score > prev) {
        seenThisFrame.set(cand.ontologyObject, cand.score);
      }
      track.displayNames.set(cand.ontologyObject, cand.displayName);
    }

    // Decay all existing class votes and fold in this frame's class scores
    for (const [cls, oldScore] of track.classEma.entries()) {
      const frameScore = seenThisFrame.get(cls) ?? 0;
      const nextScore = oldScore * decay + frameScore * alpha;
      if (nextScore < 0.03 && cls !== track.ontologyObject) {
        track.classEma.delete(cls);
      } else {
        track.classEma.set(cls, nextScore);
      }
    }
    for (const [cls, frameScore] of seenThisFrame.entries()) {
      if (!track.classEma.has(cls)) {
        track.classEma.set(cls, frameScore * alpha);
      }
    }

    // If MobileCLIP already decisively locked this track's identity, keep it rock-solid
    if (track.clipLocked) {
      track.score = Math.max(track.classEma.get(track.ontologyObject) ?? 0, det.score);
      return;
    }

    const ranked = this.getRankedCandidates(track);
    if (ranked.length === 0) return;

    const top = ranked[0];
    const currentScore = track.classEma.get(track.ontologyObject) ?? 0;

    if (!track.confirmed) {
      // Before confirmation, freely adopt the highest-EMA label
      track.ontologyObject = top.ontologyObject;
      track.displayName = top.displayName;
      track.score = top.score;
      track.pendingLabel = null;
      track.pendingCount = 0;
      return;
    }

    if (top.ontologyObject === track.ontologyObject) {
      track.score = top.score;
      track.pendingLabel = null;
      track.pendingCount = 0;
      return;
    }

    // Label-switch hysteresis: only flip a confirmed label if a rival wins clearly for K frames
    if (top.score >= currentScore + this.cfg.labelSwitchMargin) {
      if (track.pendingLabel === top.ontologyObject) {
        track.pendingCount += 1;
      } else {
        track.pendingLabel = top.ontologyObject;
        track.pendingCount = 1;
      }
      if (track.pendingCount >= this.cfg.labelSwitchFrames) {
        track.ontologyObject = top.ontologyObject;
        track.displayName = top.displayName;
        track.score = top.score;
        track.pendingLabel = null;
        track.pendingCount = 0;
      }
    } else {
      track.pendingLabel = null;
      track.pendingCount = 0;
      track.score = Math.max(currentScore, top.score * 0.9);
    }
  }

  private getRankedCandidates(track: InternalTrack): ClassCandidate[] {
    return [...track.classEma.entries()]
      .filter(([, score]) => score >= 0.08)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([ontologyObject, score]) => ({
        ontologyObject,
        displayName: track.displayNames.get(ontologyObject) ?? ontologyObject,
        score
      }));
  }

  private isTrackUncertain(track: InternalTrack, candidates: ClassCandidate[]): boolean {
    if (track.clipLocked) return false;
    if (candidates.length < 2) return false;
    const top1 = candidates[0];
    const top2 = candidates[1];
    // Hesitating when runner-up is substantial and margin is narrower than certaintyMargin
    return top2.score >= 0.18 && top1.score - top2.score < this.cfg.certaintyMargin;
  }

  /** Applies the result of a 1-shot MobileCLIP-S0 tiebreaker onto an active track. */
  public applyClipResolution(
    trackId: number,
    resolvedObject: string | null,
    resolvedDisplayName?: string
  ): void {
    const track = this.tracks.find((t) => t.trackId === trackId);
    if (!track) return;
    track.clipVerified = true;
    if (resolvedObject) {
      track.ontologyObject = resolvedObject;
      track.displayName = resolvedDisplayName ?? track.displayNames.get(resolvedObject) ?? resolvedObject;
      track.displayNames.set(resolvedObject, track.displayName);
      track.classEma.set(resolvedObject, Math.max(track.classEma.get(resolvedObject) ?? 0, 0.78));
      track.clipLocked = true;
      track.pendingLabel = null;
      track.pendingCount = 0;
    }
  }

  public update(detections: RawDetection[], timestampMs: number): TrackedObject[] {
    const matchedTrackIds = new Set<number>();
    const matchedDetIndices = new Set<number>();

    // 1. Class-agnostic spatial IoU matching (gives slight bonus to same-class when IoUs tie)
    const pairs: Array<{ trackIdx: number; detIdx: number; iou: number; sortKey: number }> = [];
    for (let ti = 0; ti < this.tracks.length; ti++) {
      for (let di = 0; di < detections.length; di++) {
        const iou = computeIoU(this.tracks[ti].box, detections[di].box);
        const sameClass = this.tracks[ti].ontologyObject === detections[di].ontologyObject;
        const minIou = sameClass ? this.cfg.iouThreshold : Math.max(this.cfg.iouThreshold, 0.30);
        if (iou >= minIou) {
          pairs.push({
            trackIdx: ti,
            detIdx: di,
            iou,
            sortKey: iou + (sameClass ? 0.08 : 0)
          });
        }
      }
    }
    pairs.sort((a, b) => b.sortKey - a.sortKey);

    const associate = (ti: number, di: number) => {
      matchedTrackIds.add(ti);
      matchedDetIndices.add(di);
      const track = this.tracks[ti];
      const det = detections[di];
      track.box = track.filter.filter(det.box, timestampMs);
      track.hits += 1;
      track.missed = 0;
      if (track.hits >= this.cfg.confirmFrames) {
        track.confirmed = true;
      }
      this.updateClassVoting(track, det);
    };

    for (const pair of pairs) {
      if (matchedTrackIds.has(pair.trackIdx) || matchedDetIndices.has(pair.detIdx)) {
        continue;
      }
      associate(pair.trackIdx, pair.detIdx);
    }

    // 2. Secondary proximity match (class-agnostic within 0.20, same-class within 0.35)
    // Prevents spawning duplicate or rival-class pins when a box shifts slightly during panning.
    for (let di = 0; di < detections.length; di++) {
      if (matchedDetIndices.has(di)) continue;
      const det = detections[di];
      const dCx = det.box.x + det.box.w * 0.5;
      const dCy = det.box.y + det.box.h * 0.5;
      let bestTi = -1;
      let bestScore = Infinity;
      for (let ti = 0; ti < this.tracks.length; ti++) {
        if (matchedTrackIds.has(ti)) continue;
        const tr = this.tracks[ti];
        const sameClass = tr.ontologyObject === det.ontologyObject;
        const maxDist = sameClass ? 0.35 : 0.20;
        const tCx = tr.box.x + tr.box.w * 0.5;
        const tCy = tr.box.y + tr.box.h * 0.5;
        const dist = Math.hypot(dCx - tCx, dCy - tCy);
        if (dist < maxDist && dist < bestScore) {
          bestScore = dist;
          bestTi = ti;
        }
      }
      if (bestTi >= 0) {
        associate(bestTi, di);
      }
    }

    // 3. Absorb any remaining unmatched detections that heavily overlap an already-matched track
    // (e.g., two slightly offset rival-class boxes on the same appliance in one frame).
    for (let di = 0; di < detections.length; di++) {
      if (matchedDetIndices.has(di)) continue;
      const det = detections[di];
      const dCx = det.box.x + det.box.w * 0.5;
      const dCy = det.box.y + det.box.h * 0.5;
      let hostIdx = -1;
      let bestOverlap = 0;
      for (let ti = 0; ti < this.tracks.length; ti++) {
        if (!matchedTrackIds.has(ti)) continue;
        const tr = this.tracks[ti];
        const iou = computeIoU(tr.box, det.box);
        const dist = Math.hypot(dCx - (tr.box.x + tr.box.w * 0.5), dCy - (tr.box.y + tr.box.h * 0.5));
        if ((iou >= 0.28 || dist < 0.16) && (iou > bestOverlap || hostIdx < 0)) {
          bestOverlap = iou;
          hostIdx = ti;
        }
      }
      if (hostIdx >= 0) {
        matchedDetIndices.add(di);
        const host = this.tracks[hostIdx];
        if (!host.clipLocked) {
          const alpha = this.cfg.classEmaAlpha;
          for (const cand of this.getIncomingCandidates(det)) {
            host.displayNames.set(cand.ontologyObject, cand.displayName);
            const prev = host.classEma.get(cand.ontologyObject) ?? 0;
            // Blend rival evidence softly without double-decaying other classes
            host.classEma.set(cand.ontologyObject, Math.max(prev, prev * (1 - alpha) + cand.score * alpha));
          }
        }
      }
    }

    // 4. Increment missed counter for unmatched tracks and drop expired ones
    for (let ti = 0; ti < this.tracks.length; ti++) {
      if (!matchedTrackIds.has(ti)) {
        this.tracks[ti].missed += 1;
      }
    }
    this.tracks = this.tracks.filter((t) => {
      if (!t.confirmed) return t.missed === 0; // Require N consecutive frames to appear
      return t.missed <= this.cfg.maxMissedFrames;
    });

    // 5. Spawn new tracks for genuinely separate unmatched detections
    for (let di = 0; di < detections.length; di++) {
      if (matchedDetIndices.has(di)) continue;
      const det = detections[di];
      const filter = new BoxOneEuroFilter(this.cfg.minCutoff, this.cfg.beta);
      const initialBox = filter.filter(det.box, timestampMs);
      const confirmed = this.cfg.confirmFrames <= 1;
      const classEma = new Map<string, number>();
      const displayNames = new Map<string, string>();
      for (const c of this.getIncomingCandidates(det)) {
        classEma.set(c.ontologyObject, c.score);
        displayNames.set(c.ontologyObject, c.displayName);
      }
      this.tracks.push({
        trackId: this.nextId++,
        ontologyObject: det.ontologyObject,
        displayName: det.displayName,
        score: det.score,
        box: initialBox,
        filter,
        hits: 1,
        missed: 0,
        confirmed,
        classEma,
        displayNames,
        pendingLabel: null,
        pendingCount: 0,
        clipVerified: false,
        clipLocked: false
      });
    }

    return this.getConfirmedTracks();
  }

  public getConfirmedTracks(): TrackedObject[] {
    // Keep at most 1 confirmed pin per resolved ontologyObject (uncertain tracks kept distinct by trackId)
    const bestByKey = new Map<string, InternalTrack>();
    for (const t of this.tracks) {
      if (!t.confirmed) continue;
      const candidates = this.getRankedCandidates(t);
      const uncertain = this.isTrackUncertain(t, candidates);
      const key = uncertain ? `__uncertain_${t.trackId}` : t.ontologyObject;
      const prev = bestByKey.get(key);
      if (
        !prev ||
        (t.missed === 0 && prev.missed > 0) ||
        (t.missed === prev.missed && (t.score > prev.score || (t.score === prev.score && t.hits > prev.hits)))
      ) {
        bestByKey.set(key, t);
      }
    }

    return [...bestByKey.values()].map((t) => {
      const candidates = this.getRankedCandidates(t);
      const uncertain = this.isTrackUncertain(t, candidates);
      return {
        trackId: t.trackId,
        ontologyObject: t.ontologyObject,
        displayName: t.displayName,
        score: t.score,
        box: { ...t.box },
        centerX: t.box.x + t.box.w / 2,
        centerY: t.box.y + t.box.h / 2,
        hits: t.hits,
        missed: t.missed,
        confirmed: t.confirmed,
        candidates,
        uncertain,
        clipVerified: t.clipVerified
      };
    });
  }

  public reset(): void {
    this.tracks = [];
  }
}

/**
 * Returns the confirmed track closest to the center reticle (0.5, 0.5),
 * used to render the minimal single pill label in the uncluttered viewfinder.
 */
export function findNearestToReticle(
  tracks: TrackedObject[],
  maxDistance = 0.42
): TrackedObject | null {
  let best: TrackedObject | null = null;
  let bestDistSq = maxDistance * maxDistance;
  for (const t of tracks) {
    const dx = t.centerX - 0.5;
    const dy = t.centerY - 0.5;
    const distSq = dx * dx + dy * dy;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      best = t;
    }
  }
  return best;
}
