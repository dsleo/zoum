import { afterEach, describe, expect, it, vi } from "vitest";
import type { Stage1ObjectEntry, Stage2StateCandidate } from "../types.ts";
import {
  computeDemoPhotoRect,
  isCameraStreamLive,
  requestRearCameraStream,
  sampleSimulatedDetections,
  watchCameraStreamEnded
} from "../cameraFeed.ts";
import {
  computeBoxLockedOverlayRect,
  computeCoverSourceCrop,
  computeStrictObjectOverlayRect,
  ensureKatexLoaded,
  evaluateStage2Scores,
  formatScienceText,
  hasCameraCaptureAnchor,
  isAmbiguousCocoAlias,
  isLiveARTargetVisible,
  isObjectAllowedForAge,
  mapContainBoxToViewport,
  mapDetectorLabelToOntology,
  mapVideoBoxToViewport,
  padNormalizedBox,
  passesDetectionGuard,
  requiresClipVerification,
  resolveCalloutLabel
} from "./pipeline.ts";
import { VisionEngine } from "./visionEngine.ts";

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

  it("applies stricter confidence/area guards and flags ambiguous COCO aliases (oven, bowl)", () => {
    const potEntry: Stage1ObjectEntry = {
      object: "pot_of_water",
      display_name: "Pot of Water",
      synonyms: ["saucepan"],
      detector_aliases: ["bowl", "pot"],
      min_age: 5,
      state_count: 2,
      requires_stage2: true,
      direct_mechanism_id: null,
      requires_confirmation: true
    };
    const cooktopEntry: Stage1ObjectEntry = {
      object: "induction_cooktop",
      display_name: "Induction Cooktop",
      synonyms: ["induction stove"],
      detector_aliases: ["oven"],
      min_age: 5,
      state_count: 1,
      requires_stage2: false,
      direct_mechanism_id: "electromagnetic_induction",
      requires_confirmation: true
    };

    expect(isAmbiguousCocoAlias("bowl", potEntry)).toBe(true);
    expect(isAmbiguousCocoAlias("pot", potEntry)).toBe(false);
    expect(isAmbiguousCocoAlias("oven", cooktopEntry)).toBe(true);
    expect(requiresClipVerification("bowl", potEntry)).toBe(true);
    expect(requiresClipVerification("refrigerator", SAMPLE_STAGE1[0])).toBe(false);

    // Ordinary cereal bowl / mediocre oven scores are rejected
    expect(passesDetectionGuard("pot_of_water", 0.56, { x: 0.2, y: 0.3, w: 0.2, h: 0.2 }, "bowl")).toBe(false);
    expect(passesDetectionGuard("induction_cooktop", 0.52, { x: 0.2, y: 0.3, w: 0.25, h: 0.2 }, "oven")).toBe(false);
    // Small bowl box rejected even with high score
    expect(passesDetectionGuard("pot_of_water", 0.80, { x: 0.2, y: 0.3, w: 0.08, h: 0.08 }, "bowl")).toBe(false);
    // Direct "pot" label still passes standard guard; very confident large bowl/oven pass
    expect(passesDetectionGuard("pot_of_water", 0.50, { x: 0.2, y: 0.3, w: 0.15, h: 0.15 }, "pot")).toBe(true);
    expect(passesDetectionGuard("pot_of_water", 0.72, { x: 0.2, y: 0.3, w: 0.2, h: 0.2 }, "bowl")).toBe(true);
    expect(passesDetectionGuard("induction_cooktop", 0.70, { x: 0.2, y: 0.3, w: 0.25, h: 0.2 }, "oven")).toBe(true);
  });
});

describe("Camera Feed Constraints, Track-Ended Hooks & Reduced Motion", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("freezes simulated sway and jitter completely when reducedMotion is enabled", () => {
    const r0 = computeDemoPhotoRect(390, 844, 0, undefined, { reducedMotion: true });
    const r5 = computeDemoPhotoRect(390, 844, 5432, undefined, { reducedMotion: true });
    expect(r0).toEqual(r5);

    const d0 = sampleSimulatedDetections(0, SAMPLE_STAGE1, 99, 390, 844, { reducedMotion: true });
    const d5 = sampleSimulatedDetections(5432, SAMPLE_STAGE1, 99, 390, 844, { reducedMotion: true });
    expect(d0.detections).toEqual(d5.detections);
  });

  it("watches video tracks for ended events cleanly and checks stream liveness", () => {
    const listeners = new Map<string, Set<() => void>>();
    const track = {
      readyState: "live",
      addEventListener: vi.fn((ev: string, fn: () => void) => {
        if (!listeners.has(ev)) listeners.set(ev, new Set());
        listeners.get(ev)!.add(fn);
      }),
      removeEventListener: vi.fn((ev: string, fn: () => void) => {
        listeners.get(ev)?.delete(fn);
      })
    };
    const stream = { getVideoTracks: () => [track] } as unknown as MediaStream;

    expect(isCameraStreamLive(null)).toBe(false);
    expect(isCameraStreamLive(stream)).toBe(true);

    const onEnded = vi.fn();
    const unsub = watchCameraStreamEnded(stream, onEnded);
    track.readyState = "ended";
    listeners.get("ended")?.forEach((fn) => fn());
    listeners.get("ended")?.forEach((fn) => fn());
    expect(onEnded).toHaveBeenCalledTimes(1);
    expect(isCameraStreamLive(stream)).toBe(false);

    unsub();
    expect(track.removeEventListener).toHaveBeenCalledTimes(1);
  });

  it("requests 720p ideal first and falls back on OverconstrainedError without retrying NotAllowedError", async () => {
    const fakeStream = { getVideoTracks: () => [] } as unknown as MediaStream;
    const overconstrained = Object.assign(new Error("constraints"), { name: "OverconstrainedError" });
    const getUserMedia = vi
      .fn()
      .mockRejectedValueOnce(overconstrained)
      .mockResolvedValueOnce(fakeStream);
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });

    const stream = await requestRearCameraStream();
    expect(stream).toBe(fakeStream);
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(getUserMedia.mock.calls[0][0]).toEqual({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });
    expect(getUserMedia.mock.calls[1][0]).toEqual({
      video: { facingMode: { ideal: "environment" } },
      audio: false
    });

    const denied = Object.assign(new Error("denied"), { name: "NotAllowedError" });
    const deniedGum = vi.fn().mockRejectedValue(denied);
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: deniedGum } });
    await expect(requestRearCameraStream()).rejects.toThrow("denied");
    expect(deniedGum).toHaveBeenCalledTimes(1);
  });
});

describe("VisionEngine CLIP Fallback & Center-Reticle Auto-Assist", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function createEngineStub(): VisionEngine {
    const fakeCtx = { drawImage: vi.fn(), fillRect: vi.fn(), getImageData: vi.fn() };
    vi.stubGlobal("document", {
      createElement: vi.fn(() => ({
        width: 0,
        height: 0,
        getContext: vi.fn(() => fakeCtx)
      }))
    });
    return new VisionEngine(() => {});
  }

  it("never promotes uncertain disambiguate CLIP fallback results into live detections", async () => {
    const engine = createEngineStub();
    const matchMock = vi.fn().mockResolvedValue({
      decision: {
        kind: "disambiguate",
        candidates: [
          {
            entry: { index: 0, object: "refrigerator", display_name: "Refrigerator", min_age: 10, is_background: false },
            score: 0.25
          }
        ]
      },
      latencyMs: 90
    });
    Object.assign(engine as unknown as Record<string, unknown>, {
      stage1ClipFallback: true,
      clipMatcher: { ready: true, matchTapAnywhere: matchMock, dispose: vi.fn() }
    });

    const source = { width: 640, height: 480 } as HTMLCanvasElement;
    const res = await engine.detectFrame(source, SAMPLE_STAGE1, { width: 390, height: 844 }, 99);
    expect(res.detections).toEqual([]);
  });

  it("classifies the center reticle hands-free across all allowed objects only on strict resolved matches", async () => {
    const engine = createEngineStub();
    const matchMock = vi
      .fn()
      .mockResolvedValueOnce({
        decision: {
          kind: "resolved",
          entry: { index: 0, object: "tea_kettle", display_name: "Tea Kettle", min_age: 8, is_background: false },
          score: 0.31,
          topCandidates: []
        },
        latencyMs: 85
      })
      .mockResolvedValueOnce({
        decision: { kind: "disambiguate", candidates: [] },
        latencyMs: 82
      });
    Object.assign(engine as unknown as Record<string, unknown>, {
      clipMatcher: { ready: true, matchTapAnywhere: matchMock, dispose: vi.fn() }
    });

    const source = { width: 1280, height: 720 } as HTMLCanvasElement;
    const hit = await engine.classifyCenterReticle(source, ["tea_kettle", "refrigerator"]);
    expect(hit).not.toBeNull();
    if (hit) {
      expect(hit.object).toBe("tea_kettle");
      expect(hit.score).toBe(0.31);
      expect(hit.box.x + hit.box.w / 2).toBeCloseTo(0.5, 2);
      expect(hit.box.y + hit.box.h / 2).toBeCloseTo(0.5, 2);
    }

    const miss = await engine.classifyCenterReticle(source, ["tea_kettle", "refrigerator"]);
    expect(miss).toBeNull();
  });
});
