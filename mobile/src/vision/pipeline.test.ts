import { describe, expect, it } from "vitest";
import type { Stage1ObjectEntry, Stage2StateCandidate } from "../types.ts";
import {
  computeBoxLockedOverlayRect,
  computeCoverSourceCrop,
  computeStrictObjectOverlayRect,
  ensureKatexLoaded,
  evaluateStage2Scores,
  formatScienceText,
  hasCameraCaptureAnchor,
  isLiveARTargetVisible,
  isObjectAllowedForAge,
  mapContainBoxToViewport,
  mapDetectorLabelToOntology,
  mapVideoBoxToViewport,
  padNormalizedBox,
  passesDetectionGuard,
  resolveCalloutLabel
} from "./pipeline.ts";

const SAMPLE_STAGE1: Stage1ObjectEntry[] = [
  {
    object: "refrigerator",
    display_name: "Refrigerator",
    synonyms: ["fridge"],
    detector_aliases: ["refrigerator"],
    min_age: 10,
    state_count: 1,
    requires_stage2: false,
    direct_mechanism_id: "vapor_compression_cycle"
  },
  {
    object: "glass_of_water",
    display_name: "Glass of Water",
    synonyms: ["tumbler", "drinking glass"],
    detector_aliases: ["cup", "wine glass"],
    min_age: 8,
    state_count: 2,
    requires_stage2: true,
    direct_mechanism_id: null
  },
  {
    object: "metal_spoon",
    display_name: "Metal Spoon",
    synonyms: ["soup spoon"],
    detector_aliases: ["spoon"],
    min_age: 6,
    state_count: 1,
    requires_stage2: false,
    direct_mechanism_id: "heat_conduction"
  }
];

const SAMPLE_STAGE2: Stage2StateCandidate[] = [
  {
    state: "bent_straw",
    visual_cue: "Straw appears bent at waterline.",
    clip_prompt: "a photo of glass of water: straw appears bent at waterline.",
    mechanism_id: "refraction_and_dispersion",
    mechanism_title: "Refraction & Chromatic Dispersion",
    min_age: 8,
    status: "ai_draft"
  },
  {
    state: "condensation_droplets",
    visual_cue: "Water beads on outside of iced glass.",
    clip_prompt: "a photo of glass of water: water beads on outside of iced glass.",
    mechanism_id: "phase_change_latent_heat",
    mechanism_title: "Phase Change & Latent Heat",
    min_age: 8,
    status: "ai_draft"
  }
];

describe("Stage 1 & Stage 2 Ontology Pipeline (v2)", () => {
  it("keeps Explore entries only when they link to a camera-capturable object", () => {
    expect(
      hasCameraCaptureAnchor(
        [{ object: "refrigerator" }, { object: "unmapped_lamp" }],
        new Set(["refrigerator", "glass_of_water"])
      )
    ).toBe(true);
    expect(hasCameraCaptureAnchor([{ object: "unmapped_lamp" }], new Set(["refrigerator"]))).toBe(
      false
    );
  });

  it("maps tightened COCO detector aliases, synonyms, and canonical IDs deterministically", () => {
    expect(mapDetectorLabelToOntology("cup", SAMPLE_STAGE1)?.object).toBe("glass_of_water");
    expect(mapDetectorLabelToOntology("fridge", SAMPLE_STAGE1)?.object).toBe("refrigerator");
    expect(mapDetectorLabelToOntology("bicycle", SAMPLE_STAGE1)).toBeNull();
  });

  it("filters objects cleanly by selected Explorer Age profile", () => {
    const fridge = SAMPLE_STAGE1[0]; // min_age 10
    const spoon = SAMPLE_STAGE1[2]; // min_age 6

    expect(isObjectAllowedForAge(spoon, 7)).toBe(true);
    expect(isObjectAllowedForAge(fridge, 7)).toBe(false);
    expect(isObjectAllowedForAge(fridge, 10)).toBe(true);
  });

  it("enforces per-class confidence thresholds and geometry priors to cut false positives", () => {
    // Low-confidence fridge rejected
    expect(passesDetectionGuard("refrigerator", 0.34, { x: 0.1, y: 0.1, w: 0.3, h: 0.5 })).toBe(
      false
    );
    // Flat horizontal box falsely called fridge rejected (w/h = 3.0 > 2.1)
    expect(passesDetectionGuard("refrigerator", 0.72, { x: 0.1, y: 0.2, w: 0.6, h: 0.2 })).toBe(
      false
    );
    // Genuine upright fridge passes
    expect(passesDetectionGuard("refrigerator", 0.65, { x: 0.1, y: 0.1, w: 0.35, h: 0.6 })).toBe(
      true
    );
  });

  it("computes Box-Locked 2D overlay rect hugging the detected object safely above bottom sheet", () => {
    const rect = computeBoxLockedOverlayRect({ x: 0.08, y: 0.2, w: 0.34, h: 0.4 });
    expect(rect.x).toBeGreaterThanOrEqual(0.04);
    expect(rect.y).toBeGreaterThanOrEqual(0.12);
    expect(rect.y + rect.h).toBeLessThanOrEqual(0.4701);
    expect(rect.w).toBeGreaterThanOrEqual(0.56);
  });

  it("pads bounding boxes by 10% while clamping within [0..1]", () => {
    const padded = padNormalizedBox({ x: 0.02, y: 0.85, w: 0.2, h: 0.2 }, 0.1);
    expect(padded.x).toBe(0);
    expect(padded.y + padded.h).toBeLessThanOrEqual(1);
    expect(padded.w).toBeGreaterThan(0.2);
  });

  it("auto-resolves Stage 2 above threshold with sufficient margin", () => {
    const decision = evaluateStage2Scores(SAMPLE_STAGE2, {
      [SAMPLE_STAGE2[0].clip_prompt]: 0.78,
      [SAMPLE_STAGE2[1].clip_prompt]: 0.22
    });
    expect(decision.kind).toBe("resolved");
    if (decision.kind === "resolved") {
      expect(decision.chosen.state).toBe("bent_straw");
    }
  });

  it("requests disambiguation when two states are close in confidence", () => {
    const decision = evaluateStage2Scores(SAMPLE_STAGE2, {
      [SAMPLE_STAGE2[0].clip_prompt]: 0.52,
      [SAMPLE_STAGE2[1].clip_prompt]: 0.48
    });
    expect(decision.kind).toBe("disambiguate");
  });

  it("abstains when confidence falls below calibrated floor", () => {
    const decision = evaluateStage2Scores(SAMPLE_STAGE2, {
      [SAMPLE_STAGE2[0].clip_prompt]: 0.06,
      [SAMPLE_STAGE2[1].clip_prompt]: 0.04
    });
    expect(decision.kind).toBe("abstain");
  });

  it("resolves callout labels across all 5 tiers with nearest-tier fallback", () => {
    const callout = {
      id: "evaporator",
      position: [0.25, 0.5] as [number, number],
      labels: {
        age_5_7: "Soaks up heat",
        undergrad: "Isobaric evaporation ($q_C = h_1 - h_4$)"
      }
    };
    expect(resolveCalloutLabel(callout, 0)).toBe("Soaks up heat");
    expect(resolveCalloutLabel(callout, 1)).toBe("Soaks up heat");
    expect(resolveCalloutLabel(callout, 4)).toContain("Isobaric evaporation");
  });

  it("projects landscape camera coordinates accurately onto portrait phone cover viewports", () => {
    const centered = mapVideoBoxToViewport(
      { x: 0.4, y: 0.3, w: 0.2, h: 0.4 },
      1280,
      720,
      390,
      844
    );
    expect(centered.x + centered.w / 2).toBeCloseTo(0.5, 2);
    expect(centered.y).toBeCloseTo(0.3, 2);
    expect(centered.h).toBeCloseTo(0.4, 2);
    expect(centered.w).toBeGreaterThan(0.5);
  });

  it("computes exact cover source crop and contain viewport projection", () => {
    const crop = computeCoverSourceCrop(1280, 720, 390, 844);
    expect(crop.sh).toBe(720);
    expect(crop.sw).toBeCloseTo(720 * (390 / 844), 1);
    expect(crop.sx).toBeGreaterThan(0);

    const contain = mapContainBoxToViewport(
      { x: 0.75, y: 0.35, w: 0.2, h: 0.25 },
      640,
      382,
      390,
      844
    );
    expect(contain.x).toBeCloseTo(0.75, 2);
    expect(contain.y).toBeGreaterThan(0.35);
    expect(contain.y + contain.h).toBeLessThan(0.65);
  });

  it("formats inline and display LaTeX cleanly, preserves math punctuation, and escapes HTML safely", async () => {
    await ensureKatexLoaded();
    const formatted = formatScienceText("Coût \\$5 : $Q_H = Q_C + W$, $T_1 < T_2$, $\\{x : x > 0\\}$ & 'test' <script>");
    expect(formatted).toContain("Coût $5\u00A0:");
    expect(formatted).toContain('class="katex"');
    expect(formatted).toContain('<annotation encoding="application/x-tex">Q_H = Q_C + W</annotation>');
    expect(formatted).toContain('<annotation encoding="application/x-tex">T_1 &lt; T_2</annotation>');
    expect(formatted).toContain('<annotation encoding="application/x-tex">\\{x : x &gt; 0\\}</annotation>');
    expect(formatted).not.toContain("katex-error");
    expect(formatted).not.toContain("<script>");
    expect(formatted).toContain("&#39;test&#39;");
    expect(formatted).toContain("&lt;script&gt;");

    const displayFormatted = formatScienceText("Loi : $$E = mc^2$$");
    expect(displayFormatted).toContain("katex-display");
    expect(displayFormatted).toContain("Loi\u00A0:");

    const emptyDollar = formatScienceText("Prix $ $ seul");
    expect(emptyDollar).not.toContain('class="katex"');
  });

  it("hides stale live AR and keeps the shape overlay registered to the exact detector box", () => {
    expect(isLiveARTargetVisible(null, 1000, 700)).toBe(false);
    expect(isLiveARTargetVisible(1000, 1500, 700)).toBe(true);
    expect(isLiveARTargetVisible(1000, 1701, 700)).toBe(false);

    const rect = computeStrictObjectOverlayRect({ x: 0.05, y: 0.2, w: 0.34, h: 0.4 });
    expect(rect).toEqual({ x: 0.05, y: 0.2, w: 0.34, h: 0.4 });
  });
});
