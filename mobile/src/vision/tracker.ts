import type { NormalizedBox, RawDetection, TrackedObject } from "../types.ts";
import { BoxOneEuroFilter } from "./oneEuroFilter.ts";

export interface TrackerConfig {
  /** Minimum IoU to associate a new detection with an existing track. */
  iouThreshold: number;
  /** Consecutive detected frames required before showing the viewfinder dot (N). */
  confirmFrames: number;
  /** Consecutive missed frames tolerated before fading out the dot (M). */
  maxMissedFrames: number;
  minCutoff: number;
  beta: number;
}

export const DEFAULT_TRACKER_CONFIG: TrackerConfig = {
  iouThreshold: 0.25,
  confirmFrames: 4,
  maxMissedFrames: 3,
  minCutoff: 1.2,
  beta: 4.5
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
}

/**
 * Lightweight IoU tracker with 1-Euro coordinate smoothing and N/M hysteresis.
 * Matches Section 3.2 of the Capture & AR Rendering Architecture.
 */
export class IoUTracker {
  private readonly cfg: TrackerConfig;
  private nextId = 1;
  private tracks: InternalTrack[] = [];

  constructor(config: Partial<TrackerConfig> = {}) {
    this.cfg = { ...DEFAULT_TRACKER_CONFIG, ...config };
  }

  public update(detections: RawDetection[], timestampMs: number): TrackedObject[] {
    const matchedTrackIds = new Set<number>();
    const matchedDetIndices = new Set<number>();

    // Build all candidate (track, detection) pairs of the same ontology object sorted by IoU desc
    const pairs: Array<{ trackIdx: number; detIdx: number; iou: number }> = [];
    for (let ti = 0; ti < this.tracks.length; ti++) {
      for (let di = 0; di < detections.length; di++) {
        if (this.tracks[ti].ontologyObject !== detections[di].ontologyObject) continue;
        const iou = computeIoU(this.tracks[ti].box, detections[di].box);
        if (iou >= this.cfg.iouThreshold) {
          pairs.push({ trackIdx: ti, detIdx: di, iou });
        }
      }
    }
    pairs.sort((a, b) => b.iou - a.iou);

    for (const pair of pairs) {
      if (matchedTrackIds.has(pair.trackIdx) || matchedDetIndices.has(pair.detIdx)) {
        continue;
      }
      matchedTrackIds.add(pair.trackIdx);
      matchedDetIndices.add(pair.detIdx);

      const track = this.tracks[pair.trackIdx];
      const det = detections[pair.detIdx];
      track.box = track.filter.filter(det.box, timestampMs);
      track.score = det.score;
      track.hits += 1;
      track.missed = 0;
      if (track.hits >= this.cfg.confirmFrames) {
        track.confirmed = true;
      }
    }

    // Secondary proximity match for same-class tracks that shifted slightly during panning
    // (prevents spawning duplicate pins of the same object nearby when IoU dips below 0.25).
    for (let di = 0; di < detections.length; di++) {
      if (matchedDetIndices.has(di)) continue;
      const det = detections[di];
      const dCx = det.box.x + det.box.w * 0.5;
      const dCy = det.box.y + det.box.h * 0.5;
      let bestTi = -1;
      let bestDist = 0.35;
      for (let ti = 0; ti < this.tracks.length; ti++) {
        if (matchedTrackIds.has(ti)) continue;
        const tr = this.tracks[ti];
        if (tr.ontologyObject !== det.ontologyObject) continue;
        const tCx = tr.box.x + tr.box.w * 0.5;
        const tCy = tr.box.y + tr.box.h * 0.5;
        const dist = Math.hypot(dCx - tCx, dCy - tCy);
        if (dist < bestDist) {
          bestDist = dist;
          bestTi = ti;
        }
      }
      if (bestTi >= 0) {
        matchedTrackIds.add(bestTi);
        matchedDetIndices.add(di);
        const track = this.tracks[bestTi];
        track.box = track.filter.filter(det.box, timestampMs);
        track.score = det.score;
        track.hits += 1;
        track.missed = 0;
        if (track.hits >= this.cfg.confirmFrames) {
          track.confirmed = true;
        }
      }
    }

    // Increment missed counter for unmatched tracks and drop expired ones
    for (let ti = 0; ti < this.tracks.length; ti++) {
      if (!matchedTrackIds.has(ti)) {
        this.tracks[ti].missed += 1;
      }
    }
    this.tracks = this.tracks.filter((t) => {
      if (!t.confirmed) return t.missed === 0; // Require N consecutive frames to appear
      return t.missed <= this.cfg.maxMissedFrames;
    });

    // Spawn new tracks for unmatched detections
    for (let di = 0; di < detections.length; di++) {
      if (matchedDetIndices.has(di)) continue;
      const det = detections[di];
      const filter = new BoxOneEuroFilter(this.cfg.minCutoff, this.cfg.beta);
      const initialBox = filter.filter(det.box, timestampMs);
      const confirmed = this.cfg.confirmFrames <= 1;
      this.tracks.push({
        trackId: this.nextId++,
        ontologyObject: det.ontologyObject,
        displayName: det.displayName,
        score: det.score,
        box: initialBox,
        filter,
        hits: 1,
        missed: 0,
        confirmed
      });
    }

    return this.getConfirmedTracks();
  }

  public getConfirmedTracks(): TrackedObject[] {
    // Deduplicate by ontologyObject so at most 1 pin per detected object class is rendered on screen
    // (preferring actively seen tracks, then higher stability/score).
    const bestByObject = new Map<string, InternalTrack>();
    for (const t of this.tracks) {
      if (!t.confirmed) continue;
      const prev = bestByObject.get(t.ontologyObject);
      if (
        !prev ||
        (t.missed === 0 && prev.missed > 0) ||
        (t.missed === prev.missed && (t.score > prev.score || (t.score === prev.score && t.hits > prev.hits)))
      ) {
        bestByObject.set(t.ontologyObject, t);
      }
    }

    return [...bestByObject.values()].map((t) => ({
      trackId: t.trackId,
      ontologyObject: t.ontologyObject,
      displayName: t.displayName,
      score: t.score,
      box: { ...t.box },
      centerX: t.box.x + t.box.w / 2,
      centerY: t.box.y + t.box.h / 2,
      hits: t.hits,
      missed: t.missed,
      confirmed: t.confirmed
    }));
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
