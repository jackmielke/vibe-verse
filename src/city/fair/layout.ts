/**
 * Vibe '64: a World's Fair of Tomorrow on The Wilds, every number and rule.
 *
 * Pure: no three.js, no DOM, so `src/test/cityFair.test.ts` can ride the
 * monorail, watch the puppet show and walk the grounds in node.
 *
 * World coordinates (x east, z south, metres) unless a name says local.
 * The fairgrounds sit on The Wilds' south-west corner, just south of the
 * trailhead where the Wilds Bridge comes ashore (Jack, Dec 9 2026: no more
 * scattered small islands, so it is part of the second land, not its own).
 *
 *   trailhead   (492, 180)    the bridge lands here; the gate faces it
 *   fairgrounds (590, 252)    a level plaza of radius `FAIR.r`
 *   the river   (668..700, 296..330), south-east, kept clear
 *
 * Everything here is our own design: the Orbitron, the pavilions, the
 * Felt Frontier puppets. No real fair's buildings, sponsors or characters.
 */

export const FAIR = { x: 590, z: 252, r: 72, y: 2.6 } as const;
/** How far past the plaza the ground eases back to the jungle's own. */
export const FAIR_BLEND = 26;
/** Nothing moves while nobody is this close (the clocks still run). */
export const FAIR_WAKE_R = 190;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Local polar to world: angle from +x toward +z, radius from the centre. */
export function polar(theta: number, r: number) {
  return { x: FAIR.x + Math.cos(theta) * r, z: FAIR.z + Math.sin(theta) * r };
}
const deg = (d: number) => (d * Math.PI) / 180;

/** 1 on the plaza, easing to 0 over `FAIR_BLEND`; what the Wilds' ground leans on. */
export function fairApron(x: number, z: number) {
  const d = Math.hypot(x - FAIR.x, z - FAIR.z);
  return 1 - smooth(FAIR.r, FAIR.r + FAIR_BLEND, d);
}
export function onFair(x: number, z: number) {
  return Math.hypot(x - FAIR.x, z - FAIR.z) < FAIR.r + 4;
}

// ---- The gate and the Orbitron ---------------------------------------------------

/** The gate faces the trailhead across the savanna. */
export const GATE_THETA = Math.atan2(180 - FAIR.z, 492 - FAIR.x);
export const GATE = { ...polar(GATE_THETA, FAIR.r - 4), half: 7, h: 10 } as const;

/**
 * The Orbitron: a steel atom over the reflecting pool, the fair's emblem.
 * Three tilted orbits, three electrons, a nucleus on a single pylon.
 */
export const ORBITRON = { x: FAIR.x, z: FAIR.z, pool: 15, rim: 0.5, nucleusY: 16, nucleusR: 3, orbitR: 11, pylonR: 0.9 } as const;
/** Each orbit: tilt about x, turn about y, and the electron's period in seconds. */
export const ORBITS = [
  { tilt: deg(72), turn: deg(0), period: 9 },
  { tilt: deg(72), turn: deg(60), period: 11 },
  { tilt: deg(72), turn: deg(120), period: 13 },
] as const;

/** An electron's local position (relative to the nucleus) at time t. */
export function electronAt(i: number, t: number) {
  const o = ORBITS[i];
  const a = (t / o.period) * Math.PI * 2 + i * 2.1;
  // A circle in the x-z plane, tilted about x, then turned about y.
  const cx = Math.cos(a) * ORBITRON.orbitR;
  const cz0 = Math.sin(a) * ORBITRON.orbitR;
  const y = -Math.sin(o.tilt) * cz0;
  const cz = Math.cos(o.tilt) * cz0;
  const ct = Math.cos(o.turn);
  const st = Math.sin(o.turn);
  return { x: cx * ct + cz * st, y, z: -cx * st + cz * ct };
}

// ---- The pavilions ---------------------------------------------------------------

export type ExhibitId = "space" | "rockets" | "home" | "puppets" | "spire";

/** The big pavilions round the Orbitron, each at an angle and a radius. */
export const SPACE = { ...polar(deg(18), 38), r: 10, h: 9 } as const;
export const ROCKETS = { ...polar(deg(50), 42) } as const;
export const ROCKET_LIST = [
  { dx: -5, dz: 0, h: 24, r: 1.5, hex: 0xf4f1ea, band: 0xd1495b },
  { dx: 3, dz: -4, h: 17, r: 1.2, hex: 0xe8edf2, band: 0x1f6f8b },
  { dx: 4, dz: 4, h: 12, r: 1.0, hex: 0xf2e3c6, band: 0xf2a541 },
] as const;
export const HOME = { ...polar(deg(148), 38), r: 8, h: 7 } as const;
/** The Saucer Spire: an observation deck on one column. */
export const SPIRE = { ...polar(deg(-176), 42), deckY: FAIR.y + 34, deckR: 9, coreR: 1.6 } as const;
export const SPIRE_LIFT = { period: 7 } as const;

/** The Felt Frontier puppet theatre, south of the pool, stage facing north. */
export const THEATRE = { ...polar(deg(90), 40), w: 12, d: 6, h: 9, stageY: 1.6 } as const;
/** The audience lawn between the pool and the stage. */
export const AUDIENCE = { x: THEATRE.x, z: THEATRE.z - 12, r: 11 } as const;

// ---- Builders' Row ----------------------------------------------------------------

/**
 * Six halls in an arc on the north side, one per builder. The halls are
 * built by index.ts; what is inside each one is `pavilions/` (one file per
 * builder, so a build only ever touches its own hall).
 */
export const HALL = { w: 10, d: 12, h: 5.6, door: 3.6, wall: 0.3 } as const;
export const HALL_THETAS = [-128, -108, -88, -68, -48, -28].map(deg);
export const HALL_R = 42;
/** A hall's centre and the way its door faces (toward the Orbitron). */
export function hallAt(i: number) {
  const th = HALL_THETAS[i];
  const c = polar(th, HALL_R);
  // The door faces the centre: local +z of the hall points inward.
  const yaw = Math.atan2(-Math.cos(th), -Math.sin(th));
  return { x: c.x, z: c.z, yaw, theta: th };
}
/** World to a hall's local frame (door at +z, back wall at -z). */
export function toHall(i: number, x: number, z: number) {
  const h = hallAt(i);
  const dx = x - h.x;
  const dz = z - h.z;
  const c = Math.cos(h.yaw);
  const s = Math.sin(h.yaw);
  // Inverse of a rotation about y by yaw: local = R(-yaw) * d.
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}
export function fromHall(i: number, lx: number, lz: number) {
  const h = hallAt(i);
  const c = Math.cos(h.yaw);
  const s = Math.sin(h.yaw);
  return { x: h.x + lx * c + lz * s, z: h.z - lx * s + lz * c };
}

// ---- The monorail ------------------------------------------------------------------

/** The Skyline Monorail: one loop round the grounds on pylons. */
export const RAIL = { y: FAIR.y + 7.6, speed: 9, dwell: 10, cars: 3, carLen: 7.2, gap: 0.6 } as const;
/** Control points of the loop (angle, radius), eased through as a closed spline. */
const RAIL_CTRL: Array<[number, number]> = [
  [-150, 60],
  [-120, 61],
  [-90, 62],
  [-60, 61],
  [-30, 58],
  [0, 60],
  [30, 61],
  [60, 57],
  [90, 60],
  [120, 58],
  [150, 60],
  [180, 58],
];
function catmull(p0: number, p1: number, p2: number, p3: number, t: number) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}
/** The loop as a dense polyline with cumulative lengths. Station at s = 0. */
export const RAIL_PATH: { pts: Array<[number, number]>; cum: number[]; len: number } = (() => {
  const ctrl = RAIL_CTRL.map(([a, r]) => {
    const p = polar(deg(a), r);
    return [p.x, p.z] as [number, number];
  });
  const n = ctrl.length;
  const pts: Array<[number, number]> = [];
  const per = 24;
  for (let i = 0; i < n; i++) {
    const p0 = ctrl[(i - 1 + n) % n];
    const p1 = ctrl[i];
    const p2 = ctrl[(i + 1) % n];
    const p3 = ctrl[(i + 2) % n];
    for (let k = 0; k < per; k++) {
      const t = k / per;
      pts.push([catmull(p0[0], p1[0], p2[0], p3[0], t), catmull(p0[1], p1[1], p2[1], p3[1], t)]);
    }
  }
  pts.push(pts[0]);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, cum, len: cum[cum.length - 1] };
})();
export const RAIL_LAP = RAIL_PATH.len / RAIL.speed;
export const RAIL_PERIOD = RAIL_LAP + RAIL.dwell;

/** A point on the loop at arc length s (wraps), with its heading (yaw, facing +s). */
export function railAt(s: number) {
  const L = RAIL_PATH.len;
  s = ((s % L) + L) % L;
  const { pts, cum } = RAIL_PATH;
  let lo = 0;
  let hi = cum.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (cum[m] <= s) lo = m;
    else hi = m;
  }
  const t = (s - cum[lo]) / Math.max(1e-6, cum[hi] - cum[lo]);
  const x = lerp(pts[lo][0], pts[hi][0], t);
  const z = lerp(pts[lo][1], pts[hi][1], t);
  const dx = pts[hi][0] - pts[lo][0];
  const dz = pts[hi][1] - pts[lo][1];
  // Yaw such that the model's local +z points along the travel direction.
  return { x, z, yaw: Math.atan2(dx, dz) };
}

/** Where the lead car's nose is along the loop at wall-clock seconds t. */
export function trainS(t: number) {
  const ph = ((t % RAIL_PERIOD) + RAIL_PERIOD) % RAIL_PERIOD;
  if (ph < RAIL.dwell) return 0;
  // Ease out of and into the station over the first and last 12 % of a lap.
  const u = (ph - RAIL.dwell) / RAIL_LAP;
  const e = 0.12;
  // A trapezoid speed profile normalised so the lap is exactly one loop.
  const total = 1 - e;
  let d: number;
  if (u < e) d = (u * u) / (2 * e);
  else if (u > 1 - e) d = total - ((1 - u) * (1 - u)) / (2 * e);
  else d = e / 2 + (u - e);
  return (d / total) * RAIL_PATH.len;
}
/** The station is at s = 0; the train stands there for `RAIL.dwell` each period. */
export function inStation(t: number) {
  const ph = ((t % RAIL_PERIOD) + RAIL_PERIOD) % RAIL_PERIOD;
  return ph < RAIL.dwell;
}
/** Seconds until the doors next open (0 while they are open). */
export function nextTrainIn(t: number) {
  const ph = ((t % RAIL_PERIOD) + RAIL_PERIOD) % RAIL_PERIOD;
  return ph < RAIL.dwell ? 0 : RAIL_PERIOD - ph;
}
/** Car k's centre (0 is the lead), along the loop behind the nose. */
export function carS(noseS: number, k: number) {
  return noseS - RAIL.carLen / 2 - k * (RAIL.carLen + RAIL.gap);
}
/** The station platform beside the track at s = 0 (outside the loop). */
export const STATION = (() => {
  const a = railAt(0);
  const out = { x: a.x - FAIR.x, z: a.z - FAIR.z };
  const m = Math.hypot(out.x, out.z);
  // The car that stops at the platform is the middle one.
  const mid = railAt(carS(0, 1));
  return {
    x: mid.x + (out.x / m) * 4.2,
    z: mid.z + (out.z / m) * 4.2,
    yaw: mid.yaw,
    /** Where you press E: the foot of the platform's stair tower. */
    kiosk: { x: mid.x + (out.x / m) * 9, z: mid.z + (out.z / m) * 9 },
  };
})();

// ---- The Felt Frontier (the puppet show) ------------------------------------------

export type Puppet = "buttons" | "lunetta" | "fuzz" | "stamp";
export const PUPPETS: Record<Puppet, { name: string; x: number }> = {
  buttons: { name: "Buttons", x: -3.6 },
  lunetta: { name: "Lunetta", x: 0 },
  fuzz: { name: "Fuzz", x: 3.6 },
  stamp: { name: "Inspector Stamp", x: 1.8 },
};

/** The show runs on the wall clock, every `SHOW.every` seconds, for `SHOW.len`. */
export const SHOW = { every: 180, offset: 20, len: 96 } as const;
export const SCRIPT: Array<{ at: number; who: Puppet; line: string }> = [
  { at: 2, who: "buttons", line: "Welcome, welcome, to the Fair of Tomorrow! I am Buttons, and I am mostly felt." },
  { at: 9, who: "lunetta", line: "And I am Lunetta, the moon. I came down for the weekend. The view from up there is all you lot." },
  { at: 17, who: "fuzz", line: "Fuzz here! Comet! I go very fast and I shed a lot." },
  { at: 23, who: "buttons", line: "Tomorrow is not something you wait for. Tomorrow is something you build!" },
  { at: 30, who: "lunetta", line: "With what, Buttons? You do not have thumbs." },
  { at: 35, who: "buttons", line: "With ideas! And glue! Mostly glue." },
  { at: 41, who: "fuzz", line: "I built a rocket out of a teapot! It went up! It also went sideways!" },
  { at: 48, who: "stamp", line: "HALT. Unauthorised imagination. This rocket is ON HOLD pending form 7-B." },
  { at: 56, who: "lunetta", line: "Oh no. Not the Bureau. Everybody, look busy and boring." },
  { at: 62, who: "buttons", line: "Inspector, what does form 7-B say?" },
  { at: 67, who: "stamp", line: "It says... 'How fun is this thing, on a scale of one to ten.'" },
  { at: 74, who: "fuzz", line: "ELEVEN!" },
  { at: 78, who: "stamp", line: "...Approved. Do not tell my supervisor." },
  { at: 84, who: "buttons", line: "Every pavilion on Builders' Row belongs to somebody who made something. Go and see!" },
  { at: 90, who: "lunetta", line: "Goodnight, Fair! Same time in three minutes. Lunar schedule." },
];
export type ShowState = { on: boolean; t: number; startsIn: number; line: (typeof SCRIPT)[number] | null; idx: number };
/** What the stage is doing at wall-clock seconds `now`. */
export function showAt(now: number): ShowState {
  const ph = (((now - SHOW.offset) % SHOW.every) + SHOW.every) % SHOW.every;
  if (ph >= SHOW.len) return { on: false, t: ph, startsIn: SHOW.every - ph, line: null, idx: -1 };
  let idx = -1;
  for (let i = 0; i < SCRIPT.length; i++) if (SCRIPT[i].at <= ph) idx = i;
  const line = idx >= 0 && ph - SCRIPT[idx].at < 6.5 ? SCRIPT[idx] : null;
  return { on: true, t: ph, startsIn: 0, line, idx };
}
/** Whether a puppet is up on the board at show time t (Stamp only during the raid). */
export function puppetUp(p: Puppet, t: number) {
  if (t < 0 || t >= SHOW.len) return false;
  if (p === "stamp") return t >= 46 && t < 82;
  return t >= 0.5 && t < SHOW.len - 2;
}

// ---- Things to press E at ----------------------------------------------------------

export const SPOTS: Array<{ id: string; x: number; z: number; r: number; emoji: string; verb: string; name: string; lines: string[] }> = [
  {
    id: "capsule",
    ...polar(deg(18), 34),
    r: 3.2,
    emoji: "🚀",
    verb: "Climb in the capsule",
    name: "Hall of Space",
    lines: [
      "Countdown simulator engaged. Ten, nine, eight... it is a simulator. You are still at the Fair.",
      "The capsule's checklist has one item: 'Have a nice time up there.'",
      "Through the porthole: a painted Earth, a painted Moon, and a real moth.",
    ],
  },
  {
    id: "kitchen",
    ...polar(deg(148), 34),
    r: 3.2,
    emoji: "🥪",
    verb: "Try the Kitchen of Tomorrow",
    name: "Home of Tomorrow",
    lines: [
      "The robot arm makes you a sandwich in four seconds. It is a very confident sandwich.",
      "The fridge of tomorrow already knows what you want. It wants it too.",
      "The dishwasher of tomorrow is a small cloud. It rains on the plates and apologises.",
    ],
  },
  {
    id: "orbitron",
    x: FAIR.x + ORBITRON.pool + 2.5,
    z: FAIR.z,
    r: 3,
    emoji: "⚛️",
    verb: "Read the plaque",
    name: "The Orbitron",
    lines: [
      "THE ORBITRON. Built so that everybody who came to the Fair could see the future spinning, and stop to look at it.",
      "Three orbits, three electrons, one very patient pylon. The nucleus is hollow. Please do not ask why it hums.",
    ],
  },
];
/** Where Buttons hands out a line when the show is off. */
export const BOOTH_KIOSK = { x: THEATRE.x - 8, z: THEATRE.z - 4, r: 3 } as const;

export const SPAWN = (() => {
  const p = polar(GATE_THETA, FAIR.r - 10);
  return { x: p.x, z: p.z, yaw: GATE_THETA + Math.PI / 2 };
})();

/** The plaza is flat: this is the floor everywhere on it. */
export function plazaY(x: number, z: number) {
  void x;
  void z;
  return FAIR.y;
}

/** A pick from a list by a number (the wall clock), so it varies without Math.random. */
export function pickLine(list: readonly string[], n: number) {
  return list[Math.abs(Math.floor(n)) % list.length];
}
