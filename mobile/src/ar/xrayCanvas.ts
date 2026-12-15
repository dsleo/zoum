import type { NormalizedBox } from "../types.ts";
import { OneEuroFilter } from "../vision/oneEuroFilter.ts";
import {
  ATELIER_XRAY_PALETTE,
  clamp,
  drawGlowSprite,
  rgbaFromTuple,
  roundedRectPath,
  strokePathGlow,
  type PortalRect
} from "./scenes/helpers.ts";
import {
  drawFridgeRearRoomHeat,
  drawFridgeXRayInterior,
  drawMicrowaveXRayInterior
} from "./scenes/fridgeMicrowave.ts";
import {
  drawPotKettleXRayInterior,
  drawRadiatorRoomHeatPlumes,
  drawRadiatorXRayInterior,
  drawSpoonConductionXRayInterior,
  drawToasterXRayInterior
} from "./scenes/thermalScenes.ts";
import {
  drawMagnetInductionXRayInterior,
  drawPrismOpticsXRayInterior,
  drawSkyRayleighXRayInterior,
  drawWaterRefractionXRayInterior
} from "./scenes/opticsMagnetScenes.ts";
import {
  drawBalloonPressureXRayInterior,
  drawHairDryerFlowXRayInterior,
  drawMagnetFieldXRayInterior,
  drawSinkSiphonXRayInterior,
  drawStrawPressureXRayInterior,
  drawWirelessQiXRayInterior
} from "./scenes/everydayScenes.ts";

export type { PortalRect };

export type XRaySceneKind =
  | "refrigerator"
  | "microwave"
  | "pot_kettle"
  | "toaster"
  | "radiator"
  | "water_refraction"
  | "prism_optics"
  | "magnet_induction"
  | "wireless_qi"
  | "sky_rayleigh"
  | "spoon_conduction"
  | "straw_pressure"
  | "balloon_pressure"
  | "magnet_field"
  | "sink_siphon"
  | "hair_dryer_flow"
  | "generic";

export interface XRayHotspot {
  index: number;
  /** Normalized coordinates [0..1] inside the X-Ray portal rect */
  nx: number;
  ny: number;
  label: string;
}

export interface XRayRenderState {
  kind: XRaySceneKind;
  box: NormalizedBox;
  /** Peel-back amount [0..1]: 0 = real object, 1 = full Atelier cutaway cavity */
  peel: number;
  /** Extra play boost [0..1] triggered by kid tapping the mechanism or Boost button */
  boost: number;
  /** Active hotspot index (-1 if none) */
  activeHotspot: number;
  hotspots: XRayHotspot[];
  /** Device tilt parallax [-1..1] */
  tiltX: number;
  tiltY: number;
  /** Optional finger X-Ray flashlight position in viewport px */
  pointerX: number | null;
  pointerY: number | null;
  pointerActive: boolean;
  /** Optional fallback SVG image for generic objects */
  fallbackImg: HTMLImageElement | null;
  /** Master dissolve opacity [0..1] for smooth fade-out when looking away from the object */
  fadeAlpha?: number;
  reducedMotion: boolean;
}

/**
 * 60 FPS Atelier Pop-Up "Superhero X-Ray Vision" Canvas Renderer.
 * Composites a warm recessed blueprint cutaway, luminous procedural physics particles,
 * 2.5D gyro parallax, interactive finger flashlight, and tappable hotspots directly over live video.
 */
export class XRayRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private dpr = 0;
  private lastPortal: PortalRect = { x: 40, y: 120, w: 300, h: 360, r: 24 };
  private smoothedBox: NormalizedBox | null = null;
  private readonly cxFilter = new OneEuroFilter(0.55, 2.4, 1.0);
  private readonly cyFilter = new OneEuroFilter(0.55, 2.4, 1.0);
  private readonly wFilter = new OneEuroFilter(0.22, 0.6, 1.0);
  private readonly hFilter = new OneEuroFilter(0.22, 0.6, 1.0);
  private lastNowMs: number | null = null;
  private rippleT = 0;
  private rippleX = 0;
  private rippleY = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D context unavailable for X-Ray canvas");
    this.ctx = ctx;
  }

  public get lastPortalRect(): PortalRect {
    return { ...this.lastPortal };
  }

  public resize(viewW: number, viewH: number): void {
    const w = Math.max(1, Math.round(viewW));
    const h = Math.max(1, Math.round(viewH));
    const rawDpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    const dpr = Math.min(2, Math.max(1, rawDpr));
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    if (
      this.canvas.width !== targetW ||
      this.canvas.height !== targetH ||
      w !== this.width ||
      h !== this.height ||
      dpr !== this.dpr
    ) {
      this.width = w;
      this.height = h;
      this.dpr = dpr;
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
  }

  public resetSmoothing(): void {
    this.smoothedBox = null;
    this.cxFilter.reset();
    this.cyFilter.reset();
    this.wFilter.reset();
    this.hFilter.reset();
    this.lastNowMs = null;
  }

  public triggerTapRipple(px: number, py: number): void {
    this.rippleX = px;
    this.rippleY = py;
    this.rippleT = 1;
  }

  public hitTestHotspot(cssX: number, cssY: number, hotspots: XRayHotspot[]): number {
    const p = this.lastPortal;
    for (const hs of hotspots) {
      const hx = p.x + hs.nx * p.w;
      const hy = p.y + hs.ny * p.h;
      const dist = Math.hypot(cssX - hx, cssY - hy);
      if (dist <= 30) {
        return hs.index;
      }
    }
    return -1;
  }

  /** Hit-test viewport coordinates against glowing hotspots or the interactive X-Ray interior. */
  public hitTest(
    px: number,
    py: number,
    hotspots: XRayHotspot[]
  ): { kind: "hotspot"; index: number } | { kind: "portal" } | { kind: "outside" } {
    const hitIdx = this.hitTestHotspot(px, py, hotspots);
    if (hitIdx >= 0) {
      return { kind: "hotspot", index: hitIdx };
    }
    const p = this.lastPortal;
    if (px >= p.x - 16 && px <= p.x + p.w + 16 && py >= p.y - 16 && py <= p.y + p.h + 16) {
      return { kind: "portal" };
    }
    return { kind: "outside" };
  }

  public render(state: XRayRenderState, nowMs: number): void {
    const ctx = this.ctx;
    const W = this.width || Math.max(1, this.canvas.width) || 390;
    const H = this.height || Math.max(1, this.canvas.height) || 844;
    const dpr = this.dpr || 1;

    const dt =
      this.lastNowMs === null ? 0 : Math.min(0.05, Math.max(0, (nowMs - this.lastNowMs) / 1000));
    this.lastNowMs = nowMs;

    // Velocity-adaptive 1-Euro stabilization with micro-jitter deadband on center & size
    // Keeps X-Ray rock-steady during natural hand tremor while gliding smoothly during real pans
    const rawCx = state.box.x + state.box.w * 0.5;
    const rawCy = state.box.y + state.box.h * 0.5;
    if (!this.smoothedBox) {
      const fCx = this.cxFilter.filter(rawCx, nowMs);
      const fCy = this.cyFilter.filter(rawCy, nowMs);
      const fW = this.wFilter.filter(state.box.w, nowMs);
      const fH = this.hFilter.filter(state.box.h, nowMs);
      this.smoothedBox = { x: fCx - fW * 0.5, y: fCy - fH * 0.5, w: fW, h: fH };
    } else {
      const prevCx = this.smoothedBox.x + this.smoothedBox.w * 0.5;
      const prevCy = this.smoothedBox.y + this.smoothedBox.h * 0.5;
      const targetCx = Math.abs(rawCx - prevCx) < 0.006 ? prevCx : rawCx;
      const targetCy = Math.abs(rawCy - prevCy) < 0.006 ? prevCy : rawCy;
      const targetW = Math.abs(state.box.w - this.smoothedBox.w) < 0.014 ? this.smoothedBox.w : state.box.w;
      const targetH = Math.abs(state.box.h - this.smoothedBox.h) < 0.014 ? this.smoothedBox.h : state.box.h;

      const fCx = this.cxFilter.filter(targetCx, nowMs);
      const fCy = this.cyFilter.filter(targetCy, nowMs);
      const fW = Math.max(0.04, this.wFilter.filter(targetW, nowMs));
      const fH = Math.max(0.04, this.hFilter.filter(targetH, nowMs));
      this.smoothedBox = { x: fCx - fW * 0.5, y: fCy - fH * 0.5, w: fW, h: fH };
    }

    const portal = this.computePortalRect(this.smoothedBox, state.kind, W, H);
    this.lastPortal = portal;

    const t = state.reducedMotion ? 0 : nowMs * 0.001;
    const fade = clamp(state.fadeAlpha ?? 1, 0, 1);
    const peel = clamp(state.peel, 0, 1) * fade;
    const boost = clamp(state.boost, 0, 1);
    const parallaxX = state.reducedMotion ? 0 : state.tiltX * 14;
    const parallaxY = state.reducedMotion ? 0 : state.tiltY * 12;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (fade <= 0.01) {
      ctx.restore();
      return;
    }
    ctx.globalAlpha = fade;

    // 1. Subtle Atelier Visor Surround (dims real camera slightly outside the object so X-Ray glows!)
    const surroundAlpha = 0.18 + peel * 0.36;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    roundedRectPath(ctx, portal.x, portal.y, portal.w, portal.h, portal.r, false);
    ctx.fillStyle = rgbaFromTuple(ATELIER_XRAY_PALETTE.surroundRgb, surroundAlpha);
    ctx.fill("evenodd");
    ctx.restore();

    // 2. Determine active reveal mask: full portal at high peel OR finger X-Ray flashlight when peeled down!
    const hasTorch = state.pointerActive && state.pointerX !== null && state.pointerY !== null;
    const effectivePeel = peel;

    // 3. Draw recessed Atelier X-Ray cavity inside the portal
    if (effectivePeel > 0.02 || hasTorch) {
      ctx.save();
      roundedRectPath(ctx, portal.x, portal.y, portal.w, portal.h, portal.r);
      ctx.clip();

      // If peel is low and child drags finger, reveal through a glowing circular X-Ray flashlight!
      if (effectivePeel < 0.25 && hasTorch && state.pointerX !== null && state.pointerY !== null) {
        const torchR = Math.min(portal.w, portal.h) * 0.44 + 26;
        ctx.beginPath();
        ctx.arc(state.pointerX, state.pointerY, torchR, 0, Math.PI * 2);
        ctx.clip();
      }

      const cavityAlpha = effectivePeel < 0.25 && hasTorch ? 0.9 : Math.min(0.92, effectivePeel * 0.96);

      // Deep warm Atelier slate-indigo cutaway background (cohesive with paper palette, never cold green)
      const bgGrad = ctx.createLinearGradient(portal.x, portal.y, portal.x + portal.w, portal.y + portal.h);
      bgGrad.addColorStop(0, rgbaFromTuple(ATELIER_XRAY_PALETTE.cavityTopRgb, cavityAlpha));
      bgGrad.addColorStop(1, rgbaFromTuple(ATELIER_XRAY_PALETTE.cavityBottomRgb, cavityAlpha * 0.94));
      ctx.fillStyle = bgGrad;
      ctx.fillRect(portal.x, portal.y, portal.w, portal.h);

      // Layer 1 (Deep): Subtle Atelier blueprint dot grid with 0.35x parallax
      this.drawBlueprintGrid(ctx, portal, parallaxX * 0.35, parallaxY * 0.35, cavityAlpha * 0.24);

      // Layer 2 (Mid + Foreground): Hero procedural physics VFX or enhanced Atelier SVG cutaway
      ctx.save();
      ctx.globalAlpha = Math.min(1, cavityAlpha * 1.12);
      switch (state.kind) {
        case "refrigerator":
          drawFridgeXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.activeHotspot);
          break;
        case "microwave":
          drawMicrowaveXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.activeHotspot);
          break;
        case "pot_kettle":
          drawPotKettleXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.activeHotspot);
          break;
        case "toaster":
          drawToasterXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.activeHotspot);
          break;
        case "radiator":
          drawRadiatorXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.activeHotspot);
          break;
        case "water_refraction":
          drawWaterRefractionXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.activeHotspot);
          break;
        case "prism_optics":
          drawPrismOpticsXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.activeHotspot);
          break;
        case "magnet_induction":
          drawMagnetInductionXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.activeHotspot);
          break;
        case "wireless_qi":
          drawWirelessQiXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.activeHotspot);
          break;
        case "sky_rayleigh":
          drawSkyRayleighXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.activeHotspot);
          break;
        case "spoon_conduction":
          drawSpoonConductionXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.activeHotspot);
          break;
        case "straw_pressure":
          drawStrawPressureXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.activeHotspot);
          break;
        case "balloon_pressure":
          drawBalloonPressureXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.activeHotspot);
          break;
        case "magnet_field":
          drawMagnetFieldXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.activeHotspot);
          break;
        case "sink_siphon":
          drawSinkSiphonXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.activeHotspot);
          break;
        case "hair_dryer_flow":
          drawHairDryerFlowXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.activeHotspot);
          break;
        default:
          this.drawGenericXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.fallbackImg);
          break;
      }
      ctx.restore();

      // Interactive warm finger spotlight gleam inside the X-Ray cavity
      if (hasTorch && state.pointerX !== null && state.pointerY !== null) {
        const spot = ctx.createRadialGradient(
          state.pointerX,
          state.pointerY,
          4,
          state.pointerX,
          state.pointerY,
          96
        );
        spot.addColorStop(0, "rgba(255, 241, 198, 0.22)");
        spot.addColorStop(0.55, "rgba(248, 198, 72, 0.08)");
        spot.addColorStop(1, "rgba(248, 198, 72, 0)");
        ctx.fillStyle = spot;
        ctx.fillRect(portal.x, portal.y, portal.w, portal.h);
      }

      // Recessed inner cavity vignette shadow (makes portal look genuinely carved into the real object!)
      this.drawRecessedInnerShadow(ctx, portal, cavityAlpha);
      ctx.restore();
    }

    // 4. Exterior physics spilling OUT of the real object into the real room air!
    if (state.kind === "refrigerator" && effectivePeel > 0.15) {
      drawFridgeRearRoomHeat(ctx, portal, t, boost, effectivePeel, W);
    } else if (state.kind === "radiator" && effectivePeel > 0.15) {
      drawRadiatorRoomHeatPlumes(ctx, portal, t, boost, effectivePeel);
    }

    // 5. Crisp Atelier pop-up portal frame + glowing sunflower scanner corners
    this.drawPortalFrame(ctx, portal, t, peel, boost);

    // 6. Finger X-Ray torch ring indicator when dragging at low peel
    if (hasTorch && effectivePeel < 0.25 && state.pointerX !== null && state.pointerY !== null) {
      const torchR = Math.min(portal.w, portal.h) * 0.44 + 26;
      ctx.save();
      ctx.beginPath();
      ctx.arc(state.pointerX, state.pointerY, torchR, 0, Math.PI * 2);
      ctx.strokeStyle = rgbaFromTuple(ATELIER_XRAY_PALETTE.sunflowerRgb, 0.85);
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 6]);
      ctx.stroke();
      ctx.restore();
    }

    // 7. Interactive tap ripple feedback (frame-rate-independent dt; skipped under reducedMotion)
    if (!state.reducedMotion && this.rippleT > 0.01) {
      this.rippleT = Math.max(0, this.rippleT - dt * 2.7);
      if (this.rippleT > 0.01) {
        ctx.save();
        const rad = 16 + (1 - this.rippleT) * 54;
        ctx.beginPath();
        ctx.arc(this.rippleX, this.rippleY, rad, 0, Math.PI * 2);
        ctx.strokeStyle = rgbaFromTuple(ATELIER_XRAY_PALETTE.sunflowerRgb, this.rippleT * 0.85);
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.restore();
      }
    }

    // 8. Numbered Atelier glowing hotspots (always crisp on top of the cavity)
    if (effectivePeel > 0.15 && state.hotspots.length > 0) {
      this.drawHotspots(ctx, portal, state.hotspots, state.activeHotspot, t, effectivePeel);
    }

    ctx.restore();
  }

  /** Keep portal faithfully nested inside the real object's silhouette without spilling over HUDs. */
  private computePortalRect(box: NormalizedBox, kind: XRaySceneKind, W: number, H: number): PortalRect {
    const rawX = box.x * W;
    const rawY = box.y * H;
    const rawW = box.w * W;
    const rawH = box.h * H;

    // Slight inset so the real object's edges frame our X-Ray cutaway cleanly
    const insetX = Math.min(12, rawW * 0.06);
    const insetY = Math.min(12, rawH * 0.05);
    const safeTop = H < 480 ? 58 : 76;
    const safeBottom = H < 480 ? H - 182 : H - 220;
    const maxW = Math.max(120, W - 28);
    const maxH = Math.max(84, safeBottom - safeTop);

    let desiredMinW = 168;
    let desiredMinH = 148;
    switch (kind) {
      case "refrigerator":
        desiredMinW = 136;
        desiredMinH = 210;
        break;
      case "water_refraction":
      case "straw_pressure":
        desiredMinW = 152;
        desiredMinH = 204;
        break;
      case "sky_rayleigh":
      case "prism_optics":
      case "hair_dryer_flow":
        desiredMinW = 212;
        desiredMinH = 158;
        break;
      case "toaster":
      case "magnet_field":
        desiredMinW = 188;
        desiredMinH = 154;
        break;
      case "radiator":
        desiredMinW = 194;
        desiredMinH = 164;
        break;
      case "spoon_conduction":
        desiredMinW = 202;
        desiredMinH = 148;
        break;
      case "pot_kettle":
      case "sink_siphon":
        desiredMinW = 176;
        desiredMinH = 178;
        break;
      case "magnet_induction":
      case "wireless_qi":
      case "balloon_pressure":
        desiredMinW = 178;
        desiredMinH = 178;
        break;
      default:
        desiredMinW = 168;
        desiredMinH = 148;
        break;
    }
    const minW = Math.min(desiredMinW, maxW);
    const minH = Math.min(desiredMinH, maxH);

    // First clip tall objects (like a refrigerator) to the visible band between top & bottom HUDs
    // so the cutaway stays anchored inside the real object instead of sliding upward onto the wall.
    const clippedTop = Math.max(safeTop, rawY + insetY);
    const clippedBottom = Math.min(safeBottom, rawY + rawH - insetY);
    const visibleH = clippedBottom - clippedTop;

    const w = clamp(rawW - insetX * 2, minW, maxW);
    let h: number;
    let y: number;
    if (visibleH >= minH) {
      h = Math.min(visibleH, maxH);
      y = clippedTop;
    } else {
      h = clamp(rawH - insetY * 2, minH, maxH);
      const cy = rawY + rawH * 0.5;
      y = clamp(cy - h * 0.5, safeTop, Math.max(safeTop, safeBottom - h));
    }

    const cx = rawX + rawW * 0.5;
    const x = clamp(cx - w * 0.5, 14, Math.max(14, W - 14 - w));
    const r = Math.min(26, Math.min(w, h) * 0.14);
    return { x, y, w, h, r };
  }

  private drawBlueprintGrid(
    ctx: CanvasRenderingContext2D,
    p: PortalRect,
    ox: number,
    oy: number,
    alpha: number
  ): void {
    const step = 18;
    ctx.fillStyle = rgbaFromTuple(ATELIER_XRAY_PALETTE.blueprintDotRgb, alpha);
    const startX = p.x + ((ox % step) + step) % step;
    const startY = p.y + ((oy % step) + step) % step;
    for (let y = startY; y < p.y + p.h; y += step) {
      for (let x = startX; x < p.x + p.w; x += step) {
        ctx.fillRect(x - 0.75, y - 0.75, 1.5, 1.5);
      }
    }
  }

  private drawRecessedInnerShadow(ctx: CanvasRenderingContext2D, p: PortalRect, alpha: number): void {
    ctx.save();
    roundedRectPath(ctx, p.x, p.y, p.w, p.h, p.r);
    ctx.strokeStyle = rgbaFromTuple(ATELIER_XRAY_PALETTE.shadowRgb, 0.55 * alpha);
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.restore();
  }

  private drawPortalFrame(
    ctx: CanvasRenderingContext2D,
    p: PortalRect,
    t: number,
    peel: number,
    boost: number
  ): void {
    const glow = 0.55 + 0.25 * Math.sin(t * 2.6) + boost * 0.2;
    ctx.save();

    // Soft outer warm-sunflower glow rim (2-pass stroke, zero shadowBlur)
    roundedRectPath(ctx, p.x, p.y, p.w, p.h, p.r);
    ctx.strokeStyle = rgbaFromTuple(ATELIER_XRAY_PALETTE.sunflowerRgb, 0.45 + peel * 0.42);
    ctx.lineWidth = 2.4;
    strokePathGlow(ctx, ATELIER_XRAY_PALETTE.sunflower, 6 + boost * 5, glow * 0.28);
    ctx.stroke();

    // Inner subtle dashed Atelier cut-paper guide
    roundedRectPath(ctx, p.x + 5, p.y + 5, p.w - 10, p.h - 10, Math.max(8, p.r - 4));
    ctx.strokeStyle = rgbaFromTuple(ATELIER_XRAY_PALETTE.paperCreamRgb, 0.22 * peel);
    ctx.lineWidth = 1.2;
    ctx.setLineDash([6, 6]);
    ctx.stroke();
    ctx.restore();
  }

  private drawGenericXRayInterior(
    ctx: CanvasRenderingContext2D,
    p: PortalRect,
    t: number,
    boost: number,
    px: number,
    py: number,
    img: HTMLImageElement | null
  ): void {
    const glow = ctx.createRadialGradient(
      p.x + p.w * 0.5 + px * 0.5,
      p.y + p.h * 0.5 + py * 0.5,
      10,
      p.x + p.w * 0.5,
      p.y + p.h * 0.5,
      Math.max(p.w, p.h) * 0.55
    );
    glow.addColorStop(0, `rgba(248, 198, 72, ${(0.2 + boost * 0.14).toFixed(3)})`);
    glow.addColorStop(1, "rgba(107, 163, 255, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(p.x, p.y, p.w, p.h);

    if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const pad = 14;
      const availW = Math.max(20, p.w - pad * 2);
      const availH = Math.max(20, p.h - pad * 2);
      const imgAspect = img.naturalWidth / img.naturalHeight;
      let dw = availW;
      let dh = dw / imgAspect;
      if (dh > availH) {
        dh = availH;
        dw = dh * imgAspect;
      }
      const dx = p.x + (p.w - dw) * 0.5 + px * 0.45;
      const dy = p.y + (p.h - dh) * 0.5 + py * 0.45;
      ctx.drawImage(img, dx, dy, dw, dh);
    }

    for (let i = 0; i < 8; i++) {
      const prog = (t * 0.28 * (1 + boost) + i * 0.13) % 1;
      const x = p.x + p.w * (0.14 + ((i * 0.27) % 0.72)) + Math.sin(t * 2 + i) * 7;
      const y = p.y + p.h * (0.88 - prog * 0.76);
      const a = Math.sin(prog * Math.PI) * 0.55;
      ctx.beginPath();
      ctx.arc(x, y, 2.6, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(248, 198, 72, ${a.toFixed(3)})`;
      ctx.fill();
    }
  }

  private drawHotspots(
    ctx: CanvasRenderingContext2D,
    p: PortalRect,
    hotspots: XRayHotspot[],
    activeIndex: number,
    t: number,
    peel: number
  ): void {
    for (const hs of hotspots) {
      const x = p.x + hs.nx * p.w;
      const y = p.y + hs.ny * p.h;
      const active = hs.index === activeIndex;
      const pulse = active ? 1 + Math.sin(t * 4) * 0.14 : 1;
      const pinR = active ? 14 : 12.5;

      ctx.save();
      ctx.globalAlpha = Math.min(1, peel * 1.25);

      if (active) {
        drawGlowSprite(ctx, x, y, 24 * pulse, ATELIER_XRAY_PALETTE.sunflower, 0.58);
        ctx.beginPath();
        ctx.arc(x, y, 19 * pulse, 0, Math.PI * 2);
        ctx.fillStyle = rgbaFromTuple(ATELIER_XRAY_PALETTE.sunflowerRgb, 0.28);
        ctx.fill();
      }

      // Soft drop shadow disk without shadowBlur
      ctx.beginPath();
      ctx.arc(x, y + 1.5, pinR + 2, 0, Math.PI * 2);
      ctx.fillStyle = rgbaFromTuple(ATELIER_XRAY_PALETTE.shadowRgb, 0.3);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(x, y, pinR, 0, Math.PI * 2);
      ctx.fillStyle = active ? ATELIER_XRAY_PALETTE.sunflower : rgbaFromTuple(ATELIER_XRAY_PALETTE.paperCreamRgb, 0.94);
      ctx.strokeStyle = ATELIER_XRAY_PALETTE.inkDark;
      ctx.lineWidth = 2.2;
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = ATELIER_XRAY_PALETTE.inkDark;
      ctx.font = "700 12px Outfit, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(hs.index + 1), x, y + 0.5);
      ctx.restore();
    }
  }
}
