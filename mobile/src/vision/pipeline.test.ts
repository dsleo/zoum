import { describe, expect, it } from "vitest";
import type { Stage1ObjectEntry, Stage2StateCandidate } from "../types.ts";
import {
  evaluateStage2Scores,
  formatScienceText,
  mapDetectorLabelToOntology,
  mapVideoBoxToViewport,
  padNormalizedBox,
  resolveCalloutLabel
} from "./pipeline.ts";

const SAMPLE_STAGE1: Stage1ObjectEntry[] = [
  {
    object: "refrigerator",
    display_name: "Refrigerator",
    synonyms: ["fridge"],
    detector_aliases: ["refrigerator"],
    state_count: 1,
    requires_stage2: false,
    direct_mechanism_id: "vapor_compression_cycle"
  },
  {
    object: "glass_of_water",
    display_name: "Glass of Water",
    synonyms: ["tumbler", "drinking glass"],
    detector_aliases: ["cup", "wine glass"],
    state_count: 2,
    requires_stage2: true,
    direct_mechanism_id: null
  }
];

const SAMPLE_STAGE2: Stage2StateCandidate[] = [
  {
    state: "bent_straw",
    visual_cue: "Straw appears bent at waterline.",
    clip_prompt: "a photo of glass of water: straw appears bent at waterline.",
    mechanism_id: "refraction_and_dispersion",
    mechanism_title: "Refraction & Chromatic Dispersion",
    status: "ai_draft"
  },
  {
    state: "condensation_droplets",
    visual_cue: "Water beads on outside of iced glass.",
    clip_prompt: "a photo of glass of water: water beads on outside of iced glass.",
    mechanism_id: "phase_change_latent_heat",
    mechanism_title: "Phase Change & Latent Heat",
    status: "ai_draft"
  }
];

describe("Stage 1 & Stage 2 Ontology Pipeline", () => {
  it("maps COCO detector aliases, synonyms, and canonical IDs deterministically", () => {
    expect(mapDetectorLabelToOntology("cup", SAMPLE_STAGE1)?.object).toBe("glass_of_water");
    expect(mapDetectorLabelToOntology("fridge", SAMPLE_STAGE1)?.object).toBe("refrigerator");
    expect(mapDetectorLabelToOntology("bicycle", SAMPLE_STAGE1)).toBeNull();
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
    // 1280x720 video displayed in 390x844 portrait container (object-fit: cover crops sides)
    const centered = mapVideoBoxToViewport(
      { x: 0.4, y: 0.3, w: 0.2, h: 0.4 },
      1280,
      720,
      390,
      844
    );
    // Center stays horizontally centered around 0.5, vertical coordinates stay exact
    expect(centered.x + centered.w / 2).toBeCloseTo(0.5, 2);
    expect(centered.y).toBeCloseTo(0.3, 2);
    expect(centered.h).toBeCloseTo(0.4, 2);
    // Horizontal width expands relative to cropped viewport width
    expect(centered.w).toBeGreaterThan(0.5);
  });

  it("formats inline LaTeX cleanly and escapes HTML safely", () => {
    const formatted = formatScienceText("Heat $Q_H = Q_C + W$ & <script>");
    expect(formatted).toContain('<span class="math-inline">Q_H = Q_C + W</span>');
    expect(formatted).not.toContain("<script>");
  });
});
