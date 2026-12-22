/**
 * THAT'S A THING: the drawing. Everything is painted on a 2D canvas from
 * shapes, so there is nothing to load. `drawUnit` is also how the buttons and
 * the title screen get their portraits.
 */
import { FORT_X, LANE, STAGES, TOWER_X, UNITS, type Game, type GameEvent, type Kind, type Unit } from "./game";

export interface View {
  w: number;
  h: number;
  dpr: number;
  /** Pixels per lane unit. */
  scale: number;
  /** Lane x at the left edge of the screen. */
  left: number;
  /** Screen y of the ground. */
  ground: number;
}

export function fitView(w: number, h: number, dpr: number, hudBottom: number): View {
  // Show the whole lane if it fits at a readable size, otherwise a window of it.
  const want = (w - 20) / (LANE + 60);
  const scale = Math.max(want, Math.min(1.1, h / 520), 0.62);
  const ground = Math.round(h - hudBottom - Math.max(30, h * 0.06));
  return { w, h, dpr, scale, left: -30, ground };
}

/** The span of lane the screen shows. */
export const span = (v: View) => v.w / v.scale;
export const clampLeft = (v: View, left: number) => {
  const s = span(v);
  const lo = -30;
  const hi = LANE + 30 - s;
  return hi < lo ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, left));
};
const sx = (v: View, x: number) => (x - v.left) * v.scale;

interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; r: number; kind: "dot" | "note" | "ring" | "text"; text?: string }
export interface Fx {
  parts: Particle[];
  shake: number;
  /** The Good Vibes Blast's wave front, in lane x, or null. */
  wave: number | null;
  flash: number;
  banner: { text: string; t: number } | null;
}
export const newFx = (): Fx => ({ parts: [], shake: 0, wave: null, flash: 0, banner: null });

const GOOD_POP = ["#ffe14d", "#ff8fd1", "#7cf0ff", "#9dff7a", "#ffffff"];

export function absorb(fx: Fx, events: GameEvent[], groundY = 0) {
  for (const e of events) {
    if (e.k === "hit") {
      const n = e.area ? 10 : 5;
      for (let i = 0; i < n; i++) {
        fx.parts.push({
          x: e.x, y: 26 + Math.random() * 20, vx: (Math.random() - 0.5) * 140, vy: 60 + Math.random() * 120,
          life: 0, max: 0.4 + Math.random() * 0.2, color: e.side === "good" ? GOOD_POP[i % GOOD_POP.length] : "#8a7aa8", r: 2 + Math.random() * 2.5, kind: "dot",
        });
      }
      if (e.kind === "boombox") {
        for (let i = 0; i < 3; i++) fx.parts.push({ x: e.x + 60, y: 40 + i * 10, vx: -160 - i * 30, vy: 30, life: 0, max: 0.8, color: ["#ff3fd1", "#38e8ff", "#ffe14d"][i], r: 9, kind: "note" });
      }
      fx.parts.push({ x: e.x, y: 60 + Math.random() * 10, vx: 0, vy: 45, life: 0, max: 0.7, color: e.side === "good" ? "#fff6a8" : "#c9b6ff", r: 0, kind: "text", text: String(Math.round(e.dmg)) });
    } else if (e.k === "pop") {
      const bad = e.side === "bad";
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        const sp = 90 + Math.random() * 120;
        fx.parts.push({
          x: e.x, y: 30, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp + 60, life: 0, max: 0.6 + Math.random() * 0.4,
          color: bad ? GOOD_POP[i % GOOD_POP.length] : "#6b6680", r: 2.5 + Math.random() * 2.5, kind: "dot",
        });
      }
      if (bad && e.reward) fx.parts.push({ x: e.x, y: 80, vx: 0, vy: 40, life: 0, max: 1.1, color: "#7cff6b", r: 0, kind: "text", text: `+${e.reward}` });
    } else if (e.k === "base") {
      fx.shake = Math.max(fx.shake, e.side === "good" ? 7 : 3);
    } else if (e.k === "blast") {
      fx.wave = TOWER_X;
      fx.flash = 1;
      fx.shake = 10;
    } else if (e.k === "rush") {
      fx.banner = { text: "THE GLOOM FORT IS FURIOUS!", t: 0 };
    } else if (e.k === "jar") {
      fx.banner = { text: `VIBE JAR LEVEL ${e.level}`, t: 0 };
    }
  }
  void groundY;
}

export function stepFx(fx: Fx, dt: number) {
  for (const p of fx.parts) {
    p.life += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.kind === "dot") p.vy -= 260 * dt;
  }
  fx.parts = fx.parts.filter((p) => p.life < p.max);
  fx.shake = Math.max(0, fx.shake - dt * 30);
  fx.flash = Math.max(0, fx.flash - dt * 2.5);
  if (fx.wave !== null) {
    fx.wave -= 900 * dt;
    if (fx.wave < TOWER_X - 560) fx.wave = null;
  }
  if (fx.banner) {
    fx.banner.t += dt;
    if (fx.banner.t > 2.2) fx.banner = null;
  }
}

// ---- Scenery ---------------------------------------------------------------

const SKIES: Array<[string, string, string]> = [
  ["#7fd3ff", "#bfe9ff", "#ffe9b8"],
  ["#ff9e7a", "#ffc79a", "#ffe2b0"],
  ["#3a2a66", "#6b4a8f", "#c07aa8"],
];
const GRASS = ["#7ad35a", "#c2a24a", "#5a4a7a"];

function hills(x: CanvasRenderingContext2D, v: View, par: number, base: number, amp: number, color: string, seed: number) {
  x.fillStyle = color;
  x.beginPath();
  x.moveTo(0, v.h);
  const off = v.left * v.scale * par;
  for (let px = 0; px <= v.w + 20; px += 20) {
    const t = (px + off) / 140 + seed;
    const y = base - amp * (0.55 + 0.45 * Math.sin(t) * Math.cos(t * 0.37 + seed));
    x.lineTo(px, y);
  }
  x.lineTo(v.w, v.h);
  x.closePath();
  x.fill();
}

function background(x: CanvasRenderingContext2D, v: View, stage: number, time: number) {
  const [a, b, c] = SKIES[stage] ?? SKIES[0];
  const g = x.createLinearGradient(0, 0, 0, v.ground);
  g.addColorStop(0, a);
  g.addColorStop(0.6, b);
  g.addColorStop(1, c);
  x.fillStyle = g;
  x.fillRect(0, 0, v.w, v.h);
  // Sun or moon.
  x.fillStyle = stage === 2 ? "rgba(255,240,255,0.85)" : "rgba(255,250,220,0.95)";
  x.beginPath();
  x.arc(v.w * 0.8 - v.left * v.scale * 0.05, v.ground * 0.25, Math.max(18, v.h * 0.05), 0, Math.PI * 2);
  x.fill();
  // Drifting clouds.
  x.fillStyle = stage === 2 ? "rgba(200,170,230,0.35)" : "rgba(255,255,255,0.7)";
  for (let i = 0; i < 6; i++) {
    const cx = ((i * 260 + time * (8 + i * 2) - v.left * v.scale * 0.2) % (v.w + 300)) - 150;
    const cy = v.ground * (0.12 + (i % 3) * 0.1);
    for (let j = 0; j < 3; j++) {
      x.beginPath();
      x.arc(cx + j * 26, cy + (j === 1 ? -10 : 0), 22, 0, Math.PI * 2);
      x.fill();
    }
  }
  hills(x, v, 0.3, v.ground - 30, 60, stage === 2 ? "#4a3a70" : stage === 1 ? "#e0a070" : "#9fdcf0", 1.3);
  hills(x, v, 0.6, v.ground - 6, 36, stage === 2 ? "#3a2c5a" : stage === 1 ? "#cf8a58" : "#8ccf7a", 4.1);
  // The road.
  x.fillStyle = GRASS[stage] ?? GRASS[0];
  x.fillRect(0, v.ground, v.w, v.h - v.ground);
  x.fillStyle = "rgba(0,0,0,0.12)";
  x.fillRect(0, v.ground, v.w, 6);
  x.fillStyle = "rgba(255,255,255,0.25)";
  for (let lx = Math.floor(v.left / 60) * 60; lx < v.left + span(v) + 60; lx += 60) {
    x.fillRect(sx(v, lx), v.ground + 14, 26 * v.scale, 3);
  }
}

function tower(x: CanvasRenderingContext2D, v: View, g: Game, t: number) {
  const s = v.scale;
  const bx = sx(v, TOWER_X);
  const gy = v.ground;
  const w = 70 * s;
  const h = 210 * s;
  const hurt = 1 - g.towerHp / 2000;
  x.save();
  x.translate(bx, gy);
  // Body: rainbow bands.
  const bands = ["#ff5fa2", "#ff9e3d", "#ffe14d", "#7cff6b", "#38e8ff", "#a66bff"];
  bands.forEach((c, i) => {
    x.fillStyle = c;
    const y0 = -h * (i + 1) / bands.length;
    const ww = w * (1 - i * 0.06);
    x.fillRect(-ww / 2, y0, ww, h / bands.length + 1);
  });
  // Windows.
  x.fillStyle = "rgba(255,255,255,0.8)";
  for (let i = 0; i < 5; i++) {
    x.beginPath();
    x.arc(0, -h * (i + 0.5) / 6, 6 * s, 0, Math.PI * 2);
    x.fill();
  }
  // The V on top.
  x.translate(0, -h - 14 * s);
  x.rotate(Math.sin(t * 2) * 0.08);
  x.font = `900 ${Math.round(48 * s)}px system-ui, sans-serif`;
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.shadowColor = "#ffffff";
  x.shadowBlur = 18;
  x.fillStyle = "#ffffff";
  x.fillText("V", 0, 0);
  x.restore();
  if (hurt > 0.3) {
    x.strokeStyle = "rgba(40,20,60,0.6)";
    x.lineWidth = 2;
    x.beginPath();
    x.moveTo(bx - w * 0.2, gy - h * 0.3);
    x.lineTo(bx + w * 0.1, gy - h * 0.45);
    x.lineTo(bx - w * 0.05, gy - h * 0.6);
    x.stroke();
  }
}

function fort(x: CanvasRenderingContext2D, v: View, g: Game, t: number) {
  const s = v.scale;
  const bx = sx(v, FORT_X);
  const gy = v.ground;
  const w = 110 * s;
  const h = 170 * s;
  x.save();
  x.translate(bx, gy);
  x.fillStyle = "#3d3352";
  x.fillRect(-w / 2, -h, w, h);
  // Battlements.
  for (let i = 0; i < 5; i++) x.fillRect(-w / 2 + i * (w / 4.5), -h - 16 * s, w / 9, 16 * s);
  // Angry face.
  x.fillStyle = "#ff4a6b";
  x.beginPath();
  x.ellipse(-w * 0.2, -h * 0.62, 9 * s, 6 * s, 0.3, 0, Math.PI * 2);
  x.ellipse(w * 0.2, -h * 0.62, 9 * s, 6 * s, -0.3, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = "#1c1628";
  x.beginPath();
  x.moveTo(-w * 0.22, -h * 0.05);
  x.lineTo(-w * 0.22, -h * 0.32);
  x.quadraticCurveTo(0, -h * 0.52, w * 0.22, -h * 0.32);
  x.lineTo(w * 0.22, -h * 0.05);
  x.fill();
  // A raincloud sulking overhead.
  const cy = -h - 60 * s + Math.sin(t * 1.3) * 4 * s;
  x.fillStyle = "#5a5070";
  for (let j = -1; j <= 1; j++) {
    x.beginPath();
    x.arc(j * 26 * s, cy + (j === 0 ? -8 * s : 0), 24 * s, 0, Math.PI * 2);
    x.fill();
  }
  x.strokeStyle = "rgba(140,170,255,0.7)";
  x.lineWidth = 1.5;
  for (let i = 0; i < 6; i++) {
    const rx = (i - 2.5) * 12 * s;
    const ry = cy + 20 * s + ((t * 120 + i * 37) % (40 * s));
    x.beginPath();
    x.moveTo(rx, ry);
    x.lineTo(rx - 2, ry + 8 * s);
    x.stroke();
  }
  x.restore();
  void g;
}

// ---- Characters ------------------------------------------------------------

function eyes(x: CanvasRenderingContext2D, r: number, dx: number, y: number, mood: "happy" | "mad" | "sleepy", look: number) {
  for (const side of [-1, 1]) {
    const ex = side * dx;
    if (mood === "sleepy") {
      x.strokeStyle = "#2a2440";
      x.lineWidth = Math.max(1.5, r * 0.12);
      x.beginPath();
      x.arc(ex, y, r * 0.16, 0.15 * Math.PI, 0.85 * Math.PI);
      x.stroke();
      continue;
    }
    x.fillStyle = "#ffffff";
    x.beginPath();
    x.ellipse(ex, y, r * 0.2, r * 0.24, 0, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = mood === "mad" ? "#c81e3c" : "#1d1730";
    x.beginPath();
    x.arc(ex + look * r * 0.07, y + r * 0.03, r * 0.11, 0, Math.PI * 2);
    x.fill();
    if (mood === "mad") {
      x.strokeStyle = "#1d1730";
      x.lineWidth = Math.max(2, r * 0.12);
      x.beginPath();
      x.moveTo(ex - side * r * 0.24, y - r * 0.32);
      x.lineTo(ex + side * r * 0.16, y - r * 0.18);
      x.stroke();
    }
  }
}

function mouth(x: CanvasRenderingContext2D, r: number, y: number, happy: boolean, open: number) {
  x.strokeStyle = "#2a2440";
  x.fillStyle = "#7a2440";
  x.lineWidth = Math.max(1.5, r * 0.1);
  x.beginPath();
  if (happy) {
    x.arc(0, y - r * 0.08, r * (0.22 + open * 0.05), 0.15 * Math.PI, 0.85 * Math.PI);
    if (open > 0.3) x.fill();
    else x.stroke();
  } else {
    x.arc(0, y + r * 0.2, r * 0.2, 1.15 * Math.PI, 1.85 * Math.PI);
    x.stroke();
  }
}

function legs(x: CanvasRenderingContext2D, r: number, walk: number, color: string) {
  x.strokeStyle = color;
  x.lineWidth = Math.max(2, r * 0.16);
  x.lineCap = "round";
  for (const side of [-1, 1]) {
    const sw = Math.sin(walk + (side > 0 ? Math.PI : 0)) * r * 0.25;
    x.beginPath();
    x.moveTo(side * r * 0.3, -r * 0.35);
    x.lineTo(side * r * 0.3 + sw, 0);
    x.stroke();
  }
}

export interface Pose {
  /** Seconds alive, for idle motion. */
  age: number;
  walking: boolean;
  /** 0..1 through an attack wind-up, 1..2 through the rest after it. */
  attack: number;
  knock: boolean;
  /** 0..1 popping. */
  pop: number;
}

/**
 * Draws one character standing at (0, 0) on the ground, facing `face`
 * (-1 left, 1 right), body radius `r` in pixels.
 */
export function drawUnit(x: CanvasRenderingContext2D, kind: Kind, r: number, face: number, p: Pose, boss = false) {
  x.save();
  if (p.pop > 0) {
    x.globalAlpha = 1 - p.pop;
    x.scale(1 + p.pop * 0.6, 1 - p.pop * 0.6);
  }
  const walk = p.walking ? p.age * 12 : 0;
  const bob = p.walking ? Math.abs(Math.sin(walk)) * r * 0.12 : Math.sin(p.age * 3) * r * 0.04;
  const wind = p.attack > 0 && p.attack < 1 ? p.attack : 0;
  const strike = p.attack >= 1 && p.attack < 1.25 ? 1 - (p.attack - 1) * 4 : 0;
  const lean = (wind * -0.18 + strike * 0.35) * face;
  if (p.knock) x.rotate(-face * 0.5);
  x.scale(face < 0 ? -1 : 1, 1);
  x.translate(0, -bob);
  x.rotate(lean * (face < 0 ? -1 : 1));
  const look = 1;
  switch (kind) {
    case "sunny": {
      legs(x, r, walk, "#e0a020");
      x.translate(0, -r * 1.25);
      x.save();
      x.rotate(p.age * 1.5);
      x.fillStyle = "#ffb01f";
      for (let i = 0; i < 10; i++) {
        x.rotate((Math.PI * 2) / 10);
        x.beginPath();
        x.moveTo(r * 0.85, -r * 0.18);
        x.lineTo(r * 1.35, 0);
        x.lineTo(r * 0.85, r * 0.18);
        x.fill();
      }
      x.restore();
      x.fillStyle = "#ffe14d";
      x.beginPath();
      x.arc(0, 0, r, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = "rgba(255,120,150,0.5)";
      x.beginPath();
      x.arc(-r * 0.55, r * 0.25, r * 0.16, 0, Math.PI * 2);
      x.arc(r * 0.6, r * 0.25, r * 0.16, 0, Math.PI * 2);
      x.fill();
      eyes(x, r, r * 0.32, -r * 0.12, "happy", look);
      mouth(x, r, r * 0.32, true, strike);
      break;
    }
    case "fluff": {
      legs(x, r, walk, "#c8d4ef");
      x.translate(0, -r * 1.05);
      const puff = 1 + strike * 0.12;
      x.fillStyle = "#ffffff";
      const blobs: Array<[number, number, number]> = [[-0.55, 0.15, 0.55], [0.55, 0.15, 0.55], [0, -0.25, 0.7], [-0.2, 0.3, 0.6], [0.3, 0.3, 0.55]];
      for (const [bx, by, br] of blobs) {
        x.beginPath();
        x.arc(bx * r * puff, by * r, br * r * puff, 0, Math.PI * 2);
        x.fill();
      }
      x.fillStyle = "rgba(170,190,230,0.45)";
      x.beginPath();
      x.ellipse(0, r * 0.62, r * 0.9, r * 0.16, 0, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = "rgba(255,140,170,0.55)";
      x.beginPath();
      x.arc(-r * 0.5, r * 0.15, r * 0.13, 0, Math.PI * 2);
      x.arc(r * 0.5, r * 0.15, r * 0.13, 0, Math.PI * 2);
      x.fill();
      eyes(x, r, r * 0.28, -r * 0.08, wind > 0 || strike > 0 ? "happy" : "sleepy", look);
      mouth(x, r, r * 0.3, true, strike);
      break;
    }
    case "boombox": {
      legs(x, r, walk, "#2a2440");
      x.translate(0, -r * 1.05);
      const w = r * 1.9;
      const h = r * 1.25;
      x.strokeStyle = "#2a2440";
      x.lineWidth = r * 0.14;
      x.beginPath();
      x.arc(0, -h / 2, r * 0.5, Math.PI, 0);
      x.stroke();
      x.fillStyle = "#ff3fd1";
      x.beginPath();
      x.roundRect(-w / 2, -h / 2, w, h, r * 0.25);
      x.fill();
      const pulse = 1 + strike * 0.25 + Math.sin(p.age * 8) * 0.04;
      for (const side of [-1, 1]) {
        x.fillStyle = "#2a2440";
        x.beginPath();
        x.arc(side * w * 0.28, r * 0.1, r * 0.36 * pulse, 0, Math.PI * 2);
        x.fill();
        x.fillStyle = "#38e8ff";
        x.beginPath();
        x.arc(side * w * 0.28, r * 0.1, r * 0.15 * pulse, 0, Math.PI * 2);
        x.fill();
      }
      x.fillStyle = "#fff6a8";
      x.fillRect(-r * 0.25, -h * 0.38, r * 0.5, r * 0.22);
      // A little face on the tape deck.
      eyes(x, r * 0.55, r * 0.12, -h * 0.05, "happy", look);
      mouth(x, r * 0.5, r * 0.3, true, strike);
      break;
    }
    case "grump": {
      legs(x, r, walk, "#3a3450");
      x.translate(0, -r * 1.1);
      x.fillStyle = "#5c5674";
      const blobs: Array<[number, number, number]> = [[-0.5, 0.1, 0.55], [0.5, 0.1, 0.55], [0, -0.2, 0.7]];
      for (const [bx, by, br] of blobs) {
        x.beginPath();
        x.arc(bx * r, by * r, br * r, 0, Math.PI * 2);
        x.fill();
      }
      eyes(x, r, r * 0.3, -r * 0.05, "mad", look);
      mouth(x, r, r * 0.25, false, 0);
      if (strike > 0) {
        x.strokeStyle = "#ffe14d";
        x.lineWidth = r * 0.14;
        x.beginPath();
        x.moveTo(r * 0.8, r * 0.1);
        x.lineTo(r * 1.2, r * 0.4);
        x.lineTo(r * 1.0, r * 0.5);
        x.lineTo(r * 1.4, r * 0.9);
        x.stroke();
      }
      break;
    }
    case "golem": {
      legs(x, r, walk * 0.6, "#2c2638");
      x.translate(0, -r * 1.15);
      x.fillStyle = boss ? "#4a2a5a" : "#4a4458";
      x.beginPath();
      x.roundRect(-r * 0.9, -r * 0.95, r * 1.8, r * 1.7, r * 0.3);
      x.fill();
      x.fillStyle = "rgba(0,0,0,0.25)";
      x.fillRect(-r * 0.6, r * 0.25, r * 0.5, r * 0.12);
      x.fillRect(r * 0.1, -r * 0.7, r * 0.6, r * 0.1);
      // Arms: one comes down in the slam.
      const arm = wind * -1.2 + strike * 1.6;
      x.save();
      x.translate(r * 0.85, -r * 0.3);
      x.rotate(-0.4 + arm);
      x.fillStyle = "#3b3548";
      x.beginPath();
      x.roundRect(-r * 0.2, 0, r * 0.4, r * 0.95, r * 0.15);
      x.fill();
      x.restore();
      x.fillStyle = "#ff4a6b";
      x.shadowColor = "#ff4a6b";
      x.shadowBlur = r * 0.5;
      x.beginPath();
      x.ellipse(-r * 0.32, -r * 0.35, r * 0.16, r * 0.1, 0.25, 0, Math.PI * 2);
      x.ellipse(r * 0.32, -r * 0.35, r * 0.16, r * 0.1, -0.25, 0, Math.PI * 2);
      x.fill();
      x.shadowBlur = 0;
      mouth(x, r, r * 0.05, false, 0);
      if (boss) {
        x.fillStyle = "#ffd23f";
        x.beginPath();
        x.moveTo(-r * 0.5, -r * 0.95);
        x.lineTo(-r * 0.35, -r * 1.35);
        x.lineTo(-r * 0.1, -r * 1.05);
        x.lineTo(r * 0.1, -r * 1.4);
        x.lineTo(r * 0.3, -r * 1.05);
        x.lineTo(r * 0.5, -r * 1.35);
        x.lineTo(r * 0.55, -r * 0.95);
        x.fill();
      }
      break;
    }
    case "buzzkill": {
      // It hovers; no legs.
      const hover = Math.sin(p.age * 6) * r * 0.15;
      x.translate(0, -r * 2 + hover);
      x.fillStyle = "rgba(220,230,255,0.6)";
      const flap = Math.sin(p.age * 40) * 0.5;
      x.beginPath();
      x.ellipse(-r * 0.2, -r * 0.7, r * 0.35, r * 0.6, -0.6 + flap, 0, Math.PI * 2);
      x.ellipse(r * 0.25, -r * 0.7, r * 0.35, r * 0.6, 0.6 - flap, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = "#2b2438";
      x.beginPath();
      x.ellipse(0, 0, r * 1.05, r * 0.75, 0, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = "#8a4aff";
      for (const bx of [-0.35, 0.1]) x.fillRect(bx * r - r * 0.12, -r * 0.7, r * 0.22, r * 1.4);
      x.fillStyle = "#2b2438";
      x.beginPath();
      x.moveTo(-r * 0.95, -r * 0.1);
      x.lineTo(-r * 1.5 - strike * r * 0.3, 0);
      x.lineTo(-r * 0.95, r * 0.15);
      x.fill();
      x.translate(r * 0.55, -r * 0.05);
      eyes(x, r * 0.75, r * 0.2, -r * 0.05, "mad", look);
      mouth(x, r * 0.6, r * 0.22, false, 0);
      break;
    }
  }
  x.restore();
}

function poseOf(u: Unit): Pose {
  const sp = UNITS[u.kind];
  let attack = 0;
  if (u.state === "windup") attack = Math.min(0.999, u.t / sp.windup);
  else if (u.state === "rest") attack = 1 + Math.min(0.999, u.t / sp.rest);
  return { age: u.age + u.id * 0.37, walking: u.state === "walk", attack, knock: u.state === "knock", pop: u.state === "dead" ? Math.min(1, u.t * 2) : 0 };
}

export function unitRadius(kind: Kind, boss: boolean, scale: number) {
  return UNITS[kind].size * (boss ? 1.6 : 1) * scale * 1.05;
}

export function drawFrame(x: CanvasRenderingContext2D, v: View, g: Game, fx: Fx, wall: number) {
  x.save();
  x.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
  if (fx.shake > 0) x.translate((Math.random() - 0.5) * fx.shake, (Math.random() - 0.5) * fx.shake);
  background(x, v, g.stage, wall);
  fort(x, v, g, wall);
  tower(x, v, g, wall);

  // Back to front: bigger things behind, a little vertical stagger so a crowd reads.
  const list = [...g.units].sort((a, b) => UNITS[b.kind].size - UNITS[a.kind].size || a.id - b.id);
  for (const u of list) {
    const r = unitRadius(u.kind, u.boss, v.scale);
    const px = sx(v, u.x);
    if (px < -80 || px > v.w + 80) continue;
    const lift = ((u.id * 7) % 5) * 2.2 * v.scale;
    x.save();
    x.translate(px, v.ground + 4 - lift);
    // Shadow.
    x.fillStyle = "rgba(0,0,0,0.18)";
    x.beginPath();
    x.ellipse(0, 0, r * 0.9, r * 0.22, 0, 0, Math.PI * 2);
    x.fill();
    drawUnit(x, u.kind, r, u.side === "good" ? -1 : 1, poseOf(u), u.boss);
    // Health bar once hurt.
    if (u.state !== "dead" && u.hp < u.maxHp) {
      const bw = r * 1.8;
      const by = -r * (u.kind === "buzzkill" ? 3.3 : 2.7);
      x.fillStyle = "rgba(0,0,0,0.35)";
      x.fillRect(-bw / 2, by, bw, 4);
      x.fillStyle = u.side === "good" ? "#7cff6b" : "#ff4a6b";
      x.fillRect(-bw / 2, by, bw * (u.hp / u.maxHp), 4);
    }
    x.restore();
  }

  // Particles live in lane x, height above the ground.
  for (const p of fx.parts) {
    const k = 1 - p.life / p.max;
    const px = sx(v, p.x);
    const py = v.ground - p.y * v.scale;
    x.globalAlpha = Math.max(0, k);
    if (p.kind === "text") {
      x.font = `900 ${Math.round(Math.max(12, 16 * v.scale))}px system-ui, sans-serif`;
      x.textAlign = "center";
      x.lineWidth = 3;
      x.strokeStyle = "rgba(20,10,40,0.7)";
      x.strokeText(p.text ?? "", px, py);
      x.fillStyle = p.color;
      x.fillText(p.text ?? "", px, py);
    } else if (p.kind === "note") {
      x.font = `900 ${Math.round(p.r * 2 * v.scale + 6)}px system-ui, sans-serif`;
      x.fillStyle = p.color;
      x.textAlign = "center";
      x.fillText("♪", px, py);
    } else {
      x.fillStyle = p.color;
      x.beginPath();
      x.arc(px, py, p.r, 0, Math.PI * 2);
      x.fill();
    }
  }
  x.globalAlpha = 1;

  // The Good Vibes Blast: a rainbow wall rolling out from the tower.
  if (fx.wave !== null) {
    const wx = sx(v, fx.wave);
    const colors = ["#ff5fa2", "#ffe14d", "#7cff6b", "#38e8ff", "#a66bff"];
    colors.forEach((c, i) => {
      x.fillStyle = c;
      x.globalAlpha = 0.55;
      x.fillRect(wx + i * 7, v.ground - 160 * v.scale, 7, 160 * v.scale);
    });
    x.globalAlpha = 1;
  }
  if (fx.flash > 0) {
    x.fillStyle = `rgba(255,255,255,${fx.flash * 0.35})`;
    x.fillRect(0, 0, v.w, v.h);
  }
  if (fx.banner) {
    const t = fx.banner.t;
    const a = Math.min(1, t * 4, (2.2 - t) * 3);
    x.globalAlpha = Math.max(0, a);
    x.font = `900 ${Math.round(Math.min(40, v.w / 16))}px system-ui, sans-serif`;
    x.textAlign = "center";
    x.lineWidth = 6;
    x.strokeStyle = "#2a1450";
    x.strokeText(fx.banner.text, v.w / 2, v.h * 0.3);
    x.fillStyle = "#fff6a8";
    x.fillText(fx.banner.text, v.w / 2, v.h * 0.3);
    x.globalAlpha = 1;
  }
  x.restore();
}

/** Paints a portrait for a button or the title screen. */
export function portrait(c: HTMLCanvasElement, kind: Kind, age = 0) {
  const x = c.getContext("2d");
  if (!x) return;
  const w = c.width;
  const h = c.height;
  x.clearRect(0, 0, w, h);
  x.save();
  const r = Math.min(w, h) * (kind === "buzzkill" ? 0.2 : kind === "golem" || kind === "fluff" ? 0.27 : 0.3);
  x.translate(w / 2, h * (kind === "buzzkill" ? 0.86 : 0.92));
  drawUnit(x, kind, r, UNITS[kind].side === "good" ? -1 : 1, { age, walking: false, attack: 0, knock: false, pop: 0 });
  x.restore();
}

export const STAGE_NAMES = STAGES.map((s) => s.name);
