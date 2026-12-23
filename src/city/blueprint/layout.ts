/**
 * Planet Blueprint: every number, and every rule that can be tested without a
 * canvas. Pure on purpose (`src/test/cityBlueprint.test.ts`).
 *
 * A smooth blue ceramic ball over the west sea, cut by three canyons that
 * climb round it like the stripes on a barber's pole. Each canyon is a stone
 * stair with houses against the inner wall and terraces of grass spilling to
 * the outer lip. Through the middle runs a round steel tunnel to the Filing
 * Room, and on top is a sunken garden with a tree growing out of the roof.
 *
 * Coordinates are the planet's own: origin at its centre, +y up. A point is
 * mostly spoken of as (theta, rho, y): x = rho cos theta, z = rho sin theta.
 * Along a canyon, `s` runs 0 (the prow, at the bottom) to 1 (the top).
 */

export type V3 = [number, number, number];

export const CENTER: V3 = [-520, 130, 120];
export const R = 90;
const TAU = Math.PI * 2;

// ---- The three canyons ------------------------------------------------------------------

/** How far round the planet one canyon goes, radians. */
export const TURN = 3.0;
/** Where canyon 0 starts. It climbs with theta going DOWN, so from outside it rises to the right. */
export const START = 0;
export const CANYONS = 3;
export const canyonStart = (i: number) => START + (i * TAU) / 3;
export const thetaAt = (i: number, s: number) => canyonStart(i) - TURN * s;
/** Which part of canyon i is at this heading: 0..1, or null. */
export function sAt(i: number, theta: number): number | null {
  let d = (canyonStart(i) - theta) % TAU;
  if (d < 0) d += TAU;
  // A hair past the prow comes out as nearly a full turn: that is still s = 0.
  if (d > TAU - 1e-6) d = 0;
  const s = d / TURN;
  return s <= 1 ? s : null;
}

export const Y0 = -50;
/** The Filing Room, the tunnel and the landings half way up are all on this level. */
export const YT = 4;
export const Y1 = 50;
/** The four flights, with landings between: [from, to, rise]. */
export const FLIGHTS: ReadonlyArray<readonly [number, number, number]> = [
  [0.09, 0.28, 30],
  [0.32, 0.47, 24],
  [0.53, 0.69, 22],
  [0.73, 0.91, 24],
];
const TERRACES = FLIGHTS.map(([, , rise]) => Math.round(rise / 1.5));

/** The stair's own line up the canyon. */
export function yLine(s: number): number {
  let y = Y0;
  for (const [a, b, rise] of FLIGHTS) y += rise * Math.max(0, Math.min(1, (s - a) / (b - a)));
  return y;
}

/** How deep a canyon cuts into the ball, metres. */
export const DEPTH = 25;
export const rhoOut = (y: number) => Math.sqrt(Math.max(0, R * R - y * y));
export const rhoIn = (s: number) => rhoOut(yLine(s)) - DEPTH;
/** Height of the opening. Both ends close like an eye. */
export function openH(s: number): number {
  const e = Math.min(1, Math.sqrt(Math.max(0, s) / 0.07)) * Math.min(1, Math.sqrt(Math.max(0, 1 - s) / 0.07));
  return 28 * e * (s > 0.7 ? 1 - 0.32 * Math.min(1, (s - 0.7) / 0.2) : 1);
}
/** The ceiling comes down toward the back wall. */
export function ceilY(s: number, d: number): number {
  const top = yLine(s) + openH(s);
  // High up the ball leans back, so the roof ends sooner than the floor does.
  const deep = Math.min(DEPTH, rhoOut(top) - rhoIn(s));
  return top - openH(s) * 0.24 * (1 - Math.max(0, Math.min(1, d / deep)));
}

/** Across a canyon, metres out from the back wall. */
export const HOUSE_D = 7;
export const WALK: readonly [number, number] = [7, 11];
export const TERRACE: readonly [number, number] = [11, 23.7];
export const LIP_D = 1.3;
export const PARAPET = 0.9;
/** Where the Pour's parapet is left open, for the water and whoever is on it. */
export const POUR_GAP: readonly [number, number] = [0.015, 0.05];
/** The water in canyon 2 runs beside the stair. */
export const POUR = 2;
export const CHANNEL: readonly [number, number] = [11, 14.6];
export const CHANNEL_MID = 12.8;

/** Where there are no houses, so the back wall is open floor: prow, yards, landing, top. */
export const YARDS = [0.3, 0.71] as const;
export function openBack(s: number): boolean {
  return s < 0.055 || s > 0.93 || Math.abs(s - 0.5) < 0.026 || YARDS.some((y) => Math.abs(s - y) < 0.017);
}

const scallop = (v: number) => 0.78 * Math.pow(Math.sin(Math.PI * v), 0.8) + 0.1 * Math.sin(v * 15.7);
const inner = (i: number) => (i === POUR ? CHANNEL[1] : TERRACE[0]);
/** Terraces: how far their fronts bulge downhill, in terraces, at distance d. */
export const bulge = (i: number, d: number) => scallop(Math.max(0, Math.min(1, (d - inner(i)) / (TERRACE[1] - inner(i)))));
export interface Terrace {
  flight: number;
  k: number;
  n: number;
  y: number;
}
export function terraceAt(i: number, s: number, d: number): Terrace | null {
  for (let f = 0; f < FLIGHTS.length; f++) {
    const [a, b, rise] = FLIGHTS[f];
    if (s < a || s > b) continue;
    const n = TERRACES[f];
    const k = Math.max(0, Math.min(n - 1, Math.floor(((s - a) / (b - a)) * n + bulge(i, d))));
    return { flight: f, k, n, y: yLine(a) + ((k + 0.5) / n) * rise };
  }
  return null;
}
/** The `s` of the front edge of terrace k (1..n-1) at distance d. */
export function terraceEdge(i: number, flight: number, k: number, d: number): number {
  const [a, b] = FLIGHTS[flight];
  const n = TERRACES[flight];
  if (k <= 0) return a;
  if (k >= n) return b;
  return a + ((b - a) * Math.max(0, k - bulge(i, d))) / n;
}
export const terraceCount = (f: number) => TERRACES[f];

/** The floor of canyon i at s, d metres from the back wall. */
export function canyonFloor(i: number, s: number, d: number): number {
  const y = yLine(s);
  if (d > DEPTH - LIP_D) return i === POUR && s < POUR_GAP[1] && s > POUR_GAP[0] ? y - 0.35 : y + PARAPET;
  if (i === POUR && d > CHANNEL[0] && d < CHANNEL[1] && s > 0.02 && s < 0.945) return y - 0.35;
  if (d > inner(i)) return terraceAt(i, s, d)?.y ?? y;
  return y;
}

// ---- Rooms ------------------------------------------------------------------------------

/** The round door, facing the city. */
export const DOOR_THETA = thetaAt(0, 0.15);
export const TUNNEL = { y: 14, r: 15, rim: 21.5 } as const;
export const HALL = { r: 34, dome: 41, edge: 31, pillar: 4 } as const;
export const CORRIDOR = { half: 2.6, h: 5 } as const;
export const corridorTheta = (i: number) => thetaAt(i, 0.5);
export const CROWN = { r: 46, y: Y1, oculus: 34, shell: 88 } as const;
export const SHAFT = { r: 7, ring: 7.6 } as const;
/** The way from the top of a canyon into the garden. */
export const GATE_S = 0.95;
export const GATE = { half: 3, h: 6.5 } as const;

/** Distance along, and across, a spoke out of the middle. */
const along = (x: number, z: number, th: number) => x * Math.cos(th) + z * Math.sin(th);
const across = (x: number, z: number, th: number) => -x * Math.sin(th) + z * Math.cos(th);

// ---- Solid or air ------------------------------------------------------------------------

export type Zone = "hall" | "tunnel" | "crown" | "canyon0" | "canyon1" | "canyon2";
const INF = 1e9;

/** Every stretch of open air in the column over (x, z), merged, bottom to top. */
export function airAt(x: number, z: number): Array<[number, number]> {
  const rho = Math.hypot(x, z);
  if (rho >= R) return [[-INF, INF]];
  const q = Math.sqrt(R * R - rho * rho);
  const out: Array<[number, number]> = [[-INF, -q], [q, INF]];
  const th = Math.atan2(z, x);
  for (let i = 0; i < CANYONS; i++) {
    const s = sAt(i, th);
    if (s === null) continue;
    const d = rho - rhoIn(s);
    if (d < 0.6 || (d < HOUSE_D && !openBack(s))) continue;
    const f = canyonFloor(i, s, d), c = ceilY(s, d);
    if (c > f + 0.2) out.push([f, c]);
  }
  for (let i = 0; i < CANYONS; i++) {
    const ct = corridorTheta(i);
    if (Math.abs(across(x, z, ct)) < CORRIDOR.half) {
      const a = along(x, z, ct);
      if (a > HALL.r - 2 && a < rhoIn(0.5) + 1.5) out.push([YT, YT + CORRIDOR.h]);
    }
    const gt = thetaAt(i, GATE_S);
    if (Math.abs(across(x, z, gt)) < GATE.half) {
      const a = along(x, z, gt);
      if (a > CROWN.r - 2 && a < rhoIn(GATE_S) + 1.5) out.push([Y1, Y1 + GATE.h]);
    }
  }
  {
    const a = along(x, z, DOOR_THETA), b = across(x, z, DOOR_THETA);
    if (a > HALL.r - 4 && Math.abs(b) < TUNNEL.r) {
      const h = Math.sqrt(TUNNEL.r * TUNNEL.r - b * b);
      out.push([Math.max(YT, TUNNEL.y - h), TUNNEL.y + h]);
    }
  }
  if (rho < HALL.r && rho > HALL.pillar) out.push([YT, rho < SHAFT.r ? Y1 + 1 : HALL.edge + (HALL.dome - HALL.edge) * Math.sqrt(1 - (rho / HALL.r) ** 2)]);
  if (rho < CROWN.r && rho > 3.4) out.push([rho < SHAFT.r ? Y1 : rho < SHAFT.ring ? Y1 + 1 : Y1, rho < CROWN.oculus ? INF : Math.sqrt(CROWN.shell ** 2 - rho * rho)]);
  out.sort((p, r2) => p[0] - r2[0]);
  const merged: Array<[number, number]> = [];
  for (const iv of out) {
    const last = merged[merged.length - 1];
    if (last && iv[0] <= last[1] + 1e-6) last[1] = Math.max(last[1], iv[1]);
    else merged.push([iv[0], iv[1]]);
  }
  return merged;
}

/** Is this point inside something? */
export function solidAt(x: number, y: number, z: number): boolean {
  if (x * x + y * y + z * z >= R * R) return false;
  return !airAt(x, z).some(([a, b]) => y > a && y < b);
}

/** The highest floor at or under `ref`, or null. */
export function supportAt(x: number, z: number, ref: number): number | null {
  if (x * x + z * z >= R * R) return null;
  let best: number | null = null;
  for (const [a] of airAt(x, z)) if (a > -INF && a <= ref && (best === null || a > best)) best = a;
  return best;
}

const PAD = 0.45;
/** Would a body with its feet here be inside something? Steps up to 0.42 m are allowed. */
export function blockedAt(x: number, z: number, y: number, tall = 1.7): boolean {
  if (Math.abs(y) > R + 3 || Math.hypot(x, z) > R + 1) return false;
  for (let k = 0; k < 5; k++) {
    const px = x + (k === 1 ? PAD : k === 2 ? -PAD : 0), pz = z + (k === 3 ? PAD : k === 4 ? -PAD : 0);
    if (px * px + pz * pz >= R * R) continue;
    // The shoulders may be over the next step of a steep stair; the feet may not.
    if (!airAt(px, pz).some(([a, b]) => a <= y + (k ? 0.82 : 0.42) && b >= y + tall)) return true;
  }
  return false;
}

/**
 * Feet that landed with a shoulder in a wall: which way is out (each part -1, 0
 * or 1), or null if nothing touches or there is no way. Standing like that
 * used to block every step, in every direction.
 */
export function wayOut(x: number, z: number, y: number, tall = 1.7): [number, number] | null {
  const shut = (px: number, pz: number, up: number) => px * px + pz * pz < R * R && !airAt(px, pz).some(([a, b]) => a <= y + up && b >= y + tall);
  const ox = Number(shut(x - PAD, z, 0.82)) - Number(shut(x + PAD, z, 0.82));
  const oz = Number(shut(x, z - PAD, 0.82)) - Number(shut(x, z + PAD, 0.82));
  if (!ox && !oz) return null;
  return shut(x + ox * 0.06, z + oz * 0.06, 0.42) ? null : [ox, oz];
}

/** Rising from prevY to y: where the feet stop if the head meets a ceiling. */
export function ceilingAt(x: number, z: number, prevY: number, y: number, head = 1.8): number | null {
  if (x * x + z * z >= R * R) return null;
  for (const [a, b] of airAt(x, z)) if (b < INF && prevY >= a - 0.5 && prevY + head <= b + 0.3 && y + head > b) return b - head;
  return null;
}

/** The highest garden wall you hop up by walking at it: a wall and the shelf in front of the next. */
const HOP = 2.35;
/**
 * The top of a garden wall at this spot, for feet at y in front of it, or null
 * if there is none low enough to hop. Never the parapet: past it is the sea.
 */
export function ledgeAt(x: number, z: number, y: number): number | null {
  const th = Math.atan2(z, x), rho = Math.hypot(x, z);
  for (let i = 0; i < CANYONS; i++) {
    const s = sAt(i, th);
    if (s === null) continue;
    const d = rho - rhoIn(s);
    if (d < inner(i) || d > DEPTH - LIP_D) continue;
    const f = canyonFloor(i, s, d);
    if (f > y + 0.42 && f <= y + HOP && ceilY(s, d) > f + 1.8) return f;
  }
  return null;
}

/** How far along a line you can see before the planet is in the way, 0 to 1. */
export function sightLine(a: V3, b: V3): number {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  if (L < 0.01 || (Math.hypot(...a) > R + L && Math.hypot(...b) > R + L)) return 1;
  const n = Math.min(120, Math.ceil(L / 0.45));
  for (let i = 1; i <= n; i++) {
    const k = i / n;
    if (solidAt(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k)) return Math.max(0, (i - 1.4) / n);
  }
  return 1;
}

/** Which place a pair of feet is in. */
export function zoneAt(x: number, y: number, z: number): Zone | null {
  const rho = Math.hypot(x, z);
  if (rho > R + 2 || Math.abs(y) > R) return null;
  if (rho < HALL.r && y > YT - 2 && y < HALL.dome) return "hall";
  if (rho < CROWN.r && y > Y1 - 2 && y < R - 4) return "crown";
  const th = Math.atan2(z, x);
  for (let i = 0; i < CANYONS; i++) {
    const s = sAt(i, th);
    if (s !== null && rho > rhoIn(s) - 1 && y > yLine(s) - 2 && y < yLine(s) + openH(s)) return `canyon${i}` as Zone;
  }
  // The short gateways between a canyon and the garden, and the shaft from the hall up to it.
  if (y > Y1 - 2 && y < Y1 + GATE.h) for (let i = 0; i < CANYONS; i++) {
    const gt = thetaAt(i, GATE_S);
    if (along(x, z, gt) > 0 && Math.abs(across(x, z, gt)) < GATE.half + 0.5 && rho < rhoIn(GATE_S) + 1.5) return "crown";
  }
  if (rho < SHAFT.ring && y > YT && y < Y1) return "hall";
  const a = along(x, z, DOOR_THETA), b = across(x, z, DOOR_THETA);
  if (a > HALL.r - 4.5 && Math.hypot(b, y + 1 - TUNNEL.y) < TUNNEL.r) return "tunnel";
  if (y > YT - 1 && y < YT + CORRIDOR.h) return "hall";
  return null;
}

/**
 * Could an eye here be looking in through a doorway? `garden` is the gates at
 * the top of the canyons, `hall` the corridors half way up. A room that is not
 * drawn behind its doorway shows the empty inside of the ball.
 */
export function doorwayInView(room: "garden" | "hall", x: number, y: number, z: number): boolean {
  const s = room === "garden" ? GATE_S : 0.5, floor = room === "garden" ? Y1 : YT;
  for (let i = 0; i < CANYONS; i++) {
    const t = thetaAt(i, s), out = along(x, z, t) - rhoIn(s);
    if (out > -2 && out < 140 && Math.abs(across(x, z, t)) < 10 + out * 2 && Math.abs(y - floor) < 16 + out) return true;
  }
  return false;
}

export const ZONES: Record<Zone, { name: string; blurb: string }> = {
  tunnel: { name: "Planet Blueprint", blurb: "The Bureau ordered one ball, blue, smooth. It did not stay that way." },
  hall: { name: "The Filing Room", blurb: "Everything anybody was ever told to stop building." },
  canyon0: { name: "The Long Steps", blurb: "Somebody planted all of this on a form." },
  canyon1: { name: "Lantern Cut", blurb: "The houses came up one box at a time." },
  canyon2: { name: "The Pour", blurb: "Everything needs a slide." },
  crown: { name: "The First Garden", blurb: "One seed. Nobody filed it." },
};

// ---- Spots -------------------------------------------------------------------------------

/** A point in canyon i, d metres out from the back wall, standing on the floor. */
export function spot(i: number, s: number, d: number): V3 {
  const r = rhoIn(s) + d, t = thetaAt(i, s);
  return [r * Math.cos(t), canyonFloor(i, s, d), r * Math.sin(t)];
}
export const polar = (theta: number, rho: number, y: number): V3 => [rho * Math.cos(theta), y, rho * Math.sin(theta)];
/** The model yaw that faces straight out from the middle at this heading. */
export const outYaw = (theta: number) => Math.atan2(Math.cos(theta), Math.sin(theta));
export const world = (p: V3): V3 => [p[0] + CENTER[0], p[1] + CENTER[1], p[2] + CENTER[2]];

/** Where the Long Vine puts you down: the meadow on the prow of the Long Steps. */
export const PROW: V3 = spot(0, 0.055, 13);
export const DOCK_SPOT: V3 = polar(DOOR_THETA, 76, YT);

// ---- The Long Vine: tied to the end of Vibe Pier so the planet does not float off --------

/** World x, y, z of the bollard it is tied to (Vibe Pier's south-west corner). */
export const PIER_KNOT: V3 = [-347.5, 1.5, -36.5];
export const VINE_T = 13;
/** World coordinates, u from 0 (below) to 1 (the prow). */
export function vinePoint(u: number, from: V3): V3 {
  const b = world(PROW);
  // Come in level from the front, over the lip. From the raft it has to go round the ball first.
  const out = thetaAt(0, 0.055);
  const wide = Math.hypot(b[0] - from[0], b[2] - from[2]) < 190 ? 74 : 0;
  const c1: V3 = [from[0] + (b[0] - from[0]) * 0.12 + wide, from[1] + 46, from[2] + (b[2] - from[2]) * 0.12 - wide * 0.3];
  const c2: V3 = [b[0] + Math.cos(out) * 46, b[1] + 13, b[2] + Math.sin(out) * 46];
  const v = 1 - u;
  const at = (i: 0 | 1 | 2) => v * v * v * from[i] + 3 * v * v * u * c1[i] + 3 * v * u * u * c2[i] + u * u * u * b[i];
  return [at(0), at(1), at(2)];
}
export function vineAt(t: number, up: boolean, from: V3): V3 {
  const k = Math.max(0, Math.min(1, t / VINE_T));
  const e = k * k * (3 - 2 * k);
  return vinePoint(up ? e : 1 - e, from);
}

// ---- The Long Slide ----------------------------------------------------------------------

export const SLIDE_S0 = 0.925;
const SLIDE_S1 = 0.03;
const FLY_G = 9.5;
/** Across the water you can steer this far each side. */
export const STEER = 1.15;

/** How far out the middle of the stream runs at s: straight down its channel, then across the last yard and off the edge. */
export function streamD(s: number): number {
  const out = Math.max(0, Math.min(1, (0.075 - s) / 0.045));
  return CHANNEL_MID + (DEPTH + 1.5 - CHANNEL_MID) * out * out;
}

/** On the water: k from 0 (top) to 1 (the lip). */
export function slideOn(k: number, steer = 0): V3 {
  const e = Math.max(0, Math.min(1, k));
  const s = SLIDE_S0 + (SLIDE_S1 - SLIDE_S0) * e;
  const d = streamD(s) + steer;
  const r = rhoIn(s) + d, t = thetaAt(POUR, s);
  // Leaning takes you a little way up the side.
  return [r * Math.cos(t), yLine(s) + 0.05 + 0.22 * (steer / STEER) ** 2, r * Math.sin(t)];
}
export const slideKAt = (s: number) => Math.max(0, Math.min(1, (SLIDE_S0 - s) / (SLIDE_S0 - SLIDE_S1)));

/**
 * The ride, worked out once, a thirtieth of a second at a time: it runs away
 * down each flight, and where a landing ends and the next drop begins it
 * leaves the water altogether, flies, and comes down with a splash.
 */
export interface RideStep {
  k: number;
  /** Metres a second along the stream. */
  v: number;
  /** Height over the water. */
  up: number;
}
export const RIDE_DT = 1 / 30;
/** When the pad comes back down on the water, and how hard, 0 to 1. */
export const RIDE_SPLASHES: Array<{ t: number; power: number }> = [];
export const RIDE: RideStep[] = (() => {
  const out: RideStep[] = [{ k: 0, v: 2, up: 0 }];
  const sub = 4, dt = RIDE_DT / sub;
  let k = 0, v = 2, y = slideOn(0)[1], vy = 0, air = 0;
  for (let i = 1; k < 1 && i < 4000; i++) {
    const a = slideOn(k), b = slideOn(k + 1e-3), per = Math.hypot(b[0] - a[0], b[2] - a[2]) / 1e-3;
    const slope = (a[1] - b[1]) / (per * 1e-3);
    if (y > a[1] + 0.02) v -= 0.4 * dt;
    else v += (8.4 * slope - 0.021 * v * v + (v < 9 ? 4 : 0)) * dt;
    k = Math.min(1, k + (v * dt) / per);
    const w = slideOn(k)[1], was = y;
    vy -= 17 * dt;
    y += vy * dt;
    if (y <= w) {
      const drop = (slideOn(k)[1] - slideOn(k + 4e-3)[1]) / (per * 4e-3);
      if (air > 0.25) RIDE_SPLASHES.push({ t: i * dt, power: Math.min(1, 0.35 + air * 0.55) });
      y = w;
      // The edge of a drop has a curl of water on it, and it throws you.
      vy = slope < 0.05 && drop > 0.2 ? 1.4 : (w - was) / dt;
      air = 0;
    } else if (y > w + 0.02) air += dt;
    if (i % sub === 0 || k >= 1) out.push({ k, v, up: y - w });
  }
  return out;
})();
/** Seconds on the water, before the last jump. */
export const SLIDE_T = (RIDE.length - 1) * RIDE_DT;
export function rideAt(t: number): RideStep {
  const f = Math.max(0, Math.min(RIDE.length - 1, t / RIDE_DT)), i = Math.min(RIDE.length - 2, Math.floor(f)), w = f - i;
  const a = RIDE[i], b = RIDE[i + 1];
  return { k: a.k + (b.k - a.k) * w, v: a.v + (b.v - a.v) * w, up: a.up + (b.up - a.up) * w };
}
/** When the ride passes this part of the stream: you can hop on anywhere. */
export function rideTime(k: number): number {
  let lo = 0, hi = RIDE.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (RIDE[m].k <= k) lo = m;
    else hi = m;
  }
  return lo * RIDE_DT;
}
/** Which way a pair of feet by the water could set off from, 0 to 1, or null if they are not by it. */
export function slideFrom(x: number, y: number, z: number): number | null {
  const s = sAt(POUR, Math.atan2(z, x));
  if (s === null || s < 0.1 || s > 0.955 || Math.abs(y - yLine(s)) > 2.2) return null;
  const d = Math.hypot(x, z) - rhoIn(s);
  return d > CHANNEL[0] - 0.9 && d < CHANNEL[1] + 0.7 ? slideKAt(s) : null;
}

const LIP = slideOn(1);
const LAUNCH: V3 = (() => {
  const a = slideOn(0.99);
  const dx = LIP[0] - a[0], dz = LIP[2] - a[2], n = Math.hypot(dx, dz);
  return [(dx / n) * 13, 3.4, (dz / n) * 13];
})();
/** Seconds from the lip to the sea. */
export const FLY_T = (() => {
  const h = LIP[1] + CENTER[1];
  return (LAUNCH[1] + Math.sqrt(LAUNCH[1] ** 2 + 2 * FLY_G * h)) / FLY_G;
})();
export function slideAt(t: number, steer = 0): V3 {
  if (t < SLIDE_T) {
    const r = rideAt(t), p = slideOn(r.k, steer * Math.min(1, (SLIDE_T - t) / 1.2));
    p[1] += r.up;
    return p;
  }
  const f = Math.min(FLY_T, t - SLIDE_T);
  return [LIP[0] + LAUNCH[0] * f, LIP[1] + LAUNCH[1] * f - (FLY_G * f * f) / 2, LIP[2] + LAUNCH[2] * f];
}
export const SPLASH: V3 = slideAt(SLIDE_T + FLY_T);
/** The raft under the planet, world coordinates: climb out here and take the vine back up. */
export const RAFT: V3 = [SPLASH[0] + CENTER[0] + 11, 0.7, SPLASH[2] + CENTER[2] - 4];
export const RAFT_R = 5;
export const SLIDE_TOP: V3 = spot(POUR, 0.945, 9.6);

/** Lotus lights on the water: catch them by leaning. */
export const LOTUS = Array.from({ length: 24 }, (_, i) => {
  const k = 0.1 + (i / 24) * 0.82;
  // The ones over a drop hang in the air, along the jump.
  return { k, side: Math.sin(i * 1.05) * 0.95, up: rideAt(rideTime(k)).up };
});
export const LOTUS_REACH = 0.62;

// ---- Six builds that were told to stop ----------------------------------------------------

export type BuildId = "birds" | "wheels" | "lanterns" | "steps" | "swing" | "fish";
export interface StoppedBuild {
  id: BuildId;
  name: string;
  emoji: string;
  css: string;
  color: number;
  /** Who it belongs to: their folk id, name and roster body. */
  who: string;
  owner: string;
  char: string;
  canyon: number;
  yard: 0 | 1;
  /** What the Bureau wrote on the drawer. */
  stamp: string;
  /** Said when it comes home. */
  thanks: string;
  /** What just happened, for the big line. */
  got: string;
  lines: string[];
}
export const BUILDS: StoppedBuild[] = [
  {
    id: "wheels", name: "Forty Pinwheels", emoji: "🌀", css: "#ffd166", color: 0xffd166, who: "bp-gust", owner: "Gust", char: "mothling", canyon: 0, yard: 0,
    stamp: "Reason for stop: goes round for no reason.",
    thanks: "They still go round! Do you know what they are for? Nothing! That is the best part.",
    got: "The Long Steps are spinning.",
    lines: ["I built forty pinwheels. A penguin asked what they were for. I said the wind. He wrote down: no.", "The big round door faces the city, so everybody on the pier can see our lights at night.", "My drawer is in the Filing Room somewhere. Up the steps, first door on the inside."],
  },
  {
    id: "birds", name: "A Flock of Paper Birds", emoji: "🕊️", css: "#ffffff", color: 0xffffff, who: "bp-crease", owner: "Crease", char: "origami", canyon: 0, yard: 1,
    stamp: "Reason for stop: folded without a folding permit.",
    thanks: "Look at them go. I only folded paper. They did the rest.",
    got: "Paper birds are circling the planet.",
    lines: ["They were made out of the forms, you see. That is what upset them.", "Fold a form in half and it is still a form. Fold it nine times and it is a crane.", "From up here you can see Penguin Point. We wave. Some of them wave back now."],
  },
  {
    id: "lanterns", name: "Every Lantern at Once", emoji: "🏮", css: "#ff9f5c", color: 0xff9f5c, who: "bp-wick", owner: "Wick", char: "kindle", canyon: 1, yard: 0,
    stamp: "Reason for stop: too cozy.",
    thanks: "Too cozy, they said. Is it too cozy? Sit down. Tell me honestly.",
    got: "Lantern Cut is lit from end to end.",
    lines: ["I breathe on them and they light. It is the one thing I can do, so I do it a lot.", "Every house in this canyon was a stopped box once. Somebody carried them up the vine, one at a time.", "It gets dark in the Cut. It is supposed to. Then the lanterns come on. If I had my lanterns."],
  },
  {
    id: "steps", name: "Stairs That Sing", emoji: "🎵", css: "#9dffb0", color: 0x9dffb0, who: "bp-chirrup", owner: "Chirrup", char: "cricket", canyon: 1, yard: 1,
    stamp: "Reason for stop: stairs are for going up.",
    thanks: "Go on then. Walk on them. Go up fast and it is a different song.",
    got: "Every stair on the planet sings now.",
    lines: ["Three hundred steps in every canyon. I counted by tune.", "I asked for a permit for one note. They sent it back with a note. That was not the note I meant.", "The top of the stairs is the First Garden. Mind the hole in the middle, it goes all the way down."],
  },
  {
    id: "swing", name: "The Edge Swing", emoji: "🌤️", css: "#8fd4ff", color: 0x8fd4ff, who: "bp-hop", owner: "Hop", char: "pogo", canyon: 2, yard: 0,
    stamp: "Reason for stop: edge.",
    thanks: "You have to try it. Lean back when the floor runs out. The floor runs out right away.",
    got: "The Edge Swing is up. It goes out over nothing.",
    lines: ["They said it was dangerous. I said it was a swing. They said it was at the edge. I said yes.", "The Pour goes all the way round and then off the end. So do we, if you like. Lily pads are at the top.", "Pip came up once. Pip looked at the water and said it. Everything needs a slide. So now there is a slide."],
  },
  {
    id: "fish", name: "Fish Made of Light", emoji: "🐟", css: "#7de8ff", color: 0x7de8ff, who: "bp-ripple", owner: "Ripple", char: "lily", canyon: 2, yard: 1,
    stamp: "Reason for stop: not on the approved list of fish.",
    thanks: "Upstream! They always go upstream. Nobody told them it was the hard way.",
    got: "Fish of light are swimming up the Pour.",
    lines: ["The water comes up through the roots of the tree. Nobody plumbed it. It just decided.", "My fish are not on the list of fish. I looked at the list. It was one fish.", "Take a lily pad from the top step and hold on. Lean for the lotus lights."],
  },
];
export const ownerSpot = (b: StoppedBuild): V3 => spot(b.canyon, YARDS[b.yard], 3.4);
export const RETURN_REACH = 5.5;

/** The six open drawers stand round the Filing Room, clear of every door. */
export const DRAWERS: V3[] = [-1.06, 0.12, 1.1, 2.12, 3.3, 4.12].map((t) => polar(t, 26, YT));
/** Quill, who used to stamp things, and the seventh drawer beside them. */
export const QUILL: V3 = polar(DOOR_THETA + 0.5, 14, YT);
export const LAST_DRAWER: V3 = polar(DOOR_THETA + Math.PI, 10.5, YT);
export const ROOT_LIFT: V3 = polar(DOOR_THETA, 8.5, YT);
export const ROOT_TOP: V3 = polar(DOOR_THETA, 11, Y1);
export const ROOT_T = 6;
/** Up round the root and out into the garden, or back down. */
export function rootAt(t: number, up: boolean): V3 {
  const k0 = Math.max(0, Math.min(1, t / ROOT_T));
  const e0 = k0 * k0 * (3 - 2 * k0);
  const k = up ? e0 : 1 - e0;
  const r = k < 0.1 ? 8.5 - (k / 0.1) * 3 : k > 0.9 ? 5.5 + ((k - 0.9) / 0.1) * 5.5 : 5.5;
  const h = k < 0.05 ? 0 : k > 0.93 ? 1 : (k - 0.05) / 0.88;
  const y = YT + (Y1 + 1.4 - YT) * h - (k > 0.93 ? ((k - 0.93) / 0.07) * 1.4 : 0);
  return polar(DOOR_THETA + k * TAU, r, y);
}

/** The Edge Swing hangs from the roof of the Pour, off the end of its lower yard's terrace. */
export const SWING_S = 0.3;
export const SWING_AT: V3 = spot(POUR, SWING_S, DEPTH - 3.6);
export const SWING_T = 26;
/** Seat position while swinging: out over the lip and back, building up and dying down. */
export function swingAt(t: number): { p: V3; a: number } {
  const th = thetaAt(POUR, SWING_S);
  const L = openH(SWING_S) - 4;
  const env = Math.min(1, t / 7) * Math.min(1, Math.max(0, (SWING_T - t) / 5));
  const a = 1.0 * env * Math.sin((t * TAU) / 6.2);
  const rho = rhoIn(SWING_S) + DEPTH - 3.6 + Math.sin(a) * L;
  return { p: polar(th, rho, yLine(SWING_S) + 1.3 + (1 - Math.cos(a)) * L), a };
}

// ---- What this device remembers -----------------------------------------------------------

export interface Save {
  home: BuildId[];
  /** The last drawer has been opened. */
  last: boolean;
  best: number;
  paid: string[];
}
export function parseSave(raw: string | null): Save {
  let v: Partial<Save> = {};
  try {
    v = (JSON.parse(raw ?? "") ?? {}) as Partial<Save>;
  } catch {
    /* first visit */
  }
  const ids = new Set(BUILDS.map((b) => b.id));
  const home = [...new Set((Array.isArray(v.home) ? v.home : []).filter((s) => ids.has(s)))];
  return {
    home,
    last: v.last === true && home.length === BUILDS.length,
    best: typeof v.best === "number" && v.best >= 0 && v.best <= LOTUS.length ? Math.floor(v.best) : 0,
    paid: [...new Set((Array.isArray(v.paid) ? v.paid : []).filter((s): s is string => typeof s === "string"))].slice(0, 12),
  };
}
/** Coins, each once per device. */
export const PAY = { build: 10, last: 40, lotus: 15 } as const;

/** A jet or a flying car this close is brought in to the round door. */
export const dockable = (x: number, y: number, z: number) => x * x + y * y + z * z < (R + 7) * (R + 7);
export const DOCK_T = 3.6;
/** Round the outside to the front, then in through the door. */
export function dockPath(from: V3, u: number): V3 {
  const k = Math.max(0, Math.min(1, u));
  const out = 116, turn = 0.6;
  const lat1 = Math.asin((TUNNEL.y - 4) / out);
  if (k < turn) {
    const w = k / turn, e = w * w * (3 - 2 * w);
    const d = Math.hypot(...from) || 1;
    let lon = Math.atan2(from[2], from[0]) - DOOR_THETA;
    lon = Math.atan2(Math.sin(lon), Math.cos(lon)) * (1 - e) + DOOR_THETA;
    const lat = Math.asin(Math.max(-1, Math.min(1, from[1] / d))) * (1 - e) + lat1 * e;
    const r0 = Math.max(d, R + 3);
    const r = r0 + (out - r0) * Math.min(1, w * 3);
    return [Math.cos(lon) * Math.cos(lat) * r, Math.sin(lat) * r, Math.sin(lon) * Math.cos(lat) * r];
  }
  const w = (k - turn) / (1 - turn), e = 1 - (1 - w) * (1 - w);
  const r0 = out * Math.cos(lat1), y0 = out * Math.sin(lat1);
  return polar(DOOR_THETA, r0 + (76 - r0) * e, y0 + (YT - y0) * e);
}
