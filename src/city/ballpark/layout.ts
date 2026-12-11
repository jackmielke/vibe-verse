/**
 * The Vibe Ballpark's plan and the arithmetic of a home run derby.
 *
 * Pure: no three.js, no DOM, so `src/test/cityBallpark.test.ts` can check that
 * the island stays clear of its neighbours, that a well timed swing clears
 * the fence, that a late one goes the other way, and what a round pays.
 *
 * Local coordinates: x east, z south, origin at the island's centre, metres.
 * The field faces north, out over the bay. The batter is a lefty, so a swing
 * that is a touch early is pulled to right field, where the wall is short
 * and the water starts right behind it: that is the splash hit.
 */

/**
 * Where the island's centre sits in the world. It floats (Jack, Dec 9 2026:
 * "I think the island should be floating"), south-west of the city, behind
 * the Opera House and Vibe Hill as you look out from downtown, on the way to
 * Trader Joe's Galaxy. It sat on the water off the north shore (40, -275),
 * then off the north-east corner (190, -262), before it took off.
 */
export const BALLPARK_AT: [number, number] = [-420, 330];
/** The island's radius and the level of its field above the island's own base. */
export const BALLPARK_R = 72;
export const GY = 2.8;
/** How high the whole island floats: its base is this far above the sea, the field GY above that. */
export const LIFT = 58;
/** The field's height in the world. */
export const FIELD_Y = LIFT + GY;

/** The gate's mouth in the rim, south of the plate (local x), where the Sky Lift docks. */
export const CAUSE_X = 0;
export const CAUSE_HALF = 4;

/**
 * The Sky Lift: a glowing beam from the summit of Vibe Hill up to the gate.
 * `ground` is the pad on the hill (world), `top` the dock at the gate (local).
 */
export const SKY_LIFT = {
  ground: { x: -304, y: 32.4, z: 152 },
  top: { x: CAUSE_X, z: BALLPARK_R - 4 },
  /** Seconds a ride takes, either way. */
  time: 9,
  /** How close counts as standing on a pad. */
  padR: 3.2,
} as const;

type V3 = [number, number, number];
/** The lift's path, world coordinates, as a cubic Bezier from the hill (0) to the gate (1). */
export function skyLiftPoints(): [V3, V3, V3, V3] {
  const g = SKY_LIFT.ground;
  const p0: V3 = [g.x, g.y + 0.2, g.z];
  const p3: V3 = [BALLPARK_AT[0] + SKY_LIFT.top.x, FIELD_Y + 0.05, BALLPARK_AT[1] + SKY_LIFT.top.z];
  const p1: V3 = [g.x, g.y + 34, g.z];
  const p2: V3 = [p3[0], p3[1] + 10, p3[2] + 46];
  return [p0, p1, p2, p3];
}
/** Where a rider is at u in 0..1 along the lift (eased at both ends). */
export function skyLiftAt(u: number): V3 {
  const t0 = Math.max(0, Math.min(1, u));
  const t = t0 * t0 * (3 - 2 * t0);
  const [a, b, c, d] = skyLiftPoints();
  const k = 1 - t;
  const w = [k * k * k, 3 * k * k * t, 3 * k * t * t, t * t * t];
  return [0, 1, 2].map((i) => w[0] * a[i] + w[1] * b[i] + w[2] * c[i] + w[3] * d[i]) as V3;
}

/** Home plate, and the mound 18.4 m (60 ft 6 in) north of it. */
export const PLATE = { x: 0, z: 36 } as const;
export const MOUND = { x: 0, z: PLATE.z - 18.4 } as const;
/** Bases are 27.4 m (90 ft) apart, the diamond turned 45 degrees. */
export const BASE_GAP = 27.4;

/** Spray angle: 0 is straight away to centre field (north), positive toward right field (east). */
export const FOUL = Math.PI / 4;
/** Fence distance from the plate down the lines and to centre. Right field is short: the bay is behind it. */
export const FENCE = { lf: 88, cf: 100, rf: 84 } as const;
export const FENCE_H = { lf: 3.4, cf: 3.0, rf: 2.4 } as const;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Unit vector (local x, z) along a spray angle. */
export function sprayDir(phi: number): [number, number] {
  return [Math.sin(phi), -Math.cos(phi)];
}

/** How far the fence is from the plate along this spray angle. */
export function fenceAt(phi: number): number {
  const t = Math.min(1, Math.abs(phi) / FOUL);
  return phi >= 0 ? lerp(FENCE.cf, FENCE.rf, t) : lerp(FENCE.cf, FENCE.lf, t);
}
export function fenceHeightAt(phi: number): number {
  const t = Math.min(1, Math.abs(phi) / FOUL);
  return phi >= 0 ? lerp(FENCE_H.cf, FENCE_H.rf, t) : lerp(FENCE_H.cf, FENCE_H.lf, t);
}

/** The stands: tiers on an arc round the plate, from down the right-field line round behind to the left-field line, with a gap behind the plate for the main gate. */
export const STANDS = {
  r0: 17,
  depth: 2,
  rise: 0.8,
  tiers: 7,
  /** Bearing from the plate (same sense as spray), each side. */
  from: (52 * Math.PI) / 180,
  to: (164 * Math.PI) / 180,
} as const;
export const standsOuter = () => STANDS.r0 + STANDS.depth * STANDS.tiers;

/**
 * The upper deck: a second bowl that overhangs the back of the lower one,
 * on a concourse slab, under a cantilevered canopy roof with the light
 * banks on it. It stops short of the gate so the way in stays open, and
 * short of the island's rim.
 */
export const UPPER = {
  r0: 24,
  depth: 2.3,
  tiers: 5,
  rise: 1.15,
  /** The concourse slab the deck sits on, above the field. */
  y0: 7.6,
  from: (54 * Math.PI) / 180,
  to: (148 * Math.PI) / 180,
  /** The canopy: its underside above the field, and how far it reaches in over the seats. */
  roof: 16.5,
  roofIn: 27,
  roofOut: 37,
} as const;
export const upperOuter = () => UPPER.r0 + UPPER.depth * UPPER.tiers;

/** The scoreboard, out past the centre-field fence. */
export const BOARD = { x: -16, z: -64, w: 16, h: 8, y0: 4.5 } as const;

// ---- Where things are ---------------------------------------------------------------

/** Over the island (local x, z), for the HUD and the music. Height is the caller's to check. */
export function nearBallpark(x: number, z: number) {
  return Math.hypot(x, z) < BALLPARK_R + 8;
}
/** Close enough to the plate to step in (E). */
export const BOX_R = 4.5;
export function atPlate(x: number, z: number) {
  return Math.hypot(x - PLATE.x, z - PLATE.z) < BOX_R;
}

// ---- The pitch ----------------------------------------------------------------------

/** Release height over the mound and where the ball crosses the plate. */
export const RELEASE_Y = 1.9;
/** The windup, so you can see it coming. */
export const WINDUP = 1.3;
/** Between pitches, after the ball is dead. */
export const BETWEEN = 1.6;
/** From the press to the bat reaching the zone. */
export const SWING_LAG = 0.11;
/** Half the timing window: beyond this the bat misses. */
export const WINDOW = 0.16;

/** The strike zone over the plate: half-width, and bottom and top above the field. */
export const ZONE = { x: 0.3, y0: 0.5, y1: 1.15 } as const;
export const ZONE_MID = (ZONE.y0 + ZONE.y1) / 2;

export type PitchKind = "meatball" | "heater" | "changeup" | "slider" | "curve";
export const PITCH_NAMES: Record<PitchKind, string> = {
  meatball: "Meatball",
  heater: "Heater",
  changeup: "Changeup",
  slider: "Slider",
  curve: "Curveball",
};

export interface Pitch {
  /** Metres per second, mound to plate. */
  speed: number;
  /** Seconds in flight. */
  flight: number;
  kind: PitchKind;
  /** Where it crosses the plate: x across (from the plate's middle) and height above the field. */
  loc: [number, number];
  /** How far it moves late (x, y), metres: the path aims off by this and bends back onto `loc`. */
  brk: [number, number];
}

/**
 * The pitch sequence for a round, from a seed. The first two are meatballs
 * down the middle; after that Robo-Ace mixes heaters, changeups, sliders
 * and curves, and paints corners, and some miss the zone (take those).
 */
export function pitchFor(seed: number, n: number): Pitch {
  const r = hash(seed * 131 + n * 977);
  const kind: PitchKind = n < 2 ? "meatball" : r < 0.3 ? "meatball" : r < 0.5 ? "heater" : r < 0.66 ? "changeup" : r < 0.84 ? "slider" : "curve";
  const speed = { meatball: 23, heater: 28, changeup: 19, slider: 24.5, curve: 21 }[kind] + (hash(seed + n * 7) - 0.5) * 1.2;
  const u = hash(seed * 17 + n * 31);
  const v = hash(seed * 29 + n * 53);
  const spread = kind === "meatball" ? 0.45 : 1.25;
  const loc: [number, number] = [(u - 0.5) * 2 * ZONE.x * spread, ZONE_MID + (v - 0.5) * (ZONE.y1 - ZONE.y0) * spread];
  // A slider sweeps toward the batter's side (+x, he is a lefty in the
  // right-hand box); a curve drops; a changeup fades down a little.
  const brk: [number, number] = kind === "slider" ? [0.55, -0.12] : kind === "curve" ? [0.12, -0.75] : kind === "changeup" ? [-0.1, -0.25] : [0, 0];
  return { speed, flight: (PLATE.z - MOUND.z) / speed, kind, loc, brk };
}

/** In the strike zone (a swing at anything else is a gamble; a take is free). */
export const inZone = (p: Pitch) => Math.abs(p.loc[0]) <= ZONE.x + 0.04 && p.loc[1] >= ZONE.y0 - 0.04 && p.loc[1] <= ZONE.y1 + 0.04;

/** Where the pitched ball is, t seconds after release (local, y above the field). */
export function pitchAt(p: Pitch, t: number): [number, number, number] {
  const u = Math.max(0, t / p.flight);
  const uu = Math.min(1, u);
  const ex = PLATE.x + p.loc[0];
  const ey = p.loc[1];
  // Aim off by the break and bend back onto the location: zero at both ends.
  const x = MOUND.x + (ex - p.brk[0] - MOUND.x) * uu + p.brk[0] * uu * uu + (u - uu) * (ex - MOUND.x + p.brk[0]);
  const y = RELEASE_Y + (ey - p.brk[1] - RELEASE_Y) * uu + p.brk[1] * uu * uu + Math.sin(uu * Math.PI) * (p.kind === "changeup" ? 0.4 : 0.22) - (u - uu) * 1.4;
  const z = MOUND.z + (PLATE.z - MOUND.z) * u;
  return [x, y, z];
}

function hash(n: number) {
  const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

// ---- Contact ------------------------------------------------------------------------

/** Holding the swing loads it: full power after this many seconds. */
export const LOAD_TIME = 0.6;
/** The contact ring's radius with no load (metres at the plate), and how much a full load shrinks it. */
export const SWEET = 0.16;
/** Past the ring the bat can still get a piece of it, weakly. */
export const REACH = 0.1;
export const windowFor = (power: number) => WINDOW * (1 - 0.3 * power);
export const sweetFor = (power: number) => SWEET * (1 - 0.35 * power);

export interface Hit {
  /** Exit speed (m/s), launch angle and spray angle (radians). */
  ev: number;
  theta: number;
  phi: number;
  /** 0..1, how square it was hit. */
  q: number;
}

/**
 * What the bat does to the ball. `err` is when the bat reached the zone minus
 * when the ball did (seconds): negative is early. `aim` is where the contact
 * ring was minus where the ball crossed (x across, y up, metres). `power` is
 * the load, 0 (a tap: big ring, wide window) to 1 (held: more distance, a
 * smaller ring and a tighter window). Null is a whiff. `jitter` is two
 * numbers in 0..1 (random in play, fixed in tests).
 */
export function contact(err: number, jitter: [number, number] = [0.5, 0.5], aim: [number, number] = [0, 0], power = 0): Hit | null {
  const w = windowFor(power);
  const a = Math.abs(err);
  if (a > w) return null;
  const r = sweetFor(power);
  const d = Math.hypot(aim[0], aim[1]);
  if (d > r + REACH) return null;
  const qt = 1 - a / w;
  const core = r * 0.35;
  const qa = d <= core ? 1 : Math.max(0, 1 - Math.pow((d - core) / (r - core + REACH), 1.4));
  const q = qt * qa;
  const ev = 18 + 16 * q + 9 * power * q + (jitter[0] - 0.5) * 2.4;
  // Square contact lifts it at about 28 degrees. Ring above the ball tops it
  // into the dirt; ring under it gets under it and skies it. A mistimed bat
  // glances it one way or the other.
  const miss = 1 - qt;
  const deg = 28 + (jitter[1] - 0.5) * 6 + (jitter[0] < 0.5 ? -34 : 30) * miss * miss * 1.6 - (aim[1] / (r + REACH)) * 38;
  const theta = (deg * Math.PI) / 180;
  // Lefty: early pulls it to right field (positive), late slices it to left.
  const phi = (-err / w) * ((52 * Math.PI) / 180) + (jitter[1] - 0.5) * 0.08 - aim[0] * 0.5;
  return { ev, theta: Math.max(-0.2, Math.min(1.25, theta)), phi, q };
}

export const G = 9.8;
/** Bat height at contact. */
export const CONTACT_Y = 0.9;

/** Where a batted ball is t seconds after contact (local, y above the field). Drag-free, which is what makes a homer read as a homer. */
export function flightAt(h: Hit, t: number): [number, number, number] {
  const [dx, dz] = sprayDir(h.phi);
  const vh = h.ev * Math.cos(h.theta);
  const d = vh * t;
  return [PLATE.x + dx * d, CONTACT_Y + h.ev * Math.sin(h.theta) * t - 0.5 * G * t * t, PLATE.z + dz * d];
}

/** When the ball comes down to height y (above the field). */
export function landTime(h: Hit, y = 0): number {
  const vy = h.ev * Math.sin(h.theta);
  const c = CONTACT_Y - y;
  return (vy + Math.sqrt(vy * vy + 2 * G * c)) / G;
}

/** Spray angle from which a homer clears into the cove rather than the bleachers. */
export const COVE_FROM = 0.12;
/** The outfield bleachers, from the left-field line round to the cove: top height at the back. */
export const BLEACH = { h: 8, back: BALLPARK_R - 3 } as const;

export type Verdict = "homer" | "splash" | "foul" | "out";
export interface Outcome {
  verdict: Verdict;
  /** Horizontal distance from the plate where it came down (metres), and that in feet. */
  dist: number;
  feet: number;
  /** Seconds until it lands (the field, or the sea for a splash hit). */
  t: number;
  /** Where it comes down (local x, z). */
  land: [number, number];
}

/** Over the fence, in the bay, foul, or caught. */
export function judge(h: Hit): Outcome {
  const [dx, dz] = sprayDir(h.phi);
  const vh = Math.max(0.01, h.ev * Math.cos(h.theta));
  const tField = landTime(h, 0);
  const dist = vh * tField;
  const land: [number, number] = [PLATE.x + dx * dist, PLATE.z + dz * dist];
  const feet = Math.round(dist * 3.281);
  if (Math.abs(h.phi) > FOUL) return { verdict: "foul", dist, feet, t: tField, land };
  const fence = fenceAt(h.phi);
  const tf = fence / vh;
  const yAtFence = CONTACT_Y + h.ev * Math.sin(h.theta) * tf - 0.5 * G * tf * tf;
  if (h.theta <= 0 || dist < fence || yAtFence < fenceHeightAt(h.phi)) return { verdict: "out", dist, feet, t: tField, land };
  // Over. Left of right-centre the outfield bleachers catch it; to right
  // field there is nothing behind the short wall but Vibe Cove.
  if (h.phi >= COVE_FROM && Math.hypot(land[0], land[1]) > BALLPARK_R - 1) {
    const tSea = landTime(h, -FIELD_Y);
    const ds = vh * tSea;
    return { verdict: "splash", dist, feet, t: tSea, land: [PLATE.x + dx * ds, PLATE.z + dz * ds] };
  }
  return { verdict: "homer", dist, feet, t: tField, land };
}

// ---- A round ------------------------------------------------------------------------

/** Five outs (Jack, Dec 9: ten was too many). A take is not an out; any swing that is not a homer is. */
export const OUTS = 5;
/** Big Sal's park record: hit more than this to win the Golden Bat. */
export const CHAMP = 4;
export const CHAMP_NAME = "Big Sal";

export const PAY = {
  homer: 2,
  splash: 3,
  /** Extra for 420 ft or more. */
  moonshot: 2,
  moonFeet: 420,
  champ: 20,
  /** Per device per day. */
  dayCap: 150,
} as const;

/** What a round pays before the daily cap. */
export function roundPay(hits: Array<{ verdict: Verdict; feet: number }>): number {
  let n = 0;
  let homers = 0;
  for (const h of hits) {
    if (h.verdict !== "homer" && h.verdict !== "splash") continue;
    homers++;
    n += PAY.homer;
    if (h.verdict === "splash") n += PAY.splash;
    if (h.feet >= PAY.moonFeet) n += PAY.moonshot;
  }
  if (homers > CHAMP) n += PAY.champ;
  return n;
}

export function rank(homers: number): string {
  if (homers > CHAMP) return "Derby Champion";
  if (homers === CHAMP) return `Tied ${CHAMP_NAME}`;
  if (homers >= 2) return "All-Star";
  if (homers >= 1) return "Rookie";
  return "Warming up";
}

export const SAVE_KEY = "city.ballpark";
