/**
 * Vibe Hill: every number, and everything that decides an outcome, as pure
 * functions (tested in src/test/cityCableCar.test.ts).
 *
 * A steep hill off the west shore, south of the marina. Two San Francisco
 * style cable cars run from a turntable downtown (the x = -60 crossing, in
 * the middle of the city) out along the z = 140 street and up the hill's main
 * street to a turntable on the summit, and down the hill's other street runs
 * the Crooked Street, eight hairpins between flower beds, which is a timed
 * race. Jack (Dec 9 2026) found the hill "random, off to the side"; starting
 * the line downtown is what folds it into the city.
 *
 * The cable street carries on the city's own street at z = 140 and the
 * Crooked Street the one at z = 100, so both read as the city going on up
 * the hill. World +x is east; the hill climbs toward -x.
 */
import { beachHeightAt, islandBed, shoreDist } from "@/city/ocean";

// ---- The hill ----------------------------------------------------------------------

/** Where the climb starts (the plate edge) and the summit plateau. */
export const HILL = {
  /** City plate edge: the streets run on from here. */
  xEdge: -181,
  /** Foot of the steep part. */
  xFoot: -204,
  /** Top of the steep part / east edge of the summit plateau. */
  xBrow: -292,
  /** West edge of the summit: the cliff starts here. */
  xCliff: -318,
  /** The cliff reaches the shore ledge here. */
  xSea: -331,
  /** Ground at the foot and on the summit. */
  footY: 1.4,
  topY: 32.4,
  /** The hill is full height between these z, falling away outside them. */
  z0: 84,
  z1: 174,
  /** Width of the fall-off (cliff/bank) either side. */
  fall: 12,
} as const;

/** Bounds of everything Vibe Hill owns, for "am I near it" tests. */
export const HILL_BOUNDS = { minX: -335, maxX: -181, minZ: HILL.z0 - HILL.fall - 2, maxZ: HILL.z1 + HILL.fall + 2 };

/** The rounded rectangle in ocean.ts SEA_ISLANDS: keep in step. */
export const HILL_ISLAND = { x: -262, z: 129, hx: 60, hz: 50, r: 4 };

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/**
 * The street's profile along x, as a table: the slope eases in at the foot
 * and out at the brow, so there is no kink to trip over, and is about 40% at
 * its steepest (San Francisco's steepest streets are 31 to 37%).
 */
const STEP = 0.25;
const PROFILE: Float32Array = (() => {
  const n = Math.ceil((HILL.xEdge - HILL.xSea) / STEP) + 2;
  const t = new Float32Array(n);
  // Slope shape over the steep part, before scaling.
  const climb = HILL.xFoot - HILL.xBrow;
  const shape = (d: number) => smooth(0, 9, d) * smooth(0, 11, climb - d) * (0.82 + 0.18 * Math.sin((d / climb) * Math.PI));
  // The ramp over the dune carries on into the climb and fades as it steepens.
  const ramp = (HILL.footY - 0.05) / (HILL.xEdge - HILL.xFoot);
  const fade = (d: number) => ramp * (1 - smooth(0, 9, d));
  let area = 0;
  let rampArea = 0;
  for (let d = 0; d < climb; d += STEP) {
    area += shape(d + STEP / 2) * STEP;
    rampArea += fade(d + STEP / 2) * STEP;
  }
  const k = (HILL.topY - HILL.footY - rampArea) / area;
  let y = 0.05;
  for (let i = 0; i < n; i++) {
    const x = HILL.xEdge - i * STEP;
    t[i] = y;
    const xm = x - STEP / 2;
    let s = 0;
    if (xm > HILL.xFoot) s = ramp;
    else if (xm > HILL.xBrow) s = k * shape(HILL.xFoot - xm) + fade(HILL.xFoot - xm);
    y += s * STEP;
  }
  return t;
})();

/** The summit-to-sea cliff, as a fraction of the summit height left. */
function cliffFrac(x: number) {
  return smooth(HILL.xSea, HILL.xCliff, x);
}

/** Ground height along the hill's streets (full height band), metres. */
export function profileAt(x: number): number {
  if (x >= HILL.xEdge) return 0.05;
  if (x <= HILL.xCliff) return LEDGE + (HILL.topY - LEDGE) * cliffFrac(x);
  const f = (HILL.xEdge - x) / STEP;
  const i = Math.floor(f);
  const a = PROFILE[i];
  const b = PROFILE[Math.min(PROFILE.length - 1, i + 1)];
  return a + (b - a) * (f - i);
}

/** Slope of the street along x (rise per metre walking west). */
export function slopeAt(x: number) {
  return (profileAt(x - 0.5) - profileAt(x + 0.5));
}

/** A rocky shore ledge round the island, just above the water. */
const LEDGE = 0.45;

/** How much of the full profile stands at this z (1 between z0 and z1). */
export function maskAt(z: number) {
  return smooth(HILL.z0 - HILL.fall, HILL.z0, z) * (1 - smooth(HILL.z1, HILL.z1 + HILL.fall, z));
}

/** What would be here without the hill: the plate, the sand, the ledge, or the sea. */
export function baseAt(x: number, z: number) {
  if (shoreDist(x, z) <= 0) return 0;
  const b = beachHeightAt(x, z);
  if (b !== null) return b;
  return islandBed(x, z) >= 0 ? LEDGE : -3;
}

/** Ground height anywhere on or around the hill. */
export function hillGround(x: number, z: number): number {
  const m = maskAt(z);
  const base = baseAt(x, z);
  if (m <= 0) return base;
  const p = x >= HILL.xEdge ? base : profileAt(x);
  // Never below what was there (the dune at the foot stays a dune).
  return Math.max(base, base + (p - base) * m);
}

/**
 * The walkable surface for the collision world, or null where the hill adds
 * nothing (so the beach and the sea answer as before).
 */
export function hillHeightAt(x: number, z: number): number | null {
  if (x > HILL_BOUNDS.maxX || x < HILL_BOUNDS.minX || z < HILL_BOUNDS.minZ || z > HILL_BOUNDS.maxZ) return null;
  if (maskAt(z) <= 0) return null;
  const h = hillGround(x, z);
  return h > 0.05 ? h : null;
}

// ---- The cable street ---------------------------------------------------------------

export const STREET = {
  z: 140,
  /** Road half-width (kerb to kerb). */
  road: 5.5,
  /** Pavement width each side. */
  walk: 3,
  /** The two tracks' centre lines. */
  tracks: [143.5, 136.5] as const,
  /** Rail gauge (3 ft 6 in) and the cable slot between the rails. */
  gauge: 1.07,
};

/**
 * The line: a turntable downtown, in the x = -60 crossing (a crossing is the
 * only place in the city street grid wide enough for one), and one on the
 * summit. From x0 to the plate edge the cars run on the flat city street, and
 * traffic queues behind them (`Traffic.brakeFor(.., "cable")` in City.tsx).
 */
export const LINE = {
  x0: -60,
  x1: -303,
  /** Seconds standing at each end (boarding, and the turntable spin). */
  dwell: 16,
  /**
   * Cruising speed, m/s. The real cable runs at 9.5 mph (4.25 m/s); ours runs
   * a little quicker since the line got four blocks longer, so a car still
   * leaves downtown about once a minute.
   */
  speed: 6,
  /** Seconds to get up to speed and to stop. */
  ease: 3,
  /** The turntable half-turn, in the middle of the dwell. */
  spin: 5,
};
export const LINE_LENGTH = LINE.x0 - LINE.x1;
/** Seconds moving, end to end (eased start and stop cost one `ease` in all). */
export const RUN = LINE_LENGTH / LINE.speed + LINE.ease;
export const CYCLE = 2 * (RUN + LINE.dwell);

export interface CarState {
  x: number;
  z: number;
  y: number;
  /** Heading: +1 means facing west (uphill), as yaw. */
  yaw: number;
  /** Pitch of the body on the hill, radians (nose up positive). */
  pitch: number;
  /** Speed along the street, m/s, signed (+ = uphill). */
  v: number;
  /** "bottom" / "top" while standing, null while moving. */
  at: "bottom" | "top" | null;
  /** Seconds until it leaves (standing) or arrives (moving). */
  secs: number;
  /** Heading for the summit (true) or the beach. */
  up: boolean;
}

/** Distance covered after t seconds of a run, with eased start and stop. */
function runDist(t: number) {
  const E = LINE.ease;
  const V = LINE.speed;
  const T = RUN;
  if (t <= 0) return 0;
  if (t >= T) return LINE_LENGTH;
  // Accelerate uniformly over E, cruise, decelerate over E.
  if (t < E) return (V / (2 * E)) * t * t;
  if (t > T - E) {
    const r = T - t;
    return LINE_LENGTH - (V / (2 * E)) * r * r;
  }
  return (V * E) / 2 + V * (t - E);
}
function runSpeed(t: number) {
  const E = LINE.ease;
  if (t <= 0 || t >= RUN) return 0;
  if (t < E) return (LINE.speed * t) / E;
  if (t > RUN - E) return (LINE.speed * (RUN - t)) / E;
  return LINE.speed;
}

/** Yaw that faces west (uphill) and east (downhill). Forward is (sin yaw, cos yaw). */
export const YAW_UP = -Math.PI / 2;
export const YAW_DOWN = Math.PI / 2;

/**
 * Where car `i` (0 or 1) is at wall-clock second `t`. Pure: every client
 * draws both cars in the same place. Car 1 runs half a cycle behind car 0,
 * so one is always leaving the summit as the other leaves the beach.
 */
export function carAt(t: number, i: number): CarState {
  const ph = (((t + (i ? CYCLE / 2 : 0)) % CYCLE) + CYCLE) % CYCLE;
  const z = STREET.tracks[i] ?? STREET.tracks[0];
  const D = LINE.dwell;
  let x: number;
  let yaw: number;
  let v = 0;
  let at: CarState["at"] = null;
  let secs: number;
  let up: boolean;
  const spinIn = (u: number) => smooth((D - LINE.spin) / 2, (D + LINE.spin) / 2, u);
  if (ph < D) {
    // At the bottom, turning from downhill to uphill.
    x = LINE.x0;
    at = "bottom";
    secs = D - ph;
    up = true;
    yaw = YAW_DOWN + (YAW_UP - YAW_DOWN) * spinIn(ph);
  } else if (ph < D + RUN) {
    const u = ph - D;
    x = LINE.x0 - runDist(u);
    v = runSpeed(u);
    secs = RUN - u;
    up = true;
    yaw = YAW_UP;
  } else if (ph < 2 * D + RUN) {
    const u = ph - D - RUN;
    x = LINE.x1;
    at = "top";
    secs = D - u;
    up = false;
    // Round the other way at the top, so it is a full turn per trip.
    yaw = YAW_UP - Math.PI * spinIn(u);
  } else {
    const u = ph - 2 * D - RUN;
    x = LINE.x1 + runDist(u);
    v = -runSpeed(u);
    secs = RUN - u;
    up = false;
    yaw = YAW_DOWN;
  }
  const y = profileAt(x);
  // The body follows the street: pitch from the slope under its two trucks.
  const rise = profileAt(x - 2.6) - profileAt(x + 2.6);
  const pitch = Math.atan2(rise, 5.2) * Math.cos(yaw - YAW_UP);
  return { x, z, y, yaw, pitch, v, at, secs, up };
}

// ---- The car --------------------------------------------------------------------------

export const CAR = {
  length: 8.4,
  width: 2.4,
  /** Deck top above the rail. */
  deckY: 0.78,
  /** Where a rider may stand, in the car's frame: x across, z along (running boards included). */
  deck: { x0: -1.5, x1: 1.5, z0: -3.9, z1: 3.9 },
  /** The enclosed cabin in the middle. */
  cabin: 1.8,
  /** Running boards start at this |x|. */
  board: 1.2,
};

export const BOARD_RADIUS = 6.5;

// ---- The Crooked Street ---------------------------------------------------------------

export const CROOKED = {
  z: 100,
  /** Half the road's width. */
  half: 2.6,
  /** How far the hairpins swing either side of the centre line. */
  swing: 8,
  /** The crooked block, top to bottom. */
  xTop: -284,
  xBot: -226,
  turns: 8,
  /** The straight run in at the top and out at the bottom. */
  xStart: -298,
  xEnd: -196,
};

/** Radius of the hairpins: seven half turns and two quarter turns fill the block. */
export const BEND_R = (CROOKED.xBot - CROOKED.xTop) / (2 * (CROOKED.turns - 1) + 2);

/**
 * The Crooked Street's centre line, top to bottom: a straight block in, a
 * quarter turn, seven hairpins (true half circles, so the bricks never fold
 * over on the inside of a bend), a quarter turn, a straight block out.
 * Sampled every half metre.
 */
export const CROOKED_PATH: ReadonlyArray<{ x: number; z: number }> = (() => {
  const C = CROOKED;
  const R = BEND_R;
  const out: Array<{ x: number; z: number }> = [];
  let x = C.xStart;
  let z = C.z;
  let h = 0; // heading: (cos h, sin h) in x, z
  const ds = 0.5;
  out.push({ x, z });
  const walk = (len: number, curv: number) => {
    const n = Math.max(1, Math.round(len / ds));
    const d = len / n;
    for (let i = 0; i < n; i++) {
      if (curv === 0) {
        x += Math.cos(h) * d;
        z += Math.sin(h) * d;
      } else {
        // Exact arc step.
        const h2 = h + curv * d;
        x += (Math.sin(h2) - Math.sin(h)) / curv;
        z -= (Math.cos(h2) - Math.cos(h)) / curv;
        h = h2;
      }
      out.push({ x, z });
    }
  };
  const top = C.z + C.swing - R;
  const bottom = C.z - C.swing + R;
  walk(C.xTop - C.xStart, 0);
  walk((Math.PI / 2) * R, 1 / R); // now heading +z
  walk(top - z, 0);
  for (let k = 0; k < C.turns - 1; k++) {
    const goingUp = k % 2 === 0; // heading +z into a bend at the top
    walk(Math.PI * R, goingUp ? -1 / R : 1 / R);
    if (k < C.turns - 2) walk(goingUp ? z - bottom : top - z, 0);
  }
  // Heading -z after the last bend: down to the line, a quarter turn out.
  walk(z - (C.z + R), 0);
  walk((Math.PI / 2) * R, 1 / R);
  walk(C.xEnd - x, 0);
  return out;
})();

/** Cumulative distance along the path at each sample. */
export const CROOKED_S: Float32Array = (() => {
  const s = new Float32Array(CROOKED_PATH.length);
  for (let i = 1; i < CROOKED_PATH.length; i++) {
    const a = CROOKED_PATH[i - 1];
    const b = CROOKED_PATH[i];
    s[i] = s[i - 1] + Math.hypot(b.x - a.x, b.z - a.z);
  }
  return s;
})();

/** Nearest point on the Crooked Street: distance off its centre line and how far along. */
export function crookedNearest(x: number, z: number): { d: number; s: number; i: number } {
  let best = Infinity;
  let bi = 0;
  let bt = 0;
  for (let i = 0; i < CROOKED_PATH.length - 1; i++) {
    const a = CROOKED_PATH[i];
    const b = CROOKED_PATH[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const L2 = dx * dx + dz * dz || 1;
    const t = clamp01(((x - a.x) * dx + (z - a.z) * dz) / L2);
    const px = a.x + dx * t - x;
    const pz = a.z + dz * t - z;
    const d2 = px * px + pz * pz;
    if (d2 < best) {
      best = d2;
      bi = i;
      bt = t;
    }
  }
  const s = CROOKED_S[bi] + (CROOKED_S[bi + 1] - CROOKED_S[bi]) * bt;
  return { d: Math.sqrt(best), s, i: bi };
}

// ---- The Crooked Street Dash ----------------------------------------------------------

export const DASH = {
  /** The start gate across the road at the top, and the finish at the bottom. */
  startX: -290,
  finishX: -210,
  /** Off the bricks by more than this (from the centre line) is off the road. */
  offRoad: CROOKED.half + 1.4,
  /** Seconds off the road before it counts, and the penalty each time. */
  offGrace: 0.6,
  penalty: 3,
  /** Every hairpin apex is a checkpoint: within this many metres of it. */
  checkR: 4.5,
  /** Give up after this long. */
  giveUp: 120,
  /** No run is faster than this (a kart flat out takes longer). */
  minTime: 6,
  pay: { finish: 8, record: 20, slowerThan: 60, dailyCap: 60 },
};

/** The hairpin apexes, top to bottom: the checkpoints. */
export const CHECKPOINTS: ReadonlyArray<{ x: number; z: number }> = (() => {
  const C = CROOKED;
  const out: Array<{ x: number; z: number }> = [];
  for (let k = 0; k < C.turns - 1; k++) {
    const up = k % 2 === 0;
    out.push({ x: C.xTop + 2 * BEND_R + 2 * BEND_R * k, z: C.z + (up ? 1 : -1) * (C.swing - 0.6) });
  }
  return out;
})();

/** Coins for a finished run, before the daily cap. */
export function dashPay(time: number, record: boolean) {
  if (time > DASH.pay.slowerThan) return 0;
  return record ? DASH.pay.record : DASH.pay.finish;
}
export function dashPayToday(ask: number, paidToday: number) {
  return Math.max(0, Math.min(ask, DASH.pay.dailyCap - paidToday));
}

// ---- The houses ------------------------------------------------------------------------

/** Painted Ladies: pastel bodies, white trim. */
export const PAINT = [0xa8d8c8, 0xf4b6c2, 0xc8b6e2, 0xf6e3a1, 0xa9cbea, 0xf7c59f, 0xd4e7a7, 0xe9a8a8, 0xb7e0e6, 0xf2d0e8];

export interface HouseSpec {
  x0: number;
  x1: number;
  /** Street-facing wall and the wall at the back. */
  zFront: number;
  zBack: number;
  /** Facing +z (north side of a street faces -z). */
  facing: 1 | -1;
  floor: number;
  top: number;
  bottom: number;
  paint: number;
  gable: boolean;
  bay: boolean;
  garage: boolean;
  seed: number;
}

/** Both rows of houses along the cable street, stepping up the hill. */
export const HOUSES: ReadonlyArray<HouseSpec> = (() => {
  const out: HouseSpec[] = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const rows: Array<{ front: number; back: number; facing: 1 | -1 }> = [
    { front: STREET.z + STREET.road + STREET.walk + 0.4, back: STREET.z + STREET.road + STREET.walk + 12.4, facing: -1 },
    { front: STREET.z - STREET.road - STREET.walk - 0.4, back: STREET.z - STREET.road - STREET.walk - 12.4, facing: 1 },
  ];
  for (const row of rows) {
    let x = -208;
    let n = 0;
    while (x > HILL.xBrow + 2) {
      const w = 6.2 + rnd() * 1.6;
      const x0 = x - w;
      const x1 = x;
      const lo = Math.min(profileAt(x0), profileAt(x1));
      const hi = Math.max(profileAt(x0), profileAt(x1));
      const floor = profileAt((x0 + x1) / 2) + 0.35;
      const storeys = rnd() < 0.35 ? 3 : 2;
      out.push({
        x0: x0 + 0.08,
        x1: x1 - 0.08,
        zFront: row.front,
        zBack: row.back,
        facing: row.facing,
        floor,
        top: Math.max(floor, hi) + 1.2 + storeys * 3.3,
        bottom: lo - 2.5,
        paint: PAINT[(n * 3 + (row.facing > 0 ? 5 : 0)) % PAINT.length],
        gable: rnd() < 0.5,
        bay: rnd() < 0.8,
        garage: rnd() < 0.45,
        seed: Math.floor(rnd() * 1e6),
      });
      x = x0;
      n++;
    }
  }
  return out;
})();

// ---- Places ------------------------------------------------------------------------------

/** At the foot of the hill, looking up the street. */
export const SPAWN = { x: -186, z: 140, yaw: -Math.PI / 2 };
/** The ticket booth at the foot of the hill (on the beach, where the climb starts). */
export const FOOT_BOOTH_X = -193;

/** Half-width of a city street, kerb to kerb, for where you step off downtown. */
export const CITY_STREET_HALF = 6;

// ---- Landmarks on the hill -----------------------------------------------------------------

/** The Vibe Lookout: a white tower on the summit plaza, seen from downtown. */
export const LOOKOUT = { x: -309, z: 121, r: 3.1, h: 24 };

/**
 * Big white letters on the hill's north face, reading VIBE CITY to anybody
 * looking south from the bay, the pier, the bridge or the marina. They step
 * up the slope with the ground. Reading left to right from the north means x
 * decreasing, so the V is at the east end.
 */
export const HILL_LETTERS = { text: "VIBE CITY", xStart: -228, pitch: 7.4, z: 78.5, cell: 0.85 };
/** On the summit by the top of the Crooked Street. */
export const SUMMIT = { x: -300, z: 112, yaw: Math.PI / 2 };
/** The race's start line, on the plateau at the top of the Crooked Street. */
export const DASH_START = { x: -295, z: CROOKED.z, yaw: Math.PI / 2 };
