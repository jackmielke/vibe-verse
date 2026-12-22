/**
 * VIBEY PINBALL: drawing. Canvas 2D, two layers.
 *
 * The playfield art (the circuit board, Vibey's painted body, the gears,
 * labels and rails) never changes, so it is painted once into an offscreen
 * canvas at the screen's scale (`paintPlayfield`) and copied each frame. On
 * top go the things that move or light: lamps, bumpers, Vibey's head (whose
 * goggles follow the ball), flippers, the plunger, balls and sparks. The
 * backglass (score, ball in play, callouts) is drawn on the same canvas, in a
 * strip above the table on a phone or a panel beside it on a wide screen.
 */
import {
  ARC, BALL_R, BUMPERS, CX, FLIP_L, FLIP_R, H, KICKBACKS, LADDER, LANES, LANE_POSTS, LANE_X, LANE_Y, POSTS,
  SHOOTER, SIDE_ROLLS, SLINGS, TARGETS, VIBEY, W, WALLS, DUNK, TANK, DISC,
} from "./table";
import {
  BALLS_PER_GAME, DUNK_TIME, RATINGS, ballInLane, flipperDir, type Game, type GameEvent,
} from "./game";

export const COLORS = {
  ink: "#070420",
  navy: "#0d0838",
  violet: "#2b0d63",
  cyan: "#38e8ff",
  magenta: "#ff3fd1",
  gold: "#ffd23f",
  mint: "#5dffb0",
  white: "#f4f6ff",
  chrome: "#c9d2e6",
};

export interface View {
  width: number;
  height: number;
  dpr: number;
  /** Table units to CSS pixels. */
  s: number;
  ox: number;
  oy: number;
  /** Where the backglass goes. */
  glass: { x: number; y: number; w: number; h: number; side: boolean };
  /** A wide screen also gets an instruction card on the right. */
  card: { x: number; y: number; w: number; h: number } | null;
}

/** Room at the top left for the site's floating Home button. */
export const HOME_W = 116;
/** Room at the top right for the sound and pause buttons on a phone. */
export const BUTTONS_W = 92;

export function fitView(width: number, height: number, dpr: number): View {
  const wide = width / height > 1.05 && width >= 760;
  if (wide) {
    const s = Math.min((height - 16) / H, (width * 0.5) / W);
    const tw = W * s;
    const ox = (width - tw) / 2;
    const side = Math.min(ox - 24, 360);
    const glass = { x: ox - side - 14, y: Math.max(64, height * 0.08), w: side, h: Math.min(height * 0.62, side * 1.25), side: true };
    const card = side > 180 ? { x: ox + tw + 14, y: glass.y, w: side, h: Math.min(height - glass.y - 20, side * 1.3) } : null;
    return { width, height, dpr, s, ox, oy: (height - H * s) / 2, glass, card };
  }
  const gh = Math.max(64, Math.min(112, height * 0.1));
  const s = Math.min((width - 8) / W, (height - gh - 10) / H);
  const tw = W * s;
  return {
    width, height, dpr, s,
    ox: (width - tw) / 2,
    oy: gh + 6,
    glass: { x: 0, y: 0, w: width, h: gh, side: false },
    card: null,
  };
}

/** A CSS-pixel point to table units. */
export const toTable = (vw: View, x: number, y: number) => ({ x: (x - vw.ox) / vw.s, y: (y - vw.oy) / vw.s });

// ---- Effects --------------------------------------------------------------------
interface Spark { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number }
interface Float { x: number; y: number; text: string; life: number; color: string }
export interface Fx {
  sparks: Spark[];
  floats: Float[];
  shake: number;
  flash: number;
  /** What Vibey is saying in his speech bubble, and for how much longer. */
  quip: { text: string; life: number } | null;
  /** Recent positions of each ball, for the motion trail. */
  trails: Map<number, { x: number; y: number }[]>;
}
export const newFx = (): Fx => ({ sparks: [], floats: [], shake: 0, flash: 0, quip: null, trails: new Map() });

/** Vibey's lines, picked at random for each kind of moment. */
const QUIPS: Record<string, string[]> = {
  vibey: ["Boop!", "Hey, that tickles!", "Again! Again!", "My circuits!", "Wheee!", "Beep boop!"],
  jackpot: ["JACKPOT!", "Cha-ching!", "Ten thousand!"],
  boost: ["BOOST MODE!", "Two balls, zero chill!", "Here, take another!"],
  vibe: ["V-I-B-E! Yes!", "Full vibes!", "Lanes complete!"],
  drain: ["Aww, beep...", "Next one's ours!", "Oof. Shake it off!", "Sad beep."],
  save: ["Gotcha!", "Not on my watch!"],
  kick: ["Kickback, go!", "Boing!"],
  extra: ["Extra ball!", "Beep beep, shoot again!"],
  skill: ["Nice shot!", "Skill shot, wow!"],
  mult: ["Bonus power up!", "Multiplier!"],
  disc: ["Spin cycle!", "Round and round!", "Vortex!"],
  dunk: ["SPLOOSH!", "Cold! Cold!", "Glub glub!", "I can't swim!"],
};
const quip = (fx: Fx, kind: string, chance = 1) => {
  const list = QUIPS[kind];
  if (!list || Math.random() > chance) return;
  if (fx.quip && fx.quip.life > 1 && chance < 1) return; // let the last line finish
  fx.quip = { text: list[Math.floor(Math.random() * list.length)], life: 1.8 };
};

const burst = (fx: Fx, x: number, y: number, color: string, n: number, speed = 260, size = 3) => {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = speed * (0.35 + Math.random() * 0.8);
    const max = 0.25 + Math.random() * 0.35;
    fx.sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: max, max, color, size });
  }
  if (fx.sparks.length > 400) fx.sparks.splice(0, fx.sparks.length - 400);
};

const float = (fx: Fx, x: number, y: number, text: string, color = COLORS.gold) => {
  fx.floats.push({ x, y, text, life: 0.9, color });
  if (fx.floats.length > 24) fx.floats.shift();
};

/** Turn game events into sparks and floating scores. */
export function eventFx(fx: Fx, e: GameEvent) {
  switch (e.k) {
    case "disc":
      burst(fx, e.x, e.y, COLORS.magenta, 10, 220);
      float(fx, e.x, e.y - 12, "100", COLORS.magenta);
      quip(fx, "disc", 0.3);
      break;
    case "bumper":
      burst(fx, e.x, e.y, e.big ? COLORS.gold : COLORS.cyan, e.big ? 14 : 8);
      float(fx, e.x, e.y - 10, e.big ? "1,000" : "100", e.big ? COLORS.gold : COLORS.cyan);
      break;
    case "sling":
      burst(fx, e.x, e.y, COLORS.magenta, 6, 200, 2);
      break;
    case "target":
      burst(fx, e.x, e.y, COLORS.gold, 10);
      float(fx, e.x, e.y, "500");
      break;
    case "vibey":
      burst(fx, e.x, e.y, e.jackpot ? COLORS.gold : COLORS.mint, e.jackpot ? 40 : 14, e.jackpot ? 420 : 260);
      float(fx, VIBEY.c.x, VIBEY.c.y - 50, e.jackpot ? "JACKPOT 10,000" : "1,000", e.jackpot ? COLORS.gold : COLORS.mint);
      fx.shake = Math.max(fx.shake, e.jackpot ? 6 : 2);
      break;
    case "dunk":
      // The bullseye flashes and the tank throws water everywhere.
      burst(fx, DUNK.c.x, DUNK.c.y, COLORS.gold, 16, 300);
      burst(fx, VIBEY.c.x, TANK.water, "#7fd4ff", e.master ? 60 : 36, e.master ? 520 : 400, 3);
      float(fx, VIBEY.c.x, VIBEY.c.y - 56, e.master ? "DUNK MASTER 25,000" : e.big ? "DUNKED 15,000" : "DUNKED 5,000", e.master ? COLORS.gold : "#7fd4ff");
      fx.shake = Math.max(fx.shake, e.master ? 8 : 5);
      if (e.master) fx.flash = 1;
      break;
    case "splash":
      burst(fx, DUNK.c.x, DUNK.c.y, "#7fd4ff", 8, 200);
      float(fx, DUNK.c.x, DUNK.c.y - 22, "500", "#7fd4ff");
      break;
    case "lane":
      burst(fx, e.x, e.y, COLORS.cyan, 10, 180);
      float(fx, e.x, e.y + 20, "1,000", COLORS.cyan);
      break;
    case "roll":
      burst(fx, e.x, e.y, COLORS.mint, 8, 160);
      break;
    case "kick":
      burst(fx, e.x, e.y, COLORS.gold, 18, 320);
      fx.shake = Math.max(fx.shake, 4);
      break;
    case "vibe":
      for (const l of LANES) burst(fx, l.c.x, l.c.y, COLORS.gold, 18, 340);
      fx.flash = 1;
      fx.shake = 5;
      break;
    case "boost":
      burst(fx, VIBEY.c.x, VIBEY.c.y, COLORS.magenta, 50, 460, 4);
      fx.flash = 1;
      fx.shake = 8;
      break;
    case "drain":
      fx.shake = Math.max(fx.shake, 3);
      break;
    case "extra":
      fx.flash = 0.8;
      break;
    case "skill":
      float(fx, CX, 190, "SKILL SHOT 5,000", COLORS.gold);
      break;
    default:
      break;
  }
}

/** Vibey's spoken reaction to an event, separate from the sparks. */
export function eventQuip(fx: Fx, e: GameEvent) {
  switch (e.k) {
    case "vibey": quip(fx, e.jackpot ? "jackpot" : "vibey", e.jackpot ? 1 : 0.7); break;
    case "boost": quip(fx, "boost"); break;
    case "vibe": quip(fx, "vibe"); break;
    case "drain": quip(fx, "drain"); break;
    case "save": quip(fx, "save"); break;
    case "kick": quip(fx, "kick"); break;
    case "extra": quip(fx, "extra"); break;
    case "skill": quip(fx, "skill"); break;
    case "mult": quip(fx, "mult"); break;
    default:
      if ((e.k as string) === "dunk") quip(fx, "dunk");
      break;
  }
}

export function stepFx(fx: Fx, dt: number) {
  if (fx.quip) {
    fx.quip.life -= dt;
    if (fx.quip.life <= 0) fx.quip = null;
  }
  for (const s of fx.sparks) {
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.vx *= 1 - 3 * dt;
    s.vy *= 1 - 3 * dt;
    s.life -= dt;
  }
  fx.sparks = fx.sparks.filter((s) => s.life > 0);
  for (const f of fx.floats) {
    f.y -= 50 * dt;
    f.life -= dt;
  }
  fx.floats = fx.floats.filter((f) => f.life > 0);
  fx.shake = Math.max(0, fx.shake - dt * 20);
  fx.flash = Math.max(0, fx.flash - dt * 2.2);
}

// ---- The playfield art (painted once) --------------------------------------------------
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function bolt(c: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  c.beginPath();
  c.moveTo(x + 0.15 * s, y - 0.5 * s);
  c.lineTo(x - 0.25 * s, y + 0.05 * s);
  c.lineTo(x + 0.02 * s, y + 0.05 * s);
  c.lineTo(x - 0.12 * s, y + 0.5 * s);
  c.lineTo(x + 0.28 * s, y - 0.08 * s);
  c.lineTo(x + 0.02 * s, y - 0.08 * s);
  c.closePath();
  c.fillStyle = color;
  c.fill();
}

function gear(c: CanvasRenderingContext2D, x: number, y: number, r: number, teeth: number, color: string) {
  c.beginPath();
  for (let i = 0; i < teeth * 2; i++) {
    const a0 = (i / (teeth * 2)) * Math.PI * 2;
    const a1 = ((i + 1) / (teeth * 2)) * Math.PI * 2;
    const rr = i % 2 === 0 ? r : r * 0.82;
    c.lineTo(x + Math.cos(a0) * rr, y + Math.sin(a0) * rr);
    c.lineTo(x + Math.cos(a1) * rr, y + Math.sin(a1) * rr);
  }
  c.closePath();
  c.fillStyle = color;
  c.fill();
}

/** Clip to the playfield's outline: the round top and the walls. */
function fieldPath(c: CanvasRenderingContext2D) {
  c.beginPath();
  c.arc(ARC.cx, ARC.cy, ARC.r, Math.PI, Math.PI * 2);
  c.lineTo(ARC.cx + ARC.r, H + 10);
  c.lineTo(ARC.cx - ARC.r, H + 10);
  c.closePath();
}

export function paintPlayfield(vw: View): HTMLCanvasElement {
  const el = document.createElement("canvas");
  const k = vw.s * vw.dpr;
  el.width = Math.ceil(W * k);
  el.height = Math.ceil(H * k);
  const c = el.getContext("2d")!;
  c.scale(k, k);
  const rnd = seeded(7);

  // Cabinet wood/side rails outside the field.
  c.fillStyle = "#14082e";
  c.fillRect(0, 0, W, H);

  c.save();
  fieldPath(c);
  c.clip();

  // Deep space to electric violet.
  const bg = c.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#120a4a");
  bg.addColorStop(0.45, "#1d0c5a");
  bg.addColorStop(1, "#0a0630");
  c.fillStyle = bg;
  c.fillRect(0, 0, W, H);

  // A glow behind the bumpers and behind Vibey.
  const glow = (x: number, y: number, r: number, color: string) => {
    const gr = c.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, color);
    gr.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = gr;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  };
  glow(CX, 300, 220, "rgba(255,63,209,0.22)");
  glow(CX, 620, 260, "rgba(56,232,255,0.18)");

  // Circuit-board traces, the robot's insides.
  c.lineCap = "round";
  for (let i = 0; i < 70; i++) {
    let x = 20 + rnd() * 500;
    let y = 40 + rnd() * 920;
    c.beginPath();
    c.moveTo(x, y);
    const segs = 2 + Math.floor(rnd() * 4);
    for (let j = 0; j < segs; j++) {
      const dir = Math.floor(rnd() * 8);
      const len = 20 + rnd() * 60;
      const ang = (dir * Math.PI) / 4;
      x += Math.round(Math.cos(ang)) * len;
      y += Math.round(Math.sin(ang)) * len;
      c.lineTo(x, y);
    }
    const col = rnd() < 0.6 ? "rgba(56,232,255,0.16)" : "rgba(255,63,209,0.14)";
    c.strokeStyle = col;
    c.lineWidth = 2;
    c.stroke();
    c.beginPath();
    c.arc(x, y, 3.2, 0, Math.PI * 2);
    c.fillStyle = col.replace(/0\.1\d\)/, "0.35)");
    c.fill();
  }
  // Stars.
  for (let i = 0; i < 160; i++) {
    const x = rnd() * W, y = rnd() * H;
    c.fillStyle = `rgba(255,255,255,${0.15 + rnd() * 0.5})`;
    c.fillRect(x, y, 1.4, 1.4);
  }

  // Big gears turning behind the bumpers (painted still; the caps spin).
  gear(c, CX - 72, 262, 62, 12, "rgba(255,210,63,0.16)");
  gear(c, CX + 72, 262, 62, 12, "rgba(255,210,63,0.16)");
  gear(c, CX, 348, 66, 14, "rgba(255,210,63,0.2)");

  // Lightning bolts fanned out from the middle, like a power surge.
  const bolts: [number, number, number, number][] = [
    [96, 330, 44, -0.4], [428, 330, 44, 0.4], [110, 560, 40, -0.2], [416, 560, 40, 0.2],
    [70, 230, 30, -0.6], [452, 230, 30, 0.6],
  ];
  for (const [x, y, s, r] of bolts) {
    c.save();
    c.translate(x, y);
    c.rotate(r);
    bolt(c, 0, 0, s * 1.15, "rgba(255,210,63,0.25)");
    bolt(c, 0, 0, s, "rgba(255,210,63,0.75)");
    c.restore();
  }

  // ---- Vibey's painted body: an egg, arms out to the slings, and the charge
  // meter (the bonus ladder) on his belly.
  c.save();
  // Arms.
  c.strokeStyle = "#dfe6f7";
  c.lineWidth = 16;
  c.lineCap = "round";
  c.beginPath();
  c.moveTo(CX - 52, 640);
  c.quadraticCurveTo(CX - 110, 640, CX - 128, 590);
  c.moveTo(CX + 52, 640);
  c.quadraticCurveTo(CX + 110, 640, CX + 128, 590);
  c.stroke();
  c.fillStyle = "#dfe6f7";
  for (const sx of [-1, 1]) {
    c.beginPath();
    c.arc(CX + sx * 130, 584, 13, 0, Math.PI * 2);
    c.fill();
  }
  // Egg body.
  c.beginPath();
  c.ellipse(CX, 712, 66, 128, 0, 0, Math.PI * 2);
  const eg = c.createLinearGradient(CX - 66, 0, CX + 66, 0);
  eg.addColorStop(0, "#b8c2dc");
  eg.addColorStop(0.35, "#f6f8ff");
  eg.addColorStop(1, "#9aa5c4");
  c.fillStyle = eg;
  c.fill();
  c.lineWidth = 3;
  c.strokeStyle = "rgba(20,20,40,0.5)";
  c.stroke();
  // The battery panel.
  roundRect(c, CX - 30, LADDER[9].y - 16, 60, LADDER[0].y - LADDER[9].y + 32, 10);
  c.fillStyle = "#15122c";
  c.fill();
  c.strokeStyle = COLORS.cyan;
  c.lineWidth = 2;
  c.stroke();
  roundRect(c, CX - 10, LADDER[9].y - 24, 20, 8, 3);
  c.fillStyle = COLORS.cyan;
  c.fill();
  c.restore();

  // Ladder numbers beside the lamps.
  c.font = "bold 9px ui-monospace, Menlo, monospace";
  c.textAlign = "right";
  c.textBaseline = "middle";

  c.textAlign = "center";
  c.font = "bold 11px ui-rounded, system-ui, sans-serif";
  c.fillStyle = "#1a1636";
  c.font = "900 8px ui-rounded, system-ui, sans-serif";
  c.fillText("CHARGE", CX, LADDER[0].y + 26);
  // Multiplier labels.
  c.font = "900 13px ui-rounded, system-ui, sans-serif";
  c.fillStyle = "rgba(255,255,255,0.35)";

  // ---- Top: the VIBE lanes.
  for (let i = 0; i < 4; i++) {
    const x0 = LANE_POSTS[i] + 6, x1 = LANE_POSTS[i + 1] - 6;
    const lg = c.createLinearGradient(0, LANE_Y.top, 0, LANE_Y.bottom + 30);
    lg.addColorStop(0, "rgba(56,232,255,0.05)");
    lg.addColorStop(1, "rgba(56,232,255,0.2)");
    c.fillStyle = lg;
    c.fillRect(x0, LANE_Y.top - 6, x1 - x0, LANE_Y.bottom - LANE_Y.top + 40);
    // Arrow below.
    const mx = (x0 + x1) / 2;
    c.beginPath();
    c.moveTo(mx - 10, LANE_Y.bottom + 18);
    c.lineTo(mx + 10, LANE_Y.bottom + 18);
    c.lineTo(mx, LANE_Y.bottom + 32);
    c.closePath();
    c.fillStyle = "rgba(56,232,255,0.35)";
    c.fill();
  }
  c.font = "900 11px ui-rounded, system-ui, sans-serif";
  c.fillStyle = "rgba(255,255,255,0.55)";
  c.fillText("1,000 EACH  ·  ALL 4 = 25,000", CX, LANE_Y.bottom + 46);

  // Logo arc text across the top.
  c.save();
  c.font = "900 15px ui-rounded, system-ui, sans-serif";
  c.fillStyle = "rgba(255,210,63,0.75)";
  const label = "★ VIBEY PINBALL ★";
  const R = ARC.r - 26;
  const span = 0.62;
  for (let i = 0; i < label.length; i++) {
    const a = -Math.PI / 2 - span / 2 + (span * i) / (label.length - 1);
    c.save();
    c.translate(ARC.cx + Math.cos(a) * R, ARC.cy + Math.sin(a) * R);
    c.rotate(a + Math.PI / 2);
    c.fillText(label[i], 0, 0);
    c.restore();
  }
  c.restore();

  // Target and rollover labels.
  c.font = "900 10px ui-rounded, system-ui, sans-serif";
  c.fillStyle = "rgba(255,255,255,0.6)";
  c.fillText("1", 64, 512);
  c.fillText("2", 460, 512);
  c.fillStyle = "rgba(93,255,176,0.7)";
  c.font = "800 8px ui-rounded, system-ui, sans-serif";
  for (const r of SIDE_ROLLS) {
    c.fillText("500", r.c.x, r.c.y + 24);
    c.fillText("+CHARGE", r.c.x, r.c.y + 33);
  }
  c.fillStyle = "rgba(255,255,255,0.55)";
  c.font = "800 8px ui-rounded, system-ui, sans-serif";
  c.fillText("1 + 2", CX - 52, 494);
  c.fillText("+ VIBEY", CX + 52, 494);

  // Shooter lane.
  c.fillStyle = "rgba(0,0,0,0.35)";
  c.fillRect(LANE_X + 2, SHOOTER.top, W - LANE_X - 20, H - SHOOTER.top);
  for (let i = 0; i < 6; i++) {
    const y = 860 - i * 70;
    c.beginPath();
    c.moveTo(SHOOTER.x - 8, y);
    c.lineTo(SHOOTER.x + 8, y);
    c.lineTo(SHOOTER.x, y - 12);
    c.closePath();
    c.fillStyle = "rgba(255,210,63,0.3)";
    c.fill();
  }

  // Aprons behind the inlane guides.
  c.fillStyle = "#1a0d3d";
  for (const sx of [1, -1]) {
    const ox = sx > 0 ? 0 : 2 * CX;
    c.beginPath();
    c.moveTo(ox + sx * 62, 846);
    c.lineTo(ox + sx * (FLIP_L.pivot.x - 4), FLIP_L.pivot.y - 6);
    c.lineTo(ox + sx * (FLIP_L.pivot.x + 30), H + 10);
    c.lineTo(ox + sx * 62, H + 10);
    c.closePath();
    c.fill();
  }
  c.restore(); // field clip

  // ---- Rails, rubbers and slings (static parts of them).
  for (const w of WALLS) {
    if (w.kind === "target") continue;
    c.beginPath();
    c.moveTo(w.a.x, w.a.y);
    c.lineTo(w.b.x, w.b.y);
    c.lineCap = "round";
    if (w.kind === "wall") {
      c.strokeStyle = "#8f9bbd";
      c.lineWidth = w.r * 2;
      c.stroke();
      c.strokeStyle = "rgba(255,255,255,0.55)";
      c.lineWidth = Math.max(1, w.r * 0.6);
      c.stroke();
    } else if (w.kind === "gate") {
      c.strokeStyle = COLORS.gold;
      c.lineWidth = 3;
      c.stroke();
    } else {
      c.strokeStyle = "#f4f6ff";
      c.lineWidth = w.r * 2;
      c.stroke();
    }
  }
  // Sling bodies.
  for (const s of SLINGS) {
    c.beginPath();
    c.moveTo(s.back[0].x, s.back[0].y);
    c.lineTo(s.back[1].x, s.back[1].y);
    c.lineTo(s.back[2].x, s.back[2].y);
    c.closePath();
    c.fillStyle = "rgba(255,63,209,0.35)";
    c.fill();
    c.save();
    c.translate((s.back[0].x + s.back[1].x + s.back[2].x) / 3, (s.back[0].y + s.back[1].y + s.back[2].y) / 3);
    bolt(c, 0, 0, 30, "rgba(255,210,63,0.9)");
    c.restore();
  }
  // Rubber posts.
  for (const p of POSTS) {
    if (p.kind !== "post") continue;
    c.beginPath();
    c.arc(p.c.x, p.c.y, p.r, 0, Math.PI * 2);
    c.fillStyle = "#f4f6ff";
    c.fill();
    c.beginPath();
    c.arc(p.c.x, p.c.y, p.r * 0.45, 0, Math.PI * 2);
    c.fillStyle = COLORS.magenta;
    c.fill();
  }
  return el;
}

// ---- Dynamic drawing ---------------------------------------------------------------------
function lamp(c: CanvasRenderingContext2D, x: number, y: number, r: number, on: boolean, color: string, label?: string, flash = 0) {
  if (on || flash > 0) {
    const gr = c.createRadialGradient(x, y, 0, x, y, r * 2.6);
    gr.addColorStop(0, color);
    gr.addColorStop(1, "rgba(0,0,0,0)");
    c.globalAlpha = on ? 0.55 : flash * 0.6;
    c.fillStyle = gr;
    c.fillRect(x - r * 2.6, y - r * 2.6, r * 5.2, r * 5.2);
    c.globalAlpha = 1;
  }
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = on ? color : "rgba(40,30,80,0.85)";
  c.fill();
  c.lineWidth = 1.5;
  c.strokeStyle = on ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.18)";
  c.stroke();
  if (label) {
    c.fillStyle = on ? "#140a30" : "rgba(255,255,255,0.4)";
    c.font = `900 ${Math.round(r * 1.1)}px ui-rounded, system-ui, sans-serif`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(label, x, y + 0.5);
  }
}

const blinkOn = (t: number, hz = 3) => Math.sin(t * Math.PI * 2 * hz) > 0;

/** How far Vibey's head has dropped into the tank (0 on the seat). */
function dunkSink(g: Game): number {
  const a = g.t - g.dunkAt;
  if (a < 0 || a >= DUNK_TIME) return 0;
  const DEEP = 44;
  if (a < 0.22) { const k = a / 0.22; return DEEP * k * k; } // falls
  if (a < 0.5) return DEEP + Math.sin((a - 0.22) * 22) * 4 * (0.5 - a); // bobs
  if (a > DUNK_TIME - 0.7) { const k = (DUNK_TIME - a) / 0.7; return DEEP * k * k * (3 - 2 * k); } // climbs out
  return DEEP + Math.sin(a * 3) * 1.5;
}

/** Water level, with a slosh after a dunk. */
function waterAt(g: Game, x: number): number {
  const a = g.t - g.dunkAt;
  const slosh = a >= 0 && a < 2.5 ? Math.sin(a * 9 + (x - VIBEY.c.x) * 0.12) * 5 * (1 - a / 2.5) : 0;
  return TANK.water + Math.sin(g.t * 2 + x * 0.08) * 1.2 + slosh;
}

/** The tank behind Vibey: the back wall and the water he will land in. */
function drawTankBack(c: CanvasRenderingContext2D, g: Game) {
  const { x0, x1, top, floor } = TANK;
  c.save();
  roundRect(c, x0, top, x1 - x0, floor - top, 8);
  c.fillStyle = "rgba(20,40,90,0.55)";
  c.fill();
  c.beginPath();
  c.moveTo(x0 + 3, floor - 3);
  for (let x = x0 + 3; x <= x1 - 3; x += 4) c.lineTo(x, waterAt(g, x));
  c.lineTo(x1 - 3, floor - 3);
  c.closePath();
  const wg = c.createLinearGradient(0, TANK.water, 0, floor);
  wg.addColorStop(0, "rgba(90,190,255,0.75)");
  wg.addColorStop(1, "rgba(30,80,200,0.9)");
  c.fillStyle = wg;
  c.fill();
  c.restore();
}

/** In front of Vibey: the water over whatever of him is under it, glass, the seat, bubbles. */
function drawTankFront(c: CanvasRenderingContext2D, g: Game) {
  const { x0, x1, top, floor } = TANK;
  const a = g.t - g.dunkAt;
  const down = a >= 0 && a < DUNK_TIME;
  c.save();
  // Front water, see-through so a dunked Vibey shows under it.
  c.beginPath();
  c.moveTo(x0 + 3, floor - 3);
  for (let x = x0 + 3; x <= x1 - 3; x += 4) c.lineTo(x, waterAt(g, x));
  c.lineTo(x1 - 3, floor - 3);
  c.closePath();
  c.fillStyle = "rgba(70,170,255,0.42)";
  c.fill();
  c.strokeStyle = "rgba(220,245,255,0.9)";
  c.lineWidth = 1.6;
  c.beginPath();
  for (let x = x0 + 3; x <= x1 - 3; x += 4) (x === x0 + 3 ? c.moveTo : c.lineTo).call(c, x, waterAt(g, x));
  c.stroke();
  // Bubbles while he is under.
  if (down) {
    for (let i = 0; i < 6; i++) {
      const ph = (a * 0.9 + i * 0.37) % 1;
      const bx = VIBEY.c.x + Math.sin(i * 2.3 + a * 2) * 26;
      const by = floor - 6 - ph * (floor - TANK.water - 6);
      c.beginPath();
      c.arc(bx, by, 1.5 + (i % 3), 0, Math.PI * 2);
      c.strokeStyle = "rgba(230,250,255,0.8)";
      c.lineWidth = 1;
      c.stroke();
    }
  }
  // The seat: a plank under him that swings down when the bullseye is hit.
  const hinge = { x: VIBEY.c.x - 34, y: VIBEY.c.y + VIBEY.r + 4 };
  const ang = down ? Math.min(1, a / 0.15) * 1.15 * (a > DUNK_TIME - 0.7 ? (DUNK_TIME - a) / 0.7 : 1) : 0;
  c.save();
  c.translate(hinge.x, hinge.y);
  c.rotate(ang);
  c.fillStyle = "#ffd23f";
  c.fillRect(0, -3, 68, 6);
  c.fillStyle = "#b8860b";
  c.fillRect(0, 1, 68, 2);
  c.restore();
  // Glass: frame and a highlight.
  roundRect(c, x0, top, x1 - x0, floor - top, 8);
  c.strokeStyle = "rgba(200,225,255,0.85)";
  c.lineWidth = 3;
  c.stroke();
  c.fillStyle = "rgba(255,255,255,0.18)";
  c.fillRect(x0 + 6, top + 6, 5, floor - top - 14);
  c.fillStyle = "rgba(255,255,255,0.75)";
  c.font = "900 8px ui-rounded, system-ui, sans-serif";
  c.textAlign = "center";
  c.fillText("DUNK TANK", VIBEY.c.x, floor - 5);
  c.restore();
}

/** The bullseye that drops him in: lit while he is up on the seat. */
function drawDunkTarget(c: CanvasRenderingContext2D, g: Game) {
  const { x, y } = DUNK.c;
  const ready = !(g.t - g.dunkAt < DUNK_TIME);
  const since = g.t - (g.hit.dunk ?? -10);
  const pulse = ready ? 0.6 + 0.4 * Math.sin(g.t * 6) : 0.25;
  c.save();
  c.shadowColor = COLORS.gold;
  c.shadowBlur = since < 0.25 ? 22 : ready ? 10 * pulse : 0;
  const rings = ["#ff3f5a", "#ffffff", "#ff3f5a", "#ffd23f"];
  rings.forEach((col, i) => {
    c.beginPath();
    c.arc(x, y, DUNK.r * (1 - i * 0.24), 0, Math.PI * 2);
    c.fillStyle = col;
    c.globalAlpha = ready ? 1 : 0.55;
    c.fill();
  });
  c.globalAlpha = 1;
  c.shadowBlur = 0;
  c.fillStyle = ready ? COLORS.gold : "rgba(255,255,255,0.5)";
  c.font = "900 9px ui-rounded, system-ui, sans-serif";
  c.textAlign = "center";
  c.fillText("DUNK", x, y + DUNK.r + 12);
  // Dunk-master lamps: one per dunk toward the third.
  for (let i = 0; i < 3; i++) lamp(c, x - 12 + i * 12, y - DUNK.r - 10, 3.5, g.dunks % 3 > i, "#7fd4ff");
  c.restore();
}

function drawVibeyHead(c: CanvasRenderingContext2D, g: Game) {
  const { x, y: y0 } = VIBEY.c;
  const y = y0 + dunkSink(g);
  const r = VIBEY.r;
  const since = g.t - (g.hit.vibey ?? -10);
  const wob = since < 0.4 ? Math.sin(since * 40) * (0.4 - since) * 10 : 0;
  c.save();
  c.translate(x + wob, y);

  // Antennas, one lamp per boost charge (three to multiball).
  const boostLit = g.multiball ? 3 : g.boost;
  for (let i = 0; i < 3; i++) {
    const ax = (i - 1) * 16;
    const top = -r - 22 + Math.abs(i - 1) * 6;
    c.strokeStyle = "#cfd6ea";
    c.lineWidth = 2.5;
    c.beginPath();
    c.moveTo(ax * 0.6, -r + 6);
    // A little coil.
    for (let k = 0; k <= 6; k++) {
      const yy = -r + 6 + ((top + 6 - (-r + 6)) * k) / 6;
      c.lineTo(ax * (0.6 + 0.4 * (k / 6)) + (k % 2 ? 3 : -3), yy);
    }
    c.stroke();
    const on = i < boostLit;
    lamp(c, ax, top, 5.5, on && (!g.multiball || blinkOn(g.t, 4)), COLORS.magenta);
  }

  // Head.
  c.beginPath();
  c.ellipse(0, 0, r + 6, r, 0, 0, Math.PI * 2);
  const hg = c.createRadialGradient(-10, -12, 4, 0, 0, r + 8);
  hg.addColorStop(0, "#ffffff");
  hg.addColorStop(0.7, "#dfe5f5");
  hg.addColorStop(1, "#9aa5c4");
  c.fillStyle = hg;
  c.fill();
  c.lineWidth = 2;
  c.strokeStyle = since < 0.2 ? COLORS.mint : "rgba(20,20,50,0.5)";
  c.stroke();

  // Goggle bridge and lenses.
  c.fillStyle = "#2a2f45";
  c.fillRect(-6, -6, 12, 6);
  const mood = g.mood.kind;
  const moodAge = g.t - g.mood.t;
  const shown = moodAge < (mood === "wet" ? DUNK_TIME - 0.5 : 1.4) ? mood : "idle";
  // Pupils look at the nearest ball.
  let lx = 0, ly = 0;
  let best = Infinity;
  for (const b of g.balls) {
    const d = Math.hypot(b.x - x, b.y - y);
    if (d < best) {
      best = d;
      lx = (b.x - x) / (d || 1);
      ly = (b.y - y) / (d || 1);
    }
  }
  for (const sx of [-1, 1]) {
    const ex = sx * 15, ey = -3;
    c.beginPath();
    c.arc(ex, ey, 12, 0, Math.PI * 2);
    c.fillStyle = "#1b1f33";
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = "#6b7390";
    c.stroke();
    c.save();
    c.beginPath();
    c.arc(ex, ey, 10, 0, Math.PI * 2);
    c.clip();
    const lens = c.createRadialGradient(ex, ey, 1, ex, ey, 11);
    lens.addColorStop(0, "#0e3550");
    lens.addColorStop(1, "#071225");
    c.fillStyle = lens;
    c.fillRect(ex - 12, ey - 12, 24, 24);
    c.strokeStyle = COLORS.cyan;
    c.fillStyle = COLORS.cyan;
    c.lineWidth = 2.5;
    c.lineCap = "round";
    if (shown === "wet") {
      // Eyes squeezed shut against the water.
      c.beginPath();
      c.moveTo(ex + 4 * sx, ey - 4);
      c.lineTo(ex - 3 * sx, ey);
      c.lineTo(ex + 4 * sx, ey + 4);
      c.stroke();
    } else if (shown === "dizzy") {
      c.beginPath();
      for (let k = 0; k < 24; k++) {
        const a = k * 0.6 + g.t * 12 * sx;
        const rr = k * 0.32;
        c.lineTo(ex + Math.cos(a) * rr, ey + Math.sin(a) * rr);
      }
      c.stroke();
    } else if (shown === "happy") {
      c.beginPath();
      c.arc(ex, ey + 3, 5, Math.PI * 1.1, Math.PI * 1.9);
      c.stroke();
    } else if (shown === "wow") {
      c.save();
      c.translate(ex, ey);
      c.rotate(g.t * 3);
      c.beginPath();
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        const rr = k % 2 ? 3 : 7.5;
        c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      c.closePath();
      c.fillStyle = COLORS.gold;
      c.fill();
      c.restore();
    } else if (shown === "sad") {
      c.beginPath();
      c.moveTo(ex - 5, ey - 1 + sx * 0);
      c.lineTo(ex + 5, ey + (sx > 0 ? -3 : 3) * -1);
      c.stroke();
      c.beginPath();
      c.arc(ex, ey + 5, 1.6, 0, Math.PI * 2);
      c.fill();
    } else {
      // Idle: a glowing pupil that follows the ball, and a blink now and then.
      const blink = g.t % 4.2 < 0.12;
      if (blink) {
        c.beginPath();
        c.moveTo(ex - 6, ey);
        c.lineTo(ex + 6, ey);
        c.stroke();
      } else {
        c.shadowColor = COLORS.cyan;
        c.shadowBlur = 8;
        c.beginPath();
        c.arc(ex + lx * 4, ey + ly * 4, 4.2, 0, Math.PI * 2);
        c.fill();
        c.shadowBlur = 0;
      }
    }
    c.restore();
  }
  // Mouth: a little smile line, or an O when wowed.
  c.strokeStyle = "#2a2f45";
  c.lineWidth = 2.2;
  c.beginPath();
  if (shown === "wet") {
    // Blub: a wobbly mouth.
    c.moveTo(-7, 16);
    for (let k = 1; k <= 7; k++) c.lineTo(-7 + k * 2, 16 + (k % 2 ? -2 : 2));
  } else if (shown === "wow" || shown === "dizzy") c.arc(0, 17, 4, 0, Math.PI * 2);
  else if (shown === "sad") c.arc(0, 22, 6, Math.PI * 1.15, Math.PI * 1.85);
  else c.arc(0, 13, 7, Math.PI * 0.15, Math.PI * 0.85);
  c.stroke();
  c.restore();
}

function drawBumper(c: CanvasRenderingContext2D, g: Game, i: number) {
  const b = BUMPERS[i];
  const since = g.t - (g.hit[b.id] ?? -10);
  const pop = since < 0.12 ? 1 - since / 0.12 : 0;
  const big = g.t < g.overdriveUntil;
  const { x, y } = b.c;
  const r = b.r;
  // Skirt.
  c.beginPath();
  c.arc(x, y, r + 3, 0, Math.PI * 2);
  c.fillStyle = "#e9ecf7";
  c.fill();
  // Glow ring.
  const ring = big ? COLORS.gold : COLORS.cyan;
  c.beginPath();
  c.arc(x, y, r - 2 - pop * 3, 0, Math.PI * 2);
  c.lineWidth = 4;
  c.strokeStyle = ring;
  c.shadowColor = ring;
  c.shadowBlur = 10 + pop * 22;
  c.stroke();
  c.shadowBlur = 0;
  // Cap: a spinning cog.
  c.save();
  c.translate(x, y);
  c.rotate(g.t * (big ? 3 : 0.8) + i);
  gear(c, 0, 0, r * 0.78, 10, pop > 0 ? "#ffffff" : big ? "#ffe680" : "#ff7ae0");
  c.beginPath();
  c.arc(0, 0, r * 0.5, 0, Math.PI * 2);
  c.fillStyle = "#1b1440";
  c.fill();
  c.restore();
  c.fillStyle = big ? COLORS.gold : "#ffffff";
  c.font = `900 ${big ? 11 : 13}px ui-rounded, system-ui, sans-serif`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText(big ? "1000" : "100", x, y + 1);
}

function drawFlipper(c: CanvasRenderingContext2D, g: Game, i: number) {
  const f = g.flippers[i];
  const def = f.def;
  const d = flipperDir(def, f.angle);
  const nx = -d.y, ny = d.x;
  const p = def.pivot;
  const t = { x: p.x + d.x * def.len, y: p.y + d.y * def.len };
  c.beginPath();
  c.moveTo(p.x + nx * def.r0, p.y + ny * def.r0);
  c.lineTo(t.x + nx * def.r1, t.y + ny * def.r1);
  c.arc(t.x, t.y, def.r1, Math.atan2(ny, nx), Math.atan2(-ny, -nx), def.side === "R");
  c.lineTo(p.x - nx * def.r0, p.y - ny * def.r0);
  c.arc(p.x, p.y, def.r0, Math.atan2(-ny, -nx), Math.atan2(ny, nx), def.side === "R");
  c.closePath();
  c.fillStyle = "#f6f8ff";
  c.fill();
  c.lineWidth = 3;
  c.strokeStyle = COLORS.magenta;
  c.stroke();
  c.beginPath();
  c.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
  c.fillStyle = "#6b7390";
  c.fill();
}

function drawBall(c: CanvasRenderingContext2D, x: number, y: number) {
  c.beginPath();
  c.arc(x + 3, y + 4, BALL_R, 0, Math.PI * 2);
  c.fillStyle = "rgba(0,0,0,0.35)";
  c.fill();
  const gr = c.createRadialGradient(x - 4, y - 5, 1, x, y, BALL_R);
  gr.addColorStop(0, "#ffffff");
  gr.addColorStop(0.35, "#dfe6f5");
  gr.addColorStop(0.75, "#7d88a6");
  gr.addColorStop(1, "#3c4460");
  c.beginPath();
  c.arc(x, y, BALL_R, 0, Math.PI * 2);
  c.fillStyle = gr;
  c.fill();
}

/** The Vortex: a spinning disc with a spiral, glowing when it catches a ball. */
function drawDisc(c: CanvasRenderingContext2D, g: Game) {
  const { x, y } = DISC.c;
  const r = DISC.r;
  const since = g.t - (g.hit.disc ?? -10);
  const hot = since < 0.5 ? 1 - since / 0.5 : 0;
  const od = g.t < g.overdriveUntil;
  c.save();
  c.translate(x, y);
  const glow = c.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 1.9);
  glow.addColorStop(0, `rgba(255,63,209,${0.25 + hot * 0.45})`);
  glow.addColorStop(1, "rgba(255,63,209,0)");
  c.fillStyle = glow;
  c.fillRect(-r * 2, -r * 2, r * 4, r * 4);
  c.beginPath();
  c.arc(0, 0, r, 0, Math.PI * 2);
  c.fillStyle = "#1a0f3e";
  c.fill();
  c.lineWidth = 3;
  c.strokeStyle = od ? COLORS.gold : COLORS.magenta;
  c.stroke();
  c.rotate(g.t * DISC.spin * (od ? 1.6 : 1));
  for (let arm = 0; arm < 3; arm++) {
    c.beginPath();
    for (let k = 0; k <= 20; k++) {
      const tt = k / 20;
      const a = arm * ((Math.PI * 2) / 3) + tt * 3.2;
      c.lineTo(Math.cos(a) * r * 0.9 * tt, Math.sin(a) * r * 0.9 * tt);
    }
    c.strokeStyle = arm === 0 ? COLORS.cyan : arm === 1 ? COLORS.magenta : COLORS.gold;
    c.lineWidth = 3.5;
    c.lineCap = "round";
    c.stroke();
  }
  c.rotate(-g.t * DISC.spin * (od ? 1.6 : 1));
  c.fillStyle = "#f4f6ff";
  c.beginPath();
  c.arc(0, 0, 5, 0, Math.PI * 2);
  c.fill();
  c.restore();
  c.fillStyle = "rgba(255,255,255,0.55)";
  c.font = "900 8px ui-rounded, system-ui, sans-serif";
  c.textAlign = "center";
  c.fillText("VORTEX", x, y + r + 9);
}

/** Vibey's speech bubble, to the right of his head. */
function drawQuip(c: CanvasRenderingContext2D, fx: Fx) {
  const q = fx.quip;
  if (!q) return;
  const a = Math.min(1, q.life * 4, (1.8 - q.life) * 8 + 0.2);
  c.save();
  c.globalAlpha = Math.max(0, a);
  c.font = "900 13px ui-rounded, system-ui, sans-serif";
  const w = Math.max(60, c.measureText(q.text).width + 20);
  const bx = VIBEY.c.x + 40, by = VIBEY.c.y - 64;
  const pop = 1 + Math.max(0, (q.life - 1.6) * 1.2);
  c.translate(bx, by);
  c.scale(pop, pop);
  roundRect(c, 0, -14, w, 28, 12);
  c.fillStyle = "#ffffff";
  c.fill();
  c.lineWidth = 2;
  c.strokeStyle = "#1b1440";
  c.stroke();
  // Tail toward his head.
  c.beginPath();
  c.moveTo(8, 10);
  c.lineTo(-6, 26);
  c.lineTo(20, 13);
  c.closePath();
  c.fillStyle = "#ffffff";
  c.fill();
  c.beginPath();
  c.moveTo(8, 14);
  c.lineTo(-6, 26);
  c.lineTo(20, 14);
  c.stroke();
  c.fillStyle = "#1b1440";
  c.textAlign = "left";
  c.textBaseline = "middle";
  c.fillText(q.text, 10, 0.5);
  c.restore();
}

function drawTable(c: CanvasRenderingContext2D, g: Game, fx: Fx, field: HTMLCanvasElement) {
  c.drawImage(field, 0, 0, W, H);

  // Top lane lamps (the skill shot lane blinks while the ball waits).
  LANES.forEach((l, i) => {
    const skill = g.skillLane === i && ballInLane(g) !== null;
    const on = g.lanes[i] || (skill && blinkOn(g.t, 4));
    lamp(c, l.c.x, l.c.y, 13, on, skill && !g.lanes[i] ? COLORS.gold : COLORS.cyan, l.id, Math.max(0, 1 - (g.t - (g.hit["lane" + l.id] ?? -9)) * 3));
  });

  // Side targets.
  for (const t of TARGETS) {
    const lit = t.id === "t1" ? g.targets.t1 : g.targets.t2;
    const since = g.t - (g.hit[t.id] ?? -10);
    c.beginPath();
    c.moveTo(t.a.x, t.a.y);
    c.lineTo(t.b.x, t.b.y);
    c.lineCap = "round";
    c.lineWidth = 12;
    c.strokeStyle = lit ? COLORS.gold : "#5a4a96";
    c.shadowColor = COLORS.gold;
    c.shadowBlur = lit || since < 0.2 ? 14 : 0;
    c.stroke();
    c.shadowBlur = 0;
  }
  // Side rollovers.
  for (const r of SIDE_ROLLS) {
    const f = Math.max(0, 1 - (g.t - (g.hit[r.id] ?? -9)) * 3);
    lamp(c, r.c.x, r.c.y, 9, f > 0.5, COLORS.mint, undefined, f);
  }

  // Charge ladder, multipliers, kickbacks, shoot again.
  LADDER.forEach((p, i) => {
    const on = g.charge > i;
    c.beginPath();
    c.roundRect?.(p.x - 22, p.y - 7, 44, 14, 4);
    if (!c.roundRect) c.rect(p.x - 22, p.y - 7, 44, 14);
    c.fillStyle = on ? (i >= 7 ? COLORS.mint : COLORS.cyan) : "rgba(60,70,110,0.6)";
    if (on) {
      c.shadowColor = c.fillStyle as string;
      c.shadowBlur = 8;
    }
    c.fill();
    c.shadowBlur = 0;
    c.fillStyle = on ? "#0b0630" : "rgba(255,255,255,0.28)";
    c.font = "900 9px ui-rounded, system-ui, sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(`${i + 1}K`, p.x, p.y + 0.5);
  });
  lamp(c, CX - 52, 470, 11, g.mult >= 2, COLORS.gold, "2X");
  lamp(c, CX + 52, 470, 11, g.mult >= 3, COLORS.gold, "3X");
  for (const k of KICKBACKS) {
    const lit = k.id === "kL" ? g.kick.kL : g.kick.kR;
    const mx = (k.x0 + k.x1) / 2;
    lamp(c, mx, 880, 9, lit, COLORS.gold, "K", Math.max(0, 1 - (g.t - (g.hit[k.id] ?? -9)) * 2));
    // The kickback plunger itself.
    const since = g.t - (g.hit[k.id] ?? -10);
    const ext = since < 0.15 ? (1 - since / 0.15) * 14 : 0;
    c.fillStyle = "#c9d2e6";
    c.fillRect(mx - 9, k.y + 16 - ext, 18, 6);
  }
  const p = g.players[g.cur];
  lamp(c, CX, 968, 10, p && p.extraBalls > 0, COLORS.magenta);
  c.fillStyle = "rgba(255,255,255,0.5)";
  c.font = "800 8px ui-rounded, system-ui, sans-serif";
  c.textAlign = "center";
  c.fillText("SHOOT AGAIN", CX, 988);
  if (g.t < g.saveUntil && g.phase === "play") {
    c.fillStyle = blinkOn(g.t, 2) ? COLORS.mint : "rgba(93,255,176,0.35)";
    c.font = "900 10px ui-rounded, system-ui, sans-serif";
    c.fillText("BALL SAVE", CX, 944);
  }

  // Slingshot faces flash when they fire.
  for (const s of SLINGS) {
    const since = g.t - (g.hit[s.id] ?? -10);
    const f = since < 0.12 ? 1 - since / 0.12 : 0;
    c.beginPath();
    c.moveTo(s.a.x, s.a.y);
    c.lineTo(s.b.x, s.b.y);
    c.lineWidth = 10;
    c.lineCap = "round";
    c.strokeStyle = f > 0 ? COLORS.magenta : "#f4f6ff";
    c.shadowColor = COLORS.magenta;
    c.shadowBlur = f * 20;
    c.stroke();
    c.shadowBlur = 0;
  }

  // Lit lanes light their arrows too.
  for (let i = 0; i < 4; i++) {
    if (!g.lanes[i]) continue;
    const mx = (LANE_POSTS[i] + LANE_POSTS[i + 1]) / 2;
    c.beginPath();
    c.moveTo(mx - 10, LANE_Y.bottom + 18);
    c.lineTo(mx + 10, LANE_Y.bottom + 18);
    c.lineTo(mx, LANE_Y.bottom + 32);
    c.closePath();
    c.fillStyle = COLORS.cyan;
    c.shadowColor = COLORS.cyan;
    c.shadowBlur = 10;
    c.fill();
    c.shadowBlur = 0;
  }

  drawDisc(c, g);

  // While the ball waits, the shooter lane says what to do.
  if (ballInLane(g) && g.phase === "play" && !g.auto && g.pull === 0 && blinkOn(g.t, 1.2)) {
    c.save();
    c.translate(SHOOTER.x, 700);
    c.rotate(-Math.PI / 2);
    c.fillStyle = COLORS.gold;
    c.font = "900 12px ui-rounded, system-ui, sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText("HOLD TO PULL · LET GO", 0, 0);
    c.restore();
  }

  for (let i = 0; i < BUMPERS.length; i++) drawBumper(c, g, i);
  drawDunkTarget(c, g);
  drawTankBack(c, g);
  drawVibeyHead(c, g);
  drawTankFront(c, g);

  // Plunger.
  const pullPx = g.pull * 26;
  const pt = 975 + pullPx;
  c.fillStyle = "#c9d2e6";
  c.fillRect(SHOOTER.x - 9, pt, 18, 8);
  c.strokeStyle = "#8f9bbd";
  c.lineWidth = 2;
  c.beginPath();
  for (let k = 0; k <= 8; k++) {
    const yy = pt + 8 + ((H - pt - 8) * k) / 8;
    c.lineTo(SHOOTER.x + (k % 2 ? 6 : -6), yy);
  }
  c.stroke();
  if (g.pull > 0) {
    c.fillStyle = COLORS.gold;
    c.fillRect(LANE_X + 4, H - 6 - g.pull * 120, 4, g.pull * 120);
  }

  drawFlipper(c, g, 0);
  drawFlipper(c, g, 1);

  // Motion trails: a short comet behind a fast ball.
  const live = new Set<number>();
  for (const b of g.balls) {
    live.add(b.id);
    const tr = fx.trails.get(b.id) ?? [];
    tr.push({ x: b.x, y: b.y });
    if (tr.length > 7) tr.shift();
    fx.trails.set(b.id, tr);
    const speed = Math.hypot(b.vx, b.vy);
    if (speed > 700) {
      for (let k = 0; k < tr.length - 1; k++) {
        const a = (k + 1) / tr.length;
        c.globalAlpha = a * 0.22 * Math.min(1, (speed - 700) / 900);
        c.beginPath();
        c.arc(tr[k].x, tr[k].y, BALL_R * (0.5 + a * 0.5), 0, Math.PI * 2);
        c.fillStyle = g.multiball ? COLORS.magenta : COLORS.cyan;
        c.fill();
      }
      c.globalAlpha = 1;
    }
  }
  for (const id of [...fx.trails.keys()]) if (!live.has(id)) fx.trails.delete(id);
  for (const b of g.balls) drawBall(c, b.x, b.y);
  drawQuip(c, fx);

  // Sparks and floating numbers.
  for (const s of fx.sparks) {
    c.globalAlpha = Math.max(0, s.life / s.max);
    c.fillStyle = s.color;
    c.fillRect(s.x - s.size / 2, s.y - s.size / 2, s.size, s.size);
  }
  c.globalAlpha = 1;
  c.textAlign = "center";
  c.textBaseline = "middle";
  for (const f of fx.floats) {
    c.globalAlpha = Math.min(1, f.life * 2);
    c.font = "900 14px ui-rounded, system-ui, sans-serif";
    c.lineWidth = 3;
    c.strokeStyle = "rgba(10,5,30,0.8)";
    c.strokeText(f.text, f.x, f.y);
    c.fillStyle = f.color;
    c.fillText(f.text, f.x, f.y);
  }
  c.globalAlpha = 1;

  // Glass glare.
  const gl = c.createLinearGradient(0, 0, W, H);
  gl.addColorStop(0, "rgba(255,255,255,0.05)");
  gl.addColorStop(0.5, "rgba(255,255,255,0)");
  gl.addColorStop(1, "rgba(255,255,255,0.03)");
  c.fillStyle = gl;
  c.fillRect(0, 0, W, H);
}

// ---- The backglass -----------------------------------------------------------------------------
const fmt = (n: number) => n.toLocaleString("en-US");

function segScore(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = "center") {
  c.font = `700 ${size}px ui-monospace, "SF Mono", Menlo, monospace`;
  c.textAlign = align;
  c.textBaseline = "middle";
  if (/^[\d,]+$/.test(text)) {
    c.fillStyle = "rgba(255,80,80,0.08)";
    c.fillText(text.replace(/\d/g, "8"), x, y);
  }
  c.shadowColor = color;
  c.shadowBlur = size * 0.4;
  c.fillStyle = color;
  c.fillText(text, x, y);
  c.shadowBlur = 0;
}

function miniVibey(c: CanvasRenderingContext2D, x: number, y: number, s: number, t: number) {
  c.save();
  c.translate(x, y + Math.sin(t * 2) * s * 0.06);
  c.scale(s / 60, s / 60);
  // Body.
  c.beginPath();
  c.ellipse(0, 40, 22, 28, 0, 0, Math.PI * 2);
  c.fillStyle = "#e9eef9";
  c.fill();
  bolt(c, 0, 40, 26, COLORS.gold);
  // Head.
  c.beginPath();
  c.ellipse(0, 0, 30, 24, 0, 0, Math.PI * 2);
  c.fillStyle = "#f6f8ff";
  c.fill();
  for (const sx of [-1, 1]) {
    c.beginPath();
    c.arc(sx * 12, -2, 10, 0, Math.PI * 2);
    c.fillStyle = "#1b1f33";
    c.fill();
    c.beginPath();
    c.arc(sx * 12, -2, 4, 0, Math.PI * 2);
    c.fillStyle = COLORS.cyan;
    c.fill();
    c.strokeStyle = "#cfd6ea";
    c.lineWidth = 2.5;
    c.beginPath();
    c.moveTo(sx * 10, -22);
    c.lineTo(sx * 16, -36);
    c.stroke();
    c.beginPath();
    c.arc(sx * 16, -38, 4, 0, Math.PI * 2);
    c.fillStyle = COLORS.magenta;
    c.fill();
  }
  c.strokeStyle = "#2a2f45";
  c.lineWidth = 2.5;
  c.beginPath();
  c.arc(0, 10, 6, Math.PI * 0.15, Math.PI * 0.85);
  c.stroke();
  c.restore();
}

function drawGlass(c: CanvasRenderingContext2D, vw: View, g: Game, hi: number) {
  const { x, y, w, h, side } = vw.glass;
  const s = summary2(g);
  const callout = g.callout && g.t - g.callout.t < 2.4 ? g.callout : null;
  c.save();
  if (side) {
    roundRect(c, x, y, w, h, 18);
    const bg = c.createLinearGradient(x, y, x, y + h);
    bg.addColorStop(0, "#1b0b4a");
    bg.addColorStop(1, "#0a0628");
    c.fillStyle = bg;
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = COLORS.gold;
    c.stroke();
    c.textAlign = "center";
    c.fillStyle = COLORS.gold;
    c.font = `900 ${Math.round(w * 0.1)}px ui-rounded, system-ui, sans-serif`;
    c.fillText("VIBEY", x + w / 2, y + h * 0.1);
    c.fillStyle = COLORS.cyan;
    c.font = `900 ${Math.round(w * 0.06)}px ui-rounded, system-ui, sans-serif`;
    c.fillText("P I N B A L L", x + w / 2, y + h * 0.17);
    miniVibey(c, x + w / 2, y + h * 0.34, w * 0.26, g.t);
    // Score panel.
    const sy = y + h * 0.58;
    roundRect(c, x + 14, sy - 26, w - 28, 52, 10);
    c.fillStyle = "#05030f";
    c.fill();
    if (callout) {
      segScore(c, callout.text, x + w / 2, sy - (callout.sub ? 8 : 0), Math.min(26, (w - 40) / Math.max(6, callout.text.length) * 1.6), COLORS.gold);
      if (callout.sub) {
        c.fillStyle = COLORS.cyan;
        c.font = `700 ${Math.round(w * 0.04)}px ui-rounded, system-ui, sans-serif`;
        c.fillText(callout.sub, x + w / 2, sy + 14);
      }
    } else {
      segScore(c, fmt(s.scores[g.cur] ?? 0), x + w / 2, sy, Math.min(34, w * 0.1), "#ff5a5a");
    }
    // Players and ball in play.
    const py = y + h * 0.74;
    c.font = `800 ${Math.round(w * 0.042)}px ui-rounded, system-ui, sans-serif`;
    c.fillStyle = "rgba(255,255,255,0.6)";
    c.fillText("BALL IN PLAY", x + w / 2, py);
    for (let i = 0; i < BALLS_PER_GAME; i++) {
      lamp(c, x + w / 2 + (i - 2) * w * 0.12, py + h * 0.06, w * 0.035, s.ball === i + 1 && g.phase !== "over", COLORS.gold, String(i + 1));
    }
    if (s.players > 1) {
      const ly = y + h * 0.9;
      for (let i = 0; i < s.players; i++) {
        const px = x + w / 2 + (i - (s.players - 1) / 2) * w * 0.24;
        c.fillStyle = i === g.cur ? COLORS.mint : "rgba(255,255,255,0.45)";
        c.font = `800 ${Math.round(w * 0.04)}px ui-rounded, system-ui, sans-serif`;
        c.fillText(`P${i + 1} ${fmt(s.scores[i])}`, px, ly);
      }
    } else {
      c.fillStyle = "rgba(255,255,255,0.45)";
      c.font = `700 ${Math.round(w * 0.04)}px ui-rounded, system-ui, sans-serif`;
      c.fillText(`HIGH SCORE ${fmt(hi)}`, x + w / 2, y + h * 0.9);
    }
  } else {
    // A strip across the top of a phone: score in the middle, ball on the right.
    const bg = c.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#1b0b4a");
    bg.addColorStop(1, "#0b0630");
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h);
    c.fillStyle = COLORS.gold;
    c.fillRect(0, h - 2, w, 2);
    const left = HOME_W;
    const right = w - BUTTONS_W;
    const mid = (left + right) / 2;
    const big = Math.min(h * 0.42, (right - left) * 0.09);
    if (callout) {
      const size = Math.min(big, ((right - left) * 0.95) / Math.max(5, callout.text.length) * 1.55);
      segScore(c, callout.text, mid, h * (callout.sub ? 0.38 : 0.5), size, COLORS.gold);
      if (callout.sub) {
        c.fillStyle = COLORS.cyan;
        c.textAlign = "center";
        c.font = `700 ${Math.round(Math.min(13, h * 0.16))}px ui-rounded, system-ui, sans-serif`;
        c.fillText(callout.sub, mid, h * 0.74);
      }
    } else {
      segScore(c, fmt(s.scores[g.cur] ?? 0), mid, h * 0.42, big, "#ff5a5a");
      c.textAlign = "center";
      c.font = `800 ${Math.round(Math.min(12, h * 0.14))}px ui-rounded, system-ui, sans-serif`;
      c.fillStyle = "rgba(255,255,255,0.6)";
      if (g.phase === "over") c.fillText("GAME OVER", mid, h * 0.8);
      else {
        // Ball in play as five little lamps, like the backglass.
        const who = s.players > 1 ? `P${g.cur + 1}` : "BALL";
        const lr = Math.min(6, h * 0.07);
        const span = lr * 2.8;
        const total = c.measureText(who).width + 8 + span * BALLS_PER_GAME;
        let lx = mid - total / 2;
        c.textAlign = "left";
        c.fillText(who, lx, h * 0.8);
        lx += c.measureText(who).width + 8 + lr;
        for (let i = 0; i < BALLS_PER_GAME; i++) lamp(c, lx + i * span, h * 0.8, lr, s.ball === i + 1, COLORS.gold);
        if (s.mult > 1) {
          c.textAlign = "left";
          c.fillStyle = COLORS.gold;
          c.fillText(`${s.mult}X`, lx + BALLS_PER_GAME * span, h * 0.8);
        }
      }
    }
  }
  c.restore();
}

/** What the backglass needs; a copy of `summary` without importing it twice. */
function summary2(g: Game) {
  return {
    scores: g.players.map((p) => p.score),
    ball: Math.min(BALLS_PER_GAME, g.players[g.cur].ball),
    players: g.players.length,
    mult: g.mult,
  };
}

function drawCard(c: CanvasRenderingContext2D, vw: View) {
  const card = vw.card;
  if (!card) return;
  const { x, y, w, h } = card;
  roundRect(c, x, y, w, h, 14);
  c.fillStyle = "#f4f1e6";
  c.fill();
  c.lineWidth = 3;
  c.strokeStyle = COLORS.magenta;
  c.stroke();
  c.fillStyle = "#1b1440";
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  const fs = Math.max(10, Math.min(14, w * 0.045));
  c.font = `900 ${fs * 1.2}px ui-rounded, system-ui, sans-serif`;
  c.fillText("HOW TO PLAY", x + w / 2, y + fs * 2);
  c.textAlign = "left";
  c.font = `600 ${fs * 0.92}px ui-rounded, system-ui, sans-serif`;
  const lines = [
    "Z / ← and M / → flip. Space pulls",
    "the plunger, let go to shoot. ↑ nudges.",
    "",
    "Roll through V I B E for 25,000,",
    "both kickbacks and OVERDRIVE bumpers.",
    "Flippers move the lit lanes.",
    "Targets 1 + 2 light DOUBLE bonus,",
    "then Vibey makes it TRIPLE.",
    "Hit Vibey 3 times for VIBEY BOOST",
    "multiball, then 10,000 jackpots.",
    "Hit the DUNK bullseye to drop Vibey",
    "in the tank. 3 dunks: DUNK MASTER.",
    "Extra ball at 100K, 200K and 300K.",
  ];
  let ly = y + fs * 3.6;
  for (const l of lines) {
    c.fillText(l, x + 14, ly);
    ly += fs * 1.32;
  }
  ly += fs * 0.6;
  c.textAlign = "center";
  c.font = `900 ${fs * 1.05}px ui-rounded, system-ui, sans-serif`;
  c.fillText("RATINGS", x + w / 2, ly);
  ly += fs * 1.4;
  c.font = `600 ${fs * 0.9}px ui-rounded, system-ui, sans-serif`;
  for (const r of RATINGS) {
    c.textAlign = "left";
    c.fillText(r.min > 0 ? `Over ${fmt(r.min)}` : "Under 40,000", x + 14, ly);
    c.textAlign = "right";
    c.fillText(r.name, x + w - 14, ly);
    ly += fs * 1.25;
    if (ly > y + h - 8) break;
  }
}

export function drawFrame(c: CanvasRenderingContext2D, vw: View, g: Game, fx: Fx, field: HTMLCanvasElement, hi: number) {
  c.setTransform(vw.dpr, 0, 0, vw.dpr, 0, 0);
  const bg = c.createRadialGradient(vw.width / 2, vw.height / 2, 0, vw.width / 2, vw.height / 2, Math.max(vw.width, vw.height) * 0.7);
  bg.addColorStop(0, "#1a0c40");
  bg.addColorStop(1, COLORS.ink);
  c.fillStyle = bg;
  c.fillRect(0, 0, vw.width, vw.height);

  const shx = fx.shake > 0 ? (Math.random() - 0.5) * fx.shake : 0;
  const shy = fx.shake > 0 ? (Math.random() - 0.5) * fx.shake : 0;
  c.save();
  c.translate(vw.ox + shx, vw.oy + shy);
  c.scale(vw.s, vw.s);
  drawTable(c, g, fx, field);
  c.restore();

  if (fx.flash > 0) {
    c.fillStyle = `rgba(255,240,180,${fx.flash * 0.18})`;
    c.fillRect(0, 0, vw.width, vw.height);
  }
  drawGlass(c, vw, g, hi);
  drawCard(c, vw);
}
