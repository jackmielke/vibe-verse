/**
 * Burj Vibe: the plan. The tallest thing in Vibe City, a stepped glass
 * needle on block (4, 2) with a fountain lake on block (5, 2) beside it.
 * Pure numbers, pure clocks and the pure physics of the Sky Jump, no
 * three.js, so `src/test/cityBurj.test.ts` can check all of it.
 *
 * World coordinates: x east, z south, y up, metres. The tower's plan is a
 * three-winged "Y" (a trefoil), each wing a slab with a round tip; going up,
 * one wing at a time steps back, round and round, so the tower spirals into
 * a spire. Wing 0 points south at the street, wing 1 east-north-east toward
 * the lake, wing 2 west-north-west.
 */
import { frustum, type Solid } from "@/city/player/solids";

/** The tower's centre: block (4, 2). */

export const BURJ = { x: 0, z: -80 } as const;
/** The lake: block (5, 2), a stone basin with a landing target in the middle. */
export const LAKE = { x: 40, z: -80, hx: 12.6, hz: 12.6, r: 4, water: 0.22, rim: 0.55 } as const;
/** The landing target in the lake: a round pad. */
export const TARGET = { x: LAKE.x, z: LAKE.z, r: 3.4, top: 0.62 } as const;

/** Block cells the tower and the lake take from the district. */
export const BURJ_RESERVE: Array<{ gx: number; gz: number; ground: "park" | "pave"; trees: boolean }> = [
  { gx: 4, gz: 2, ground: "pave", trees: false },
  { gx: 5, gz: 2, ground: "pave", trees: false },
];

/** Where each wing points, as a unit vector [x, z]. */
export const WING_DIRS: ReadonlyArray<readonly [number, number]> = [0, 1, 2].map((k) => {
  const a = (k * 2 * Math.PI) / 3;
  return [Math.sin(a), Math.cos(a)] as const;
});

/** The stepped body: floors 0 to `BODY_TOP`, `TIER_COUNT` tiers. */
export const TIER_COUNT = 27;
export const BODY_TOP = 196;
/** The spire tops out here. */
export const SPIRE_TOP = 242;

/**
 * The crown and spire above the body, as collision solids: the stack of
 * shafts `index.ts` draws from BODY_TOP up to SPIRE_TOP. The body's boxes
 * stop at BODY_TOP, so a jetpack used to fly through the top 46 m.
 */
export function burjSolids(): Solid[] {
  const stack: Array<[number, number, number, number]> = [
    [BODY_TOP, BODY_TOP + 8, 2.7, 2.4],
    [BODY_TOP + 8, BODY_TOP + 15, 2.0, 1.75],
    [BODY_TOP + 15, BODY_TOP + 21, 1.4, 1.2],
    [BODY_TOP + 21, BODY_TOP + 27, 0.95, 0.8],
    [BODY_TOP + 27, SPIRE_TOP, 0.6, 0.06],
  ];
  // Stacked: each shaft sits on the one below, so none pushes you into
  // its neighbour; only the very tip lets you out of the top.
  return stack.map(([y0, y1, r0, r1], i) => frustum(BURJ.x, BURJ.z, y1, y0, r1, r0, "burj-spire", i === stack.length - 1 ? "below" : "both"));
}
/** One floor, for the window grid and the elevator's floor counter. */
export const FLOOR_H = 3.6;
/** One glass panel's width, for the window grid. */
export const PANEL_W = 2.4;

export interface Tier {
  y0: number;
  y1: number;
  /** Each wing's reach from the centre to the tip of its round end. */
  wings: [number, number, number];
  /** Half the width of every wing on this tier. */
  w: number;
}

const L0 = 12.4;
const L_END = 4.6;
const W0 = 3.9;
const W_END = 2.7;

/** The tiers, bottom up: wing `i % 3` steps back at the start of tier `i` (from tier 1). */
export const TIERS: Tier[] = (() => {
  const out: Tier[] = [];
  const wings: [number, number, number] = [L0, L0, L0];
  const steps = TIER_COUNT - 1;
  const perWing = Math.ceil(steps / 3);
  const dl = (L0 - L_END) / perWing;
  for (let i = 0; i < TIER_COUNT; i++) {
    if (i > 0) wings[(i - 1) % 3] = Math.max(L_END, wings[(i - 1) % 3] - dl);
    // Taller tiers low down, shorter near the top, like the real thing's rhythm.
    const f0 = i / TIER_COUNT;
    const f1 = (i + 1) / TIER_COUNT;
    const ease = (f: number) => f * (1.18 - 0.18 * f);
    const w = W0 + (W_END - W0) * f0;
    out.push({ y0: BODY_TOP * ease(f0), y1: BODY_TOP * ease(f1), wings: [...wings] as [number, number, number], w });
  }
  return out;
})();

/** The tier at height y (clamped to the body). */
export function tierAt(y: number): Tier {
  for (const t of TIERS) if (y < t.y1) return t;
  return TIERS[TIERS.length - 1];
}

/** Where two neighbouring wings' sides meet: on the bisector, this far out. */
export function notchDist(w: number) {
  return w / Math.sin(Math.PI / 3);
}

/**
 * The tier's plan outline, counter-clockwise seen from above (x east, z
 * south means clockwise on a map, so the sign test is on the shoelace in x,z).
 * `arc` points per round tip. Local to the tower's centre.
 */
export function outline(wings: readonly number[], w: number, arc = 10): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  const c = notchDist(w);
  const t0 = c * Math.cos(Math.PI / 3);
  for (let k = 0; k < 3; k++) {
    const [dx, dz] = WING_DIRS[k];
    // Perpendicular, turned toward the previous wing (k - 1, which is at -120 degrees).
    const px = -dz;
    const pz = dx;
    const L = wings[k];
    const tip = Math.max(t0 + 0.01, L - w);
    // Side facing the previous wing: +p or -p, whichever is nearer it.
    const [qx, qz] = WING_DIRS[(k + 2) % 3];
    const s = px * qx + pz * qz > 0 ? 1 : -1;
    pts.push([dx * t0 + px * w * s, dz * t0 + pz * w * s]);
    pts.push([dx * tip + px * w * s, dz * tip + pz * w * s]);
    // Round the tip from the +s side to the -s side, through the axis.
    const a0 = Math.atan2(pz * s, px * s);
    const a1 = Math.atan2(-pz * s, -px * s);
    let da = a1 - a0;
    // Go the way that passes the tip's direction.
    const mid = Math.atan2(dz, dx);
    const through = (a: number, d: number) => {
      const m = a + d / 2;
      return Math.cos(m - mid) > 0;
    };
    if (!through(a0, da)) da = da > 0 ? da - 2 * Math.PI : da + 2 * Math.PI;
    for (let j = 1; j < arc; j++) {
      const a = a0 + (da * j) / arc;
      pts.push([dx * tip + Math.cos(a) * w, dz * tip + Math.sin(a) * w]);
    }
    pts.push([dx * tip - px * w * s, dz * tip - pz * w * s]);
    pts.push([dx * t0 - px * w * s, dz * t0 - pz * w * s]);
  }
  // Drop the doubled notch points (each notch is reached from both wings).
  const out: Array<[number, number]> = [];
  for (const p of pts) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-3) out.push(p);
  }
  if (Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < 1e-3) out.pop();
  return out;
}

/** Shoelace area in (x, z); its sign says which way round the outline goes. */
export function signedArea(pts: ReadonlyArray<readonly [number, number]>) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, z0] = pts[i];
    const [x1, z1] = pts[(i + 1) % pts.length];
    a += x0 * z1 - x1 * z0;
  }
  return a / 2;
}

/** Is a point (local to the tower) inside the tier's plan? */
export function insidePlan(lx: number, lz: number, t: Tier) {
  for (let k = 0; k < 3; k++) {
    const [dx, dz] = WING_DIRS[k];
    const along = lx * dx + lz * dz;
    const across = Math.abs(-lx * dz + lz * dx);
    const tip = t.wings[k] - t.w;
    if (along >= 0 && along <= tip && across <= t.w) return true;
    if (Math.hypot(lx - dx * tip, lz - dz * tip) <= t.w) return true;
  }
  // The hub is covered by the wings' slabs: a point on a notch's bisector is
  // within w of both neighbouring axes until it reaches the notch.
  return false;
}

// ---- The Sky Deck and the elevator ---------------------------------------

/** The Sky Deck: a glass-railed ring round the tower, and the jump board off its east side. */
export const DECK = { y: 158, rIn: 4.5, rOut: 12.5, rail: 12.1 } as const;
/** The jump board: due east off the deck, toward the lake. */
export const BOARD = { x0: DECK.rOut - 0.6, x1: DECK.rOut + 4.2, hw: 0.85 } as const;

/** The glass capsule runs up the notch between wing 0 (south) and wing 1 (east). */
export const CAPSULE_DIR: readonly [number, number] = (() => {
  const x = WING_DIRS[0][0] + WING_DIRS[1][0];
  const z = WING_DIRS[0][1] + WING_DIRS[1][1];
  const l = Math.hypot(x, z);
  return [x / l, z / l] as const;
})();
export const CAPSULE_R = 1.35;
/** The capsule's centre, local, at height y: it hugs the notch, which creeps in as the wings thin. */
export function capsuleAt(y: number): [number, number] {
  const t = tierAt(Math.min(y, DECK.y));
  const r = notchDist(t.w) + CAPSULE_R + 0.25;
  return [CAPSULE_DIR[0] * r, CAPSULE_DIR[1] * r];
}
/** Seconds the capsule takes from the lobby to the deck (doors included). */
export const RIDE = { secs: 16, doors: 1.4 } as const;
/** The capsule's floor height along a ride, 0..1 of `RIDE.secs`: eased off and in. */
export function rideHeight(u: number, up: boolean) {
  const d = RIDE.doors / RIDE.secs;
  const m = Math.max(0, Math.min(1, (u - d) / (1 - 2 * d)));
  const e = m * m * (3 - 2 * m);
  const h = DECK.y * e;
  return up ? h : DECK.y - h;
}
/** The floor number shown in the capsule at height h (the deck is floor 148). */
export function floorAt(h: number) {
  return Math.max(1, Math.round(1 + (h / DECK.y) * 147));
}

// ---- The fountains -------------------------------------------------------

/** Jets in the lake: an outer ring, an inner ring, and a cross of lines. */
export interface Jet {
  x: number;
  z: number;
  ring: 0 | 1 | 2;
  /** 0..1 round its ring (or along its line). */
  a: number;
}
export const JETS: Jet[] = (() => {
  const out: Jet[] = [];
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    out.push({ x: LAKE.x + Math.cos(a) * 10.4, z: LAKE.z + Math.sin(a) * 10.4, ring: 0, a: i / 28 });
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + 0.2;
    out.push({ x: LAKE.x + Math.cos(a) * 6.6, z: LAKE.z + Math.sin(a) * 6.6, ring: 1, a: i / 16 });
  }
  return out;
})();

/** A show lasts this long; the lake puts one on every `SHOW_EVERY` seconds of the wall clock. */
export const SHOW_LEN = 75;
export const SHOW_EVERY = 600;

/** Seconds into the current scheduled show, or null between shows. */
export function scheduledShow(nowSec: number): number | null {
  const t = ((nowSec % SHOW_EVERY) + SHOW_EVERY) % SHOW_EVERY;
  return t < SHOW_LEN ? t : null;
}

/**
 * How high a jet sprays (metres) `t` seconds into a show, 0 when it is off.
 * Five movements: a ripple chase, the inner ring breathing, a wave rolling
 * east to west, everything pulsing on a beat, and the finale (all of it up,
 * the inner ring to 30 m).
 */
export function jetHeight(j: Jet, t: number): number {
  if (t < 0 || t > SHOW_LEN) return 0;
  const beat = (t * 2) % 1;
  const swell = (u: number) => Math.max(0, Math.sin(u * Math.PI));
  if (t < 14) {
    // Ripple: a bright spot chasing round the outer ring, the inner ring low.
    const head = (t / 3.5) % 1;
    const d = Math.abs(((j.a - head + 1.5) % 1) - 0.5);
    if (j.ring === 0) return 3 + 14 * Math.max(0, 1 - d * 7) * swell(Math.min(1, t / 2));
    return 2.5 * swell(Math.min(1, t / 3));
  }
  if (t < 28) {
    const u = (t - 14) / 14;
    if (j.ring === 1) return 4 + 16 * swell((u * 3) % 1);
    return 3 + 3 * Math.sin(j.a * Math.PI * 8 + t * 3);
  }
  if (t < 44) {
    // A wave rolls across the lake, east to west and back.
    const u = (t - 28) / 16;
    const front = LAKE.x + LAKE.hx - u * 2 * LAKE.hx;
    const back = Math.sin(u * Math.PI);
    const d = Math.abs(j.x - front);
    return 2 + 18 * back * Math.max(0, 1 - d / 5);
  }
  if (t < 62) {
    // On the beat: rings alternate.
    const on = (Math.floor(t * 2) % 2 === 0) === (j.ring === 0);
    return on ? 6 + 12 * (1 - beat) : 2;
  }
  // Finale.
  const u = (t - 62) / (SHOW_LEN - 62);
  const up = Math.min(1, u * 4) * Math.min(1, (1 - u) * 6);
  return (j.ring === 1 ? 30 : 18) * up + 2 * Math.sin(t * 9 + j.a * 20);
}

// ---- The Sky Jump --------------------------------------------------------

export const JUMP = {
  /** Freefall: gravity, a little drag, the canopy opens by itself after this long. */
  g: 9.81,
  drag: 0.0042,
  autoOpen: 4.2,
  /** Pull early, but not before this. */
  minOpen: 1.2,
  /** Seconds the canopy takes to fill (a hard jerk, then flying). */
  fill: 1.1,
  /** Under the canopy: forward speed and sink, braked (flare) and not. */
  fly: 10,
  sink: 4.4,
  flyBrake: 4.2,
  sinkBrake: 2.6,
  /** Full brake does not last: a flare held too long stalls and sinks hard. */
  stall: 2.8,
  turn: 0.85,
  /** Coins: a bullseye (within `bull` m of the target's centre), on the pad, or anywhere in the lake. */
  bull: 1.2,
  pay: { bull: 30, pad: 18, lake: 6 },
  /** Daily cap per device (localStorage `city.burj`). */
  cap: 120,
} as const;

export interface Jumper {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number;
  phase: "fall" | "fill" | "canopy";
  t: number;
  /** Seconds the brakes have been held in a row. */
  brakeT: number;
}

export function startJump(x: number, y: number, z: number, heading: number): Jumper {
  return { x, y, z, vx: Math.sin(heading) * 3.2, vy: 2.4, vz: Math.cos(heading) * 3.2, heading, phase: "fall", t: 0, brakeT: 0 };
}

/**
 * One step of the jumper. `steer` -1..1 (left, right), `brake` 0..1,
 * `pull` opens the canopy (after `minOpen`). Mutates and returns `j`.
 * Heading 0 faces +z (south), increasing turns toward +x... measured like
 * the city's camYaw-free headings here: dir = (sin h, cos h).
 */
export function stepJump(j: Jumper, dt: number, steer: number, brake: number, pull: boolean): Jumper {
  j.t += dt;
  if (j.phase === "fall") {
    const sp = Math.hypot(j.vx, j.vy, j.vz);
    const k = JUMP.drag * sp;
    j.vx -= j.vx * k * dt;
    j.vz -= j.vz * k * dt;
    j.vy -= (JUMP.g + j.vy * k) * dt;
    // A little tracking in freefall: steer slides you sideways.
    j.heading += steer * 0.6 * dt;
    j.vx += Math.sin(j.heading) * 1.1 * dt;
    j.vz += Math.cos(j.heading) * 1.1 * dt;
    if ((pull && j.t > JUMP.minOpen) || j.t > JUMP.autoOpen) {
      j.phase = "fill";
      j.t = 0;
    }
  } else {
    const filling = j.phase === "fill";
    if (filling && j.t >= JUMP.fill) {
      j.phase = "canopy";
      j.t = 0;
    }
    j.brakeT = brake > 0.5 ? j.brakeT + dt : 0;
    const stalled = j.brakeT > JUMP.stall;
    const fwd = stalled ? 1.5 : JUMP.fly + (JUMP.flyBrake - JUMP.fly) * brake;
    const sink = stalled ? 9 : JUMP.sink + (JUMP.sinkBrake - JUMP.sink) * brake;
    // Turning costs height: a hard turn sinks faster, which is how you lose altitude over the target.
    const turn = filling ? 0 : steer * JUMP.turn;
    j.heading += turn * dt;
    const turnSink = Math.abs(turn) * 2.4;
    const k = 1 - Math.exp(-dt * (filling ? 2.4 : 1.6));
    j.vx += (Math.sin(j.heading) * fwd - j.vx) * k;
    j.vz += (Math.cos(j.heading) * fwd - j.vz) * k;
    j.vy += (-(sink + turnSink) - j.vy) * k;
  }
  j.x += j.vx * dt;
  j.y += j.vy * dt;
  j.z += j.vz * dt;
  return j;
}

export type Landing = "bull" | "pad" | "lake" | "ground";
/** Where a touchdown at (x, z) counts. */
export function judgeLanding(x: number, z: number): Landing {
  const d = Math.hypot(x - TARGET.x, z - TARGET.z);
  if (d <= JUMP.bull) return "bull";
  if (d <= TARGET.r) return "pad";
  if (Math.abs(x - LAKE.x) <= LAKE.hx && Math.abs(z - LAKE.z) <= LAKE.hz) return "lake";
  return "ground";
}
