import { describe, it, expect } from "vitest";
import { HybridPatchTracker, rgbaToLuma, type FrameLuma } from "./patchTracker.ts";

function makeTexturedFrame(width: number, height: number, shiftX = 0, shiftY = 0): FrameLuma {
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sx = x - shiftX;
      const sy = y - shiftY;
      // Rich checkerboard + gradient pattern representing a real appliance corner/handle
      const checker = ((Math.floor(sx / 6) + Math.floor(sy / 6)) & 1) ? 190 : 55;
      const grad = Math.max(0, Math.min(60, Math.round((sx / width) * 60)));
      data[y * width + x] = Math.min(255, checker + grad);
    }
  }
  return { width, height, data };
}

describe("HybridPatchTracker", () => {
  it("converts RGBA buffers to luma accurately", () => {
    const rgba = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]);
    const luma = rgbaToLuma(rgba, 2, 1);
    expect(luma[0]).toBeGreaterThan(250);
    expect(luma[1]).toBe(0);
  });

  it("tracks horizontal and vertical object shift smoothly between detector updates", () => {
    const tracker = new HybridPatchTracker({ gridW: 120, gridH: 160, patchSize: 20, searchRadius: 7 });
    const f0 = makeTexturedFrame(120, 160, 0, 0);
    tracker.lock({ x: 0.3, y: 0.3, w: 0.3, h: 0.35 }, 1000, f0);

    // Shift scene right by 4 pixels and down by 3 pixels
    const f1 = makeTexturedFrame(120, 160, 4, 3);
    const moved = tracker.step(f1)!;
    expect(moved.x).toBeGreaterThan(0.315);
    expect(moved.y).toBeGreaterThan(0.308);
    expect(tracker.confidence).toBeGreaterThan(0.5);
  });

  it("gently fuses fresh detector boxes without jumping or losing lock", () => {
    const tracker = new HybridPatchTracker();
    tracker.lock({ x: 0.2, y: 0.2, w: 0.25, h: 0.4 }, 1000);
    tracker.fuseDetectorBox({ x: 0.24, y: 0.22, w: 0.26, h: 0.42 }, 1160);
    const cur = tracker.currentBox!;
    expect(cur.x).toBeGreaterThan(0.21);
    expect(cur.x).toBeLessThan(0.24);
    expect(tracker.msSinceLastDetector(1260)).toBe(100);
  });

  it("resists micro-jitter and keeps stable confidence on smooth appliance surfaces", () => {
    const tracker = new HybridPatchTracker({ gridW: 120, gridH: 160, patchSize: 20, searchRadius: 7 });
    // Smooth white refrigerator door (zero texture)
    const smoothFrame: FrameLuma = { width: 120, height: 160, data: new Uint8Array(120 * 160).fill(235) };
    tracker.lock({ x: 0.25, y: 0.2, w: 0.4, h: 0.55 }, 1000, smoothFrame);
    for (let i = 0; i < 30; i++) {
      tracker.step(smoothFrame);
    }
    expect(tracker.confidence).toBeGreaterThanOrEqual(0.55);

    // Small <1.8% width/height wobble from detector should not make box size breathe
    tracker.fuseDetectorBox({ x: 0.252, y: 0.201, w: 0.412, h: 0.541 }, 1200);
    const afterWobble = tracker.currentBox!;
    expect(afterWobble.w).toBe(0.4);
    expect(afterWobble.h).toBe(0.55);
  });
});
