import type { NormalizedBox } from "../types.ts";

export type XRaySceneKind = "refrigerator" | "microwave" | "generic";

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
      if (state.kind === "refrigerator") {
        this.drawFridgeXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.activeHotspot);
      } else if (state.kind === "microwave") {
        this.drawMicrowaveXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.activeHotspot);
      } else {
        this.drawGenericXRayInterior(ctx, portal, t, boost, parallaxX, parallaxY, state.fallbackImg);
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
    const minW = kind === "refrigerator" ? 136 : 168;
    const minH = kind === "refrigerator" ? 210 : 148;
    const safeTop = 76;
    const safeBottom = H - 196;
    const maxW = W - 28;
    const maxH = Math.max(150, safeBottom - safeTop);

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
