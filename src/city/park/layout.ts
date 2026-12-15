/**
 * Vibe Park: the plan. A theme park on its own island south-east of Vibe City,
 * reached by a boardwalk that leaves the Wilds Bridge's south side near the
 * city end. Pure numbers and pure clocks, no three.js, no DOM, so
 * `src/test/cityPark.test.ts` can hold it clear of its neighbours and check
 * that every ride's clock does what it says.
 *
 * Local coordinates: x east, z south, origin at the island's centre, metres.
 * Heights in local plans are above the lawn (`GY`) unless they say otherwise.
 */

/**
 * The park's clock: the wall clock in seconds, unless a script has frozen it
 * (`__cityPark.freeze`) to photograph a ride at one moment, since SwiftShader
 * draws far slower than a train moves.
 */
export const parkClock = {
  frozen: null as number | null,
  now(): number {
    return this.frozen ?? Date.now() / 1000;
  },
};

/** The island's centre in the world. */
export const PARK_AT: [number, number] = [285, 325];
/** The island is a rounded rectangle: half sizes of the straight part, plus the corner radius. */
export const ISLE = { hx: 50, hz: 35, r: 45 } as const;
/** The lawn's level: above the swell's reach at the shore (the circus learned 2.6 m). */
export const GY = 3.0;

/** Signed distance (metres, negative inside) from the island's rim, local. */
export function rimDist(lx: number, lz: number) {
  const qx = Math.max(Math.abs(lx) - ISLE.hx, 0);
  const qz = Math.max(Math.abs(lz) - ISLE.hz, 0);
  const inner = Math.min(Math.max(Math.abs(lx) - ISLE.hx, Math.abs(lz) - ISLE.hz), 0);
  return Math.hypot(qx, qz) + inner - ISLE.r;
}
export function onIsland(lx: number, lz: number, margin = 0) {
  return rimDist(lx, lz) < -margin;
}
/** World to local. */
export const toLocal = (x: number, z: number): [number, number] => [x - PARK_AT[0], z - PARK_AT[1]];

/**
 * The boardwalk: south from the Wilds Bridge (world z = 187, its south kerb)
 * along world x = 198, where the bridge's deck has climbed to the lawn's
 * height, to the island's north-west corner.
 */
export const WALK = { x: 198, half: 2.6, z0: 186.4, z1: 0, y: GY } as const;
/** Where the boardwalk meets the lawn (world z). */
export const WALK_Z1 = PARK_AT[1] - ISLE.hz - Math.sqrt(ISLE.r * ISLE.r - (PARK_AT[0] - ISLE.hx - WALK.x) ** 2) + 1.5;
/** The gap left in the bridge's south parapet for the boardwalk (world x). */
export const BRIDGE_GAP = { x0: WALK.x - WALK.half - 0.4, x1: WALK.x + WALK.half + 0.4 } as const;

/** The gate arch, local, where the boardwalk lands. */
export const GATE = { x: WALK.x - PARK_AT[0], z: WALK_Z1 - PARK_AT[1] + 3 } as const;

/** Paths, local, as polylines with a half width. Painted on the lawn. */
export const PATHS: Array<{ pts: Array<[number, number]>; half: number }> = [
  // Gate to the station, along the north rim.
  { pts: [[GATE.x, GATE.z], [-70, -64], [-40, -64], [-22, -63], [12, -63]], half: 3.2 },
  // Gate down the west side to the plaza and on to the drop tower.
  { pts: [[GATE.x, GATE.z], [-84, -40], [-80, -12], [-74, 0], [-74, 30], [-72, 44]], half: 3.4 },
  // The plaza round the fountain is a disc (PLAZA).
];
export const PLAZA = { x: -72, z: 0, r: 12 } as const;
export const FOUNTAIN = { x: -72, z: 0, r: 4.2 } as const;

/** Food and fun stands round the plaza: name, local spot, facing (yaw), colours. */
export const STANDS: Array<{ name: string; x: number; z: number; yaw: number; c: number; c2: number }> = [
  { name: "COTTON CANDY", x: -86, z: 8, yaw: Math.PI / 2, c: 0xff7eb6, c2: 0xffffff },
  { name: "CHURROS", x: -86, z: -10, yaw: Math.PI / 2, c: 0xf2a33a, c2: 0xfff2d6 },
  { name: "ICE CREAM", x: -58, z: 14, yaw: -Math.PI * 0.75, c: 0x7fd3ff, c2: 0xffffff },
  { name: "POPCORN", x: -58, z: -15, yaw: -Math.PI / 4, c: 0xe63946, c2: 0xfff1c1 },
];

// ---- The drop tower ------------------------------------------------------------

/** Sky Drop: a ring of seats that climbs a 70 m tower and falls. */
export const DROP = { x: -76, z: 44, r: 3.6, seats: 16, top: 66, seatY: 1.2, reach: 7.5 } as const;
/** One cycle of the drop tower, seconds. */
export const DROP_T = { board: 12, rise: 24, hold: 5, cycle: 56 } as const;
const G_DROP = 9.8;
/** Where the ring brakes: the fall is free down to here, then a hard magnetic stop. */
const DROP_BRAKE_H = 20;

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The ring's seat height above the lawn, for seconds into the cycle. */
export function dropHeight(t: number): number {
  const c = ((t % DROP_T.cycle) + DROP_T.cycle) % DROP_T.cycle;
  const lo = DROP.seatY;
  const hi = DROP.top - 4;
  const t1 = DROP_T.board;
  const t2 = t1 + DROP_T.rise;
  const t3 = t2 + DROP_T.hold;
  if (c < t1) return lo;
  if (c < t2) return lo + (hi - lo) * smooth(t1, t2, c);
  if (c < t3) return hi + 0.4 * Math.sin((c - t2) * 2.2) * (c - t2 > 3 ? 1 : 0);
  // Free fall to the brakes, then a constant hard stop, then a slow settle.
  const fallH = hi - DROP_BRAKE_H;
  const tf = Math.sqrt((2 * fallH) / G_DROP);
  const v = G_DROP * tf;
  const brakeD = DROP_BRAKE_H - 6;
  const a = (v * v) / (2 * brakeD);
  const tb = v / a;
  const d = c - t3;
  if (d < tf) return hi - 0.5 * G_DROP * d * d;
  if (d < tf + tb) {
    const e = d - tf;
    return DROP_BRAKE_H - (v * e - 0.5 * a * e * e);
  }
  const e = d - tf - tb;
  return 6 + (lo - 6) * smooth(0, 6, e);
}
export function dropBoarding(t: number) {
  const c = ((t % DROP_T.cycle) + DROP_T.cycle) % DROP_T.cycle;
  return c < DROP_T.board - 1;
}
/** Seconds into the fall, or -1 when not falling (for the scream and the wind). */
export function dropFalling(t: number) {
  const c = ((t % DROP_T.cycle) + DROP_T.cycle) % DROP_T.cycle;
  const t3 = DROP_T.board + DROP_T.rise + DROP_T.hold;
  return c >= t3 && c < t3 + 4.5 ? c - t3 : -1;
}

// ---- The swing ride -------------------------------------------------------------

/** Star Swing: a tower whose crown lifts and spins chairs out on chains. */
export const SWING = { x: -62, z: -30, crownR: 7.2, chain: 6.5, chairs: 24, low: 7, high: 20, reach: 11 } as const;
export const SWING_T = { board: 12, up: 8, full: 26, down: 10, cycle: 60 } as const;
const G = 9.81;

/** The swing's state for seconds into its cycle: crown height, spin rate (rad/s), angle turned. */
export function swingState(t: number) {
  const C = SWING_T.cycle;
  const c = ((t % C) + C) % C;
  const t1 = SWING_T.board;
  const t2 = t1 + SWING_T.up;
  const t3 = t2 + SWING_T.full;
  const t4 = t3 + SWING_T.down;
  const W = 1.05;
  // Spin: ramp up over the climb, hold, ramp down. Angle is the integral.
  const ramp = (x: number) => x * x * (3 - 2 * x);
  let w = 0;
  if (c >= t1 && c < t2) w = W * ramp((c - t1) / SWING_T.up);
  else if (c >= t2 && c < t3) w = W;
  else if (c >= t3 && c < t4) w = W * (1 - ramp((c - t3) / SWING_T.down));
  // Angle: integrate numerically on a fixed grid (cheap: 600 steps a cycle).
  const steps = Math.ceil(c / 0.1);
  let ang = 0;
  for (let i = 0; i < steps; i++) {
    const tt = Math.min(c, (i + 0.5) * 0.1);
    let ww = 0;
    if (tt >= t1 && tt < t2) ww = W * ramp((tt - t1) / SWING_T.up);
    else if (tt >= t2 && tt < t3) ww = W;
    else if (tt >= t3 && tt < t4) ww = W * (1 - ramp((tt - t3) / SWING_T.down));
    ang += ww * Math.min(0.1, c - i * 0.1);
  }
  const lift = c < t1 ? 0 : c < t2 ? smooth(t1, t2, c) : c < t3 ? 1 : c < t4 ? 1 - smooth(t3, t4, c) : 0;
  const crownY = SWING.low + (SWING.high - SWING.low) * lift;
  // The chairs hang out at the angle where gravity and the spin balance.
  let theta = 0;
  for (let k = 0; k < 6; k++) theta = Math.atan((w * w * (SWING.crownR + SWING.chain * Math.sin(theta))) / G);
  return { crownY, w, ang, theta, boarding: c < t1 - 1 };
}

// ---- The coaster ------------------------------------------------------------------

/** Hypernova's station: the track runs east through it; the platform is on its north (path) side. */
export const STATION = { x0: -22, x1: 12, z: -55, platZ0: -61.2, platZ1: -57.4, board: { x: -8, z: -59.5 }, reach: 9 } as const;
/** Heartline above the rails, and the train. */
/** Where the front car's middle stops in the station (local x). */
export const STOP_X = -4;
export const HEART = 1.05;
export const CARS = 5;
export const CAR_GAP = 2.9;
export const DWELL = 12;
export const LIFT_SPEED = 6;
export const COASTER_G = 9.81;

/** Hypernova's heartline, local [x, h above the lawn, z], in lap order from the station. */
export function heartline(): Array<[number, number, number]> {
  const P: Array<[number, number, number]> = [];
  const push = (x: number, h: number, z: number) => P.push([x, h, z]);
  // Station, heading east.
  for (let x = -22; x <= 12; x += 6) push(x, 1.6, -55);
  // The chain lift: a 48 degree climb to 54 m.
  push(17, 1.8, -55);
  for (let x = 23; x <= 59; x += 6) push(x, 4 + (x - 23) * (47.5 / 36), -55);
  // Over the crest and a quarter turn right, at the top.
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * (Math.PI / 2);
    push(65 + 10 * Math.sin(a), 53.5 - 1.2 * (i / 6), -45 - 10 * Math.cos(a));
  }
  // The first drop, south, 50 m at about 64 degrees in the middle.
  for (let i = 1; i <= 10; i++) {
    const u = i / 10;
    const z = -45 + u * 42;
    push(75, 2.6 + 49.7 * (1 + Math.cos(Math.PI * u)) / 2, z);
  }
  push(75, 2.4, 4);
  push(75, 2.5, 9);
  // The vertical loop, drifting south and a little west so the exit clears the entry.
  const R = 12.5;
  const lz0 = 15;
  for (let i = 0; i <= 16; i++) {
    const th = (i / 16) * Math.PI * 2;
    const s = i / 16;
    const sm = s * s * (3 - 2 * s);
    push(75 - 5 * sm, 2.5 + R * (1 - Math.cos(th)) * 1.12, lz0 + R * Math.sin(th) + 0.33 * R * th);
  }
  // Out of the loop, then the big banked turn west round the south-east.
  push(70, 2.6, 47);
  push(70, 3.2, 52);
  for (let i = 1; i <= 6; i++) {
    const a = (i / 6) * (Math.PI / 2);
    push(52 + 18 * Math.cos(a), 3.2 + 10.8 * smooth(0, 1, i / 6), 52 + 18 * Math.sin(a));
  }
  // The zero-g roll, west along the south rim (the rails turn a full circle round you).
  for (let x = 44; x >= 16; x -= 4) push(x, 14 + 1.2 * Math.sin(((44 - x) / 28) * Math.PI), 70);
  // Down into a dip and over the camelback: weightless at the top.
  push(9, 7, 70);
  push(3, 4, 70);
  push(-4, 8, 70);
  push(-10, 16, 70);
  push(-15, 19.5, 70);
  push(-20, 16, 70);
  push(-25, 8, 70);
  push(-28, 5.5, 70);
  // Turn north up the west side.
  for (let i = 1; i <= 5; i++) {
    const a = (i / 5) * (Math.PI / 2);
    push(-28 - 16 * Math.sin(a), 5.5 + 1 * (i / 5), 54 + 16 * Math.cos(a));
  }
  // A bunny hop, then into the helix.
  push(-44, 8, 46);
  push(-44, 12.5, 38);
  push(-44, 13, 32);
  push(-44, 12.5, 24);
  // The helix: one full turn, banked hard, spiralling down from 12 m to 3 m.
  const hx = -30;
  const hz = 8;
  const hr = 14;
  for (let i = 0; i <= 16; i++) {
    const a = Math.PI + (i / 16) * Math.PI * 2;
    push(hx + hr * Math.cos(a), 12 - 9 * (i / 16), hz + hr * Math.sin(a));
  }
  // The brake run north, with one last hop.
  push(-44, 3, -2);
  push(-44, 5.5, -14);
  push(-44, 3, -26);
  push(-44, 1.8, -36);
  // Round to the right into the station.
  for (let i = 0; i <= 4; i++) {
    const a = (i / 4) * (Math.PI / 2);
    push(-34 - 10 * Math.cos(a), 1.7, -45 - 10 * Math.sin(a));
  }
  push(-28, 1.6, -55);
  return P;
}

/** Which part of the lap a local point belongs to, for the frame and the supports. */
export function inLoop(lx: number, h: number, lz: number) {
  return lx > 66 && lx < 80 && lz > 12 && lz < 46 && h > 3.4;
}
export function inRoll(lx: number, lz: number) {
  return lz > 66 && lz < 74 && lx < 44 && lx > 16;
}
export function onLift(lx: number, lz: number) {
  return Math.abs(lz + 55) < 1 && lx > 15 && lx < 63;
}
