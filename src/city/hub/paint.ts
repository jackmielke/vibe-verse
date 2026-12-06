/**
 * Dude Heaven's painted textures: the facades, the rooftop sign, the lobby's
 * video wall, the directory, neon signs, the cage's chain link, a ball.
 * Everything is drawn once at build time except the video wall (scrolled by
 * its texture offset) and the barber shop's TV (repainted every few seconds).
 */
import * as THREE from "three";
import { canvas, rng, tex } from "../landmarks/common";
import { FLOORS, HALF, PARAPET, ROOF_Y } from "./layout";

/**
 * An opaque near-black with `k` of `accent` in it. (A gradient to a
 * translucent accent interpolates the colour un-premultiplied, so its middle
 * comes out bright: the facade was teal and orange instead of black glass.)
 */
function tint(accent: string, k: number): string {
  const n = parseInt(accent.slice(1, 7), 16);
  const base = [8, 9, 13];
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v, i) => Math.round(base[i] + (v - base[i]) * k));
  return `rgb(${ch[0]},${ch[1]},${ch[2]})`;
}

export const FONT = `"Avenir Next", "Futura", "Trebuchet MS", "Helvetica Neue", Arial, sans-serif`;

/** Text with a neon glow: the stroke tube plus a soft halo of the same colour. */
export function glowText(x: CanvasRenderingContext2D, s: string, cx: number, cy: number, px: number, color: string, weight = 800, maxW = Infinity) {
  x.save();
  x.font = `${weight} ${px}px ${FONT}`;
  x.textAlign = "center";
  x.textBaseline = "middle";
  const w = x.measureText(s).width;
  if (w > maxW) {
    const k = maxW / w;
    x.translate(cx, cy);
    x.scale(k, 1);
    x.translate(-cx, -cy);
  }
  x.shadowColor = color;
  x.shadowBlur = px * 0.55;
  x.fillStyle = color;
  x.fillText(s, cx, cy);
  x.shadowBlur = px * 0.22;
  x.fillText(s, cx, cy);
  x.shadowBlur = 0;
  x.fillStyle = "rgba(255,255,255,0.85)";
  x.font = `${weight} ${px * 0.96}px ${FONT}`;
  x.fillText(s, cx, cy);
  x.restore();
}

/** A neon sign on a transparent board. Height of the text is most of the board. */
export function neonSign(lines: Array<{ text: string; color: string; size?: number }>, w = 1024, h = 256): THREE.CanvasTexture {
  const { c, x } = canvas(w, h);
  x.clearRect(0, 0, w, h);
  const total = lines.reduce((s, l) => s + (l.size ?? 1), 0);
  let y = 0;
  for (const l of lines) {
    const share = (l.size ?? 1) / total;
    const lh = h * share;
    glowText(x, l.text, w / 2, y + lh / 2, lh * 0.62, l.color, 800, w * 0.9);
    y += lh;
  }
  return tex(c, false);
}

/**
 * The north face, 26 m wide and up to the parapet: black glass in a fine grid,
 * a neon band at every slab, and each floor's name lit in its own colour so
 * the street can read what is upstairs.
 */
export function northFacade(): THREE.CanvasTexture {
  const W = 1024;
  const Hm = ROOF_Y + PARAPET;
  const H = Math.round((W * Hm) / (2 * HALF));
  const { c, x } = canvas(W, H);
  const r = rng(31);
  const Y = (m: number) => H - (m / Hm) * H;
  const X = (m: number) => ((m + HALF) / (2 * HALF)) * W;
  x.fillStyle = "#050507";
  x.fillRect(0, 0, W, H);
  // Glass panes, faintly lit from inside in each floor's colour.
  for (const f of FLOORS) {
    if (f.key === "roof") continue;
    const top = f.y + f.h, bot = f.y;
    for (let i = 0; i < 26; i++) {
      const x0 = X(-HALF + i);
      const g = x.createLinearGradient(0, Y(top), 0, Y(bot));
      g.addColorStop(0, "#0b0c12");
      g.addColorStop(1, tint(f.accent, r() < 0.5 ? 0.1 : 0.16));
      x.fillStyle = g;
      x.fillRect(x0 + 1, Y(top) + 2, W / 26 - 2, Y(bot) - Y(top) - 4);
    }
    // A thin lit line at each floor's sill, like a strip light behind the glass.
    x.fillStyle = `${f.accent}aa`;
    x.fillRect(0, Y(bot + 0.9), W, 2);
  }
  // Slab bands: black with a neon edge.
  for (const f of FLOORS) {
    if (f.key === "lobby") continue;
    x.fillStyle = "#020203";
    x.fillRect(0, Y(f.y + 0.05), W, Y(f.y - 0.35) - Y(f.y + 0.05));
    x.save();
    x.shadowColor = f.accent;
    x.shadowBlur = 14;
    x.fillStyle = f.accent;
    x.fillRect(0, Y(f.y - 0.12), W, 4);
    x.restore();
  }
  // Floor names, left aligned, in neon.
  for (const f of FLOORS) {
    if (f.key === "lobby" || f.key === "roof") continue;
    const mid = f.y + f.h / 2;
    x.save();
    x.textAlign = "left";
    glowTextLeft(x, `${f.label}  ${f.name.toUpperCase()}`, X(-HALF + 1.2), Y(mid), 34, f.accent);
    x.restore();
  }
  // The lobby: a tall frame of light round the doors.
  x.save();
  x.shadowColor = "#53f3ff";
  x.shadowBlur = 18;
  x.strokeStyle = "#53f3ff";
  x.lineWidth = 4;
  x.strokeRect(X(-4.2), Y(6.2), X(4.2) - X(-4.2), Y(0) - Y(6.2));
  x.restore();
  // Vertical neon piping at the corners.
  for (const m of [-HALF + 0.25, HALF - 0.25]) {
    x.save();
    x.shadowColor = "#ff4fd8";
    x.shadowBlur = 16;
    x.fillStyle = "#ff4fd8";
    x.fillRect(X(m) - 3, 0, 6, H);
    x.restore();
  }
  // Parapet: black with a cyan cap line.
  x.fillStyle = "#020203";
  x.fillRect(0, 0, W, Y(ROOF_Y));
  x.save();
  x.shadowColor = "#53f3ff";
  x.shadowBlur = 12;
  x.fillStyle = "#53f3ff";
  x.fillRect(0, 2, W, 4);
  x.restore();
  return tex(c, false);
}

function glowTextLeft(x: CanvasRenderingContext2D, s: string, lx: number, cy: number, px: number, color: string) {
  x.font = `800 ${px}px ${FONT}`;
  const w = x.measureText(s).width;
  glowText(x, s, lx + w / 2, cy, px, color);
}

/** The other three faces: black glass, faint panes, neon piping, slab lines. */
export function sideFacade(seed: number): THREE.CanvasTexture {
  const W = 1024;
  const Hm = ROOF_Y + PARAPET;
  const H = Math.round((W * Hm) / (2 * HALF));
  const { c, x } = canvas(W, H);
  const r = rng(seed);
  const Y = (m: number) => H - (m / Hm) * H;
  x.fillStyle = "#050507";
  x.fillRect(0, 0, W, H);
  for (const f of FLOORS) {
    if (f.key === "roof") continue;
    for (let i = 0; i < 13; i++) {
      const x0 = (i / 13) * W;
      const lit = r() < 0.55;
      x.fillStyle = lit ? tint(f.accent, 0.1) : "#0a0a10";
      x.fillRect(x0 + 2, Y(f.y + f.h) + 3, W / 13 - 4, Y(f.y) - Y(f.y + f.h) - 6);
    }
    if (f.key !== "lobby") {
      x.fillStyle = "#020203";
      x.fillRect(0, Y(f.y + 0.05), W, Y(f.y - 0.35) - Y(f.y + 0.05));
      x.save();
      x.shadowColor = f.accent;
      x.shadowBlur = 12;
      x.fillStyle = f.accent;
      x.fillRect(0, Y(f.y - 0.12), W, 3);
      x.restore();
    }
  }
  for (const xm of [6, W - 6]) {
    x.save();
    x.shadowColor = "#ff4fd8";
    x.shadowBlur = 14;
    x.fillStyle = "#ff4fd8";
    x.fillRect(xm - 3, 0, 6, H);
    x.restore();
  }
  x.fillStyle = "#020203";
  x.fillRect(0, 0, W, Y(ROOF_Y));
  x.save();
  x.shadowColor = "#53f3ff";
  x.shadowBlur = 12;
  x.fillStyle = "#53f3ff";
  x.fillRect(0, 2, W, 4);
  x.restore();
  return tex(c, false);
}

/** The rooftop sign: DUDE HEAVEN in white-hot neon with a pink and cyan halo. */
export function heavenSign(): THREE.CanvasTexture {
  const { c, x } = canvas(2048, 512);
  x.clearRect(0, 0, 2048, 512);
  glowText(x, "DUDE HEAVEN", 1024, 270, 300, "#ff4fd8", 900, 1960);
  return tex(c, false);
}

/**
 * The lobby's video wall: one long strip of promos, one per floor, scrolled
 * by the texture's offset (no repainting).
 */
export function promoStrip(): THREE.CanvasTexture {
  const W = 4096, H = 256;
  const { c, x } = canvas(W, H);
  x.fillStyle = "#030305";
  x.fillRect(0, 0, W, H);
  const promos: Array<{ big: string; small: string; color: string; emoji: string }> = [
    { big: "DUDE HEAVEN", small: "FIVE FLOORS OF GOOD TIMES", color: "#53f3ff", emoji: "😇" },
    { big: "THE BAR & STAGE", small: "FLOOR 2 · LIVE BAND · DANCE FLOOR", color: "#ff4fd8", emoji: "🎸" },
    { big: "IRON TEMPLE", small: "FLOOR 3 · SQUAT · PRESS · CURL · SPRINT", color: "#ffb547", emoji: "🏋️" },
    { big: "GAME ROOM", small: "FLOOR 4 · POOL · PING PONG", color: "#7cff6b", emoji: "🎱" },
    { big: "ROOFTOP COURTS", small: "ROOF · THE SHOOTOUT · 3V3", color: "#ff7a3d", emoji: "🏀" },
    { big: "FADE STREET BARBERS", small: "FLOOR 1 · WALK-INS WELCOME", color: "#ffe066", emoji: "💈" },
    { big: "VR LAB", small: "FLOOR 1 · HAPTIC SUITS · ORB RUN", color: "#9d7bff", emoji: "🥽" },
    { big: "NO BAD VIBES", small: "LEAVE YOUR WORRIES AT THE DOOR", color: "#53f3ff", emoji: "✨" },
  ];
  const cell = W / promos.length;
  promos.forEach((p, i) => {
    const cx = cell * i + cell / 2;
    x.save();
    x.strokeStyle = `${p.color}55`;
    x.lineWidth = 3;
    x.strokeRect(cell * i + 12, 14, cell - 24, H - 28);
    x.restore();
    x.font = `120px ${FONT}`;
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText(p.emoji, cell * i + 90, H / 2);
    glowText(x, p.big, cx + 40, 104, 70, p.color, 900, cell - 220);
    glowText(x, p.small, cx + 40, 182, 30, "#d8d8ff", 700, cell - 220);
  });
  const t = tex(c, false);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** The directory pylon's face: every floor, top down. */
export function directoryFace(): THREE.CanvasTexture {
  const W = 512, H = 1024;
  const { c, x } = canvas(W, H);
  x.fillStyle = "#040406";
  x.fillRect(0, 0, W, H);
  glowText(x, "DIRECTORY", W / 2, 70, 54, "#53f3ff", 900, W - 60);
  const list = [...FLOORS].reverse();
  list.forEach((f, i) => {
    const y = 170 + i * 165;
    x.save();
    x.strokeStyle = `${f.accent}88`;
    x.lineWidth = 3;
    x.strokeRect(30, y - 60, W - 60, 130);
    x.restore();
    glowText(x, f.label, 86, y + 4, 70, f.accent, 900);
    x.textAlign = "left";
    glowTextLeft(x, f.name.toUpperCase(), 150, y - 16, 34, f.accent);
    x.font = `600 22px ${FONT}`;
    x.fillStyle = "#bfc2d6";
    x.textAlign = "left";
    x.fillText(f.blurb, 150, y + 30, W - 180);
  });
  return tex(c, false);
}

/** Chain link, for the roof cage: a diamond mesh on transparent. */
export function chainLink(): THREE.CanvasTexture {
  const { c, x } = canvas(64, 64);
  x.clearRect(0, 0, 64, 64);
  x.strokeStyle = "rgba(170,180,195,0.9)";
  x.lineWidth = 3;
  x.beginPath();
  x.moveTo(0, 32); x.lineTo(32, 0); x.lineTo(64, 32); x.lineTo(32, 64); x.closePath();
  x.stroke();
  const t = tex(c, true, true);
  t.anisotropy = 8;
  return t;
}

/** A basketball: orange with the seams. */
export function ballTexture(): THREE.CanvasTexture {
  const { c, x } = canvas(256, 128);
  x.fillStyle = "#e0682a";
  x.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(0,0,0,${Math.random() * 0.08})`; x.fillRect(Math.random() * 256, Math.random() * 128, 2, 2); }
  x.strokeStyle = "#1b0e08";
  x.lineWidth = 4;
  x.beginPath(); x.moveTo(0, 64); x.lineTo(256, 64); x.stroke();
  for (const u of [64, 192]) { x.beginPath(); x.moveTo(u, 0); x.lineTo(u, 128); x.stroke(); }
  x.beginPath(); x.ellipse(128, 64, 40, 64, 0, 0, Math.PI * 2); x.stroke();
  x.beginPath(); x.ellipse(0, 64, 40, 64, 0, 0, Math.PI * 2); x.stroke();
  x.beginPath(); x.ellipse(256, 64, 40, 64, 0, 0, Math.PI * 2); x.stroke();
  return tex(c, false);
}

/** A soft round glow for halos and lamp light on the floor. */
export function glowDot(): THREE.CanvasTexture {
  const { c, x } = canvas(64, 64);
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.3, "rgba(255,255,255,0.5)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return tex(c, false);
}

/** Mushroom cap spots: a dark cap with glowing dots, for the trippy lamps. */
export function mushroomCap(color: string): THREE.CanvasTexture {
  const { c, x } = canvas(256, 128);
  const r = rng(color.length * 13 + color.charCodeAt(1));
  x.fillStyle = color;
  x.fillRect(0, 0, 256, 128);
  const g = x.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, "rgba(255,255,255,0.35)");
  g.addColorStop(1, "rgba(0,0,0,0.25)");
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 26; i++) {
    const rr = 5 + r() * 12;
    x.fillStyle = "rgba(255,255,240,0.95)";
    x.beginPath();
    x.arc(r() * 256, 10 + r() * 90, rr, 0, Math.PI * 2);
    x.fill();
  }
  return tex(c, true);
}

/** The barber shop TV: a sports ticker that changes every few seconds. */
export function tvPainter(): { tex: THREE.CanvasTexture; paint(i: number): void } {
  const { c, x } = canvas(512, 288);
  const t = tex(c, false);
  const games = [
    ["VOLTS", "102", "SKY CAPES", "99", "FINAL"],
    ["JUNKYARD DOGS", "88", "NEON RONIN", "91", "Q4 2:10"],
    ["DOME WIZARDS", "77", "PALM COURT", "77", "OT"],
    ["VIBE CUP: KOALAS", "2", "PENGUINS", "1", "88'"],
    ["SKY CAPES", "54", "VOLTS", "60", "HALF"],
  ];
  const paint = (i: number) => {
    const g = games[i % games.length];
    x.fillStyle = "#06070c";
    x.fillRect(0, 0, 512, 288);
    const grd = x.createLinearGradient(0, 0, 512, 288);
    grd.addColorStop(0, "#14204a");
    grd.addColorStop(1, "#3a0e3e");
    x.fillStyle = grd;
    x.fillRect(10, 10, 492, 200);
    glowText(x, "VIBE SPORTS CENTER", 256, 40, 26, "#53f3ff", 900);
    x.font = `800 30px ${FONT}`;
    x.fillStyle = "#fff";
    x.textAlign = "left";
    x.fillText(g[0], 30, 100, 330);
    x.fillText(g[2], 30, 150, 330);
    x.textAlign = "right";
    x.fillStyle = "#ffe066";
    x.fillText(g[1], 480, 100);
    x.fillText(g[3], 480, 150);
    x.fillStyle = "#ff4fd8";
    x.font = `700 22px ${FONT}`;
    x.fillText(g[4], 480, 190);
    x.fillStyle = "#101018";
    x.fillRect(0, 222, 512, 66);
    x.fillStyle = "#cfd3ff";
    x.font = `600 20px ${FONT}`;
    x.textAlign = "left";
    x.fillText("FADE STREET BARBERS · WALK-INS WELCOME · ASK FOR THE HOT TOWEL", 14, 262, 490);
    t.needsUpdate = true;
  };
  paint(0);
  return { tex: t, paint };
}
