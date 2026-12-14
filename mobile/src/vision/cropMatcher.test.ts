import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MobileClipCropMatcher,
  rankStage1Embedding,
  rankStage2Embeddings,
  type Stage1EmbeddingEntry,
  type Stage2EmbeddingEntry
} from "./cropMatcher.ts";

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

  it("returns disambiguate when top candidates are too close or below strict auto-resolve thresholds", () => {
    const closeEmb = new Float32Array([0.26, 0.25, 0.05, 0]);
    const closeDec = rankStage1Embedding(closeEmb, matrix, entries, 4, 99);
    expect(closeDec.kind).toBe("disambiguate");
    if (closeDec.kind === "disambiguate") {
      expect(closeDec.candidates[0].entry.object).toBe("tea_kettle");
      expect(closeDec.candidates[1].entry.object).toBe("microwave_oven");
    }

    const borderlineEmb = new Float32Array([0.25, 0.12, 0.05, 0]);
    const strictDec = rankStage1Embedding(borderlineEmb, matrix, entries, 4, 99, {
      autoResolveCosine: 0.265,
      autoResolveMargin: 0.028
    });
    expect(strictDec.kind).toBe("disambiguate");
  });
});

describe("MobileClipCropMatcher buffer reuse", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reuses the preallocated CHW Float32Array across encodeCrop calls without reallocating 768 KB", async () => {
    const pixelData = new Uint8ClampedArray(256 * 256 * 4);
    pixelData[0] = 255;
    pixelData[1] = 128;
    pixelData[2] = 0;
    pixelData[3] = 255;

    const fakeCtx = {
      drawImage: vi.fn(),
      getImageData: vi.fn(() => ({ data: pixelData }))
    };
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => fakeCtx)
    };
    vi.stubGlobal("document", {
      createElement: vi.fn(() => fakeCanvas)
    });

    const matcher = new MobileClipCropMatcher();
    const seenBuffers: Float32Array[] = [];

    class FakeTensor {
      public readonly type: string;
      public readonly data: Float32Array;
      public readonly dims: number[];
      constructor(type: string, data: Float32Array, dims: number[]) {
        this.type = type;
        this.data = data;
        this.dims = dims;
      }
    }

    const fakeSession = {
      inputNames: ["pixel_values"],
      outputNames: ["image_embeds"],
      run: vi.fn(async (feeds: Record<string, FakeTensor>) => {
        seenBuffers.push(feeds.pixel_values.data);
        return { image_embeds: { data: new Float32Array([3, 4, 0, 0]) } };
      })
    };

    Object.assign(matcher as unknown as Record<string, unknown>, {
      ready: true,
      session: fakeSession,
      ortModule: { Tensor: FakeTensor }
    });

    const source = { width: 640, height: 480 } as HTMLCanvasElement;
    const first = await matcher.encodeCrop(source, { x: 0.2, y: 0.2, w: 0.5, h: 0.5 }, 0);

    // Update pixel value before second call to confirm in-place overwrite of the same buffer
    pixelData[0] = 0;
    pixelData[1] = 255;
    pixelData[2] = 51;
    const second = await matcher.encodeCrop(source, { x: 0.1, y: 0.1, w: 0.4, h: 0.4 }, 0);

    expect(seenBuffers).toHaveLength(2);
    expect(seenBuffers[0]).toBe(seenBuffers[1]);
    expect(seenBuffers[0].length).toBe(3 * 256 * 256);
    expect(seenBuffers[1][0]).toBeCloseTo(0, 5);
    expect(seenBuffers[1][256 * 256]).toBeCloseTo(1, 5);
    expect(seenBuffers[1][2 * 256 * 256]).toBeCloseTo(51 / 255, 5);

    // Output embeddings are L2-normalized ([3, 4, 0, 0] -> [0.6, 0.8, 0, 0])
    expect(first.embedding[0]).toBeCloseTo(0.6, 5);
    expect(first.embedding[1]).toBeCloseTo(0.8, 5);
    expect(second.embedding[0]).toBeCloseTo(0.6, 5);
  });
});
