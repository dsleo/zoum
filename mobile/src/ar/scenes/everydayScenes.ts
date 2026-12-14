import {
  ATELIER_XRAY_PALETTE,
  drawArrowHead,
  drawGlowSprite,
  lerp,
  lerpRgba,
  polylineLength,
  rgbaFromTuple,
  roundedRectPath,
  samplePolyline,
  strokePathGlow,
  type PortalRect
} from "./helpers.ts";

/* ========================================================================
   HERO ENGINE #10: CHARGEUR SANS FIL QI (Primary/Secondary Coils + Gentle Flux)
   ======================================================================== */
export function drawWirelessQiXRayInterior(
  ctx: CanvasRenderingContext2D,
  p: PortalRect,
  t: number,
  boost: number,
  px: number,
  py: number,
  activeHotspot: number
): void {
  const oscSpeed = 1 + boost * 1.45;
  const mx = px * 0.55;
  const my = py * 0.55;
  const cx = p.x + p.w * 0.5 + mx;
  const txY = p.y + p.h * 0.78 + my;
  const rxY = p.y + p.h * 0.34 + my;
  const pulse = 0.55 + 0.45 * Math.sin(t * 3.4 * oscSpeed);

  // Soft cool cobalt-gold coupling halo (no hot-stove red!)
  const fieldGlow = ctx.createRadialGradient(cx, lerp(txY, rxY, 0.5), 8, cx, lerp(txY, rxY, 0.5), p.w * 0.44);
  fieldGlow.addColorStop(0, rgbaFromTuple(ATELIER_XRAY_PALETTE.cobaltRgb, 0.24 + boost * 0.16));
  fieldGlow.addColorStop(0.55, rgbaFromTuple(ATELIER_XRAY_PALETTE.sunflowerRgb, 0.12 + boost * 0.1));
  fieldGlow.addColorStop(1, "rgba(86, 164, 255, 0)");
  ctx.fillStyle = fieldGlow;
  ctx.fillRect(p.x, p.y, p.w, p.h);

  // 1. Oscillating closed cobalt/gold magnetic coupling loops (Pin 2 / idx 1)
  const loopRings = [
    { innerDx: 0.04, outerDx: 0.21, topY: 0.29, botY: 0.85 },
    { innerDx: 0.075, outerDx: 0.32, topY: 0.25, botY: 0.88 },
    { innerDx: 0.11, outerDx: 0.41, topY: 0.22, botY: 0.90 }
  ];

  const sampleLoop = (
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
    const sc = Math.sign(c) * Math.pow(Math.abs(c), 0.82);
    const ss = Math.sign(s) * Math.pow(Math.abs(s), 0.82);
    return { x: midX - sc * halfW, y: midY - ss * halfH };
  };

  ctx.save();
  for (const side of [-1, 1]) {
    for (let rIdx = 0; rIdx < loopRings.length; rIdx++) {
      const ring = loopRings[rIdx];
      ctx.beginPath();
      const steps = 36;
      for (let s = 0; s <= steps; s++) {
        const pt = sampleLoop(side, ring, s / steps);
        if (s === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.closePath();

      const alpha = (0.36 + pulse * 0.36 + boost * 0.14) * (rIdx === 1 ? 1 : 0.82);
      const loopColor =
        activeHotspot === 1
          ? ATELIER_XRAY_PALETTE.sunflower
          : rIdx === 1
            ? ATELIER_XRAY_PALETTE.sunflower
            : ATELIER_XRAY_PALETTE.cobalt;
      ctx.strokeStyle =
        activeHotspot === 1
          ? rgbaFromTuple(ATELIER_XRAY_PALETTE.sunflowerRgb, Math.min(0.98, alpha + 0.22))
          : rIdx === 1
            ? rgbaFromTuple(ATELIER_XRAY_PALETTE.sunflowerRgb, alpha)
            : rgbaFromTuple(ATELIER_XRAY_PALETTE.cobaltRgb, alpha);
      ctx.lineWidth = (activeHotspot === 1 ? 3.1 : 2.0) + boost * 0.55;
      strokePathGlow(ctx, loopColor, (activeHotspot === 1 ? 6 : 4) + boost * 2, alpha * 0.32);
      ctx.stroke();

      for (let m = 0; m < 3; m++) {
        const u = (t * 0.36 * oscSpeed + m / 3 + rIdx * 0.17) % 1;
        const curr = sampleLoop(side, ring, u);
        const next = sampleLoop(side, ring, (u + 0.025) % 1);
        const heading = Math.atan2(next.y - curr.y, next.x - curr.x);
        if (m === 0) {
          drawArrowHead(ctx, curr.x + px * 0.14, curr.y + py * 0.14, heading, 5.8, ATELIER_XRAY_PALETTE.cobaltLight);
        } else {
          const bx = curr.x + px * 0.16;
          const by = curr.y + py * 0.16;
          drawGlowSprite(ctx, bx, by, 7.5 + boost * 2, loopColor, 0.6);
          ctx.beginPath();
          ctx.arc(bx, by, 2.5 + boost * 0.7, 0, Math.PI * 2);
          ctx.fillStyle = ATELIER_XRAY_PALETTE.paperCream;
          ctx.fill();
        }
      }
    }
  }
  ctx.restore();

  // 2. Bottom Charger Pad + Primary Copper Coil (Pin 1 / idx 0)
  const padW = p.w * 0.62;
  const padH = Math.max(24, p.h * 0.14);
  ctx.save();
  roundedRectPath(ctx, cx - padW * 0.5, txY - padH * 0.5, padW, padH, 10);
  ctx.fillStyle = "rgba(44, 58, 82, 0.92)";
  ctx.strokeStyle = activeHotspot === 0 ? ATELIER_XRAY_PALETTE.sunflower : ATELIER_XRAY_PALETTE.metalStroke;
  ctx.lineWidth = activeHotspot === 0 ? 2.8 : 1.7;
  ctx.fill();
  ctx.stroke();

  const turns = 6;
  const stepX = (padW * 0.74) / (turns - 1);
  for (let i = 0; i < turns; i++) {
    const x = cx - padW * 0.37 + i * stepX;
    const wave = 0.5 + 0.5 * Math.sin(t * 6.2 * oscSpeed - i * 0.65);
    drawGlowSprite(ctx, x, txY, (activeHotspot === 0 ? 13 : 9) + boost * 3, ATELIER_XRAY_PALETTE.sunflower, 0.34 + wave * 0.26);
    roundedRectPath(ctx, x - 3.2, txY - padH * 0.38, 6.4, padH * 0.76, 3.2);
    ctx.fillStyle = lerpRgba([206, 126, 74], [248, 206, 98], wave * (0.5 + boost * 0.5), 0.96);
    ctx.fill();
  }
  ctx.restore();

  // 3. Top Phone Cutaway + Secondary Coil + Filling Battery Bars (Pin 3 / idx 2)
  const phoneW = p.w * 0.66;
  const phoneH = Math.max(46, p.h * 0.25);
  const phoneTop = p.y + p.h * 0.13 + my;
  ctx.save();
  roundedRectPath(ctx, cx - phoneW * 0.5, phoneTop, phoneW, phoneH, 12);
  ctx.fillStyle = "rgba(32, 44, 64, 0.92)";
  ctx.strokeStyle = activeHotspot === 2 ? ATELIER_XRAY_PALETTE.sunflower : ATELIER_XRAY_PALETTE.glassStroke;
  ctx.lineWidth = activeHotspot === 2 ? 2.8 : 1.8;
  ctx.fill();
  strokePathGlow(ctx, ATELIER_XRAY_PALETTE.sage, activeHotspot === 2 ? 7 : 4, 0.28 + boost * 0.14);
  ctx.stroke();

  // Secondary copper receiver coil at bottom of phone
  const rxCoilW = phoneW * 0.52;
  ctx.beginPath();
  ctx.ellipse(cx, rxY, rxCoilW * 0.5, 6.5, 0, 0, Math.PI * 2);
  ctx.strokeStyle = lerpRgba([214, 134, 78], [248, 212, 108], pulse, 0.92);
  ctx.lineWidth = 3.2;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(cx, rxY, rxCoilW * 0.34, 4.0, 0, 0, Math.PI * 2);
  ctx.strokeStyle = rgbaFromTuple(ATELIER_XRAY_PALETTE.cobaltRgb, 0.75);
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Gentle charging battery bars above the receiver coil
  const batW = phoneW * 0.44;
  const batH = Math.max(16, phoneH * 0.34);
  const batX = cx - batW * 0.5;
  const batY = phoneTop + phoneH * 0.18;
  roundedRectPath(ctx, batX, batY, batW, batH, 5);
  ctx.fillStyle = "rgba(18, 26, 40, 0.85)";
  ctx.strokeStyle = ATELIER_XRAY_PALETTE.sageLight;
  ctx.lineWidth = 1.6;
  ctx.fill();
  ctx.stroke();
  // Battery terminal nub
  roundedRectPath(ctx, batX + batW + 1, batY + batH * 0.28, 4, batH * 0.44, 2);
  ctx.fillStyle = ATELIER_XRAY_PALETTE.sageLight;
  ctx.fill();

  const chargePhase = (t * (0.28 + boost * 0.52)) % 1;
  const totalBars = 4;
  const litBars = Math.max(1, Math.min(totalBars, Math.ceil(chargePhase * totalBars + boost * 0.6)));
  const barGap = 3.5;
  const innerW = batW - 8;
  const barW = (innerW - barGap * (totalBars - 1)) / totalBars;
  for (let b = 0; b < litBars; b++) {
    const bx = batX + 4 + b * (barW + barGap);
    drawGlowSprite(ctx, bx + barW * 0.5, batY + batH * 0.5, 10, ATELIER_XRAY_PALETTE.sage, 0.45);
    roundedRectPath(ctx, bx, batY + 3.5, barW, batH - 7, 2.2);
    ctx.fillStyle = b === litBars - 1 ? ATELIER_XRAY_PALETTE.sageLight : ATELIER_XRAY_PALETTE.sage;
    ctx.fill();
  }
  ctx.restore();
}

/* ========================================================================
   HERO ENGINE #11: PAILLE / PRESSION ATMOSPHÉRIQUE (Air Pushing Liquid Up)
   ======================================================================== */
export function drawStrawPressureXRayInterior(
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
  const speed = 1 + boost * 1.1;

  const glassL = p.x + p.w * 0.14 + mx;
  const glassR = p.x + p.w * 0.86 + mx;
  const glassTop = p.y + p.h * 0.34 + my;
  const glassBot = p.y + p.h * 0.89 + my;
  const surfY = p.y + p.h * 0.58 + my;

  const strawCx = p.x + p.w * 0.52 + mx;
  const strawW = Math.max(16, p.w * 0.11);
  const strawTop = p.y + p.h * 0.10 + my;
  const strawBot = p.y + p.h * 0.82 + my;
  const colTop = lerp(p.y + p.h * 0.40, p.y + p.h * 0.18, 0.25 + boost * 0.75) + my;

  // 1. Liquid pool inside the glass
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(glassL + 3, surfY);
  for (let s = 0; s <= 24; s++) {
    const u = s / 24;
    const wx = lerp(glassL + 3, glassR - 3, u);
    const wy = surfY + Math.sin(u * Math.PI * 4 + t * 2.8) * 1.6;
    ctx.lineTo(wx, wy);
  }
  ctx.lineTo(glassR - 3, glassBot - 12);
  ctx.quadraticCurveTo(glassR - 3, glassBot - 2, glassR - 14, glassBot - 2);
  ctx.lineTo(glassL + 14, glassBot - 2);
  ctx.quadraticCurveTo(glassL + 3, glassBot - 2, glassL + 3, glassBot - 12);
  ctx.closePath();

  const liqGrad = ctx.createLinearGradient(p.x, surfY, p.x, glassBot);
  liqGrad.addColorStop(0, "rgba(86, 174, 255, 0.42)");
  liqGrad.addColorStop(1, "rgba(38, 92, 184, 0.52)");
  ctx.fillStyle = liqGrad;
  ctx.fill();
  ctx.strokeStyle = "rgba(182, 228, 255, 0.72)";
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Glass outline
  ctx.beginPath();
  ctx.moveTo(glassL, glassTop);
  ctx.lineTo(glassL, glassBot - 12);
  ctx.quadraticCurveTo(glassL, glassBot, glassL + 14, glassBot);
  ctx.lineTo(glassR - 14, glassBot);
  ctx.quadraticCurveTo(glassR, glassBot, glassR, glassBot - 12);
  ctx.lineTo(glassR, glassTop);
  ctx.strokeStyle = ATELIER_XRAY_PALETTE.glassStroke;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.restore();

  // 2. Atmospheric air molecules pressing DOWN onto the liquid surface (Pin 1 / idx 0)
  ctx.save();
  const pressLanes = [0.22, 0.34, 0.70, 0.80];
  for (let i = 0; i < pressLanes.length; i++) {
    const lx = p.x + p.w * pressLanes[i] + mx;
    const topY = p.y + p.h * 0.25 + my;
    const botY = surfY - 6;

    ctx.beginPath();
    ctx.moveTo(lx, topY);
    ctx.lineTo(lx, botY);
    ctx.strokeStyle =
      activeHotspot === 0
        ? ATELIER_XRAY_PALETTE.sunflower
        : rgbaFromTuple(ATELIER_XRAY_PALETTE.paperCreamRgb, 0.62);
    ctx.lineWidth = (activeHotspot === 0 ? 2.8 : 1.9) + boost * 0.5;
    if (activeHotspot === 0) strokePathGlow(ctx, ATELIER_XRAY_PALETTE.sunflower, 6, 0.34);
    ctx.stroke();

    drawArrowHead(
      ctx,
      lx,
      botY - 1,
      Math.PI * 0.5,
      6.4 + boost * 1.2,
      activeHotspot === 0 ? ATELIER_XRAY_PALETTE.sunflowerLight : ATELIER_XRAY_PALETTE.paperCream
    );

    // Bouncing atmospheric molecules pressing down
    for (let m = 0; m < 2; m++) {
      const prog = (t * 0.72 * speed + i * 0.23 + m * 0.5) % 1;
      const myDot = lerp(topY, botY - 4, prog);
      const mxDot = lx + Math.sin(t * 5 + i * 2 + m) * 5;
      drawGlowSprite(ctx, mxDot, myDot, 7, ATELIER_XRAY_PALETTE.sunflower, 0.42);
      ctx.beginPath();
      ctx.arc(mxDot, myDot, 2.7, 0, Math.PI * 2);
      ctx.fillStyle = ATELIER_XRAY_PALETTE.paperCream;
      ctx.fill();
    }
  }
  ctx.restore();

  // 3. Translucent Straw + Lower-Pressure Suction Zone (Pin 2 / idx 1) + Rising Liquid Column (Pin 3 / idx 2)
  ctx.save();
  // Straw cavity background
  roundedRectPath(ctx, strawCx - strawW * 0.5, strawTop, strawW, strawBot - strawTop, 5);
  ctx.fillStyle = "rgba(18, 28, 44, 0.72)";
  ctx.fill();

  // Subtle upward suction chevrons in low-pressure upper straw (Pin 2 / idx 1)
  const lowPColor = activeHotspot === 1 ? ATELIER_XRAY_PALETTE.sunflower : ATELIER_XRAY_PALETTE.cobaltLight;
  for (let s = 0; s < 3; s++) {
    const prog = (t * 0.9 * speed + s / 3) % 1;
    const sy = lerp(colTop - 6, strawTop + 8, prog);
    if (sy > strawTop + 4 && sy < colTop - 4) {
      const a = Math.sin(prog * Math.PI) * (activeHotspot === 1 ? 0.95 : 0.65);
      ctx.strokeStyle = lowPColor;
      ctx.globalAlpha = a;
      ctx.lineWidth = activeHotspot === 1 ? 2.4 : 1.7;
      ctx.beginPath();
      ctx.moveTo(strawCx - strawW * 0.28, sy + 4);
      ctx.lineTo(strawCx, sy - 2);
      ctx.lineTo(strawCx + strawW * 0.28, sy + 4);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;

  // Rising blue liquid column inside straw (Pin 3 / idx 2)
  const colGrad = ctx.createLinearGradient(strawCx, strawBot, strawCx, colTop);
  colGrad.addColorStop(0, "rgba(44, 102, 200, 0.92)");
  colGrad.addColorStop(1, "rgba(116, 200, 255, 0.95)");
  ctx.fillStyle = colGrad;
  ctx.fillRect(strawCx - strawW * 0.5 + 2, colTop, strawW - 4, strawBot - colTop - 2);

  // Rising flow particles & upward arrows inside column
  for (let b = 0; b < 5; b++) {
    const prog = (t * 0.68 * speed + b / 5) % 1;
    const by = lerp(strawBot - 8, colTop + 8, prog);
    const bx = strawCx + Math.sin(prog * Math.PI * 2 + b) * (strawW * 0.16);
    drawGlowSprite(
      ctx,
      bx,
      by,
      activeHotspot === 2 ? 9 : 6.5,
      activeHotspot === 2 ? ATELIER_XRAY_PALETTE.sunflower : ATELIER_XRAY_PALETTE.cobaltLight,
      0.65
    );
    ctx.beginPath();
    ctx.arc(bx, by, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = ATELIER_XRAY_PALETTE.paperCream;
    ctx.fill();
  }
  drawArrowHead(
    ctx,
    strawCx,
    lerp(surfY, colTop, 0.55),
    -Math.PI * 0.5,
    7.2,
    activeHotspot === 2 ? ATELIER_XRAY_PALETTE.sunflowerLight : ATELIER_XRAY_PALETTE.paperCream
  );

  // Crisp straw walls
  ctx.beginPath();
  ctx.moveTo(strawCx - strawW * 0.5, strawTop);
  ctx.lineTo(strawCx - strawW * 0.5, strawBot);
  ctx.moveTo(strawCx + strawW * 0.5, strawTop);
  ctx.lineTo(strawCx + strawW * 0.5, strawBot);
  ctx.strokeStyle = activeHotspot === 2 ? ATELIER_XRAY_PALETTE.sunflower : ATELIER_XRAY_PALETTE.paperCream;
  ctx.lineWidth = 2.6;
  ctx.lineCap = "round";
  ctx.stroke();

  // Meniscus sparkle at top of rising liquid column
  drawGlowSprite(ctx, strawCx, colTop, 11, ATELIER_XRAY_PALETTE.cobaltLight, 0.65);
  ctx.restore();
}

/* ========================================================================
   HERO ENGINE #12: BALLON / PRESSION DE L’AIR (Bouncing Gas Particles)
   ======================================================================== */
export function drawBalloonPressureXRayInterior(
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
  const speed = 1 + boost * 1.45;
  const cx = p.x + p.w * 0.5 + mx;
  const cy = p.y + p.h * 0.49 + my;
  const breathe = 1 + boost * 0.1 + Math.sin(t * 2.6) * 0.015;
  const rx = p.w * 0.34 * breathe;
  const ry = p.h * 0.34 * breathe;

  // 1. Subtle atmospheric inward arrows pushing from outside (Pin 3 / idx 2)
  ctx.save();
  const outerAngles = [-2.5, -0.65, 0.65, 2.5];
  for (const ang of outerAngles) {
    const ex = cx + Math.cos(ang) * (rx + 18);
    const ey = cy + Math.sin(ang) * (ry + 18);
    const tipX = cx + Math.cos(ang) * (rx + 5);
    const tipY = cy + Math.sin(ang) * (ry + 5);
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(tipX, tipY);
    ctx.strokeStyle =
      activeHotspot === 2
        ? ATELIER_XRAY_PALETTE.sunflower
        : rgbaFromTuple(ATELIER_XRAY_PALETTE.cobaltRgb, 0.65);
    ctx.lineWidth = activeHotspot === 2 ? 2.6 : 1.8;
    ctx.stroke();
    drawArrowHead(
      ctx,
      tipX,
      tipY,
      ang + Math.PI,
      5.6,
      activeHotspot === 2 ? ATELIER_XRAY_PALETTE.sunflowerLight : ATELIER_XRAY_PALETTE.cobaltLight
    );
  }
  ctx.restore();

  // 2. Elastic Balloon / Chamber Shell
  ctx.save();
  const innerGrad = ctx.createRadialGradient(cx - rx * 0.25, cy - ry * 0.25, 6, cx, cy, Math.max(rx, ry));
  innerGrad.addColorStop(0, lerpRgba([86, 164, 255], [248, 198, 72], boost * 0.55, 0.28));
  innerGrad.addColorStop(1, lerpRgba([38, 78, 146], [224, 122, 71], boost * 0.45, 0.36));
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = innerGrad;
  ctx.fill();

  const wallStroke =
    activeHotspot === 1
      ? ATELIER_XRAY_PALETTE.sunflower
      : lerpRgba([224, 122, 71], [255, 166, 92], boost, 0.92);
  ctx.strokeStyle = wallStroke;
  ctx.lineWidth = (activeHotspot === 1 ? 4.2 : 3.2) + boost * 0.8;
  strokePathGlow(ctx, wallStroke, activeHotspot === 1 ? 9 : 5, 0.32 + boost * 0.16);
  ctx.stroke();

  // Balloon knot at bottom
  ctx.beginPath();
  ctx.moveTo(cx - 6, cy + ry + 6);
  ctx.lineTo(cx, cy + ry - 1);
  ctx.lineTo(cx + 6, cy + ry + 6);
  ctx.closePath();
  ctx.fillStyle = ATELIER_XRAY_PALETTE.copper;
  ctx.fill();
  ctx.restore();

  // 3. Radial outward pressure arrows along inner wall (Pin 2 / idx 1)
  ctx.save();
  const arrowCount = 8;
  for (let a = 0; a < arrowCount; a++) {
    const ang = (a / arrowCount) * Math.PI * 2 + 0.2;
    const pulse = 0.65 + 0.35 * Math.sin(t * 4.5 * speed + a * 1.1);
    const startX = cx + Math.cos(ang) * (rx * 0.66);
    const startY = cy + Math.sin(ang) * (ry * 0.66);
    const endX = cx + Math.cos(ang) * (rx * (0.88 + pulse * 0.08));
    const endY = cy + Math.sin(ang) * (ry * (0.88 + pulse * 0.08));
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.strokeStyle =
      activeHotspot === 1
        ? ATELIER_XRAY_PALETTE.sunflowerLight
        : rgbaFromTuple(ATELIER_XRAY_PALETTE.sunflowerRgb, 0.55 + boost * 0.3);
    ctx.lineWidth = (activeHotspot === 1 ? 2.5 : 1.7) + boost * 0.5;
    ctx.stroke();
    drawArrowHead(
      ctx,
      endX,
      endY,
      ang,
      5.2 + boost * 1.1,
      activeHotspot === 1 ? ATELIER_XRAY_PALETTE.sunflowerLight : ATELIER_XRAY_PALETTE.sunflower
    );
  }
  ctx.restore();

  // 4. Energetic bouncing air particles inside (Pin 1 / idx 0) — count grows with boost!
  const particleCount = Math.round(14 + boost * 10);
  ctx.save();
  for (let i = 0; i < particleCount; i++) {
    const f1 = 1.3 + (i % 5) * 0.43;
    const f2 = 1.1 + ((i * 3) % 7) * 0.37;
    const ph1 = i * 1.71;
    const ph2 = i * 2.39;
    // Triangle-wave bounce inside [-1, 1] scaled into an ellipse
    const ux = Math.asin(Math.sin(t * f1 * speed + ph1)) * (2 / Math.PI);
    const uy = Math.asin(Math.sin(t * f2 * speed + ph2)) * (2 / Math.PI);
    const rNorm = Math.hypot(ux, uy);
    const clampScale = rNorm > 0.92 ? 0.92 / rNorm : 1;
    const nx = ux * clampScale;
    const ny = uy * clampScale;
    const bx = cx + nx * (rx - 7) + px * 0.14;
    const by = cy + ny * (ry - 7) + py * 0.14;

    const nearWall = Math.hypot(nx, ny) > 0.78;
    const col = nearWall
      ? ATELIER_XRAY_PALETTE.sunflower
      : i % 3 === 0
        ? ATELIER_XRAY_PALETTE.cobaltLight
        : ATELIER_XRAY_PALETTE.paperCream;

    if (nearWall || activeHotspot === 0) {
      drawGlowSprite(ctx, bx, by, nearWall ? 10 : 7, col, nearWall ? 0.75 : 0.45);
    }
    ctx.beginPath();
    ctx.arc(bx, by, activeHotspot === 0 ? 3.5 : 2.9, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
  }
  ctx.restore();
}

/* ========================================================================
   HERO ENGINE #13: AIMANT DROIT (N/S Dipole Field Loops + Compass Needles)
   ======================================================================== */
export function drawMagnetFieldXRayInterior(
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
  const speed = 1 + boost * 1.35;
  const cx = p.x + p.w * 0.5 + mx;
  const cy = p.y + p.h * 0.5 + my;

  const barW = p.w * 0.44;
  const barH = Math.max(26, p.h * 0.15);
  const poleOffset = barW * 0.44;
  const northX = cx - poleOffset;
  const southX = cx + poleOffset;

  // 1. Dipole magnetic field loops arching cleanly from North (left) to South (right) (Pin 2 / idx 1)
  const sampleDipoleLoop = (side: number, archH: number, archSpan: number, u: number) => {
    const ang = u * Math.PI; // 0 = North pole, PI = South pole
    const x = cx - Math.cos(ang) * archSpan;
    const y = cy + side * Math.pow(Math.sin(ang), 0.85) * archH;
    return { x, y };
  };

  ctx.save();
  const arches = [
    { h: p.h * 0.18, span: poleOffset * 1.05 },
    { h: p.h * 0.30, span: poleOffset * 1.34 },
    { h: p.h * 0.41, span: poleOffset * 1.62 }
  ];

  for (const side of [-1, 1]) {
    for (let aIdx = 0; aIdx < arches.length; aIdx++) {
      const arch = arches[aIdx];
      ctx.beginPath();
      const steps = 32;
      for (let s = 0; s <= steps; s++) {
        const pt = sampleDipoleLoop(side, arch.h, arch.span, s / steps);
        if (s === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      const alpha = (0.42 + boost * 0.32) * (aIdx === 1 ? 1 : 0.8);
      ctx.strokeStyle =
        activeHotspot === 1
          ? rgbaFromTuple(ATELIER_XRAY_PALETTE.sunflowerRgb, Math.min(0.98, alpha + 0.25))
          : rgbaFromTuple(ATELIER_XRAY_PALETTE.cobaltRgb, alpha);
      ctx.lineWidth = (activeHotspot === 1 ? 3.0 : 1.9) + boost * 0.6;
      strokePathGlow(
        ctx,
        activeHotspot === 1 ? ATELIER_XRAY_PALETTE.sunflower : ATELIER_XRAY_PALETTE.cobalt,
        activeHotspot === 1 ? 6 : 4,
        alpha * 0.34
      );
      ctx.stroke();

      // Animated flux arrowheads & beads moving N -> S
      for (let m = 0; m < 2; m++) {
        const u = (t * 0.34 * speed + m * 0.5 + aIdx * 0.18) % 1;
        const curr = sampleDipoleLoop(side, arch.h, arch.span, u);
        const next = sampleDipoleLoop(side, arch.h, arch.span, Math.min(1, u + 0.03));
        const ang = Math.atan2(next.y - curr.y, next.x - curr.x);
        if (m === 0) {
          drawArrowHead(ctx, curr.x, curr.y, ang, 5.8, ATELIER_XRAY_PALETTE.sunflowerLight);
        } else {
          drawGlowSprite(ctx, curr.x, curr.y, 7.5 + boost * 2, ATELIER_XRAY_PALETTE.sunflower, 0.65);
          ctx.beginPath();
          ctx.arc(curr.x, curr.y, 2.5, 0, Math.PI * 2);
          ctx.fillStyle = ATELIER_XRAY_PALETTE.paperCream;
          ctx.fill();
        }
      }
    }
  }
  ctx.restore();

  // 2. Tiny Atelier Compass Needles aligned mathematically to dipole B-field (Pin 3 / idx 2)
  const compassCoords: Array<[number, number]> = [
    [0.18, 0.28],
    [0.82, 0.28],
    [0.16, 0.72],
    [0.80, 0.74],
    [0.50, 0.85],
    [0.50, 0.15]
  ];
  ctx.save();
  for (let i = 0; i < compassCoords.length; i++) {
    const [cnx, cny] = compassCoords[i];
    const kx = p.x + cnx * p.w + mx + px * 0.12;
    const ky = p.y + cny * p.h + my + py * 0.12;
    // Exact 2D dipole field vector from +pole at North and -pole at South
    const dnx = kx - northX;
    const dny = ky - cy;
    const rn3 = Math.pow(Math.max(400, dnx * dnx + dny * dny), 1.5);
    const dsx = kx - southX;
    const dsy = ky - cy;
    const rs3 = Math.pow(Math.max(400, dsx * dsx + dsy * dsy), 1.5);
    const bx = dnx / rn3 - dsx / rs3;
    const by = dny / rn3 - dsy / rs3;
    const fieldAngle = Math.atan2(by, bx) + Math.sin(t * 5 + i) * 0.05 * (0.4 + boost);

    ctx.save();
    ctx.translate(kx, ky);
    const cr = activeHotspot === 2 ? 11.5 : 9.5;
    if (activeHotspot === 2) {
      drawGlowSprite(ctx, 0, 0, 18, ATELIER_XRAY_PALETTE.sunflower, 0.55);
    }
    ctx.beginPath();
    ctx.arc(0, 0, cr, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(24, 33, 48, 0.88)";
    ctx.strokeStyle = activeHotspot === 2 ? ATELIER_XRAY_PALETTE.sunflower : "rgba(255, 248, 235, 0.55)";
    ctx.lineWidth = activeHotspot === 2 ? 2.1 : 1.4;
    ctx.fill();
    ctx.stroke();

    ctx.rotate(fieldAngle);
    // Red North-pointing tip
    ctx.beginPath();
    ctx.moveTo(cr * 0.72, 0);
    ctx.lineTo(0, -2.6);
    ctx.lineTo(0, 2.6);
    ctx.closePath();
    ctx.fillStyle = ATELIER_XRAY_PALETTE.magnetNorth;
    ctx.fill();
    // Cream South tail
    ctx.beginPath();
    ctx.moveTo(-cr * 0.72, 0);
    ctx.lineTo(0, -2.6);
    ctx.lineTo(0, 2.6);
    ctx.closePath();
    ctx.fillStyle = ATELIER_XRAY_PALETTE.paperCream;
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // 3. Center Bar Magnet (N terracotta-red / S cobalt-blue) (Pin 1 / idx 0)
  ctx.save();
  const bx = cx - barW * 0.5;
  const by = cy - barH * 0.5;
  if (activeHotspot === 0 || boost > 0.1) {
    drawGlowSprite(ctx, northX, cy, 24 + boost * 10, ATELIER_XRAY_PALETTE.magnetNorth, 0.35 + boost * 0.25);
    drawGlowSprite(ctx, southX, cy, 24 + boost * 10, ATELIER_XRAY_PALETTE.magnetSouth, 0.35 + boost * 0.25);
  }
  // North half
  roundedRectPath(ctx, bx, by, barW * 0.52, barH, 8);
  ctx.fillStyle = ATELIER_XRAY_PALETTE.magnetNorth;
  ctx.fill();
  // South half
  roundedRectPath(ctx, cx - 2, by, barW * 0.52, barH, 8);
  ctx.fillStyle = ATELIER_XRAY_PALETTE.magnetSouth;
  ctx.fill();
  // Crisp outer magnet frame
  roundedRectPath(ctx, bx, by, barW, barH, 8);
  ctx.strokeStyle = activeHotspot === 0 ? ATELIER_XRAY_PALETTE.sunflower : ATELIER_XRAY_PALETTE.paperCream;
  ctx.lineWidth = activeHotspot === 0 ? 3.0 : 1.8;
  ctx.stroke();

  // N & S pole labels
  ctx.fillStyle = ATELIER_XRAY_PALETTE.paperCream;
  ctx.font = "800 13px Outfit, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("N", cx - barW * 0.25, cy + 0.5);
  ctx.fillText("S", cx + barW * 0.25, cy + 0.5);
  ctx.restore();
}

/* ========================================================================
   HERO ENGINE #14: SIPHON D’ÉVIER (U-Bend P-Trap Water Seal Blocking Odors)
   ======================================================================== */
export function drawSinkSiphonXRayInterior(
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
  const flowSpeed = 1 + boost * 1.9;

  // Polyline centerline of the sink drain -> U-bend P-trap -> horizontal sewer pipe
  const pipePts: Array<{ x: number; y: number }> = [
    { x: p.x + p.w * 0.26 + mx, y: p.y + p.h * 0.22 + my },
    { x: p.x + p.w * 0.26 + mx, y: p.y + p.h * 0.66 + my },
    { x: p.x + p.w * 0.30 + mx, y: p.y + p.h * 0.77 + my },
    { x: p.x + p.w * 0.42 + mx, y: p.y + p.h * 0.81 + my },
    { x: p.x + p.w * 0.54 + mx, y: p.y + p.h * 0.77 + my },
    { x: p.x + p.w * 0.58 + mx, y: p.y + p.h * 0.64 + my },
    { x: p.x + p.w * 0.58 + mx, y: p.y + p.h * 0.47 + my },
    { x: p.x + p.w * 0.65 + mx, y: p.y + p.h * 0.41 + my },
    { x: p.x + p.w * 0.88 + mx, y: p.y + p.h * 0.41 + my }
  ];

  const pipeW = Math.max(20, Math.min(p.w, p.h) * 0.14);

  // 1. Cutaway Sink Basin at Top-Left (Pin 1 / idx 0)
  const sinkL = p.x + p.w * 0.10 + mx;
  const sinkR = p.x + p.w * 0.44 + mx;
  const sinkTop = p.y + p.h * 0.14 + my;
  const sinkBot = p.y + p.h * 0.26 + my;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(sinkL, sinkTop);
  ctx.quadraticCurveTo(sinkL + 8, sinkBot, p.x + p.w * 0.22 + mx, sinkBot);
  ctx.lineTo(p.x + p.w * 0.30 + mx, sinkBot);
  ctx.quadraticCurveTo(sinkR - 8, sinkBot, sinkR, sinkTop);
  ctx.strokeStyle = activeHotspot === 0 ? ATELIER_XRAY_PALETTE.sunflower : ATELIER_XRAY_PALETTE.paperCream;
  ctx.lineWidth = activeHotspot === 0 ? 3.2 : 2.4;
  ctx.lineCap = "round";
  ctx.stroke();

  // Draining water pool inside sink basin
  ctx.beginPath();
  ctx.moveTo(sinkL + 8, sinkTop + 6);
  ctx.lineTo(sinkR - 8, sinkTop + 6);
  ctx.quadraticCurveTo(sinkR - 12, sinkBot - 2, p.x + p.w * 0.26 + mx, sinkBot - 1);
  ctx.quadraticCurveTo(sinkL + 12, sinkBot - 2, sinkL + 8, sinkTop + 6);
  ctx.fillStyle = "rgba(86, 174, 255, 0.42)";
  ctx.fill();
  ctx.restore();

  // 2. Outer translucent U-bend P-trap pipe casing
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  pipePts.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
  ctx.strokeStyle = "rgba(214, 234, 255, 0.32)";
  ctx.lineWidth = pipeW + 6;
  ctx.stroke();

  ctx.strokeStyle = "rgba(18, 26, 40, 0.85)";
  ctx.lineWidth = pipeW;
  ctx.stroke();

  // 3. Permanent Water Seal filling the U-bend curve (Pin 2 / idx 1)
  const sealPts = pipePts.slice(1, 7);
  ctx.beginPath();
  sealPts.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
  ctx.strokeStyle = activeHotspot === 1 ? "#68c2ff" : "#3a8ee6";
  ctx.lineWidth = pipeW - 4;
  strokePathGlow(
    ctx,
    activeHotspot === 1 ? ATELIER_XRAY_PALETTE.sunflower : ATELIER_XRAY_PALETTE.cobalt,
    activeHotspot === 1 ? 8 : 4,
    0.35
  );
  ctx.stroke();

  // Flowing water droplets gliding smoothly along the full P-trap path
  const totalLen = polylineLength(pipePts);
  const dropCount = Math.round(9 + boost * 6);
  for (let d = 0; d < dropCount; d++) {
    const dist = ((t * 58 * flowSpeed + (d / dropCount) * totalLen) % totalLen);
    const pos = samplePolyline(pipePts, dist);
    const next = samplePolyline(pipePts, Math.min(totalLen, dist + 6));
    const dx = pos.x + px * 0.1;
    const dy = pos.y + py * 0.1;
    drawGlowSprite(ctx, dx, dy, 6.5 + boost * 2, ATELIER_XRAY_PALETTE.cobaltLight, 0.55);
    ctx.beginPath();
    ctx.arc(dx, dy, 2.7 + boost * 0.6, 0, Math.PI * 2);
    ctx.fillStyle = ATELIER_XRAY_PALETTE.paperCream;
    ctx.fill();
    if (d % 3 === 0) {
      drawArrowHead(ctx, dx, dy, Math.atan2(next.y - pos.y, next.x - pos.x), 5.2, ATELIER_XRAY_PALETTE.cobaltLight);
    }
  }
  ctx.restore();

  // 4. Faint Sewer Odor Wisps blocked on the right side of the water seal (Pin 3 / idx 2)
  ctx.save();
  const blockX = p.x + p.w * 0.64 + mx;
  const sewerY = p.y + p.h * 0.41 + my;
  const sewerR = p.x + p.w * 0.89 + mx;

  for (let w = 0; w < 3; w++) {
    const prog = (t * 0.42 + w / 3) % 1;
    // Wisp drifts left toward water seal, then curls back blocked!
    const bounce = prog < 0.65 ? prog / 0.65 : 1 - (prog - 0.65) / 0.35;
    const wx = lerp(sewerR, blockX + 10, bounce);
    const wy = sewerY + (w - 1) * 5 + Math.sin(t * 4.5 + w * 2.1) * 3.2;
    const a = Math.sin(prog * Math.PI) * (activeHotspot === 2 ? 0.92 : 0.68);
    drawGlowSprite(ctx, wx, wy, 9, ATELIER_XRAY_PALETTE.sage, a * 0.65);
    ctx.beginPath();
    ctx.arc(wx, wy, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = rgbaFromTuple(ATELIER_XRAY_PALETTE.sageRgb, a);
    ctx.fill();
  }

  // Crisp glowing barrier arc at the water seal boundary
  ctx.beginPath();
  ctx.arc(blockX - 4, sewerY, pipeW * 0.42, -Math.PI * 0.45, Math.PI * 0.45);
  ctx.strokeStyle = activeHotspot === 2 ? ATELIER_XRAY_PALETTE.sunflower : ATELIER_XRAY_PALETTE.sunflowerLight;
  ctx.lineWidth = activeHotspot === 2 ? 3.2 : 2.2;
  strokePathGlow(ctx, ATELIER_XRAY_PALETTE.sunflower, 5, 0.38);
  ctx.stroke();
  ctx.restore();
}

/* ========================================================================
   HERO ENGINE #15: SÈCHE-CHEVEUX (Spinning Fan + Glowing Joule Coil + Jet)
   ======================================================================== */
export function drawHairDryerFlowXRayInterior(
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
  const spinSpeed = 1 + boost * 1.9;
  const cy = p.y + p.h * 0.48 + my;

  const barrelL = p.x + p.w * 0.12 + mx;
  const barrelMid = p.x + p.w * 0.64 + mx;
  const nozzleR = p.x + p.w * 0.78 + mx;
  const halfH = Math.max(28, p.h * 0.21);
  const nozzleHalfH = halfH * 0.62;

  // 1. Cutaway Hair Dryer Barrel & Handle Silhouette
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(barrelL + 12, cy - halfH);
  ctx.lineTo(barrelMid, cy - halfH);
  ctx.lineTo(nozzleR, cy - nozzleHalfH);
  ctx.lineTo(nozzleR, cy + nozzleHalfH);
  ctx.lineTo(barrelMid, cy + halfH);
  ctx.lineTo(barrelL + 12, cy + halfH);
  ctx.quadraticCurveTo(barrelL, cy + halfH, barrelL, cy + halfH - 12);
  ctx.lineTo(barrelL, cy - halfH + 12);
  ctx.quadraticCurveTo(barrelL, cy - halfH, barrelL + 12, cy - halfH);
  ctx.closePath();

  const bodyGrad = ctx.createLinearGradient(barrelL, cy, nozzleR, cy);
  bodyGrad.addColorStop(0, "rgba(42, 62, 96, 0.52)");
  bodyGrad.addColorStop(0.55, lerpRgba([72, 54, 58], [148, 64, 42], 0.4 + boost * 0.6, 0.55));
  bodyGrad.addColorStop(1, lerpRgba([112, 62, 46], [196, 82, 42], 0.4 + boost * 0.6, 0.52));
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.strokeStyle = ATELIER_XRAY_PALETTE.metalStroke;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Handle silhouette below barrel
  const handleX = p.x + p.w * 0.30 + mx;
  ctx.beginPath();
  ctx.moveTo(handleX - 10, cy + halfH);
  ctx.lineTo(handleX - 18, p.y + p.h * 0.88 + my);
  ctx.lineTo(handleX + 10, p.y + p.h * 0.88 + my);
  ctx.lineTo(handleX + 14, cy + halfH);
  ctx.fillStyle = "rgba(44, 56, 78, 0.55)";
  ctx.strokeStyle = ATELIER_XRAY_PALETTE.metalStroke;
  ctx.lineWidth = 1.8;
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // 2. Cool Blue Intake Streamlines + Spinning 5-Blade Fan Wheel (Pin 1 / idx 0)
  const fanX = p.x + p.w * 0.24 + mx;
  const fanR = halfH * 0.72;
  ctx.save();
  for (let lane = -1; lane <= 1; lane++) {
    const ly = cy + lane * (halfH * 0.48);
    const prog = (t * 0.9 * spinSpeed + (lane + 1) * 0.28) % 1;
    const ix = lerp(p.x + p.w * 0.03 + mx, fanX - 6, prog);
    drawGlowSprite(ctx, ix, ly, 7, ATELIER_XRAY_PALETTE.cobalt, 0.55);
    ctx.beginPath();
    ctx.moveTo(ix - 10, ly);
    ctx.lineTo(ix + 2, ly);
    ctx.strokeStyle = ATELIER_XRAY_PALETTE.cobaltLight;
    ctx.lineWidth = 2.1;
    ctx.lineCap = "round";
    ctx.stroke();
  }

  ctx.translate(fanX, cy);
  if (activeHotspot === 0) {
    drawGlowSprite(ctx, 0, 0, fanR * 1.4, ATELIER_XRAY_PALETTE.sunflower, 0.5);
  }
  ctx.rotate(t * 7.5 * spinSpeed);
  const blades = 5;
  for (let b = 0; b < blades; b++) {
    ctx.save();
    ctx.rotate((b / blades) * Math.PI * 2);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(fanR * 0.45, -fanR * 0.45, fanR, -fanR * 0.12);
    ctx.quadraticCurveTo(fanR * 0.55, fanR * 0.25, 0, 0);
    ctx.fillStyle = activeHotspot === 0 ? ATELIER_XRAY_PALETTE.sunflowerLight : ATELIER_XRAY_PALETTE.cobaltLight;
    ctx.fill();
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = ATELIER_XRAY_PALETTE.paperCream;
  ctx.fill();
  ctx.restore();

  // 3. Glowing Copper Joule Resistive Heating Coil (Pin 2 / idx 1)
  const coilL = p.x + p.w * 0.38 + mx;
  const coilR = p.x + p.w * 0.64 + mx;
  const coilAmp = halfH * 0.54;
  ctx.save();
  const zigSteps = 9;
  ctx.beginPath();
  for (let z = 0; z <= zigSteps; z++) {
    const zx = lerp(coilL, coilR, z / zigSteps);
    const zy = cy + (z % 2 === 0 ? -coilAmp : coilAmp);
    if (z === 0) ctx.moveTo(zx, zy);
    else ctx.lineTo(zx, zy);
    if (z > 0 && z < zigSteps) {
      drawGlowSprite(
        ctx,
        zx,
        zy,
        (activeHotspot === 1 ? 16 : 11) + boost * 6,
        ATELIER_XRAY_PALETTE.copperHot,
        0.48 + boost * 0.34
      );
    }
  }
  const coilCol = lerpRgba([230, 118, 64], [255, 198, 92], 0.35 + boost * 0.65, 0.98);
  ctx.strokeStyle = activeHotspot === 1 ? ATELIER_XRAY_PALETTE.sunflowerLight : coilCol;
  ctx.lineWidth = (activeHotspot === 1 ? 3.8 : 2.9) + boost * 0.8;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  strokePathGlow(ctx, ATELIER_XRAY_PALETTE.copperHot, (activeHotspot === 1 ? 9 : 6) + boost * 4, 0.38);
  ctx.stroke();
  ctx.restore();

  // 4. Fast Warm Thermal Air Ribbons Shooting Out of Nozzle (Pin 3 / idx 2)
  ctx.save();
  const jetStart = nozzleR - 4;
  const jetEnd = p.x + p.w * 0.96 + mx;
  for (let r = -1; r <= 1; r++) {
    const baseY = cy + r * (nozzleHalfH * 0.52);
    ctx.beginPath();
    const steps = 20;
    for (let s = 0; s <= steps; s++) {
      const u = s / steps;
      const x = lerp(jetStart, jetEnd, u);
      const spread = r * u * 10;
      const wave = Math.sin(u * Math.PI * 3.2 - t * 9.5 * spinSpeed + r * 1.4) * (3.2 + boost * 2.2);
      const y = baseY + spread + wave;
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    const jetGrad = ctx.createLinearGradient(jetStart, cy, jetEnd, cy);
    jetGrad.addColorStop(0, lerpRgba([255, 134, 72], [255, 92, 54], boost, 0.95));
    jetGrad.addColorStop(0.6, rgbaFromTuple(ATELIER_XRAY_PALETTE.sunflowerRgb, 0.82));
    jetGrad.addColorStop(1, "rgba(248, 198, 72, 0.15)");
    ctx.strokeStyle = activeHotspot === 2 ? ATELIER_XRAY_PALETTE.sunflowerLight : jetGrad;
    ctx.lineWidth = (activeHotspot === 2 ? 3.4 : 2.3) + boost * 0.8;
    ctx.lineCap = "round";
    strokePathGlow(ctx, ATELIER_XRAY_PALETTE.copperGlow, activeHotspot === 2 ? 7 : 4, 0.32);
    ctx.stroke();

    const prog = (t * 1.05 * spinSpeed + (r + 1) * 0.33) % 1;
    const ax = lerp(jetStart + 6, jetEnd - 4, prog);
    const ay = baseY + r * prog * 10;
    drawArrowHead(
      ctx,
      ax,
      ay,
      r * 0.12,
      6.0 + boost * 1.2,
      activeHotspot === 2 ? ATELIER_XRAY_PALETTE.sunflowerLight : ATELIER_XRAY_PALETTE.sunflower
    );
  }
  ctx.restore();
}
