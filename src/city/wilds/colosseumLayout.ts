/**
 * The Colosseum on The Wilds' savanna: the plan, the floor you walk on, and
 * the chariot race's physics. Pure numbers, no three.js, tested in
 * `src/test/cityColosseum.test.ts`.
 *
 * World x east, z south, y up. The amphitheatre is a set of nested ellipses
 * round the arena, measured by `s`, the offset outward from the arena's edge
 * (0 at the podium, `OUTER` at the outer wall's face). Its long axis runs
 * east-west, with a gate cut through the seats at each end. The north side
 * stands to its full four storeys; the south side is a ruin of two, so from
 * the trail you look in over it, as at the real one.
 */

export const COL = { x: 595, z: -20, y: 4.0 } as const;
/** The arena (the sand): half axes. */
export const ARENA = { a: 30, b: 20 } as const;
/** Offsets outward from the arena's edge. */
export const PODIUM = { s: 1.3, h: 2.0 } as const;
export const SEATS = { rows: 20, depth: 0.8, rise: 0.5 } as const;
export const TERRACE_S0 = PODIUM.s + SEATS.rows * SEATS.depth; // 17.3
export const WALL_S0 = 19.6;
export const OUTER = 22.2;
/** The outer wall's height: four storeys on the north side, two where it has fallen. */
export const STOREY = [6.6, 6.4, 6.4, 4.6] as const;
export const WALL_FULL = STOREY[0] + STOREY[1] + STOREY[2] + STOREY[3];
export const WALL_RUIN = STOREY[0] + STOREY[1] + 0.6;
/** Half width of the gate cut at each end of the long axis. */
export const GATE_HW = 2.5;
/** Bays (arches) round the outer wall. */
export const BAYS = 76;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const smooth = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

/** The offset s of a point (local to the centre) from the arena's edge: negative inside the arena. */
export function offsetAt(lx: number, lz: number): number {
  const ax = Math.abs(lx);
  const az = Math.abs(lz);
  const f = (s: number) => (ax / (ARENA.a + s)) ** 2 + (az / (ARENA.b + s)) ** 2 - 1;
  // f falls as s grows; bracket and bisect.
  let lo = -ARENA.b + 0.01;
  let hi = 80;
  if (f(lo) < 0) return lo;
  for (let i = 0; i < 26; i++) {
    const m = (lo + hi) / 2;
    if (f(m) > 0) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

/** The point at offset s and angle t (radians, 0 = east, going toward +z). */
export function ringPoint(s: number, t: number): [number, number] {
  return [COL.x + Math.cos(t) * (ARENA.a + s), COL.z + Math.sin(t) * (ARENA.b + s)];
}

/** How much of the outer wall still stands at angle t: 1 on the north side, 0 on the ruined south. */
export function standing(t: number): number {
  // North is -z, so sin(t) < 0. A ragged edge either side of the fall.
  const n = -Math.sin(t);
  const rag = 0.18 * Math.sin(t * 23) + 0.1 * Math.sin(t * 57 + 1);
  return smooth(-0.35, 0.05, n + rag);
}

/** The top of the outer wall at angle t. */
export function wallTop(t: number) {
  return COL.y + lerp(WALL_RUIN, WALL_FULL, standing(t));
}

/** Is a point in one of the two gate cuts (along the long axis, through seats and wall)? */
export function inGate(lx: number, lz: number) {
  return Math.abs(lz) < GATE_HW && Math.abs(lx) > ARENA.a - 2;
}

/** The arena's sand, just over the ground. */
export const FLOOR_Y = COL.y + 0.15;

/** The height of a seat row's top at offset s (rows climb from the podium to the terrace). */
export function seatTop(s: number) {
  if (s < PODIUM.s) return FLOOR_Y + PODIUM.h;
  const row = Math.min(SEATS.rows - 1, Math.floor((s - PODIUM.s) / SEATS.depth));
  return FLOOR_Y + PODIUM.h + (row + 1) * SEATS.rise;
}
export const TERRACE_Y = FLOOR_Y + PODIUM.h + SEATS.rows * SEATS.rise;

/**
 * The Colosseum's floor for City's `analyticHeightAt`: the sand, the
 * podium, the rows of seats, the terrace and the top of the wall. Null
 * outside its footprint.
 */
export function colosseumHeight(x: number, z: number): number | null {
  const lx = x - COL.x;
  const lz = z - COL.z;
  if (Math.abs(lx) > ARENA.a + OUTER + 1 || Math.abs(lz) > ARENA.b + OUTER + 1) return null;
  const s = offsetAt(lx, lz);
  if (s > OUTER) return null;
  if (s < 0 || inGate(lx, lz)) return FLOOR_Y;
  if (s < TERRACE_S0) return seatTop(s);
  if (s < WALL_S0) return TERRACE_Y;
  return wallTop(Math.atan2(lz / (ARENA.b + s), lx / (ARENA.a + s)));
}

/** The ground round it is levelled to `COL.y`; how much (1 inside, 0 far out). */
export function colosseumApron(x: number, z: number) {
  const lx = x - COL.x;
  const lz = z - COL.z;
  const d = Math.hypot(lx / (ARENA.a + OUTER), lz / (ARENA.b + OUTER));
  return 1 - smooth(1.05, 1.45, d);
}

/**
 * A body that ends up inside the stone (walked from the gate cut into the
 * side of the seats, or into the outer wall) goes back out the way it is
 * nearest: into the cut, onto the terrace, into the arena or outside.
 */
export function colosseumPushOut(x: number, y: number, z: number): { x: number; z: number } | null {
  const lx = x - COL.x;
  const lz = z - COL.z;
  if (Math.abs(lx) > ARENA.a + OUTER + 1 || Math.abs(lz) > ARENA.b + OUTER + 1) return null;
  const s = offsetAt(lx, lz);
  if (s <= 0 || s >= OUTER) return null;
  const top = colosseumHeight(x, z);
  if (top === null || y > top - 0.7) return null;
  if (inGate(lx, lz)) return null;
  const t = Math.atan2(lz / (ARENA.b + s), lx / (ARENA.a + s));
  // Into the gate cut, if that is nearest and we are at its height.
  const gateGap = GATE_HW - Math.abs(lz);
  const options: Array<{ d: number; x: number; z: number }> = [];
  if (Math.abs(lx) > ARENA.a - 2) options.push({ d: -gateGap + 0.01, x, z: COL.z + Math.sign(lz || 1) * (GATE_HW - 0.3) });
  // Back to the arena or outside, radially.
  options.push({ d: s, x: ringPoint(-0.4, t)[0], z: ringPoint(-0.4, t)[1] });
  options.push({ d: OUTER - s, x: ringPoint(OUTER + 0.5, t)[0], z: ringPoint(OUTER + 0.5, t)[1] });
  // Up on the terrace, the wall pushes you back onto it.
  if (s >= WALL_S0 - 0.2 && y > TERRACE_Y - 0.8) options.push({ d: s - WALL_S0 + 0.3, x: ringPoint(WALL_S0 - 0.5, t)[0], z: ringPoint(WALL_S0 - 0.5, t)[1] });
  options.sort((a, b) => a.d - b.d);
  return { x: options[0].x, z: options[0].z };
}

// ---- The race ----------------------------------------------------------------

/** The track: two straights either side of the spina and a half circle round each turning post. */
export const TRACK = { half: 13, r: 9.5, w: 3.5, laps: 4 } as const;
export const SPINA = { hx: 13.6, hz: 1.5, h: 1.4 } as const;
export const LAP_LEN = 4 * TRACK.half + 2 * Math.PI * TRACK.r;

/**
 * The centreline at distance u along it (local to COL). The race runs east
 * along the north straight, round the east turn, west along the south
 * straight and round the west turn. Returns the point and the heading
 * (direction (sin h, cos h)).
 */
export function trackAt(u: number): { x: number; z: number; h: number } {
  const L = LAP_LEN;
  let v = ((u % L) + L) % L;
  const S = 2 * TRACK.half;
  const C = Math.PI * TRACK.r;
  if (v < S) return { x: -TRACK.half + v, z: -TRACK.r, h: Math.PI / 2 };
  v -= S;
  if (v < C) {
    const a = -Math.PI / 2 + v / TRACK.r;
    return { x: TRACK.half + Math.cos(a) * TRACK.r, z: Math.sin(a) * TRACK.r, h: Math.PI / 2 - (v / TRACK.r) };
  }
  v -= C;
  if (v < S) return { x: TRACK.half - v, z: TRACK.r, h: -Math.PI / 2 };
  v -= S;
  const a = Math.PI / 2 + v / TRACK.r;
  return { x: -TRACK.half + Math.cos(a) * TRACK.r, z: Math.sin(a) * TRACK.r, h: -Math.PI / 2 - v / TRACK.r };
}

/** Where a point (local) is on the track: distance along it (0..LAP_LEN) and signed offset (+ outward). */
export function trackProject(lx: number, lz: number): { u: number; d: number } {
  const S = 2 * TRACK.half;
  const C = Math.PI * TRACK.r;
  if (lx >= -TRACK.half && lx <= TRACK.half) {
    if (lz < 0) return { u: lx + TRACK.half, d: -lz - TRACK.r };
    return { u: S + C + (TRACK.half - lx), d: lz - TRACK.r };
  }
  if (lx > TRACK.half) {
    const a = Math.atan2(lz, lx - TRACK.half); // -pi/2 at the start of the turn
    const r = Math.hypot(lx - TRACK.half, lz);
    return { u: S + (a + Math.PI / 2) * TRACK.r, d: r - TRACK.r };
  }
  let a = Math.atan2(lz, lx + TRACK.half); // pi/2 at the start of the west turn, then on to 3pi/2
  if (a < 0) a += Math.PI * 2;
  const r = Math.hypot(lx + TRACK.half, lz);
  return { u: 2 * S + C + (a - Math.PI / 2) * TRACK.r, d: r - TRACK.r };
}

export const CHARIOT = {
  cruise: 10.5,
  whipTop: 14.5,
  accel: 3.2,
  whipTime: 1.3,
  whipCost: 0.26,
  regen: 0.07,
  turn: 1.55,
  /** Cornering harder than this (turn rate x speed) skids and scrubs speed. */
  grip: 15.5,
  radius: 1.25,
} as const;

export interface Chariot {
  x: number;
  z: number;
  heading: number;
  speed: number;
  stamina: number;
  whip: number;
  /** Total distance along the track (laps included), for places and laps. */
  dist: number;
  u: number;
  finished: number | null;
  /** Seconds of scraping a wall or the spina (for the sound and the HUD). */
  scrape: number;
}

export function startGrid(): Chariot[] {
  const start = trackAt(0);
  return [-2.4, -0.8, 0.8, 2.4].map((off, i) => ({
    x: start.x - 1.5 * (i % 2),
    z: start.z - off,
    heading: start.h,
    speed: 0,
    stamina: 1,
    whip: 0,
    dist: -1.5 * (i % 2),
    u: (LAP_LEN - 1.5 * (i % 2)) % LAP_LEN,
    finished: null,
    scrape: 0,
  }));
}

export interface ChariotInput {
  steer: number;
  whip: boolean;
  brake: boolean;
}

/** One step for one chariot (local coordinates). Mutates and returns it. */
export function stepChariot(c: Chariot, dt: number, inp: ChariotInput, pace = 1): Chariot {
  if (inp.whip && c.whip <= 0 && c.stamina >= CHARIOT.whipCost) {
    c.whip = CHARIOT.whipTime;
    c.stamina -= CHARIOT.whipCost;
  }
  c.whip = Math.max(0, c.whip - dt);
  c.stamina = Math.min(1, c.stamina + CHARIOT.regen * dt);
  const target = inp.brake ? 3 : (c.whip > 0 ? CHARIOT.whipTop : CHARIOT.cruise) * pace;
  const a = c.speed < target ? CHARIOT.accel * (c.whip > 0 ? 1.8 : 1) : (inp.brake ? 7 : 2.2);
  c.speed += Math.sign(target - c.speed) * Math.min(Math.abs(target - c.speed), a * dt);
  const turn = Math.max(-1, Math.min(1, inp.steer)) * CHARIOT.turn * Math.min(1, c.speed / 5);
  c.heading += turn * dt;
  // Cornering too hard skids: the horses can only pull so tight.
  const lateral = Math.abs(turn) * c.speed;
  if (lateral > CHARIOT.grip) c.speed -= (lateral - CHARIOT.grip) * 0.9 * dt;
  c.x += Math.sin(c.heading) * c.speed * dt;
  c.z += Math.cos(c.heading) * c.speed * dt;
  c.scrape = Math.max(0, c.scrape - dt);
  // The track's walls: the spina inside, the podium outside.
  const p = trackProject(c.x, c.z);
  const lim = TRACK.w - 0.4;
  if (Math.abs(p.d) > lim) {
    const tp = trackAt(p.u);
    const off = Math.sign(p.d) * lim;
    // The outward normal at u: perpendicular to the heading there, toward the outside.
    const nx = Math.cos(tp.h) * -1;
    const nz = Math.sin(tp.h);
    // Outward for this layout is the side away from the spina: check with the centre.
    const sgn = nx * tp.x + nz * tp.z > 0 ? 1 : -1;
    c.x = tp.x + nx * sgn * off;
    c.z = tp.z + nz * sgn * off;
    c.speed *= Math.pow(0.55, dt);
    c.scrape = 0.3;
  }
  const q = trackProject(c.x, c.z);
  let du = q.u - c.u;
  if (du < -LAP_LEN / 2) du += LAP_LEN;
  if (du > LAP_LEN / 2) du -= LAP_LEN;
  c.dist += du;
  c.u = q.u;
  return c;
}

/** Chariots shove each other apart (and lose a little speed doing it). */
export function separate(cs: Chariot[]) {
  for (let i = 0; i < cs.length; i++)
    for (let j = i + 1; j < cs.length; j++) {
      const a = cs[i];
      const b = cs[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      const min = CHARIOT.radius * 2;
      if (d > 0.001 && d < min) {
        const k = (min - d) / 2 / d;
        a.x -= dx * k;
        a.z -= dz * k;
        b.x += dx * k;
        b.z += dz * k;
        a.speed *= 0.985;
        b.speed *= 0.985;
      }
    }
}

/** A rival's driving: chase a point ahead on its lane, whip on the straights. */
export function rivalInput(c: Chariot, lane: number, skill: number, t: number): ChariotInput {
  const ahead = trackAt(c.u + 5 + c.speed * 0.35);
  // The lane offset, outward positive: perpendicular to the heading there.
  const nx = -Math.cos(ahead.h);
  const nz = Math.sin(ahead.h);
  const sgn = nx * ahead.x + nz * ahead.z > 0 ? 1 : -1;
  const tx = ahead.x + nx * sgn * lane;
  const tz = ahead.z + nz * sgn * lane;
  let want = Math.atan2(tx - c.x, tz - c.z) - c.heading;
  want = Math.atan2(Math.sin(want), Math.cos(want));
  const straight = Math.abs(trackAt(c.u).x) < TRACK.half - 2 && Math.abs(trackAt(c.u + 8).x) < TRACK.half;
  const whip = straight && c.stamina > 0.55 - skill * 0.2 && Math.sin(t * (1.3 + skill) + lane * 3) > 0.2;
  return { steer: Math.max(-1, Math.min(1, want * 2.4)), whip, brake: false };
}

/** Places: who is ahead (finished first by time, then by distance). */
export function places(cs: Chariot[]): number[] {
  const order = cs.map((_, i) => i);
  order.sort((i, j) => {
    const a = cs[i];
    const b = cs[j];
    if (a.finished !== null && b.finished !== null) return a.finished - b.finished;
    if (a.finished !== null) return -1;
    if (b.finished !== null) return 1;
    return b.dist - a.dist;
  });
  const place = new Array(cs.length).fill(0);
  order.forEach((ci, k) => (place[ci] = k + 1));
  return place;
}

export const RACE_PAY = [25, 12, 6, 3] as const;
