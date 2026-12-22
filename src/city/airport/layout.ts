/**
 * Vibe Airport, as numbers: where everything stands, where Vibe Air flies,
 * and every flight's path as a pure function of the flight clock.
 *
 * Nothing in here touches three's scene graph (it only borrows Vector3), so
 * the whole flight can be checked in node: `src/test/cityAirport.test.ts`.
 *
 * The airport is a sky island floating 40 m over the sea off Vibe City's
 * north-west shore. A causeway runs north from the end of the street at
 * x = -100 to the Sky Lift, a glass shaft that carries you up to the
 * forecourt. North is -z here, the same as everywhere in the city.
 *
 *                       N (-z)
 *     runway 36/18      apron        terminal  tower
 *     x -200..-176      x -168..-114 x -114..  -74
 *     z -376..-556                   -82
 *
 * Every flight leaves the same way: push back from Gate 1, taxi across the
 * apron to the south end of the runway and take off north, off the edge of
 * the island and out over open sea, then turn for wherever you bought a
 * ticket to. Between whiles a shuttle flies circuits out over the open sea
 * north of the airport. Vibe Air never goes near the carrier (that is the
 * jets' airspace) and never through an island: `airspace.ts` is the list.
 */
import * as THREE from "three";
import { blockedBy, CITY_TOWERS, inside, NO_FLY, type NoFly } from "./airspace";
import { frustum, type Solid } from "@/city/player/solids";

/** Height of the island's top: the apron, the runway, the terminal floor. */
export const GY = 42;
/** The causeway's deck down at sea level, where the Sky Lift starts. */
export const DECK = 2.2;

/** The island slab, world space. */
export const ISLE = { x0: -206, x1: -66, z0: -566, z1: -366 } as const;
/** How far the rock under the island hangs (it stops well above the sea). */
export const UNDER = 26;

/**
 * The island's slab and the rock hanging under it, as collision solids. The
 * rock is a rounded square 140 by 200 m tapering to a point UNDER metres
 * down (index.ts); round solids cannot be square, so it is three cones in a
 * row down its long axis, each a little inside the drawn rock. The slab band
 * (hull and earth, 5 m) is three short frusta over the same centres, kept
 * under the deck so the deck's own boxes are still the ground.
 */
export function airportSolids(): Solid[] {
  const cx = (ISLE.x0 + ISLE.x1) / 2;
  const cz = (ISLE.z0 + ISLE.z1) / 2;
  const hw = (ISLE.x1 - ISLE.x0) / 2;
  const hd = (ISLE.z1 - ISLE.z0) / 2;
  const r = hw * 0.85;
  const top = GY - 5;
  const out: Solid[] = [];
  for (const k of [-1, 0, 1]) {
    const z = cz + k * (hd - r);
    out.push(frustum(cx, z, GY - 0.6, top, r, r, `airport-slab-${k + 1}`, "both"));
    out.push(frustum(cx, z, top, top - UNDER * 0.9, r, 0, `airport-rock-${k + 1}`, "above"));
  }
  return out;
}

/** Runway 36/18: centre line, ends, half width. */
export const RUNWAY = { x: -188, z0: -556, z1: -376, half: 12 } as const;
/** The apron in front of the gates. */
export const APRON = { x0: -168, x1: -114, z0: -560, z1: -380 } as const;

/** The terminal's footprint and inner sections (north is -z). */
export const TERM = {
  x0: -114,
  x1: -82,
  /** South wall: the front doors. */
  zFront: -420,
  /** Check-in hall ends at the security partition. */
  zSecA: -438,
  /** The scanner wall: the one way airside. */
  zSecB: -456,
  /** North wall. */
  zBack: -500,
  h: 9,
} as const;
/** The doors in the front wall. */
export const DOORS = { x0: -104, x1: -92 } as const;
/** The queue's way in, west end of the first partition. */
export const QUEUE_IN = { x0: -113, x1: -106 } as const;
/** The walk-through scanner: the only gap in the scanner wall. */
export const SCANNER = { x0: -93.2, x1: -88.8, z: TERM.zSecB } as const;
/** Gate 1's desk, airside by the west windows. */
export const GATE_DESK = { x: -108.5, z: -484 } as const;
/** The duty-free counter, airside on the east side. */
export const DUTY_FREE_AT = { x: -86.2, z: -467 } as const;
/** The check-in desk where you can also buy a ticket (landside). */
export const CHECKIN = { x: -85.8, z: -428 } as const;
/** The control tower's base. */
export const TOWER = { x: -74, z: -398, h: 40 } as const;

/** The Sky Lift: a glass shaft just off the island's south edge. */
export const LIFT = { x: -100, z: -358, r: 2.4, ride: 6.5 } as const;
/** The causeway from the city street to the foot of the Sky Lift. */
export const CAUSEWAY = { x: -100, half: 4.5, z0: -181, z1: LIFT.z - 5 } as const;
/** Steps up from the city plate to GY. */
export const RAMP = { steps: 14, d: 1.0 } as const;

/** Gate 1: the parked airliner's centre and the way it faces (+x, nose in). */
export const GATE_PLANE = { x: -134, z: -484 } as const;
/** A second airliner parked for show at Gate 2. */
export const GATE2_PLANE = { x: -134, z: -535 } as const;

/** Airliner size. The model is built to these. */
export const PLANE = { length: 34, span: 32, cabinY: 2.9 } as const;

// ---- Where Vibe Air flies -------------------------------------------------------

export interface Destination {
  /** worldIndex POI key. */
  key: string;
  name: string;
  emoji: string;
  flight: string;
  /** Economy fare in ✦. Cargo is always free. */
  fare: number;
  /** One line on the board's blurb and the booking card. */
  blurb: string;
  /** What the captain says on the way down. */
  arrival: string;
  /** Where the plane levels off before the fade, relative to the destination. */
  approachUp: number;
}

export const DESTINATIONS: Destination[] = [
  { key: "mars", name: "Mars", emoji: "🔴", flight: "VA 404", fare: 40, blurb: "Red Planet International. Gremlins on the tarmac.", arrival: "Welcome to Mars. Local time is Tuesday, probably.", approachUp: 40 },
  { key: "moon", name: "The Moon", emoji: "🌕", flight: "VA 238", fare: 25, blurb: "Low gravity, high vibes. Jump responsibly.", arrival: "We have landed on the Moon. Please float to the exit.", approachUp: 34 },
  { key: "atlantis", name: "Atlantis", emoji: "🔱", flight: "VA 20K", fare: 30, blurb: "Seaplane service to the drowned city. Hold your breath.", arrival: "Splashdown! Atlantis is straight down. Swim safe.", approachUp: 30 },
  { key: "powder-peak", name: "Powder Peak", emoji: "⛷️", flight: "VA 6", fare: 15, blurb: "The ski world. Skis not included, snow included.", arrival: "Welcome to Powder Peak. It is cold. You were warned.", approachUp: 40 },
  { key: "vibe-star", name: "The Vibe Star", emoji: "⭐", flight: "VA 501", fare: 30, blurb: "Rebel defense station, second moon. Bring a blaster.", arrival: "Docking at the Vibe Star. May the vibes be with you.", approachUp: 36 },
  { key: "traders-galaxy", name: "Trader's Galaxy", emoji: "🌌", flight: "VA 99", fare: 35, blurb: "Groceries among the stars. Bring your own bag.", arrival: "Welcome to the galaxy. Aisle seven has the snacks.", approachUp: 36 },
  { key: "cardboard-island", name: "Vibe Island", emoji: "🏝️", flight: "VA 1", fare: 10, blurb: "Back to the lobby in the sky. The scenic route.", arrival: "Home sweet floating home. Jerry says hi.", approachUp: 38 },
];

/** Free if you cannot pay: you ride with the luggage. */
export const CARGO_LINE = "Cargo class: free, cozy, smells like suitcases.";

// ---- The flight ------------------------------------------------------------------

/** Seconds from boarding. */
export const T_PUSH = 3;
export const T_TAXI = 7;
export const T_LINEUP = 19;
export const T_ROLL = 22;
export const T_AIR = 30;

/** Where the plane leaves the ground and how it is going. */
const ROLL_LEN = 160;
const LIFTOFF_V = (2 * ROLL_LEN) / (T_AIR - T_ROLL); // m/s at rotate
const CLIMB = 0.22;

const smooth = (a: number, b: number, x: number) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/** The ground route from the gate to the runway's south end, as a polyline. */
const TAXI_PTS: Array<[number, number]> = [
  [GATE_PLANE.x - 16, GATE_PLANE.z], // after the push, nose to the south
  [GATE_PLANE.x - 16, -400],
  [GATE_PLANE.x - 28, RUNWAY.z1 - 10],
  [RUNWAY.x + 6, RUNWAY.z1 - 9],
  [RUNWAY.x, RUNWAY.z1 - 9],
];

function polyAt(pts: Array<[number, number]>, u: number, out: THREE.Vector3) {
  let total = 0;
  const seg: number[] = [];
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    seg.push(l);
    total += l;
  }
  let d = Math.min(1, Math.max(0, u)) * total;
  for (let i = 0; i < seg.length; i++) {
    if (d <= seg[i] || i === seg.length - 1) {
      const k = seg[i] > 0 ? Math.min(1, d / seg[i]) : 0;
      out.set(pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, GY, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k);
      return out;
    }
    d -= seg[i];
  }
  return out.set(pts[pts.length - 1][0], GY, pts[pts.length - 1][1]);
}

function hermite(out: THREE.Vector3, p0: THREE.Vector3, m0: THREE.Vector3, p1: THREE.Vector3, m1: THREE.Vector3, u: number) {
  const u2 = u * u;
  const u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;
  return out.set(
    p0.x * h00 + m0.x * h10 + p1.x * h01 + m1.x * h11,
    p0.y * h00 + m0.y * h10 + p1.y * h01 + m1.y * h11,
    p0.z * h00 + m0.z * h10 + p1.z * h01 + m1.z * h11,
  );
}

export interface FlightPlan {
  dest: Destination;
  /** Where the passenger steps out. */
  arrive: THREE.Vector3;
  /** The airborne route: waypoints and the velocity (m/s) at each. */
  pts: THREE.Vector3[];
  vel: THREE.Vector3[];
  /** Seconds from takeoff to each waypoint (legT[0] = 0). */
  legT: number[];
  /** The last waypoint and its velocity: the glide while the screen fades. */
  p1: THREE.Vector3;
  m1: THREE.Vector3;
  /** Seconds of airborne leg. */
  cruise: number;
  /** When the fade starts and when you are there. */
  tFade: number;
  tEnd: number;
}

/** Cruise speed between waypoints, m/s. */
const CRUISE_V = 72;

/**
 * Corridors round the city at cruise height, clear of every island and of
 * the carrier: north of the airport, out east past Vibe Island, round the
 * jets' airspace to the south-east, and down the west side.
 */
const VIA: Record<string, THREE.Vector3> = {
  north: new THREE.Vector3(-188, 150, -950),
  northEast: new THREE.Vector3(520, 200, -470),
  east: new THREE.Vector3(570, 200, 330),
  southEast: new THREE.Vector3(500, 160, 1080),
  west: new THREE.Vector3(-430, 200, -60),
  southWest: new THREE.Vector3(-420, 180, 520),
};
/** Which corridor joins which, so a route is a walk round the outside. */
const VIA_NEXT: Record<string, string[]> = {
  north: ["northEast", "west"],
  northEast: ["east"],
  east: ["southEast"],
  southEast: [],
  west: ["southWest"],
  southWest: [],
};
const ROUTES: string[][] = (() => {
  const out: string[][] = [[]];
  const walk = (path: string[]) => {
    out.push(path);
    for (const n of VIA_NEXT[path[path.length - 1]]) walk([...path, n]);
  };
  for (const k of ["north", "west", "northEast"]) walk([k]);
  return out;
})();

function routeTimes(pts: THREE.Vector3[], vel: THREE.Vector3[]) {
  const legT = [0];
  for (let i = 1; i < pts.length; i++) {
    const v = (vel[i - 1].length() + vel[i].length()) / 2;
    legT.push(legT[i - 1] + (pts[i].distanceTo(pts[i - 1]) * 1.06) / v);
  }
  return legT;
}

const hA = new THREE.Vector3();
const hB = new THREE.Vector3();
const hM0 = new THREE.Vector3();
const hM1 = new THREE.Vector3();
/** Position on the route `s` seconds after takeoff, and which way it is going. */
function routeAt(plan: Pick<FlightPlan, "pts" | "vel" | "legT">, s: number, pos: THREE.Vector3, fwd: THREE.Vector3) {
  const { pts, vel, legT } = plan;
  const n = pts.length - 1;
  let i = 0;
  while (i < n - 1 && s > legT[i + 1]) i++;
  const dur = legT[i + 1] - legT[i];
  const u = Math.min(1, Math.max(0, (s - legT[i]) / dur));
  hM0.copy(vel[i]).multiplyScalar(dur);
  hM1.copy(vel[i + 1]).multiplyScalar(dur);
  hermite(pos, pts[i], hM0, pts[i + 1], hM1, u);
  hermite(hA, pts[i], hM0, pts[i + 1], hM1, Math.min(1, u + 0.002));
  hermite(hB, pts[i], hM0, pts[i + 1], hM1, Math.max(0, u - 0.002));
  fwd.copy(hA).sub(hB);
  if (fwd.lengthSq() < 1e-10) fwd.copy(vel[i + 1]);
  fwd.normalize();
  return pos;
}

/** How many samples of the airborne route are inside a no-fly volume. */
function routeConflicts(plan: Pick<FlightPlan, "pts" | "vel" | "legT">, skip: string[]) {
  const p = new THREE.Vector3();
  const f = new THREE.Vector3();
  const end = plan.legT[plan.legT.length - 1];
  let hits = 0;
  for (let s = 0; s <= end; s += 0.25) {
    routeAt(plan, s, p, f);
    // Under 20 m, inside a no-fly volume, or pitched up or down like a rocket.
    if (p.y < 20 || Math.abs(f.y) > MAX_PITCH || blockedBy(p.x, p.y, p.z, skip, AIRSPACE)) hits++;
  }
  return hits;
}

const AIRSPACE: readonly NoFly[] = [...NO_FLY, CITY_TOWERS];
/** Steepest climb or descent an airliner should show, as the sine of the pitch (about 27 degrees). */
export const MAX_PITCH = 0.45;
/** Volumes no approach may enter, even when the destination is beside them. */
const NEVER: readonly string[] = ["VVS Daybreak"];

/** The no-fly volumes a destination sits in, which its own approach may enter. */
export function destinationSkips(arrive: THREE.Vector3): string[] {
  return AIRSPACE.filter((v) => !NEVER.includes(v.name) && inside(v, arrive.x, arrive.y, arrive.z, 40)).map((v) => v.name);
}

function buildPlan(dest: Destination, arrive: THREE.Vector3, via: string[], bearing: number) {
  const p0 = new THREE.Vector3(RUNWAY.x, GY + 0.5, RUNWAY.z1 - 9 - ROLL_LEN);
  const mids = via.map((k) => VIA[k]);
  const from = mids.length ? mids[mids.length - 1] : p0;
  // Level off a little short of the destination, coming at it from the
  // last corridor's side, turned by `bearing` if that side is blocked.
  const to = new THREE.Vector3(arrive.x - from.x, 0, arrive.z - from.z);
  const flat = Math.max(1, to.length());
  to.divideScalar(flat).applyAxisAngle(new THREE.Vector3(0, 1, 0), bearing);
  const back = Math.min(140, Math.max(60, flat * 0.3));
  const p1 = new THREE.Vector3(arrive.x - to.x * back, Math.max(arrive.y, 2) + dest.approachUp, arrive.z - to.z * back);
  const pts = [p0, ...mids.map((m) => m.clone()), p1];
  const vel: THREE.Vector3[] = pts.map((p, i) => {
    if (i === 0) return new THREE.Vector3(0, CLIMB, -1).normalize().multiplyScalar(LIFTOFF_V);
    if (i === pts.length - 1) return to.clone().setY(-0.08).normalize().multiplyScalar(CRUISE_V * 0.8);
    // Catmull-Rom: along the line from the waypoint before to the one after.
    return pts[i + 1].clone().sub(pts[i - 1]).setY(0).normalize().multiplyScalar(CRUISE_V);
  });
  if (!mids.length) {
    // One long leg: keep the speed up the way the old direct route did.
    const v = Math.max(LIFTOFF_V, p0.distanceTo(p1) / Math.min(26, Math.max(14, p0.distanceTo(p1) / 75)));
    vel[1].setLength(v * 0.8);
  }
  const legT = routeTimes(pts, vel);
  const cruise = legT[legT.length - 1];
  const tFade = T_AIR + cruise;
  const plan: FlightPlan = { dest, arrive: arrive.clone(), pts, vel, legT, p1, m1: vel[vel.length - 1].clone(), cruise, tFade, tEnd: tFade + 3.2 };
  return plan;
}

/**
 * Plan a flight to `arrive` (the destination's spot on the ground): the
 * shortest of the corridor routes, and approach sides, that stays out of
 * every no-fly volume but the destination's own.
 */
export function planFlight(dest: Destination, arrive: THREE.Vector3): FlightPlan {
  const skip = destinationSkips(arrive);
  const bearings = [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.2, -2.2, Math.PI];
  let best: FlightPlan | null = null;
  let bestScore = Infinity;
  for (const via of ROUTES) {
    for (const b of bearings) {
      const plan = buildPlan(dest, arrive, via, b);
      // A clear route always beats a blocked one; then the quickest wins,
      // with a nudge toward coming straight in.
      const score = routeConflicts(plan, skip) * 1e4 + plan.cruise + Math.abs(b) * 2;
      if (score < bestScore) {
        bestScore = score;
        best = plan;
      }
    }
  }
  return best!;
}

/** Whether a planned route stays clear of every no-fly volume (for tests). */
export function planIsClear(plan: FlightPlan) {
  return routeConflicts(plan, destinationSkips(plan.arrive)) === 0;
}

export type FlightPhase = "boarding" | "pushback" | "taxi" | "lineup" | "takeoff" | "cruise" | "arriving" | "done";

export function phaseAt(plan: FlightPlan, t: number): FlightPhase {
  if (t < T_PUSH) return "boarding";
  if (t < T_TAXI) return "pushback";
  if (t < T_LINEUP) return "taxi";
  if (t < T_ROLL) return "lineup";
  if (t < T_AIR) return "takeoff";
  if (t < plan.tFade) return "cruise";
  if (t < plan.tEnd) return "arriving";
  return "done";
}

/**
 * Where the plane's centre is at flight time `t`, and which way its nose
 * points (`fwd`, unit). Pure: seeking is the same as waiting.
 */
export function planeAt(plan: FlightPlan, t: number, pos: THREE.Vector3, fwd: THREE.Vector3) {
  if (t < T_PUSH) {
    pos.set(GATE_PLANE.x, GY, GATE_PLANE.z);
    fwd.set(1, 0, 0);
  } else if (t < T_TAXI) {
    // Tail first away from the gate, swinging the nose round to the south.
    const u = smooth(T_PUSH, T_TAXI, t);
    pos.set(GATE_PLANE.x - 16 * u, GY, GATE_PLANE.z - 6 * Math.sin(u * Math.PI));
    fwd.set(Math.cos(u * Math.PI * 0.5), 0, Math.sin(u * Math.PI * 0.5));
  } else if (t < T_LINEUP) {
    const u = (t - T_TAXI) / (T_LINEUP - T_TAXI);
    const e = u * u * (3 - 2 * u) * 0.5 + u * 0.5;
    polyAt(TAXI_PTS, e, pos);
    // Aim at a point a little ahead, so the nose rounds each corner.
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    polyAt(TAXI_PTS, Math.max(0, e - 0.01), b);
    polyAt(TAXI_PTS, Math.min(1, e + 0.03), a);
    if (a.distanceToSquared(b) > 1e-6) fwd.copy(a).sub(b).normalize();
    if (e < 0.02) fwd.set(0, 0, 1);
    // Swing onto the centre line facing north for the last stretch.
    const k = smooth(0.94, 1, e);
    if (k > 0) fwd.lerp(new THREE.Vector3(0, 0, -1), k).normalize();
  } else if (t < T_ROLL) {
    pos.set(RUNWAY.x, GY, RUNWAY.z1 - 9);
    fwd.set(0, 0, -1);
  } else if (t < T_AIR) {
    const s = t - T_ROLL;
    const a = (2 * ROLL_LEN) / ((T_AIR - T_ROLL) * (T_AIR - T_ROLL));
    const d = 0.5 * a * s * s;
    // Rotate over the last second and a half of the roll.
    const lift = smooth(T_AIR - 1.5, T_AIR, t) * 0.5;
    pos.set(RUNWAY.x, GY + lift, RUNWAY.z1 - 9 - d);
    fwd.set(0, smooth(T_AIR - 1.5, T_AIR, t) * CLIMB, -1).normalize();
  } else if (t < plan.tFade) {
    routeAt(plan, t - T_AIR, pos, fwd);
  } else {
    // Past the end: glide on along the final tangent while the screen fades.
    pos.copy(plan.p1);
    fwd.copy(plan.m1).normalize();
    pos.addScaledVector(fwd, (t - plan.tFade) * plan.m1.length() * 0.6);
  }
  return pos;
}

/** Bank angle (radians, right wing down positive) from how fast the heading is turning. */
export function bankAt(plan: FlightPlan, t: number) {
  if (t < T_AIR + 0.5) return 0;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const fa = new THREE.Vector3();
  const fb = new THREE.Vector3();
  planeAt(plan, t - 0.4, a, fa);
  planeAt(plan, t + 0.4, b, fb);
  const ya = Math.atan2(fa.x, fa.z);
  const yb = Math.atan2(fb.x, fb.z);
  let d = yb - ya;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return THREE.MathUtils.clamp(-d * 2.2, -0.6, 0.6) * smooth(T_AIR, T_AIR + 3, t);
}

// ---- The shuttle -----------------------------------------------------------------

/**
 * The carrier VVS Daybreak's flight deck (src/city/jets/show.ts CARRIER),
 * copied as numbers so this file stays free of the jets' code. Nothing of
 * Vibe Air's lands here any more (Jack, Dec 5: airliners on the jets' deck
 * made no sense); it stays as the line the tests keep the shuttle away from.
 */
export const DECK_LANE = { land: 190, cat: 194, bow: 520, stern: 800, top: 16 } as const;

const AIR_FINAL = 1100;
const legA = { p0: new THREE.Vector3(), m0: new THREE.Vector3(), p1: new THREE.Vector3(), m1: new THREE.Vector3() };
function leg(t: number, t0: number, t1: number, p0: THREE.Vector3, d0: THREE.Vector3, v0: number, p1: THREE.Vector3, d1: THREE.Vector3, v1: number, pos: THREE.Vector3, fwd: THREE.Vector3) {
  const dur = t1 - t0;
  legA.p0.copy(p0);
  legA.p1.copy(p1);
  legA.m0.copy(d0).normalize().multiplyScalar(v0 * dur);
  legA.m1.copy(d1).normalize().multiplyScalar(v1 * dur);
  const u = Math.min(1, Math.max(0, (t - t0) / dur));
  hermite(pos, legA.p0, legA.m0, legA.p1, legA.m1, u);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  hermite(a, legA.p0, legA.m0, legA.p1, legA.m1, Math.min(1, u + 0.002));
  hermite(b, legA.p0, legA.m0, legA.p1, legA.m1, Math.max(0, u - 0.002));
  fwd.copy(a).sub(b).normalize();
}

/**
 * The airborne lap, out over open sea north of the airport: climb out north,
 * drift east of the runway's line, a wide left turn at the top, and down the
 * runway's line on a long final. Nothing out there but water, so it never
 * crosses an island, the jets, the carrier or the Diamond's show.
 */
const LAP_PTS: Array<{ p: THREE.Vector3; d: THREE.Vector3; v: number }> = [
  { p: new THREE.Vector3(RUNWAY.x, GY + 15.4, RUNWAY.z1 - 24 - 180), d: new THREE.Vector3(0, CLIMB, -1), v: 36 },
  { p: new THREE.Vector3(-120, 130, -900), d: new THREE.Vector3(0.25, 0.1, -1), v: 52 },
  { p: new THREE.Vector3(250, 175, -1500), d: new THREE.Vector3(0.12, 0, -1), v: 58 },
  { p: new THREE.Vector3(250, 180, -1900), d: new THREE.Vector3(0, 0, -1), v: 58 },
  { p: new THREE.Vector3(31, 180, -2119), d: new THREE.Vector3(-1, 0, 0), v: 58 },
  { p: new THREE.Vector3(RUNWAY.x, 150, -1900), d: new THREE.Vector3(0, -0.05, 1), v: 54 },
  { p: new THREE.Vector3(RUNWAY.x, GY + 0.5 + AIR_FINAL * 0.06, RUNWAY.z0 + 8 - AIR_FINAL), d: new THREE.Vector3(0, -0.06, 1), v: 46 },
];
/** When the shuttle reaches each lap point, seconds into the lap. */
const LAP_T: number[] = (() => {
  const out = [54];
  for (let i = 1; i < LAP_PTS.length; i++) {
    const a = LAP_PTS[i - 1];
    const b = LAP_PTS[i];
    // Turns are arcs, not chords: a quarter circle is 11% longer than its chord.
    const turn = a.d.clone().setY(0).normalize().dot(b.d.clone().setY(0).normalize()) < 0.5 ? 1.11 : 1.03;
    out.push(out[i - 1] + (a.p.distanceTo(b.p) * turn) / ((a.v + b.v) / 2));
  }
  return out;
})();

/** One lap of the shuttle, seconds: land, turn, take off, round the sea, land. */
export const CIRCUIT_S = LAP_T[LAP_T.length - 1];

const S_AIR_FINAL = LAP_PTS[LAP_PTS.length - 1].p;

/**
 * The shuttle, from `Date.now()`, so everyone sees it in the same place.
 * It lands southbound on the sky airport's runway, turns on the pad, takes
 * off north off the island's edge, flies its lap out over the sea and comes
 * back down the runway's line to land again.
 */
export function circuitAt(nowSec: number, pos: THREE.Vector3, fwd: THREE.Vector3): boolean {
  const t = ((nowSec % CIRCUIT_S) + CIRCUIT_S) % CIRCUIT_S;
  const x = RUNWAY.x;
  const north = RUNWAY.z0;
  const south = RUNWAY.z1;
  if (t < 24) {
    // Final approach to the sky airport, 3.5 degrees.
    const u = t / 24;
    pos.lerpVectors(S_AIR_FINAL, new THREE.Vector3(x, GY + 0.5, north + 8), u);
    fwd.set(0, -0.06, 1).normalize();
    return true;
  }
  if (t < 34) {
    const s = (t - 24) / 10;
    const d = north + 8 + (south - 24 - (north + 8)) * (1 - (1 - s) * (1 - s));
    pos.set(x + 9 * smooth(0.6, 1, s), GY, d);
    fwd.set(0, 0, 1);
    return true;
  }
  if (t < 44) {
    const a = smooth(34, 44, t) * Math.PI;
    pos.set(x + Math.cos(a) * 9, GY, south - 24 + Math.sin(a) * 9);
    fwd.set(-Math.sin(a), 0, Math.cos(a));
    return true;
  }
  if (t < 54) {
    // Takeoff roll north, rotating near the island's far edge.
    const s = t - 44;
    const d = 0.5 * 3.6 * s * s;
    const lift = Math.max(0, d - 110) * CLIMB;
    pos.set(x - 9 * (1 - smooth(0, 4, s)), GY + lift, south - 24 - d);
    fwd.set(0, lift > 0 ? CLIMB : 0, -1).normalize();
    return true;
  }
  let i = 0;
  while (i < LAP_PTS.length - 2 && t > LAP_T[i + 1]) i++;
  const a = LAP_PTS[i];
  const b = LAP_PTS[i + 1];
  leg(t, LAP_T[i], LAP_T[i + 1], a.p, a.d, a.v, b.p, b.d, b.v, pos, fwd);
  return true;
}

/** Bank angle for the shuttle (radians, right wing down positive), from how fast it turns. */
export function circuitBank(nowSec: number): number {
  const a = new THREE.Vector3();
  const fa = new THREE.Vector3();
  const fb = new THREE.Vector3();
  circuitAt(nowSec - 0.4, a, fa);
  circuitAt(nowSec + 0.4, a, fb);
  const t = ((nowSec % CIRCUIT_S) + CIRCUIT_S) % CIRCUIT_S;
  if (t > 24 && t < 56) return 0;
  let d = Math.atan2(fb.x, fb.z) - Math.atan2(fa.x, fa.z);
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return THREE.MathUtils.clamp(-d * 2.2, -0.5, 0.5);
}

/** Whether the shuttle has its wheels down (near the runway). */
export function circuitGear(nowSec: number): boolean {
  const t = ((nowSec % CIRCUIT_S) + CIRCUIT_S) % CIRCUIT_S;
  return t < 58 || t > CIRCUIT_S - 10;
}

// ---- The security line -------------------------------------------------------------

export interface ScanResult {
  line: string;
  items: string[];
  extra: boolean;
}

const SCANS: ScanResult[] = [
  { line: "Sir, is that a cannon in your carry-on?", items: ["1 cannon (pocket size)", "3 snowballs, suspiciously round"], extra: false },
  { line: "Liquids over 100 ml? This is an entire ocean.", items: ["1 ocean", "1 rubber duck, wet"], extra: false },
  { line: "The scanner says you are 40% vibes. That is within limits.", items: ["40% vibes", "60% snacks"], extra: false },
  { line: "Please remove your shoes, your belt and your sense of urgency.", items: ["2 shoes", "1 belt", "1 sense of urgency (confiscated)"], extra: false },
  { line: "We found a penguin. He says he is with you.", items: ["1 penguin, calm", "1 fish, for the penguin"], extra: false },
  { line: "Random extra screening! Officer Beepo would like a closer look.", items: ["1 traveller", "0 problems"], extra: true },
  { line: "Fourteen rubber ducks. Carry on, captain.", items: ["14 rubber ducks"], extra: false },
  { line: "That pineapple is ticking. Oh, it is a watch. Carry on.", items: ["1 pineapple watch", "1 normal pineapple"], extra: false },
  { line: "Your bag contains a smaller bag, which contains a smaller bag.", items: ["bag", "bag", "bag", "a single grape"], extra: false },
  { line: "Beep. Boop. You are clear. Have a vibey flight.", items: ["nothing weird", "suspiciously nothing weird"], extra: false },
];

/** The scan for the n-th time somebody walks through, deterministic per seed. */
export function scanFor(n: number, seed = 0): ScanResult {
  const i = Math.abs((n * 7 + seed * 3) | 0) % SCANS.length;
  return SCANS[i];
}

export const SCAN_COUNT = SCANS.length;

// ---- The departures board ---------------------------------------------------------

const STATUSES = [
  "BOARDING",
  "ON TIME",
  "ON TIME",
  "DELAYED · GREMLINS",
  "GATE CHANGE · GATE ∞",
  "PILOT NAPPING",
  "ON TIME-ISH",
  "BOARDING · ALL VIBES",
  "DELAYED · MOON FULL",
  "NOW BOARDING ROW 1",
  "LAST CALL",
];

export interface BoardRow {
  time: string;
  flight: string;
  dest: string;
  gate: string;
  status: string;
}

/** The board's rows at wall-clock `ms` (local time on the page). */
export function boardRows(ms: number, n = 8): BoardRow[] {
  const d = new Date(ms);
  const base = Math.ceil((d.getHours() * 60 + d.getMinutes() + 1) / 5) * 5;
  const slot = Math.floor(ms / 300000);
  const rows: BoardRow[] = [];
  for (let i = 0; i < n; i++) {
    const dest = DESTINATIONS[(slot + i) % DESTINATIONS.length];
    const m = (base + i * 6) % 1440;
    const time = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    const status = i === 0 ? "BOARDING" : STATUSES[(slot * 5 + i * 3) % STATUSES.length];
    rows.push({ time, flight: dest.flight, dest: dest.name.toUpperCase(), gate: i % 3 === 2 ? "2" : "1", status });
  }
  return rows;
}

// ---- What the captain says ----------------------------------------------------------

export function captainLine(plan: FlightPlan, t: number, cargo: boolean): { headline: string; caption: string } {
  const d = plan.dest;
  const ph = phaseAt(plan, t);
  if (ph === "boarding") return { headline: `${d.flight} to ${d.name}`, caption: cargo ? "Boarding... the cargo hold. Mind the suitcases." : "Now boarding. Please find your seat, any seat, it is a vibe." };
  if (ph === "pushback") return { headline: "Pushback", caption: "Doors closed. Phones in airplane mode, or at least in vibe mode." };
  if (ph === "taxi") {
    if (t < 12) return { headline: "Taxiing", caption: "This is your captain speaking. I have done this many times. In a game." };
    return { headline: "Taxiing", caption: cargo ? "A suitcase has started talking to you. Ignore it." : "Your safety card is the one with the cartoon penguin on it." };
  }
  if (ph === "lineup") return { headline: "Cleared for takeoff", caption: "Vibe Tower: VA, runway three six, cleared for takeoff. Have fun." };
  if (ph === "takeoff") return { headline: "Takeoff!", caption: "Full power. Hold on to your snacks." };
  if (ph === "cruise") {
    const u = (t - T_AIR) / plan.cruise;
    if (u < 0.35) return { headline: `Climbing out`, caption: "We will be cruising at an altitude of very high." };
    if (u < 0.7) return { headline: `En route to ${d.name}`, caption: cargo ? "The in-flight meal in cargo is one peanut. It is a big peanut." : "Snacks are coming down the aisle. The pretzels are free. The vibes are free." };
    return { headline: `Descending`, caption: "Please return your seat to the upright and vibey position." };
  }
  return { headline: `${d.emoji} ${d.name}`, caption: d.arrival };
}
