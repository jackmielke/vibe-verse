/**
 * Metal Mechanics: everything in the duel that is drawn in code.
 *
 * The boss is an original character, a riveted iron giant with three burning
 * gouges down his face and a mechanic's wrench, built from separate parts
 * (two-joint legs, pelvis, chest, head, two arms) so each one moves on its
 * own. The knights are plain medieval soldiers: a bowman, a knight with sword
 * and shield, and a knight on horseback.
 *
 * All coordinates here are canvas pixels. The boss faces -x (toward the
 * player); a knight faces +x and is mirrored by the caller.
 */

type Ctx = CanvasRenderingContext2D;

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const easeOut = (x: number) => 1 - (1 - x) * (1 - x);

// ---------------------------------------------------------------- fire

/**
 * One tongue of flame from (x, y) toward `ang`, `len` long and `w` wide at
 * the base. Flickers on its own from `t` and `seed`. Draw with 'lighter'.
 */
export function flameTongue(
  ctx: Ctx, x: number, y: number, ang: number, len: number, w: number,
  t: number, seed: number, outer: string, inner: string,
) {
  if (len < 1) return;
  const cx = Math.cos(ang), cy = Math.sin(ang);
  const px = -cy, py = cx;
  const wob = Math.sin(t * 13 + seed * 3.1) * w * 0.6;
  const tipX = x + cx * len + px * wob, tipY = y + cy * len + py * wob;
  const midX = x + cx * len * 0.45, midY = y + cy * len * 0.45;
  const g = ctx.createLinearGradient(x, y, tipX, tipY);
  g.addColorStop(0, inner);
  g.addColorStop(0.45, outer);
  g.addColorStop(1, 'rgba(255,40,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x + px * w, y + py * w);
  ctx.quadraticCurveTo(midX + px * w * 0.9 + px * wob * 0.3, midY + py * w * 0.9 + py * wob * 0.3, tipX, tipY);
  ctx.quadraticCurveTo(midX - px * w * 0.9 + px * wob * 0.3, midY - py * w * 0.9 + py * wob * 0.3, x - px * w, y - py * w);
  ctx.closePath();
  ctx.fill();
}

/** The fireball in his palm, in screen space, growing with `power` 0..1. */
export function drawFireOrb(ctx: Ctx, x: number, y: number, power: number, t: number) {
  if (power <= 0.01) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const R = 9 + power * 26 + Math.sin(t * 23) * 2;
  const halo = ctx.createRadialGradient(x, y, 0, x, y, R * 2.2);
  halo.addColorStop(0, 'rgba(255,170,60,0.55)');
  halo.addColorStop(1, 'rgba(255,60,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(x, y, R * 2.2, 0, Math.PI * 2); ctx.fill();
  // flames licking up off the ball
  for (let i = 0; i < 7; i++) {
    const ang = -Math.PI / 2 + (i - 3) * 0.33 + Math.sin(t * 9 + i * 1.3) * 0.18;
    const len = R * (1.2 + 0.7 * Math.abs(Math.sin(t * 13 + i * 1.7))) * (0.6 + power * 0.7);
    flameTongue(ctx, x + Math.cos(ang) * R * 0.3, y + Math.sin(ang) * R * 0.3, ang, len, R * 0.32, t, i,
      'rgba(255,110,20,0.6)', 'rgba(255,220,120,0.75)');
  }
  const core = ctx.createRadialGradient(x, y, 0, x, y, R);
  core.addColorStop(0, 'rgba(255,255,235,1)');
  core.addColorStop(0.3, 'rgba(255,215,90,0.95)');
  core.addColorStop(0.7, 'rgba(255,110,20,0.7)');
  core.addColorStop(1, 'rgba(255,50,0,0)');
  ctx.fillStyle = core;
  ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/**
 * The wave of fire rolling along the floor toward the player. Its hitbox is
 * still the caller's plain box from `front` to `front + w`; this is only how
 * it looks: a wall of flame, tallest at the leading edge, dying down behind.
 */
export function drawFireWave(ctx: Ctx, front: number, base: number, w: number, H: number, t: number, seed: number) {
  if (H < 2) return;
  const len = w + 100;
  ctx.save();
  // light thrown on the floor and the scorch left behind
  const fg = ctx.createRadialGradient(front + len * 0.25, base, 0, front + len * 0.25, base, len * 0.8);
  fg.addColorStop(0, 'rgba(255,120,30,0.45)');
  fg.addColorStop(1, 'rgba(255,80,0,0)');
  ctx.fillStyle = fg;
  ctx.beginPath(); ctx.arc(front + len * 0.25, base, len * 0.8, Math.PI, Math.PI * 2); ctx.fill();
  const wake = ctx.createLinearGradient(front, 0, front + len + 80, 0);
  wake.addColorStop(0, 'rgba(40,10,0,0.8)');
  wake.addColorStop(1, 'rgba(40,10,0,0)');
  ctx.fillStyle = wake;
  ctx.fillRect(front, base - 2, len + 80, 5);

  ctx.globalCompositeOperation = 'lighter';
  const N = 18;
  const layers = [
    { k: 1.0, wk: 1.0, outer: 'rgba(255,60,10,0.55)', inner: 'rgba(255,130,30,0.7)' },
    { k: 0.72, wk: 0.75, outer: 'rgba(255,140,30,0.6)', inner: 'rgba(255,200,80,0.8)' },
    { k: 0.42, wk: 0.5, outer: 'rgba(255,220,120,0.6)', inner: 'rgba(255,255,220,0.9)' },
  ];
  for (const L of layers) {
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const prof = u < 0.1 ? 0.55 + 0.45 * (u / 0.1) : Math.exp(-Math.pow((u - 0.1) / 0.45, 2));
      const flick = 0.72 + 0.4 * Math.abs(Math.sin(t * 11 + i * 1.93 + seed));
      const h = H * prof * flick * L.k;
      // it moves left, so the tips are blown back to the right
      const ang = -Math.PI / 2 + 0.28 + Math.sin(t * 7 + i) * 0.08;
      flameTongue(ctx, front + u * len, base + 2, ang, h, (len / N) * 0.85 * L.wk, t, i + seed, L.outer, L.inner);
    }
  }
  // white-hot root along the leading edge
  const rg = ctx.createRadialGradient(front + 10, base - 6, 0, front + 10, base - 6, H * 0.5);
  rg.addColorStop(0, 'rgba(255,250,220,0.8)');
  rg.addColorStop(1, 'rgba(255,160,40,0)');
  ctx.fillStyle = rg;
  ctx.beginPath(); ctx.arc(front + 10, base - 6, H * 0.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------- the boss

const steel = (ctx: Ctx, x0: number, y0: number, x1: number, y1: number, dark: boolean) => {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  if (dark) {
    g.addColorStop(0, '#7d8590'); g.addColorStop(0.45, '#535a64'); g.addColorStop(1, '#262b31');
  } else {
    g.addColorStop(0, '#d5dbe2'); g.addColorStop(0.4, '#959ea9'); g.addColorStop(1, '#454c55');
  }
  return g;
};
const OUTLINE = '#15181c';

const rivet = (ctx: Ctx, x: number, y: number, r = 2.6) => {
  ctx.fillStyle = '#2a2f36';
  ctx.beginPath(); ctx.arc(x + 0.6, y + 0.8, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e9eef3';
  ctx.beginPath(); ctx.arc(x, y, r * 0.75, 0, Math.PI * 2); ctx.fill();
};

/** A plate: rounded rect in steel with an outline and a soft top sheen. */
const plate = (ctx: Ctx, x: number, y: number, w: number, h: number, r: number, dark: boolean) => {
  ctx.fillStyle = steel(ctx, x, y, x + w, y + h, dark);
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = dark ? 'rgba(200,210,220,0.18)' : 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x + r, y + 3); ctx.lineTo(x + w - r, y + 3); ctx.stroke();
};

export const THIGH = 100;
export const SHIN = 96;
const FOOT_H = 16;

/** How far below the hip a leg's sole sits, for keeping the lowest foot on the floor. */
export const legDrop = (a: number, k: number) => THIGH * Math.cos(a) + SHIN * Math.cos(a + k) + FOOT_H;

/**
 * A leg from the hip: thigh at angle `a` from straight down (+ swings the
 * foot toward the player), knee bend `k` (- folds the shin back). The boot
 * stays level with the floor, tipping its toe up by `toe`.
 */
function drawLeg(ctx: Ctx, a: number, k: number, toe: number, dark: boolean) {
  ctx.save();
  ctx.rotate(a);
  plate(ctx, -19, -6, 38, THIGH + 10, 12, dark);
  rivet(ctx, -10, 14); rivet(ctx, 10, 14);
  // thigh band
  ctx.fillStyle = dark ? '#3a4048' : '#5c646e';
  ctx.fillRect(-19, THIGH * 0.45, 38, 7);
  ctx.translate(0, THIGH);
  ctx.rotate(k);
  plate(ctx, -16, -4, 32, SHIN + 4, 10, dark);
  // greave ridge
  ctx.strokeStyle = dark ? 'rgba(180,190,200,0.25)' : 'rgba(255,255,255,0.45)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-8, 10); ctx.lineTo(-8, SHIN - 12); ctx.stroke();
  // knee cap, over both
  ctx.fillStyle = steel(ctx, -20, -20, 20, 20, dark);
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(-3, 0, 19, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  rivet(ctx, -6, -3, 3.2);
  ctx.translate(0, SHIN);
  ctx.rotate(-(a + k) - toe);
  // iron boot, toe toward the player
  ctx.fillStyle = steel(ctx, -48, -10, 22, FOOT_H, dark);
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-18, -8); ctx.lineTo(18, -8); ctx.lineTo(22, FOOT_H); ctx.lineTo(-50, FOOT_H);
  ctx.quadraticCurveTo(-52, 0, -36, -4); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#20242a'; ctx.fillRect(-50, FOOT_H - 4, 72, 4);
  rivet(ctx, -30, 4); rivet(ctx, 6, 2);
  ctx.restore();
}

/**
 * The attack arm, two-bone IK so the elbow bends like an elbow. Shoulder at
 * the origin, facing -x. `curl` 0 is an open hand, 1 a clenched claw.
 */
export function drawMechArm(
  ctx: Ctx, hx: number, hy: number, L1: number, L2: number, curl: number, tremor: number, t: number,
) {
  let d = Math.hypot(hx, hy);
  const maxD = L1 + L2 - 0.5;
  if (d > maxD) { hx *= maxD / d; hy *= maxD / d; d = maxD; }
  if (d < 1) d = 1;
  const a = Math.atan2(hy, hx);
  const cosB = Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)));
  const upper = a + Math.acos(cosB) * (hx < 0 ? -1 : 1);
  const ex = Math.cos(upper) * L1, ey = Math.sin(upper) * L1;
  const fore = Math.atan2(hy - ey, hx - ex);

  const limb = (x0: number, y0: number, ang: number, len: number, w: number) => {
    ctx.save(); ctx.translate(x0, y0); ctx.rotate(ang);
    plate(ctx, -4, -w, len + 8, w * 2, w * 0.8, false);
    // piston along the underside
    ctx.strokeStyle = '#3a4048'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(len * 0.15, w * 0.55); ctx.lineTo(len * 0.8, w * 0.55); ctx.stroke();
    ctx.strokeStyle = '#c8cfd6'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(len * 0.5, w * 0.55); ctx.lineTo(len * 0.8, w * 0.55); ctx.stroke();
    rivet(ctx, len * 0.15, -w * 0.4); rivet(ctx, len * 0.75, -w * 0.4);
    ctx.restore();
  };
  limb(0, 0, upper, L1, 18);
  limb(ex, ey, fore, L2, 15);
  // elbow joint
  ctx.fillStyle = steel(ctx, ex - 16, ey - 16, ex + 16, ey + 16, false);
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(ex, ey, 16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  rivet(ctx, ex, ey, 3.4);

  // gauntlet: a heavy cuff, a palm and four iron fingers
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(fore);
  ctx.scale(1.35, 1.35);
  plate(ctx, -16, -14, 18, 28, 4, false);
  ctx.fillStyle = '#4b525b';
  ctx.beginPath(); ctx.ellipse(8, 0, 13, 12, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.lineCap = 'round';
  if (curl >= 0.6) {
    // a clenched iron fist: four folded fingers, knuckles forward, the thumb
    // locked across them. `curl` past 0.6 only squeezes it tighter.
    const sq = (curl - 0.6) / 0.4;
    const shakeY = Math.sin(t * 47) * tremor * 1.2;
    ctx.save(); ctx.translate(0, shakeY);
    plate(ctx, 6, -15, 22 - sq * 2, 30, 6, false);
    for (let i = 0; i < 4; i++) {
      const y = -11.5 + i * 7.6;
      const kx = 27 - sq * 2 - Math.abs(i - 1.2) * 0.8;
      // folded finger: a fat rounded segment curled back under the palm
      ctx.fillStyle = steel(ctx, kx - 8, y - 4, kx + 6, y + 4, false);
      ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.ellipse(kx, y, 7, 4.3, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // the knuckle stud
      ctx.fillStyle = '#c8cfd6';
      ctx.beginPath(); ctx.arc(kx + 3.5, y - 1, 1.5, 0, Math.PI * 2); ctx.fill();
      // fingertip tucked back toward the palm
      ctx.strokeStyle = '#3a4048'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(kx - 6, y + 3.2); ctx.lineTo(kx - 1, y + 3.2); ctx.stroke();
    }
    // thumb wrapped over the first two fingers
    const tx0 = 8, ty0 = -14, tx1 = 22 - sq * 2, ty1 = -4 + sq * 1.5;
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 8.5;
    ctx.beginPath(); ctx.moveTo(tx0, ty0); ctx.quadraticCurveTo(18, -17, tx1, ty1); ctx.stroke();
    ctx.strokeStyle = '#8d96a1'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(tx0, ty0); ctx.quadraticCurveTo(18, -17, tx1, ty1); ctx.stroke();
    ctx.restore();
  } else {
    for (let i = 0; i < 4; i++) {
      const spread = (i - 1.5) * (0.32 - curl * 0.26);
      const shake = Math.sin(t * 47 + i * 1.7) * tremor * 0.12;
      const segs = [11 - Math.abs(i - 1.5) * 1.2, 8, 6];
      let x = 16, y = (i - 1.5) * 5.5, ang = spread + shake;
      for (let k = 0; k < 3; k++) {
        const nx = x + Math.cos(ang) * segs[k], ny = y + Math.sin(ang) * segs[k];
        ctx.strokeStyle = OUTLINE; ctx.lineWidth = 7.5 - k * 1.2;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(nx, ny); ctx.stroke();
        ctx.strokeStyle = '#8d96a1'; ctx.lineWidth = 4.5 - k * 1.1;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(nx, ny); ctx.stroke();
        x = nx; y = ny;
        ang += curl * 1.05 + shake;
      }
    }
    const ta = -1.1 + curl * 1.5;
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(6, -9); ctx.lineTo(6 + Math.cos(ta) * 11, -9 + Math.sin(ta) * 11); ctx.stroke();
    ctx.strokeStyle = '#8d96a1'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(6, -9); ctx.lineTo(6 + Math.cos(ta) * 11, -9 + Math.sin(ta) * 11); ctx.stroke();
  }
  ctx.restore();
  return { ex, ey, fore };
}

/** The back arm with his giant wrench, hanging from the shoulder at the origin. */
function drawWrenchArm(ctx: Ctx, swing: number, lift: number) {
  ctx.save();
  ctx.rotate(0.12 + swing * 0.28 - lift * 0.9);
  plate(ctx, -15, -8, 30, 82, 12, true);
  rivet(ctx, 0, 10);
  ctx.translate(0, 74);
  ctx.rotate(-0.35 - lift * 0.6);
  plate(ctx, -13, -4, 26, 70, 10, true);
  ctx.translate(0, 70);
  // the wrench, held in a fist, head down and back
  ctx.save();
  ctx.rotate(0.5);
  const shaftLen = 130;
  ctx.fillStyle = steel(ctx, -6, -40, 6, shaftLen, true);
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.roundRect(-7, -38, 14, shaftLen + 38, 5); ctx.fill(); ctx.stroke();
  // open jaw at the bottom
  ctx.translate(0, shaftLen);
  ctx.beginPath();
  ctx.moveTo(-18, -6); ctx.lineTo(18, -6); ctx.lineTo(22, 26); ctx.lineTo(9, 26); ctx.lineTo(7, 10);
  ctx.lineTo(-7, 10); ctx.lineTo(-9, 26); ctx.lineTo(-22, 26); ctx.closePath();
  ctx.fillStyle = steel(ctx, -20, -6, 20, 26, true); ctx.fill(); ctx.stroke();
  ctx.restore();
  // fist over the shaft
  ctx.fillStyle = steel(ctx, -14, -12, 14, 14, true);
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.roundRect(-14, -10, 28, 24, 7); ctx.fill(); ctx.stroke();
  ctx.restore();
}

export interface MetalPose {
  t: number;
  /** Leg angles, see drawLeg. F is the leg nearer the player. */
  tF: number; kF: number; tB: number; kB: number; toeF: number;
  /** Hip height above the floor (positive up) and how much the upper body leans (+ back). */
  hip: number; lean: number;
  /** Head tilt (+ chin up) and the arm swing, -1..1. */
  nod: number; swing: number;
  /** 0..1: how hot the gouges and the furnace burn. */
  fury: number;
  breathe: number;
}

/** Where, relative to the hip, his attack shoulder is (before lean). */
export const SHOULDER = { x: -64, y: -168 };

/**
 * Body, legs, head and wrench arm. Origin is the floor under his hips. Leaves
 * the context translated and rotated into his chest frame at the attack
 * shoulder, so the caller can draw the IK arm there; the caller restores.
 */
export function drawMetalMan(ctx: Ctx, P: MetalPose) {
  const { t } = P;
  ctx.translate(0, -P.hip);
  // back leg and back arm, darker, behind everything
  ctx.save(); ctx.translate(28, 0); drawLeg(ctx, P.tB, P.kB, 0, true); ctx.restore();
  ctx.save();
  ctx.rotate(P.lean);
  ctx.save(); ctx.translate(66, -166); drawWrenchArm(ctx, -P.swing, 0); ctx.restore();
  ctx.restore();
  // front leg
  ctx.save(); ctx.translate(-24, 0); drawLeg(ctx, P.tF, P.kF, P.toeF, false); ctx.restore();

  // upper body leans from the hips
  ctx.rotate(P.lean);
  const br = 1 + P.breathe * 0.015;
  // pelvis: a skirt of hanging plates
  for (let i = -2; i <= 2; i++) {
    plate(ctx, i * 18 - 10, -4, 22, 40 - Math.abs(i) * 4, 6, i > 0);
    rivet(ctx, i * 18 + 1, 6, 2.2);
  }
  // waist: stacked bands
  for (let i = 0; i < 3; i++) plate(ctx, -40 + i * 2, -24 - i * 16, 80 - i * 4, 18, 6, false);
  // chest: an iron boiler
  ctx.save();
  ctx.translate(0, -112);
  ctx.scale(br, br);
  ctx.fillStyle = steel(ctx, -80, -76, 80, 70, false);
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(-80, -72, 158, 140, [44, 44, 30, 30]); ctx.fill(); ctx.stroke();
  // seam and rivet rows
  ctx.strokeStyle = 'rgba(30,34,40,0.6)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-78, -10); ctx.lineTo(76, -10); ctx.stroke();
  for (let x = -66; x <= 64; x += 16) { rivet(ctx, x, -60); rivet(ctx, x, -2); }
  // the furnace door in his chest, glowing hotter with his fury
  const heat = 0.25 + P.fury * 0.75;
  ctx.fillStyle = '#16181c';
  ctx.beginPath(); ctx.roundRect(-62, 6, 64, 46, 8); ctx.fill();
  const fire = ctx.createRadialGradient(-30, 34, 2, -30, 34, 40);
  fire.addColorStop(0, `rgba(255,230,140,${heat})`);
  fire.addColorStop(0.5, `rgba(255,110,20,${heat * 0.85})`);
  fire.addColorStop(1, 'rgba(120,20,0,0.2)');
  ctx.fillStyle = fire;
  ctx.beginPath(); ctx.roundRect(-58, 10, 56, 38, 6); ctx.fill();
  ctx.strokeStyle = '#2a2f36'; ctx.lineWidth = 4;
  for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(-54 + i * 12, 10); ctx.lineTo(-54 + i * 12, 48); ctx.stroke(); }
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.roundRect(-62, 6, 64, 46, 8); ctx.stroke();
  // pressure gauge
  ctx.fillStyle = '#e8e2cf'; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(40, 26, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  const needle = -2.4 + (0.4 + P.fury * 0.55) * 3.6 + Math.sin(t * 20) * 0.05 * P.fury;
  ctx.strokeStyle = '#b3261e'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(40, 26); ctx.lineTo(40 + Math.cos(needle) * 10, 26 + Math.sin(needle) * 10); ctx.stroke();
  // smokestack vents on the back
  plate(ctx, 52, -96, 18, 34, 4, true);
  ctx.restore();
  // a puff of smoke from the stack now and then
  ctx.save();
  const puff = (t * 0.7) % 1;
  ctx.globalAlpha = (1 - puff) * 0.35;
  ctx.fillStyle = '#6b6f75';
  ctx.beginPath(); ctx.arc(61 + puff * 18, -212 - puff * 60, 8 + puff * 16, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  // head on a short neck
  ctx.save();
  ctx.translate(-4, -190);
  plate(ctx, -14, -18, 28, 24, 5, true);
  ctx.rotate(-P.nod);
  drawHead(ctx, P.fury, t);
  ctx.restore();

  ctx.translate(SHOULDER.x, SHOULDER.y);
}

/**
 * The shoulder plate the attack arm hangs from, drawn after the arm so the
 * top of the arm sits inside it. Call with the context at the shoulder.
 */
export function drawPauldron(ctx: Ctx) {
  ctx.fillStyle = steel(ctx, -38, -34, 34, 30, false);
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(0, -4, 38, 32, -0.25, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // the rim where the arm goes in, a darker band round the bottom
  ctx.strokeStyle = '#3a4048'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.ellipse(0, -4, 31, 25, -0.25, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(0, -4, 30, 24, -0.25, Math.PI * 1.15, Math.PI * 1.7); ctx.stroke();
  rivet(ctx, -18, -20); rivet(ctx, 2, -28); rivet(ctx, 20, -18); rivet(ctx, -24, 4);
}

/** A bucket-shaped iron head with a jutting jaw and three burning gouges down the face. */
function drawHead(ctx: Ctx, fury: number, t: number) {
  // skull: flat top, square jaw thrust toward the player
  ctx.fillStyle = steel(ctx, -50, -110, 46, 0, false);
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-40, -108); ctx.lineTo(30, -108);
  ctx.quadraticCurveTo(46, -106, 46, -88);
  ctx.lineTo(44, -18); ctx.quadraticCurveTo(42, -4, 26, -2);
  ctx.lineTo(-48, -2); ctx.lineTo(-56, -22); ctx.lineTo(-50, -44);
  ctx.lineTo(-50, -96); ctx.quadraticCurveTo(-50, -108, -40, -108);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // brow ridge and jaw hinge
  ctx.fillStyle = '#5c646e';
  ctx.beginPath(); ctx.roundRect(-52, -78, 70, 8, 3); ctx.fill();
  ctx.fillStyle = '#3a4048';
  ctx.beginPath(); ctx.roundRect(-54, -30, 60, 6, 2); ctx.fill();
  rivet(ctx, 30, -40, 4); rivet(ctx, 30, -90, 3); rivet(ctx, -40, -100, 2.4); rivet(ctx, 4, -100, 2.4);
  // sunken eye under the brow
  ctx.fillStyle = '#0f1114';
  ctx.beginPath(); ctx.ellipse(-30, -62, 9, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = `rgba(255,${140 + fury * 90},40,${0.55 + fury * 0.45})`;
  ctx.beginPath(); ctx.arc(-31, -62, 3 + fury * 1.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  // three gouges clawed down the face, from forehead to jaw
  const gouges = [
    { x0: -42, y0: -102, x1: -50, y1: -8 },
    { x0: -26, y0: -104, x1: -32, y1: -6 },
    { x0: -10, y0: -104, x1: -15, y1: -4 },
  ];
  // each gouge is a jagged tear, wide at the top and narrowing to a point
  const tear = (g: typeof gouges[0], w: number) => {
    const n = 7, left: [number, number][] = [], right: [number, number][] = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const x = g.x0 + (g.x1 - g.x0) * u, y = g.y0 + (g.y1 - g.y0) * u;
      const ww = w * (1 - u * 0.75) * (i % 2 ? 0.75 : 1.1);
      left.push([x - ww, y]); right.push([x + ww, y]);
    }
    ctx.beginPath();
    ctx.moveTo(left[0][0], left[0][1]);
    for (const q of left) ctx.lineTo(q[0], q[1]);
    for (const q of right.reverse()) ctx.lineTo(q[0], q[1]);
    ctx.closePath();
  };
  for (const g of gouges) {
    // the torn metal: a dark groove with a bright curled lip
    ctx.fillStyle = '#0b0c0f'; tear(g, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(240,244,248,0.85)'; ctx.lineWidth = 1.4; ctx.stroke();
  }
  // the fire inside them: a steady ember, blazing when he attacks
  ctx.save();
  const glow = 0.65 + fury * 0.35;
  ctx.shadowColor = 'rgba(255,110,20,1)';
  ctx.shadowBlur = 4 + fury * 20;
  for (const g of gouges) {
    const fg = ctx.createLinearGradient(0, g.y0, 0, g.y1);
    fg.addColorStop(0, `rgba(255,${150 + fury * 90},${40 + fury * 120},${glow})`);
    fg.addColorStop(1, `rgba(230,60,10,${glow})`);
    ctx.fillStyle = fg; tear(g, 3 + fury * 1.2); ctx.fill();
  }
  ctx.shadowBlur = 0;
  ctx.globalCompositeOperation = 'lighter';
  if (fury > 0.15) {
    // flames licking up out of the cuts
    gouges.forEach((g, gi) => {
      for (let k = 0; k < 4; k++) {
        const u = (k + 0.5) / 4;
        const x = g.x0 + (g.x1 - g.x0) * u, y = g.y0 + (g.y1 - g.y0) * u;
        const len = (8 + 16 * Math.abs(Math.sin(t * 14 + gi * 2 + k * 1.3))) * fury;
        flameTongue(ctx, x, y, -Math.PI / 2 + 0.35, len, 3.4, t, gi * 4 + k, 'rgba(255,100,10,0.65)', 'rgba(255,220,120,0.85)');
      }
    });
  }
  ctx.restore();
  // mouth: a riveted grille in the jaw
  ctx.fillStyle = '#1a1d22';
  ctx.beginPath(); ctx.roundRect(-50, -22, 34, 10, 2); ctx.fill();
  ctx.strokeStyle = '#7a838e'; ctx.lineWidth = 1.5;
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-46 + i * 8, -22); ctx.lineTo(-46 + i * 8, -12); ctx.stroke(); }
}

// ---------------------------------------------------------------- knights

export type KnightKind = 'bow' | 'sword' | 'horse';

export interface KnightPose {
  kind: KnightKind;
  t: number;
  /** Stride phase and whether they are running flat out. */
  phase: number; running: boolean;
  falling: boolean; crouch: number;
  /** Melee swing 0..1 (0 when not striking). */
  strike: number;
  /** 0..1 as the bow is drawn before a shot. */
  draw: number;
  shield: number; shieldMax: number; shieldFlash: number;
}

/** A knight on foot, feet at the origin, facing +x. 74 px tall before scaling. */
export function drawFootKnight(ctx: Ctx, P: KnightPose) {
  const bow = P.kind === 'bow';
  const swing = Math.sin(P.phase) * (P.running ? 0.85 : 0.5);
  const lean = P.running ? 0.18 : P.strike > 0 ? (P.strike < 0.6 ? -0.15 : 0.22) : 0;
  ctx.rotate(lean);
  const ink = '#16181c';
  const leg = bow ? '#5a3f28' : '#a7b0ba';
  const boot = bow ? '#3a2716' : '#6b737d';
  ctx.lineWidth = 2; ctx.strokeStyle = ink;
  // back arm first when it is the bow-drawing hand
  for (const sgn of [1, -1]) {
    ctx.save(); ctx.translate(sgn * 6, -30);
    ctx.rotate(P.falling ? sgn * 0.25 : P.crouch > 0 ? sgn * 0.35 * P.crouch : swing * sgn);
    ctx.fillStyle = leg;
    ctx.beginPath(); ctx.roundRect(-5, 0, 10, 30, 4); ctx.fill(); ctx.stroke();
    ctx.fillStyle = boot; ctx.fillRect(-5, 25, 13, 5);
    ctx.restore();
  }
  // body: green tunic for the bowman, mail and a red surcoat for the knight
  if (bow) {
    ctx.fillStyle = '#3f6b35';
    ctx.beginPath(); ctx.moveTo(-13, -58); ctx.lineTo(13, -58); ctx.lineTo(16, -26); ctx.lineTo(-16, -26); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#5a3f28'; ctx.fillRect(-14, -38, 28, 4);
    // quiver on the back
    ctx.fillStyle = '#6b4a2e'; ctx.beginPath(); ctx.roundRect(-18, -66, 8, 26, 3); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-16 + i * 2.5, -66); ctx.lineTo(-17 + i * 2.5, -72); ctx.stroke(); }
    ctx.strokeStyle = ink; ctx.lineWidth = 2;
  } else {
    ctx.fillStyle = '#9aa3ad';
    ctx.beginPath(); ctx.roundRect(-14, -58, 28, 32, 6); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#a3262a';
    ctx.beginPath(); ctx.moveTo(-10, -56); ctx.lineTo(10, -56); ctx.lineTo(12, -24); ctx.lineTo(-12, -24); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#e8c547'; ctx.fillRect(-2, -54, 4, 26); ctx.fillRect(-8, -46, 16, 4);
  }
  // head
  if (bow) {
    // a green hood with the face showing
    ctx.fillStyle = '#e0b48c';
    ctx.beginPath(); ctx.arc(2, -68, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#35592c';
    ctx.beginPath(); ctx.moveTo(-11, -58); ctx.quadraticCurveTo(-14, -82, 0, -84); ctx.quadraticCurveTo(10, -84, 12, -72);
    ctx.lineTo(6, -74); ctx.quadraticCurveTo(-2, -76, -2, -62); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(7, -69, 1.4, 0, Math.PI * 2); ctx.fill();
  } else {
    // great helm with a slit and a red plume
    ctx.fillStyle = '#c3cad2';
    ctx.beginPath(); ctx.roundRect(-11, -82, 22, 24, [8, 8, 3, 3]); ctx.fill(); ctx.stroke();
    ctx.fillStyle = ink; ctx.fillRect(1, -73, 10, 3);
    ctx.fillStyle = '#8a929c'; ctx.fillRect(-1, -82, 2, 24);
    ctx.fillStyle = '#c2272d';
    ctx.beginPath(); ctx.moveTo(-2, -82); ctx.quadraticCurveTo(-16 - Math.sin(P.t * 6) * 2, -94, -22, -80);
    ctx.quadraticCurveTo(-12, -86, -2, -80); ctx.closePath(); ctx.fill();
  }
  if (P.falling) {
    ctx.fillStyle = bow ? '#3f6b35' : '#9aa3ad';
    for (const sgn of [1, -1]) { ctx.beginPath(); ctx.roundRect(sgn > 0 ? 8 : -16, -70, 8, 16, 3); ctx.fill(); ctx.stroke(); }
    return;
  }
  if (bow) {
    // bow held out front, string pulled back as the shot builds
    const pull = P.draw;
    ctx.save(); ctx.translate(16, -50);
    ctx.strokeStyle = '#6b4220'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(-8, 0, 20, -1.1, 1.1); ctx.stroke();
    const tx = -8 + Math.cos(1.1) * 20, ty = Math.sin(1.1) * 20;
    ctx.strokeStyle = '#efe6d0'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(tx, -ty); ctx.lineTo(tx - pull * 12, 0); ctx.lineTo(tx, ty); ctx.stroke();
    if (pull > 0.1) {
      ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(tx - pull * 12, 0); ctx.lineTo(tx - pull * 12 + 30, 0); ctx.stroke();
    }
    ctx.restore();
    // arms: one holding the bow, one at the string
    ctx.fillStyle = '#3f6b35'; ctx.strokeStyle = ink; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(2, -54, 18, 7, 3); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.roundRect(-4 - P.draw * 6, -53, 12, 7, 3); ctx.fill(); ctx.stroke();
    return;
  }
  // sword arm: raised behind on the wind-up, brought down on the slash
  const sw2 = P.strike > 0 ? (P.strike < 0.6 ? -2.2 * (P.strike / 0.6) : -2.2 + 3.4 * ((P.strike - 0.6) / 0.4)) : -0.5;
  ctx.save(); ctx.translate(-4, -54); ctx.rotate(sw2);
  ctx.fillStyle = '#9aa3ad'; ctx.beginPath(); ctx.roundRect(-4, 0, 8, 18, 3); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#5a3f28'; ctx.fillRect(-2, 16, 4, 6);
  ctx.fillStyle = '#e8c547'; ctx.fillRect(-7, 21, 14, 3);
  ctx.fillStyle = '#e4e9ee'; ctx.strokeStyle = '#5c646e'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(-2.5, 24); ctx.lineTo(2.5, 24); ctx.lineTo(1, 52); ctx.lineTo(-1, 52); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  // heater shield out front, cracking as it takes hits
  if (P.shield > 0) {
    const push = P.strike > 0.6 ? 6 * Math.sin(((P.strike - 0.6) / 0.4) * Math.PI) : 0;
    ctx.save(); ctx.translate(16 + push, -44);
    ctx.fillStyle = P.shieldFlash > 0 ? '#ffffff' : '#2f4f8f';
    ctx.strokeStyle = '#c9a43a'; ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-6, -20); ctx.lineTo(10, -20); ctx.lineTo(10, 4); ctx.quadraticCurveTo(10, 20, 2, 28);
    ctx.quadraticCurveTo(-6, 20, -6, 4); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#e8c547'; ctx.fillRect(0.5, -16, 3, 34); ctx.fillRect(-3, -6, 10, 3);
    const cracks = Math.floor((1 - P.shield / P.shieldMax) * 4);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1;
    for (let c = 0; c < cracks; c++) {
      ctx.beginPath(); ctx.moveTo(-4, -16 + c * 11); ctx.lineTo(4, -12 + c * 11); ctx.lineTo(0, -7 + c * 11); ctx.stroke();
    }
    ctx.restore();
  }
}

/** A knight on horseback, hooves at the origin, facing +x. About 104 px tall. */
export function drawHorseKnight(ctx: Ctx, P: KnightPose) {
  const ink = '#16181c';
  const gallop = P.phase;
  const rear = P.strike > 0 && P.strike < 0.6 ? Math.sin((P.strike / 0.6) * Math.PI) * 0.12 : 0;
  ctx.rotate(-rear);
  const bodyY = -60 - (P.running ? Math.abs(Math.sin(gallop)) * 4 : 0);
  ctx.lineWidth = 2; ctx.strokeStyle = ink;
  // legs: a gallop, two pairs out of step
  const legsAt = [
    { x: 26, o: 0, far: true }, { x: -24, o: Math.PI * 0.6, far: true },
    { x: 30, o: Math.PI, far: false }, { x: -20, o: Math.PI * 1.6, far: false },
  ];
  const drawHorseLeg = (L: typeof legsAt[0]) => {
    const a = P.falling ? 0.35 * (L.x > 0 ? 1 : -1) : P.crouch > 0 ? 0.3 * P.crouch * (L.x > 0 ? -1 : 1) : Math.sin(gallop + L.o) * (P.running ? 0.6 : 0.35);
    ctx.save(); ctx.translate(L.x, bodyY + 10); ctx.rotate(a);
    ctx.fillStyle = L.far ? '#4a2f1b' : '#6b4428';
    ctx.beginPath(); ctx.roundRect(-4, 0, 8, 26, 3); ctx.fill(); ctx.stroke();
    ctx.translate(0, 24); ctx.rotate(-a * 0.8 + (Math.sin(gallop + L.o) > 0 ? 0.4 : 0) * (P.running ? 1 : 0));
    ctx.beginPath(); ctx.roundRect(-3.5, 0, 7, 22, 3); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1d1d1d'; ctx.fillRect(-4, 20, 9, 5);
    ctx.restore();
  };
  legsAt.filter(l => l.far).forEach(drawHorseLeg);
  // tail
  ctx.fillStyle = '#2a1a10';
  ctx.beginPath(); ctx.moveTo(-40, bodyY - 6);
  ctx.quadraticCurveTo(-58, bodyY + 4 + Math.sin(P.t * 8) * 4, -52, bodyY + 30); ctx.lineTo(-44, bodyY + 6); ctx.closePath(); ctx.fill();
  // body
  ctx.fillStyle = '#7a4e2e';
  ctx.beginPath(); ctx.ellipse(0, bodyY, 44, 19, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // neck and head, reaching forward
  ctx.save(); ctx.translate(32, bodyY - 8); ctx.rotate(-0.75 + (P.running ? Math.sin(gallop * 2) * 0.06 : 0));
  ctx.beginPath(); ctx.roundRect(-8, -34, 18, 40, 7); ctx.fill(); ctx.stroke();
  ctx.translate(2, -32); ctx.rotate(1.2);
  ctx.beginPath(); ctx.roundRect(-6, -8, 30, 15, 6); ctx.fill(); ctx.stroke();
  ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(4, -2, 1.8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2a1a10'; ctx.beginPath(); ctx.moveTo(-6, -8); ctx.lineTo(-2, -15); ctx.lineTo(2, -8); ctx.fill();
  ctx.restore();
  // mane
  ctx.fillStyle = '#2a1a10';
  ctx.beginPath(); ctx.moveTo(22, bodyY - 16); ctx.quadraticCurveTo(36, bodyY - 46, 52, bodyY - 44); ctx.lineTo(42, bodyY - 30); ctx.closePath(); ctx.fill();
  // caparison: a blue and gold cloth over the horse
  ctx.fillStyle = '#25407a';
  ctx.beginPath();
  ctx.moveTo(-38, bodyY - 10); ctx.lineTo(30, bodyY - 12); ctx.lineTo(34, bodyY + 18); ctx.lineTo(-40, bodyY + 18); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#e8c547'; ctx.fillRect(-40, bodyY + 14, 74, 4);
  legsAt.filter(l => !l.far).forEach(drawHorseLeg);
  // the rider
  ctx.save(); ctx.translate(-4, bodyY - 16);
  ctx.fillStyle = '#9aa3ad';
  ctx.beginPath(); ctx.roundRect(-9, -30, 18, 30, 5); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#25407a'; ctx.fillRect(-7, -26, 14, 20);
  ctx.fillStyle = '#e8c547'; ctx.fillRect(-1.5, -26, 3, 20);
  ctx.fillStyle = '#a7b0ba'; ctx.beginPath(); ctx.roundRect(-5, -4, 16, 8, 3); ctx.fill(); ctx.stroke();
  // helm and plume
  ctx.fillStyle = '#c3cad2';
  ctx.beginPath(); ctx.roundRect(-8, -50, 18, 21, [7, 7, 3, 3]); ctx.fill(); ctx.stroke();
  ctx.fillStyle = ink; ctx.fillRect(2, -42, 8, 3);
  ctx.fillStyle = '#e8c547';
  ctx.beginPath(); ctx.moveTo(0, -50); ctx.quadraticCurveTo(-12 - Math.sin(P.t * 7) * 3, -64, -20, -48); ctx.quadraticCurveTo(-10, -54, 0, -48); ctx.closePath(); ctx.fill();
  // the lance, couched, thrust forward on a charge
  const thrust = P.strike > 0.6 ? Math.sin(((P.strike - 0.6) / 0.4) * Math.PI) * 22 : P.strike > 0 ? -P.strike * 10 : 0;
  const dip = P.falling ? -0.6 : P.strike > 0 ? 0.04 : -0.08;
  ctx.save(); ctx.translate(6 + thrust, -18); ctx.rotate(dip);
  ctx.fillStyle = '#8a6a3a'; ctx.strokeStyle = ink; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(-14, -2.5); ctx.lineTo(70, -1); ctx.lineTo(70, 1); ctx.lineTo(-14, 2.5); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#d5dbe2'; ctx.beginPath(); ctx.moveTo(70, -3); ctx.lineTo(84, 0); ctx.lineTo(70, 3); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#25407a'; ctx.beginPath(); ctx.moveTo(4, -6); ctx.lineTo(4, 6); ctx.lineTo(-4, 4); ctx.lineTo(-4, -4); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();
}

/** An arrow in flight, pointing along +x or -x. */
export function drawArrow(ctx: Ctx, x: number, y: number, dir: number) {
  ctx.save();
  ctx.translate(x, y); ctx.scale(dir, 1);
  ctx.strokeStyle = '#7a5a30'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-22, 0); ctx.lineTo(4, 0); ctx.stroke();
  ctx.fillStyle = '#b8c0c8';
  ctx.beginPath(); ctx.moveTo(4, -3); ctx.lineTo(11, 0); ctx.lineTo(4, 3); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#d9d2c0';
  ctx.beginPath(); ctx.moveTo(-22, 0); ctx.lineTo(-27, -4); ctx.lineTo(-17, 0); ctx.lineTo(-27, 4); ctx.closePath(); ctx.fill();
  ctx.restore();
}

export { clamp01, easeOut };
