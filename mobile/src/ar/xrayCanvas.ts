import type { NormalizedBox } from "../types.ts";

export type XRaySceneKind =
  | "refrigerator"
  | "microwave"
  | "pot_kettle"
  | "toaster"
  | "radiator"
  | "water_refraction"
  | "magnet_induction"
  | "sky_rayleigh"
  | "spoon_conduction"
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

interface PortalRect {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
}

interface WaterDipole {
  rx: number;
  ry: number;
  phase: number;
  scale: number;
}

const DIPOLES: WaterDipole[] = [
  { rx: 0.36, ry: 0.50, phase: 0.1, scale: 1.0 },
  { rx: 0.43, ry: 0.46, phase: 0.9, scale: 1.05 },
  { rx: 0.50, ry: 0.48, phase: 1.8, scale: 1.1 },
  { rx: 0.57, ry: 0.46, phase: 2.5, scale: 1.0 },
  { rx: 0.64, ry: 0.51, phase: 3.2, scale: 0.96 },
  { rx: 0.39, ry: 0.57, phase: 1.3, scale: 1.04 },
  { rx: 0.47, ry: 0.56, phase: 2.1, scale: 1.12 },
  { rx: 0.54, ry: 0.57, phase: 3.0, scale: 1.06 },
  { rx: 0.61, ry: 0.58, phase: 4.1, scale: 0.98 },
  { rx: 0.44, ry: 0.64, phase: 0.6, scale: 1.0 },
  { rx: 0.52, ry: 0.65, phase: 2.7, scale: 1.08 },
  { rx: 0.59, ry: 0.64, phase: 3.8, scale: 0.95 },
  { rx: 0.48, ry: 0.41, phase: 4.7, scale: 0.92 },
  { rx: 0.55, ry: 0.41, phase: 5.4, scale: 0.94 }
];

/**
 * 60 FPS Atelier Pop-Up "Superhero X-Ray Vision" Canvas Renderer.
 * Composites a warm recessed blueprint cutaway, luminous procedural physics particles,
 * 2.5D gyro parallax, interactive finger flashlight, and tappable hotspots directly over live video.
 */
export class XRayRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private width = 390;
  private height = 844;
  private dpr = 1;
  private lastPortal: PortalRect = { x: 40, y: 120, w: 300, h: 360, r: 24 };
  private smoothedBox: NormalizedBox | null = null;
  private rippleT = 0;
  private rippleX = 0;
  private rippleY = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D context unavailable for X-Ray canvas");
    this.ctx = ctx;
  }

  public resize(viewW: number, viewH: number): void {
    const w = Math.max(1, Math.round(viewW));
    const h = Math.max(1, Math.round(viewH));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (w !== this.width || h !== this.height || dpr !== this.dpr) {
      this.width = w;
      this.height = h;
      this.dpr = dpr;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
  }

  public resetSmoothing(): void {
    this.smoothedBox = null;
  }

  public triggerTapRipple(px: number, py: number): void {
    this.rippleX = px;
    this.rippleY = py;
    this.rippleT = 1;
  }

  /** Hit-test viewport coordinates against glowing hotspots or the interactive X-Ray interior. */
  public hitTest(
    px: number,
    py: number,
    hotspots: XRayHotspot[]
  ): { kind: "hotspot"; index: number } | { kind: "portal" } | { kind: "outside" } {
    const p = this.lastPortal;
    for (const hs of hotspots) {
      const hx = p.x + hs.nx * p.w;
      const hy = p.y + hs.ny * p.h;
      const dist = Math.hypot(px - hx, py - hy);
      if (dist <= 30) {
        return { kind: "hotspot", index: hs.index };
      }
    }
    if (px >= p.x - 16 && px <= p.x + p.w + 16 && py >= p.y - 16 && py <= p.y + p.h + 16) {
      return { kind: "portal" };
    }
    return { kind: "outside" };
  }

  public render(state: XRayRenderState, nowMs: number): void {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;

    // 60 FPS spring smoothing on box geometry so tracking feels silky on mobile
    if (!this.smoothedBox) {
      this.smoothedBox = { ...state.box };
    } else {
      const k = 0.28;
      this.smoothedBox.x += (state.box.x - this.smoothedBox.x) * k;
      this.smoothedBox.y += (state.box.y - this.smoothedBox.y) * k;
      this.smoothedBox.w += (state.box.w - this.smoothedBox.w) * k;
      this.smoothedBox.h += (state.box.h - this.smoothedBox.h) * k;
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
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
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
    roundedRectPath(ctx, portal.x, portal.y, portal.w, portal.h, portal.r);
    ctx.fillStyle = `rgba(21, 26, 36, ${surroundAlpha.toFixed(3)})`;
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
      bgGrad.addColorStop(0, `rgba(23, 32, 48, ${cavityAlpha.toFixed(3)})`);
      bgGrad.addColorStop(1, `rgba(34, 45, 65, ${(cavityAlpha * 0.94).toFixed(3)})`);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(portal.x, portal.y, portal.w, portal.h);

      // Layer 1 (Deep): Subtle Atelier blueprint dot grid with 0.35x parallax
      this.drawBlueprintGrid(ctx, portal, parallaxX * 0.35, parallaxY * 0.35, cavityAlpha * 0.24);

      // Layer 2 (Mid + Foreground): Hero procedural physics VFX or enhanced Atelier SVG cutaway
      ctx.save();
      ctx.globalAlpha = Math.min(1, cavityAlpha * 1.12);
      switch (state.kind) {
        case "refrigerator":
          this.drawFridgeXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.activeHotspot);
          break;
        case "microwave":
          this.drawMicrowaveXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.activeHotspot);
          break;
        case "pot_kettle":
          this.drawPotKettleXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.activeHotspot);
          break;
        case "toaster":
          this.drawToasterXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.activeHotspot);
          break;
        case "radiator":
          this.drawRadiatorXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.activeHotspot);
          break;
        case "water_refraction":
          this.drawWaterRefractionXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.activeHotspot);
          break;
        case "magnet_induction":
          this.drawMagnetInductionXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.activeHotspot);
          break;
        case "sky_rayleigh":
          this.drawSkyRayleighXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.activeHotspot);
          break;
        case "spoon_conduction":
          this.drawSpoonConductionXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.activeHotspot);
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
      this.drawFridgeRoomHeatPlumes(ctx, portal, t, boost, effectivePeel, W);
    } else if (state.kind === "radiator" && effectivePeel > 0.15) {
      this.drawRadiatorRoomHeatPlumes(ctx, portal, t, boost, effectivePeel);
    }

    // 5. Crisp Atelier pop-up portal frame + glowing sunflower scanner corners
    this.drawPortalFrame(ctx, portal, t, peel, boost);

    // 6. Finger X-Ray torch ring indicator when dragging at low peel
    if (hasTorch && effectivePeel < 0.25 && state.pointerX !== null && state.pointerY !== null) {
      const torchR = Math.min(portal.w, portal.h) * 0.44 + 26;
      ctx.save();
      ctx.beginPath();
      ctx.arc(state.pointerX, state.pointerY, torchR, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(248, 198, 72, 0.85)";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 6]);
      ctx.stroke();
      ctx.restore();
    }

    // 7. Interactive tap ripple feedback
    if (this.rippleT > 0.01) {
      ctx.save();
      const rad = 16 + (1 - this.rippleT) * 54;
      ctx.beginPath();
      ctx.arc(this.rippleX, this.rippleY, rad, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(248, 198, 72, ${(this.rippleT * 0.85).toFixed(3)})`;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
      this.rippleT = Math.max(0, this.rippleT - 0.055);
    }

    // 8. Numbered Atelier glowing hotspots (always crisp on top of the cavity)
    if (effectivePeel > 0.15 && state.hotspots.length > 0) {
      this.drawHotspots(ctx, portal, state.hotspots, state.activeHotspot, t, effectivePeel);
    }

    ctx.restore();
  }

  /** Keep portal faithfully nested inside the real object's silhouette without spilling over neighbors. */
  private computePortalRect(box: NormalizedBox, kind: XRaySceneKind, W: number, H: number): PortalRect {
    const rawX = box.x * W;
    const rawY = box.y * H;
    const rawW = box.w * W;
    const rawH = box.h * H;

    // Slight inset so the real object's edges frame our X-Ray cutaway cleanly
    const insetX = Math.min(12, rawW * 0.06);
    const insetY = Math.min(12, rawH * 0.05);
    const safeTop = 76;
    const safeBottom = H - 196;
    const maxW = W - 28;
    const maxH = Math.max(150, safeBottom - safeTop);

    let desiredMinW = 168;
    let desiredMinH = 148;
    switch (kind) {
      case "refrigerator":
        desiredMinW = 136;
        desiredMinH = 210;
        break;
      case "water_refraction":
        desiredMinW = 152;
        desiredMinH = 204;
        break;
      case "sky_rayleigh":
        desiredMinW = 212;
        desiredMinH = 158;
        break;
      case "toaster":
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
        desiredMinW = 176;
        desiredMinH = 178;
        break;
      case "magnet_induction":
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

    let w = clamp(rawW - insetX * 2, minW, maxW);
    let h: number;
    let y: number;
    if (visibleH >= minH) {
      h = Math.min(visibleH, maxH);
      y = clippedTop;
    } else {
      h = clamp(rawH - insetY * 2, minH, maxH);
      const cy = rawY + rawH * 0.5;
      y = clamp(cy - h * 0.5, safeTop, safeBottom - h);
    }

    const cx = rawX + rawW * 0.5;
    const x = clamp(cx - w * 0.5, 14, W - 14 - w);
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
    ctx.fillStyle = `rgba(255, 244, 218, ${alpha.toFixed(3)})`;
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
    ctx.strokeStyle = `rgba(8, 12, 20, ${(0.55 * alpha).toFixed(3)})`;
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

    // Soft outer warm-sunflower glow rim
    roundedRectPath(ctx, p.x, p.y, p.w, p.h, p.r);
    ctx.strokeStyle = `rgba(248, 198, 72, ${(0.45 + peel * 0.42).toFixed(3)})`;
    ctx.lineWidth = 2.4;
    ctx.shadowColor = `rgba(248, 198, 72, ${(glow * 0.65).toFixed(3)})`;
    ctx.shadowBlur = 12 + boost * 10;
    ctx.stroke();

    // Inner subtle dashed Atelier cut-paper guide
    ctx.shadowBlur = 0;
    roundedRectPath(ctx, p.x + 5, p.y + 5, p.w - 10, p.h - 10, Math.max(8, p.r - 4));
    ctx.strokeStyle = `rgba(255, 248, 232, ${(0.22 * peel).toFixed(3)})`;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([6, 6]);
    ctx.stroke();
    ctx.restore();
  }

  /* ========================================================================
     HERO ENGINE #1: RÉFRIGÉRATEUR (Thermal Loop + Compressor + Room Heat)
     ======================================================================== */
  private drawFridgeXRayInterior(
    ctx: CanvasRenderingContext2D,
    p: PortalRect,
    t: number,
    boost: number,
    px: number,
    py: number,
    activeHotspot: number
  ): void {
    const speed = 1 + boost * 1.45;
    const mx = px * 0.65;
    const my = py * 0.65;

    // 1. Subtle cool frost-blue interior zone on left vs warm coral thermal zone on right
    const coldGlow = ctx.createRadialGradient(
      p.x + p.w * 0.34 + mx,
      p.y + p.h * 0.36 + my,
      6,
      p.x + p.w * 0.34 + mx,
      p.y + p.h * 0.36 + my,
      p.w * 0.62
    );
    coldGlow.addColorStop(0, `rgba(107, 163, 255, ${(0.26 + boost * 0.1).toFixed(3)})`);
    coldGlow.addColorStop(1, "rgba(107, 163, 255, 0)");
    ctx.fillStyle = coldGlow;
    ctx.fillRect(p.x, p.y, p.w, p.h);

    const warmGlow = ctx.createRadialGradient(
      p.x + p.w * 0.84 + mx,
      p.y + p.h * 0.42 + my,
      4,
      p.x + p.w * 0.84 + mx,
      p.y + p.h * 0.42 + my,
      p.w * 0.48
    );
    warmGlow.addColorStop(0, `rgba(255, 122, 82, ${(0.28 + boost * 0.16).toFixed(3)})`);
    warmGlow.addColorStop(1, "rgba(255, 122, 82, 0)");
    ctx.fillStyle = warmGlow;
    ctx.fillRect(p.x, p.y, p.w, p.h);

    // 2. Faint interior shelf lines + glowing warm food silhouettes releasing heat droplets
    const shelf1Y = p.y + p.h * 0.38 + my;
    const shelf2Y = p.y + p.h * 0.60 + my;
    ctx.strokeStyle = "rgba(165, 200, 255, 0.25)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x + p.w * 0.1 + mx, shelf1Y);
    ctx.lineTo(p.x + p.w * 0.56 + mx, shelf1Y);
    ctx.moveTo(p.x + p.w * 0.1 + mx, shelf2Y);
    ctx.lineTo(p.x + p.w * 0.56 + mx, shelf2Y);
    ctx.stroke();

    // Stylized warm-to-cool food items (apple & carton) with heat motes pulled toward evaporator!
    const appleX = p.x + p.w * 0.25 + mx;
    const appleY = shelf1Y - 12;
    ctx.save();
    ctx.fillStyle = "rgba(248, 198, 72, 0.85)";
    ctx.beginPath();
    ctx.arc(appleX, appleY, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(107, 189, 138, 0.9)";
    ctx.fillRect(appleX - 1, appleY - 13, 2.5, 5);
    // Warm milk/soup bowl on lower shelf
    ctx.fillStyle = "rgba(107, 163, 255, 0.68)";
    roundedRectPath(ctx, p.x + p.w * 0.19 + mx, shelf2Y - 18, 22, 16, 5);
    ctx.fill();
    ctx.restore();

    // Tiny amber heat sparks drifting from food into the evaporator coil
    for (let i = 0; i < 6; i++) {
      const prog = ((t * 0.45 * speed + i / 6) % 1);
      const startX = i % 2 === 0 ? appleX + 8 : p.x + p.w * 0.34 + mx;
      const startY = i % 2 === 0 ? appleY : shelf2Y - 10;
      const endX = p.x + p.w * 0.50 + mx;
      const endY = p.y + p.h * (0.24 + (i % 3) * 0.15) + my;
      const x = startX + (endX - startX) * prog;
      const y = startY + (endY - startY) * prog + Math.sin(prog * Math.PI * 2) * 4;
      const a = Math.sin(prog * Math.PI) * (0.78 + boost * 0.2);
      ctx.beginPath();
      ctx.arc(x, y, 3 + boost, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 165, 102, ${a.toFixed(3)})`;
      ctx.fill();
    }

    // 3. Build closed serpentine refrigerant loop polyline in TRUE thermodynamic order:
    // 1. Cold evaporator (inside, blue, absorbs food heat) -> 2. Bottom compressor (squeezes & heats gas!) ->
    // 3. Hot rear condenser (coral, releases heat into room) -> Top expansion valve (cools fluid back to blue!)
    const loopPts: Array<[number, number, "cold" | "hot"]> = [
      // Start after top expansion valve -> descend through cold evaporator serpentine (mid-left)
      [0.64, 0.14, "cold"],
      [0.54, 0.14, "cold"],
      [0.54, 0.20, "cold"],
      [0.44, 0.20, "cold"],
      [0.44, 0.29, "cold"],
      [0.54, 0.29, "cold"],
      [0.54, 0.38, "cold"],
      [0.44, 0.38, "cold"],
      [0.44, 0.47, "cold"],
      [0.54, 0.47, "cold"],
      [0.54, 0.56, "cold"],
      [0.44, 0.56, "cold"],
      // Cold suction line into bottom compressor (Pin 2)
      [0.44, 0.81, "cold"],
      [0.70, 0.81, "hot"],
      // Hot compressed gas leaves compressor -> ascends rear condenser serpentine (Pin 3)
      [0.82, 0.81, "hot"],
      [0.82, 0.67, "hot"],
      [0.91, 0.67, "hot"],
      [0.91, 0.58, "hot"],
      [0.82, 0.58, "hot"],
      [0.82, 0.49, "hot"],
      [0.91, 0.49, "hot"],
      [0.91, 0.40, "hot"],
      [0.82, 0.40, "hot"],
      [0.82, 0.31, "hot"],
      [0.91, 0.31, "hot"],
      [0.91, 0.22, "hot"],
      [0.82, 0.22, "hot"],
      [0.82, 0.14, "hot"],
      // Top return line into expansion valve diamond (re-cools back to blue!)
      [0.64, 0.14, "cold"]
    ];

    const screenPts = loopPts.map(([nx, ny, temp]) => ({
      x: p.x + nx * p.w + mx,
      y: p.y + ny * p.h + my,
      temp
    }));

    // Draw glowing pipes (cold blue segment = Pin 1 / idx 0; hot coral segment = Pin 3 / idx 2)
    this.strokeColoredPipe(ctx, screenPts, "cold", "#5d99ff", "rgba(93, 153, 255, 0.55)", activeHotspot === 0 ? 7.5 : 5.5);
    this.strokeColoredPipe(ctx, screenPts, "hot", "#ff7a52", "rgba(255, 122, 82, 0.65)", activeHotspot === 2 ? 7.5 : 5.5);

    // 4. Foreground luminous refrigerant orbs flowing continuously around the full loop!
    const orbCount = 16;
    const totalLen = polylineLength(screenPts);
    for (let i = 0; i < orbCount; i++) {
      const dist = (((t * 0.22 * speed + i / orbCount) % 1) * totalLen);
      const sample = samplePolyline(screenPts, dist);
      const isHot = sample.temp === "hot";
      const r = isHot ? 4.4 + boost * 1.4 : 3.8 + boost * 1.0;

      ctx.save();
      ctx.beginPath();
      ctx.arc(sample.x + px * 0.25, sample.y + py * 0.25, r, 0, Math.PI * 2);
      ctx.fillStyle = isHot ? "#ffd6a5" : "#cfe4ff";
      ctx.shadowColor = isHot ? "#ff7a52" : "#6ba3ff";
      ctx.shadowBlur = 10 + boost * 6;
      ctx.fill();
      ctx.restore();
    }

    // 5. Expansion valve diamond on top return line (where condensed liquid expands & turns icy cold!)
    const vx = p.x + 0.66 * p.w + mx;
    const vy = p.y + 0.14 * p.h + my;
    ctx.save();
    ctx.translate(vx, vy);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = "#f8c648";
    ctx.strokeStyle = "#182130";
    ctx.lineWidth = 2;
    ctx.fillRect(-6, -6, 12, 12);
    ctx.strokeRect(-6, -6, 12, 12);
    ctx.restore();

    // 6. Pulsing Sage-Green Compressor Heart (bottom-right) + Electric Energy Feed
    const compX = p.x + 0.70 * p.w + mx;
    const compY = p.y + 0.81 * p.h + my;
    const compPulse = 1 + Math.sin(t * (5 + boost * 7)) * (0.05 + boost * 0.06);
    ctx.save();
    ctx.translate(compX, compY);
    ctx.scale(compPulse, compPulse);

    // Outer pulse halo
    ctx.beginPath();
    ctx.arc(0, 0, 22 + boost * 5, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(87, 184, 135, ${(0.22 + boost * 0.2).toFixed(3)})`;
    ctx.fill();

    // Compressor capsule (Pin 2 / idx 1)
    roundedRectPath(ctx, -22, -14, 44, 28, 12);
    ctx.fillStyle = "#4d9e74";
    ctx.strokeStyle = activeHotspot === 1 ? "#f8c648" : "#c8f2db";
    ctx.lineWidth = 2.4;
    ctx.fill();
    ctx.stroke();

    // Rotating internal turbine blades
    ctx.rotate(t * (2.6 + boost * 5.2));
    ctx.strokeStyle = "#fff8eb";
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    for (let b = 0; b < 3; b++) {
      const ang = (b * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(ang) * 8, Math.sin(ang) * 8);
      ctx.stroke();
    }
    ctx.restore();

    // Electric spark motes rising from bottom cord into compressor
    for (let s = 0; s < 3; s++) {
      const sp = (t * 0.9 * speed + s / 3) % 1;
      const sy = p.y + p.h * (0.97 - sp * 0.12) + my;
      ctx.beginPath();
      ctx.arc(compX, sy, 2.8, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(248, 198, 72, ${(Math.sin(sp * Math.PI) * 0.95).toFixed(3)})`;
      ctx.fill();
    }
  }

  /** Luminous wavy coral heat ribbons escaping RIGHT OUT of the fridge into the real kitchen! */
  private drawFridgeRoomHeatPlumes(
    ctx: CanvasRenderingContext2D,
    p: PortalRect,
    t: number,
    boost: number,
    peel: number,
    viewW: number
  ): void {
    const startX = p.x + p.w - 2;
    const roomSpace = Math.min(82, Math.max(36, viewW - startX - 8));
    if (roomSpace < 20) return;

    const speed = 1 + boost * 1.4;
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const baseY = p.y + p.h * (0.24 + i * 0.14);
      const prog = (t * 0.55 * speed + i * 0.25) % 1;
      const alpha = Math.sin(prog * Math.PI) * peel * (0.72 + boost * 0.24);

      ctx.beginPath();
      for (let step = 0; step <= 14; step++) {
        const u = step / 14;
        const x = startX + u * roomSpace * (0.55 + prog * 0.45);
        const y = baseY - u * 18 + Math.sin(u * 5.2 - t * 4.5 * speed + i) * (5 + boost * 2.5);
        if (step === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `rgba(255, 134, 92, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 3.2 + boost * 1.2;
      ctx.lineCap = "round";
      ctx.shadowColor = "rgba(255, 122, 82, 0.7)";
      ctx.shadowBlur = 8;
      ctx.stroke();
    }
    ctx.restore();
  }

  /* ========================================================================
     HERO ENGINE #2: MICRO-ONDES (Magnetron Waves + Dancing H2O Dipoles)
     ======================================================================== */
  private drawMicrowaveXRayInterior(
    ctx: CanvasRenderingContext2D,
    p: PortalRect,
    t: number,
    boost: number,
    px: number,
    py: number,
    activeHotspot: number
  ): void {
    const freqScale = 1 + boost * 1.25;
    const mx = px * 0.6;
    const my = py * 0.6;

    // 1. Subtle metallic door-mesh dot border at top/bottom showing why microwaves stay inside
    ctx.save();
    ctx.strokeStyle = "rgba(248, 198, 72, 0.34)";
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(p.x + p.w * 0.08 + mx, p.y + p.h * 0.14 + my);
    ctx.lineTo(p.x + p.w * 0.86 + mx, p.y + p.h * 0.14 + my);
    ctx.moveTo(p.x + p.w * 0.08 + mx, p.y + p.h * 0.84 + my);
    ctx.lineTo(p.x + p.w * 0.86 + mx, p.y + p.h * 0.84 + my);
    ctx.stroke();
    ctx.restore();

    // 2. Magnetron Emitter Box (right wall) pulsing warm sunflower gold
    const magX = p.x + p.w * 0.88 + mx;
    const magY = p.y + p.h * 0.48 + my;
    const magGlow = ctx.createRadialGradient(magX, magY, 4, magX, magY, p.w * 0.28);
    magGlow.addColorStop(0, `rgba(248, 198, 72, ${(0.55 + boost * 0.3).toFixed(3)})`);
    magGlow.addColorStop(1, "rgba(248, 198, 72, 0)");
    ctx.fillStyle = magGlow;
    ctx.fillRect(p.x, p.y, p.w, p.h);

    ctx.save();
    roundedRectPath(ctx, magX - 11, magY - 26, 22, 52, 9);
    ctx.fillStyle = "#e8b949";
    ctx.strokeStyle = activeHotspot === 0 ? "#fff8eb" : "#7c5812";
    ctx.lineWidth = 2.2;
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 3. Sweeping Luminous Electromagnetic Wave Ribbons (Right → Left across cavity)
    const waveLeft = p.x + p.w * 0.10 + mx;
    const waveRight = magX - 12;
    const waveSpan = Math.max(40, waveRight - waveLeft);
    for (let row = 0; row < 3; row++) {
      const baseY = p.y + p.h * (0.28 + row * 0.21) + my;
      const amp = (11 + boost * 5) * (row === 1 ? 1.15 : 0.85);
      ctx.save();
      ctx.beginPath();
      const steps = 44;
      for (let s = 0; s <= steps; s++) {
        const u = s / steps;
        const x = waveRight - u * waveSpan;
        // Standing + traveling wave mix so waves visibly bounce inside the metal walls
        const envelope = Math.sin(u * Math.PI);
        const y = baseY + Math.sin(u * Math.PI * 5.5 - t * 5.2 * freqScale + row * 1.1) * amp * (0.45 + 0.55 * envelope);
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      const wGrad = ctx.createLinearGradient(waveRight, baseY, waveLeft, baseY);
      wGrad.addColorStop(0, "rgba(255, 224, 130, 0.92)");
      wGrad.addColorStop(0.5, "rgba(255, 166, 84, 0.82)");
      wGrad.addColorStop(1, "rgba(107, 163, 255, 0.45)");
      ctx.strokeStyle = wGrad;
      ctx.lineWidth = row === 1 ? 3.8 + boost : 2.6 + boost * 0.6;
      ctx.lineCap = "round";
      ctx.shadowColor = "rgba(248, 198, 72, 0.7)";
      ctx.shadowBlur = 10;
      ctx.stroke();
      ctx.restore();
    }

    // 4. Warm Thermal Food Glow vs Cool Cobalt Plate underneath
    const foodCx = p.x + p.w * 0.50 + mx;
    const foodCy = p.y + p.h * 0.56 + my;
    const heatAura = ctx.createRadialGradient(foodCx, foodCy, 8, foodCx, foodCy, p.w * 0.32);
    heatAura.addColorStop(0, `rgba(255, 122, 82, ${(0.42 + boost * 0.34).toFixed(3)})`);
    heatAura.addColorStop(0.6, `rgba(248, 198, 72, ${(0.18 + boost * 0.16).toFixed(3)})`);
    heatAura.addColorStop(1, "rgba(255, 122, 82, 0)");
    ctx.fillStyle = heatAura;
    ctx.beginPath();
    ctx.arc(foodCx, foodCy, p.w * 0.32, 0, Math.PI * 2);
    ctx.fill();

    // Cool blue ceramic plate resting under the hot food
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(foodCx, p.y + p.h * 0.74 + my, p.w * 0.25, 9, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(107, 163, 255, 0.36)";
    ctx.strokeStyle = activeHotspot === 2 ? "#f8c648" : "#9ec4ff";
    ctx.lineWidth = 2.4;
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 5. Dancing V-shaped H2O Water Dipole Molecules rocking with the passing wave!
    for (const d of DIPOLES) {
      const dx = p.x + d.rx * p.w + mx + px * 0.25;
      const dy = p.y + d.ry * p.h + my + py * 0.25;
      const wiggle = Math.sin(t * 7.2 * freqScale + d.phase) * (0.95 + boost * 0.85);
      const jitterX = Math.cos(t * 9.5 * freqScale + d.phase) * (1.2 + boost * 2.4);
      const jitterY = Math.sin(t * 8.4 * freqScale + d.phase * 1.3) * (1.0 + boost * 2.0);
      const s = d.scale * (Math.min(p.w, p.h) / 210);

      ctx.save();
      ctx.translate(dx + jitterX, dy + jitterY);
      ctx.rotate(wiggle);
      ctx.scale(Math.max(0.75, Math.min(1.25, s)), Math.max(0.75, Math.min(1.25, s)));

      // Oxygen atom (warm coral)
      ctx.beginPath();
      ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
      ctx.fillStyle = boost > 0.2 ? "#ff6842" : "#ff8764";
      ctx.shadowColor = "rgba(255, 122, 82, 0.75)";
      ctx.shadowBlur = 7;
      ctx.fill();

      // Two Hydrogen atoms (crisp white-blue V)
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#e6f0ff";
      ctx.beginPath();
      ctx.arc(-6, -5.2, 3.1, 0, Math.PI * 2);
      ctx.arc(6, -5.2, 3.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  /* ========================================================================
     HERO ENGINE #3: CASSEROLE / BOUILLOIRE (Burner + Twin Convection + Steam)
     ======================================================================== */
  private drawPotKettleXRayInterior(
    ctx: CanvasRenderingContext2D,
    p: PortalRect,
    t: number,
    boost: number,
    px: number,
    py: number,
    activeHotspot: number
  ): void {
    const speed = 1 + boost * 1.55;
    const mx = px * 0.6;
    const my = py * 0.6;

    const potLeft = p.x + p.w * 0.13 + mx;
    const potRight = p.x + p.w * 0.87 + mx;
    const potTop = p.y + p.h * 0.16 + my;
    const potBot = p.y + p.h * 0.80 + my;
    const potW = potRight - potLeft;
    const potH = potBot - potTop;
    const waterTop = p.y + p.h * 0.25 + my;

    // 1. Water body fill inside cutaway vessel with subtle animated surface wave
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(potLeft + 4, waterTop);
    const waveSteps = 24;
    for (let s = 0; s <= waveSteps; s++) {
      const u = s / waveSteps;
      const wx = potLeft + 4 + u * (potW - 8);
      const wy =
        waterTop +
        Math.sin(u * Math.PI * 3.5 + t * 3.6 * speed) * (2.2 + boost * 2.2) +
        Math.cos(u * Math.PI * 6 - t * 2.2 * speed) * 1.1;
      ctx.lineTo(wx, wy);
    }
    ctx.lineTo(potRight - 4, potBot - 14);
    ctx.quadraticCurveTo(potRight - 4, potBot - 3, potRight - 16, potBot - 3);
    ctx.lineTo(potLeft + 16, potBot - 3);
    ctx.quadraticCurveTo(potLeft + 4, potBot - 3, potLeft + 4, potBot - 14);
    ctx.closePath();

    const waterGrad = ctx.createLinearGradient(p.x + p.w * 0.5, potBot, p.x + p.w * 0.5, waterTop);
    waterGrad.addColorStop(0, `rgba(255, 118, 72, ${(0.34 + boost * 0.22).toFixed(3)})`);
    waterGrad.addColorStop(0.42, "rgba(74, 132, 224, 0.26)");
    waterGrad.addColorStop(1, "rgba(92, 162, 255, 0.34)");
    ctx.fillStyle = waterGrad;
    ctx.fill();

    // Crisp luminous water meniscus highlight
    ctx.strokeStyle = "rgba(186, 224, 255, 0.65)";
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();

    // 2. Vessel cutaway metallic walls (U-shaped pot silhouette)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(potLeft, potTop);
    ctx.lineTo(potLeft, potBot - 14);
    ctx.quadraticCurveTo(potLeft, potBot, potLeft + 14, potBot);
    ctx.lineTo(potRight - 14, potBot);
    ctx.quadraticCurveTo(potRight, potBot, potRight, potBot - 14);
    ctx.lineTo(potRight, potTop);
    ctx.strokeStyle = "rgba(220, 232, 252, 0.45)";
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.stroke();

    // Subtle pot rim lip
    ctx.strokeStyle = "rgba(255, 244, 218, 0.38)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(potLeft - 6, potTop);
    ctx.lineTo(potLeft + 10, potTop);
    ctx.moveTo(potRight - 10, potTop);
    ctx.lineTo(potRight + 6, potTop);
    ctx.stroke();
    ctx.restore();

    // 3. Glowing Terracotta Bottom Burner Element (Pin 1 / idx 0)
    const burnerCx = p.x + p.w * 0.50 + mx;
    const burnerY = p.y + p.h * 0.87 + my;
    const burnerW = potW * 0.74;
    const burnerGlow = ctx.createRadialGradient(burnerCx, burnerY, 6, burnerCx, burnerY - 8, potW * 0.58);
    burnerGlow.addColorStop(0, `rgba(255, 110, 62, ${(0.58 + boost * 0.32).toFixed(3)})`);
    burnerGlow.addColorStop(0.55, `rgba(255, 154, 76, ${(0.22 + boost * 0.16).toFixed(3)})`);
    burnerGlow.addColorStop(1, "rgba(255, 110, 62, 0)");
    ctx.fillStyle = burnerGlow;
    ctx.fillRect(p.x, p.y + p.h * 0.48, p.w, p.h * 0.52);

    ctx.save();
    const coilCount = 5;
    const segSpan = burnerW / coilCount;
    for (let i = 0; i < coilCount; i++) {
      const sx = burnerCx - burnerW * 0.5 + i * segSpan + 3;
      const sw = segSpan - 6;
      const pulse = 0.85 + 0.15 * Math.sin(t * (5 + boost * 5) + i * 0.7);
      roundedRectPath(ctx, sx, burnerY - 5, sw, 10, 5);
      ctx.fillStyle = lerpRgba([232, 92, 54], [255, 212, 130], clamp(boost * 0.78 + pulse * 0.18, 0, 1), 0.96);
      ctx.shadowColor = "rgba(255, 106, 56, 0.9)";
      ctx.shadowBlur = (activeHotspot === 0 ? 18 : 10) + boost * 10;
      ctx.fill();
    }
    if (activeHotspot === 0) {
      roundedRectPath(ctx, burnerCx - burnerW * 0.5 - 5, burnerY - 9, burnerW + 10, 18, 9);
      ctx.strokeStyle = "#f8c648";
      ctx.lineWidth = 2.2;
      ctx.shadowBlur = 12;
      ctx.shadowColor = "rgba(248, 198, 72, 0.85)";
      ctx.stroke();
    }
    ctx.restore();

    // 4. Twin Counter-Rotating Convection Loops (Pin 2 / idx 1)
    const loopRx = potW * 0.175;
    const loopRy = potH * 0.29;
    const loopCy = p.y + p.h * 0.535 + my;
    const leftCx = p.x + p.w * 0.34 + mx;
    const rightCx = p.x + p.w * 0.66 + mx;

    const sampleSquircle = (cx: number, cy: number, ang: number) => {
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      const sx = Math.sign(c) * Math.pow(Math.abs(c), 0.74);
      const sy = Math.sign(s) * Math.pow(Math.abs(s), 0.74);
      return { x: cx + sx * loopRx, y: cy + sy * loopRy, cosA: c, sinA: s };
    };

    const drawConvectionLoop = (cx: number, isLeft: boolean) => {
      const segs = 32;
      ctx.save();
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        const p0 = sampleSquircle(cx, loopCy, a0);
        const p1 = sampleSquircle(cx, loopCy, a1);
        const innerness = isLeft ? p0.cosA : -p0.cosA;
        const warmth = clamp(0.5 + 0.44 * innerness + 0.22 * p0.sinA, 0, 1);

        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.strokeStyle = lerpRgba([93, 153, 255], [255, 118, 76], warmth, activeHotspot === 1 ? 0.88 : 0.62);
        ctx.lineWidth = (activeHotspot === 1 ? 4.4 : 3.0) + boost * 0.8;
        ctx.lineCap = "round";
        ctx.stroke();
      }

      const orbCount = 6;
      const dir = isLeft ? -1 : 1;
      for (let k = 0; k < orbCount; k++) {
        const ang = dir * ((t * 1.55 * speed + (k / orbCount) * Math.PI * 2) % (Math.PI * 2));
        const curr = sampleSquircle(cx, loopCy, ang);
        const next = sampleSquircle(cx, loopCy, ang + dir * 0.14);
        const heading = Math.atan2(next.y - curr.y, next.x - curr.x);
        const innerness = isLeft ? curr.cosA : -curr.cosA;
        const warmth = clamp(0.5 + 0.45 * innerness + 0.22 * curr.sinA, 0, 1);
        const col = lerpRgba([116, 178, 255], [255, 134, 84], warmth, 0.96);

        if (k % 2 === 0) {
          drawArrowHead(
            ctx,
            curr.x + px * 0.18,
            curr.y + py * 0.18,
            heading,
            activeHotspot === 1 ? 7.5 : 6.2,
            col
          );
        } else {
          ctx.beginPath();
          ctx.arc(curr.x + px * 0.22, curr.y + py * 0.22, 3.6 + boost * 1.2, 0, Math.PI * 2);
          ctx.fillStyle = warmth > 0.55 ? "#ffe0b2" : "#d6e8ff";
          ctx.shadowColor = col;
          ctx.shadowBlur = 9 + boost * 5;
          ctx.fill();
          ctx.shadowBlur = 0;
        }
      }
      ctx.restore();
    };

    drawConvectionLoop(leftCx, true);
    drawConvectionLoop(rightCx, false);

    // 5. Rising Translucent Steam Bubbles growing as they ascend + Steam Wisps (Pin 3 / idx 2)
    const bubbleCount = Math.round(10 + boost * 8);
    ctx.save();
    for (let i = 0; i < bubbleCount; i++) {
      const seed = (i * 0.371 + 0.13) % 1;
      const prog = (t * (0.42 + (i % 3) * 0.08) * speed + i / bubbleCount) % 1;
      const bx =
        p.x +
        p.w * (0.31 + seed * 0.38) +
        mx +
        px * 0.25 +
        Math.sin(prog * 8 + i * 2.1) * (4 + prog * 3);
      const by = lerp(potBot - 10, waterTop + 4, prog) + py * 0.15;
      const rad = 2.1 + prog * (4.6 + boost * 2.4);
      const alpha = Math.sin(prog * Math.PI) * (0.82 + boost * 0.16);

      ctx.beginPath();
      ctx.arc(bx, by, rad, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(220, 240, 255, ${(alpha * 0.28).toFixed(3)})`;
      ctx.strokeStyle =
        activeHotspot === 2
          ? `rgba(248, 198, 72, ${(alpha * 0.95).toFixed(3)})`
          : `rgba(226, 242, 255, ${(alpha * 0.85).toFixed(3)})`;
      ctx.lineWidth = activeHotspot === 2 ? 1.8 : 1.3;
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(bx - rad * 0.32, by - rad * 0.32, Math.max(0.8, rad * 0.26), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 252, 244, ${(alpha * 0.9).toFixed(3)})`;
      ctx.fill();
    }

    const wispCount = 4;
    for (let w = 0; w < wispCount; w++) {
      const wp = (t * 0.45 * speed + w / wispCount) % 1;
      const wx0 = p.x + p.w * (0.34 + w * 0.11) + mx;
      const wa = Math.sin(wp * Math.PI) * (0.55 + boost * 0.35);
      ctx.beginPath();
      for (let s = 0; s <= 10; s++) {
        const u = s / 10;
        const x = wx0 + Math.sin(u * 4.2 - t * 3.5 * speed + w * 1.4) * (5 + u * 4);
        const y = waterTop - 2 - u * (p.h * 0.17) - wp * 8;
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle =
        activeHotspot === 2
          ? `rgba(255, 224, 130, ${wa.toFixed(3)})`
          : `rgba(242, 246, 255, ${wa.toFixed(3)})`;
      ctx.lineWidth = 2.4 + boost * 1.1;
      ctx.lineCap = "round";
      ctx.stroke();
    }
    ctx.restore();
  }

  /* ========================================================================
     HERO ENGINE #4: GRILLE-PAIN (Dual Nichrome Coils + Horizontal IR + Toast)
     ======================================================================== */
  private drawToasterXRayInterior(
    ctx: CanvasRenderingContext2D,
    p: PortalRect,
    t: number,
    boost: number,
    px: number,
    py: number,
    activeHotspot: number
  ): void {
    const speed = 1 + boost * 1.4;
    const mx = px * 0.6;
    const my = py * 0.6;

    const chamberGrad = ctx.createRadialGradient(
      p.x + p.w * 0.5 + mx,
      p.y + p.h * 0.5 + my,
      10,
      p.x + p.w * 0.5 + mx,
      p.y + p.h * 0.5 + my,
      p.w * 0.58
    );
    chamberGrad.addColorStop(0, `rgba(124, 48, 22, ${(0.24 + boost * 0.24).toFixed(3)})`);
    chamberGrad.addColorStop(1, `rgba(42, 22, 18, ${(0.34 + boost * 0.14).toFixed(3)})`);
    ctx.fillStyle = chamberGrad;
    ctx.fillRect(p.x, p.y, p.w, p.h);

    const chamberTop = p.y + p.h * 0.15 + my;
    const chamberBot = p.y + p.h * 0.85 + my;
    const leftCoilX = p.x + p.w * 0.165 + mx;
    const rightCoilX = p.x + p.w * 0.835 + mx;

    const drawWallGlow = (cx: number, dir: number) => {
      const g = ctx.createLinearGradient(cx, chamberTop, cx + dir * p.w * 0.28, chamberTop);
      g.addColorStop(0, `rgba(255, 96, 48, ${(0.52 + boost * 0.34).toFixed(3)})`);
      g.addColorStop(0.55, `rgba(255, 148, 66, ${(0.18 + boost * 0.18).toFixed(3)})`);
      g.addColorStop(1, "rgba(255, 96, 48, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(Math.min(cx, cx + dir * p.w * 0.28), chamberTop, p.w * 0.28, chamberBot - chamberTop);
    };
    drawWallGlow(leftCoilX, 1);
    drawWallGlow(rightCoilX, -1);

    // Vertical Glowing Nichrome Filaments on BOTH Left & Right Walls (Pin 1 / idx 0)
    const drawNichromeWall = (cx: number) => {
      const topY = p.y + p.h * 0.20 + my;
      const botY = p.y + p.h * 0.78 + my;
      const railH = botY - topY;
      const pulse = 0.88 + 0.12 * Math.sin(t * (5 + boost * 5));

      ctx.save();
      roundedRectPath(ctx, cx - 7, topY - 4, 14, railH + 8, 5);
      ctx.fillStyle = "rgba(48, 30, 28, 0.85)";
      ctx.strokeStyle = activeHotspot === 0 ? "#f8c648" : "rgba(255, 150, 96, 0.45)";
      ctx.lineWidth = activeHotspot === 0 ? 2.4 : 1.4;
      ctx.fill();
      ctx.stroke();

      const turns = 11;
      ctx.beginPath();
      for (let i = 0; i <= turns; i++) {
        const u = i / turns;
        const y = topY + u * railH;
        const x = cx + (i % 2 === 0 ? -4.2 : 4.2);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = lerpRgba([255, 102, 54], [255, 224, 142], clamp(boost * 0.7 + pulse * 0.2, 0, 1), 0.98);
      ctx.lineWidth = 2.8 + boost * 1.1;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.shadowColor = "rgba(255, 92, 42, 0.95)";
      ctx.shadowBlur = (activeHotspot === 0 ? 18 : 11) + boost * 10;
      ctx.stroke();
      ctx.restore();
    };
    drawNichromeWall(leftCoilX);
    drawNichromeWall(rightCoilX);

    // Horizontal Sinusoidal Infrared Radiation Waves pulsing INWARD from BOTH walls (Pin 2 / idx 1)
    const breadLeftX = p.x + p.w * 0.405 + mx;
    const breadRightX = p.x + p.w * 0.595 + mx;
    const irRows = [0.27, 0.42, 0.57, 0.71];

    const drawHorizontalIRSide = (wallX: number, targetX: number, isLeft: boolean) => {
      const dir = isLeft ? 1 : -1;
      const startX = wallX + dir * 10;
      const endX = targetX - dir * 4;
      const span = Math.abs(endX - startX);
      if (span < 8) return;

      for (let r = 0; r < irRows.length; r++) {
        const baseY = p.y + p.h * irRows[r] + my;
        const amp = (4.2 + boost * 2.6) * (activeHotspot === 1 ? 1.2 : 1.0);
        const steps = 26;

        ctx.save();
        ctx.beginPath();
        for (let s = 0; s <= steps; s++) {
          const u = s / steps;
          const x = startX + dir * u * span;
          const y = baseY + Math.sin(u * Math.PI * 5.2 - t * 6.8 * speed + r * 0.85) * amp;
          if (s === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        const g = ctx.createLinearGradient(startX, baseY, endX, baseY);
        g.addColorStop(0, `rgba(255, 118, 68, ${(0.88 + boost * 0.12).toFixed(3)})`);
        g.addColorStop(0.65, `rgba(255, 184, 86, ${(0.82 + boost * 0.16).toFixed(3)})`);
        g.addColorStop(1, "rgba(255, 224, 140, 0.95)");
        ctx.strokeStyle = g;
        ctx.lineWidth = (activeHotspot === 1 ? 3.2 : 2.2) + boost * 0.7;
        ctx.lineCap = "round";
        ctx.shadowColor = activeHotspot === 1 ? "rgba(248, 198, 72, 0.85)" : "rgba(255, 118, 64, 0.75)";
        ctx.shadowBlur = activeHotspot === 1 ? 10 : 6;
        ctx.stroke();

        const pulseU = (t * 0.95 * speed + r * 0.27) % 1;
        const pxPos = startX + dir * pulseU * span + px * 0.18;
        const pyPos = baseY + Math.sin(pulseU * Math.PI * 5.2 - t * 6.8 * speed + r * 0.85) * amp + py * 0.15;
        ctx.beginPath();
        ctx.arc(pxPos, pyPos, 2.7 + boost * 0.9, 0, Math.PI * 2);
        ctx.fillStyle = "#fff1c2";
        ctx.fill();

        drawArrowHead(ctx, endX, baseY, isLeft ? 0 : Math.PI, 5.6, "#ffcb72");
        ctx.restore();
      }
    };
    drawHorizontalIRSide(leftCoilX, breadLeftX, true);
    drawHorizontalIRSide(rightCoilX, breadRightX, false);

    // Golden Vertical Bread Slice in Center (progressively browns with boost! Pin 3 / idx 2)
    const breadTopY = p.y + p.h * 0.21 + my;
    const breadBotY = p.y + p.h * 0.79 + my;
    const breadW = breadRightX - breadLeftX;
    const breadH = breadBotY - breadTopY;
    const breadCx = (breadLeftX + breadRightX) * 0.5;

    ctx.save();
    ctx.strokeStyle = "rgba(210, 224, 245, 0.45)";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(breadLeftX - 8, breadBotY + 6);
    ctx.lineTo(breadRightX + 8, breadBotY + 6);
    ctx.stroke();
    ctx.restore();

    const crumbCenter =
      boost < 0.5
        ? lerpRgba([246, 224, 168], [216, 150, 74], boost * 2, 0.98)
        : lerpRgba([216, 150, 74], [140, 74, 30], (boost - 0.5) * 2, 0.98);
    const crumbEdge =
      boost < 0.5
        ? lerpRgba([224, 174, 102], [176, 98, 40], boost * 2, 0.98)
        : lerpRgba([176, 98, 40], [92, 42, 16], (boost - 0.5) * 2, 0.98);
    const crustCol =
      boost < 0.5
        ? lerpRgba([188, 128, 64], [134, 68, 28], boost * 2, 1)
        : lerpRgba([134, 68, 28], [72, 30, 12], (boost - 0.5) * 2, 1);

    ctx.save();
    const crownR = Math.min(14, breadW * 0.42);
    ctx.beginPath();
    ctx.moveTo(breadLeftX, breadBotY - 6);
    ctx.lineTo(breadLeftX, breadTopY + crownR);
    ctx.quadraticCurveTo(breadLeftX - 3, breadTopY, breadCx, breadTopY - 3);
    ctx.quadraticCurveTo(breadRightX + 3, breadTopY, breadRightX, breadTopY + crownR);
    ctx.lineTo(breadRightX, breadBotY - 6);
    ctx.quadraticCurveTo(breadRightX, breadBotY, breadRightX - 6, breadBotY);
    ctx.lineTo(breadLeftX + 6, breadBotY);
    ctx.quadraticCurveTo(breadLeftX, breadBotY, breadLeftX, breadBotY - 6);
    ctx.closePath();

    const breadGrad = ctx.createLinearGradient(breadLeftX, breadTopY, breadRightX, breadTopY);
    breadGrad.addColorStop(0, crumbEdge);
    breadGrad.addColorStop(0.28, crumbCenter);
    breadGrad.addColorStop(0.72, crumbCenter);
    breadGrad.addColorStop(1, crumbEdge);
    ctx.fillStyle = breadGrad;
    ctx.fill();

    ctx.strokeStyle = activeHotspot === 2 ? "#f8c648" : crustCol;
    ctx.lineWidth = activeHotspot === 2 ? 3.2 : 2.6;
    if (activeHotspot === 2) {
      ctx.shadowColor = "rgba(248, 198, 72, 0.85)";
      ctx.shadowBlur = 12;
    }
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = `rgba(92, 46, 18, ${(0.22 + boost * 0.24).toFixed(3)})`;
    const pores: Array<[number, number, number]> = [
      [0.34, 0.26, 1.8],
      [0.64, 0.32, 1.5],
      [0.44, 0.46, 2.0],
      [0.62, 0.56, 1.7],
      [0.36, 0.68, 1.9],
      [0.58, 0.78, 1.5],
      [0.48, 0.84, 1.4]
    ];
    for (const [rx, ry, rr] of pores) {
      ctx.beginPath();
      ctx.arc(breadLeftX + rx * breadW, breadTopY + ry * breadH, rr, 0, Math.PI * 2);
      ctx.fill();
    }

    const rimAlpha = 0.25 + boost * 0.55;
    ctx.strokeStyle = `rgba(255, 168, 76, ${rimAlpha.toFixed(3)})`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(breadLeftX - 1.5, breadTopY + crownR);
    ctx.lineTo(breadLeftX - 1.5, breadBotY - 6);
    ctx.moveTo(breadRightX + 1.5, breadTopY + crownR);
    ctx.lineTo(breadRightX + 1.5, breadBotY - 6);
    ctx.stroke();
    ctx.restore();
  }

  /* ========================================================================
     HERO ENGINE #5: RADIATEUR (Cast-Iron Fins + Rising Plumes + Cool Intake)
     ======================================================================== */
  private drawRadiatorXRayInterior(
    ctx: CanvasRenderingContext2D,
    p: PortalRect,
    t: number,
    boost: number,
    px: number,
    py: number,
    activeHotspot: number
  ): void {
    const speed = 1 + boost * 1.45;
    const mx = px * 0.6;
    const my = py * 0.6;

    const radLeft = p.x + p.w * 0.16 + mx;
    const radRight = p.x + p.w * 0.84 + mx;
    const radTop = p.y + p.h * 0.46 + my;
    const radBot = p.y + p.h * 0.81 + my;
    const radW = radRight - radLeft;
    const radH = radBot - radTop;
    const radCx = (radLeft + radRight) * 0.5;
    const radCy = (radTop + radBot) * 0.5;

    const warmAura = ctx.createRadialGradient(radCx, radCy + 6, 8, radCx, radCy, Math.max(radW, radH) * 0.85);
    warmAura.addColorStop(0, `rgba(255, 122, 74, ${(0.38 + boost * 0.28).toFixed(3)})`);
    warmAura.addColorStop(0.6, `rgba(248, 178, 72, ${(0.14 + boost * 0.12).toFixed(3)})`);
    warmAura.addColorStop(1, "rgba(255, 122, 74, 0)");
    ctx.fillStyle = warmAura;
    ctx.fillRect(p.x, p.y, p.w, p.h);

    ctx.save();
    for (let ring = 0; ring < 3; ring++) {
      const rp = (t * 0.36 * speed + ring / 3) % 1;
      const rx = radW * (0.32 + rp * 0.34);
      const ry = radH * (0.45 + rp * 0.55);
      const alpha = Math.sin(rp * Math.PI) * (0.28 + boost * 0.24);
      ctx.beginPath();
      ctx.ellipse(radCx, radCy, rx, ry, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 168, 92, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 6]);
      ctx.stroke();
    }
    ctx.restore();

    // Cooler Air Drawn In Below (Pin 3 / idx 2)
    const drawCoolIntake = (isLeft: boolean) => {
      const dir = isLeft ? 1 : -1;
      const startX = isLeft ? p.x + p.w * 0.06 + mx : p.x + p.w * 0.94 + mx;
      const endX = radCx - dir * (radW * 0.14);
      const lowY = p.y + p.h * 0.92 + my;
      const enterY = radBot + 2;

      for (let lane = 0; lane < 2; lane++) {
        const yOff = lane * 6 - 3;
        const ctrlX = lerp(startX, endX, 0.72);
        const ctrlY = lowY + yOff;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(startX, lowY + yOff);
        ctx.quadraticCurveTo(ctrlX, ctrlY, endX - dir * lane * 12, enterY);
        ctx.strokeStyle =
          activeHotspot === 2
            ? "rgba(158, 206, 255, 0.92)"
            : `rgba(107, 163, 255, ${(0.55 + boost * 0.22).toFixed(3)})`;
        ctx.lineWidth = activeHotspot === 2 ? 3.2 : 2.1;
        ctx.lineCap = "round";
        ctx.stroke();

        const u = (t * 0.55 * speed + lane * 0.45 + (isLeft ? 0 : 0.25)) % 1;
        const ex = endX - dir * lane * 12;
        const bx = (1 - u) * (1 - u) * startX + 2 * (1 - u) * u * ctrlX + u * u * ex;
        const by = (1 - u) * (1 - u) * (lowY + yOff) + 2 * (1 - u) * u * ctrlY + u * u * enterY;
        const tx = 2 * (1 - u) * (ctrlX - startX) + 2 * u * (ex - ctrlX);
        const ty = 2 * (1 - u) * (ctrlY - (lowY + yOff)) + 2 * u * (enterY - ctrlY);
        drawArrowHead(ctx, bx + px * 0.15, by + py * 0.15, Math.atan2(ty, tx), 6.2, "#a8ceff");
        ctx.restore();
      }
    };
    drawCoolIntake(true);
    drawCoolIntake(false);

    // Rising Shimmering Convection Air Plumes curling upward into the room (Pin 2 / idx 1)
    const plumeCount = 6;
    ctx.save();
    for (let i = 0; i < plumeCount; i++) {
      const frac = (i + 0.5) / plumeCount;
      const baseX = radLeft + frac * radW;
      const curlOut = (frac - 0.5) * 24;
      const prog = (t * 0.42 * speed + i * 0.17) % 1;

      ctx.beginPath();
      const steps = 18;
      for (let s = 0; s <= steps; s++) {
        const u = s / steps;
        const sway = Math.sin(u * 5.2 - t * 4.4 * speed + i * 1.15) * (4.5 + boost * 2.5) * (0.4 + u * 0.8);
        const x = baseX + curlOut * u * u + sway + px * 0.2 * u;
        const y = lerp(radTop + 2, p.y + p.h * 0.08 + my, u);
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      const pGrad = ctx.createLinearGradient(baseX, radTop, baseX, p.y + p.h * 0.08 + my);
      pGrad.addColorStop(0, `rgba(255, 126, 76, ${(0.88 + boost * 0.12).toFixed(3)})`);
      pGrad.addColorStop(0.55, `rgba(255, 190, 92, ${(0.72 + boost * 0.2).toFixed(3)})`);
      pGrad.addColorStop(1, "rgba(255, 224, 152, 0.08)");
      ctx.strokeStyle = pGrad;
      ctx.lineWidth = (activeHotspot === 1 ? 3.8 : 2.6) + boost * 0.9;
      ctx.lineCap = "round";
      ctx.shadowColor = activeHotspot === 1 ? "rgba(248, 198, 72, 0.85)" : "rgba(255, 134, 82, 0.65)";
      ctx.shadowBlur = activeHotspot === 1 ? 10 : 6;
      ctx.stroke();

      const uA = prog;
      const swayA = Math.sin(uA * 5.2 - t * 4.4 * speed + i * 1.15) * (4.5 + boost * 2.5) * (0.4 + uA * 0.8);
      const ax = baseX + curlOut * uA * uA + swayA + px * 0.2 * uA;
      const ay = lerp(radTop - 2, p.y + p.h * 0.11 + my, uA);
      const aAlpha = Math.sin(uA * Math.PI) * 0.95;
      drawArrowHead(ctx, ax, ay, -Math.PI / 2 + curlOut * 0.015 * uA, 5.8, `rgba(255, 222, 136, ${aAlpha.toFixed(3)})`);
    }
    ctx.restore();

    // Vertical Cast-Iron Radiator Fins glowing coral-amber at base (Pin 1 / idx 0)
    ctx.save();
    ctx.strokeStyle = "#cf6d4d";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(radLeft - 8, radTop + 9);
    ctx.lineTo(radRight + 4, radTop + 9);
    ctx.moveTo(radLeft - 8, radBot - 9);
    ctx.lineTo(radRight + 4, radBot - 9);
    ctx.stroke();

    roundedRectPath(ctx, radLeft - 14, radBot - 15, 10, 12, 3);
    ctx.fillStyle = "#e8b949";
    ctx.strokeStyle = "#182130";
    ctx.lineWidth = 1.6;
    ctx.fill();
    ctx.stroke();

    const finCount = 7;
    const gap = radW / finCount;
    const finW = Math.max(8, gap * 0.66);
    for (let f = 0; f < finCount; f++) {
      const fx = radLeft + f * gap + (gap - finW) * 0.5;
      const finGrad = ctx.createLinearGradient(fx, radBot, fx, radTop);
      finGrad.addColorStop(0, lerpRgba([235, 98, 60], [255, 174, 88], boost * 0.65, 0.96));
      finGrad.addColorStop(0.55, lerpRgba([226, 128, 78], [255, 198, 104], boost * 0.55, 0.94));
      finGrad.addColorStop(1, "rgba(196, 138, 102, 0.9)");

      roundedRectPath(ctx, fx, radTop, finW, radH, Math.min(6, finW * 0.45));
      ctx.fillStyle = finGrad;
      ctx.shadowColor = "rgba(255, 118, 68, 0.65)";
      ctx.shadowBlur = (activeHotspot === 0 ? 12 : 6) + boost * 8;
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.strokeStyle = activeHotspot === 0 ? "#f8c648" : "rgba(24, 33, 48, 0.8)";
      ctx.lineWidth = activeHotspot === 0 ? 2.1 : 1.5;
      ctx.stroke();

      const glintU = (t * 0.65 * speed + f * 0.14) % 1;
      const gy = lerp(radBot - 6, radTop + 6, glintU);
      ctx.beginPath();
      ctx.arc(fx + finW * 0.5, gy, 2.0 + boost * 0.7, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 240, 196, ${(Math.sin(glintU * Math.PI) * 0.78).toFixed(3)})`;
      ctx.fill();
    }
    ctx.restore();
  }

  /** Subtle warm convection wisps rising just above the radiator portal into the room air. */
  private drawRadiatorRoomHeatPlumes(
    ctx: CanvasRenderingContext2D,
    p: PortalRect,
    t: number,
    boost: number,
    peel: number
  ): void {
    const roomSpace = Math.min(54, Math.max(0, p.y - 44));
    if (roomSpace < 18) return;
    const speed = 1 + boost * 1.4;

    ctx.save();
    for (let i = 0; i < 4; i++) {
      const baseX = p.x + p.w * (0.24 + i * 0.17);
      const prog = (t * 0.5 * speed + i * 0.25) % 1;
      const alpha = Math.sin(prog * Math.PI) * peel * (0.58 + boost * 0.25);

      ctx.beginPath();
      for (let s = 0; s <= 10; s++) {
        const u = s / 10;
        const x = baseX + Math.sin(u * 4.6 - t * 4.2 * speed + i * 1.3) * (4.5 + boost * 2);
        const y = p.y - 2 - u * roomSpace * (0.55 + prog * 0.45);
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `rgba(255, 162, 92, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 2.6 + boost;
      ctx.lineCap = "round";
      ctx.shadowColor = "rgba(255, 134, 82, 0.65)";
      ctx.shadowBlur = 7;
      ctx.stroke();
    }
    ctx.restore();
  }

  /* ========================================================================
     HERO ENGINE #6: RÉFRACTION EAU (Snell-Descartes Ray + Bent Apparent Straw)
     ======================================================================== */
  private drawWaterRefractionXRayInterior(
    ctx: CanvasRenderingContext2D,
    p: PortalRect,
    t: number,
    boost: number,
    px: number,
    py: number,
    activeHotspot: number
  ): void {
    const mx = px * 0.55;
    const my = py * 0.55;

    const glassL = p.x + p.w * 0.14 + mx;
    const glassR = p.x + p.w * 0.86 + mx;
    const glassTop = p.y + p.h * 0.14 + my;
    const glassBot = p.y + p.h * 0.89 + my;
    const surfY = p.y + p.h * 0.45 + my;

    // 1. Luminous translucent water body below meniscus (ny = 0.45)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(glassL + 2, surfY);
    const surfSteps = 28;
    for (let s = 0; s <= surfSteps; s++) {
      const u = s / surfSteps;
      const wx = lerp(glassL + 2, glassR - 2, u);
      const wy = surfY + Math.sin(u * Math.PI * 4 + t * 2.8) * 1.7;
      ctx.lineTo(wx, wy);
    }
    ctx.lineTo(glassR - 2, glassBot - 12);
    ctx.quadraticCurveTo(glassR - 2, glassBot - 2, glassR - 14, glassBot - 2);
    ctx.lineTo(glassL + 14, glassBot - 2);
    ctx.quadraticCurveTo(glassL + 2, glassBot - 2, glassL + 2, glassBot - 12);
    ctx.closePath();

    const waterGrad = ctx.createLinearGradient(p.x, surfY, p.x, glassBot);
    waterGrad.addColorStop(0, "rgba(86, 174, 255, 0.34)");
    waterGrad.addColorStop(0.5, "rgba(56, 128, 232, 0.32)");
    waterGrad.addColorStop(1, "rgba(32, 82, 168, 0.44)");
    ctx.fillStyle = waterGrad;
    ctx.fill();

    // Shimmering horizontal water meniscus highlight (Pin 1 / idx 0)
    ctx.beginPath();
    for (let s = 0; s <= surfSteps; s++) {
      const u = s / surfSteps;
      const wx = lerp(glassL + 2, glassR - 2, u);
      const wy = surfY + Math.sin(u * Math.PI * 4 + t * 2.8) * 1.7;
      if (s === 0) ctx.moveTo(wx, wy);
      else ctx.lineTo(wx, wy);
    }
    ctx.strokeStyle = activeHotspot === 0 ? "#f8c648" : "rgba(182, 228, 255, 0.88)";
    ctx.lineWidth = activeHotspot === 0 ? 3.2 : 2.2;
    ctx.shadowColor = activeHotspot === 0 ? "rgba(248, 198, 72, 0.85)" : "rgba(116, 196, 255, 0.7)";
    ctx.shadowBlur = 9;
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(glassL, glassTop);
    ctx.lineTo(glassL, glassBot - 12);
    ctx.quadraticCurveTo(glassL, glassBot, glassL + 14, glassBot);
    ctx.lineTo(glassR - 14, glassBot);
    ctx.quadraticCurveTo(glassR, glassBot, glassR, glassBot - 12);
    ctx.lineTo(glassR, glassTop);
    ctx.strokeStyle = "rgba(214, 234, 255, 0.42)";
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();

    // 2. Exact Snell-Descartes Geometry (n_water = 1.333 -> n_air = 1.0)
    const strawTopX = p.x + p.w * 0.21 + mx;
    const strawTopY = p.y + p.h * 0.16 + my;
    const entryX = p.x + p.w * 0.31 + mx;
    const entryY = surfY;
    const slopeXPerY = (entryX - strawTopX) / Math.max(1, entryY - strawTopY);
    const realTipY = p.y + p.h * 0.81 + my;
    const realTipX = entryX + slopeXPerY * (realTipY - entryY);

    const subY = lerp(entryY, realTipY, 0.76);
    const subX = entryX + slopeXPerY * (subY - entryY);
    const dyWater = Math.max(18, subY - surfY);

    const nWater = 1.333;
    const theta1 = ((20 + boost * 17) * Math.PI) / 180;
    const sinTheta2 = clamp(nWater * Math.sin(theta1), 0.05, 0.94);
    const theta2 = Math.asin(sinTheta2);

    const surfX = clamp(subX + dyWater * Math.tan(theta1), p.x + p.w * 0.44 + mx, p.x + p.w * 0.72 + mx);

    const dirAirX = Math.sin(theta2);
    const dirAirY = -Math.cos(theta2);
    const maxStepX = (p.x + p.w * 0.85 + mx - surfX) / Math.max(0.1, dirAirX);
    const maxStepY = (surfY - (p.y + p.h * 0.17 + my)) / Math.max(0.1, -dirAirY);
    const airRayLen = Math.max(24, Math.min(maxStepX, maxStepY));
    const eyeX = surfX + dirAirX * airRayLen;
    const eyeY = surfY + dirAirY * airRayLen;

    const appDepth = dyWater * (Math.cos(theta2) / (nWater * Math.cos(theta1)));
    const appY = surfY + appDepth;
    const appX = surfX - appDepth * Math.tan(theta2);

    const appTipY = lerp(entryY, appY, 1.24);
    const appTipX = lerp(entryX, appX, 1.24);

    // 3. Vertical Normal dashed line at water-air refraction boundary (Pin 1 / idx 0)
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = activeHotspot === 0 ? "#f8c648" : "rgba(255, 244, 218, 0.55)";
    ctx.lineWidth = activeHotspot === 0 ? 2.4 : 1.5;
    ctx.beginPath();
    ctx.moveTo(surfX, p.y + p.h * 0.17 + my);
    ctx.lineTo(surfX, p.y + p.h * 0.78 + my);
    ctx.stroke();
    ctx.setLineDash([]);

    const arcR = Math.min(26, p.w * 0.13);
    ctx.beginPath();
    ctx.arc(surfX, surfY, arcR, Math.PI * 0.5, Math.PI * 0.5 + theta1, false);
    ctx.strokeStyle = "rgba(130, 200, 255, 0.8)";
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(surfX, surfY, arcR + 4, -Math.PI * 0.5, -Math.PI * 0.5 + theta2, false);
    ctx.strokeStyle = "rgba(248, 198, 72, 0.92)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // 4. REAL Straight Straw
    ctx.save();
    ctx.lineCap = "round";
    ctx.strokeStyle = "#f2c572";
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(strawTopX, strawTopY);
    ctx.lineTo(entryX, entryY);
    ctx.stroke();
    ctx.strokeStyle = "#ff7a52";
    ctx.lineWidth = 2.4;
    ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.moveTo(strawTopX, strawTopY);
    ctx.lineTo(entryX, entryY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = "rgba(242, 197, 114, 0.52)";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(entryX, entryY);
    ctx.lineTo(realTipX, realTipY);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255, 134, 92, 0.45)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(entryX, entryY);
    ctx.lineTo(realTipX, realTipY);
    ctx.stroke();
    ctx.restore();

    // 5. APPARENT Bent Shifted Straw Image (dashed glowing ghost, Pin 3 / idx 2)
    ctx.save();
    ctx.lineCap = "round";
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = activeHotspot === 2 ? "#f8c648" : "rgba(255, 240, 196, 0.82)";
    ctx.lineWidth = activeHotspot === 2 ? 7.2 : 5.6;
    ctx.shadowColor = activeHotspot === 2 ? "rgba(248, 198, 72, 0.9)" : "rgba(255, 224, 140, 0.55)";
    ctx.shadowBlur = activeHotspot === 2 ? 12 : 6;
    ctx.beginPath();
    ctx.moveTo(entryX, entryY);
    ctx.lineTo(appTipX, appTipY);
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.setLineDash([3, 5]);
    ctx.strokeStyle = "rgba(248, 198, 72, 0.52)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(surfX, surfY);
    ctx.lineTo(appX, appY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.arc(appX, appY, 4.5, 0, Math.PI * 2);
    ctx.strokeStyle = "#fff1c2";
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();

    // 6. Animated Golden Light Ray: Submerged Point -> Water Surface -> Refracts to Eye (Pin 2 / idx 1)
    ctx.save();
    ctx.beginPath();
    ctx.arc(subX, subY, 5, 0, Math.PI * 2);
    ctx.fillStyle = "#ffe082";
    ctx.shadowColor = "#f8c648";
    ctx.shadowBlur = 10;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(subX, subY);
    ctx.lineTo(surfX, surfY);
    ctx.lineTo(eyeX, eyeY);
    ctx.strokeStyle = activeHotspot === 1 ? "#fff1b8" : "#f8c648";
    ctx.lineWidth = activeHotspot === 1 ? 3.8 : 2.8;
    ctx.lineJoin = "round";
    ctx.shadowColor = "rgba(248, 198, 72, 0.85)";
    ctx.shadowBlur = activeHotspot === 1 ? 14 : 9;
    ctx.stroke();

    const midWaterX = lerp(subX, surfX, 0.55);
    const midWaterY = lerp(subY, surfY, 0.55);
    drawArrowHead(ctx, midWaterX, midWaterY, Math.atan2(surfY - subY, surfX - subX), 6.5, "#ffe082");
    const midAirX = lerp(surfX, eyeX, 0.52);
    const midAirY = lerp(surfY, eyeY, 0.52);
    drawArrowHead(ctx, midAirX, midAirY, Math.atan2(eyeY - surfY, eyeX - surfX), 7.2, "#fff1c2");

    const lenWater = Math.hypot(surfX - subX, surfY - subY);
    const lenAir = Math.hypot(eyeX - surfX, eyeY - surfY);
    const tWaterFrac = (lenWater * nWater) / Math.max(1, lenWater * nWater + lenAir);
    for (let k = 0; k < 5; k++) {
      const prog = (t * 0.52 + k / 5) % 1;
      let ox: number;
      let oy: number;
      if (prog < tWaterFrac) {
        const u = prog / tWaterFrac;
        ox = lerp(subX, surfX, u);
        oy = lerp(subY, surfY, u);
      } else {
        const u = (prog - tWaterFrac) / Math.max(0.01, 1 - tWaterFrac);
        ox = lerp(surfX, eyeX, u);
        oy = lerp(surfY, eyeY, u);
      }
      ctx.beginPath();
      ctx.arc(ox + px * 0.14, oy + py * 0.14, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = "#fff8eb";
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(surfX, surfY, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = "#fff8eb";
    ctx.fill();

    const lookAng = Math.atan2(surfY - eyeY, surfX - eyeX);
    ctx.translate(eyeX + px * 0.1, eyeY + py * 0.1);
    ctx.rotate(lookAng);
    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.moveTo(-10, 0);
    ctx.quadraticCurveTo(0, -7, 10, 0);
    ctx.quadraticCurveTo(0, 7, -10, 0);
    ctx.closePath();
    ctx.fillStyle = "rgba(255, 248, 232, 0.92)";
    ctx.strokeStyle = "#182130";
    ctx.lineWidth = 1.6;
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(2.5, 0, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = "#3c76d4";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(3.2, 0, 1.4, 0, Math.PI * 2);
    ctx.fillStyle = "#182130";
    ctx.fill();
    ctx.restore();
  }

  /* ========================================================================
     HERO ENGINE #7: AIMANT / INDUCTION (Copper Coil + Closed B-Loops + Eddies)
     ======================================================================== */
  private drawMagnetInductionXRayInterior(
    ctx: CanvasRenderingContext2D,
    p: PortalRect,
    t: number,
    boost: number,
    px: number,
    py: number,
    activeHotspot: number
  ): void {
    const oscSpeed = 1 + boost * 1.8;
    const mx = px * 0.6;
    const my = py * 0.6;

    const cx = p.x + p.w * 0.50 + mx;
    const coilY = p.y + p.h * 0.79 + my;
    const plateY = p.y + p.h * 0.28 + my;
    const pulseWave = 0.58 + 0.42 * Math.abs(Math.sin(t * 2.8 * oscSpeed));

    const plateGlow = ctx.createRadialGradient(cx, plateY, 8, cx, plateY - 8, p.w * 0.46);
    plateGlow.addColorStop(0, `rgba(255, 134, 68, ${(0.34 + boost * 0.34).toFixed(3)})`);
    plateGlow.addColorStop(0.6, `rgba(248, 198, 72, ${(0.14 + boost * 0.14).toFixed(3)})`);
    plateGlow.addColorStop(1, "rgba(255, 134, 68, 0)");
    ctx.fillStyle = plateGlow;
    ctx.fillRect(p.x, p.y, p.w, p.h * 0.6);

    // Closed Pulsing Golden Magnetic Field Loops (div B = 0: UP through center, DOWN left & right! Pin 2 / idx 1)
    const loopRings = [
      { innerDx: 0.032, outerDx: 0.23, topY: 0.21, botY: 0.89 },
      { innerDx: 0.062, outerDx: 0.34, topY: 0.16, botY: 0.92 },
      { innerDx: 0.092, outerDx: 0.43, topY: 0.12, botY: 0.94 }
    ];

    const sampleClosedBField = (
      side: number,
      ring: { innerDx: number; outerDx: number; topY: number; botY: number },
      u: number
    ) => {
      const ang = u * Math.PI * 2;
      const inX = cx + side * ring.innerDx * p.w;
      const outX = cx + side * ring.outerDx * p.w;
      const midX = (inX + outX) * 0.5;
      const halfW = (outX - inX) * 0.5;
      const topPy = p.y + ring.topY * p.h + my;
      const botPy = p.y + ring.botY * p.h + my;
      const midY = (topPy + botPy) * 0.5;
      const halfH = (botPy - topPy) * 0.5;

      const c = Math.cos(ang);
      const s = Math.sin(ang);
      const sc = Math.sign(c) * Math.pow(Math.abs(c), 0.78);
      const ss = Math.sign(s) * Math.pow(Math.abs(s), 0.78);
      const x = midX - sc * halfW;
      const y = midY - ss * halfH;
      return { x, y };
    };

    ctx.save();
    for (const side of [-1, 1]) {
      for (let rIdx = 0; rIdx < loopRings.length; rIdx++) {
        const ring = loopRings[rIdx];
        const steps = 40;
        ctx.beginPath();
        for (let s = 0; s <= steps; s++) {
          const pt = sampleClosedBField(side, ring, s / steps);
          if (s === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.closePath();

        const alpha = (0.42 + pulseWave * 0.42 + boost * 0.12) * (rIdx === 1 ? 1 : 0.85);
        ctx.strokeStyle =
          activeHotspot === 1
            ? `rgba(255, 232, 138, ${Math.min(1, alpha + 0.2).toFixed(3)})`
            : `rgba(248, 198, 72, ${Math.min(0.95, alpha).toFixed(3)})`;
        ctx.lineWidth = (activeHotspot === 1 ? 3.2 : 2.1) + boost * 0.65;
        ctx.shadowColor = "rgba(248, 198, 72, 0.85)";
        ctx.shadowBlur = (activeHotspot === 1 ? 12 : 7) + boost * 5;
        ctx.stroke();

        const markers = 4;
        for (let m = 0; m < markers; m++) {
          const u = (t * 0.38 * oscSpeed + m / markers + rIdx * 0.13) % 1;
          const curr = sampleClosedBField(side, ring, u);
          const next = sampleClosedBField(side, ring, (u + 0.025) % 1);
          const heading = Math.atan2(next.y - curr.y, next.x - curr.x);
          if (m % 2 === 0) {
            drawArrowHead(ctx, curr.x + px * 0.16, curr.y + py * 0.16, heading, 6.0, "#fff0b3");
          } else {
            ctx.beginPath();
            ctx.arc(curr.x + px * 0.2, curr.y + py * 0.2, 2.8 + boost * 0.9, 0, Math.PI * 2);
            ctx.fillStyle = "#fff6d1";
            ctx.fill();
          }
        }
      }
    }
    ctx.restore();

    // Glowing Steel Base Plate + Swirling Amber Eddy-Current Rings above (Pin 3 / idx 2)
    const plateW = p.w * 0.72;
    const plateH = Math.max(24, p.h * 0.13);
    ctx.save();
    roundedRectPath(ctx, cx - plateW * 0.5, plateY - plateH * 0.5, plateW, plateH, 10);
    const steelGrad = ctx.createLinearGradient(cx - plateW * 0.5, plateY, cx + plateW * 0.5, plateY);
    steelGrad.addColorStop(0, "rgba(86, 102, 128, 0.9)");
    steelGrad.addColorStop(0.28, lerpRgba([164, 104, 72], [255, 134, 66], 0.35 + boost * 0.65, 0.92));
    steelGrad.addColorStop(0.5, lerpRgba([226, 128, 68], [255, 198, 92], 0.35 + boost * 0.65, 0.95));
    steelGrad.addColorStop(0.72, lerpRgba([164, 104, 72], [255, 134, 66], 0.35 + boost * 0.65, 0.92));
    steelGrad.addColorStop(1, "rgba(86, 102, 128, 0.9)");
    ctx.fillStyle = steelGrad;
    ctx.strokeStyle = activeHotspot === 2 ? "#f8c648" : "rgba(255, 224, 168, 0.65)";
    ctx.lineWidth = activeHotspot === 2 ? 2.8 : 1.8;
    ctx.shadowColor = "rgba(255, 122, 68, 0.75)";
    ctx.shadowBlur = (activeHotspot === 2 ? 14 : 8) + boost * 8;
    ctx.fill();
    ctx.stroke();

    const eddyRadii = [
      { rx: plateW * 0.18, ry: plateH * 0.25 },
      { rx: plateW * 0.34, ry: plateH * 0.36 }
    ];
    for (let e = 0; e < eddyRadii.length; e++) {
      const { rx, ry } = eddyRadii[e];
      ctx.beginPath();
      ctx.ellipse(cx, plateY, rx, ry, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 212, 118, ${(0.68 + boost * 0.28).toFixed(3)})`;
      ctx.lineWidth = (activeHotspot === 2 ? 2.8 : 2.0) + boost * 0.6;
      ctx.setLineDash([10, 6]);
      ctx.lineDashOffset = -t * 36 * oscSpeed * (e === 0 ? 1 : -1);
      ctx.stroke();
      ctx.setLineDash([]);

      for (let s = 0; s < 3; s++) {
        const ang = t * 3.4 * oscSpeed * (e === 0 ? 1 : -1) + (s * Math.PI * 2) / 3;
        const ex = cx + Math.cos(ang) * rx + px * 0.12;
        const ey = plateY + Math.sin(ang) * ry + py * 0.12;
        const tx = -Math.sin(ang) * rx * (e === 0 ? 1 : -1);
        const ty = Math.cos(ang) * ry * (e === 0 ? 1 : -1);
        if (s === 0) {
          drawArrowHead(ctx, ex, ey, Math.atan2(ty, tx), 5.6, "#fff3c4");
        } else {
          ctx.beginPath();
          ctx.arc(ex, ey, 2.5 + boost * 0.8, 0, Math.PI * 2);
          ctx.fillStyle = "#ffe5a0";
          ctx.fill();
        }
      }
    }
    ctx.restore();

    // Bottom Copper Induction Coil / Magnetic Core (Pin 1 / idx 0)
    const coilW = p.w * 0.44;
    const coilH = Math.max(20, p.h * 0.12);
    ctx.save();
    roundedRectPath(ctx, cx - coilW * 0.46, coilY - coilH * 0.46, coilW * 0.92, coilH * 0.92, 7);
    ctx.fillStyle = "#3a465c";
    ctx.strokeStyle = activeHotspot === 0 ? "#f8c648" : "rgba(255, 206, 146, 0.5)";
    ctx.lineWidth = activeHotspot === 0 ? 2.6 : 1.6;
    ctx.fill();
    ctx.stroke();

    const turns = 7;
    const stepX = (coilW * 0.84) / (turns - 1);
    for (let i = 0; i < turns; i++) {
      const tx = cx - coilW * 0.42 + i * stepX;
      const acFlash = 0.5 + 0.5 * Math.sin(t * 7.5 * oscSpeed - i * 0.7);
      roundedRectPath(ctx, tx - 3.6, coilY - coilH * 0.62, 7.2, coilH * 1.24, 3.6);
      ctx.fillStyle = lerpRgba([214, 114, 62], [255, 204, 108], acFlash * (0.45 + boost * 0.55), 0.98);
      ctx.shadowColor = "rgba(248, 166, 72, 0.85)";
      ctx.shadowBlur = (activeHotspot === 0 ? 12 : 6) + boost * 6;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "#3b1f12";
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }
    ctx.restore();
  }

  /* ========================================================================
     HERO ENGINE #8: CIEL / RAYLEIGH (Sun + Air Molecules Scattering Blue vs Red)
     ======================================================================== */
  private drawSkyRayleighXRayInterior(
    ctx: CanvasRenderingContext2D,
    p: PortalRect,
    t: number,
    boost: number,
    px: number,
    py: number,
    activeHotspot: number
  ): void {
    const mx = px * 0.55;
    const my = py * 0.55;

    const skyGrad = ctx.createLinearGradient(p.x, p.y, p.x + p.w, p.y + p.h);
    skyGrad.addColorStop(0, lerpRgba([30, 74, 142], [44, 38, 78], boost, 0.48));
    skyGrad.addColorStop(0.55, lerpRgba([62, 134, 224], [186, 84, 58], boost, 0.36));
    skyGrad.addColorStop(1, lerpRgba([102, 178, 255], [255, 116, 60], boost, 0.46));
    ctx.fillStyle = skyGrad;
    ctx.fillRect(p.x, p.y, p.w, p.h);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(p.x, p.y + p.h * 0.93);
    ctx.quadraticCurveTo(p.x + p.w * 0.5, p.y + p.h * 0.82, p.x + p.w, p.y + p.h * 0.93);
    ctx.lineTo(p.x + p.w, p.y + p.h);
    ctx.lineTo(p.x, p.y + p.h);
    ctx.closePath();
    ctx.fillStyle = "rgba(18, 26, 40, 0.72)";
    ctx.fill();
    ctx.strokeStyle = lerpRgba([120, 186, 255], [255, 166, 98], boost, 0.5);
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(p.x, p.y + p.h * 0.24);
    ctx.quadraticCurveTo(p.x + p.w * 0.5, p.y + p.h * 0.06, p.x + p.w, p.y + p.h * 0.26);
    ctx.setLineDash([5, 6]);
    ctx.strokeStyle = "rgba(210, 232, 255, 0.28)";
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    const sunX = p.x + lerp(0.16, 0.13, boost) * p.w + mx;
    const sunY = p.y + lerp(0.22, 0.54, boost) * p.h + my;
    const endX = p.x + 0.88 * p.w + mx;
    const endY = p.y + lerp(0.68, 0.58, boost) * p.h + my;

    const sunGlow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, p.w * 0.26);
    sunGlow.addColorStop(0, lerpRgba([255, 248, 206], [255, 178, 92], boost, 0.92));
    sunGlow.addColorStop(0.5, lerpRgba([248, 204, 92], [255, 114, 58], boost, 0.34));
    sunGlow.addColorStop(1, "rgba(255, 140, 66, 0)");
    ctx.fillStyle = sunGlow;
    ctx.fillRect(p.x, p.y, p.w, p.h);

    ctx.save();
    ctx.beginPath();
    ctx.arc(sunX, sunY, 13.5, 0, Math.PI * 2);
    ctx.fillStyle = lerpRgba([255, 246, 194], [255, 146, 72], boost, 1);
    ctx.shadowColor = lerpRgba([248, 198, 72], [255, 108, 54], boost, 0.95);
    ctx.shadowBlur = activeHotspot === 0 ? 20 : 12;
    ctx.fill();
    if (activeHotspot === 0) {
      ctx.strokeStyle = "#fff8eb";
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }
    ctx.restore();

    const beamDx = endX - sunX;
    const beamDy = endY - sunY;
    const beamLen = Math.max(40, Math.hypot(beamDx, beamDy));
    const ux = beamDx / beamLen;
    const uy = beamDy / beamLen;
    const nx = -uy;
    const ny = ux;

    const entryLen = beamLen * 0.38;
    ctx.save();
    const beamGrad = ctx.createLinearGradient(sunX, sunY, sunX + ux * entryLen, sunY + uy * entryLen);
    beamGrad.addColorStop(0, "rgba(255, 248, 214, 0.65)");
    beamGrad.addColorStop(1, "rgba(255, 244, 210, 0.08)");
    ctx.strokeStyle = beamGrad;
    ctx.lineWidth = activeHotspot === 0 ? 15 : 11;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(sunX + ux * 14, sunY + uy * 14);
    ctx.lineTo(sunX + ux * entryLen, sunY + uy * entryLen);
    ctx.stroke();

    ctx.beginPath();
    const inSteps = 22;
    for (let s = 0; s <= inSteps; s++) {
      const u = s / inSteps;
      const dist = 16 + u * (entryLen - 14);
      const off = Math.sin(u * Math.PI * 7 - t * 7.5) * 4.2;
      const x = sunX + ux * dist + nx * off;
      const y = sunY + uy * dist + ny * off;
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = "rgba(128, 198, 255, 0.85)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // Transmitted Long Red/Orange Waves cruising straight through molecules (Pin 3 / idx 2)
    ctx.save();
    for (let lane = -1; lane <= 1; lane += 2) {
      ctx.beginPath();
      const steps = 44;
      for (let s = 0; s <= steps; s++) {
        const u = s / steps;
        const dist = 18 + u * (beamLen - 22);
        const off = lane * 5 + Math.sin(u * Math.PI * 5.6 - t * 4.4 + lane * 0.8) * (5.2 + boost * 1.8);
        const x = sunX + ux * dist + nx * off;
        const y = sunY + uy * dist + ny * off;
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      const redGrad = ctx.createLinearGradient(sunX, sunY, endX, endY);
      redGrad.addColorStop(0, "rgba(255, 224, 152, 0.72)");
      redGrad.addColorStop(0.45, lerpRgba([255, 166, 92], [255, 114, 62], boost, 0.88));
      redGrad.addColorStop(1, lerpRgba([255, 146, 86], [255, 86, 52], boost, 0.96));
      ctx.strokeStyle = redGrad;
      ctx.lineWidth = (activeHotspot === 2 ? 3.5 : 2.3) + boost * 0.9;
      ctx.lineCap = "round";
      ctx.shadowColor = lerpRgba([255, 160, 86], [255, 92, 48], boost, 0.85);
      ctx.shadowBlur = activeHotspot === 2 ? 12 : 7;
      ctx.stroke();
    }

    const transGlow = ctx.createRadialGradient(endX, endY, 4, endX, endY, p.w * 0.24);
    transGlow.addColorStop(0, lerpRgba([146, 204, 255], [255, 120, 62], boost, 0.65 + boost * 0.25));
    transGlow.addColorStop(1, "rgba(255, 114, 58, 0)");
    ctx.fillStyle = transGlow;
    ctx.beginPath();
    ctx.arc(endX, endY, p.w * 0.24, 0, Math.PI * 2);
    ctx.fill();

    drawArrowHead(
      ctx,
      endX - ux * 6,
      endY - uy * 6,
      Math.atan2(uy, ux),
      7.2,
      lerpRgba([255, 210, 134], [255, 118, 66], boost, 0.96)
    );
    ctx.restore();

    // Twinkling Air Molecules scattering SHORT BLUE wavelets isotropically (Pin 2 / idx 1)
    const molecules: Array<[number, number, number]> = [
      [0.37, 0.36, 0.2],
      [0.44, 0.48, 1.1],
      [0.48, 0.32, 2.3],
      [0.52, 0.56, 0.7],
      [0.56, 0.42, 3.1],
      [0.62, 0.54, 1.9],
      [0.65, 0.38, 4.2],
      [0.70, 0.62, 2.8],
      [0.42, 0.63, 3.7],
      [0.58, 0.67, 0.4]
    ];

    ctx.save();
    for (let i = 0; i < molecules.length; i++) {
      const [mnx, mny, phase] = molecules[i];
      const molX = p.x + mnx * p.w + mx + px * 0.22;
      const molY = p.y + mny * p.h + my + py * 0.22;

      const relX = molX - sunX;
      const relY = molY - sunY;
      const proj = clamp(relX * ux + relY * uy, 0, beamLen);
      const perpDist = Math.hypot(relX - proj * ux, relY - proj * uy);
      const hitWeight = clamp(1 - perpDist / (p.h * (0.24 + boost * 0.1)), 0.15, 1);

      const twinkle = 0.7 + 0.3 * Math.sin(t * 4.8 + phase);

      if (hitWeight > 0.35) {
        const rayDirs = 6;
        const scatterR = (16 + boost * 6) * hitWeight * (activeHotspot === 1 ? 1.2 : 1);
        for (let d = 0; d < rayDirs; d++) {
          const ang = (d / rayDirs) * Math.PI * 2 + phase * 0.5;
          const dx = Math.cos(ang);
          const dy = Math.sin(ang);
          const pxDir = -dy;
          const pyDir = dx;
          const waveProg = (t * 0.9 + phase * 0.2 + d * 0.15) % 1;
          const a = Math.sin(waveProg * Math.PI) * hitWeight * (activeHotspot === 1 ? 0.95 : 0.74);

          ctx.beginPath();
          const wSteps = 10;
          for (let s = 0; s <= wSteps; s++) {
            const u = s / wSteps;
            const r = 4 + u * scatterR * (0.65 + waveProg * 0.35);
            const zig = Math.sin(u * Math.PI * 4.5 - t * 8 + d) * 2.2;
            const x = molX + dx * r + pxDir * zig;
            const y = molY + dy * r + pyDir * zig;
            if (s === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = `rgba(116, 192, 255, ${a.toFixed(3)})`;
          ctx.lineWidth = activeHotspot === 1 ? 2.1 : 1.5;
          ctx.stroke();
        }

        const ringP = (t * 0.65 + phase * 0.3) % 1;
        ctx.beginPath();
        ctx.arc(molX, molY, 5 + ringP * scatterR * 1.15, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(128, 204, 255, ${((1 - ringP) * 0.45 * hitWeight).toFixed(3)})`;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(molX, molY, (2.6 + hitWeight * 1.4) * twinkle, 0, Math.PI * 2);
      ctx.fillStyle = activeHotspot === 1 ? "#e6f5ff" : "#b8dcff";
      ctx.shadowColor = "rgba(107, 178, 255, 0.95)";
      ctx.shadowBlur = (activeHotspot === 1 ? 12 : 7) * hitWeight;
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }

  /* ========================================================================
     HERO ENGINE #9: CUILLÈRE MÉTAL (Lattice Phonons + Free-Electron Conduction)
     ======================================================================== */
  private drawSpoonConductionXRayInterior(
    ctx: CanvasRenderingContext2D,
    p: PortalRect,
    t: number,
    boost: number,
    px: number,
    py: number,
    activeHotspot: number
  ): void {
    const speed = 1 + boost * 1.5;
    const mx = px * 0.6;
    const my = py * 0.6;

    const shaftL = p.x + p.w * 0.09 + mx;
    const shaftR = p.x + p.w * 0.91 + mx;
    const shaftTop = p.y + p.h * 0.27 + my;
    const shaftBot = p.y + p.h * 0.73 + my;
    const shaftW = shaftR - shaftL;
    const shaftH = shaftBot - shaftTop;
    const shaftCy = (shaftTop + shaftBot) * 0.5;

    const hotGlow = ctx.createRadialGradient(shaftL + 10, shaftCy, 8, shaftL + 10, shaftCy, shaftW * 0.52);
    hotGlow.addColorStop(0, `rgba(255, 102, 56, ${(0.48 + boost * 0.3).toFixed(3)})`);
    hotGlow.addColorStop(1, "rgba(255, 102, 56, 0)");
    ctx.fillStyle = hotGlow;
    ctx.fillRect(p.x, p.y, p.w, p.h);

    const coolGlow = ctx.createRadialGradient(shaftR - 10, shaftCy, 6, shaftR - 10, shaftCy, shaftW * 0.42);
    coolGlow.addColorStop(0, `rgba(93, 153, 255, ${(0.34 - boost * 0.1).toFixed(3)})`);
    coolGlow.addColorStop(1, "rgba(93, 153, 255, 0)");
    ctx.fillStyle = coolGlow;
    ctx.fillRect(p.x, p.y, p.w, p.h);

    ctx.save();
    roundedRectPath(ctx, shaftL, shaftTop, shaftW, shaftH, Math.min(22, shaftH * 0.46));
    const metalGrad = ctx.createLinearGradient(shaftL, shaftCy, shaftR, shaftCy);
    metalGrad.addColorStop(0, `rgba(255, 92, 54, ${(0.42 + boost * 0.2).toFixed(3)})`);
    metalGrad.addColorStop(lerp(0.42, 0.62, boost), `rgba(248, 174, 72, ${(0.24 + boost * 0.14).toFixed(3)})`);
    metalGrad.addColorStop(1, lerpRgba([76, 134, 232], [186, 134, 104], boost * 0.55, 0.34));
    ctx.fillStyle = metalGrad;
    ctx.fill();

    ctx.strokeStyle = "rgba(222, 234, 252, 0.52)";
    ctx.lineWidth = 2.4;
    ctx.stroke();

    const waveProg = (t * 0.45 * speed) % 1;
    const waveX = lerp(shaftL + 12, shaftR - 12, waveProg);
    const waveBand = ctx.createLinearGradient(waveX - 28, shaftCy, waveX + 28, shaftCy);
    waveBand.addColorStop(0, "rgba(248, 198, 72, 0)");
    waveBand.addColorStop(0.5, `rgba(255, 206, 108, ${(0.18 + boost * 0.18).toFixed(3)})`);
    waveBand.addColorStop(1, "rgba(248, 198, 72, 0)");
    ctx.save();
    ctx.clip();
    ctx.fillStyle = waveBand;
    ctx.fillRect(waveX - 28, shaftTop, 56, shaftH);
    ctx.restore();
    ctx.restore();

    const cols = 8;
    const rows = 3;
    const padX = shaftW * 0.085;
    const padY = shaftH * 0.22;
    const atoms: Array<Array<{ x: number; y: number; temp: number }>> = [];

    for (let r = 0; r < rows; r++) {
      const rowArr: Array<{ x: number; y: number; temp: number }> = [];
      for (let c = 0; c < cols; c++) {
        const u = c / (cols - 1);
        const v = r / (rows - 1);
        const baseX = lerp(shaftL + padX, shaftR - padX, u);
        const baseY = lerp(shaftTop + padY, shaftBot - padY, v);

        const temp = clamp(1 - u * (1.02 - boost * 0.36) + boost * 0.18, 0.08, 1);
        const vibAmp = (0.7 + temp * (3.6 + boost * 3.4)) * (c <= 1 && activeHotspot === 0 ? 1.25 : 1);
        const vibFreq = 6.5 + temp * (10 + boost * 6);
        const phase = c * 1.37 + r * 2.13;
        const jx = Math.sin(t * vibFreq + phase) * vibAmp;
        const jy = Math.cos(t * (vibFreq * 1.13) + phase * 1.4) * vibAmp;

        rowArr.push({ x: baseX + jx, y: baseY + jy, temp });
      }
      atoms.push(rowArr);
    }

    ctx.save();
    ctx.lineWidth = 1.2;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = atoms[r][c];
        if (c + 1 < cols) {
          const b = atoms[r][c + 1];
          ctx.strokeStyle = lerpRgba([116, 168, 255], [255, 146, 92], (a.temp + b.temp) * 0.5, 0.28);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
        if (r + 1 < rows) {
          const b = atoms[r + 1][c];
          ctx.strokeStyle = lerpRgba([116, 168, 255], [255, 146, 92], (a.temp + b.temp) * 0.5, 0.28);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
    }

    const atomR = clamp(Math.min(shaftW / 28, shaftH / 12), 4.2, 6.8);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = atoms[r][c];
        const col =
          a.temp > 0.5
            ? lerpRgba([248, 184, 76], [255, 92, 54], (a.temp - 0.5) * 2, 0.96)
            : lerpRgba([93, 153, 255], [248, 184, 76], a.temp * 2, 0.94);

        const isHighlighted =
          (activeHotspot === 0 && c <= 1) || (activeHotspot === 2 && c >= cols - 2);

        if (a.temp > 0.45 || isHighlighted) {
          ctx.beginPath();
          ctx.arc(a.x, a.y, atomR + 2.5 + a.temp * (3.2 + boost * 2), 0, Math.PI * 2);
          ctx.strokeStyle = isHighlighted
            ? "rgba(248, 198, 72, 0.8)"
            : `rgba(255, 168, 102, ${(a.temp * 0.36).toFixed(3)})`;
          ctx.lineWidth = isHighlighted ? 1.8 : 1.2;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(a.x, a.y, atomR, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.shadowColor = col;
        ctx.shadowBlur = 5 + a.temp * (7 + boost * 5);
        ctx.fill();
        ctx.shadowBlur = 0;

        ctx.beginPath();
        ctx.arc(a.x - atomR * 0.28, a.y - atomR * 0.28, atomR * 0.32, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255, 248, 232, 0.72)";
        ctx.fill();
      }
    }
    ctx.restore();

    const electronCount = 11;
    ctx.save();
    for (let e = 0; e < electronCount; e++) {
      const prog = (t * (0.48 + (e % 3) * 0.11) * speed + e / electronCount) % 1;
      const ex = lerp(shaftL + padX * 0.7, shaftR - padX * 0.7, prog) + px * 0.24;
      const bounce = Math.sin(prog * Math.PI * (5 + (e % 3) * 2) + e * 1.9);
      const ey = shaftCy + bounce * (shaftH * 0.30) + py * 0.22;

      const prevProg = Math.max(0, prog - 0.055);
      const prevX = lerp(shaftL + padX * 0.7, shaftR - padX * 0.7, prevProg) + px * 0.24;
      const prevY =
        shaftCy + Math.sin(prevProg * Math.PI * (5 + (e % 3) * 2) + e * 1.9) * (shaftH * 0.30) + py * 0.22;

      const fadeEdge = Math.sin(prog * Math.PI);
      const eAlpha = fadeEdge * (activeHotspot === 1 ? 0.98 : 0.85);

      const tGrad = ctx.createLinearGradient(prevX, prevY, ex, ey);
      tGrad.addColorStop(0, "rgba(248, 198, 72, 0)");
      tGrad.addColorStop(1, `rgba(255, 232, 148, ${eAlpha.toFixed(3)})`);
      ctx.strokeStyle = tGrad;
      ctx.lineWidth = activeHotspot === 1 ? 3.0 : 2.1;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(prevX, prevY);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(ex, ey, (activeHotspot === 1 ? 3.5 : 2.7) + boost * 0.7, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 250, 224, ${eAlpha.toFixed(3)})`;
      ctx.shadowColor = "rgba(248, 198, 72, 0.95)";
      ctx.shadowBlur = 9;
      ctx.fill();
    }

    const arrowY = shaftTop - 10;
    for (let k = 0; k < 3; k++) {
      const u = (t * 0.4 * speed + k / 3) % 1;
      const ax = lerp(shaftL + shaftW * 0.16, shaftR - shaftW * 0.16, u);
      const aAlpha = Math.sin(u * Math.PI) * (activeHotspot === 1 ? 0.95 : 0.65);
      drawArrowHead(ctx, ax, arrowY, 0, 5.8, `rgba(248, 198, 72, ${aAlpha.toFixed(3)})`);
    }
    ctx.restore();
  }

  /* ========================================================================
     ENHANCED ATELIER X-RAY FALLBACK FOR OTHER OBJECTS
     ======================================================================== */
  private drawGenericXRayInterior(
    ctx: CanvasRenderingContext2D,
    p: PortalRect,
    t: number,
    boost: number,
    px: number,
    py: number,
    img: HTMLImageElement | null
  ): void {
    // Soft ambient warm-cobalt radial glow behind the schematic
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

    // Gentle floating Atelier energy motes so even generic schematics feel alive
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

  private strokeColoredPipe(
    ctx: CanvasRenderingContext2D,
    pts: Array<{ x: number; y: number; temp: "cold" | "hot" }>,
    targetTemp: "cold" | "hot",
    color: string,
    glowColor: string,
    lineWidth: number
  ): void {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    let drawing = false;
    for (let i = 0; i < pts.length - 1; i++) {
      if (pts[i].temp === targetTemp) {
        if (!drawing) {
          ctx.moveTo(pts[i].x, pts[i].y);
          drawing = true;
        }
        ctx.lineTo(pts[i + 1].x, pts[i + 1].y);
      } else {
        drawing = false;
      }
    }
    ctx.stroke();
    ctx.restore();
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

      ctx.save();
      ctx.globalAlpha = Math.min(1, peel * 1.25);

      if (active) {
        ctx.beginPath();
        ctx.arc(x, y, 19 * pulse, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(248, 198, 72, 0.28)";
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(x, y, active ? 14 : 12.5, 0, Math.PI * 2);
      ctx.fillStyle = active ? "#f8c648" : "rgba(255, 248, 235, 0.94)";
      ctx.strokeStyle = "#182130";
      ctx.lineWidth = 2.2;
      ctx.shadowColor = "rgba(0, 0, 0, 0.42)";
      ctx.shadowBlur = 8;
      ctx.fill();
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.fillStyle = "#182130";
      ctx.font = "700 12px Outfit, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(hs.index + 1), x, y + 0.5);
      ctx.restore();
    }
  }
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function polylineLength(pts: Array<{ x: number; y: number }>): number {
  let len = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    len += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  }
  return Math.max(1, len);
}

function samplePolyline<T extends { x: number; y: number }>(pts: T[], dist: number): T {
  let acc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const seg = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    if (acc + seg >= dist && seg > 0) {
      const u = (dist - acc) / seg;
      return {
        ...pts[i],
        x: pts[i].x + (pts[i + 1].x - pts[i].x) * u,
        y: pts[i].y + (pts[i + 1].y - pts[i].y) * u
      };
    }
    acc += seg;
  }
  return pts[pts.length - 1];
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgba(c0: [number, number, number], c1: [number, number, number], t: number, alpha: number): string {
  const k = clamp(t, 0, 1);
  const r = Math.round(lerp(c0[0], c1[0], k));
  const g = Math.round(lerp(c0[1], c1[1], k));
  const b = Math.round(lerp(c0[2], c1[2], k));
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  size: number,
  color: string
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(size * 0.65, 0);
  ctx.lineTo(-size * 0.55, -size * 0.52);
  ctx.lineTo(-size * 0.25, 0);
  ctx.lineTo(-size * 0.55, size * 0.52);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}
