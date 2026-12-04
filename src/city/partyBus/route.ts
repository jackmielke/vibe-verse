/**
 * The Party Bus timetable, as pure functions of the wall clock.
 *
 * One bus runs a loop of Vibe City's streets and stops at four sights. Where
 * it is depends only on the time, so every player sees the same bus at the
 * same corner without a single packet, a friend who opens the link lands on
 * the bus where it really is, and a script can `seek` instead of waiting
 * (under SwiftShader a minute of wall clock is a handful of frames).
 *
 * The loop, on the street centrelines (x and z are multiples of the city's
 * 40 m pitch, offset by half a block):
 *
 *     (-100,-60) east along z=-60 past the Empire State  -> (100,-60)
 *     south along x=100 past the Space Needle            -> (100, 60)
 *     west along z=60 past the Eiffel Tower              -> ( 20, 60)
 *     north along x=20                                   -> ( 20, 20)
 *     west along z=20 past the plaza and the police HQ   -> (-100,20)
 *     north along x=-100, home                           -> (-100,-60)
 *
 * It never touches z=-20, which is the parade's street. It drives in the
 * right-hand lane like the traffic does (`street * 0.22` off the centreline),
 * so its kerb side is always the right, and that is where you step off.
 *
 * Nothing in here knows about three.
 */

export interface BusStop {
  id: string;
  name: string;
  /** What the tour guide says pulling in. */
  line: string;
  /** Distance along the loop where the bus stands, metres. Filled in below. */
  s: number;
}

/** Centreline corners, in driving order. */
const CORNERS: Array<[number, number]> = [
  [-100, -60],
  [100, -60],
  [100, 60],
  [20, 60],
  [20, 20],
  [-100, 20],
];

/** Same offset the traffic uses for its lanes (12 m street × 0.22). */
export const LANE = 2.64;
/** How round the corners are, metres. */
const FILLET = 7;
/** Top speed, metres a second (about 30 km/h: a tour, not a getaway). */
export const VMAX = 8.5;
/** Pulling away and braking, m/s². */
const ACCEL = 1.7;
/** Seconds standing at each stop with the doors open. */
export const DWELL = 14;

interface Pt { x: number; z: number }

/** The lane, as a dense polyline with cumulative length. */
function buildPath(): { pts: Pt[]; cum: number[]; length: number } {
  const n = CORNERS.length;
  // Each edge pushed to its right-hand side.
  const edges = CORNERS.map((a, i) => {
    const b = CORNERS[(i + 1) % n];
    const dx = Math.sign(b[0] - a[0]);
    const dz = Math.sign(b[1] - a[1]);
    // Right of heading (dx, dz) in three's top view is (-dz, dx).
    return { dx, dz, ox: -dz * LANE, oz: dx * LANE, a, b };
  });
  // Offset corner i is where edge i-1 meets edge i.
  const corner = (i: number): Pt => {
    const e0 = edges[(i - 1 + n) % n];
    const e1 = edges[i];
    const c = CORNERS[i];
    // One edge is vertical, the other horizontal: take x from the vertical.
    const x = e0.dx === 0 ? c[0] + e0.ox : c[0] + e1.ox;
    const z = e0.dz === 0 ? c[1] + e0.oz : c[1] + e1.oz;
    return { x, z };
  };
  const pts: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const p = corner(i);
    const din = edges[(i - 1 + n) % n];
    const dout = edges[i];
    const a = { x: p.x - din.dx * FILLET, z: p.z - din.dz * FILLET };
    const b = { x: p.x + dout.dx * FILLET, z: p.z + dout.dz * FILLET };
    // A quadratic Bezier through the corner is close enough to an arc here.
    const STEPS = 10;
    for (let k = 0; k <= STEPS; k++) {
      const t = k / STEPS;
      const u = 1 - t;
      pts.push({
        x: u * u * a.x + 2 * u * t * p.x + t * t * b.x,
        z: u * u * a.z + 2 * u * t * p.z + t * t * b.z,
      });
    }
  }
  pts.push({ ...pts[0] });
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  }
  return { pts, cum, length: cum[cum.length - 1] };
}

const PATH = buildPath();
export const LOOP_LENGTH = PATH.length;

/** Point on the lane at distance `s` (wraps). */
export function pointAt(s: number): Pt {
  const L = PATH.length;
  const d = ((s % L) + L) % L;
  const { pts, cum } = PATH;
  let lo = 0;
  let hi = cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= d) lo = mid;
    else hi = mid;
  }
  const seg = cum[hi] - cum[lo] || 1;
  const f = (d - cum[lo]) / seg;
  return { x: pts[lo].x + (pts[hi].x - pts[lo].x) * f, z: pts[lo].z + (pts[hi].z - pts[lo].z) * f };
}

/** Heading at `s`, as a three.js yaw (0 faces +z), smoothed over a wheelbase. */
export function yawAt(s: number): number {
  const a = pointAt(s - 2);
  const b = pointAt(s + 2);
  return Math.atan2(b.x - a.x, b.z - a.z);
}

/** Nearest distance along the loop to a point (coarse, for placing stops). */
export function nearestS(x: number, z: number): number {
  let best = 0;
  let bestD = Infinity;
  for (let s = 0; s < PATH.length; s += 0.25) {
    const p = pointAt(s);
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

export const STOPS: BusStop[] = [
  { id: "empire", name: "Empire State", line: "On your right, the Empire State. A hundred and two floors of pure vibes.", s: nearestS(-40, -57.36) },
  { id: "needle", name: "Space Needle", line: "Space Needle! Tallest snack bar in Vibe City. Wave at the people up top.", s: nearestS(97.36, -40) },
  { id: "eiffel", name: "Eiffel Tower", line: "Bonjour! The Eiffel Tower, shipped over from Paris in one very big box.", s: nearestS(40, 57.36) },
  { id: "plaza", name: "Vibe Plaza", line: "Vibe Plaza, the heart of the city. Hop off, or grab your friends and keep partying.", s: nearestS(0, 17.36) },
];

/** Seconds to cover `d` metres from standing to standing. */
export function travelTime(d: number): number {
  const da = (VMAX * VMAX) / (2 * ACCEL);
  if (d <= 2 * da) return 2 * Math.sqrt(d / ACCEL);
  return 2 * (VMAX / ACCEL) + (d - 2 * da) / VMAX;
}

/** Distance covered `t` seconds into a leg of length `d`, and the speed then. */
function profile(d: number, t: number): { x: number; v: number } {
  const T = travelTime(d);
  const da = (VMAX * VMAX) / (2 * ACCEL);
  if (t <= 0) return { x: 0, v: 0 };
  if (t >= T) return { x: d, v: 0 };
  if (d <= 2 * da) {
    const half = T / 2;
    const vp = ACCEL * half;
    if (t < half) return { x: 0.5 * ACCEL * t * t, v: ACCEL * t };
    const r = T - t;
    return { x: d - 0.5 * ACCEL * r * r, v: vp - ACCEL * (t - half) };
  }
  const ta = VMAX / ACCEL;
  if (t < ta) return { x: 0.5 * ACCEL * t * t, v: ACCEL * t };
  if (t < T - ta) return { x: da + (t - ta) * VMAX, v: VMAX };
  const r = T - t;
  return { x: d - 0.5 * ACCEL * r * r, v: ACCEL * r };
}

/** Length of the leg from stop i to stop i+1. */
export function legLength(i: number): number {
  const a = STOPS[i].s;
  const b = STOPS[(i + 1) % STOPS.length].s;
  return (((b - a) % LOOP_LENGTH) + LOOP_LENGTH) % LOOP_LENGTH;
}

const LEGS = STOPS.map((_, i) => ({ d: legLength(i), T: travelTime(legLength(i)) }));
/** One full loop, seconds. */
export const CYCLE = LEGS.reduce((n, l) => n + DWELL + l.T, 0);

export interface BusState {
  x: number;
  z: number;
  yaw: number;
  /** Distance along the loop. */
  s: number;
  /** Metres a second, forward. */
  v: number;
  /** Index of the stop it is standing at, or null while driving. */
  at: number | null;
  /** The stop it is heading for (or standing at). */
  next: number;
  /** Seconds until it leaves (standing) or arrives (driving). */
  secs: number;
  /** 0..1 how open the doors are. */
  doors: number;
}

/** Where the bus is at `t` seconds of wall clock. */
export function busAt(t: number): BusState {
  let r = ((t % CYCLE) + CYCLE) % CYCLE;
  for (let i = 0; i < STOPS.length; i++) {
    const leg = LEGS[i];
    if (r < DWELL) {
      const s = STOPS[i].s;
      const p = pointAt(s);
      const doors = Math.max(0, Math.min(1, Math.min(r, DWELL - r) / 1.2));
      return { x: p.x, z: p.z, yaw: yawAt(s), s, v: 0, at: i, next: i, secs: DWELL - r, doors };
    }
    r -= DWELL;
    if (r < leg.T) {
      const pr = profile(leg.d, r);
      const s = STOPS[i].s + pr.x;
      const p = pointAt(s);
      return { x: p.x, z: p.z, yaw: yawAt(s), s: ((s % LOOP_LENGTH) + LOOP_LENGTH) % LOOP_LENGTH, v: pr.v, at: null, next: (i + 1) % STOPS.length, secs: leg.T - r, doors: 0 };
    }
    r -= leg.T;
  }
  // Floating-point tail of the cycle: standing at the first stop.
  const p = pointAt(STOPS[0].s);
  return { x: p.x, z: p.z, yaw: yawAt(STOPS[0].s), s: STOPS[0].s, v: 0, at: 0, next: 0, secs: DWELL, doors: 0 };
}

/** The next clock time (>= t) at which the bus pulls in to stop `i`. */
export function arrivalAfter(t: number, i: number): number {
  let start = 0;
  for (let k = 0; k < i; k++) start += DWELL + LEGS[k].T;
  const base = Math.floor(t / CYCLE) * CYCLE + start;
  return base >= t ? base : base + CYCLE;
}
