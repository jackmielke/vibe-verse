/**
 * Vibe City Chinatown, after San Francisco's: a dragon gate over the avenue,
 * lantern strings from wall to wall, painted shophouses with balconies, two
 * pagoda towers on the corners by the gate, a dim sum hall you can walk into,
 * a fortune cookie factory down the alley, and a dragon dance up the street
 * every ten minutes on the wall clock (or whenever somebody bangs the drum).
 *
 * All numbers are in `layout.ts`. Like the other districts: no real lights
 * (lanterns and windows glow by emissive), static geometry merged per
 * material, every house one collision box, and the shopfronts painted once
 * into one atlas. The people are folk (`folk.ts`) with their own lines, so
 * nothing here calls a model.
 */
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";
import type { Bench } from "@/city/seats";
import { canvas, flatTop, merge, rng, signTexture, solid, tex } from "../landmarks/common";
import { createChinatownAudio } from "./audio";
import { buildDragon, type Pole } from "./dragon";
import { COOKIE_DAILY_CAP, DIM_SUM, DISHES_PER_BILL, cookiePay, pickFortune, type Dish } from "./fortunes";
import {
  ALLEY, AVE, COOKIE_COUNTER, DANCE, DANCE_ZONE, DRUM, GATE, HALL, HALL_COUNTER, HALL_TABLES, HOUSES, LIONS, ORDER_SPOT,
  REACH, SQUARE, SQUARE_TREE, WALK_Y, XIANGQI, danceClock, dragonPose, inChinatown, inHall, lanternStrings, loopAt,
  stringPoint, untilDance, type Front, type House,
} from "./layout";

export { CHINATOWN_RESERVE } from "./layout";
export { CHINATOWN_FOLK } from "./folk";

export type ChinatownSpot = "order" | "cookie" | "drum";

export interface ChinatownUi {
  near: { spot: ChinatownSpot; label: string; emoji: string } | null;
  mode: "walk" | "menu" | "fortune";
  menu: Dish[] | null;
  /** The last thing Auntie Mei said. */
  served: { dish: Dish; line: string } | null;
  eaten: number;
  fortune: { text: string; numbers: number[]; coins: number; from: "factory" | "bill" } | null;
  dance: { on: boolean; startsIn: number };
}

export interface Chinatown {
  group: THREE.Group;
  boxes: WorldBox[];
  snowMaterials: THREE.Material[];
  benches: Bench[];
  /** South of the gate, on the parade street, looking up the avenue. */
  entrance: THREE.Vector3;
  spawn: THREE.Vector3;
  spawnYaw: number;
  /** Textures worth uploading at once (so a phone keeps the sharp copy). */
  textures: THREE.Texture[];
  /** In the dim sum hall: the chase camera comes in close. */
  indoors(p: THREE.Vector3): boolean;
  contains(p: THREE.Vector3): boolean;
  near(p: THREE.Vector3): ChinatownUi["near"];
  /** E: order, crack a cookie, or bang the drum. Returns false if nothing is in reach. */
  act(p: THREE.Vector3): boolean;
  order(id: string): void;
  closeUi(): void;
  ui(): ChinatownUi;
  update(dt: number, player: THREE.Vector3, o: { night: boolean; muted: boolean }): void;
  dispose(): void;
}

export interface ChinatownOpts {
  lowDetail?: boolean;
  earn?: (n: number, why: string) => void;
  /** Cars on the avenue wait for the dragon (Traffic.brakeFor, keyed). */
  brakeFor?: (list: ReadonlyArray<{ x: number; z: number; hx: number; hz: number }>) => void;
}

/* ------------------------------------------------------------------ */
/* Small geometry helpers                                              */
/* ------------------------------------------------------------------ */

function colour(g: THREE.BufferGeometry, c: THREE.Color | string): THREE.BufferGeometry {
  const col = typeof c === "string" ? new THREE.Color(c) : c;
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
  g.setAttribute("color", new THREE.Float32BufferAttribute(a, 3));
  return g;
}

/** Merge geometries keeping position, normal, uv and color. */
function mergeAll(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (!parts.length) return new THREE.BufferGeometry();
  const keys = ["position", "normal", "uv", "color"] as const;
  const sizes = { position: 3, normal: 3, uv: 2, color: 3 };
  const arrays: Record<string, number[]> = { position: [], normal: [], uv: [], color: [] };
  for (const p0 of parts) {
    const p = p0.index ? p0.toNonIndexed() : p0;
    if (!p.attributes.normal) p.computeVertexNormals();
    const n = p.attributes.position.count;
    for (const k of keys) {
      const at = p.attributes[k] as THREE.BufferAttribute | undefined;
      if (at) arrays[k].push(...(at.array as Float32Array));
      else arrays[k].push(...new Array(n * sizes[k]).fill(k === "color" ? 1 : 0));
    }
    if (p !== p0) p.dispose();
    p0.dispose();
  }
  const out = new THREE.BufferGeometry();
  for (const k of keys) out.setAttribute(k, new THREE.Float32BufferAttribute(arrays[k], sizes[k]));
  return out;
}

function box(w: number, h: number, d: number, x: number, y: number, z: number, c: string, ry = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return colour(g, c);
}

/**
 * A hip roof with upturned corners (the glazed-tile roofs on the gate, the
 * pagodas and the hall). Square base `w` by `d`, centred, eaves at y0.
 */
function hipRoof(w: number, d: number, rise: number, x: number, y0: number, z: number, c: string, flare = 0.35): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1, false);
  g.rotateY(Math.PI / 4);
  // Base corners sit at (±0.5, ±0.5) now: stretch to w x d and lift the corners.
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    let px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
    const base = py < 0;
    px *= w; pz *= d;
    py = base ? 0 : rise;
    if (base) {
      const corner = Math.abs(Math.abs(px) - w / 2) < 0.01 && Math.abs(Math.abs(pz) - d / 2) < 0.01;
      if (corner) { py += flare; px *= 1.08; pz *= 1.08; }
      else py -= 0.05;
    }
    p.setXYZ(i, px + x, py + y0, pz + z);
  }
  g.computeVertexNormals();
  return colour(g, c);
}

/* ------------------------------------------------------------------ */
/* Painted textures                                                    */
/* ------------------------------------------------------------------ */

interface FaceRec { house: House; f: Front; w: number; y0: number; h: number; main: boolean; cell: number }

const STOREY = 3.4;
/** The cookie shop's open front: its painted face starts above this. */
const COOKIE_RECESS = 3.4;
const GROUND = 4.2;

/** Paint one shophouse front into its atlas cell (and its lit windows into `e`). */
function paintFront(
  x: CanvasRenderingContext2D, e: CanvasRenderingContext2D, ox: number, oy: number, cs: number, face: FaceRec, r: () => number,
) {
  const { house, w, h, y0, main } = face;
  const sx = cs / w, sy = cs / h;
  // Canvas coordinates from metres: u across, y up from the face's bottom.
  const X = (m: number) => ox + m * sx;
  const Y = (m: number) => oy + (h - m) * sy;
  const rect = (c: CanvasRenderingContext2D, x0: number, y0m: number, x1: number, y1m: number) => c.fillRect(X(x0), Y(y1m), (x1 - x0) * sx, (y1m - y0m) * sy);
  const text = (s: string, cx: number, cyFromBottom: number, hm: number, color: string, font: string, maxW: number) => {
    x.save();
    x.translate(X(cx), Y(cyFromBottom));
    x.scale(sx / sy, 1);
    x.fillStyle = color;
    x.textAlign = "center";
    x.textBaseline = "middle";
    let px = hm * sy;
    x.font = `${font} ${px}px "Noto Serif SC", "Songti SC", "SimSun", "WenQuanYi Zen Hei", Georgia, serif`;
    const lim = (maxW * sx) * (sy / sx);
    const mw = x.measureText(s).width;
    if (mw > lim) { px *= lim / mw; x.font = `${font} ${px}px "Noto Serif SC", "Songti SC", "SimSun", "WenQuanYi Zen Hei", Georgia, serif`; }
    x.fillText(s, 0, 0);
    x.restore();
  };

  // Wall, with a little weathering.
  x.fillStyle = house.wall;
  x.fillRect(ox, oy, cs, cs);
  for (let i = 0; i < 260; i++) {
    x.fillStyle = `rgba(${r() < 0.5 ? "60,40,30" : "255,250,240"},${r() * 0.05})`;
    x.fillRect(ox + r() * cs, oy + r() * cs, 3 + r() * 8, 2 + r() * 6);
  }
  e.fillStyle = "#000";
  e.fillRect(ox, oy, cs, cs);

  const hall = !!house.hall && main;
  const shop = main && !!house.sign && !hall;
  // Where the storeys start on this face (the hall's face begins above its ceiling).
  const firstUpper = y0 > 0 ? 0 : GROUND;

  if (y0 === 0) {
    if (shop) {
      // Shop glass with a warm interior, a door in the middle, a sign band.
      x.fillStyle = "#2b2420";
      rect(x, 0.25, 0.1, w - 0.25, 3.0);
      const bays = Math.max(2, Math.round(w / 1.6));
      for (let b = 0; b < bays; b++) {
        const bx0 = 0.35 + (b * (w - 0.7)) / bays + 0.06, bx1 = 0.35 + ((b + 1) * (w - 0.7)) / bays - 0.06;
        const g = x.createLinearGradient(0, Y(2.9), 0, Y(0.3));
        g.addColorStop(0, "#6b5242"); g.addColorStop(1, "#a3784e");
        x.fillStyle = g;
        rect(x, bx0, 0.3, bx1, 2.85);
        // Shelves of goods.
        for (let s = 0; s < 3; s++) {
          for (let k = 0; k < 6; k++) {
            x.fillStyle = ["#d94b3b", "#f2c94c", "#5aa36e", "#e8e1d0", "#c27a3a"][Math.floor(r() * 5)];
            const gx = bx0 + 0.08 + (k / 6) * (bx1 - bx0 - 0.16);
            rect(x, gx, 0.6 + s * 0.75, gx + (bx1 - bx0) / 9, 0.6 + s * 0.75 + 0.22 + r() * 0.15);
          }
        }
        e.fillStyle = "rgba(255,190,120,0.75)";
        rect(e, bx0, 0.3, bx1, 2.85);
      }
      // Door.
      x.fillStyle = house.trim;
      rect(x, w / 2 - 0.6, 0, w / 2 + 0.6, 2.6);
      x.fillStyle = "#3a2a20";
      rect(x, w / 2 - 0.5, 0, w / 2 + 0.5, 2.5);
      // Sign band.
      x.fillStyle = "#8f1d17";
      rect(x, 0.15, 3.15, w - 0.15, 4.05);
      x.strokeStyle = "#e7b14a";
      x.lineWidth = Math.max(2, 0.06 * sy);
      x.strokeRect(X(0.25), Y(3.98), (w - 0.5) * sx, 0.76 * sy);
      text(house.sign!.zh + "  " + house.sign!.en, w / 2, 3.6, 0.5, "#f7d27a", "700", w - 0.8);
      e.fillStyle = "rgba(255,200,110,0.55)";
      rect(e, 0.25, 3.22, w - 0.25, 3.98);
    } else {
      // A plain ground floor: a door and a couple of windows behind bars.
      const n = Math.max(1, Math.floor(w / 2.4));
      for (let i = 0; i < n; i++) {
        const cx = (w / n) * (i + 0.5);
        if (i === Math.floor(n / 2)) {
          x.fillStyle = house.trim; rect(x, cx - 0.55, 0, cx + 0.55, 2.5);
          x.fillStyle = "#33261d"; rect(x, cx - 0.45, 0, cx + 0.45, 2.4);
        } else {
          x.fillStyle = "#3b4048"; rect(x, cx - 0.6, 1.0, cx + 0.6, 2.6);
          x.fillStyle = "rgba(220,220,220,0.5)";
          for (let k = 0; k < 5; k++) rect(x, cx - 0.55 + k * 0.27, 1.0, cx - 0.52 + k * 0.27, 2.6);
          if (r() < 0.5) { e.fillStyle = "rgba(255,200,130,0.6)"; rect(e, cx - 0.6, 1.0, cx + 0.6, 2.6); }
        }
      }
      x.fillStyle = "rgba(0,0,0,0.12)";
      rect(x, 0, GROUND - 0.25, w, GROUND);
    }
  }

  // Upper storeys: bay windows, balconies on the main fronts, a cornice.
  const top = h - 0.9;
  let floor = 0;
  for (let yb = firstUpper; yb + 2.4 < top; yb += STOREY, floor++) {
    const bays = Math.max(1, Math.round(w / 2.5));
    for (let b = 0; b < bays; b++) {
      const cx = (w / bays) * (b + 0.5);
      const ww = Math.min(1.5, (w / bays) * 0.62);
      const wy0 = yb + 0.75, wy1 = yb + 2.6;
      x.fillStyle = house.trim;
      rect(x, cx - ww / 2 - 0.1, wy0 - 0.1, cx + ww / 2 + 0.1, wy1 + 0.12);
      const g = x.createLinearGradient(0, Y(wy1), 0, Y(wy0));
      g.addColorStop(0, "#a9bfd0"); g.addColorStop(1, "#4c5b6b");
      x.fillStyle = g;
      rect(x, cx - ww / 2, wy0, cx + ww / 2, wy1);
      x.fillStyle = house.trim;
      rect(x, cx - 0.04, wy0, cx + 0.04, wy1);
      rect(x, cx - ww / 2, wy0 + (wy1 - wy0) * 0.62, cx + ww / 2, wy0 + (wy1 - wy0) * 0.62 + 0.06);
      if (r() < 0.3) { x.fillStyle = "rgba(240,220,190,0.45)"; rect(x, cx - ww / 2, wy0 + 0.6, cx + ww / 2, wy1); }
      if (r() < 0.52) {
        const warm = r() < 0.85;
        e.fillStyle = warm ? `rgba(255,${180 + Math.floor(r() * 50)},${110 + Math.floor(r() * 60)},${0.6 + r() * 0.4})` : "rgba(150,200,255,0.7)";
        rect(e, cx - ww / 2, wy0, cx + ww / 2, wy1);
      }
      // A red paper lantern in some windows.
      if (r() < 0.2) {
        x.fillStyle = "#d1301f";
        x.beginPath();
        x.ellipse(X(cx), Y(wy1 - 0.45), 0.2 * sx, 0.25 * sy, 0, 0, Math.PI * 2);
        x.fill();
        e.fillStyle = "rgba(255,90,40,0.9)";
        e.beginPath();
        e.ellipse(X(cx), Y(wy1 - 0.45), 0.2 * sx, 0.25 * sy, 0, 0, Math.PI * 2);
        e.fill();
      }
    }
    // Painted balcony rails (the 3D slabs are added for the main fronts).
    if (main && (floor % 2 === 0)) {
      x.fillStyle = house.trim;
      rect(x, 0.1, yb + 0.05, w - 0.1, yb + 0.12);
      rect(x, 0.1, yb + 0.95, w - 0.1, yb + 1.05);
      for (let k = 0.2; k < w - 0.1; k += 0.22) rect(x, k, yb + 0.1, k + 0.05, yb + 0.95);
    }
  }
  // Cornice: a trim band, dentils and a green tile edge.
  x.fillStyle = house.trim;
  rect(x, 0, h - 0.9, w, h - 0.35);
  x.fillStyle = "rgba(255,255,255,0.35)";
  for (let k = 0.1; k < w; k += 0.32) rect(x, k, h - 0.85, k + 0.14, h - 0.7);
  x.fillStyle = "#2f7d5b";
  rect(x, 0, h - 0.35, w, h);
  x.fillStyle = "#3f9a72";
  for (let k = 0; k < w; k += 0.28) rect(x, k, h - 0.3, k + 0.14, h - 0.02);
}

/** Plain side walls: one 4 m by 3.4 m bay, white so vertex colour can tint it. */
function sideWall(): THREE.CanvasTexture {
  const { c, x } = canvas(256, 256);
  x.fillStyle = "#ffffff"; x.fillRect(0, 0, 256, 256);
  const r = rng(5);
  for (let i = 0; i < 500; i++) { x.fillStyle = `rgba(80,60,40,${r() * 0.05})`; x.fillRect(r() * 256, r() * 256, 4, 3); }
  for (const cx of [64, 192]) {
    x.fillStyle = "#cfc7bb"; x.fillRect(cx - 26, 60, 52, 120);
    x.fillStyle = "#5a6672"; x.fillRect(cx - 22, 64, 44, 112);
    x.fillStyle = "#cfc7bb"; x.fillRect(cx - 2, 64, 4, 112);
  }
  x.fillStyle = "rgba(0,0,0,0.08)"; x.fillRect(0, 248, 256, 8);
  return tex(c);
}

/** Vertical hanging signs, eight to an atlas. */
const HANGING = [
  { zh: "點心", bg: "#8f1d17", fg: "#f7d27a" },
  { zh: "茶莊", bg: "#1f5f45", fg: "#f7e6b8" },
  { zh: "藥材", bg: "#f2d16b", fg: "#8f1d17" },
  { zh: "餅家", bg: "#8f1d17", fg: "#fff2d0" },
  { zh: "玉器", bg: "#1e3f6a", fg: "#f2e2b0" },
  { zh: "麵館", bg: "#f4ede0", fg: "#a3241b" },
  { zh: "風箏", bg: "#c9302a", fg: "#fff2d0" },
  { zh: "幸運", bg: "#2a2a2e", fg: "#f2c94c" },
];
function hangingAtlas(): { map: THREE.CanvasTexture; glow: THREE.CanvasTexture } {
  const W = 1024, H = 512, cw = W / 8;
  const { c, x } = canvas(W, H);
  const { c: c2, x: e } = canvas(W, H);
  e.fillStyle = "#000"; e.fillRect(0, 0, W, H);
  HANGING.forEach((s, i) => {
    const ox = i * cw;
    x.fillStyle = s.bg; x.fillRect(ox, 0, cw, H);
    x.strokeStyle = s.fg; x.lineWidth = 6; x.strokeRect(ox + 10, 10, cw - 20, H - 20);
    x.fillStyle = s.fg;
    x.textAlign = "center"; x.textBaseline = "middle";
    x.font = `700 ${cw * 0.62}px "Noto Serif SC", "Songti SC", "SimSun", "WenQuanYi Zen Hei", serif`;
    const chars = [...s.zh];
    chars.forEach((ch, k) => x.fillText(ch, ox + cw / 2, H * (k + 0.5) / chars.length));
    e.fillStyle = s.fg;
    e.textAlign = "center"; e.textBaseline = "middle";
    e.font = x.font;
    chars.forEach((ch, k) => e.fillText(ch, ox + cw / 2, H * (k + 0.5) / chars.length));
    e.strokeStyle = s.fg; e.lineWidth = 6; e.strokeRect(ox + 10, 10, cw - 20, H - 20);
  });
  return { map: tex(c, false), glow: tex(c2, false) };
}

/** The gate's plaque: "Chinatown" in Chinese, and the city's name under it. */
function plaqueTexture(): THREE.CanvasTexture {
  const { c, x } = canvas(1024, 384);
  x.fillStyle = "#0f4f3a"; x.fillRect(0, 0, 1024, 384);
  x.strokeStyle = "#e7b14a"; x.lineWidth = 16; x.strokeRect(14, 14, 996, 356);
  x.lineWidth = 4; x.strokeRect(36, 36, 952, 312);
  x.fillStyle = "#f4cf6b"; x.textAlign = "center"; x.textBaseline = "middle";
  x.font = `700 170px "Noto Serif SC", "Songti SC", "SimSun", "WenQuanYi Zen Hei", serif`;
  x.fillText("唐 人 街", 512, 160);
  x.font = `700 46px Georgia, "Times New Roman", serif`;
  x.fillText("VIBE CITY CHINATOWN", 512, 300);
  return tex(c, false);
}

function xiangqiBoard(): THREE.CanvasTexture {
  const { c, x } = canvas(256, 256);
  x.fillStyle = "#d9b77a"; x.fillRect(0, 0, 256, 256);
  x.strokeStyle = "#5a3a1a"; x.lineWidth = 2;
  for (let i = 0; i < 9; i++) { x.beginPath(); x.moveTo(24 + i * 26, 18); x.lineTo(24 + i * 26, 238); x.stroke(); }
  for (let j = 0; j < 10; j++) { x.beginPath(); x.moveTo(24, 18 + j * 24.4); x.lineTo(232, 18 + j * 24.4); x.stroke(); }
  x.fillStyle = "#d9b77a"; x.fillRect(26, 18 + 4 * 24.4 + 1, 204, 22);
  x.fillStyle = "#5a3a1a"; x.font = "700 16px serif"; x.textAlign = "center"; x.textBaseline = "middle";
  x.fillText("楚 河      漢 界", 128, 18 + 4.5 * 24.4);
  const r = rng(12);
  for (let k = 0; k < 18; k++) {
    const i = Math.floor(r() * 9), j = Math.floor(r() * 10);
    x.fillStyle = "#f3e2bd"; x.beginPath(); x.arc(24 + i * 26, 18 + j * 24.4, 10, 0, Math.PI * 2); x.fill();
    x.strokeStyle = k % 2 ? "#a3241b" : "#1d1b22"; x.lineWidth = 2; x.stroke();
  }
  return tex(c, false);
}

function drumSkin(): THREE.CanvasTexture {
  const { c, x } = canvas(256, 256);
  x.fillStyle = "#e8d6b0"; x.beginPath(); x.arc(128, 128, 126, 0, Math.PI * 2); x.fill();
  x.strokeStyle = "#a3241b"; x.lineWidth = 10; x.beginPath(); x.arc(128, 128, 112, 0, Math.PI * 2); x.stroke();
  x.fillStyle = "#a3241b"; x.font = "700 120px serif"; x.textAlign = "center"; x.textBaseline = "middle";
  x.fillText("福", 128, 136);
  return tex(c, false);
}

/* ------------------------------------------------------------------ */
/* Build                                                               */
/* ------------------------------------------------------------------ */

export function buildChinatown(opts: ChinatownOpts = {}): Chinatown {
  const low = !!opts.lowDetail;
  const group = new THREE.Group();
  group.name = "chinatown";
  const boxes: WorldBox[] = [];
  const owned: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(x: T) => (owned.push(x), x);
  const r = rng(888);
  const textures: THREE.Texture[] = [];
  const plaqueMats: THREE.MeshStandardMaterial[] = [];
  const glassMats: THREE.MeshStandardMaterial[] = [];

  /* ---------------- Faces and the front atlas ---------------- */
  const faces: FaceRec[] = [];
  for (const house of HOUSES) {
    house.fronts.forEach((f, i) => {
      const w = f === "e" || f === "w" ? house.z1 - house.z0 : house.x1 - house.x0;
      const y0 = i === 0 && house.hall ? HALL.ceiling : i === 0 && house.id === "w-cookies" ? COOKIE_RECESS : 0;
      faces.push({ house, f, w, y0, h: house.h - y0, main: i === 0, cell: faces.length });
    });
  }
  const COLS = Math.ceil(Math.sqrt(faces.length));
  const AT = low ? 1024 : 2048;
  const cs = Math.floor(AT / COLS);
  const { c: atlasC, x: ax } = canvas(AT, AT);
  const { c: glowC, x: gx } = canvas(AT, AT);
  gx.fillStyle = "#000"; gx.fillRect(0, 0, AT, AT);
  for (const fr of faces) paintFront(ax, gx, (fr.cell % COLS) * cs, Math.floor(fr.cell / COLS) * cs, cs, fr, r);
  const atlas = keep(tex(atlasC, false));
  const atlasGlow = keep(tex(glowC, false));
  textures.push(atlas, atlasGlow);

  const frontMat = keep(new THREE.MeshStandardMaterial({ map: atlas, emissiveMap: atlasGlow, emissive: new THREE.Color("#ffffff"), emissiveIntensity: 0, roughness: 0.85 }));
  const sideTex = keep(sideWall());
  const sideMat = keep(new THREE.MeshStandardMaterial({ map: sideTex, vertexColors: true, roughness: 0.9 }));
  const vcMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.05 }));
  const roofMat = keep(new THREE.MeshStandardMaterial({ color: "#6f6a64", roughness: 0.95 }));
  const tileTex = keep((() => {
    const { c, x } = canvas(256, 128);
    x.fillStyle = "#ffffff"; x.fillRect(0, 0, 256, 128);
    // Rows of round glazed tiles running down the slope, with a band at the eave.
    for (let k = 0; k < 16; k++) {
      const g = x.createLinearGradient(k * 16, 0, k * 16 + 16, 0);
      g.addColorStop(0, "#9aa59e"); g.addColorStop(0.45, "#ffffff"); g.addColorStop(1, "#7f8a83");
      x.fillStyle = g; x.fillRect(k * 16, 0, 16, 128);
    }
    for (let j = 0; j < 8; j++) { x.fillStyle = "rgba(0,0,0,0.12)"; x.fillRect(0, j * 16, 256, 2); }
    x.fillStyle = "#e9d48a"; x.fillRect(0, 120, 256, 8);
    const t = tex(c);
    t.repeat.set(10, 1);
    return t;
  })());
  const tileMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, map: tileTex, roughness: 0.4, metalness: 0.15 }));

  const frontParts: THREE.BufferGeometry[] = [];
  const sideParts: THREE.BufferGeometry[] = [];
  const vcParts: THREE.BufferGeometry[] = [];
  const tileParts: THREE.BufferGeometry[] = [];
  const roofParts: THREE.BufferGeometry[] = [];

  /** A vertical face of a house, as seen from outside, uv given. */
  const faceQuad = (house: House, f: Front, y0: number, y1: number, uv: [number, number, number, number], into: THREE.BufferGeometry[], tint?: string) => {
    const { x0, x1, z0, z1 } = house;
    let L: [number, number], R: [number, number], n: [number, number];
    if (f === "e") { L = [x1, z1]; R = [x1, z0]; n = [1, 0]; }
    else if (f === "w") { L = [x0, z0]; R = [x0, z1]; n = [-1, 0]; }
    else if (f === "n") { L = [x1, z0]; R = [x0, z0]; n = [0, -1]; }
    else { L = [x0, z1]; R = [x1, z1]; n = [0, 1]; }
    const [u0, v0, u1, v1] = uv;
    const g = new THREE.BufferGeometry();
    const pos = [L[0], y0, L[1], R[0], y0, R[1], R[0], y1, R[1], L[0], y0, L[1], R[0], y1, R[1], L[0], y1, L[1]];
    const uvs = [u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1];
    const nrm: number[] = [];
    for (let i = 0; i < 6; i++) nrm.push(n[0], 0, n[1]);
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    if (tint) colour(g, tint);
    into.push(g);
  };

  for (const house of HOUSES) {
    const w = house.x1 - house.x0, d = house.z1 - house.z0;
    const cx = (house.x0 + house.x1) / 2, cz = (house.z0 + house.z1) / 2;
    for (const f of ["e", "w", "n", "s"] as Front[]) {
      const fr = faces.find((q) => q.house === house && q.f === f);
      const len = f === "e" || f === "w" ? d : w;
      if (fr) {
        const col = fr.cell % COLS, row = Math.floor(fr.cell / COLS);
        const pad = 1 / AT;
        const u0 = (col * cs) / AT + pad, u1 = ((col + 1) * cs) / AT - pad;
        const vTop = 1 - (row * cs) / AT - pad, vBot = 1 - ((row + 1) * cs) / AT + pad;
        faceQuad(house, f, fr.y0, house.h, [u0, vBot, u1, vTop], frontParts);
      } else {
        faceQuad(house, f, 0, house.h, [0, 0, len / 4, house.h / STOREY], sideParts, house.wall);
      }
    }
    // Roof and parapet.
    roofParts.push(flatTop(w, d, house.h - 0.02, cx, cz, 4));
    vcParts.push(box(w + 0.3, 0.3, 0.3, cx, house.h + 0.05, house.z0, house.trim));
    vcParts.push(box(w + 0.3, 0.3, 0.3, cx, house.h + 0.05, house.z1, house.trim));
    vcParts.push(box(0.3, 0.3, d, house.x0, house.h + 0.05, cz, house.trim));
    vcParts.push(box(0.3, 0.3, d, house.x1, house.h + 0.05, cz, house.trim));
    // Rooftop odds and ends: a water tank on some, a stair hut on others.
    if (!house.pagoda && r() < 0.6) {
      const tx = cx + (r() - 0.5) * w * 0.4, tz = cz + (r() - 0.5) * d * 0.4;
      const tank = new THREE.CylinderGeometry(0.9, 0.9, 1.6, 10); tank.translate(tx, house.h + 1.6, tz); vcParts.push(colour(tank, "#8a6a4a"));
      const cap = new THREE.ConeGeometry(1.0, 0.5, 10); cap.translate(tx, house.h + 2.65, tz); vcParts.push(colour(cap, "#5a4a3a"));
      for (const [lx, lz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) vcParts.push(box(0.12, 0.8, 0.12, tx + lx, house.h + 0.4, tz + lz, "#3a3a3a"));
    }
    solid(boxes, cx, cz, w, d, house.hall ? HALL.ceiling + 0.2 : 0, house.h);

    // The main front's 3D extras: an awning over the shop, balcony slabs, hanging sign.
    const main = house.fronts[0];
    const out = main === "e" ? [1, 0] : main === "w" ? [-1, 0] : main === "n" ? [0, -1] : [0, 1];
    const faceX = main === "e" ? house.x1 : main === "w" ? house.x0 : cx;
    const faceZ = main === "n" ? house.z0 : main === "s" ? house.z1 : cz;
    const along = main === "e" || main === "w" ? d : w;
    const alongX = main === "e" || main === "w" ? 0 : 1;
    const ry = alongX ? 0 : Math.PI / 2;
    if (house.sign && !house.hall) {
      // Striped awning, sloping out over the sidewalk.
      const aw = new THREE.BoxGeometry(along - 0.6, 0.08, 1.3);
      aw.rotateX(0.32);
      if (ry) aw.rotateY(ry);
      // Rotation about y for e/w fronts makes local +z point along +x; flip for west.
      if (main === "w" || main === "n") aw.rotateY(Math.PI);
      aw.translate(faceX + out[0] * 0.65, 3.05, faceZ + out[1] * 0.65);
      vcParts.push(colour(aw, house.trim === "#b8322a" ? "#c8352a" : house.trim));
    }
    let floor = 0;
    for (let yb = GROUND; yb + 2.4 < house.h - 0.9; yb += STOREY, floor++) {
      if (floor % 2 !== 0 || house.hall) continue;
      vcParts.push(box(alongX ? along - 0.4 : 0.9, 0.14, alongX ? 0.9 : along - 0.4, faceX + out[0] * 0.45, yb + 0.05, faceZ + out[1] * 0.45, "#d8d0c4"));
      // Railing posts as one thin slab each side and a top rail.
      vcParts.push(box(alongX ? along - 0.4 : 0.05, 0.06, alongX ? 0.05 : along - 0.4, faceX + out[0] * 0.88, yb + 1.0, faceZ + out[1] * 0.88, house.trim));
      for (let k = -along / 2 + 0.4; k <= along / 2 - 0.4; k += 0.55) {
        vcParts.push(box(0.05, 0.9, 0.05, faceX + out[0] * 0.88 + (alongX ? k : 0), yb + 0.55, faceZ + out[1] * 0.88 + (alongX ? 0 : k), house.trim));
      }
    }
  }

  /* ---------------- Pagoda towers on the two corners ---------------- */
  for (const house of HOUSES.filter((h) => h.pagoda)) {
    // On the corner nearest the gate and the avenue.
    const px = house.x0 < AVE.x ? house.x1 - 2.2 : house.x0 + 2.2;
    const pz = house.z1 - 2.2;
    let y = house.h;
    const tiers = [3.6, 3.0, 2.4];
    tiers.forEach((s, i) => {
      const hgt = i === 0 ? 2.6 : 1.9;
      // Red columns at the corners and a cream wall set back.
      vcParts.push(box(s * 0.82, hgt, s * 0.82, px, y + hgt / 2, pz, "#efe2c6"));
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) vcParts.push(box(0.2, hgt, 0.2, px + a * s * 0.44, y + hgt / 2, pz + b * s * 0.44, "#b8322a"));
      vcParts.push(box(s * 0.9, 0.18, s * 0.9, px, y + hgt - 0.1, pz, "#d9a83a"));
      y += hgt;
      tileParts.push(hipRoof(s + 1.3, s + 1.3, 1.1, px, y, pz, "#2f8a5f", 0.45));
      y += 0.55;
    });
    // Gold finial.
    const fin = new THREE.ConeGeometry(0.16, 1.4, 6); fin.translate(px, y + 1.0, pz); vcParts.push(colour(fin, "#e7b14a"));
    const ball = new THREE.SphereGeometry(0.22, 8, 6); ball.translate(px, y + 0.45, pz); vcParts.push(colour(ball, "#e7b14a"));
    solid(boxes, px, pz, 3.0, 3.0, house.h, y);
  }

  /* ---------------- The dim sum hall ---------------- */
  {
    const H = HALL;
    const fy = WALK_Y;
    // Front (west) wall either side of the door, with glass.
    const frontLen1 = H.door.z0 - H.z0, frontLen2 = H.z1 - H.door.z1;
    for (const [z0, len] of [[H.z0, frontLen1], [H.door.z1, frontLen2]] as const) {
      vcParts.push(box(0.3, H.ceiling, len, H.x0 + 0.15, H.ceiling / 2, z0 + len / 2, "#8f1d17"));
      solid(boxes, H.x0 + 0.15, z0 + len / 2, 0.3, len, 0, H.ceiling + 0.2);
    }
    // Moon-gate style door frame and a gold lintel.
    vcParts.push(box(0.4, 0.5, H.door.z1 - H.door.z0 + 0.6, H.x0 + 0.1, H.ceiling - 0.25, (H.door.z0 + H.door.z1) / 2, "#d9a83a"));
    // Big front windows (dark glass, glow at night).
    const glassMat = keep(new THREE.MeshStandardMaterial({ color: "#1c2228", emissive: "#ffb070", emissiveIntensity: 0.06, roughness: 0.12, metalness: 0.5 }));
    glassMats.push(glassMat);
    const glassParts: THREE.BufferGeometry[] = [];
    for (const [z0, len] of [[H.z0, frontLen1], [H.door.z1, frontLen2]] as const) {
      const g = new THREE.BoxGeometry(0.06, 2.2, len - 0.8);
      g.translate(H.x0 - 0.02, fy + 1.9, z0 + len / 2);
      glassParts.push(g);
    }
    const glass = new THREE.Mesh(keep(merge(glassParts)), glassMat);
    group.add(glass);
    // Back and inner side walls.
    solid(boxes, H.x1 - 0.15, (H.z0 + H.z1) / 2, 0.3, H.z1 - H.z0, 0, H.ceiling + 0.2);
    solid(boxes, (H.x0 + H.x1) / 2, H.z0 + 0.15, H.x1 - H.x0, 0.3, 0, H.ceiling + 0.2);
    solid(boxes, (H.x0 + H.x1) / 2, H.z1 - 0.15, H.x1 - H.x0, 0.3, 0, H.ceiling + 0.2);

    // The room: lit by its own warm emissive, since the sun cannot get in.
    const roomMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, emissive: "#3a2010", emissiveIntensity: 1 }));
    const room: THREE.BufferGeometry[] = [];
    const iw = H.x1 - H.x0 - 0.6, id = H.z1 - H.z0 - 0.6;
    const icx = (H.x0 + H.x1) / 2, icz = (H.z0 + H.z1) / 2;
    room.push(box(iw, 0.04, id, icx, fy + 0.02, icz, "#7a1f1a")); // carpet
    room.push(box(iw - 1.6, 0.045, id - 1.6, icx, fy + 0.025, icz, "#9b2a22"));
    room.push(box(iw, 0.08, id, icx, H.ceiling - 0.04, icz, "#f1e2c4")); // ceiling
    // Inner walls: cream with a red wainscot and gold rail.
    room.push(box(0.05, H.ceiling, id, H.x1 - 0.32, H.ceiling / 2, icz, "#f0e2c8"));
    room.push(box(iw, H.ceiling, 0.05, icx, H.ceiling / 2, H.z0 + 0.32, "#f0e2c8"));
    room.push(box(iw, H.ceiling, 0.05, icx, H.ceiling / 2, H.z1 - 0.32, "#f0e2c8"));
    room.push(box(0.06, 1.0, id, H.x1 - 0.34, 0.6, icz, "#8f1d17"));
    room.push(box(iw, 1.0, 0.06, icx, 0.6, H.z0 + 0.34, "#8f1d17"));
    room.push(box(iw, 1.0, 0.06, icx, 0.6, H.z1 - 0.34, "#8f1d17"));
    room.push(box(0.07, 0.06, id, H.x1 - 0.35, 1.12, icz, "#d9a83a"));
    room.push(box(iw, 0.06, 0.07, icx, 1.12, H.z0 + 0.35, "#d9a83a"));
    room.push(box(iw, 0.06, 0.07, icx, 1.12, H.z1 - 0.35, "#d9a83a"));
    // A big gold double-happiness-free decoration: a lucky fish panel on the back wall.
    room.push(box(0.06, 1.3, 2.6, H.x1 - 0.36, 2.6, icz, "#d9a83a"));
    {
      const pTex = keep(signTexture([{ text: "翠 燈 點 心", size: 120, color: "#f4cf6b" }, { text: "JADE LANTERN", size: 44, color: "#f4cf6b" }], "#8f1d17", 1024, 512, "#e7b14a"));
      const pm = new THREE.Mesh(keep(new THREE.PlaneGeometry(2.4, 1.1)), keep(new THREE.MeshStandardMaterial({ map: pTex, emissive: "#3a2010", roughness: 0.6 })));
      pm.rotation.y = -Math.PI / 2;
      pm.position.set(H.x1 - 0.4, 2.6, icz);
      group.add(pm);
    }
    // Round tables with white cloths, a lazy susan, and six red chairs.
    for (const t of HALL_TABLES) {
      const top = new THREE.CylinderGeometry(0.95, 0.95, 0.06, 20); top.translate(t.x, fy + 0.76, t.z); room.push(colour(top, "#f7f3ea"));
      const skirt = new THREE.CylinderGeometry(0.96, 0.98, 0.3, 20, 1, true); skirt.translate(t.x, fy + 0.6, t.z); room.push(colour(skirt, "#f2ece0"));
      const susan = new THREE.CylinderGeometry(0.42, 0.42, 0.04, 16); susan.translate(t.x, fy + 0.81, t.z); room.push(colour(susan, "#b08a5a"));
      const leg = new THREE.CylinderGeometry(0.08, 0.2, 0.75, 8); leg.translate(t.x, fy + 0.38, t.z); room.push(colour(leg, "#4a3020"));
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + 0.3;
        const cxh = t.x + Math.cos(a) * 1.3, czh = t.z + Math.sin(a) * 1.3;
        room.push(box(0.45, 0.06, 0.45, cxh, fy + 0.46, czh, "#a3241b", -a));
        room.push(box(0.06, 0.6, 0.45, cxh + Math.cos(a) * 0.22, fy + 0.78, czh + Math.sin(a) * 0.22, "#a3241b", -a));
        room.push(box(0.05, 0.44, 0.05, cxh, fy + 0.22, czh, "#3a2418"));
      }
      // A teapot and cups on every table.
      const pot = new THREE.SphereGeometry(0.12, 10, 8); pot.scale(1, 0.8, 1); pot.translate(t.x + 0.18, fy + 0.92, t.z); room.push(colour(pot, "#f2f2f0"));
      for (let k = 0; k < 4; k++) {
        const cup = new THREE.CylinderGeometry(0.04, 0.03, 0.06, 8);
        const a = (k / 4) * Math.PI * 2;
        cup.translate(t.x + Math.cos(a) * 0.65, fy + 0.82, t.z + Math.sin(a) * 0.65);
        room.push(colour(cup, "#f2f2f0"));
      }
      solid(boxes, t.x, t.z, 1.5, 1.5, 0, fy + 0.8);
    }
    // Auntie Mei's counter with stacks of bamboo steamers.
    const C = HALL_COUNTER;
    room.push(box(C.w, 1.05, C.d, C.x, fy + 0.52, C.z, "#5a2a1a"));
    room.push(box(C.w + 0.1, 0.06, C.d + 0.1, C.x, fy + 1.07, C.z, "#d9a83a"));
    for (let k = 0; k < 4; k++) {
      const n = 2 + (k % 3);
      for (let j = 0; j < n; j++) {
        const st = new THREE.CylinderGeometry(0.22, 0.22, 0.12, 14);
        st.translate(C.x, fy + 1.16 + j * 0.13, C.z - 1.5 + k * 1.0);
        room.push(colour(st, j === n - 1 ? "#c99a5a" : "#b8864a"));
      }
    }
    solid(boxes, C.x, C.z, C.w, C.d, 0, fy + 1.1);
    // A dim sum cart by the door.
    room.push(box(0.7, 0.08, 1.1, -50.2, fy + 0.85, -44.2, "#c0c4c8"));
    room.push(box(0.7, 0.08, 1.1, -50.2, fy + 0.4, -44.2, "#c0c4c8"));
    for (const [a, b] of [[-0.3, -0.5], [0.3, -0.5], [-0.3, 0.5], [0.3, 0.5]]) room.push(box(0.04, 0.85, 0.04, -50.2 + a, fy + 0.43, -44.2 + b, "#9aa0a6"));
    for (let j = 0; j < 3; j++) { const st = new THREE.CylinderGeometry(0.18, 0.18, 0.1, 12); st.translate(-50.2, fy + 0.95 + j * 0.11, -44.4 + (j % 2) * 0.3); room.push(colour(st, "#b8864a")); }
    const roomMesh = new THREE.Mesh(keep(mergeAll(room)), roomMat);
    roomMesh.receiveShadow = true;
    group.add(roomMesh);
    // A green tiled eave over the door, and over the whole hall front.
    tileParts.push(hipRoof(1.8, H.z1 - H.z0 + 0.6, 0.5, H.x0 - 0.7, H.ceiling + 0.15, (H.z0 + H.z1) / 2, "#2f8a5f", 0.25));
  }

  /* ---------------- The fortune cookie factory's counter ---------------- */
  const griddles: THREE.Mesh[] = [];
  {
    const cx = COOKIE_COUNTER.x - 1.15; // counter box sits in the shop's opening
    vcParts.push(box(0.7, 1.0, 3.2, cx, WALK_Y + 0.5, COOKIE_COUNTER.z, "#7a3b2e"));
    vcParts.push(box(0.8, 0.06, 3.3, cx, WALK_Y + 1.03, COOKIE_COUNTER.z, "#e8dccb"));
    // Trays of cookies on the counter.
    for (let k = 0; k < 3; k++) {
      vcParts.push(box(0.5, 0.04, 0.8, cx, WALK_Y + 1.08, COOKIE_COUNTER.z - 1.0 + k * 1.0, "#b0b4b8"));
      for (let j = 0; j < 6; j++) {
        const ck = new THREE.SphereGeometry(0.06, 6, 4, 0, Math.PI * 2, 0, Math.PI / 2);
        ck.scale(1.3, 0.8, 1);
        ck.translate(cx - 0.15 + (j % 2) * 0.3, WALK_Y + 1.1, COOKIE_COUNTER.z - 1.3 + k * 1.0 + Math.floor(j / 2) * 0.25);
        vcParts.push(colour(ck, "#e3b16a"));
      }
    }
    // The press: round griddle plates on a turntable behind the counter.
    const plateMat = keep(new THREE.MeshStandardMaterial({ color: "#3a3a3e", metalness: 0.7, roughness: 0.35 }));
    const g = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.55, 0.55, 0.12, 18)), plateMat);
    g.position.set(cx - 0.9, WALK_Y + 1.0, COOKIE_COUNTER.z + 1.2);
    group.add(g);
    griddles.push(g);
    for (let k = 0; k < 6; k++) {
      const disc = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.1, 0.1, 0.02, 10)), keep(new THREE.MeshStandardMaterial({ color: "#e8c27a", roughness: 0.6 })));
      const a = (k / 6) * Math.PI * 2;
      disc.position.set(Math.cos(a) * 0.38, 0.07, Math.sin(a) * 0.38);
      g.add(disc);
    }
    vcParts.push(box(0.4, 1.0, 0.4, cx - 0.9, WALK_Y + 0.45, COOKIE_COUNTER.z + 1.2, "#2a2a2e"));
    solid(boxes, cx, COOKIE_COUNTER.z, 0.7, 3.2, 0, WALK_Y + 1.05);
    // An awning over the alley front.
    const aw = new THREE.BoxGeometry(1.4, 0.08, 6.4); aw.rotateZ(-0.3); aw.translate(ALLEY.x0 + 0.55, 3.3, -40.5); vcParts.push(colour(aw, "#c8352a"));
  }
  // Recess the cookie shop's ground floor: its box starts above the opening.
  {
    const ck = HOUSES.find((h) => h.id === "w-cookies")!;
    const i = boxes.findIndex((b) => b.minX === ck.x0 && b.maxX === ck.x1 && b.minZ === ck.z0);
    if (i >= 0) {
      boxes[i] = { ...boxes[i], maxX: ck.x1 - 2.2 };
      solid(boxes, ck.x1 - 1.1, (ck.z0 + ck.z1) / 2, 2.2, ck.z1 - ck.z0, 3.4, ck.h);
    }
    // The recess's walls and floor read as the shop inside.
    vcParts.push(box(0.1, 3.4, ck.z1 - ck.z0 - 0.2, ck.x1 - 2.25, 1.7, (ck.z0 + ck.z1) / 2, "#f2e7d2"));
    vcParts.push(box(2.2, 0.1, ck.z1 - ck.z0, ck.x1 - 1.1, 3.35, (ck.z0 + ck.z1) / 2, "#d8c8ae"));
    // The shop's name over the opening.
    const sTex = keep(signTexture([{ text: "幸運餅  FORTUNE COOKIES", size: 92, color: "#f7d27a" }], "#8f1d17", 1024, 160, "#e7b14a"));
    textures.push(sTex);
    const sMat = keep(new THREE.MeshStandardMaterial({ map: sTex, emissiveMap: sTex, emissive: "#ffffff", emissiveIntensity: 0.05, roughness: 0.6 }));
    plaqueMats.push(sMat);
    const sm = new THREE.Mesh(keep(new THREE.PlaneGeometry(6.2, 0.95)), sMat);
    sm.rotation.y = Math.PI / 2;
    sm.position.set(ck.x1 + 0.03, 3.85, (ck.z0 + ck.z1) / 2);
    group.add(sm);
    // Shelves of cookie tins on the back wall.
    for (let s = 0; s < 3; s++) for (let k = 0; k < 8; k++) {
      vcParts.push(box(0.25, 0.3, 0.6, ck.x1 - 2.05, 1.0 + s * 0.7, ck.z0 + 0.8 + k * 0.7, ["#c8352a", "#e7b14a", "#2f7d5b"][(s + k) % 3]));
    }
  }

  /* ---------------- The dragon gate ---------------- */
  const plaque = keep(plaqueTexture());
  textures.push(plaque);
  {
    const z = GATE.z;
    const ax = AVE.x;
    const red = "#b8231c", gold = "#e0a93a", stone = "#cfc9bf", green = "#1f7a52";
    const pillar = (x: number, h: number, s = 0.75) => {
      vcParts.push(box(s + 0.35, 0.6, s + 0.35, x, 0.3, z, stone));
      vcParts.push(box(s, h, s, x, h / 2 + 0.6, z, red));
      vcParts.push(box(s + 0.12, 0.25, s + 0.12, x, h + 0.55, z, gold));
      solid(boxes, x, z, s + 0.35, s + 0.35, 0, h + 0.6);
    };
    for (const sgn of [-1, 1]) {
      pillar(ax + sgn * GATE.inner, GATE.clear - 0.6);
      pillar(ax + sgn * GATE.outer, GATE.sideClear - 0.6, 0.55);
    }
    // Middle span: lintel, a painted frieze, the plaque and the big roof.
    const span = GATE.inner * 2 + 1.6;
    vcParts.push(box(span, 0.5, 0.9, ax, GATE.clear + 0.25, z, red));
    vcParts.push(box(span - 0.4, 0.9, 0.7, ax, GATE.clear + 0.95, z, green));
    vcParts.push(box(span - 0.4, 0.12, 0.74, ax, GATE.clear + 0.55, z, gold));
    vcParts.push(box(span - 0.4, 0.12, 0.74, ax, GATE.clear + 1.4, z, gold));
    vcParts.push(box(span + 0.4, 0.4, 1.2, ax, GATE.clear + 1.7, z, red));
    // Brackets (dougong) under the eaves, as a row of gold blocks.
    for (let k = -5; k <= 5; k++) vcParts.push(box(0.3, 0.3, 1.4, ax + k * 1.2, GATE.clear + 2.0, z, gold));
    tileParts.push(hipRoof(span + 2.4, 3.2, GATE.ridge - GATE.clear - 2.15, ax, GATE.clear + 2.15, z, "#2f8a5f", 0.6));
    // Ridge ornaments: gold fish-tails at the ends and a pearl in the middle.
    for (const sgn of [-1, 1]) {
      const fin = new THREE.ConeGeometry(0.28, 1.1, 5); fin.rotateZ(sgn * 0.5); fin.translate(ax + sgn * 2.6, GATE.ridge + 0.4, z); vcParts.push(colour(fin, gold));
    }
    const pearl = new THREE.SphereGeometry(0.4, 12, 10); pearl.translate(ax, GATE.ridge + 0.4, z); vcParts.push(colour(pearl, gold));
    // The plaque, both faces.
    const plaqueMat = keep(new THREE.MeshStandardMaterial({ map: plaque, emissive: "#ffffff", emissiveMap: plaque, emissiveIntensity: 0.05, roughness: 0.5 }));
    for (const sgn of [-1, 1]) {
      const pg = keep(new THREE.PlaneGeometry(3.6, 1.35));
      const pm = new THREE.Mesh(pg, plaqueMat);
      pm.position.set(ax, GATE.clear + 0.95, z + sgn * 0.395);
      if (sgn < 0) pm.rotation.y = Math.PI;
      group.add(pm);
      // A frame for it.
      vcParts.push(box(3.9, 1.6, 0.06, ax, GATE.clear + 0.95, z + sgn * 0.355, gold));
    }
    plaqueMats.push(plaqueMat);
    // The side arches.
    for (const sgn of [-1, 1]) {
      const mx = ax + sgn * (GATE.inner + GATE.outer) / 2;
      const sw = GATE.outer - GATE.inner + 1.0;
      vcParts.push(box(sw, 0.35, 0.7, mx, GATE.sideClear + 0.18, z, red));
      vcParts.push(box(sw - 0.3, 0.6, 0.55, mx, GATE.sideClear + 0.65, z, green));
      vcParts.push(box(sw + 0.3, 0.3, 0.95, mx, GATE.sideClear + 1.05, z, red));
      tileParts.push(hipRoof(sw + 1.6, 2.4, GATE.sideRidge - GATE.sideClear - 1.2, mx, GATE.sideClear + 1.2, z, "#2f8a5f", 0.45));
    }
  }

  /* ---------------- Guardian lions ---------------- */
  {
    const stoneMat = keep(new THREE.MeshStandardMaterial({ color: "#9e978c", roughness: 0.92 }));
    const parts: THREE.BufferGeometry[] = [];
    LIONS.forEach((l, i) => {
      const face = Math.PI; // they look south, out of the gate
      const s = i === 0 ? 1 : -1;
      const P = (dx: number, dy: number, dz: number) => [l.x + dx, dy, l.z + dz] as const;
      const add = (g: THREE.BufferGeometry, [x, y, z]: readonly [number, number, number]) => { g.translate(x, y, z); parts.push(g); };
      add(new THREE.BoxGeometry(1.1, 0.9, 1.4), P(0, 0.45, 0));
      add(new THREE.BoxGeometry(0.62, 0.5, 0.95), P(0, 1.15, 0.1));
      add(new THREE.BoxGeometry(0.6, 0.8, 0.5), P(0, 1.5, -0.3));
      add(new THREE.SphereGeometry(0.42, 10, 8), P(0, 2.05, -0.38)); // head
      add(new THREE.SphereGeometry(0.5, 10, 8), P(0, 1.9, -0.18)); // mane
      add(new THREE.BoxGeometry(0.4, 0.22, 0.25), P(0, 1.95, -0.78)); // snout
      for (const k of [-1, 1]) add(new THREE.BoxGeometry(0.18, 0.7, 0.2), P(k * 0.2, 1.05, -0.45)); // forelegs
      // One holds a ball, the other a cub, as the pairs do.
      if (s > 0) add(new THREE.SphereGeometry(0.2, 10, 8), P(0.22, 1.0, -0.62));
      else add(new THREE.SphereGeometry(0.17, 8, 6), P(-0.22, 0.98, -0.6));
      solid(boxes, l.x, l.z, 1.1, 1.4, 0, 2.4);
      void face;
    });
    const lions = new THREE.Mesh(keep(merge(parts)), stoneMat);
    lions.castShadow = !low;
    group.add(lions);
  }

  /* ---------------- The square ---------------- */
  const benches: Bench[] = [];
  {
    const board = keep(xiangqiBoard());
    const boardMat = keep(new THREE.MeshStandardMaterial({ map: board, roughness: 0.7 }));
    for (const t of XIANGQI) {
      vcParts.push(box(1.0, 0.08, 1.0, t.x, 0.78, t.z, "#bdb6aa"));
      const ped = new THREE.CylinderGeometry(0.16, 0.28, 0.72, 10); ped.translate(t.x, 0.38, t.z); vcParts.push(colour(ped, "#a9a296"));
      const bm = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.9, 0.9)), boardMat);
      bm.rotation.x = -Math.PI / 2;
      bm.position.set(t.x, 0.825, t.z);
      group.add(bm);
      for (const [dx, dz] of [[0, -0.85], [0, 0.85], [-0.85, 0], [0.85, 0]]) {
        const st = new THREE.CylinderGeometry(0.2, 0.24, 0.45, 10); st.translate(t.x + dx, 0.22, t.z + dz); vcParts.push(colour(st, "#a9a296"));
      }
      solid(boxes, t.x, t.z, 1.0, 1.0, 0, 0.82);
    }
    // Two benches (sittable through the city's bench registry).
    const benchDefs: Bench[] = [
      { x: SQUARE.x0 + 0.9, z: -32.4, top: 0.5, yaw: Math.PI / 2, half: 1.6, depth: 0.25, backless: true },
      { x: SQUARE.x1 - 0.9, z: -34.8, top: 0.5, yaw: -Math.PI / 2, half: 1.6, depth: 0.25, backless: true },
    ];
    for (const b of benchDefs) {
      vcParts.push(box(0.5, 0.08, 3.2, b.x, 0.46, b.z, "#8a5a32"));
      for (const k of [-1.3, 1.3]) vcParts.push(box(0.42, 0.42, 0.12, b.x, 0.21, b.z + k, "#4a4a4e"));
      benches.push(b);
    }
    // A tree in a stone ring.
    const T = SQUARE_TREE;
    const trunk = new THREE.CylinderGeometry(0.16, 0.24, 2.6, 7); trunk.translate(T.x, 1.3, T.z); vcParts.push(colour(trunk, "#5a3f2a"));
    for (const [dx, dy, dz, rr] of [[0, 3.2, 0, 1.5], [0.8, 2.8, 0.3, 1.0], [-0.7, 2.9, -0.2, 1.1], [0.1, 3.9, 0.2, 0.9]]) {
      const lf = new THREE.IcosahedronGeometry(rr, 0); lf.translate(T.x + dx, dy, T.z + dz); vcParts.push(colour(lf, "#4f8f3a"));
    }
    const ring = new THREE.CylinderGeometry(0.9, 0.9, 0.35, 12, 1, true); ring.translate(T.x, 0.17, T.z); vcParts.push(colour(ring, "#bdb6aa"));
    solid(boxes, T.x, T.z, 1.6, 1.6, 0, 0.4);
    // The drum on its red stand.
    const D = DRUM;
    const skin = keep(drumSkin());
    const shell = new THREE.CylinderGeometry(0.72, 0.72, 0.8, 18, 1, true); shell.rotateZ(Math.PI / 2); shell.rotateY(Math.PI / 4); shell.translate(D.x, 1.25, D.z); vcParts.push(colour(shell, "#a3241b"));
    for (const k of [-1, 1]) {
      const band = new THREE.TorusGeometry(0.72, 0.035, 6, 20); band.rotateY(Math.PI / 2 + Math.PI / 4); band.translate(D.x + k * 0.27, 1.25, D.z - k * 0.27); vcParts.push(colour(band, "#e0a93a"));
    }
    const skinMat = keep(new THREE.MeshStandardMaterial({ map: skin, roughness: 0.8 }));
    for (const k of [-1, 1]) {
      const sk = new THREE.Mesh(keep(new THREE.CircleGeometry(0.71, 20)), skinMat);
      sk.position.set(D.x + k * 0.4 * Math.SQRT1_2, 1.25, D.z - k * 0.4 * Math.SQRT1_2);
      sk.rotation.y = k > 0 ? Math.PI / 4 + Math.PI / 2 : Math.PI / 4 - Math.PI / 2;
      group.add(sk);
    }
    for (const [dx, dz] of [[-0.45, -0.45], [0.45, 0.45], [-0.45, 0.45], [0.45, -0.45]]) vcParts.push(box(0.1, 0.9, 0.1, D.x + dx, 0.45, D.z + dz, "#7a1a14"));
    vcParts.push(box(1.2, 0.1, 1.2, D.x, 0.85, D.z, "#7a1a14"));
    solid(boxes, D.x, D.z, 1.3, 1.3, 0, 1.9);
    // The dragon's rack along the north edge of the square.
    for (let k = 0; k < 12; k++) {
      const x = -41 + k * 1.0;
      vcParts.push(box(0.08, 1.05, 0.08, x, 0.53, -36.8, "#6a4a2a"));
      vcParts.push(box(0.4, 0.06, 0.08, x, 1.05, -36.8, "#6a4a2a"));
    }
  }

  /* ---------------- Hanging signs ---------------- */
  const hanging = hangingAtlas();
  keep(hanging.map); keep(hanging.glow);
  textures.push(hanging.map);
  const signMat = keep(new THREE.MeshStandardMaterial({ map: hanging.map, emissiveMap: hanging.glow, emissive: "#ffffff", emissiveIntensity: 0.05, side: THREE.DoubleSide, roughness: 0.6 }));
  {
    const parts: THREE.BufferGeometry[] = [];
    const sign = (i: number, x: number, z: number, along: "x" | "z", y = 4.6) => {
      const g = new THREE.PlaneGeometry(0.75, 3.0);
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let k = 0; k < uv.count; k++) uv.setX(k, (i + uv.getX(k)) / 8);
      if (along === "x") g.rotateY(Math.PI / 2);
      g.translate(x, y, z);
      parts.push(g);
      // A bracket to the wall.
      vcParts.push(box(along === "x" ? 0.05 : 1.0, 0.05, along === "x" ? 1.0 : 0.05, x + (along === "z" ? 0 : 0), y + 1.55, z, "#2a2a2e"));
    };
    // On the avenue: perpendicular to the facades, sticking out over the sidewalk.
    sign(1, -67.9, -34.5, "x", 5.4);
    sign(2, -67.9, -40.0, "x", 5.6);
    sign(6, -67.9, -45.75, "x", 5.4);
    sign(0, -52.1, -34.25, "x", 5.6);
    sign(4, -52.1, -45.75, "x", 5.4);
    // In the alley.
    sign(7, -80.6, -38.6, "x", 4.2);
    sign(5, -80.6, -33.2, "x", 4.4);
    const signs = new THREE.Mesh(keep(merge(parts)), signMat);
    group.add(signs);
  }

  /* ---------------- Lanterns ---------------- */
  const strings = lanternStrings(low);
  const lanternPos: Array<{ x: number; y: number; z: number; ph: number }> = [];
  const wire: number[] = [];
  for (const s of strings) {
    const steps = 16;
    for (let k = 0; k < steps; k++) {
      const a = stringPoint(s, k / steps), b = stringPoint(s, (k + 1) / steps);
      wire.push(...a, ...b);
    }
    for (let k = 0; k < s.count; k++) {
      const t = (k + 0.5) / s.count;
      const [x, y, z] = stringPoint(s, t);
      lanternPos.push({ x, y: y - 0.45, z, ph: r() * 6.28 });
    }
  }
  // Lanterns inside the hall too.
  for (const t of HALL_TABLES) lanternPos.push({ x: t.x, y: HALL.ceiling - 0.75, z: t.z, ph: r() * 6.28 });
  // And a pair at each shop door on the avenue.
  for (const z of [-37.2, -42.9, -48.6]) lanternPos.push({ x: -68.0, y: 3.1, z: z + 1.2, ph: r() * 6 });
  for (const z of [-31.9, -48.6]) lanternPos.push({ x: -52.0, y: 3.1, z: z - 1.2, ph: r() * 6 });
  const wireGeo = keep(new THREE.BufferGeometry());
  wireGeo.setAttribute("position", new THREE.Float32BufferAttribute(wire, 3));
  const wireMat = keep(new THREE.LineBasicMaterial({ color: "#1c1a1a" }));
  group.add(new THREE.LineSegments(wireGeo, wireMat));

  const lanternGeo = keep(new THREE.SphereGeometry(0.34, 12, 9));
  lanternGeo.scale(1, 0.82, 1);
  const lanternMat = keep(new THREE.MeshStandardMaterial({ color: "#d42a1e", emissive: "#ff2a0a", emissiveIntensity: 0.25, roughness: 0.55 }));
  const lanterns = new THREE.InstancedMesh(lanternGeo, lanternMat, lanternPos.length);
  const capGeo = keep(merge([
    (() => { const g = new THREE.CylinderGeometry(0.16, 0.2, 0.1, 10); g.translate(0, 0.3, 0); return g; })(),
    (() => { const g = new THREE.CylinderGeometry(0.2, 0.16, 0.1, 10); g.translate(0, -0.3, 0); return g; })(),
    (() => { const g = new THREE.CylinderGeometry(0.03, 0.06, 0.38, 5); g.translate(0, -0.55, 0); return g; })(),
    (() => { const g = new THREE.CylinderGeometry(0.01, 0.01, 0.3, 3); g.translate(0, 0.5, 0); return g; })(),
  ]));
  const capMat = keep(new THREE.MeshStandardMaterial({ color: "#e0a93a", roughness: 0.4, metalness: 0.4 }));
  const caps = new THREE.InstancedMesh(capGeo, capMat, lanternPos.length);
  const m4 = new THREE.Matrix4();
  const q4 = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const vv = new THREE.Vector3();
  const placeLanterns = (t: number) => {
    lanternPos.forEach((p, i) => {
      const sw = Math.sin(t * 1.3 + p.ph) * 0.07;
      q4.setFromEuler(new THREE.Euler(sw, 0, sw * 0.6));
      m4.compose(vv.set(p.x, p.y, p.z), q4, one);
      lanterns.setMatrixAt(i, m4);
      caps.setMatrixAt(i, m4);
    });
    lanterns.instanceMatrix.needsUpdate = true;
    caps.instanceMatrix.needsUpdate = true;
  };
  placeLanterns(0);
  group.add(lanterns, caps);

  /* ---------------- Merge the static meshes ---------------- */
  const addMesh = (parts: THREE.BufferGeometry[], mat: THREE.Material, shadow = true) => {
    if (!parts.length) return null;
    const g = keep(mergeAll(parts));
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = shadow && !low;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  addMesh(frontParts, frontMat);
  addMesh(sideParts, sideMat);
  addMesh(vcParts, vcMat);
  addMesh(tileParts, tileMat);
  addMesh(roofParts, roofMat, false);

  /* ---------------- The dragon ---------------- */
  const dragon = buildDragon(low);
  group.add(dragon.group);
  const audio = createChinatownAudio();

  /* ---------------- Firecracker sparks ---------------- */
  const SPARKS = low ? 60 : 140;
  const sparkPos = new Float32Array(SPARKS * 3);
  const sparkVel = new Float32Array(SPARKS * 3);
  const sparkLife = new Float32Array(SPARKS);
  const sparkGeo = keep(new THREE.BufferGeometry());
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
  const sparkMat = keep(new THREE.PointsMaterial({ color: "#ffcf5a", size: 0.18, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }));
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.frustumCulled = false;
  sparks.visible = false;
  group.add(sparks);
  let sparkNext = 0;
  let sparkUntil = 0;
  let sparkAt = new THREE.Vector3();
  const burst = (x: number, z: number, sec: number) => {
    sparkAt = new THREE.Vector3(x, 0.4, z);
    sparkUntil = performance.now() + sec * 1000;
    sparks.visible = true;
    audio.firecrackers(sec);
  };

  /* ---------------- State ---------------- */
  const store = (() => {
    try { return JSON.parse(localStorage.getItem("city.chinatown") || "{}") as { day?: string; coins?: number }; } catch { return {}; }
  })();
  const today = () => new Date().toISOString().slice(0, 10);
  const earnedToday = () => (store.day === today() ? store.coins ?? 0 : 0);
  const addEarned = (n: number) => {
    store.coins = earnedToday() + n;
    store.day = today();
    try { localStorage.setItem("city.chinatown", JSON.stringify(store)); } catch { /* private mode */ }
  };

  let mode: ChinatownUi["mode"] = "walk";
  let served: ChinatownUi["served"] = null;
  let eaten = 0;
  let fortune: ChinatownUi["fortune"] = null;
  let lastFortune = -1;
  let nearSpot: ChinatownUi["near"] = null;
  let localDance = -1; // a dance started by the drum: seconds in
  let flourish = 0;
  let wasDancing = false;
  let seekT: number | null = null;
  let frozen = false;
  let clock = 0;
  let night = 0;
  let nightWant = 0;
  let near = false;
  const baskets: THREE.Group[] = [];
  let basketI = 0;

  const crack = (from: "factory" | "bill") => {
    const f = pickFortune(Math.floor(Math.random() * 1e9), lastFortune);
    lastFortune = f.index;
    const pay = cookiePay(earnedToday());
    if (pay > 0) {
      addEarned(pay);
      opts.earn?.(pay, "A fortune cookie from Chinatown");
    }
    fortune = { text: f.text, numbers: f.numbers, coins: pay, from };
    mode = "fortune";
  };

  const steamerMat = keep(new THREE.MeshStandardMaterial({ color: "#c99a5a", roughness: 0.8 }));
  const steamMat = keep(new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.35, depthWrite: false }));
  const basketGeo = keep(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 14));
  const steamGeo = keep(new THREE.SphereGeometry(0.12, 8, 6));
  const serve = (p: THREE.Vector3) => {
    let best: (typeof HALL_TABLES)[number] = HALL_TABLES[0];
    let bd = Infinity;
    for (const t of HALL_TABLES) { const d = (t.x - p.x) ** 2 + (t.z - p.z) ** 2; if (d < bd) { bd = d; best = t; } }
    let b = baskets[basketI % 6];
    if (!b) {
      b = new THREE.Group();
      const s1 = new THREE.Mesh(basketGeo, steamerMat);
      const s2 = new THREE.Mesh(basketGeo, steamerMat); s2.position.y = 0.13;
      b.add(s1, s2);
      for (let k = 0; k < 3; k++) { const s = new THREE.Mesh(steamGeo, steamMat); s.position.set((k - 1) * 0.06, 0.3 + k * 0.12, 0); s.userData.steam = k; b.add(s); }
      group.add(b);
      baskets[basketI % 6] = b;
    }
    const k = basketI % 3;
    const a = (k / 3) * Math.PI * 2 + 0.4;
    b.position.set(best.x + Math.cos(a) * 0.28, WALK_Y + 0.9, best.z + Math.sin(a) * 0.28);
    b.visible = true;
    basketI++;
  };

  const pos = new THREE.Vector3();
  const api: Chinatown = {
    group,
    boxes,
    snowMaterials: [roofMat, tileMat],
    benches,
    entrance: new THREE.Vector3(AVE.x, WALK_Y, -22.5),
    spawn: new THREE.Vector3(AVE.x - 3.5, WALK_Y, -24.5),
    spawnYaw: 0,
    textures,
    indoors: (p) => inHall(p.x, p.y, p.z),
    contains: (p) => inChinatown(p.x, p.z) && p.y < 20,
    near(p) {
      if (p.y > 3) return null;
      const d2 = (x: number, z: number) => (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d2(ORDER_SPOT.x, ORDER_SPOT.z) < (REACH + 0.4) ** 2 && inHall(p.x, p.y, p.z)) return { spot: "order", label: "Order dim sum", emoji: "🥟" };
      if (d2(COOKIE_COUNTER.x, COOKIE_COUNTER.z) < REACH ** 2) return { spot: "cookie", label: "Get a fortune cookie", emoji: "🥠" };
      if (d2(DRUM.x, DRUM.z) < (REACH + 0.6) ** 2) return { spot: "drum", label: dancing() ? "Beat the drum" : "Bang the drum (wake the dragon)", emoji: "🥁" };
      return null;
    },
    act(p) {
      if (mode !== "walk") { api.closeUi(); return true; }
      const n = api.near(p);
      if (!n) return false;
      if (n.spot === "order") { mode = "menu"; served = null; }
      else if (n.spot === "cookie") crack("factory");
      else if (n.spot === "drum") {
        audio.hit();
        flourish = 1;
        if (!dancing()) { localDance = 0; }
      }
      return true;
    },
    order(id) {
      const dish = DIM_SUM.find((d) => d.id === id);
      if (!dish) return;
      eaten++;
      served = { dish, line: dish.line };
      serve(pos);
      if (eaten % DISHES_PER_BILL === 0) {
        served = { dish, line: dish.line + " Here is your bill, and a fortune cookie. No charge for the fortune." };
        crack("bill");
      }
    },
    closeUi() {
      mode = "walk";
      fortune = null;
    },
    ui() {
      return {
        near: nearSpot,
        mode,
        menu: mode === "menu" ? DIM_SUM : null,
        served,
        eaten,
        fortune,
        dance: { on: dancing(), startsIn: Math.ceil(untilDance(Date.now())) },
      };
    },
    update(dt, player, o) {
      pos.copy(player);
      const dist = Math.hypot(player.x - AVE.x, player.z + 40);
      near = dist < 160;
      group.visible = dist < 420;
      nightWant = o.night ? 1 : 0;
      night += (nightWant - night) * Math.min(1, dt * 1.5);
      frontMat.emissiveIntensity = night * 0.9;
      lanternMat.emissiveIntensity = 0.25 + night * 1.3;
      signMat.emissiveIntensity = 0.05 + night * 0.9;
      for (const pm of plaqueMats) pm.emissiveIntensity = 0.05 + night * 0.35;
      for (const gm of glassMats) gm.emissiveIntensity = 0.06 + night * 0.9;
      dragon.setNight(night);
      audio.setMuted(o.muted);
      nearSpot = api.near(player);
      if (mode === "menu" && !nearSpot) mode = "walk";
      if (!near) {
        audio.setLevel(0);
        opts.brakeFor?.([]);
        return;
      }
      if (!frozen) clock += dt;
      placeLanterns(clock);
      for (const g of griddles) g.rotation.y += dt * 0.6;
      for (const b of baskets) if (b?.visible) b.children.forEach((c) => {
        const k = c.userData.steam as number | undefined;
        if (k === undefined) return;
        const ph = (clock * 0.6 + k / 3) % 1;
        c.position.y = 0.3 + ph * 0.5;
        (c as THREE.Mesh).scale.setScalar(0.6 + ph * 1.2);
      });
      steamMat.opacity = 0.32;

      // The dance: the wall clock's, the drum's, or a pinned moment for photos.
      if (localDance >= 0 && !frozen) localDance += dt;
      if (localDance > DANCE.length) localDance = -1;
      const wall = danceClock(Date.now());
      const t = seekT ?? (localDance >= 0 ? localDance : wall);
      const on = t >= 0;
      if (on && !wasDancing) { const s = loopAt(0); burst(s.x, s.z, 2.6); audio.gong(); }
      if (!on && wasDancing) burst(-35, -36.8, 2.0);
      wasDancing = on;
      flourish = Math.max(0, flourish - dt * 0.7);
      if (on) {
        const P = dragonPose(t, flourish) as Pole[];
        const lead = loopAt(t * DANCE.speed + 2.6);
        const pearl: Pole = { x: lead.x, z: lead.z, y: 2.6 + Math.sin(t * 2.2) * 0.5, yaw: lead.yaw };
        dragon.pose(P, pearl, true, clock);
        const hd = Math.hypot(player.x - P[0].x, player.z - P[0].z);
        audio.setLevel(hd < 16 ? 1 : Math.max(0, 1 - (hd - 16) / 30));
        opts.brakeFor?.([DANCE_ZONE]);
      } else {
        // On its rack in the square, resting.
        const P: Pole[] = [];
        for (let i = 0; i <= DANCE.segments; i++) P.push({ x: -30 - i * 1.0, z: -36.8, y: 1.3 + Math.sin(i * 0.9) * 0.08, yaw: Math.PI / 2 });
        dragon.pose(P, null, false, clock * 0.2);
        audio.setLevel(0);
        opts.brakeFor?.([]);
      }

      // Sparks.
      if (sparks.visible) {
        const nowMs = performance.now();
        const emit = nowMs < sparkUntil;
        for (let i = 0; i < SPARKS; i++) {
          if (sparkLife[i] <= 0) {
            if (emit && sparkNext-- <= 0) {
              sparkNext = 1;
              sparkLife[i] = 0.4 + Math.random() * 0.5;
              sparkPos[i * 3] = sparkAt.x + (Math.random() - 0.5) * 3;
              sparkPos[i * 3 + 1] = sparkAt.y;
              sparkPos[i * 3 + 2] = sparkAt.z + (Math.random() - 0.5) * 3;
              sparkVel[i * 3] = (Math.random() - 0.5) * 4;
              sparkVel[i * 3 + 1] = 2 + Math.random() * 4;
              sparkVel[i * 3 + 2] = (Math.random() - 0.5) * 4;
            } else {
              sparkPos[i * 3 + 1] = -100;
            }
            continue;
          }
          sparkLife[i] -= dt;
          sparkVel[i * 3 + 1] -= 9.8 * dt;
          sparkPos[i * 3] += sparkVel[i * 3] * dt;
          sparkPos[i * 3 + 1] += sparkVel[i * 3 + 1] * dt;
          sparkPos[i * 3 + 2] += sparkVel[i * 3 + 2] * dt;
        }
        (sparkGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        if (!emit && sparkLife.every((l) => l <= 0)) sparks.visible = false;
      }
    },
    dispose() {
      opts.brakeFor?.([]);
      audio.dispose();
      dragon.dispose();
      owned.forEach((o) => o.dispose());
      delete (window as unknown as Record<string, unknown>).__cityChinatown;
    },
  };

  function dancing() {
    return (seekT ?? (localDance >= 0 ? localDance : danceClock(Date.now()))) >= 0;
  }

  // Dev hook: photographs and scripts (the dance is a pure function of time).
  (window as unknown as Record<string, unknown>).__cityChinatown = {
    state: () => ({ ...api.ui(), localDance, seekT, earnedToday: earnedToday(), cap: COOKIE_DAILY_CAP, lanterns: lanternPos.length, faces: faces.length }),
    near: () => api.near(pos),
    act: () => api.act(pos),
    order: (id: string) => api.order(id),
    close: () => api.closeUi(),
    seek: (t: number | null) => { seekT = t; },
    drum: () => { audio.hit(); flourish = 1; if (!dancing()) localDance = 0; },
    freeze: (f = true) => { frozen = f; },
  };

  return api;
}

