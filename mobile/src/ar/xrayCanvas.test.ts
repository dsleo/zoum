import { describe, it, expect } from "vitest";
import {
  XRayRenderer,
  type XRayHotspot,
  type XRayRenderState,
  type XRaySceneKind
} from "./xrayCanvas.ts";

interface ContextCall {
  method: string;
  args: unknown[];
}

function createMockCanvas(initialWidth = 300, initialHeight = 150) {
  const calls: ContextCall[] = [];
  let maxShadowBlur = 0;

  const makeGradient = () => ({
    addColorStop: () => {}
  });

  const record = (method: string) => (...args: unknown[]) => {
    calls.push({ method, args });
  };

  let shadowBlurVal = 0;
  const ctx: Record<string, unknown> = {
    globalAlpha: 1,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    lineDashOffset: 0,
    font: "",
    textAlign: "start",
    textBaseline: "alphabetic",
    shadowColor: "transparent",
    get shadowBlur() {
      return shadowBlurVal;
    },
    set shadowBlur(v: number) {
      shadowBlurVal = v;
      if (v > maxShadowBlur) maxShadowBlur = v;
    },
    save: record("save"),
    restore: record("restore"),
    setTransform: record("setTransform"),
    clearRect: record("clearRect"),
    beginPath: record("beginPath"),
    closePath: record("closePath"),
    rect: record("rect"),
    moveTo: record("moveTo"),
    lineTo: record("lineTo"),
    arcTo: record("arcTo"),
    arc: record("arc"),
    ellipse: record("ellipse"),
    quadraticCurveTo: record("quadraticCurveTo"),
    clip: record("clip"),
    fill: record("fill"),
    stroke: record("stroke"),
    fillRect: record("fillRect"),
    strokeRect: record("strokeRect"),
    fillText: record("fillText"),
    drawImage: record("drawImage"),
    translate: record("translate"),
    rotate: record("rotate"),
    scale: record("scale"),
    setLineDash: record("setLineDash"),
    createLinearGradient: () => makeGradient(),
    createRadialGradient: () => makeGradient()
  };

  const canvas = {
    width: initialWidth,
    height: initialHeight,
    getContext: (type: string) => (type === "2d" ? ctx : null)
  } as unknown as HTMLCanvasElement;

  return {
    canvas,
    calls,
    getMaxShadowBlur: () => maxShadowBlur,
    clearCalls: () => {
      calls.length = 0;
    }
  };
}

function makeBaseState(overrides: Partial<XRayRenderState> = {}): XRayRenderState {
  return {
    kind: "refrigerator",
    box: { x: 0.25, y: 0.15, w: 0.5, h: 0.65 },
    peel: 1,
    boost: 0.35,
    activeHotspot: 0,
    hotspots: [
      { index: 0, nx: 0.45, ny: 0.35, label: "Pin 1" },
      { index: 1, nx: 0.70, ny: 0.80, label: "Pin 2" },
      { index: 2, nx: 0.85, ny: 0.45, label: "Pin 3" }
    ],
    tiltX: 0.2,
    tiltY: -0.15,
    pointerX: null,
    pointerY: null,
    pointerActive: false,
    fallbackImg: null,
    fadeAlpha: 1,
    reducedMotion: false,
    ...overrides
  };
}

const ALL_SCENE_KINDS: XRaySceneKind[] = [
  "refrigerator",
  "microwave",
  "pot_kettle",
  "toaster",
  "radiator",
  "water_refraction",
  "prism_optics",
  "magnet_induction",
  "wireless_qi",
  "sky_rayleigh",
  "spoon_conduction",
  "straw_pressure",
  "balloon_pressure",
  "magnet_field",
  "sink_siphon",
  "hair_dryer_flow",
  "generic"
];

describe("XRayRenderer", () => {
  it("resizes a default 300×150 canvas backing buffer to 390×844 on first resize at dpr=1", () => {
    const { canvas } = createMockCanvas(300, 150);
    const renderer = new XRayRenderer(canvas);

    renderer.resize(390, 844);

    expect(canvas.width).toBe(390);
    expect(canvas.height).toBe(844);
  });

  it("calls beginPath() before portal clip() so the evenodd visor rect is not inherited", () => {
    const { canvas, calls } = createMockCanvas(300, 150);
    const renderer = new XRayRenderer(canvas);
    renderer.resize(390, 844);

    renderer.render(makeBaseState({ kind: "generic" }), 1000);

    // 1. Backdrop fill("evenodd") must share one path starting with beginPath -> rect -> roundedRectPath(begin=false)
    const evenOddIdx = calls.findIndex((c) => c.method === "fill" && c.args[0] === "evenodd");
    expect(evenOddIdx).toBeGreaterThan(0);

    const rectIdx = calls
      .slice(0, evenOddIdx)
      .map((c, i) => ({ c, i }))
      .reverse()
      .find(({ c }) => c.method === "rect")?.i;
    expect(rectIdx).toBeDefined();
    // Ensure no stray beginPath occurred between outer rect and evenodd fill
    const beginBetweenRectAndEvenOdd = calls
      .slice((rectIdx ?? 0) + 1, evenOddIdx)
      .some((c) => c.method === "beginPath");
    expect(beginBetweenRectAndEvenOdd).toBe(false);

    // 2. Portal clip() must be preceded by a fresh beginPath() AFTER the evenodd fill
    const clipIdx = calls.findIndex((c, i) => i > evenOddIdx && c.method === "clip");
    expect(clipIdx).toBeGreaterThan(evenOddIdx);

    const opsBeforeClip = calls.slice(evenOddIdx + 1, clipIdx).map((c) => c.method);
    const beginBeforeClipIdx = opsBeforeClip.indexOf("beginPath");
    const moveBeforeClipIdx = opsBeforeClip.indexOf("moveTo");
    expect(beginBeforeClipIdx).toBeGreaterThanOrEqual(0);
    expect(moveBeforeClipIdx).toBeGreaterThan(beginBeforeClipIdx);
    expect(opsBeforeClip).not.toContain("rect");
  });

  it("clamps portal cleanly inside safeTop..safeBottom on landscape 844×390 without clamp inversion", () => {
    const { canvas } = createMockCanvas(300, 150);
    const renderer = new XRayRenderer(canvas);
    renderer.resize(844, 390);

    const safeTop = 58;
    const safeBottom = 390 - 182; // 208

    for (const kind of ALL_SCENE_KINDS) {
      renderer.resetSmoothing();
      // Test extreme boxes: tall full-height, very short, top-edge, bottom-edge
      for (const box of [
        { x: 0.3, y: 0.05, w: 0.35, h: 0.9 },
        { x: 0.35, y: 0.4, w: 0.2, h: 0.15 },
        { x: 0.0, y: 0.0, w: 0.25, h: 0.25 },
        { x: 0.75, y: 0.75, w: 0.25, h: 0.25 }
      ]) {
        renderer.resetSmoothing();
        renderer.render(makeBaseState({ kind, box }), 1000);
        const portal = renderer.lastPortalRect;

        expect(portal.w).toBeGreaterThan(0);
        expect(portal.h).toBeGreaterThan(0);
        expect(portal.y).toBeGreaterThanOrEqual(safeTop);
        expect(portal.y + portal.h).toBeLessThanOrEqual(safeBottom);
        expect(portal.x).toBeGreaterThanOrEqual(14);
        expect(portal.x + portal.w).toBeLessThanOrEqual(844 - 14);
      }
    }
  });

  it("renders all 17 XRaySceneKinds without throwing and without setting shadowBlur > 0", () => {
    const { canvas, getMaxShadowBlur } = createMockCanvas(300, 150);
    const renderer = new XRayRenderer(canvas);
    renderer.resize(390, 844);

    for (const kind of ALL_SCENE_KINDS) {
      expect(() => {
        renderer.render(makeBaseState({ kind, boost: 0, activeHotspot: 0 }), 1000);
        renderer.render(
          makeBaseState({
            kind,
            boost: 1,
            activeHotspot: 2,
            pointerActive: true,
            pointerX: 195,
            pointerY: 360
          }),
          1016
        );
      }).not.toThrow();
    }

    expect(getMaxShadowBlur()).toBe(0);
  });

  it("hitTestHotspot and hitTest detect pins within hit radius and return -1 / outside otherwise", () => {
    const { canvas } = createMockCanvas(300, 150);
    const renderer = new XRayRenderer(canvas);
    renderer.resize(390, 844);

    const hotspots: XRayHotspot[] = [
      { index: 0, nx: 0.25, ny: 0.3, label: "First" },
      { index: 1, nx: 0.75, ny: 0.7, label: "Second" }
    ];
    renderer.render(makeBaseState({ kind: "microwave", hotspots }), 1000);
    const p = renderer.lastPortalRect;

    const pin0X = p.x + 0.25 * p.w;
    const pin0Y = p.y + 0.3 * p.h;
    const pin1X = p.x + 0.75 * p.w;
    const pin1Y = p.y + 0.7 * p.h;

    expect(renderer.hitTestHotspot(pin0X, pin0Y, hotspots)).toBe(0);
    expect(renderer.hitTestHotspot(pin0X + 18, pin0Y - 12, hotspots)).toBe(0);
    expect(renderer.hitTestHotspot(pin1X, pin1Y, hotspots)).toBe(1);

    // Center of portal far from both pins
    const midX = p.x + 0.5 * p.w;
    const midY = p.y + 0.5 * p.h;
    expect(renderer.hitTestHotspot(midX, midY, hotspots)).toBe(-1);
    expect(renderer.hitTest(midX, midY, hotspots)).toEqual({ kind: "portal" });

    // Outside portal completely
    expect(renderer.hitTestHotspot(2, 2, hotspots)).toBe(-1);
    expect(renderer.hitTest(2, 2, hotspots)).toEqual({ kind: "outside" });
  });

  it("does not advance rippleT when reducedMotion is true, and uses dt-based timing when false", () => {
    const { canvas, calls, clearCalls } = createMockCanvas(300, 150);
    const renderer = new XRayRenderer(canvas);
    renderer.resize(390, 844);

    // Trigger ripple at a unique coordinate so we can identify ripple arc calls cleanly
    renderer.triggerTapRipple(123, 234);

    // Render multiple frames under reducedMotion: true — ripple should neither draw nor advance
    const reducedState = makeBaseState({ kind: "generic", peel: 0, hotspots: [], reducedMotion: true });
    clearCalls();
    renderer.render(reducedState, 1000);
    renderer.render(reducedState, 1200);
    renderer.render(reducedState, 1400);
    const reducedRippleArcs = calls.filter(
      (c) => c.method === "arc" && c.args[0] === 123 && c.args[1] === 234
    );
    expect(reducedRippleArcs).toHaveLength(0);

    // Now render with reducedMotion: false at the same timestamp — ripple must STILL start at full radius (16px, i.e. rippleT === 1)
    const activeState = makeBaseState({ kind: "generic", peel: 0, hotspots: [], reducedMotion: false });
    clearCalls();
    renderer.render(activeState, 1400);
    const firstActiveArc = calls.find(
      (c) => c.method === "arc" && c.args[0] === 123 && c.args[1] === 234
    );
    expect(firstActiveArc).toBeDefined();
    expect(firstActiveArc!.args[2]).toBeCloseTo(16, 4);

    // Verify 60 Hz (2 frames × 16.67ms) and 120 Hz (4 frames × 8.335ms) advance ripple identically
    const runAtFrameStep = (stepMs: number, frames: number) => {
      const mock = createMockCanvas(300, 150);
      const r = new XRayRenderer(mock.canvas);
      r.resize(390, 844);
      r.triggerTapRipple(123, 234);
      const st = makeBaseState({ kind: "generic", peel: 0, hotspots: [], reducedMotion: false });
      let t = 1000;
      r.render(st, t);
      for (let i = 0; i < frames; i++) {
        t += stepMs;
        mock.clearCalls();
        r.render(st, t);
      }
      const arc = mock.calls.find((c) => c.method === "arc" && c.args[0] === 123 && c.args[1] === 234);
      return arc?.args[2] as number;
    };

    const rad60Hz = runAtFrameStep(1000 / 60, 6); // 100ms elapsed
    const rad120Hz = runAtFrameStep(1000 / 120, 12); // 100ms elapsed
    expect(rad60Hz).toBeGreaterThan(16);
    expect(rad120Hz).toBeCloseTo(rad60Hz, 4);
  });
});
