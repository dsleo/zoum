/**
 * Adaptive 1-Euro Low-Pass Filter (Casiez et al., CHI 2012).
 * Minimizes bounding-box jitter when the phone is held still (low effective alpha)
 * while staying responsive during rapid camera pans (high effective alpha).
 */
export class OneEuroFilter {
  private readonly minCutoff: number;
  private readonly beta: number;
  private readonly dCutoff: number;

  private lastTimestampSec: number | null = null;
  private xPrev: number | null = null;
  private dxPrev = 0;

  constructor(minCutoff = 1.2, beta = 4.5, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
  }

  private alpha(cutoffHz: number, dtSec: number): number {
    const tau = 1.0 / (2.0 * Math.PI * cutoffHz);
    return 1.0 / (1.0 + tau / Math.max(dtSec, 1e-4));
  }

  public filter(value: number, timestampMs: number): number {
    const tSec = timestampMs / 1000.0;
    if (this.lastTimestampSec === null || this.xPrev === null) {
      this.lastTimestampSec = tSec;
      this.xPrev = value;
      this.dxPrev = 0;
      return value;
    }

    const dt = Math.max(tSec - this.lastTimestampSec, 1e-3);
    this.lastTimestampSec = tSec;

    // Smoothed derivative (velocity)
    const rawDx = (value - this.xPrev) / dt;
    const alphaD = this.alpha(this.dCutoff, dt);
    const smoothedDx = alphaD * rawDx + (1 - alphaD) * this.dxPrev;
    this.dxPrev = smoothedDx;

    // Velocity-adaptive cutoff frequency
    const adaptiveCutoff = this.minCutoff + this.beta * Math.abs(smoothedDx);
    const alphaX = this.alpha(adaptiveCutoff, dt);
    const filtered = alphaX * value + (1 - alphaX) * this.xPrev;
    this.xPrev = filtered;
    return filtered;
  }

  public reset(): void {
    this.lastTimestampSec = null;
    this.xPrev = null;
    this.dxPrev = 0;
  }
}

export class BoxOneEuroFilter {
  private readonly fx: OneEuroFilter;
  private readonly fy: OneEuroFilter;
  private readonly fw: OneEuroFilter;
  private readonly fh: OneEuroFilter;

  constructor(minCutoff = 1.2, beta = 4.5, dCutoff = 1.0) {
    this.fx = new OneEuroFilter(minCutoff, beta, dCutoff);
    this.fy = new OneEuroFilter(minCutoff, beta, dCutoff);
    this.fw = new OneEuroFilter(minCutoff, beta, dCutoff);
    this.fh = new OneEuroFilter(minCutoff, beta, dCutoff);
  }

  public filter(
    box: { x: number; y: number; w: number; h: number },
    timestampMs: number
  ): { x: number; y: number; w: number; h: number } {
    return {
      x: this.fx.filter(box.x, timestampMs),
      y: this.fy.filter(box.y, timestampMs),
      w: Math.max(0.02, this.fw.filter(box.w, timestampMs)),
      h: Math.max(0.02, this.fh.filter(box.h, timestampMs))
    };
  }
}
