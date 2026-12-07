import type { RawDetection, Stage1ObjectEntry } from "../types.ts";

export interface SkySignal {
  detected: boolean;
  suggestedState: "blue_sky" | "red_sunset" | null;
  score: number;
}

/**
 * Lightweight (~1 ms) live Sky / Sunset atmospheric pixel-band detector.
 * Inspects the upper 32% of the downscaled 384px camera frame for:
 *   1. Smooth low-texture gradient (rejects textured walls/shelves/ceilings)
 *   2. Clear blue-sky chromaticity (B significantly > R, bright sky luminance) OR
 *      warm sunset horizon chromaticity (R significantly > B, bright golden/crimson band)
 */
export function analyzeUpperBandForSky(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): SkySignal {
  if (width < 16 || height < 16) {
    return { detected: false, suggestedState: null, score: 0 };
  }

  const bandH = Math.max(8, Math.floor(height * 0.32));
  const stepX = Math.max(1, Math.floor(width / 48));
  const stepY = Math.max(1, Math.floor(bandH / 20));

  let bluePixels = 0;
  let sunsetPixels = 0;
  let total = 0;
  let edgeSum = 0;

  for (let y = 1; y < bandH - 1; y += stepY) {
    for (let x = 1; x < width - 1; x += stepX) {
      const idx = (y * width + x) * 4;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];

      // Horizontal luminance gradient to reject busy indoor textures/cabinets
      const rightIdx = (y * width + Math.min(width - 1, x + stepX)) * 4;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const lumRight =
        0.299 * rgba[rightIdx] + 0.587 * rgba[rightIdx + 1] + 0.114 * rgba[rightIdx + 2];
      edgeSum += Math.abs(lum - lumRight);

      // Clear daytime blue sky: high blue channel, noticeably above red, bright enough
      if (b >= 135 && b - r >= 26 && b >= g - 8 && lum >= 95) {
        bluePixels++;
      }
      // Warm sunset/sunrise sky: strong red/amber dominance with bright luminance
      if (r >= 165 && r - b >= 45 && g >= 65 && g <= r + 10 && lum >= 105) {
        sunsetPixels++;
      }
      total++;
    }
  }

  if (total === 0) return { detected: false, suggestedState: null, score: 0 };

  const meanEdge = edgeSum / total;
  // Smooth sky has low local contrast; reject busy indoor scenes
  if (meanEdge > 16) {
    return { detected: false, suggestedState: null, score: 0 };
  }

  const blueRatio = bluePixels / total;
  const sunsetRatio = sunsetPixels / total;

  if (blueRatio >= 0.42 && blueRatio >= sunsetRatio) {
    return {
      detected: true,
      suggestedState: "blue_sky",
      score: Math.min(0.95, 0.55 + blueRatio * 0.4)
    };
  }
  if (sunsetRatio >= 0.38) {
    return {
      detected: true,
      suggestedState: "red_sunset",
      score: Math.min(0.94, 0.55 + sunsetRatio * 0.4)
    };
  }

  return { detected: false, suggestedState: null, score: 0 };
}

export function detectLiveSkyFromCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  stage1Objects: Stage1ObjectEntry[],
  maxAge: number
): { detection: RawDetection | null; filteredByAge: boolean } {
  const skyEntry = stage1Objects.find((o) => o.object === "sky");
  if (!skyEntry) return { detection: null, filteredByAge: false };

  const bandH = Math.max(8, Math.floor(height * 0.32));
  const data = ctx.getImageData(0, 0, width, bandH).data;
  const signal = analyzeUpperBandForSky(data, width, height);
  if (!signal.detected) return { detection: null, filteredByAge: false };

  if (skyEntry.min_age > maxAge) {
    return { detection: null, filteredByAge: true };
  }

  return {
    filteredByAge: false,
    detection: {
      rawLabel: signal.suggestedState ?? "sky",
      ontologyObject: skyEntry.object,
      displayName: skyEntry.display_name,
      score: signal.score,
      box: { x: 0.14, y: 0.08, w: 0.72, h: 0.22 }
    }
  };
}
