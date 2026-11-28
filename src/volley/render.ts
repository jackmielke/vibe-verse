/**
 * VOLT VOLLEY: drawing. Canvas 2D, so it costs nothing on a phone and
 * `page.screenshot()` works in the sandbox.
 *
 * The court is portrait in game coordinates. On a portrait screen it is drawn
 * as it is (player one at the bottom); on a landscape screen it is turned a
 * quarter so player one is on the left. `View` holds that choice, and
 * `toCourt` is its inverse, for fingers.
 */
import { BALL_R, PADDLE_T, PADDLE_W, W, paddleY, type Game, type Side } from "./game";

export const COLORS: [string, string] = ["#38e8ff", "#ff3fd1"];
export const BALL = "#fff6c2";
export const HOT = "#ffb13b";

export interface View {
  /** CSS pixels. */
  width: number;
  height: number;
  dpr: number;
  /** Court units to CSS pixels. */
  s: number;
  ox: number;
  oy: number;
  /** Turned a quarter: player one on the left. */
  sideways: boolean;
  H: number;
}

/** The court length that best fills a screen of this shape. */
export function courtLength(width: number, height: number): number {
  const long = Math.max(width, height);
  const short = Math.min(width, height);
  return Math.max(13, Math.min(21, (W * long) / short));
}

/** `top` is CSS pixels kept clear at the top, for the global Home button. */
export function fitView(width: number, height: number, dpr: number, H: number, top = 0): View {
  const sideways = width > height;
  const along = sideways ? width : height - top;
  const across = sideways ? height - top : width;
  const pad = 0.94;
  const s = Math.min((along * pad) / H, (across * pad) / W);
  const courtAlong = H * s;
  const courtAcross = W * s;
  const ox = sideways ? (width - courtAlong) / 2 : (width - courtAcross) / 2;
  const oy = top + (sideways ? (height - top - courtAcross) / 2 : (height - top - courtAlong) / 2);
  return { width, height, dpr, s, ox, oy, sideways, H };
}

/** Game coordinates to screen pixels. */
export function toScreen(v: View, x: number, y: number): [number, number] {
  return v.sideways ? [v.ox + (v.H - y) * v.s, v.oy + x * v.s] : [v.ox + x * v.s, v.oy + y * v.s];
}

/** A screen point to the court's x, and which player's half it is in. */
export function toCourt(v: View, sx: number, sy: number): { x: number; side: Side } {
  if (v.sideways) return { x: (sy - v.oy) / v.s, side: sx < v.width / 2 ? 0 : 1 };
  return { x: (sx - v.ox) / v.s, side: sy > v.height / 2 ? 0 : 1 };
}

function courtTransform(ctx: CanvasRenderingContext2D, v: View, shakeX: number, shakeY: number) {
  const d = v.dpr;
  if (v.sideways) ctx.setTransform(0, v.s * d, -v.s * d, 0, (v.ox + v.H * v.s + shakeX) * d, (v.oy + shakeY) * d);
  else ctx.setTransform(v.s * d, 0, 0, v.s * d, (v.ox + shakeX) * d, (v.oy + shakeY) * d);
}

export interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
}

export interface Fx {
  sparks: Spark[];
  trail: Array<[number, number]>;
  shake: number;
  /** Seconds since the last point, per side, for the score pop. */
  scored: [number, number];
  /** Seconds since overdrive began. */
  od: number;
  /** A ring that grows from a hit. */
  rings: Array<{ x: number; y: number; age: number; color: string }>;
}

export const newFx = (): Fx => ({ sparks: [], trail: [], shake: 0, scored: [9, 9], od: 9, rings: [] });

export function burst(fx: Fx, x: number, y: number, color: string, n: number, speed: number, seed = Math.random) {
  for (let i = 0; i < n; i++) {
    const a = seed() * Math.PI * 2;
    const sp = speed * (0.3 + seed() * 0.9);
    const max = 0.25 + seed() * 0.35;
    fx.sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: max, max, color });
  }
  if (fx.sparks.length > 220) fx.sparks.splice(0, fx.sparks.length - 220);
}

export function stepFx(fx: Fx, g: Game, dt: number) {
  for (const sp of fx.sparks) {
    sp.x += sp.vx * dt;
    sp.y += sp.vy * dt;
    sp.vx *= Math.exp(-3 * dt);
    sp.vy *= Math.exp(-3 * dt);
    sp.life -= dt;
  }
  fx.sparks = fx.sparks.filter((s) => s.life > 0);
  for (const r of fx.rings) r.age += dt;
  fx.rings = fx.rings.filter((r) => r.age < 0.45);
  fx.shake = Math.max(0, fx.shake - dt * 2.5);
  fx.scored[0] += dt;
  fx.scored[1] += dt;
  fx.od = g.overdrive ? fx.od + dt : 9;
  if (g.ball.live) {
    fx.trail.push([g.ball.x, g.ball.y]);
    if (fx.trail.length > 14) fx.trail.shift();
  } else fx.trail.length = 0;
}

function glowLine(ctx: CanvasRenderingContext2D, color: string, width: number, blur: number, path: () => void) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
  ctx.lineWidth = width;
  ctx.beginPath();
  path();
  ctx.stroke();
  ctx.restore();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export interface DrawOpts {
  /** Names for each side, written by its own end. */
  labels: [string, string];
  /** Big hints ("drag here") in each half before the first serve. */
  hints: boolean;
  /** Turn player two's writing to face them (portrait, two people). */
  faceTop: boolean;
  time: number;
}

export function drawFrame(ctx: CanvasRenderingContext2D, v: View, g: Game, fx: Fx, o: DrawOpts) {
  const d = v.dpr;
  const s = v.s;
  ctx.setTransform(d, 0, 0, d, 0, 0);
  // Backdrop: deep violet with a soft bloom from each end.
  ctx.fillStyle = "#07031a";
  ctx.fillRect(0, 0, v.width, v.height);
  const [b0x, b0y] = toScreen(v, W / 2, g.H);
  const [b1x, b1y] = toScreen(v, W / 2, 0);
  const R = Math.max(v.width, v.height) * 0.7;
  for (const [bx, by, c] of [[b0x, b0y, "rgba(56,232,255,0.16)"], [b1x, b1y, "rgba(255,63,209,0.16)"]] as const) {
    const gr = ctx.createRadialGradient(bx, by, 0, bx, by, R);
    gr.addColorStop(0, c);
    gr.addColorStop(1, "rgba(7,3,26,0)");
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, v.width, v.height);
  }

  const shakeA = fx.shake * fx.shake * 9;
  const sx = (Math.sin(o.time * 91) * shakeA) | 0;
  const sy = (Math.cos(o.time * 77) * shakeA) | 0;
  courtTransform(ctx, v, sx, sy);
  const px = 1 / s; // one CSS pixel in court units

  // Floor grid.
  ctx.save();
  ctx.strokeStyle = "rgba(140,90,255,0.13)";
  ctx.lineWidth = px;
  ctx.beginPath();
  for (let x = 0; x <= W + 1e-6; x += W / 6) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, g.H);
  }
  const rows = Math.round(g.H / (W / 6));
  for (let i = 0; i <= rows; i++) {
    const y = (g.H * i) / rows;
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
  }
  ctx.stroke();
  ctx.restore();

  // Each half tinted toward its owner.
  for (const side of [0, 1] as const) {
    const y0 = side === 0 ? g.H / 2 : 0;
    const gr = ctx.createLinearGradient(0, side === 0 ? g.H : 0, 0, g.H / 2);
    gr.addColorStop(0, side === 0 ? "rgba(56,232,255,0.10)" : "rgba(255,63,209,0.10)");
    gr.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gr;
    ctx.fillRect(0, y0, W, g.H / 2);
  }

  // Score numerals, huge and faint, in each half, facing their player.
  for (const side of [0, 1] as const) {
    const pop = Math.max(0, 1 - fx.scored[side] / 0.6);
    const cy = side === 0 ? g.H * 0.72 : g.H * 0.28;
    ctx.save();
    ctx.translate(W / 2, cy);
    // In court space "up" already points from player one's end to the centre,
    // so only player two's numeral turns round to face them.
    // Against the computer on a phone held sideways, both read upright instead.
    if (v.sideways && !o.faceTop) ctx.rotate(-Math.PI / 2);
    else if (side === 1 && (o.faceTop || v.sideways)) ctx.rotate(Math.PI);
    const size = Math.min(W, g.H / 2) * 0.55 * (1 + pop * 0.25);
    ctx.font = `900 ${size}px ui-rounded, "SF Pro Rounded", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.globalAlpha = 0.16 + pop * 0.6;
    ctx.fillStyle = COLORS[side];
    ctx.shadowColor = COLORS[side];
    ctx.shadowBlur = 30 * pop;
    ctx.fillText(String(g.score[side]), 0, 0);
    ctx.restore();
  }

  // Centre line: dashed, and it pulses in overdrive.
  const odPulse = g.overdrive ? 0.5 + 0.5 * Math.sin(o.time * 14) : 0;
  ctx.save();
  ctx.setLineDash([0.32, 0.26]);
  glowLine(ctx, g.overdrive ? HOT : "rgba(220,200,255,0.55)", 0.07, 10 + odPulse * 18, () => {
    ctx.moveTo(0, g.H / 2);
    ctx.lineTo(W, g.H / 2);
  });
  ctx.restore();
  glowLine(ctx, "rgba(220,200,255,0.4)", 0.05, 8, () => ctx.arc(W / 2, g.H / 2, 1.1, 0, Math.PI * 2));

  // Side rails, and the two goal lines in their owners' colours.
  glowLine(ctx, "#a66bff", 0.09, 16, () => {
    ctx.moveTo(0, 0);
    ctx.lineTo(0, g.H);
    ctx.moveTo(W, 0);
    ctx.lineTo(W, g.H);
  });
  glowLine(ctx, COLORS[0], 0.06, 14, () => {
    ctx.moveTo(0, g.H);
    ctx.lineTo(W, g.H);
  });
  glowLine(ctx, COLORS[1], 0.06, 14, () => {
    ctx.moveTo(0, 0);
    ctx.lineTo(W, 0);
  });

  // Rings from hits.
  for (const r of fx.rings) {
    const k = r.age / 0.45;
    ctx.save();
    ctx.globalAlpha = 1 - k;
    glowLine(ctx, r.color, 0.06, 12, () => ctx.arc(r.x, r.y, 0.3 + k * 1.6, 0, Math.PI * 2));
    ctx.restore();
  }

  // Paddles.
  for (const side of [0, 1] as const) {
    const p = g.paddles[side];
    const y = paddleY(g, side);
    const flash = Math.max(0, 1 - p.flash / 0.18);
    ctx.save();
    ctx.shadowColor = COLORS[side];
    ctx.shadowBlur = 22 + flash * 30;
    ctx.fillStyle = COLORS[side];
    roundRect(ctx, p.x - PADDLE_W / 2, y - PADDLE_T / 2, PADDLE_W, PADDLE_T, PADDLE_T / 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 0.55 + flash * 0.45;
    ctx.fillStyle = "#ffffff";
    roundRect(ctx, p.x - PADDLE_W / 2 + 0.18, y - 0.06, PADDLE_W - 0.36, 0.12, 0.06);
    ctx.fill();
    ctx.restore();
  }

  // Trail, then the ball.
  const ball = g.ball;
  const hot = g.overdrive;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < fx.trail.length; i++) {
    const [tx, ty] = fx.trail[i];
    const k = (i + 1) / fx.trail.length;
    ctx.globalAlpha = k * 0.35;
    ctx.fillStyle = hot ? HOT : "#c9b6ff";
    ctx.beginPath();
    ctx.arc(tx, ty, BALL_R * (0.4 + k * 0.6), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  if (ball.live || g.winner === null) {
    const waiting = !ball.live;
    const blink = waiting ? 0.35 + 0.65 * Math.abs(Math.sin(o.time * 5)) : 1;
    ctx.save();
    ctx.globalAlpha = blink;
    ctx.shadowColor = hot ? HOT : BALL;
    ctx.shadowBlur = hot ? 34 + odPulse * 20 : 24;
    ctx.fillStyle = hot ? "#fff0d0" : BALL;
    ctx.beginPath();
    ctx.arc(waiting ? W / 2 : ball.x, waiting ? g.H / 2 : ball.y, BALL_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Sparks.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const sp of fx.sparks) {
    ctx.globalAlpha = Math.max(0, sp.life / sp.max);
    ctx.fillStyle = sp.color;
    ctx.fillRect(sp.x - 0.05, sp.y - 0.05, 0.1, 0.1);
  }
  ctx.restore();

  // Words, in screen space so they stay upright for whoever reads them.
  ctx.setTransform(d, 0, 0, d, 0, 0);
  for (const side of [0, 1] as const) {
    // One player holding the phone sideways: names in the top corners, upright.
    const corner = v.sideways && !o.faceTop;
    const ly = corner ? (side === 0 ? g.H - 0.25 : 0.25) : side === 0 ? g.H - 0.45 : 0.45;
    const [lx, lyS] = toScreen(v, corner ? 0.4 : W / 2, ly);
    ctx.save();
    ctx.translate(lx, lyS);
    if (v.sideways && o.faceTop) ctx.rotate(side === 0 ? Math.PI / 2 : -Math.PI / 2);
    else if (side === 1 && o.faceTop) ctx.rotate(Math.PI);
    ctx.font = `800 ${Math.max(10, s * 0.34)}px ui-rounded, system-ui, sans-serif`;
    ctx.textAlign = corner ? (side === 0 ? "left" : "right") : "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS[side];
    ctx.globalAlpha = 0.85;
    ctx.fillText(o.labels[side].toUpperCase(), 0, 0);
    if (o.hints) {
      const bob = Math.sin(o.time * 4) * s * 0.12;
      ctx.globalAlpha = 0.6 + 0.4 * Math.sin(o.time * 4);
      ctx.font = `800 ${Math.max(13, s * 0.5)}px ui-rounded, system-ui, sans-serif`;
      ctx.fillStyle = "#ffffff";
      ctx.fillText("◀  slide here  ▶", 0, -s * 2.4 + bob);
    }
    ctx.restore();
  }

  if (g.overdrive && fx.od < 1.4) {
    const [cx, cy] = toScreen(v, W / 2, g.H / 2);
    const k = fx.od / 1.4;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = 1 - k;
    ctx.font = `900 ${s * (0.9 + k * 0.4)}px ui-rounded, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = HOT;
    ctx.shadowColor = HOT;
    ctx.shadowBlur = 24;
    ctx.fillText("OVERDRIVE", 0, -s * 0.9);
    if (o.faceTop && !v.sideways) {
      ctx.rotate(Math.PI);
      ctx.fillText("OVERDRIVE", 0, -s * 0.9);
    }
    ctx.restore();
  }
}
