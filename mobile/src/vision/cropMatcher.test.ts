import { describe, expect, it } from "vitest";
import {
  rankStage1Embedding,
  rankStage2Embeddings,
  type Stage1EmbeddingEntry,
  type Stage2EmbeddingEntry
} from "./cropMatcher.ts";
import { analyzeUpperBandForSky } from "./skyDetector.ts";

describe("Live Sky / Sunset Detector", () => {
  it("detects clear daytime blue sky in the upper third", () => {
    const w = 64;
    const h = 64;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      rgba[i * 4] = 85;
      rgba[i * 4 + 1] = 152;
      rgba[i * 4 + 2] = 228;
      rgba[i * 4 + 3] = 255;
    }
    const sig = analyzeUpperBandForSky(rgba, w, h);
    expect(sig.detected).toBe(true);
    expect(sig.suggestedState).toBe("blue_sky");
  });

  it("detects warm sunset gradient in the upper third", () => {
    const w = 64;
    const h = 64;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      rgba[i * 4] = 232;
      rgba[i * 4 + 1] = 128;
      rgba[i * 4 + 2] = 74;
      rgba[i * 4 + 3] = 255;
    }
    const sig = analyzeUpperBandForSky(rgba, w, h);
    expect(sig.detected).toBe(true);
    expect(sig.suggestedState).toBe("red_sunset");
  });

  it("rejects neutral gray indoor walls and busy high-contrast textures", () => {
    const w = 64;
    const h = 64;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const stripe = i % 2 === 0 ? 220 : 60;
      rgba[i * 4] = stripe;
      rgba[i * 4 + 1] = stripe;
      rgba[i * 4 + 2] = stripe;
      rgba[i * 4 + 3] = 255;
    }
    expect(analyzeUpperBandForSky(rgba, w, h).detected).toBe(false);
  });
});

describe("Precompiled MobileCLIP-S0 Embedding Ranking", () => {
  const entries: Stage1EmbeddingEntry[] = [
    { index: 0, object: "tea_kettle", display_name: "Tea Kettle", min_age: 8, is_background: false },
    { index: 1, object: "microwave_oven", display_name: "Microwave Oven", min_age: 11, is_background: false },
    { index: 2, object: "__bg_wall__", display_name: "Background", min_age: 0, is_background: true }
  ];
  // 3 orthogonal unit vectors in dim=4
  const matrix = new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0
  ]);

  it("auto-resolves strong non-COCO ontology hits like Tea Kettle", () => {
    const emb = new Float32Array([0.32, 0.12, 0.08, 0]);
    const dec = rankStage1Embedding(emb, matrix, entries, 4, 13);
    expect(dec.kind).toBe("resolved");
    if (dec.kind === "resolved") {
      expect(dec.entry.object).toBe("tea_kettle");
    }
  });

  it("abstains cleanly when a calibrated negative background prompt wins", () => {
    const emb = new Float32Array([0.15, 0.12, 0.28, 0]);
    const dec = rankStage1Embedding(emb, matrix, entries, 4, 99);
    expect(dec.kind).toBe("abstain");
  });

  it("flags objects above the active Explorer Age profile cleanly", () => {
    const emb = new Float32Array([0.1, 0.30, 0.1, 0]);
    const dec = rankStage1Embedding(emb, matrix, entries, 4, 7);
    expect(dec.kind).toBe("filtered_by_age");
    if (dec.kind === "filtered_by_age") {
      expect(dec.entry.object).toBe("microwave_oven");
    }
  });

  it("never returns a tap-scan object outside the active phenomenon allowlist", () => {
    const emb = new Float32Array([0.1, 0.9, 0, 0]);
    const dec = rankStage1Embedding(emb, matrix, entries, 4, 99, {
      allowedObjectIds: ["tea_kettle"]
    });
    // The strongest visual match is the unsupported microwave, so after it is
    // removed from the candidate set the supported kettle cannot be fabricated.
    expect(dec.kind).toBe("abstain");
  });

  it("keeps supported objects eligible while excluding stronger unsupported matches", () => {
    const emb = new Float32Array([0.8, 0.9, 0, 0]);
    const dec = rankStage1Embedding(emb, matrix, entries, 4, 99, {
      allowedObjectIds: ["tea_kettle"]
    });
    expect(dec.kind).toBe("resolved");
    if (dec.kind === "resolved") expect(dec.entry.object).toBe("tea_kettle");
  });

  it("ranks Stage 2 multi-state candidates via temperature-scaled softmax", () => {
    const s2Entries: Stage2EmbeddingEntry[] = [
      {
        index: 0,
        state: "bent_straw",
        mechanism_id: "refraction_and_dispersion",
        mechanism_title: "Refraction",
        visual_cue: "Straw looks bent",
        min_age: 8
      },
      {
        index: 1,
        state: "condensation_droplets",
        mechanism_id: "phase_change_latent_heat",
        mechanism_title: "Phase Change",
        visual_cue: "Water beads outside glass",
        min_age: 8
      }
    ];
    const s2Mat = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0]);
    const emb = new Float32Array([0.31, 0.22, 0, 0]);
    const dec = rankStage2Embeddings(
      emb,
      s2Mat,
      s2Entries,
      s2Entries.map((e) => ({ ...e, clip_prompt: e.visual_cue, status: "ai_draft" })),
      4
    );
    expect(dec.kind).toBe("resolved");
    if (dec.kind === "resolved") {
      expect(dec.chosen.state).toBe("bent_straw");
    }
  });
});
