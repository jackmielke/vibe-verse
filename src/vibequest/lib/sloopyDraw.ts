/**
 * Sloopy the slimeball (Jack, Nov 29 2026). Original art drawn in code: a
 * wobbly lime jelly with a curl of goo on top, goggle eyes and a buck-toothed
 * grin. He replaced a borrowed sprite, so nothing here comes from a file.
 */
type Ctx = CanvasRenderingContext2D;

export interface SloopyLook {
  t: number;
  enraged: boolean;
  transforming: boolean;
  dying: boolean;
  /** 0..1 while he winds up his slime lash. */
  windup: number;
  /** Which way his eyes look, -1 left, 1 right. */
  look: number;
}

const INK = '#123d1c';

/** Draws him filling the box (x, y, w, h); the squash is the caller's transform. */
export function drawSloopy(ctx: Ctx, x: number, y: number, w: number, h: number, o: SloopyLook) {
  const cx = x + w / 2;
  const angry = o.enraged || o.transforming;
  const wob = Math.sin(o.t * 5) * 0.03;

  // body: a blob that sits flat on the floor and wobbles on top
  const top = y + h * (0.06 + wob);
  const body = new Path2D();
  body.moveTo(x + w * 0.02, y + h);
  body.bezierCurveTo(x - w * 0.04, y + h * 0.55, x + w * 0.12, top, cx, top);
  body.bezierCurveTo(x + w * 0.88, top, x + w * 1.04, y + h * 0.55, x + w * 0.98, y + h);
  // drippy bottom edge
  const drips = 5;
  for (let i = drips; i >= 0; i--) {
    const px = x + w * (0.02 + 0.96 * i / drips);
    ctx.save();
    body.lineTo(px, y + h - (i % 2 ? 4 : 0));
    ctx.restore();
  }
  body.closePath();

  const g = ctx.createRadialGradient(cx - w * 0.18, y + h * 0.3, w * 0.05, cx, y + h * 0.6, w * 0.7);
  if (angry) {
    g.addColorStop(0, '#f2c0ff'); g.addColorStop(0.5, '#a63bd6'); g.addColorStop(1, '#4b1470');
  } else {
    g.addColorStop(0, '#eaffc0'); g.addColorStop(0.45, '#8fe04a'); g.addColorStop(1, '#3d9a22');
  }
  ctx.save();
  ctx.globalAlpha *= 0.96;
  ctx.fillStyle = g; ctx.fill(body);
  ctx.globalAlpha /= 0.96;
  ctx.strokeStyle = INK; ctx.lineWidth = 3.5; ctx.stroke(body);

  // bubbles floating in the jelly
  ctx.save(); ctx.clip(body);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  const bubbles = [[0.22, 0.72, 0.05], [0.78, 0.66, 0.04], [0.66, 0.86, 0.03], [0.3, 0.9, 0.025]];
  for (const [bx, by, br] of bubbles) {
    ctx.beginPath(); ctx.arc(x + w * bx, y + h * by + Math.sin(o.t * 2 + bx * 9) * 2, w * br, 0, Math.PI * 2); ctx.fill();
  }
  // glossy highlight
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.ellipse(x + w * 0.3, y + h * 0.26, w * 0.11, h * 0.06, -0.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  // a curl of goo on top of his head
  ctx.save();
  ctx.fillStyle = angry ? '#c46be8' : '#a6ec5e';
  ctx.strokeStyle = INK; ctx.lineWidth = 2.5;
  const sway = Math.sin(o.t * 4) * w * 0.03;
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.07, top + h * 0.04);
  ctx.quadraticCurveTo(cx - w * 0.1 + sway, top - h * 0.16, cx + w * 0.06 + sway, top - h * 0.14);
  ctx.quadraticCurveTo(cx + w * 0.14 + sway, top - h * 0.08, cx + w * 0.04 + sway, top - h * 0.04);
  ctx.quadraticCurveTo(cx + w * 0.02, top, cx + w * 0.07, top + h * 0.04);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  // slime dripping off his sides
  ctx.fillStyle = angry ? '#a63bd6' : '#6cc436';
  for (const [dx, ph] of [[0.12, 0], [0.86, 1.7], [0.7, 3.1]]) {
    const dl = h * (0.06 + 0.05 * (0.5 + 0.5 * Math.sin(o.t * 2 + ph)));
    const px = x + w * dx, py = y + h * (dx < 0.5 ? 0.62 : 0.55);
    ctx.beginPath();
    ctx.moveTo(px - 5, py); ctx.lineTo(px + 5, py);
    ctx.quadraticCurveTo(px + 4, py + dl, px, py + dl + 5);
    ctx.quadraticCurveTo(px - 4, py + dl, px - 5, py);
    ctx.fill();
  }

  // face
  const ey = y + h * 0.42;
  if (o.dying) {
    ctx.strokeStyle = INK; ctx.lineWidth = 3;
    for (const ex of [cx - w * 0.16, cx + w * 0.16]) {
      ctx.beginPath();
      ctx.moveTo(ex - 9, ey - 9); ctx.lineTo(ex + 9, ey + 9);
      ctx.moveTo(ex + 9, ey - 9); ctx.lineTo(ex - 9, ey + 9);
      ctx.stroke();
    }
    ctx.beginPath();
    for (let i = 0; i <= 10; i++) {
      const mx = cx - w * 0.16 + (i / 10) * w * 0.32;
      const my = y + h * 0.66 + Math.sin(i * 1.6 + o.t * 8) * 4;
      if (i === 0) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
    }
    ctx.stroke();
  } else {
    const er = w * 0.12;
    for (const s of [-1, 1]) {
      const ex = cx + s * w * 0.16;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = INK; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(ex, ey, er, er * 1.15, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // pupils go red when he is angry
      ctx.fillStyle = angry ? '#ff3b6b' : INK;
      ctx.beginPath(); ctx.arc(ex + o.look * er * 0.35, ey + er * 0.2, er * 0.45, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(ex + o.look * er * 0.35 - er * 0.15, ey + er * 0.05, er * 0.14, 0, Math.PI * 2); ctx.fill();
      // brows: worried and goofy, angry when enraged
      ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.lineCap = 'round';
      ctx.beginPath();
      const inner = angry ? 0.1 : -0.05;
      ctx.moveTo(ex - s * er * 1.0, ey - er * (1.45 + (angry ? -0.1 : 0.05)));
      ctx.lineTo(ex + s * er * 0.6, ey - er * (1.45 - inner * 6));
      ctx.stroke();
    }
    // the grin, wider while he winds up, with two big buck teeth
    const mw = w * (0.2 + o.windup * 0.06);
    const my = y + h * 0.64;
    ctx.fillStyle = '#2a1030';
    ctx.beginPath();
    ctx.moveTo(cx - mw, my);
    ctx.quadraticCurveTo(cx, my + h * (0.14 + o.windup * 0.06), cx + mw, my);
    ctx.quadraticCurveTo(cx, my + h * 0.04, cx - mw, my);
    ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = '#ffffff';
    const tw = w * 0.06, th = h * 0.07;
    ctx.fillRect(cx - tw - 1, my + h * 0.02, tw, th);
    ctx.fillRect(cx + 1, my + h * 0.02, tw, th);
    ctx.strokeRect(cx - tw - 1, my + h * 0.02, tw, th);
    ctx.strokeRect(cx + 1, my + h * 0.02, tw, th);
    // slobber bubbles while he winds up
    if (o.windup > 0) {
      ctx.fillStyle = `rgba(200,255,140,${0.5 * o.windup})`;
      for (let i = 0; i < 4; i++) {
        const a = o.t * 3 + i * 1.6;
        ctx.beginPath(); ctx.arc(cx + Math.cos(a) * mw * 1.2, my + h * 0.12 + Math.sin(a) * 6, 6 + i * 2, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  ctx.restore();
}

/** A slime bomb: a goo ball with a fizzing fuse. `hot` 0..1 as it is about to pop. */
export function drawSlimeBomb(ctx: Ctx, cx: number, cy: number, r: number, t: number, hot: number) {
  ctx.save();
  const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.4, r * 0.1, cx, cy, r);
  g.addColorStop(0, '#f0ffd0'); g.addColorStop(0.6, '#8fe04a'); g.addColorStop(1, '#3d9a22');
  ctx.fillStyle = g;
  ctx.strokeStyle = INK; ctx.lineWidth = 2.5;
  const pulse = 1 + hot * 0.12 * Math.sin(t * 40);
  ctx.beginPath(); ctx.ellipse(cx, cy, r * pulse, r * 0.92 * pulse, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // band and cap
  ctx.fillStyle = '#2f3a2a';
  ctx.beginPath(); ctx.roundRect(cx - r * 0.3, cy - r * 1.12, r * 0.6, r * 0.3, 3); ctx.fill(); ctx.stroke();
  // fuse with a spark
  ctx.strokeStyle = '#5a4630'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(cx, cy - r * 1.1); ctx.quadraticCurveTo(cx + r * 0.4, cy - r * 1.5, cx + r * 0.2, cy - r * 1.7); ctx.stroke();
  ctx.fillStyle = Math.sin(t * 50) > 0 ? '#fff3a0' : '#ff9a2a';
  ctx.beginPath(); ctx.arc(cx + r * 0.2, cy - r * 1.7, 4 + Math.random() * 2, 0, Math.PI * 2); ctx.fill();
  // shine and a goofy skull-free face: just a sticky smile
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.beginPath(); ctx.ellipse(cx - r * 0.35, cy - r * 0.35, r * 0.2, r * 0.12, -0.6, 0, Math.PI * 2); ctx.fill();
  if (hot > 0) {
    ctx.strokeStyle = `rgba(255,80,60,${hot})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(cx, cy, r * 1.25, r * 1.15, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

/** A sticky puddle on the floor, centred at cx. `life` 0..1 fades it out. */
export function drawPuddle(ctx: Ctx, cx: number, floorY: number, w: number, life: number, t: number) {
  ctx.save();
  ctx.globalAlpha = Math.min(1, life * 3);
  ctx.fillStyle = '#5cbf2e';
  ctx.strokeStyle = INK; ctx.lineWidth = 2;
  ctx.beginPath();
  const n = 9;
  for (let i = 0; i <= n; i++) {
    const a = Math.PI + (i / n) * Math.PI;
    const rr = 1 + 0.12 * Math.sin(i * 2.3 + t * 2);
    const px = cx + Math.cos(a) * w / 2 * rr;
    const py = floorY + Math.sin(a) * 9 * rr;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(230,255,190,0.7)';
  for (let i = 0; i < 3; i++) {
    const bx = cx + (i - 1) * w * 0.25, br = 2 + ((t * 2 + i) % 1) * 4;
    ctx.beginPath(); ctx.arc(bx, floorY - 4, br, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/**
 * The Slime Lash: a gooey arm stretched out of his side, slapping across.
 * (rootX, y) is where it leaves his body, the hand ends at tipX.
 */
export function drawSlimeLash(ctx: Ctx, rootX: number, tipX: number, y: number, thick: number, t: number, enraged: boolean) {
  ctx.save();
  const dir = Math.sign(tipX - rootX) || 1;
  const body = enraged ? '#a63bd6' : '#8fe04a';
  const len = Math.abs(tipX - rootX);
  ctx.fillStyle = body; ctx.strokeStyle = INK; ctx.lineWidth = 3;
  // the stretched arm: fat at the body, thin in the middle, a big glob of a hand
  ctx.beginPath();
  ctx.moveTo(rootX, y - thick * 0.8);
  ctx.quadraticCurveTo(rootX + dir * len * 0.5, y - thick * 0.25 + Math.sin(t * 30) * 3, tipX - dir * thick * 0.8, y - thick * 0.45);
  ctx.lineTo(tipX - dir * thick * 0.8, y + thick * 0.45);
  ctx.quadraticCurveTo(rootX + dir * len * 0.5, y + thick * 0.25 + Math.sin(t * 30) * 3, rootX, y + thick * 0.8);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // the hand: a splat of goo with stubby fingers
  ctx.beginPath(); ctx.ellipse(tipX - dir * thick * 0.4, y, thick * 0.9, thick * 0.75, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath(); ctx.ellipse(tipX + dir * thick * 0.35, y + i * thick * 0.45, thick * 0.32, thick * 0.22, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath(); ctx.ellipse(tipX - dir * thick * 0.6, y - thick * 0.3, thick * 0.3, thick * 0.15, 0, 0, Math.PI * 2); ctx.fill();
  // goo flicked off the hand
  ctx.fillStyle = body;
  for (let i = 0; i < 3; i++) {
    const fx = tipX + dir * (thick * 0.9 + ((t * 8 + i * 0.33) % 1) * 30);
    ctx.beginPath(); ctx.arc(fx, y + (i - 1) * thick * 0.5, 3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/** Goo round a stuck player's feet, or over a squashed one. */
export function drawGooOnFeet(ctx: Ctx, x: number, floorY: number, w: number, t: number) {
  ctx.save();
  ctx.fillStyle = '#6cc436'; ctx.strokeStyle = INK; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - 6, floorY);
  for (let i = 0; i <= 6; i++) {
    const px = x - 6 + (w + 12) * i / 6;
    ctx.lineTo(px, floorY - 14 - (i % 2) * 6 - Math.sin(t * 5 + i) * 2);
  }
  ctx.lineTo(x + w + 6, floorY);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}

/**
 * Sloopy curled into a wheel and rolling. (cx, floorY) is the bottom of the
 * wheel, d its diameter, spin the angle it has rolled through.
 */
export function drawSlimeWheel(ctx: Ctx, cx: number, floorY: number, d: number, spin: number, t: number, enraged: boolean, speed: number) {
  const r = d / 2, cy = floorY - r;
  ctx.save();
  // goo smeared along the floor behind him
  if (speed > 0) {
    const dir = Math.sign(speed);
    ctx.fillStyle = enraged ? 'rgba(166,59,214,0.45)' : 'rgba(108,196,54,0.45)';
    ctx.beginPath(); ctx.ellipse(cx - dir * r * 1.6, floorY - 2, r * 1.4, 4, 0, 0, Math.PI * 2); ctx.fill();
    // speed lines
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const ly = cy - r * 0.6 + i * r * 0.6;
      ctx.beginPath(); ctx.moveTo(cx - dir * r * 1.15, ly); ctx.lineTo(cx - dir * r * (1.7 + i * 0.25), ly); ctx.stroke();
    }
  }
  ctx.translate(cx, cy);
  // a touch squashed against the floor
  ctx.scale(1.06, 0.94);
  ctx.rotate(spin);
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
  if (enraged) { g.addColorStop(0, '#f2c0ff'); g.addColorStop(0.6, '#a63bd6'); g.addColorStop(1, '#4b1470'); }
  else { g.addColorStop(0, '#eaffc0'); g.addColorStop(0.6, '#8fe04a'); g.addColorStop(1, '#3d9a22'); }
  ctx.fillStyle = g; ctx.strokeStyle = INK; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // the swirl of his curled-up body, so the spin reads
  ctx.strokeStyle = enraged ? '#5a1a80' : '#2f7a1a'; ctx.lineWidth = 4;
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const a = i / 40 * Math.PI * 3.2;
    const rr = r * 0.08 + r * 0.8 * (i / 40);
    const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();
  // treads of goo round the rim
  ctx.fillStyle = enraged ? '#c46be8' : '#a6ec5e';
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    ctx.beginPath(); ctx.ellipse(Math.cos(a) * r * 0.92, Math.sin(a) * r * 0.92, r * 0.16, r * 0.1, a, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  // one eye peeking out, spinning with him
  ctx.fillStyle = '#fff'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(r * 0.42, -r * 0.2, r * 0.22, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = enraged ? '#ff3b6b' : INK;
  ctx.beginPath(); ctx.arc(r * 0.47, -r * 0.18, r * 0.1, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // shine stays put on top while he spins
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath(); ctx.ellipse(cx - r * 0.3, cy - r * 0.5, r * 0.28, r * 0.12, -0.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/**
 * A slime bomb going splat: the ball squashes flat with a jelly wobble and
 * melts into the floor. k runs 0..1 over the splat, (cx, floorY) is where it lands.
 */
export function drawSquishSplat(ctx: Ctx, cx: number, startY: number, floorY: number, r: number, k: number) {
  ctx.save();
  // drop to the floor fast, then squash with an overshooting wobble
  const fall = Math.min(1, k / 0.25);
  const sq = Math.max(0, (k - 0.15) / 0.85);
  const wob = Math.sin(sq * Math.PI * 4) * (1 - sq) * 0.35;
  const rx = r * (1 + sq * 1.6 + wob);
  const ry = Math.max(3, r * (1 - sq * 0.8 - wob * 0.6));
  const cy = startY + (floorY - ry - startY) * fall;
  ctx.globalAlpha = k > 0.75 ? Math.max(0, 1 - (k - 0.75) / 0.25) : 1;
  const g = ctx.createRadialGradient(cx - rx * 0.3, cy - ry * 0.4, 2, cx, cy, Math.max(rx, ry));
  g.addColorStop(0, '#f0ffd0'); g.addColorStop(0.6, '#8fe04a'); g.addColorStop(1, '#3d9a22');
  ctx.fillStyle = g; ctx.strokeStyle = INK; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // goo fingers splashing out sideways as it flattens
  if (sq > 0.1) {
    ctx.fillStyle = '#8fe04a';
    for (const s of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        const ex = cx + s * (rx + 6 + i * 12) * (0.8 + sq * 0.3);
        ctx.beginPath(); ctx.ellipse(ex, floorY - 4 - i * 3, 7 - i * 2, 4 - i, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }
  }
  // SPLAT!
  if (k < 0.7) {
    ctx.globalAlpha = 1 - k / 0.7;
    ctx.font = 'bold 18px sans-serif'; ctx.textAlign = 'center';
    ctx.lineWidth = 4; ctx.strokeStyle = INK; ctx.fillStyle = '#d8ff9a';
    const ty = floorY - 40 - k * 30;
    ctx.strokeText('SPLAT!', cx, ty); ctx.fillText('SPLAT!', cx, ty);
  }
  ctx.restore();
}
