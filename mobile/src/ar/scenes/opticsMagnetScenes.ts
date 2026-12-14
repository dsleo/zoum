import {
  ATELIER_XRAY_PALETTE,
  clamp,
  drawArrowHead,
  drawGlowSprite,
  drawSoftGlow,
  lerp,
  lerpRgba,
  roundedRectPath,
  strokePathGlow,
  type PortalRect
} from "./helpers.ts";

/* ========================================================================
   HERO ENGINE #6: RÉFRACTION EAU (Snell-Descartes Ray + Bent Apparent Straw)
   ======================================================================== */
export function drawWaterRefractionXRayInterior(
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
  strokePathGlow(ctx, activeHotspot === 0 ? "#f8c648" : "#74c4ff", 5, 0.34);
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
  ctx.beginPath();
  ctx.moveTo(entryX, entryY);
  ctx.lineTo(appTipX, appTipY);
  strokePathGlow(ctx, activeHotspot === 2 ? "#f8c648" : "#ffe08c", activeHotspot === 2 ? 6 : 4, 0.3);
  ctx.stroke();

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
  drawSoftGlow(ctx, subX, subY, 13, "#f8c648", 0.78);
  ctx.beginPath();
  ctx.arc(subX, subY, 5, 0, Math.PI * 2);
  ctx.fillStyle = "#ffe082";
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(subX, subY);
  ctx.lineTo(surfX, surfY);
  ctx.lineTo(eyeX, eyeY);
  ctx.strokeStyle = activeHotspot === 1 ? "#fff1b8" : "#f8c648";
  ctx.lineWidth = activeHotspot === 1 ? 3.8 : 2.8;
  ctx.lineJoin = "round";
  strokePathGlow(ctx, "#f8c648", activeHotspot === 1 ? 8 : 5, 0.34);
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
    drawSoftGlow(ctx, ox + px * 0.14, oy + py * 0.14, 7.5, "#f8c648", 0.55);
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
  drawSoftGlow(ctx, 0, 0, 14, "#f8c648", 0.4);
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
export function drawMagnetInductionXRayInterior(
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
      strokePathGlow(ctx, "#f8c648", (activeHotspot === 1 ? 6 : 4) + boost * 2.5, alpha * 0.34);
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
          const ox = curr.x + px * 0.2;
          const oy = curr.y + py * 0.2;
          const or = 2.8 + boost * 0.9;
          drawSoftGlow(ctx, ox, oy, or * 2.6, "#f8c648", 0.62);
          ctx.beginPath();
          ctx.arc(ox, oy, or, 0, Math.PI * 2);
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
  ctx.fill();
  strokePathGlow(ctx, "#ff7a44", (activeHotspot === 2 ? 8 : 4) + boost * 4, 0.32);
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
    drawSoftGlow(ctx, tx, coilY, (activeHotspot === 0 ? 14 : 10) + boost * 4, "#f8a648", 0.42 + acFlash * 0.25);
    roundedRectPath(ctx, tx - 3.6, coilY - coilH * 0.62, 7.2, coilH * 1.24, 3.6);
    ctx.fillStyle = lerpRgba([214, 114, 62], [255, 204, 108], acFlash * (0.45 + boost * 0.55), 0.98);
    ctx.fill();
    ctx.strokeStyle = "#3b1f12";
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }
  ctx.restore();
}

/* ========================================================================
   HERO ENGINE #8: CIEL / RAYLEIGH (Sun + Air Molecules Scattering Blue vs Red)
   ======================================================================== */
export function drawSkyRayleighXRayInterior(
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
  drawSoftGlow(
    ctx,
    sunX,
    sunY,
    activeHotspot === 0 ? 32 : 24,
    lerpRgba([248, 198, 72], [255, 108, 54], boost, 1),
    0.85
  );
  ctx.beginPath();
  ctx.arc(sunX, sunY, 13.5, 0, Math.PI * 2);
  ctx.fillStyle = lerpRgba([255, 246, 194], [255, 146, 72], boost, 1);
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
    strokePathGlow(ctx, lerpRgba([255, 160, 86], [255, 92, 48], boost, 1), activeHotspot === 2 ? 7 : 4, 0.3);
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

    const molR = (2.6 + hitWeight * 1.4) * twinkle;
    drawSoftGlow(ctx, molX, molY, molR * (activeHotspot === 1 ? 3.4 : 2.5), "#6bb2ff", hitWeight * 0.85);
    ctx.beginPath();
    ctx.arc(molX, molY, molR, 0, Math.PI * 2);
    ctx.fillStyle = activeHotspot === 1 ? "#e6f5ff" : "#b8dcff";
    ctx.fill();
  }
  ctx.restore();
}

/* ========================================================================
   HERO ENGINE #9: PRISME / ARC-EN-CIEL (White Light -> Refractive Dispersion)
   ======================================================================== */
export function drawPrismOpticsXRayInterior(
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
  const speed = 1 + boost * 0.9;

  // Equilateral glass prism geometry centered around (0.48, 0.54)
  const apexX = p.x + p.w * 0.48 + mx;
  const apexY = p.y + p.h * 0.21 + my;
  const baseL = p.x + p.w * 0.28 + mx;
  const baseR = p.x + p.w * 0.68 + mx;
  const baseY = p.y + p.h * 0.78 + my;

  // Entry point on left face & exit face endpoints
  const entryU = 0.44 - boost * 0.06;
  const entryX = lerp(apexX, baseL, entryU);
  const entryY = lerp(apexY, baseY, entryU);

  const srcX = p.x + p.w * 0.07 + mx;
  const srcY = p.y + p.h * (0.52 + boost * 0.1) + my;

  // 1. Incoming white light beam (Pin 1 / idx 0)
  ctx.save();
  drawGlowSprite(ctx, srcX + 8, srcY, activeHotspot === 0 ? 28 : 20, ATELIER_XRAY_PALETTE.paperCream, 0.75);
  ctx.beginPath();
  ctx.moveTo(srcX, srcY);
  ctx.lineTo(entryX, entryY);
  ctx.strokeStyle = activeHotspot === 0 ? ATELIER_XRAY_PALETTE.sunflowerLight : ATELIER_XRAY_PALETTE.paperCream;
  ctx.lineWidth = activeHotspot === 0 ? 6.4 : 4.8;
  ctx.lineCap = "round";
  strokePathGlow(ctx, ATELIER_XRAY_PALETTE.sunflower, activeHotspot === 0 ? 10 : 6, 0.34);
  ctx.stroke();

  drawArrowHead(
    ctx,
    lerp(srcX, entryX, 0.55),
    lerp(srcY, entryY, 0.55),
    Math.atan2(entryY - srcY, entryX - srcX),
    6.5,
    ATELIER_XRAY_PALETTE.paperCream
  );

  for (let k = 0; k < 4; k++) {
    const prog = (t * 0.65 * speed + k / 4) % 1;
    const ox = lerp(srcX, entryX, prog) + px * 0.14;
    const oy = lerp(srcY, entryY, prog) + py * 0.14;
    drawGlowSprite(ctx, ox, oy, 8, ATELIER_XRAY_PALETTE.sunflowerLight, 0.58);
    ctx.beginPath();
    ctx.arc(ox, oy, 2.8, 0, Math.PI * 2);
    ctx.fillStyle = ATELIER_XRAY_PALETTE.paperCream;
    ctx.fill();
  }
  ctx.restore();

  // 2. Dispersed 6-band spectral fan through & out of prism (Pin 3 / idx 2)
  const spectrum: Array<{ color: string; exitU: number; endNy: number }> = [
    { color: "#ff5c47", exitU: 0.44, endNy: 0.33 },
    { color: "#ff9b42", exitU: 0.49, endNy: 0.43 },
    { color: "#f8c648", exitU: 0.54, endNy: 0.53 },
    { color: "#4eb883", exitU: 0.59, endNy: 0.63 },
    { color: "#56a4ff", exitU: 0.64, endNy: 0.73 },
    { color: "#a57cff", exitU: 0.69, endNy: 0.83 }
  ];

  const fanSpread = 1 + boost * 0.24;
  const endX = p.x + p.w * 0.94 + mx;

  ctx.save();
  for (let i = 0; i < spectrum.length; i++) {
    const band = spectrum[i];
    const ex = lerp(apexX, baseR, band.exitU);
    const ey = lerp(apexY, baseY, band.exitU);
    const centeredOffset = (band.endNy - 0.58) * fanSpread;
    const outY = clamp(p.y + p.h * (0.58 + centeredOffset) + my, p.y + p.h * 0.14, p.y + p.h * 0.90);

    // Internal refracted ray inside glass/water
    ctx.beginPath();
    ctx.moveTo(entryX, entryY);
    ctx.lineTo(ex, ey);
    ctx.strokeStyle = band.color;
    ctx.globalAlpha = 0.62;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // External fanned spectral ray
    ctx.globalAlpha = activeHotspot === 2 ? 0.98 : 0.88;
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(endX, outY);
    ctx.strokeStyle = band.color;
    ctx.lineWidth = (activeHotspot === 2 ? 4.4 : 3.2) + boost * 0.8;
    ctx.lineCap = "round";
    strokePathGlow(ctx, band.color, activeHotspot === 2 ? 8 : 4.5, 0.32);
    ctx.stroke();

    // Gliding spectral photon along each color band
    const prog = (t * 0.58 * speed + i * 0.16) % 1;
    const fx = lerp(ex, endX, prog) + px * 0.16;
    const fy = lerp(ey, outY, prog) + py * 0.16;
    drawGlowSprite(ctx, fx, fy, 8.5, band.color, 0.72);
    ctx.beginPath();
    ctx.arc(fx, fy, 2.7, 0, Math.PI * 2);
    ctx.fillStyle = ATELIER_XRAY_PALETTE.paperCream;
    ctx.fill();
  }
  ctx.restore();

  // 3. Translucent Atelier Glass Prism / Refractive Crystal (Pin 2 / idx 1)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(apexX, apexY);
  ctx.lineTo(baseR, baseY);
  ctx.lineTo(baseL, baseY);
  ctx.closePath();

  const prismGrad = ctx.createLinearGradient(baseL, apexY, baseR, baseY);
  prismGrad.addColorStop(0, "rgba(218, 240, 255, 0.28)");
  prismGrad.addColorStop(0.5, "rgba(134, 194, 255, 0.16)");
  prismGrad.addColorStop(1, "rgba(255, 244, 218, 0.24)");
  ctx.fillStyle = prismGrad;
  ctx.fill();

  ctx.strokeStyle = activeHotspot === 1 ? ATELIER_XRAY_PALETTE.sunflower : "rgba(220, 238, 255, 0.78)";
  ctx.lineWidth = activeHotspot === 1 ? 3.2 : 2.2;
  ctx.lineJoin = "round";
  strokePathGlow(ctx, activeHotspot === 1 ? ATELIER_XRAY_PALETTE.sunflower : ATELIER_XRAY_PALETTE.cobalt, 6, 0.34);
  ctx.stroke();

  // Crisp facet specular gleam
  ctx.beginPath();
  ctx.moveTo(lerp(apexX, baseL, 0.16) + 4, lerp(apexY, baseY, 0.16) + 2);
  ctx.lineTo(lerp(apexX, baseL, 0.72) + 8, lerp(apexY, baseY, 0.72) - 4);
  ctx.strokeStyle = "rgba(255, 248, 235, 0.42)";
  ctx.lineWidth = 2.2;
  ctx.lineCap = "round";
  ctx.stroke();

  // Entry refraction sparkle
  drawGlowSprite(ctx, entryX, entryY, 13, ATELIER_XRAY_PALETTE.paperCream, 0.75);
  ctx.beginPath();
  ctx.arc(entryX, entryY, 3.6, 0, Math.PI * 2);
  ctx.fillStyle = ATELIER_XRAY_PALETTE.paperCream;
  ctx.fill();
  ctx.restore();
}
