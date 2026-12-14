export interface PortalRect {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
}

/**
 * Shared Atelier Pop-Up X-Ray palette tokens for recessed slate-indigo cavities,
 * warm cream blueprint accents, sunflower energy highlights, cobalt cool/flux tones,
 * copper thermal glows, and sage equilibrium indicators.
 */
export const ATELIER_XRAY_PALETTE = {
  cavityTopRgb: [23, 32, 48] as const,
  cavityBottomRgb: [34, 45, 65] as const,
  surroundRgb: [21, 26, 36] as const,
  shadowRgb: [8, 12, 20] as const,
  inkDark: "#182130",
  paperCream: "#fff8eb",
  paperCreamRgb: [255, 248, 235] as const,
  blueprintDotRgb: [255, 244, 218] as const,
  sunflower: "#f8c648",
  sunflowerLight: "#fff1b8",
  sunflowerRgb: [248, 198, 72] as const,
  cobalt: "#56a4ff",
  cobaltDeep: "#2c66c8",
  cobaltLight: "#a8d8ff",
  cobaltRgb: [86, 164, 255] as const,
  copper: "#e07a47",
  copperHot: "#ff6b3d",
  copperGlow: "#ff9b54",
  copperRgb: [224, 122, 71] as const,
  sage: "#4eb883",
  sageLight: "#9be5be",
  sageRgb: [78, 184, 131] as const,
  magnetNorth: "#e55643",
  magnetSouth: "#3c7be0",
  glassStroke: "rgba(214, 234, 255, 0.48)",
  metalStroke: "rgba(220, 232, 252, 0.45)",
  metalFill: "#3a465c"
} as const;

export function rgbaFromTuple(rgb: readonly [number, number, number], alpha: number): string {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

const GLOW_SPRITE_SIZE = 64;
const glowSpriteCache = new Map<string, HTMLCanvasElement>();

function parseRgb(color: string): [number, number, number] {
  const hex = color.trim();
  if (hex.startsWith("#")) {
    const raw = hex.slice(1);
    if (raw.length === 3) {
      const r = parseInt(raw[0] + raw[0], 16);
      const g = parseInt(raw[1] + raw[1], 16);
      const b = parseInt(raw[2] + raw[2], 16);
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
    } else if (raw.length >= 6) {
      const r = parseInt(raw.slice(0, 2), 16);
      const g = parseInt(raw.slice(2, 4), 16);
      const b = parseInt(raw.slice(4, 6), 16);
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
    }
  }
  const m = hex.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (m) {
    return [
      clamp(Math.round(Number(m[1])), 0, 255),
      clamp(Math.round(Number(m[2])), 0, 255),
      clamp(Math.round(Number(m[3])), 0, 255)
    ];
  }
  return [248, 198, 72];
}

function getGlowSprite(color: string): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const [r, g, b] = parseRgb(color);
  // Quantize to 16-step buckets so dynamic interpolated colors stay cache-bounded
  const qr = r & 0xf0;
  const qg = g & 0xf0;
  const qb = b & 0xf0;
  const key = `${qr},${qg},${qb}`;
  const cached = glowSpriteCache.get(key);
  if (cached) return cached;

  const sprite = document.createElement("canvas");
  sprite.width = GLOW_SPRITE_SIZE;
  sprite.height = GLOW_SPRITE_SIZE;
  const sctx = sprite.getContext("2d");
  if (!sctx) return null;

  const half = GLOW_SPRITE_SIZE * 0.5;
  const grad = sctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.92)`);
  grad.addColorStop(0.42, `rgba(${r}, ${g}, ${b}, 0.36)`);
  grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, GLOW_SPRITE_SIZE, GLOW_SPRITE_SIZE);

  glowSpriteCache.set(key, sprite);
  return sprite;
}

/**
 * Draw a GPU-friendly soft radial glow halo without triggering iOS Safari shadowBlur stalls.
 * Uses a tiny cached 64×64 offscreen sprite in browsers and falls back to a lightweight arc in headless environments.
 */
export function drawSoftGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  alpha = 0.85
): void {
  if (radius <= 0.5 || alpha <= 0.01) return;
  const a = clamp(alpha, 0, 1);
  const sprite = getGlowSprite(color);
  if (sprite) {
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
    ctx.restore();
    return;
  }

  const [r, g, b] = parseRgb(color);
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${(a * 0.34).toFixed(3)})`;
  ctx.fill();
  ctx.restore();
}

/** Alias for `drawSoftGlow` emphasizing the cached offscreen glow sprite (zero shadowBlur). */
export const drawGlowSprite = drawSoftGlow;

/**
 * Stroke a glowing halo around the current path using a wider translucent pass (zero shadowBlur).
 * Preserves the current path so the caller can immediately follow with the crisp foreground stroke.
 */
export function strokePathGlow(
  ctx: CanvasRenderingContext2D,
  glowColor: string,
  extraWidth: number,
  alpha = 0.32
): void {
  const [r, g, b] = parseRgb(glowColor);
  const prevStroke = ctx.strokeStyle;
  const prevWidth = ctx.lineWidth;
  ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1).toFixed(3)})`;
  ctx.lineWidth = prevWidth + extraWidth;
  ctx.stroke();
  ctx.strokeStyle = prevStroke;
  ctx.lineWidth = prevWidth;
}

export function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  begin = true
): void {
  if (begin) {
    ctx.beginPath();
  }
  const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export function polylineLength(pts: Array<{ x: number; y: number }>): number {
  let len = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    len += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  }
  return Math.max(1, len);
}

export function samplePolyline<T extends { x: number; y: number }>(pts: T[], dist: number): T {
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

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpRgba(
  c0: [number, number, number],
  c1: [number, number, number],
  t: number,
  alpha: number
): string {
  const k = clamp(t, 0, 1);
  const r = Math.round(lerp(c0[0], c1[0], k));
  const g = Math.round(lerp(c0[1], c1[1], k));
  const b = Math.round(lerp(c0[2], c1[2], k));
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

export function drawArrowHead(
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

export function strokeColoredPipe(
  ctx: CanvasRenderingContext2D,
  pts: Array<{ x: number; y: number; temp: "cold" | "hot" }>,
  targetTemp: "cold" | "hot",
  color: string,
  glowColor: string,
  lineWidth: number
): void {
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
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
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  strokePathGlow(ctx, glowColor, 8, 0.34);
  ctx.stroke();
  ctx.restore();
}
