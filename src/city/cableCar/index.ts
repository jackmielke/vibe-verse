/**
 * Vibe Hill: a steep San Francisco hill off Vibe City's west shore, with two
 * cable cars on its main street and the Crooked Street down its other side.
 *
 * Jack (Dec 8 2026): "I love the idea of cable cars too, very stylish ones,
 * like San Francisco-themed."
 *
 * - **The hill is analytic** (`hillHeightAt` in layout.ts): one heightfield,
 *   so walking, driving and the camera all climb it with no boxes, and a car
 *   can be driven up the street like anywhere else.
 * - **The cars run on the wall clock** (`carAt`), like the Party Bus, so
 *   every visitor sees both cars in the same place with nothing sent. A rider
 *   adds `ride: "cable:<car>:<x>,<z>"` to the position broadcast and
 *   `rideAt` stands their ghost on the right car.
 * - **Riding** works like the bus: you walk about the car (benches, the
 *   cabin, the running boards to hang off), and `update` carries you with it.
 * - **The Crooked Street Dash**: E at the gate on the summit, 3, 2, 1, then
 *   down eight hairpins between the flower beds. Every hairpin is a
 *   checkpoint; off the bricks costs three seconds. On foot or on wheels.
 *
 * Budget: no real lights (lamp globes and windows glow by emissive), the
 * terrain is one mesh, the streets one, both rows of houses three, the
 * flower beds two instanced meshes, each car two.
 */
import * as THREE from "three";
import { buildCableCarModel, type CableCarModel } from "./model";
import { Kit, gablePrism } from "./kit";
import {
  BOARD_RADIUS,
  CAR,
  CHECKPOINTS,
  CROOKED,
  CROOKED_PATH,
  DASH,
  DASH_START,
  CITY_STREET_HALF,
  FOOT_BOOTH_X,
  HILL,
  HILL_BOUNDS,
  HILL_LETTERS,
  HOUSES,
  LINE,
  LOOKOUT,
  SPAWN,
  STREET,
  SUMMIT,
  carAt,
  crookedNearest,
  dashPay,
  dashPayToday,
  hillGround,
  hillHeightAt,
  baseAt,
  profileAt,
  type CarState,
  type HouseSpec,
} from "./layout";
import type { WorldBox } from "@/components/city/cardboardIsland";

export { hillHeightAt, SPAWN, SUMMIT, DASH_START } from "./layout";

export interface DashUi {
  phase: "count" | "run" | "done" | "fail";
  /** Seconds on the clock (count: seconds to go). */
  time: number;
  /** Checkpoints passed and in all. */
  passed: number;
  total: number;
  penalties: number;
  offRoad: boolean;
  best: number | null;
  msg: string | null;
  pay: number;
}

export interface CableCarUi {
  /** Which car you could hop on, if any (1 or 2). */
  canBoard: number | null;
  /** Which car you are on (1 or 2), or null. */
  riding: number | null;
  /** The car you are on, or the nearest one. */
  at: "bottom" | "top" | null;
  up: boolean;
  secs: number;
  /** At the gate on the summit: E starts a run. */
  canDash: boolean;
  dash: DashUi | null;
  /** On or near the hill (the HUD shows nothing far away). */
  near: boolean;
}

export type CableCarEvent =
  | { type: "board"; car: number }
  | { type: "leave" }
  | { type: "arrive"; where: "bottom" | "top"; riding: boolean }
  | { type: "depart"; riding: boolean }
  | { type: "dash"; phase: "start" | "go" | "check" | "off" }
  | { type: "dashDone"; time: number; record: boolean; best: number; pay: number; penalties: number }
  | { type: "dashFail"; reason: string };

export interface VibeHill {
  group: THREE.Group;
  boxes: WorldBox[];
  heightAt(x: number, z: number): number | null;
  update(
    dt: number,
    player: THREE.Vector3,
    o: { night: boolean; muted: boolean; busy: boolean; racer?: THREE.Vector3 | null },
  ): { pos: THREE.Vector3; grounded: boolean } | null;
  /** E: hop on or off, or start the Dash at the gate. True if it did something. */
  act(player: THREE.Vector3): boolean;
  /** Hop on the nearest car (or, forced, the next car to leave the beach). */
  board(player: THREE.Vector3, force?: boolean): THREE.Vector3 | null;
  leave(): THREE.Vector3 | null;
  riding(): boolean;
  yaw(): number;
  /** Which side of the car you stand on (+1 / -1, its local x), for the camera. */
  side(): number;
  /** Ding ding. */
  bell(): void;
  ride(): string | null;
  rideAt(ride: string): { x: number; y: number; z: number } | null;
  ui(player: THREE.Vector3): CableCarUi;
  events(): CableCarEvent[];
  /** True on the hill (for the music director and quiet toasts). */
  contains(p: THREE.Vector3): boolean;
  cars(): CarState[];
  seek(s: number): void;
  freeze(on: boolean): void;
  startDash(): boolean;
  /** The hairpins and the finish, on the ground, for scripts. */
  dashPath(): Array<{ x: number; y: number; z: number }>;
  dispose(): void;
}

const NIGHT_EASE = 0.6;
const BEST_KEY = "city.vibeHill.best";
const PAID_KEY = "city.vibeHill.paid";

function readJson<T>(k: string, d: T): T {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : d;
  } catch {
    return d;
  }
}
function writeJson(k: string, v: unknown) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* private mode */
  }
}

// ---- Geometry helpers ------------------------------------------------------------

/** A quad strip as non-indexed triangles: rows of [left, right] points. */
function strip(rows: Array<[THREE.Vector3, THREE.Vector3]>): THREE.BufferGeometry {
  const pos: number[] = [];
  for (let i = 0; i < rows.length - 1; i++) {
    const [a, b] = rows[i];
    const [c, d] = rows[i + 1];
    // Wound so the face points up whichever way the strip runs.
    const n1 = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    if (n1.y >= 0) pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, b.x, b.y, b.z, d.x, d.y, d.z, c.x, c.y, c.z);
    else pos.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z, b.x, b.y, b.z, c.x, c.y, c.z, d.x, d.y, d.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** A ribbon along x between z0 and z1 on the street profile. */
function ribbonX(xa: number, xb: number, z0: number, z1: number, lift: number, step = 1) {
  const rows: Array<[THREE.Vector3, THREE.Vector3]> = [];
  const n = Math.max(1, Math.ceil(Math.abs(xb - xa) / step));
  for (let i = 0; i <= n; i++) {
    const x = xa + ((xb - xa) * i) / n;
    rows.push([new THREE.Vector3(x, hillGround(x, z0) + lift, z0), new THREE.Vector3(x, hillGround(x, z1) + lift, z1)]);
  }
  return strip(rows);
}

/** A ribbon along the Crooked Street's centre line, between offsets o0 and o1. */
function ribbonPath(o0: number, o1: number, lift: number, from = 0, to = CROOKED_PATH.length - 1) {
  const rows: Array<[THREE.Vector3, THREE.Vector3]> = [];
  for (let i = from; i <= to; i++) {
    const p = CROOKED_PATH[i];
    const a = CROOKED_PATH[Math.max(0, i - 1)];
    const b = CROOKED_PATH[Math.min(CROOKED_PATH.length - 1, i + 1)];
    let tx = b.x - a.x;
    let tz = b.z - a.z;
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
    // Left of travel.
    const nx = -tz;
    const nz = tx;
    const l0 = new THREE.Vector3(p.x + nx * o0, 0, p.z + nz * o0);
    const l1 = new THREE.Vector3(p.x + nx * o1, 0, p.z + nz * o1);
    l0.y = hillGround(l0.x, l0.z) + lift;
    l1.y = hillGround(l1.x, l1.z) + lift;
    rows.push([l0, l1]);
  }
  return strip(rows);
}

// ---- Signs -----------------------------------------------------------------------

/** One atlas for every board on the hill: four rows of 1024 x 128. */
function signAtlas(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 512;
  const g = c.getContext("2d")!;
  const row = (i: number, bg: string, fg: string, text: string, sub?: string) => {
    const y = i * 128;
    g.fillStyle = bg;
    g.fillRect(0, y, 1024, 128);
    g.strokeStyle = fg;
    g.lineWidth = 8;
    g.strokeRect(8, y + 8, 1008, 112);
    g.fillStyle = fg;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = `bold ${sub ? 54 : 64}px Georgia, 'Times New Roman', serif`;
    g.fillText(text, 512, y + (sub ? 50 : 66));
    if (sub) {
      g.font = "italic 30px Georgia, serif";
      g.fillText(sub, 512, y + 98);
    }
  };
  row(0, "#1f4d3a", "#f2d27a", "VIBE HILL CABLE CAR", "Downtown  ·  Summit  ·  ding ding");
  row(1, "#7c1c2a", "#f3e6c4", "VIBE HILL · SUMMIT", "32 metres over the bay");
  row(2, "#f3e6c4", "#7c1c2a", "CROOKED STREET DASH", "Eight hairpins. Stay on the bricks.");
  // The finish: a checkered banner.
  for (let i = 0; i < 32; i++)
    for (let j = 0; j < 4; j++) {
      g.fillStyle = (i + j) % 2 ? "#111" : "#fff";
      g.fillRect(i * 32, 384 + j * 32, 32, 32);
    }
  g.fillStyle = "rgba(0,0,0,0.65)";
  g.fillRect(352, 400, 320, 96);
  g.fillStyle = "#fff";
  g.font = "bold 64px Georgia, serif";
  g.textAlign = "center";
  g.fillText("FINISH", 512, 450);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function signBoard(row: number, w: number, h: number, tex: THREE.Texture, mat: THREE.Material) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (row + 1 - uv.getY(i)) / 4);
  uv.needsUpdate = true;
  void tex;
  const m = new THREE.Mesh(g, mat);
  return m;
}

// ---- The houses ------------------------------------------------------------------

function buildHouse(h: HouseSpec, k: Kit, dark: Kit, lit: Kit, boxes: WorldBox[]) {
  let seed = h.seed + 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const zf = h.zFront;
  const zb = h.zBack;
  const zMin = Math.min(zf, zb);
  const zMax = Math.max(zf, zb);
  const out = h.facing; // outward from the front, along z
  const TRIM = 0xf7f3ea;
  const STONE = 0x9b958b;
  // Foundation and body.
  k.box(h.x0, h.bottom, zMin, h.x1, h.floor, zMax, STONE);
  k.box(h.x0, h.floor, zMin, h.x1, h.top, zMax, h.paint);
  // Cornice across the front and down the corners.
  const zo = (d: number) => zf + out * d;
  k.box(h.x0 - 0.12, h.top - 0.45, Math.min(zo(-0.5), zo(0.45)), h.x1 + 0.12, h.top + 0.12, Math.max(zo(-0.5), zo(0.45)), TRIM);
  for (const x of [h.x0, h.x1]) k.box(x - 0.1, h.floor, Math.min(zo(0), zo(0.12)), x + 0.1, h.top, Math.max(zo(0), zo(0.12)), TRIM);
  // A false front or a gable facing the street.
  if (h.gable) {
    const rise = 1.6 + rnd() * 0.8;
    const g = gablePrism(h.x0 - 0.05, h.x1 + 0.05, h.top + 0.1, rise, zo(0.05), zo(-4.5));
    k.add(g, h.paint);
    const tr = gablePrism(h.x0 - 0.2, h.x1 + 0.2, h.top + 0.05, rise + 0.15, zo(0.25), zo(0.05));
    k.add(tr, TRIM);
  } else {
    k.box(h.x0, h.top + 0.1, Math.min(zo(0), zo(-0.3)), h.x1, h.top + 0.9, Math.max(zo(0), zo(-0.3)), h.paint);
    k.box(h.x0 - 0.15, h.top + 0.85, Math.min(zo(-0.35), zo(0.4)), h.x1 + 0.15, h.top + 1.05, Math.max(zo(-0.35), zo(0.4)), TRIM);
  }
  // Street level: a garage door or a window, and the front door up a step.
  const w = h.x1 - h.x0;
  const doorX = h.x1 - 1.1;
  if (h.garage) k.box(h.x0 + 0.6, h.floor - 0.05, Math.min(zo(0), zo(0.06)), h.x0 + 3.1, h.floor + 2.3, Math.max(zo(0), zo(0.06)), 0x5d4733);
  k.box(doorX - 0.5, h.floor, Math.min(zo(0), zo(0.07)), doorX + 0.5, h.floor + 2.4, Math.max(zo(0), zo(0.07)), [0x3c2a20, 0x24324a, 0x6b1f2a][h.seed % 3]);
  k.box(doorX - 0.75, h.floor - 0.45, Math.min(zo(0), zo(0.9)), doorX + 0.75, h.floor, Math.max(zo(0), zo(0.9)), STONE);
  // Storeys above: a bay window and plain windows.
  const storeys = Math.max(1, Math.round((h.top - h.floor - 1.2) / 3.3));
  const bayX0 = h.x0 + 0.5;
  const bayX1 = Math.min(h.x0 + 3.4, h.x1 - 2.2);
  for (let s = 0; s < storeys; s++) {
    const y0 = h.floor + 1.2 + s * 3.3 + 0.7;
    const y1 = y0 + 1.75;
    if (s > 0) k.box(h.x0, y0 - 0.85, Math.min(zo(0), zo(0.08)), h.x1, y0 - 0.7, Math.max(zo(0), zo(0.08)), TRIM);
    const win = (x0: number, x1: number, z: number) => {
      const into = rnd() < 0.38 ? lit : dark;
      into.box(x0, y0, Math.min(z, z + out * 0.05), x1, y1, Math.max(z, z + out * 0.05), 0xffffff);
      k.box(x0 - 0.1, y0 - 0.12, Math.min(z, z + out * 0.08), x1 + 0.1, y0, Math.max(z, z + out * 0.08), TRIM);
      k.box(x0 - 0.1, y1, Math.min(z, z + out * 0.08), x1 + 0.1, y1 + 0.16, Math.max(z, z + out * 0.08), TRIM);
    };
    if (h.bay && bayX1 - bayX0 > 1.8) {
      // The bay: a box out from the front with windows on its face.
      const zb0 = zo(0);
      const zb1 = zo(0.85);
      k.box(bayX0, y0 - 0.65, Math.min(zb0, zb1), bayX1, y1 + 0.5, Math.max(zb0, zb1), h.paint);
      k.box(bayX0 - 0.08, y1 + 0.45, Math.min(zb0, zo(0.95)), bayX1 + 0.08, y1 + 0.62, Math.max(zb0, zo(0.95)), TRIM);
      const mid = (bayX0 + bayX1) / 2;
      win(bayX0 + 0.25, mid - 0.1, zb1);
      win(mid + 0.1, bayX1 - 0.25, zb1);
      win(bayX1 + 0.6, Math.min(bayX1 + 1.5, h.x1 - 0.4), zo(0));
    } else {
      const n = w > 7 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const cx = h.x0 + ((i + 0.5) * w) / n;
        win(cx - 0.5, cx + 0.5, zo(0));
      }
    }
  }
  boxes.push({ minX: h.x0, maxX: h.x1, minZ: zMin, maxZ: zMax, base: h.bottom, height: h.top + (h.gable ? 1 : 0.9) });
}

// ---- Build -------------------------------------------------------------------------

/** The downtown stop's gantry, just west of the bottom turntable. */
const GANTRY_X = LINE.x0 - 9;

export function buildVibeHill(opts: { lowDetail?: boolean } = {}): VibeHill {
  const group = new THREE.Group();
  group.name = "city/vibe-hill";
  const boxes: WorldBox[] = [];
  const low = !!opts.lowDetail;
  const disposables: Array<{ dispose(): void }> = [];

  // ---- Terrain: one heightfield, grass on the slopes, rock on the cliffs.
  {
    const x0 = HILL_BOUNDS.minX - 1;
    const x1 = HILL.xEdge;
    const z0 = HILL_BOUNDS.minZ;
    const z1 = HILL_BOUNDS.maxZ;
    const step = low ? 2.4 : 1.5;
    const nx = Math.ceil((x1 - x0) / step);
    const nz = Math.ceil((z1 - z0) / step);
    const pos = new Float32Array((nx + 1) * (nz + 1) * 3);
    for (let j = 0; j <= nz; j++)
      for (let i = 0; i <= nx; i++) {
        const x = x0 + ((x1 - x0) * i) / nx;
        const z = z0 + ((z1 - z0) * j) / nz;
        const base = baseAt(x, z);
        const h = hillGround(x, z);
        // Where the hill adds nothing, tuck the vertex under what is there
        // (the sand, the plate, the sea), so the two never fight.
        const y = h - base < 0.03 ? base - 0.4 : h;
        const o = (j * (nx + 1) + i) * 3;
        pos[o] = x;
        pos[o + 1] = y;
        pos[o + 2] = z;
      }
    const idx: number[] = [];
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i;
        const b = a + 1;
        const c = a + nx + 1;
        const d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const nrm = g.getAttribute("normal") as THREE.BufferAttribute;
    const col = new Float32Array(pos.length);
    const grass = new THREE.Color(0x6e9a4a);
    const grass2 = new THREE.Color(0x87ad57);
    const rock = new THREE.Color(0x7d7264);
    const rock2 = new THREE.Color(0x5f564b);
    const rock3 = new THREE.Color(0x9a8d78);
    const rockC = new THREE.Color();
    const sand = new THREE.Color(0xcdbb92);
    const c = new THREE.Color();
    for (let v = 0; v < nrm.count; v++) {
      const ny = nrm.getY(v);
      const x = pos[v * 3];
      const y = pos[v * 3 + 1];
      const z = pos[v * 3 + 2];
      const n = 0.5 + 0.5 * Math.sin(x * 0.31 + z * 0.17) * Math.sin(z * 0.23 - x * 0.07);
      c.copy(grass).lerp(grass2, n);
      const rocky = THREE.MathUtils.smoothstep(0.8, 0.6, ny);
      // Strata: bands of lighter and darker stone, broken up along the face.
      const band = 0.5 + 0.5 * Math.sin(y * 1.7 + Math.sin(x * 0.21 + z * 0.13) * 1.6);
      rockC.copy(rock).lerp(rock2, band).lerp(rock3, 0.35 * (0.5 + 0.5 * Math.sin(x * 0.9 - z * 0.7 + y * 0.4)));
      c.lerp(rockC, rocky);
      if (y < 1.2) c.lerp(sand, THREE.MathUtils.smoothstep(1.2, 0.5, y) * 0.8);
      col[v * 3] = c.r;
      col[v * 3 + 1] = c.g;
      col[v * 3 + 2] = c.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.computeBoundingSphere();
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    const mesh = new THREE.Mesh(g, m);
    mesh.name = "vibe-hill/terrain";
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    mesh.userData.alwaysDraw = true;
    group.add(mesh);
    disposables.push(g, m);
  }

  // ---- Streets: the cable street, the Crooked Street, the two plazas.
  const decal = new Kit();
  const ASPHALT = 0x3c3e43;
  const WALK = 0xbdb7aa;
  const KERB = 0xd9d3c6;
  const RAIL = 0xa3a9ae;
  const SLOT = 0x161616;
  const BRICK = 0x9e4636;
  const PAVE = 0xc9bfa9;
  const S = STREET;
  const xa = HILL.xEdge + 0.5;
  const xb = HILL.xCliff + 1;
  decal.add(ribbonX(xa, xb, S.z - S.road, S.z + S.road, 0.05), ASPHALT);
  for (const side of [-1, 1]) {
    const zk = S.z + side * S.road;
    const zw = S.z + side * (S.road + S.walk);
    decal.add(ribbonX(xa, xb, Math.min(zk, zw), Math.max(zk, zw), 0.17), WALK);
    decal.add(ribbonX(xa, xb, Math.min(zk, zk + side * 0.25), Math.max(zk, zk + side * 0.25), 0.2), KERB);
  }
  // Rails and the cable slot, both tracks, downtown to summit.
  for (const tz of S.tracks) {
    for (const r of [-S.gauge / 2, S.gauge / 2]) decal.add(ribbonX(LINE.x0 + 4, LINE.x1 - 4, tz + r - 0.04, tz + r + 0.04, 0.09, 0.5), RAIL);
    decal.add(ribbonX(LINE.x0 + 4, LINE.x1 - 4, tz - 0.025, tz + 0.025, 0.08, 0.5), SLOT);
  }
  // Turntables: a wooden disc with a steel ring at each end of each track.
  for (const tz of S.tracks)
    for (const tx of [LINE.x0, LINE.x1]) {
      const y = profileAt(tx);
      const ring = new THREE.CylinderGeometry(4.5, 4.5, 0.12, 28);
      ring.translate(tx, y + 0.06, tz);
      decal.add(ring, 0x6f675c);
      const disc = new THREE.CylinderGeometry(4.2, 4.2, 0.16, 28);
      disc.translate(tx, y + 0.08, tz);
      decal.add(disc, 0x8a5a36);
      for (const r of [-S.gauge / 2, S.gauge / 2]) decal.box(tx - 4.1, y + 0.16, tz + r - 0.04, tx + 4.1, y + 0.2, tz + r + 0.04, RAIL);
    }
  // Zebra crossing where the street meets the beach.
  for (let i = 0; i < 6; i++) {
    const z = S.z - S.road + 0.9 + i * 1.8;
    decal.add(ribbonX(HILL.xEdge - 2, HILL.xEdge - 5.5, z, z + 0.9, 0.07), 0xeeeeee);
  }
  // The summit plaza.
  decal.add(ribbonX(HILL.xBrow - 4, HILL.xCliff + 0.5, 88, 158, 0.04, 2), PAVE);
  // The Crooked Street: bricks, kerbs, and a stair path down its south side.
  decal.add(ribbonPath(-CROOKED.half, CROOKED.half, 0.07), BRICK);
  decal.add(ribbonPath(CROOKED.half, CROOKED.half + 0.35, 0.16), KERB);
  decal.add(ribbonPath(-CROOKED.half - 0.35, -CROOKED.half, 0.16), KERB);
  decal.add(ribbonX(HILL.xEdge + 0.5, HILL.xBrow, 86.2, 88.4, 0.15, 0.6), WALK);
  // Start line and finish line across the bricks.
  decal.add(ribbonX(DASH.startX + 0.3, DASH.startX - 0.3, CROOKED.z - CROOKED.half, CROOKED.z + CROOKED.half, 0.1), 0xffffff);
  decal.add(ribbonX(DASH.finishX + 0.3, DASH.finishX - 0.3, CROOKED.z - CROOKED.half, CROOKED.z + CROOKED.half, 0.1), 0xffffff);
  const decalMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const decalMesh = new THREE.Mesh(decal.build(), decalMat);
  decalMesh.name = "vibe-hill/streets";
  decalMesh.receiveShadow = true;
  decalMesh.userData.alwaysDraw = true;
  group.add(decalMesh);
  disposables.push(decalMesh.geometry, decalMat);

  // ---- Houses: the Painted Ladies, both sides of the cable street.
  const paint = new Kit();
  const darkWin = new Kit();
  const litWin = new Kit();
  for (const h of HOUSES) buildHouse(h, paint, darkWin, litWin, boxes);

  // ---- Scenery: lamps, trees, the booth, railings, gates, benches.
  const globes = new Kit();
  const POST = 0x2d3a32;
  for (let x = -196; x > HILL.xBrow; x -= 14) {
    for (const side of [-1, 1]) {
      const z = S.z + side * (S.road + 0.6);
      const y = hillGround(x, z) + 0.15;
      paint.post(x, z, y, y + 4.3, 0.08, POST, 6);
      paint.post(x, z, y, y + 0.5, 0.16, POST, 6);
      const gl = new THREE.SphereGeometry(0.26, 10, 8);
      gl.translate(x, y + 4.5, z);
      globes.add(gl, 0xffffff);
    }
  }
  // Lamps down the Crooked Street's stair path.
  for (let x = -214; x > HILL.xBrow; x -= 16) {
    const z = 87.2;
    const y = hillGround(x, z) + 0.15;
    paint.post(x, z, y, y + 3.6, 0.07, POST, 6);
    const gl = new THREE.SphereGeometry(0.22, 10, 8);
    gl.translate(x, y + 3.8, z);
    globes.add(gl, 0xffffff);
  }
  // Cypresses on the summit and behind the houses.
  {
    let seed = 99;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const spots: Array<[number, number]> = [];
    for (let i = 0; i < 9; i++) spots.push([-299 - rnd() * 16, 160 + rnd() * 8]);
    for (let i = 0; i < 7; i++) spots.push([-300 - rnd() * 15, 82 + rnd() * 4]);
    for (let i = 0; i < (low ? 6 : 14); i++) spots.push([-212 - rnd() * 78, 165 + rnd() * 6]);
    for (let i = 0; i < (low ? 4 : 10); i++) spots.push([-212 - rnd() * 78, 114 + rnd() * 2]);
    for (const [x, z] of spots) {
      const y = hillGround(x, z);
      const hgt = 5 + rnd() * 4;
      paint.post(x, z, y - 0.3, y + 1.2, 0.18, 0x5b4632, 5);
      const cone = new THREE.ConeGeometry(1.1 + rnd() * 0.5, hgt, 7);
      cone.translate(x, y + 1 + hgt / 2, z);
      paint.add(cone, rnd() < 0.5 ? 0x2f5a35 : 0x3b6a3c);
    }
  }
  // The summit railing along the cliff edge, and benches facing the bay.
  {
    const x = HILL.xCliff - 0.5;
    const y = HILL.topY;
    for (let z = 90; z <= 158; z += 2.5) paint.post(x, z, y, y + 1.05, 0.05, 0x2b2b2b, 5);
    paint.box(x - 0.06, y + 1.0, 90, x + 0.06, y + 1.1, 158, 0x2b2b2b);
    paint.box(x - 0.04, y + 0.55, 90, x + 0.04, y + 0.6, 158, 0x2b2b2b);
    for (const z of [96, 104, 120, 152]) {
      paint.box(x + 2.2, y + 0.42, z - 1, x + 2.7, y + 0.5, z + 1, 0x8a5a36);
      paint.box(x + 2.65, y + 0.5, z - 1, x + 2.75, y + 1.0, z + 1, 0x8a5a36);
      paint.box(x + 2.3, y, z - 0.9, x + 2.6, y + 0.42, z - 0.8, 0x2b2b2b);
      paint.box(x + 2.3, y, z + 0.8, x + 2.6, y + 0.42, z + 0.9, 0x2b2b2b);
    }
    // A coin telescope.
    paint.post(x + 1.2, 112, y, y + 1.1, 0.07, 0x3b5a4a, 6);
    const scope = new THREE.CylinderGeometry(0.14, 0.2, 0.7, 8);
    scope.rotateZ(Math.PI / 2);
    scope.translate(x + 1.1, y + 1.25, 112);
    paint.add(scope, 0x3b5a4a);
  }
  // The ticket booth at the bottom and its twin at the top.
  for (const [bx, bz] of [[FOOT_BOOTH_X, S.z - S.road - S.walk + 1.2], [LINE.x1 - 2, S.z - S.road - S.walk + 1.2]] as const) {
    const y = Math.max(profileAt(bx), hillGround(bx, bz)) + 0.17;
    paint.box(bx - 1.3, y, bz - 1, bx + 1.3, y + 2.5, bz + 1, 0x1f4d3a);
    paint.box(bx - 1.5, y + 2.5, bz - 1.2, bx + 1.5, y + 2.75, bz + 1.2, 0xd8a845);
    darkWin.box(bx - 0.9, y + 1.1, bz + 1, bx + 0.9, y + 2.1, bz + 1.04, 0xffffff);
    boxes.push({ minX: bx - 1.3, maxX: bx + 1.3, minZ: bz - 1, maxZ: bz + 1, base: y - 1, height: y + 2.75 });
  }
  // Gate posts over the Dash's start and finish lines.
  const gatePosts = (gx: number) => {
    for (const s of [-1, 1]) {
      const z = CROOKED.z + s * (CROOKED.half + 0.6);
      const y = hillGround(gx, z) + 0.1;
      paint.post(gx, z, y, y + 4.6, 0.12, 0x7c1c2a, 8);
    }
  };
  gatePosts(DASH.startX);
  gatePosts(DASH.finishX);

  // ---- The Vibe Lookout: a white fluted tower on the summit plaza, with an
  // open deck and a glass lantern, tall enough to stand over the houses from
  // downtown.
  const glow = new Kit();
  // The downtown stop's gantry (its boards go up with the other signs).
  for (const gz of [S.z - CITY_STREET_HALF + 0.4, S.z + CITY_STREET_HALF - 0.4]) paint.post(GANTRY_X, gz, 0.02, 5.6, 0.14, 0x1f4d3a, 8);
  paint.box(GANTRY_X - 0.18, 5.3, S.z - CITY_STREET_HALF + 0.3, GANTRY_X + 0.18, 5.6, S.z + CITY_STREET_HALF - 0.3, 0x1f4d3a);
  {
    const L = LOOKOUT;
    const y0 = HILL.topY;
    const shaft = new THREE.CylinderGeometry(L.r * 0.78, L.r, L.h * 0.82, 16);
    shaft.translate(L.x, y0 + (L.h * 0.82) / 2, L.z);
    paint.add(shaft, 0xf1ece0);
    // Flutes: thin pale ribs up the shaft.
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2 + Math.PI / 16;
      const rr = L.r * 0.9;
      paint.post(L.x + Math.cos(a) * rr, L.z + Math.sin(a) * rr, y0 + 0.6, y0 + L.h * 0.8, 0.12, 0xfaf7ef, 5);
    }
    // Plinth with a door facing the plaza (east).
    paint.box(L.x - L.r - 0.6, y0 - 0.4, L.z - L.r - 0.6, L.x + L.r + 0.6, y0 + 1.1, L.z + L.r + 0.6, 0xd8cfbd);
    paint.box(L.x + L.r * 0.82, y0 + 1.1, L.z - 0.8, L.x + L.r * 0.95, y0 + 3.4, L.z + 0.8, 0x5a3b24);
    // The deck: a wider ring with a parapet of posts.
    const yd = y0 + L.h * 0.82;
    const deck = new THREE.CylinderGeometry(L.r + 1.1, L.r * 0.8, 0.7, 20);
    deck.translate(L.x, yd + 0.35, L.z);
    paint.add(deck, 0xe7e0d0);
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      paint.post(L.x + Math.cos(a) * (L.r + 0.9), L.z + Math.sin(a) * (L.r + 0.9), yd + 0.7, yd + 1.8, 0.07, 0xf1ece0, 5);
    }
    const rail = new THREE.TorusGeometry(L.r + 0.9, 0.09, 6, 32);
    rail.rotateX(Math.PI / 2);
    rail.translate(L.x, yd + 1.85, L.z);
    paint.add(rail, 0xf1ece0);
    // The lantern: glass that glows at night, a copper cap and a spire.
    const lantern = new THREE.CylinderGeometry(L.r * 0.55, L.r * 0.6, 3.2, 12, 1, true);
    lantern.translate(L.x, yd + 0.7 + 1.6, L.z);
    glow.add(lantern, 0xffffff);
    const cap = new THREE.ConeGeometry(L.r * 0.75, 2.4, 12);
    cap.translate(L.x, yd + 0.7 + 3.2 + 1.2, L.z);
    paint.add(cap, 0x4f8f7a);
    paint.post(L.x, L.z, yd + 6.2, yd + 8.6, 0.08, 0x2b2b2b, 6);
    boxes.push({ minX: L.x - L.r - 0.6, maxX: L.x + L.r + 0.6, minZ: L.z - L.r - 0.6, maxZ: L.z + L.r + 0.6, base: y0 - 1, height: yd + 0.7 });
  }

  // ---- VIBE CITY in big white letters on the north face, stepping up the
  // slope, each standing on two legs. A 5 x 7 block font.
  {
    const FONT: Record<string, string[]> = {
      V: ["10001", "10001", "10001", "10001", "01010", "01010", "00100"],
      I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
      B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
      E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
      C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
      T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
      Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
    };
    const H = HILL_LETTERS;
    const c = H.cell;
    const depth = 0.45;
    [...H.text].forEach((ch, k) => {
      const rows = FONT[ch];
      if (!rows) return;
      // Reading left to right from the north: each letter's left edge is its east edge.
      const xL = H.xStart - k * H.pitch;
      const xR = xL - 5 * c;
      let gMax = -Infinity;
      let gMin = Infinity;
      for (let x = xR; x <= xL; x += 0.5) {
        for (const z of [H.z - 0.5, H.z + 0.5]) {
          const g = hillGround(x, z);
          gMax = Math.max(gMax, g);
          gMin = Math.min(gMin, g);
        }
      }
      const base = gMax + 1.2;
      rows.forEach((row, r) => {
        for (let col = 0; col < 5; col++) {
          if (row[col] !== "1") continue;
          const x0 = xL - col * c;
          const y = base + (6 - r) * c;
          glow.box(x0 - c, y, H.z - depth / 2, x0, y + c, H.z + depth / 2, 0xffffff);
        }
      });
      for (const lx of [xL - c * 1.1, xR + c * 1.1]) paint.box(lx - 0.12, gMin - 0.6, H.z + depth / 2, lx + 0.12, base + 2.5, H.z + depth / 2 + 0.24, 0x8a8f94);
    });
  }
  const glowMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: 0xfff1d6, emissiveIntensity: 0.05, side: THREE.DoubleSide });
  const glowMesh = new THREE.Mesh(glow.build(), glowMat);
  glowMesh.name = "vibe-hill/letters";
  glowMesh.castShadow = true;
  glowMesh.userData.alwaysDraw = true;
  group.add(glowMesh);
  disposables.push(glowMesh.geometry, glowMat);

  const houseMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
  const houseMesh = new THREE.Mesh(paint.build(), houseMat);
  houseMesh.name = "vibe-hill/houses";
  houseMesh.castShadow = true;
  houseMesh.receiveShadow = true;
  group.add(houseMesh);
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x33414c, roughness: 0.2, metalness: 0.4 });
  const litMat = new THREE.MeshStandardMaterial({ color: 0x33414c, roughness: 0.2, metalness: 0.4, emissive: 0xffc677, emissiveIntensity: 0 });
  const darkMesh = new THREE.Mesh(darkWin.build(), darkMat);
  const litMesh = new THREE.Mesh(litWin.build(), litMat);
  group.add(darkMesh, litMesh);
  const globeMat = new THREE.MeshStandardMaterial({ color: 0xfff4dc, emissive: 0xffd9a0, emissiveIntensity: 0.1, roughness: 0.4 });
  const globeMesh = new THREE.Mesh(globes.build(), globeMat);
  group.add(globeMesh);
  disposables.push(houseMesh.geometry, houseMat, darkMesh.geometry, litMesh.geometry, darkMat, litMat, globeMesh.geometry, globeMat);

  // ---- Flower beds between the hairpins: hedges and blooms, instanced.
  {
    const hedges: Array<{ x: number; z: number; y: number; s: number }> = [];
    let seed = 4242;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const step = low ? 2.1 : 1.45;
    for (let x = CROOKED.xTop - 1; x <= CROOKED.xBot + 1; x += step)
      for (let z = CROOKED.z - CROOKED.swing - 2.2; z <= CROOKED.z + CROOKED.swing + 2.2; z += step) {
        const jx = x + (rnd() - 0.5) * 0.5;
        const jz = z + (rnd() - 0.5) * 0.5;
        if (crookedNearest(jx, jz).d < CROOKED.half + 0.75) continue;
        hedges.push({ x: jx, z: jz, y: hillGround(jx, jz), s: 0.8 + rnd() * 0.45 });
      }
    const hedgeGeo = new THREE.IcosahedronGeometry(0.85, 1);
    hedgeGeo.scale(1, 0.62, 1);
    const hedgeMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
    const hedgeMesh = new THREE.InstancedMesh(hedgeGeo, hedgeMat, hedges.length);
    const flowerGeo = new THREE.IcosahedronGeometry(0.17, 0);
    const flowerMat = new THREE.MeshStandardMaterial({ roughness: 0.6 });
    const perHedge = low ? 1 : 3;
    const flowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, hedges.length * perHedge);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    const p = new THREE.Vector3();
    const c = new THREE.Color();
    const BLOOMS = [0xff5fa2, 0xe8364f, 0xc04fd9, 0xfff3f6, 0xff9a3d, 0xff7ac8];
    let f = 0;
    hedges.forEach((h, i) => {
      p.set(h.x, h.y + 0.25 * h.s, h.z);
      sc.setScalar(h.s);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * Math.PI);
      m.compose(p, q, sc);
      hedgeMesh.setMatrixAt(i, m);
      hedgeMesh.setColorAt(i, c.setHex(rnd() < 0.5 ? 0x2f6b34 : 0x3d7d3b));
      for (let j = 0; j < perHedge; j++) {
        const a = rnd() * Math.PI * 2;
        const r = rnd() * 0.55 * h.s;
        p.set(h.x + Math.cos(a) * r, h.y + 0.25 * h.s + 0.45 * h.s, h.z + Math.sin(a) * r);
        sc.setScalar(0.8 + rnd() * 0.6);
        m.compose(p, q, sc);
        flowerMesh.setMatrixAt(f, m);
        flowerMesh.setColorAt(f, c.setHex(BLOOMS[Math.floor(rnd() * BLOOMS.length)]));
        f++;
      }
    });
    flowerMesh.count = f;
    hedgeMesh.instanceMatrix.needsUpdate = true;
    flowerMesh.instanceMatrix.needsUpdate = true;
    // Instanced: the bounding sphere must cover the instances, or the whole
    // bed culls when the origin is off screen.
    hedgeMesh.computeBoundingSphere();
    flowerMesh.computeBoundingSphere();
    hedgeMesh.castShadow = true;
    hedgeMesh.receiveShadow = true;
    group.add(hedgeMesh, flowerMesh);
    disposables.push(hedgeGeo, hedgeMat, flowerGeo, flowerMat);
  }

  // ---- Signs.
  const signTex = signAtlas();
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.6, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.05, side: THREE.DoubleSide });
  disposables.push(signTex, signMat);
  const signs: THREE.Mesh[] = [];
  const addSign = (row: number, w: number, h: number, x: number, y: number, z: number, yaw: number) => {
    const s = signBoard(row, w, h, signTex, signMat);
    s.position.set(x, y, z);
    s.rotation.y = yaw;
    group.add(s);
    signs.push(s);
  };
  {
    // Over the booth at the foot of the hill, facing the city.
    const bz = S.z - S.road - S.walk + 1.2;
    addSign(0, 4.4, 0.55, FOOT_BOOTH_X, profileAt(FOOT_BOOTH_X) + 3.35, bz, Math.PI / 2);
    // Downtown: a gantry over both tracks just west of the turntable, so the
    // stop reads from up the street. Posts in the gutters, clear of traffic.
    const gx = GANTRY_X;
    addSign(0, 6.4, 0.8, gx + 0.2, 4.75, S.z, Math.PI / 2);
    addSign(0, 6.4, 0.8, gx - 0.2, 4.75, S.z, -Math.PI / 2);
    addSign(1, 4.4, 0.55, LINE.x1 - 2, HILL.topY + 3.35, bz, Math.PI / 2);
    // Banners over the Dash's start and finish.
    const ys = hillGround(DASH.startX, CROOKED.z) + 4.2;
    addSign(2, CROOKED.half * 2 + 1.4, 0.75, DASH.startX, ys, CROOKED.z, Math.PI / 2);
    const yf = hillGround(DASH.finishX, CROOKED.z) + 4.2;
    addSign(3, CROOKED.half * 2 + 1.4, 0.75, DASH.finishX, yf, CROOKED.z, -Math.PI / 2);
  }

  // ---- The cars.
  const models: CableCarModel[] = [0, 1].map((i) => buildCableCarModel(i + 1, { lowDetail: low }));
  for (const md of models) group.add(md.group);
  disposables.push(...models);

  // ---- The bell (all synthesised).
  let ac: AudioContext | null = null;
  let bellGain: GainNode | null = null;
  let muted = false;
  const ensureAudio = () => {
    if (ac) return ac;
    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ac = new AC();
      bellGain = ac.createGain();
      bellGain.gain.value = 0.5;
      bellGain.connect(ac.destination);
    } catch {
      ac = null;
    }
    return ac;
  };
  /** One strike: a few inharmonic partials, a hard attack, a long ring. */
  const strike = (t: number, vol: number) => {
    if (!ac || !bellGain) return;
    for (const [ratio, amp, decay] of [[1, 1, 1.4], [2.76, 0.45, 0.8], [5.4, 0.25, 0.4], [8.93, 0.12, 0.25]] as const) {
      const o = ac.createOscillator();
      o.type = "sine";
      o.frequency.value = 1180 * ratio;
      const g = ac.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol * amp * 0.22, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
      o.connect(g);
      g.connect(bellGain);
      o.start(t);
      o.stop(t + decay + 0.05);
    }
  };
  /** Ding ding, at a loudness for how far away it is. */
  const ding = (vol: number, times = 2) => {
    if (muted || vol <= 0.02) return;
    const c = ensureAudio();
    if (!c) return;
    void c.resume();
    const t = c.currentTime + 0.02;
    for (let i = 0; i < times; i++) strike(t + i * 0.24, vol * (i ? 0.85 : 1));
  };

  // ---- State.
  let offset = 0;
  let frozen: number | null = null;
  const now = () => frozen ?? Date.now() / 1000 + offset;
  let states = [carAt(now(), 0), carAt(now(), 1)];
  const lastAt: Array<CarState["at"]> = states.map((s) => s.at);
  let night = 0;
  const events: CableCarEvent[] = [];

  let aboard = -1;
  const local = new THREE.Vector2();
  const lastWorld = new THREE.Vector3();
  const out = new THREE.Vector3();
  const toWorld = (lx: number, lz: number, s: CarState, into: THREE.Vector3) => {
    const c = Math.cos(s.yaw);
    const sn = Math.sin(s.yaw);
    const x = s.x + lx * c + lz * sn;
    const z = s.z - lx * sn + lz * c;
    return into.set(x, profileAt(x) + CAR.deckY + 0.02, z);
  };
  const clampDeck = () => {
    const d = CAR.deck;
    local.x = Math.max(d.x0, Math.min(d.x1, local.x));
    local.y = Math.max(d.z0, Math.min(d.z1, local.y));
  };
  const distTo = (p: THREE.Vector3, s: CarState) => Math.hypot(p.x - s.x, p.z - s.z);
  const nearestCar = (p: THREE.Vector3) => {
    const d0 = distTo(p, states[0]);
    const d1 = distTo(p, states[1]);
    return d0 <= d1 ? { i: 0, d: d0 } : { i: 1, d: d1 };
  };
  const onHill = (p: THREE.Vector3, pad = 0) =>
    p.x < HILL_BOUNDS.maxX + 12 + pad && p.x > HILL_BOUNDS.minX - pad && p.z > HILL_BOUNDS.minZ - pad && p.z < HILL_BOUNDS.maxZ + pad && p.y < 80;

  // ---- The Dash.
  type Dash = { phase: DashUi["phase"]; t: number; next: number; penalties: number; off: number; offRoad: boolean; msg: string | null; pay: number; until: number; best: number | null; time: number };
  let dash: Dash | null = null;
  let best: number | null = readJson<number | null>(BEST_KEY, null);
  const atGate = (p: THREE.Vector3) => Math.hypot(p.x - DASH_START.x, p.z - DASH_START.z) < 6 && Math.abs(p.y - HILL.topY) < 4;
  const startDash = () => {
    if (dash && (dash.phase === "count" || dash.phase === "run")) return false;
    dash = { phase: "count", t: 3, next: 0, penalties: 0, off: 0, offRoad: false, msg: null, pay: 0, until: 0, best, time: 0 };
    events.push({ type: "dash", phase: "start" });
    return true;
  };
  const finishDash = (d: Dash) => {
    const time = d.t + d.penalties * DASH.penalty;
    // Faster than a kart flat out down the whole street: somebody warped.
    if (d.t < DASH.minTime) {
      failDash(d, "That was impossibly fast. Run it again, no shortcuts.");
      return;
    }
    const record = best === null || time < best;
    if (record) {
      best = time;
      writeJson(BEST_KEY, time);
    }
    const day = new Date().toISOString().slice(0, 10);
    const paid = readJson<{ d: string; n: number }>(PAID_KEY, { d: day, n: 0 });
    const already = paid.d === day ? paid.n : 0;
    const pay = dashPayToday(dashPay(time, record), already);
    if (pay) writeJson(PAID_KEY, { d: day, n: already + pay });
    d.phase = "done";
    d.time = time;
    d.pay = pay;
    d.best = best;
    d.msg = record ? "New record!" : null;
    d.until = performance.now() + 7000;
    events.push({ type: "dashDone", time, record, best: best ?? time, pay, penalties: d.penalties });
  };
  const failDash = (d: Dash, reason: string) => {
    d.phase = "fail";
    d.msg = reason;
    d.until = performance.now() + 5000;
    events.push({ type: "dashFail", reason });
  };
  const stepDash = (dt: number, p: THREE.Vector3) => {
    if (!dash) return;
    const d = dash;
    if (d.phase === "done" || d.phase === "fail") {
      if (performance.now() > d.until) dash = null;
      return;
    }
    if (d.phase === "count") {
      d.t -= dt;
      if (d.t <= 0) {
        d.phase = "run";
        d.t = 0;
        events.push({ type: "dash", phase: "go" });
      }
      return;
    }
    d.t += dt;
    const near = crookedNearest(p.x, p.z);
    // Wandered off or gave up.
    if (near.d > 22 || d.t > DASH.giveUp || p.y > hillGround(p.x, p.z) + 12) {
      failDash(d, near.d > 22 ? "You left the Crooked Street." : "Out of time.");
      return;
    }
    const off = near.d > DASH.offRoad;
    if (off) {
      d.off += dt;
      if (d.off > DASH.offGrace && !d.offRoad) {
        d.offRoad = true;
        d.penalties++;
        events.push({ type: "dash", phase: "off" });
      }
    } else {
      d.off = 0;
      d.offRoad = false;
    }
    const cp = CHECKPOINTS[d.next];
    if (cp && Math.hypot(p.x - cp.x, p.z - cp.z) < DASH.checkR) {
      d.next++;
      events.push({ type: "dash", phase: "check" });
    }
    if (p.x > DASH.finishX) {
      if (d.next >= CHECKPOINTS.length) finishDash(d);
      else failDash(d, `Missed ${CHECKPOINTS.length - d.next} hairpin${CHECKPOINTS.length - d.next > 1 ? "s" : ""}. Every bend counts.`);
    }
  };

  const api: VibeHill = {
    group,
    boxes,
    heightAt: hillHeightAt,
    update(dt, player, o) {
      muted = o.muted;
      night += ((o.night ? 1 : 0) - night) * Math.min(1, dt * NIGHT_EASE);
      const t = now();
      states = [carAt(t, 0), carAt(t, 1)];
      const nearHill = onHill(player, 60);
      for (let i = 0; i < 2; i++) {
        const s = states[i];
        const md = models[i];
        md.group.position.set(s.x, s.y, s.z);
        md.group.rotation.y = s.yaw;
        // Nose up on the climb: a positive pitch tips local +z up.
        md.body.rotation.x = -s.pitch;
        md.setNight(night);
        // Arrivals and departures: a bell either way.
        if (s.at !== lastAt[i]) {
          const riding = aboard === i;
          const vol = riding ? 1 : Math.max(0, 1 - distTo(player, s) / 70);
          if (s.at) events.push({ type: "arrive", where: s.at, riding });
          else events.push({ type: "depart", riding });
          if (nearHill || vol > 0) ding(vol, s.at ? 1 : 2);
          lastAt[i] = s.at;
        }
      }
      litMat.emissiveIntensity = 0.95 * night;
      globeMat.emissiveIntensity = 0.1 + 1.6 * night;
      signMat.emissiveIntensity = 0.05 + 0.5 * night;
      glowMat.emissiveIntensity = 0.05 + 0.85 * night;

      stepDash(dt, o.racer ?? player);

      if (aboard < 0) return null;
      const s = states[aboard];
      const dx = player.x - lastWorld.x;
      const dz = player.z - lastWorld.z;
      if (o.busy || Math.hypot(dx, dz) > 4 || Math.abs(player.y - lastWorld.y) > 6) {
        aboard = -1;
        events.push({ type: "leave" });
        return null;
      }
      const c = Math.cos(s.yaw);
      const sn = Math.sin(s.yaw);
      // How far you walked this frame, turned into the car's frame. (The car
      // turned under you on the turntable too: `toWorld` uses its new yaw.)
      local.x += dx * c - dz * sn;
      local.y += dx * sn + dz * c;
      const deckY = profileAt(lastWorld.x) + CAR.deckY + 0.02;
      const airborne = player.y > deckY + 0.06;
      const d = CAR.deck;
      const over = local.x < d.x0 - 0.45 || local.x > d.x1 + 0.45 || local.y < d.z0 - 0.45 || local.y > d.z1 + 0.45;
      if (airborne && (over || player.y > deckY + 3.5)) {
        aboard = -1;
        toWorld(local.x, local.y, s, out);
        out.y = player.y;
        events.push({ type: "leave" });
        return { pos: out, grounded: false };
      }
      clampDeck();
      toWorld(local.x, local.y, s, out);
      if (airborne) out.y = player.y;
      lastWorld.copy(out);
      return { pos: out, grounded: !airborne };
    },
    act(player) {
      if (aboard >= 0) return !!api.leave();
      if (atGate(player) && (!dash || dash.phase === "done" || dash.phase === "fail")) return startDash();
      return !!api.board(player);
    },
    board(player, force = false) {
      let i: number;
      if (force) {
        // The car standing at (or next to leave) the beach.
        const a = states[0].at === "bottom" ? 0 : states[1].at === "bottom" ? 1 : nearestCar(player).i;
        i = a;
      } else {
        const n = nearestCar(player);
        if (n.d > BOARD_RADIUS || Math.abs(player.y - states[n.i].y) > 4) return null;
        i = n.i;
      }
      const s = states[i];
      // On a running board if there is room: it is the best seat on a cable car.
      const side = Math.random() < 0.5 ? -1 : 1;
      local.set(side * 1.38, (Math.random() < 0.5 ? -1 : 1) * (2.4 + Math.random() * 1.2));
      clampDeck();
      toWorld(local.x, local.y, s, out);
      lastWorld.copy(out);
      aboard = i;
      events.push({ type: "board", car: i + 1 });
      ding(1, 2);
      return out.clone();
    },
    leave() {
      if (aboard < 0) return null;
      const s = states[aboard];
      aboard = -1;
      events.push({ type: "leave" });
      // Off onto the nearer pavement (downtown the street is narrower: step
      // off beside the car, inside the kerb).
      const off = s.x > HILL.xEdge ? CITY_STREET_HALF - 1 : STREET.road + 1.4;
      const z = s.z > STREET.z ? STREET.z + off : STREET.z - off;
      const x = s.x;
      return new THREE.Vector3(x, hillGround(x, z) + 0.4, z);
    },
    riding: () => aboard >= 0,
    yaw: () => (aboard >= 0 ? states[aboard].yaw : 0),
    side: () => (local.x >= 0 ? 1 : -1),
    bell() {
      ding(1, 2);
    },
    ride: () => (aboard >= 0 ? `cable:${aboard}:${local.x.toFixed(2)},${local.y.toFixed(2)}` : null),
    rideAt(ride) {
      if (!ride.startsWith("cable:")) return null;
      const [ci, rest] = ride.slice(6).split(":");
      const i = Number(ci);
      if (i !== 0 && i !== 1 || !rest) return null;
      const [a, b] = rest.split(",").map(Number);
      if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
      const d = CAR.deck;
      const p = toWorld(Math.max(d.x0, Math.min(d.x1, a)), Math.max(d.z0, Math.min(d.z1, b)), states[i], new THREE.Vector3());
      return { x: p.x, y: p.y, z: p.z };
    },
    ui(player) {
      const n = nearestCar(player);
      const s = aboard >= 0 ? states[aboard] : states[n.i];
      const canBoard = aboard < 0 && n.d < BOARD_RADIUS && Math.abs(player.y - states[n.i].y) < 4 ? n.i + 1 : null;
      const dUi: DashUi | null = dash
        ? {
            phase: dash.phase,
            time: dash.phase === "count" ? Math.ceil(dash.t) : dash.phase === "run" ? dash.t + dash.penalties * DASH.penalty : dash.time,
            passed: dash.next,
            total: CHECKPOINTS.length,
            penalties: dash.penalties,
            offRoad: dash.offRoad,
            best: dash.best ?? best,
            msg: dash.msg,
            pay: dash.pay,
          }
        : null;
      return {
        canBoard,
        riding: aboard >= 0 ? aboard + 1 : null,
        at: s.at,
        up: s.up,
        secs: Math.ceil(s.secs),
        canDash: aboard < 0 && atGate(player) && (!dash || dash.phase === "done" || dash.phase === "fail"),
        dash: dUi,
        near: onHill(player, 25) || n.d < 30,
      };
    },
    events() {
      return events.splice(0, events.length);
    },
    contains: (p) => onHill(p),
    cars: () => states,
    seek(s) {
      offset += s;
      if (frozen !== null) frozen += s;
    },
    freeze(on) {
      frozen = on ? now() : null;
    },
    startDash,
    dashPath: () =>
      [...CHECKPOINTS, { x: DASH.finishX + 3, z: CROOKED.z }].map((p) => ({ x: p.x, y: hillGround(p.x, p.z) + 0.4, z: p.z })),
    dispose() {
      for (const d of disposables) d.dispose();
      for (const s of signs) s.geometry.dispose();
      void ac?.close();
      ac = null;
    },
  };
  return api;
}
