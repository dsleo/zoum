import { describe, expect, it } from "vitest";
import { BoxOneEuroFilter, OneEuroFilter } from "./oneEuroFilter.ts";

describe("OneEuroFilter", () => {
  it("heavily dampens high-frequency stationary jitter", () => {
    const filter = new OneEuroFilter(1.0, 0.05, 1.0);
    const jittered = [0.5, 0.53, 0.47, 0.525, 0.475, 0.52, 0.48, 0.515, 0.485];
    const outputs: number[] = [];

    jittered.forEach((val, idx) => {
      outputs.push(filter.filter(val, idx * 50));
    });

    const inputSpread = Math.max(...jittered.slice(2)) - Math.min(...jittered.slice(2));
    const outputSpread = Math.max(...outputs.slice(2)) - Math.min(...outputs.slice(2));
    expect(outputSpread).toBeLessThan(inputSpread * 0.5);
  });

  it("tracks rapid camera pans with minimal lag in normalized [0..1] coords", () => {
    const filter = new OneEuroFilter(1.2, 4.5, 1.0);
    let last = 0;
    for (let i = 0; i <= 10; i++) {
      const target = 0.1 + i * 0.07; // fast pan from 0.1 to 0.8 (1.4 screen-widths/s)
      last = filter.filter(target, i * 50);
    }
    expect(last).toBeGreaterThan(0.75);
  });

  it("clamps box width and height to positive minimums", () => {
    const boxFilter = new BoxOneEuroFilter();
    const out = boxFilter.filter({ x: 0.2, y: 0.3, w: 0.001, h: 0.001 }, 0);
    expect(out.w).toBeGreaterThanOrEqual(0.02);
    expect(out.h).toBeGreaterThanOrEqual(0.02);
  });
});
