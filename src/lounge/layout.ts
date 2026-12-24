/**
 * The Owner's Lounge in numbers, and the rules for walking it. Pure: no three,
 * no DOM. Metres, y up. +x is the back wall with the door, -x the glass and the
 * sea, -z the bar, +z the painting. scripts/lounge/build.py builds the same
 * room in Blender, whose axes are (x, -z, y).
 */
export const ROOM = { x0: -6, x1: 6, z0: -4.5, z1: 4.5, h: 3.1 } as const;
export const EYE = 1.62;
export const BODY = 0.24;
export const WALK = 1.55;
export const START = { x: 5.4, z: -3.5, yaw: -0.36, pitch: -0.03 };

/** Things you walk round: boxes [x0, z0, x1, z1], or round ones with r. */
export type Solid = { box: [number, number, number, number] } | { x: number; z: number; r: number };
export const SOLIDS: Solid[] = [
  { box: [-2.4, -3.1, 2.0, -1.9] },             // the bar, and the gap behind its stools
  { box: [-2.8, -4.5, 2.5, -4.0] },             // the back bar
  { x: 2.62, z: 0.02, r: 0.5 }, { x: 2.62, z: 0.95, r: 0.52 }, { x: 2.62, z: 1.85, r: 0.5 },   // the sofa
  { x: -1.02, z: 1.9, r: 0.43 }, { x: -1.07, z: 0.03, r: 0.43 },   // the two chairs
  { x: 0.55, z: 0.95, r: 0.6 }, { x: 0.62, z: 0.1, r: 0.2 },       // the tables
  { x: -3.55, z: 2.35, r: 0.8 }, { x: -3.0, z: 2.6, r: 0.8 }, { x: -2.35, z: 2.75, r: 0.35 },   // the piano and its bench
  { box: [5.62, -2.4, 6, 2.4] },                // books
  { box: [0.55, 4.05, 2.65, 4.5] },             // the console
  { x: 3.35, z: 2.95, r: 0.2 }, { x: -4.95, z: -1.75, r: 0.36 }, { x: 4.75, z: -2.9, r: 0.42 }, { box: [5.0, 3.6, 7, 5.5] }, { x: 4.75, z: 0.2, r: 0.4 },
  { x: -1.75, z: -1.8, r: 0.2 }, { x: -0.75, z: -1.8, r: 0.2 }, { x: 0.25, z: -1.8, r: 0.2 }, { x: 1.25, z: -1.8, r: 0.2 },   // stools
];

/** Slides a body out of whatever it walked into. */
export function settleAt(x: number, z: number): { x: number; z: number } {
  for (let pass = 0; pass < 4; pass++) {
    for (const s of SOLIDS) {
      if ("r" in s) {
        const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz), m = s.r + BODY;
        if (d < m) { const k = d > 1e-4 ? m / d : 0; if (k) { x = s.x + dx * k; z = s.z + dz * k; } else x = s.x + m; }
      } else {
        const [a, b, c, d] = s.box; const l = x - (a - BODY), r = c + BODY - x, t = z - (b - BODY), o = d + BODY - z;
        if (l > 0 && r > 0 && t > 0 && o > 0) { const m = Math.min(l, r, t, o); if (m === l) x -= l; else if (m === r) x += r; else if (m === t) z -= t; else z += o; }
      }
    }
    x = Math.max(ROOM.x0 + BODY + 0.12, Math.min(ROOM.x1 - BODY - 0.05, x)); z = Math.max(ROOM.z0 + BODY + 0.05, Math.min(ROOM.z1 - BODY - 0.05, z));
  }
  return { x, z };
}
export function clear(x: number, z: number, slack = 0): boolean {
  if (x < ROOM.x0 + BODY || x > ROOM.x1 - BODY || z < ROOM.z0 + BODY || z > ROOM.z1 - BODY) return false;
  return SOLIDS.every((s) => ("r" in s ? Math.hypot(x - s.x, z - s.z) > s.r + BODY - slack : !(x > s.box[0] - BODY + slack && x < s.box[2] + BODY - slack && z > s.box[1] - BODY + slack && z < s.box[3] + BODY - slack)));
}

/** Which way a yaw looks: 0 is out to sea, positive turns right, towards the bar. */
export const facing = (yaw: number) => ({ x: -Math.cos(yaw), z: -Math.sin(yaw) });
export const yawTo = (fx: number, fz: number, tx: number, tz: number) => Math.atan2(-(tz - fz), -(tx - fx));

export type SpotKind = "piano" | "bar" | "sit" | "read" | "door" | "lamp";
export interface Spot { id: string; kind: SpotKind; x: number; z: number; r: number; verb: string; look?: [number, number, number]; seat?: { x: number; y: number; z: number; yaw: number }; lines?: string[] }
export const SPOTS: Spot[] = [
  { id: "door", kind: "door", x: 5.6, z: -3.72, r: 0.95, verb: "Back out on deck", look: [6, 1.3, -3.72] },
  { id: "piano", kind: "piano", x: -2.0, z: 2.2, r: 1.05, verb: "Lift the lid and let it play", look: [-2.95, 0.9, 2.65] },
  { id: "bar", kind: "bar", x: -0.2, z: -1.75, r: 1.7, verb: "Order something cold", look: [-0.2, 1.1, -2.9] },
  { id: "sofa", kind: "sit", x: 1.95, z: 0.95, r: 0.95, verb: "Sink into the sofa", look: [2.6, 0.5, 0.95], seat: { x: 2.4, y: 1.12, z: 0.95, yaw: 0.0 } },
  { id: "chair", kind: "sit", x: -0.55, z: 0.75, r: 0.8, verb: "Take the armchair", look: [-1.07, 0.5, 0.05], seat: { x: -0.92, y: 1.1, z: 0.06, yaw: 2.65 } },
  { id: "globe", kind: "read", x: 4.1, z: -2.6, r: 0.9, verb: "Look at the globe", look: [4.75, 0.95, -2.9], lines: ["A small brass pin marks where the ship is tonight. It has been in the same place since the vote: 82 to 81, stay for the winter.", "Every coastline the ship has followed is worn a little paler, from fingers."] },
  { id: "telescope", kind: "read", x: -4.6, z: -1.1, r: 0.9, verb: "Look through the telescope", look: [-4.95, 1.3, -1.75], lines: ["Vibe City, forty times closer. Somebody on the pier is waving at nobody in particular.", "Nothing but water and light. You look for longer than you meant to."] },
  { id: "painting", kind: "read", x: 1.6, z: 3.5, r: 1.1, verb: "Look at the painting", look: [1.6, 1.7, 4.5], lines: ["The harbour at first light, painted from this window the winter the ship stayed.", "Up close it is only strokes. Three steps back, it is morning."] },
  { id: "chart", kind: "read", x: 5.0, z: 1.2, r: 1.0, verb: "Pull out a book", look: [6, 1.4, 1.2], lines: ["The Voyages of The World, volume nine. The last page is blank and a pencil is tucked into it.", "A tide table from 1987 with a pressed flower at the fourth of June."] },
];
/** What the bar sends over. Mocktails only aboard The World. */
export const BAR_LINES = [
  "A sparkling yuzu with a twist, compliments of the Purser.",
  "The house float: vanilla, cold brew, a gold leaf you are allowed to eat.",
  "Coconut water, served in the coconut, served on a silver tray.",
  "A Pemberton Special. He will not tell anybody what is in it. Tastes of summer.",
  "Hot cocoa with a marshmallow shaped like the ship. Biscuit gets the leftovers.",
];
export function nearSpot(x: number, z: number, yaw: number): Spot | null {
  const f = facing(yaw); let best: Spot | null = null, top = 0;
  for (const s of SPOTS) {
    const d = Math.hypot(x - s.x, z - s.z); if (d > s.r + 0.35) continue;
    const l = s.look ?? [s.x, 1, s.z]; const n = Math.hypot(l[0] - x, l[2] - z) || 1; const c = ((l[0] - x) * f.x + (l[2] - z) * f.z) / n;
    const v = c * 1.2 - d * 0.35 + 0.5; if (c > 0.35 && v > top) { top = v; best = s; }
  }
  return best;
}

/** Slow camera moves for "Take it in": eye and target from, eye and target to, lens. */
export interface Shot { a: [number, number, number]; at: [number, number, number]; b: [number, number, number]; bt: [number, number, number]; fov: number; s: number; blue?: number }
export const SHOTS: Shot[] = [
  { a: [5.0, 1.45, 2.75], at: [-2.6, 1.05, -0.3], b: [4.3, 1.4, 2.35], bt: [-2.8, 1.05, -0.4], fov: 46, s: 11 },
  { a: [1.75, 0.95, -0.2], at: [0.35, 0.42, 1.05], b: [1.45, 0.82, -0.45], bt: [0.4, 0.45, 1.0], fov: 36, s: 9 },
  { a: [-3.0, 1.5, 0.75], at: [0.6, 1.2, -3.6], b: [-2.2, 1.45, 0.2], bt: [0.8, 1.2, -3.6], fov: 44, s: 10 },
  { a: [-0.5, 1.45, 0.75], at: [-4.0, 0.95, 2.8], b: [-1.0, 1.3, 1.1], bt: [-3.9, 0.95, 2.8], fov: 42, s: 10 },
  { a: [-1.9, 1.15, -0.8], at: [0.2, 1.0, -2.9], b: [-1.2, 1.12, -0.7], bt: [0.6, 1.0, -2.9], fov: 36, s: 9 },
  { a: [-1.3, 1.6, -1.3], at: [-6, 1.35, 0.4], b: [-2.6, 1.6, -0.9], bt: [-7, 1.45, 0.5], fov: 50, s: 11 },
];

/** Where the pictures used for reflections were taken (scripts/lounge/bake.py), as x, y, z here. */
export const PROBES: [number, number, number][] = [[0.1, 1.3, 0.75], [-0.3, 1.45, -1.75], [-2.6, 1.45, 1.2]];
export const SUN = (() => { const az = Math.PI - (16 * Math.PI) / 180, el = (6 * Math.PI) / 180; return [Math.cos(el) * Math.cos(az), Math.sin(el), -Math.cos(el) * Math.sin(az)] as [number, number, number]; })();
export const SUN_E = [31.0, 18.2, 8.0] as const;

/** The evening: 0 is golden hour, 1 the blue hour. Weights are already exposed for the eye. */
export function mixFor(t: number, lamp: number): { golden: number; blue: number; lamps: number } {
  const g = Math.pow(1 - t, 1.6), b = t * t * (3 - 2 * t);
  return { golden: 0.2 * g, blue: 6.2 * b * t, lamps: lamp * (0.9 + 6.2 * b) };
}

/**
 * Where a guest may sit: the hips' place, the seat's top, which way they face
 * (as x, z) and where they stand to sit down. The middle of the sofa and the
 * near armchair are yours, so nobody is ever sitting on you.
 */
export interface GuestSeat { id: string; x: number; z: number; top: number; to: [number, number]; from: [number, number]; keys?: boolean }
export const GUEST_SEATS: GuestSeat[] = [
  { id: "sofa1", x: 2.5, z: 0.26, top: 0.47, to: [-1, 0.12], from: [1.75, 0.5] },
  { id: "sofa2", x: 2.5, z: 1.5, top: 0.47, to: [-1, -0.1], from: [1.7, 1.45] },
  { id: "tub", x: -1.0, z: 1.9, top: 0.43, to: [0.913, -0.408], from: [-0.25, 1.75] },
  { id: "stool1", x: -1.75, z: -1.8, top: 0.76, to: [0.12, -1], from: [-1.75, -1.2] },
  { id: "stool3", x: 0.25, z: -1.8, top: 0.76, to: [0.05, -1], from: [0.25, -1.2] },
  { id: "stool4", x: 1.25, z: -1.8, top: 0.76, to: [0.5, -1], from: [1.25, -1.2] },
  { id: "bench", x: -2.38, z: 2.6, top: 0.5, to: [-1, -0.04], from: [-1.8, 2.75], keys: true },
];

const CELL = 0.2, NX = Math.round((ROOM.x1 - ROOM.x0) / CELL), NZ = Math.round((ROOM.z1 - ROOM.z0) / CELL);
const cellOf = (x: number, z: number) => Math.max(0, Math.min(NX, Math.round((x - ROOM.x0) / CELL))) + Math.max(0, Math.min(NZ, Math.round((z - ROOM.z0) / CELL))) * (NX + 1);
const spotOf = (c: number) => ({ x: ROOM.x0 + (c % (NX + 1)) * CELL, z: ROOM.z0 + Math.floor(c / (NX + 1)) * CELL });
let walkable: Uint8Array | null = null;
/** The floor you can get to from the door, on a 20 cm grid. */
function floorGrid(): Uint8Array {
  if (walkable) return walkable; const g = new Uint8Array((NX + 1) * (NZ + 1)); const q = [cellOf(START.x, START.z)]; g[q[0]] = 1;
  while (q.length) { const c = q.pop()!; for (const n of around(c)) { const p = spotOf(n); if (!g[n] && clear(p.x, p.z)) { g[n] = 1; q.push(n); } } }
  return (walkable = g);
}
function around(c: number): number[] { const i = c % (NX + 1), j = Math.floor(c / (NX + 1)); const o: number[] = []; if (i > 0) o.push(c - 1); if (i < NX) o.push(c + 1); if (j > 0) o.push(c - NX - 1); if (j < NZ) o.push(c + NX + 1); return o; }
const nearestFloor = (x: number, z: number): number => { const g = floorGrid(); let best = -1, d = Infinity; for (let c = 0; c < g.length; c++) if (g[c]) { const p = spotOf(c), e = (p.x - x) ** 2 + (p.z - z) ** 2; if (e < d) { d = e; best = c; } } return best; };
const seen = (ax: number, az: number, bx: number, bz: number): boolean => { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.08); for (let i = 1; i < n; i++) if (!clear(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n)) return false; return true; };
/** A way round the furniture, corners only. Empty when there is none. */
export function route(ax: number, az: number, bx: number, bz: number): { x: number; z: number }[] {
  const g = floorGrid(), a = nearestFloor(ax, az), b = nearestFloor(bx, bz); const from = new Int32Array(g.length).fill(-1); from[b] = b; let edge = [b];
  while (edge.length && from[a] < 0) { const next: number[] = []; for (const c of edge) for (const n of around(c)) if (g[n] && from[n] < 0) { from[n] = c; next.push(n); } edge = next; }
  if (from[a] < 0) return []; const path = [spotOf(a)]; for (let c = a; c !== b; ) { c = from[c]; path.push(spotOf(c)); }
  const out: { x: number; z: number }[] = []; let i = 0; while (i < path.length - 1) { let j = path.length - 1; while (j > i + 1 && !seen(path[i].x, path[i].z, path[j].x, path[j].z)) j--; out.push(path[j]); i = j; }
  if (!out.length) out.push(path[0]); return out;
}
/** Where somebody should appear so that you see it happen: ahead of you, on open floor, not on top of anybody. */
export function placeFor(x: number, z: number, yaw: number, others: { x: number; z: number }[]): { x: number; z: number } {
  const g = floorGrid(), f = facing(yaw); let best = { x: START.x, z: START.z }, low = Infinity;
  for (let c = 0; c < g.length; c++) {
    if (!g[c]) continue; const p = spotOf(c); if (!clear(p.x, p.z, -0.1)) continue; const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz); if (d < 1.2) continue;
    const off = Math.acos(Math.max(-1, Math.min(1, (dx * f.x + dz * f.z) / d))); let s = Math.abs(d - 2.5) * 0.7 + off * 2.2; for (const o of others) { const e = Math.hypot(p.x - o.x, p.z - o.z); if (e < 1.1) s += (1.1 - e) * 6; }
    if (s < low) { low = s; best = p; }
  }
  return best;
}
/** Open floor to wander to: roll is two numbers from 0 to 1. */
export function strollTo(r1: number, r2: number): { x: number; z: number } {
  const g = floorGrid(); const open: number[] = []; for (let c = 0; c < g.length; c++) if (g[c]) { const p = spotOf(c); if (clear(p.x, p.z, -0.16) && p.x < 4.6) open.push(c); }
  const p = spotOf(open[Math.min(open.length - 1, Math.floor(r1 * open.length))]); return { x: p.x + (r2 - 0.5) * 0.1, z: p.z };
}
