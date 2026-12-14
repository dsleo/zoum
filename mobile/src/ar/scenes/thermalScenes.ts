import {
  clamp,
  drawArrowHead,
  drawSoftGlow,
  lerp,
  lerpRgba,
  roundedRectPath,
  strokePathGlow,
  type PortalRect
} from "./helpers.ts";

/* ========================================================================
   HERO ENGINE #3: CASSEROLE / BOUILLOIRE (Burner + Twin Convection + Steam)
   ======================================================================== */
export function drawPotKettleXRayInterior(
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
    drawSoftGlow(ctx, sx + sw * 0.5, burnerY, (activeHotspot === 0 ? 18 : 13) + boost * 6, "#ff6a38", 0.58);
    roundedRectPath(ctx, sx, burnerY - 5, sw, 10, 5);
    ctx.fillStyle = lerpRgba([232, 92, 54], [255, 212, 130], clamp(boost * 0.78 + pulse * 0.18, 0, 1), 0.96);
    ctx.fill();
  }
  if (activeHotspot === 0) {
    roundedRectPath(ctx, burnerCx - burnerW * 0.5 - 5, burnerY - 9, burnerW + 10, 18, 9);
    ctx.strokeStyle = "#f8c648";
    ctx.lineWidth = 2.2;
    strokePathGlow(ctx, "#f8c648", 6, 0.35);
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
        const ox = curr.x + px * 0.22;
        const oy = curr.y + py * 0.22;
        const or = 3.6 + boost * 1.2;
        drawSoftGlow(ctx, ox, oy, or * 2.5 + boost * 2.5, warmth > 0.55 ? "#ff8654" : "#74b2ff", 0.72);
        ctx.beginPath();
        ctx.arc(ox, oy, or, 0, Math.PI * 2);
        ctx.fillStyle = warmth > 0.55 ? "#ffe0b2" : "#d6e8ff";
        ctx.fill();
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
export function drawToasterXRayInterior(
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
    strokePathGlow(ctx, "#ff5c2a", (activeHotspot === 0 ? 10 : 6) + boost * 4, 0.42);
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
      strokePathGlow(ctx, activeHotspot === 1 ? "#f8c648" : "#ff7640", activeHotspot === 1 ? 6 : 4, 0.3);
      ctx.stroke();

      const pulseU = (t * 0.95 * speed + r * 0.27) % 1;
      const pxPos = startX + dir * pulseU * span + px * 0.18;
      const pyPos = baseY + Math.sin(pulseU * Math.PI * 5.2 - t * 6.8 * speed + r * 0.85) * amp + py * 0.15;
      drawSoftGlow(ctx, pxPos, pyPos, 7 + boost * 3, "#f8c648", 0.55);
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
    strokePathGlow(ctx, "#f8c648", 6, 0.36);
  }
  ctx.stroke();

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
export function drawRadiatorXRayInterior(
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
  ctx.lineCap = "round";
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
    strokePathGlow(ctx, activeHotspot === 1 ? "#f8c648" : "#ff8652", activeHotspot === 1 ? 6 : 4, 0.26);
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

    drawSoftGlow(ctx, fx + finW * 0.5, radCy, (activeHotspot === 0 ? 18 : 13) + boost * 5, "#ff7644", 0.36);
    roundedRectPath(ctx, fx, radTop, finW, radH, Math.min(6, finW * 0.45));
    ctx.fillStyle = finGrad;
    ctx.fill();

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
export function drawRadiatorRoomHeatPlumes(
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
  ctx.lineCap = "round";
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
    strokePathGlow(ctx, "#ff8652", 5, alpha * 0.34);
    ctx.stroke();
  }
  ctx.restore();
}

/* ========================================================================
   HERO ENGINE #9: CUILLÈRE MÉTAL (Lattice Phonons + Free-Electron Conduction)
   ======================================================================== */
export function drawSpoonConductionXRayInterior(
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

      drawSoftGlow(ctx, a.x, a.y, atomR * (1.8 + a.temp * 1.1) + boost * 2.5, col, 0.55 + a.temp * 0.3);
      ctx.beginPath();
      ctx.arc(a.x, a.y, atomR, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();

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

    const er = (activeHotspot === 1 ? 3.5 : 2.7) + boost * 0.7;
    drawSoftGlow(ctx, ex, ey, er * 3.0, "#f8c648", eAlpha * 0.82);
    ctx.beginPath();
    ctx.arc(ex, ey, er, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 250, 224, ${eAlpha.toFixed(3)})`;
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
