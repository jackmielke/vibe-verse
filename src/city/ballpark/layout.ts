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
 * Where the island's centre sits in the world: off the city's north-east
 * corner. It used to sit in front of the middle of the north shore (40, -275),
 * where it filled the view; Jack (Dec 9 2026) wanted it in a corner. Placida's
 * dock moved one avenue west (x = 100) to make room for its ferry.
 */
export const BALLPARK_AT: [number, number] = [190, -262];
/** The island's radius and the level of its field (above the surf-zone swell, like the circus). */
export const BALLPARK_R = 72;
export const GY = 2.8;

/** The causeway runs north along world x = 190 from the beach at the city's corner to the island's south rim. */
export const CAUSE_X = 0;
export const CAUSE_HALF = 4;
/** Local z where the causeway leaves the shore (world z = -178, the sand at the corner) and where it meets the rim. */
export const CAUSE_Z0 = -178 - BALLPARK_AT[1];
export const CAUSE_Z1 = BALLPARK_R - 1.5;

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

/** The scoreboard, out past the centre-field fence. */
export const BOARD = { x: -16, z: -64, w: 16, h: 8, y0: 4.5 } as const;

// ---- Where things are ---------------------------------------------------------------

/** On the island or its causeway (local), for the HUD and the music. */
export function nearBallpark(x: number, z: number) {
  return Math.hypot(x, z) < BALLPARK_R + 8 || (Math.abs(x - CAUSE_X) < CAUSE_HALF + 8 && z < 0 && z > CAUSE_Z0 - 6);
}
/** Close enough to the plate to step in (E). */
export const BOX_R = 4.5;
export function atPlate(x: number, z: number) {
  return Math.hypot(x - PLATE.x, z - PLATE.z) < BOX_R;
}

// ---- The pitch ----------------------------------------------------------------------

/** Release height over the mound and where the ball crosses the plate. */
export const RELEASE_Y = 1.9;
export const ZONE_Y = 0.85;
/** The windup, so you can see it coming. */
export const WINDUP = 1.3;
/** Between pitches, after the ball is dead. */
export const BETWEEN = 1.6;
/** From the press to the bat reaching the zone. */
export const SWING_LAG = 0.11;
/** Half the timing window: beyond this the bat misses. */
export const WINDOW = 0.16;

export interface Pitch {
  /** Metres per second, mound to plate. */
  speed: number;
  /** Seconds in flight. */
  flight: number;
  kind: "heater" | "meatball" | "changeup";
}

/** The pitch sequence for a round, from a seed: mostly meatballs, a heater or a changeup now and then. */
export function pitchFor(seed: number, n: number): Pitch {
  const r = hash(seed * 131 + n * 977);
  const kind: Pitch["kind"] = n < 2 ? "meatball" : r < 0.62 ? "meatball" : r < 0.84 ? "heater" : "changeup";
  const speed = kind === "heater" ? 27 : kind === "changeup" ? 19 : 23 + hash(seed + n * 7) * 1.5;
  return { speed, flight: (PLATE.z - MOUND.z) / speed, kind };
}

/** Where the pitched ball is, t seconds after release (local, y above the field). */
export function pitchAt(p: Pitch, t: number): [number, number, number] {
  const u = Math.max(0, t / p.flight);
  const z = MOUND.z + (PLATE.z - MOUND.z) * u;
  // A gentle arc: a little rise off the hand, settling into the zone.
  const y = RELEASE_Y + (ZONE_Y - RELEASE_Y) * u + Math.sin(Math.min(1, u) * Math.PI) * (p.kind === "changeup" ? 0.55 : 0.25) - Math.max(0, u - 1) * 1.2;
  return [MOUND.x + 0.1 * u, y, z];
}

function hash(n: number) {
  const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

// ---- Contact ------------------------------------------------------------------------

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
 * when the ball did (seconds): negative is early. Null is a whiff. `jitter`
 * is two numbers in 0..1 (random in play, fixed in tests).
 */
export function contact(err: number, jitter: [number, number] = [0.5, 0.5]): Hit | null {
  const a = Math.abs(err);
  if (a > WINDOW) return null;
  const q = 1 - Math.pow(a / WINDOW, 1.25);
  const ev = 21 + 20 * q + (jitter[0] - 0.5) * 2.4;
  // Square contact lifts it at about 28 degrees; a glancing one is a grounder
  // or a pop-up, depending on which way the bat caught it.
  const miss = 1 - q;
  const theta = ((28 + (jitter[1] - 0.5) * 6 + (jitter[0] < 0.5 ? -34 : 30) * miss * miss * 1.6) * Math.PI) / 180;
  // Lefty: early pulls it to right field (positive), late slices it to left.
  const phi = (-err / WINDOW) * ((52 * Math.PI) / 180) + (jitter[1] - 0.5) * 0.08;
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
    const tSea = landTime(h, -GY);
    const ds = vh * tSea;
    return { verdict: "splash", dist, feet, t: tSea, land: [PLATE.x + dx * ds, PLATE.z + dz * ds] };
  }
  return { verdict: "homer", dist, feet, t: tField, land };
}

// ---- A round ------------------------------------------------------------------------

/** Ten outs, like the real thing. A take is not an out; any swing that is not a homer is. */
export const OUTS = 10;
/** Big Sal's park record: hit more than this to win the Golden Bat. */
export const CHAMP = 8;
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
  if (homers >= 4) return "All-Star";
  if (homers >= 1) return "Rookie";
  return "Warming up";
}

export const SAVE_KEY = "city.ballpark";
