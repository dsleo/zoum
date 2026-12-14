import {
  drawSoftGlow,
  polylineLength,
  roundedRectPath,
  samplePolyline,
  strokeColoredPipe,
  strokePathGlow,
  type PortalRect
} from "./helpers.ts";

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

/* ========================================================================
   HERO ENGINE #1: RÉFRIGÉRATEUR (Thermal Loop + Compressor + Room Heat)
   ======================================================================== */
export function drawFridgeXRayInterior(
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
    const prog = (t * 0.45 * speed + i / 6) % 1;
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
    [0.44, 0.81, "cold"],
    [0.70, 0.81, "hot"],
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
    [0.64, 0.14, "cold"]
  ];

  const screenPts = loopPts.map(([nx, ny, temp]) => ({
    x: p.x + nx * p.w + mx,
    y: p.y + ny * p.h + my,
    temp
  }));

  // Draw glowing pipes (cold blue segment = Pin 1 / idx 0; hot coral segment = Pin 3 / idx 2)
  strokeColoredPipe(ctx, screenPts, "cold", "#5d99ff", "rgba(93, 153, 255, 0.55)", activeHotspot === 0 ? 7.5 : 5.5);
  strokeColoredPipe(ctx, screenPts, "hot", "#ff7a52", "rgba(255, 122, 82, 0.65)", activeHotspot === 2 ? 7.5 : 5.5);

  // 4. Foreground luminous refrigerant orbs flowing continuously around the full loop!
  const orbCount = 16;
  const totalLen = polylineLength(screenPts);
  for (let i = 0; i < orbCount; i++) {
    const dist = ((t * 0.22 * speed + i / orbCount) % 1) * totalLen;
    const sample = samplePolyline(screenPts, dist);
    const isHot = sample.temp === "hot";
    const r = isHot ? 4.4 + boost * 1.4 : 3.8 + boost * 1.0;
    const ox = sample.x + px * 0.25;
    const oy = sample.y + py * 0.25;

    drawSoftGlow(ctx, ox, oy, r * 2.6 + boost * 3.5, isHot ? "#ff7a52" : "#6ba3ff", 0.78);
    ctx.beginPath();
    ctx.arc(ox, oy, r, 0, Math.PI * 2);
    ctx.fillStyle = isHot ? "#ffd6a5" : "#cfe4ff";
    ctx.fill();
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
export function drawFridgeRearRoomHeat(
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
  ctx.lineCap = "round";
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
    strokePathGlow(ctx, "rgba(255, 122, 82, 1)", 6, alpha * 0.36);
    ctx.stroke();
  }
  ctx.restore();
}

/* ========================================================================
   HERO ENGINE #2: MICRO-ONDES (Magnetron Waves + Dancing H2O Dipoles)
   ======================================================================== */
export function drawMicrowaveXRayInterior(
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
    strokePathGlow(ctx, "rgba(248, 198, 72, 1)", 7, 0.28);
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
    const s = Math.max(0.75, Math.min(1.25, d.scale * (Math.min(p.w, p.h) / 210)));

    ctx.save();
    ctx.translate(dx + jitterX, dy + jitterY);
    ctx.rotate(wiggle);
    ctx.scale(s, s);

    // Oxygen atom (warm coral) with offscreen soft glow sprite
    drawSoftGlow(ctx, 0, 0, 12, "#ff7a52", 0.65);
    ctx.beginPath();
    ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
    ctx.fillStyle = boost > 0.2 ? "#ff6842" : "#ff8764";
    ctx.fill();

    // Two Hydrogen atoms (crisp white-blue V)
    ctx.fillStyle = "#e6f0ff";
    ctx.beginPath();
    ctx.arc(-6, -5.2, 3.1, 0, Math.PI * 2);
    ctx.arc(6, -5.2, 3.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
