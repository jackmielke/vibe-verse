/**
 * Snowline: the mountain, as numbers.
 *
 * Pure, no three.js. Everything that decides where you can ski is here:
 * the ground (`heightAt`), the piste's centreline, the slalom gates, the
 * park's kickers, the moguls, the trees, the lift line and the events. The
 * engine draws this file and the physics stands on it; the tests hold it to
 * a run you can finish.
 *
 * Axes: metres, y up, the fall line runs toward +z. The start hut is at
 * z = 0 and the finish arch at z = FINISH_Z.
 */

export const START_Z = 0;
export const FINISH_Z = 1520;
export const BASE_Z = 1600;
/** The world's extent, for the terrain mesh and the trees. */
export const Z_MIN = -180;
export const Z_MAX = 1780;
export const X_HALF = 430;

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------------------
// The fall line: pitch in degrees along z, integrated into a height table.

/** [z, degrees]. Interpolated linearly. The Wall (540..860) is the steep. */
export const PITCH: [number, number][] = [
  [-180, 2], [-20, 3], [40, 13], [120, 18], [300, 21], [420, 10], [500, 12],
  [560, 26], [840, 25], [900, 13], [990, 15], [1040, 21], [1360, 20],
  [1430, 9], [1520, 4], [1580, 1.5], [1780, 1],
];

function pitchAt(z: number): number {
  if (z <= PITCH[0][0]) return PITCH[0][1];
  for (let i = 1; i < PITCH.length; i++) {
    const [z1, d1] = PITCH[i];
    if (z <= z1) {
      const [z0, d0] = PITCH[i - 1];
      return d0 + ((d1 - d0) * (z - z0)) / (z1 - z0);
    }
  }
  return PITCH[PITCH.length - 1][1];
}

const TABLE_STEP = 1;
const TABLE_N = Math.ceil((Z_MAX - Z_MIN) / TABLE_STEP) + 2;
const DROP: Float64Array = (() => {
  // Built from the top down, then shifted so the base area sits at y = 0.
  const t = new Float64Array(TABLE_N);
  let h = 0;
  for (let i = 0; i < TABLE_N; i++) {
    t[i] = h;
    const z = Z_MIN + i * TABLE_STEP;
    h -= Math.tan((pitchAt(z + TABLE_STEP / 2) * Math.PI) / 180) * TABLE_STEP;
  }
  const base = t[Math.round((BASE_Z - Z_MIN) / TABLE_STEP)];
  for (let i = 0; i < TABLE_N; i++) t[i] -= base;
  return t;
})();

/** The height of the fall line at z, before anything lateral. */
export function profileAt(z: number): number {
  const f = (clamp(z, Z_MIN, Z_MAX) - Z_MIN) / TABLE_STEP;
  const i = Math.min(TABLE_N - 2, Math.floor(f));
  const t = f - i;
  return DROP[i] * (1 - t) + DROP[i + 1] * t;
}

// ---------------------------------------------------------------------------
// The piste.

/** The piste's centreline: x as a function of z. Sweeping, never doubling back. */
export function centerX(z: number): number {
  const fade = smooth(-120, 60, z) * (1 - 0.6 * smooth(1450, 1600, z));
  return fade * (64 * Math.sin(z / 250) + 20 * Math.sin(z / 86 + 1.3));
}

/** Slope of the centreline, dx/dz. */
export function centerSlope(z: number): number {
  return (centerX(z + 0.5) - centerX(z - 0.5));
}

/** Half the width of groomed snow. Narrow at the start gate, a bowl at the base. */
export function halfWidth(z: number): number {
  return 26 + 10 * smooth(120, 260, z) - 4 * smooth(560, 640, z) * (1 - smooth(820, 880, z))
    + 8 * smooth(980, 1060, z) + 40 * smooth(1440, 1560, z);
}

// Cheap deterministic value noise, the same in node, the browser and a shader-less test.
function hash2(ix: number, iz: number): number {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
function vnoise(x: number, z: number): number {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return (a * (1 - ux) + b * ux) * (1 - uz) + (c * (1 - ux) + d * ux) * uz;
}
export function fbm(x: number, z: number): number {
  return vnoise(x / 70, z / 70) * 0.55 + vnoise(x / 23 + 7.1, z / 23 - 3.3) * 0.3 + vnoise(x / 8 + 1.9, z / 8 + 9.4) * 0.15;
}

// ---------------------------------------------------------------------------
// Features carved into the snow.

export interface Kicker {
  z: number;       // the lip
  dx: number;      // lateral offset of its middle from the centreline
  h: number;       // lip height
  len: number;     // run-up length
  half: number;    // half width of the deck
  name: string;
}

/** The park lane on the right of the piste, below the Wall. Small to huge. */
export const KICKERS: Kicker[] = [
  { z: 1075, dx: 14, h: 1.3, len: 7, half: 3.2, name: "Starter" },
  { z: 1150, dx: 15, h: 1.9, len: 9, half: 3.6, name: "Step-Up" },
  { z: 1230, dx: 15, h: 2.5, len: 10, half: 4.0, name: "Big Blue" },
  { z: 1298, dx: 14, h: 3.0, len: 12, half: 4.6, name: "The Sender" },
];
const KICKER_BACK = 1.8;

/** The mogul field on the left of the piste, between the park's first two kickers' z. */
export const MOGULS = { z0: 1060, z1: 1260, dx0: -30, dx1: -6, amp: 0.6, wave: 5.2 };

function kickerHeight(z: number, dx: number): number {
  let best = 0;
  for (const k of KICKERS) {
    const s = z - k.z;
    if (s < -k.len || s > KICKER_BACK) continue;
    const lat = Math.abs(dx - k.dx);
    if (lat > k.half + 1.6) continue;
    const across = 1 - smooth(k.half, k.half + 1.6, lat);
    let v: number;
    if (s <= 0) {
      const t = (s + k.len) / k.len; // 0 at the foot, 1 at the lip
      v = k.h * Math.pow(t, 2.8);
    } else {
      v = k.h * (1 - s / KICKER_BACK);
    }
    best = Math.max(best, v * across);
  }
  return best;
}

/** Height of a kicker's top surface at the lip, rising toward it. Exposed for the renderer. */
export function kickerAt(z: number, dx: number): number {
  return kickerHeight(z, dx);
}

function mogulHeight(z: number, dx: number): number {
  const m = MOGULS;
  if (z < m.z0 - 8 || z > m.z1 + 8 || dx < m.dx0 - 6 || dx > m.dx1 + 6) return 0;
  const edge = smooth(m.z0 - 8, m.z0 + 6, z) * (1 - smooth(m.z1 - 6, m.z1 + 8, z))
    * smooth(m.dx0 - 6, m.dx0 + 2, dx) * (1 - smooth(m.dx1 - 2, m.dx1 + 6, dx));
  // A rotated grid, the way skiers cut them: diagonal lines down the fall line.
  const u = (z * 0.8 + dx * 0.6) * ((Math.PI * 2) / m.wave);
  const v = (z * 0.8 - dx * 0.6) * ((Math.PI * 2) / m.wave);
  const b = (0.5 + 0.5 * Math.sin(u)) * (0.5 + 0.5 * Math.sin(v));
  return m.amp * 2 * b * edge;
}

/** How far a point is outside the groomed snow, in metres (0 on the piste). */
export function offPiste(x: number, z: number): number {
  const dx = x - centerX(z);
  return Math.max(0, Math.abs(dx) - halfWidth(z));
}

/** The ground. Everything that stands or slides reads this. */
export function heightAt(x: number, z: number): number {
  const c = centerX(z);
  const dx = x - c;
  const w = halfWidth(z);
  const out = Math.max(0, Math.abs(dx) - w);
  // The valley walls: gentle at the edge of the groomers, cliffs far out.
  let y = profileAt(z) + 0.12 * out + 0.0011 * out * out;
  // A slight dish across the piste so it reads as a run, not a table.
  y += 0.9 * (dx / (w + 1)) * (dx / (w + 1));
  // Rolls on the groomers, wild ground off them.
  const wild = smooth(0, 18, out);
  const n = fbm(x, z);
  y += (n - 0.5) * (0.8 + wild * 16 + out * 0.04);
  y += kickerHeight(z, dx) + mogulHeight(z, dx);
  // The base area is a flat apron in front of the lodge.
  const apron = smooth(1540, 1580, z) * (1 - smooth(0, 120, out));
  y += (profileAt(BASE_Z) - y) * apron * 0.85 * (1 - wild);
  return y;
}

const EPS = 0.25;
/** Unit normal of the ground, written into `out`. */
export function normalAt(x: number, z: number, out: { x: number; y: number; z: number }) {
  const hx = (heightAt(x + EPS, z) - heightAt(x - EPS, z)) / (2 * EPS);
  const hz = (heightAt(x, z + EPS) - heightAt(x, z - EPS)) / (2 * EPS);
  const l = Math.hypot(hx, 1, hz);
  out.x = -hx / l;
  out.y = 1 / l;
  out.z = -hz / l;
  return out;
}

// ---------------------------------------------------------------------------
// Events.

export type EventKey = "free" | "slalom" | "downhill" | "park";

export interface Gate { z: number; x: number; half: number; color: "red" | "blue" }

/** The Giant Slalom: alternating gates down the top half and the Wall. */
export const GATES: Gate[] = (() => {
  const out: Gate[] = [];
  let side = 1;
  for (let z = 70, i = 0; z <= 990; z += 40, i++) {
    const swing = 6.2 + 1.2 * Math.sin(i * 1.7);
    out.push({ z, x: centerX(z) + side * swing, half: 3, color: side > 0 ? "red" : "blue" });
    side = -side;
  }
  return out;
})();
export const SLALOM_FINISH_Z = 1015;

/** Downhill split arches; they span the whole piste, so nobody misses one. */
export const SPLITS = [300, 700, 960];

export const PARK_START_Z = 1010;
export const PARK_FINISH_Z = 1400;

export interface EventDef {
  key: EventKey;
  name: string;
  line: string;
  startZ: number;
  startDx: number;
  finishZ: number;
  /** Medal marks: times in seconds (lower is better) or points (higher). */
  medals: [number, number, number] | null;
  scored: boolean;
}

export const EVENTS: Record<EventKey, EventDef> = {
  free: { key: "free", name: "Free Ride", line: "The whole mountain, the lift and no clock", startZ: -20, startDx: 0, finishZ: Infinity, medals: null, scored: false },
  slalom: { key: "slalom", name: "Giant Slalom", line: "24 gates down to the Wall. Miss one, plus 3 seconds", startZ: 4, startDx: 0, finishZ: SLALOM_FINISH_Z, medals: [52, 57, 64], scored: false },
  downhill: { key: "downhill", name: "Downhill", line: "Top to bottom, flat out. Tuck and hold your line", startZ: 4, startDx: 0, finishZ: FINISH_Z, medals: [60, 65, 72], scored: false },
  park: { key: "park", name: "Big Air Park", line: "Four kickers. Spin, flip, grab, land it", startZ: PARK_START_Z, startDx: 12, finishZ: PARK_FINISH_Z, medals: [4000, 2600, 1200], scored: true },
};

export const GATE_PENALTY = 3;

// ---------------------------------------------------------------------------
// The lift: a fast quad up the right side of the piste.

export interface LiftPoint { x: number; y: number; z: number }

export const LIFT_SPEED = 11; // m/s, a quick detachable

/** Tower tops from the base station to the top station. */
export const LIFT_LINE: LiftPoint[] = (() => {
  const pts: LiftPoint[] = [];
  const zs: number[] = [];
  for (let z = 1585; z > -10; z -= 105) zs.push(z);
  zs.push(-25);
  for (const z of zs) {
    const x = centerX(z) + halfWidth(z) + 24;
    const station = z === zs[0] || z === -25;
    pts.push({ x, y: heightAt(x, z) + (station ? 4.5 : 12), z });
  }
  return pts;
})();

export function liftLength(): number {
  let L = 0;
  for (let i = 1; i < LIFT_LINE.length; i++) {
    const a = LIFT_LINE[i - 1], b = LIFT_LINE[i];
    L += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }
  return L;
}

/** A point along the lift line, s metres from the base station, written into `out`. */
export function liftAt(s: number, out: LiftPoint): LiftPoint {
  let left = Math.max(0, s);
  for (let i = 1; i < LIFT_LINE.length; i++) {
    const a = LIFT_LINE[i - 1], b = LIFT_LINE[i];
    const seg = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (left <= seg || i === LIFT_LINE.length - 1) {
      const t = Math.min(1, left / seg);
      out.x = a.x + (b.x - a.x) * t;
      out.y = a.y + (b.y - a.y) * t;
      out.z = a.z + (b.z - a.z) * t;
      return out;
    }
    left -= seg;
  }
  return out;
}

/** Where you board, at the base. */
export const LIFT_BOARD = { x: centerX(1580) + halfWidth(1580) + 16, z: 1580, r: 7 };

// ---------------------------------------------------------------------------
// Trees.

export interface Tree { x: number; z: number; s: number }

/** Every pine, placed off the groomers with a few islands of them on the edges. */
export function trees(density = 1): Tree[] {
  const out: Tree[] = [];
  const cell = 12 / Math.sqrt(density);
  for (let z = Z_MIN; z < Z_MAX; z += cell) {
    const c = centerX(z);
    for (let x = c - X_HALF; x < c + X_HALF; x += cell) {
      const ix = Math.round(x / cell), iz = Math.round(z / cell);
      const jx = x + (hash2(ix, iz) - 0.5) * cell * 0.9;
      const jz = z + (hash2(iz + 31, ix - 17) - 0.5) * cell * 0.9;
      const out0 = offPiste(jx, jz);
      const need = 7 + fbm(jx * 2, jz * 2) * 16;
      if (out0 < need) continue;
      // Thin out up high and on the cliffs.
      const keep = hash2(ix * 3 + 5, iz * 7 - 2);
      const thin = 0.25 + 0.6 * smooth(-100, 500, jz) - smooth(200, 380, out0) * 0.6;
      if (keep > thin) continue;
      // Keep the lift line and the base area clear.
      if (Math.abs(jx - (centerX(jz) + halfWidth(jz) + 24)) < 9) continue;
      if (jz > 1500 && out0 < 70) continue;
      out.push({ x: jx, z: jz, s: 0.75 + hash2(ix + 99, iz) * 0.7 });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Tricks.

export const GRABS = ["Mute", "Safety", "Tail", "Japan", "Truck Driver"];

export interface TrickResult { name: string; points: number }

/**
 * Name and score a landed jump. `spin` is total yaw in radians (signed),
 * `flip` total pitch in radians (signed, + = front), `grab` seconds held.
 */
export function scoreTrick(air: number, spin: number, flip: number, grab: number, grabIndex: number, switchLanding: boolean): TrickResult | null {
  const halves = Math.round(Math.abs(spin) / Math.PI);
  const flips = Math.round(Math.abs(flip) / (Math.PI * 2));
  const parts: string[] = [];
  let pts = Math.round(air * 60);
  if (switchLanding) parts.push("Switch");
  if (flips > 0) {
    const kind = flip > 0 ? "Front" : "Back";
    parts.push(flips === 1 ? `${kind}flip` : flips === 2 ? `Double ${kind.toLowerCase()}flip` : `${flips}x ${kind.toLowerCase()}flip`);
    pts += flips * 500;
  }
  if (halves > 0) {
    parts.push(`${halves * 180}`);
    pts += halves * 180;
  }
  if (grab > 0.25) {
    parts.push(GRABS[grabIndex % GRABS.length]);
    pts += Math.round(120 + grab * 200);
  }
  if (flips > 0 && halves >= 2) pts = Math.round(pts * 1.25); // a cork
  if (air < 0.45 && parts.length === 0) return null;
  return { name: parts.length ? parts.join(" ") : "Air", points: pts };
}

export function medalFor(ev: EventDef, value: number): 0 | 1 | 2 | 3 {
  if (!ev.medals) return 0;
  const [g, s, b] = ev.medals;
  if (ev.scored) return value >= g ? 3 : value >= s ? 2 : value >= b ? 1 : 0;
  return value <= g ? 3 : value <= s ? 2 : value <= b ? 1 : 0;
}
