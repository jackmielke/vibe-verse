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
import { frustum, type Solid } from "@/city/player/solids";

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

/**
 * The floating island's underside as collision solids, as built in
 * `index.ts`: a rim band from the field down 3.2 m, then the rock and earth
 * cone (46 m, jittered 0.82 to 1.14) to a 3 m point. World coordinates.
 * The field itself is the strip boxes; the band's top stays under them.
 */
export function ballparkSolids(): Solid[] {
  const [x, z] = BALLPARK_AT;
  const top = GY + LIFT;
  return [
    frustum(x, z, top - 1.6, top - 3.2, BALLPARK_R - 0.8, BALLPARK_R - 1.6, "ballpark-rim", "both"),
    frustum(x, z, top - 3.2, top - 3.2 - 46, (BALLPARK_R - 1.5) * 0.86, 3 * 0.86, "ballpark-rock", "above"),
  ];
}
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
export const WINDUP = 1.7;
/** Between pitches, after the ball is dead. */
export const BETWEEN = 1.6;
/** From the press to the bat reaching the zone. */
export const SWING_LAG = 0.11;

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
 * The pitch sequence for a round, from a seed. The first three are meatballs
 * down the middle; after that Robo-Ace mixes heaters, changeups, sliders
 * and curves, and paints corners, and some miss the zone (take those).
 */
export function pitchFor(seed: number, n: number): Pitch {
  const r = hash(seed * 131 + n * 977);
  const kind: PitchKind = n < 3 ? "meatball" : r < 0.36 ? "meatball" : r < 0.54 ? "heater" : r < 0.66 ? "changeup" : r < 0.84 ? "slider" : "curve";
  const speed = { meatball: 21, heater: 25.5, changeup: 18, slider: 22.5, curve: 19.5 }[kind] + (hash(seed + n * 7) - 0.5) * 1.2;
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
/**
 * The contact ring's radius with no load (metres at the plate), and how much
 * a full load shrinks it. Jack (Dec 22 2026) found it "really hard just to
 * swing", so the ring, the reach and the timing window are all wider than
 * they were, a load costs less of them, and the ring is nudged part of the
 * way onto the ball (`ASSIST`).
 */
export const SWEET = 0.21;
/** Past the ring the bat can still get a piece of it, weakly. */
export const REACH = 0.13;
/** Half the timing window: beyond this the bat misses. */
export const WINDOW = 0.21;
/** How much of the ring's miss the bat forgives: 0.6 means it plays as if 60% as far off. */
export const ASSIST = 0.6;
export const windowFor = (power: number) => WINDOW * (1 - 0.2 * power);
export const sweetFor = (power: number) => SWEET * (1 - 0.25 * power);

export interface Hit {
  /** Exit speed (m/s), launch angle and spray angle (radians). */
  ev: number;
  theta: number;
  phi: number;
  /** 0..1, how square it was hit. */
  q: number;
  /** Backspin (+, carries) or topspin (-, dives), as a lift coefficient. */
  spin?: number;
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
  const ax = aim[0] * ASSIST;
  const ay = aim[1] * ASSIST;
  const d = Math.hypot(ax, ay);
  if (d > r + REACH) return null;
  // Forgiving near the middle of the window, falling away at its edges.
  const qt = 1 - Math.pow(a / w, 1.6);
  const core = r * 0.5;
  const qa = d <= core ? 1 : Math.max(0, 1 - Math.pow((d - core) / (r - core + REACH), 1.4));
  const q = qt * qa;
  const ev = 12 + 31 * q + 9 * power * q + (jitter[0] - 0.5) * 2.4;
  // Square contact lifts it at about 27 degrees. Ring above the ball tops it
  // into the dirt; ring under it gets under it and skies it. A mistimed bat
  // glances it one way or the other.
  const miss = 1 - qt;
  const deg = 27 + (jitter[1] - 0.5) * 6 + (jitter[0] < 0.5 ? -34 : 30) * miss * miss * 1.6 - (ay / (r + REACH)) * 40;
  const theta = Math.max(-0.2, Math.min(1.25, (deg * Math.PI) / 180));
  // Lefty: early pulls it to right field (positive), late slices it to left.
  const phi = (-err / w) * ((52 * Math.PI) / 180) + (jitter[1] - 0.5) * 0.08 - ax * 0.5;
  return { ev, theta, phi, q, spin: spinFor(theta) };
}

/** A ball hit up gets backspin and carries; one hit down gets topspin and dives. */
export const spinFor = (theta: number) => (theta > 0.12 ? 0.17 + 0.05 * Math.min(1, theta) : -0.08);

export const G = 9.8;
/** Bat height at contact. */
export const CONTACT_Y = 0.9;

// ---- The ball in the air ------------------------------------------------------------

/**
 * Air: quadratic drag, and Magnus lift from the spin, as accelerations per
 * (m/s)^2. A real baseball (145 g, 7.3 cm) has a drag coefficient of about
 * 0.33; this ball is a touch slicker (0.27), which is the one arcade liberty,
 * so a hit carries the way it feels like it should.
 */
export const AIR = { drag: 0.0047, lift: 0.0174 } as const;
/** Simulation step, and the longest a batted ball is followed. */
export const FLY_DT = 1 / 120;
export const FLY_MAX = 12;

/** Bearing from the plate (spray sense) and distance, of a local point. */
export function bearingOf(x: number, z: number): { phi: number; r: number } {
  const dx = x - PLATE.x;
  const dz = z - PLATE.z;
  return { phi: Math.atan2(dx, -dz), r: Math.hypot(dx, dz) };
}

/**
 * What a ball comes down on at (x, z), height above the field: the sea past
 * the island's rim, the outfield bleachers and the lower bowl where they
 * stand, the field everywhere else.
 */
export function floorAt(x: number, z: number): number {
  if (Math.hypot(x, z) > BALLPARK_R - 0.5) return -FIELD_Y;
  const { phi, r } = bearingOf(x, z);
  const a = Math.abs(phi);
  if (a >= STANDS.from && a <= STANDS.to && r >= STANDS.r0 && r <= standsOuter()) {
    return STANDS.rise * Math.min(STANDS.tiers, Math.floor((r - STANDS.r0) / STANDS.depth) + 1);
  }
  if (phi >= -FOUL && phi < COVE_FROM) {
    const f = fenceAt(phi) + 0.6;
    if (r > f) {
      const back = BLEACH.back;
      const u = Math.min(1, (Math.hypot(x, z) - Math.hypot(...sprayAt(phi, f))) / Math.max(1, back - Math.hypot(...sprayAt(phi, f))));
      const fh = fenceHeightAt(phi);
      return fh + (BLEACH.h - fh) * Math.max(0, u);
    }
  }
  return 0;
}
const sprayAt = (phi: number, r: number): [number, number] => {
  const [dx, dz] = sprayDir(phi);
  return [PLATE.x + dx * r, PLATE.z + dz * r];
};

export interface Flight {
  /** Positions every FLY_DT seconds (local x, y above the field, z), until it stops. */
  pts: Float32Array;
  n: number;
  /** Seconds to the first thing that decides it: a landing, the wall, the stands, the sea. */
  tDecide: number;
  /** It cleared the fence in fair territory, and when (seconds, -1 if not). */
  over: boolean;
  tOver: number;
  /** It hit the wall below the top. */
  wall: boolean;
  /** It came down in the sea. */
  sea: boolean;
}

/**
 * Fly a batted ball for real: gravity, drag, backspin lift, the outfield wall
 * (a ball under the top of it bounces back onto the warning track), the
 * stands and bleachers (it stops where it lands), the field (it bounces and
 * rolls to a stop) and the sea off the rim. `obstacles: false` flies it over
 * an endless flat field, which is how far it *would* have gone.
 */
export function fly(h: Hit, obstacles = true, from: [number, number, number] = [PLATE.x, CONTACT_Y, PLATE.z]): Flight {
  const [dx, dz] = sprayDir(h.phi);
  let x = from[0];
  let y = from[1];
  let z = from[2];
  let vx = dx * h.ev * Math.cos(h.theta);
  let vz = dz * h.ev * Math.cos(h.theta);
  let vy = h.ev * Math.sin(h.theta);
  let spin = h.spin ?? spinFor(h.theta);
  const max = Math.ceil(FLY_MAX / FLY_DT);
  const pts = new Float32Array((max + 1) * 3);
  let n = 0;
  const push = () => {
    pts[n * 3] = x;
    pts[n * 3 + 1] = y;
    pts[n * 3 + 2] = z;
    n++;
  };
  push();
  let tDecide = -1;
  let tOver = -1;
  let over = false;
  let wall = false;
  let sea = false;
  let rolling = false;
  const decide = (t: number) => {
    if (tDecide < 0) tDecide = t;
  };
  for (let i = 1; i <= max; i++) {
    const t = i * FLY_DT;
    const sp = Math.hypot(vx, vy, vz);
    if (!rolling) {
      // Drag against the velocity; lift square to it, in the vertical plane of travel.
      const vh = Math.hypot(vx, vz) || 1e-6;
      const ax = -AIR.drag * sp * vx - AIR.lift * spin * sp * vy * (vx / vh);
      const az = -AIR.drag * sp * vz - AIR.lift * spin * sp * vy * (vz / vh);
      const ay = -G - AIR.drag * sp * vy + AIR.lift * spin * sp * vh;
      vx += ax * FLY_DT;
      vy += ay * FLY_DT;
      vz += az * FLY_DT;
      spin *= 1 - 0.02 * FLY_DT;
    } else {
      const vh = Math.hypot(vx, vz);
      const k = vh > 1e-3 ? Math.max(0, vh - 5.5 * FLY_DT) / vh : 0;
      vx *= k;
      vz *= k;
      vy = 0;
    }
    const px = x;
    const pz = z;
    x += vx * FLY_DT;
    y += vy * FLY_DT;
    z += vz * FLY_DT;
    if (!obstacles) {
      if (y <= 0 && vy < 0) {
        y = 0;
        push();
        decide(t);
        break;
      }
      push();
      continue;
    }
    // The wall: crossing the fence going out.
    const b0 = bearingOf(px, pz);
    const b1 = bearingOf(x, z);
    if (Math.abs(b1.phi) <= FOUL && !over) {
      const f = fenceAt(b1.phi);
      if (b0.r < f && b1.r >= f) {
        // Only a ball still on the fly can clear it; a bouncer that hops it is held up.
        if (y > fenceHeightAt(b1.phi) && tDecide < 0) {
          over = true;
          tOver = t;
        }
        else {
          wall = true;
          decide(t);
          // Back off it, onto the warning track.
          const ux = (x - PLATE.x) / b1.r;
          const uz = (z - PLATE.z) / b1.r;
          const out = vx * ux + vz * uz;
          vx -= 1.4 * out * ux;
          vz -= 1.4 * out * uz;
          vx *= 0.8;
          vz *= 0.8;
          x = PLATE.x + ux * (f - 0.25);
          z = PLATE.z + uz * (f - 0.25);
        }
      }
    }
    const fl = floorAt(x, z);
    if (y <= fl && vy <= 0) {
      y = fl;
      decide(t);
      if (fl < -1) {
        sea = true;
        push();
        break;
      }
      if (fl > 0.05) {
        // In the stands or the bleachers: somebody has it.
        push();
        break;
      }
      if (!rolling) {
        if (-vy < 1.6) rolling = true;
        else {
          vy = -vy * 0.34;
          vx *= 0.72;
          vz *= 0.72;
          spin = 0;
        }
      }
    }
    push();
    if (rolling && Math.hypot(vx, vz) < 0.05) break;
  }
  if (tDecide < 0) tDecide = (n - 1) * FLY_DT;
  return { pts: pts.subarray(0, n * 3), n, tDecide, tOver, over, wall, sea };
}

/** Where a flight is t seconds after contact (local, y above the field), between samples. */
export function flightPos(f: Flight, t: number): [number, number, number] {
  const u = Math.max(0, Math.min(f.n - 1, t / FLY_DT));
  const i = Math.min(f.n - 2, Math.floor(u));
  if (i < 0) return [f.pts[0], f.pts[1], f.pts[2]];
  const k = u - i;
  const a = i * 3;
  const b = a + 3;
  return [f.pts[a] + (f.pts[b] - f.pts[a]) * k, f.pts[a + 1] + (f.pts[b + 1] - f.pts[a + 1]) * k, f.pts[a + 2] + (f.pts[b + 2] - f.pts[a + 2]) * k];
}
export const flightEnd = (f: Flight) => (f.n - 1) * FLY_DT;

/** Spray angle from which a homer clears into the cove rather than the bleachers. */
export const COVE_FROM = 0.12;
/** The outfield bleachers, from the left-field line round to the cove: top height at the back. */
export const BLEACH = { h: 8, back: BALLPARK_R - 3 } as const;

export type Verdict = "homer" | "splash" | "foul" | "out";
export interface Outcome {
  verdict: Verdict;
  /** How far it would have carried on a flat field (metres), and that in feet. */
  dist: number;
  feet: number;
  /** Seconds until it is decided: a landing, the wall, or for a homer the moment it clears the fence. */
  t: number;
  /** Where it was decided (local x, z). */
  land: [number, number];
  /** The whole flight, bounces and roll included, for drawing. */
  flight: Flight;
}

/** Over the fence, in the bay, foul, or caught. */
export function judge(h: Hit): Outcome {
  const free = fly(h, false);
  const fp = flightPos(free, flightEnd(free));
  const dist = Math.hypot(fp[0] - PLATE.x, fp[2] - PLATE.z);
  const feet = Math.round(dist * 3.281);
  const f = fly(h, true);
  const at = flightPos(f, f.tDecide);
  const land: [number, number] = [at[0], at[2]];
  const base = { dist, feet, t: f.tDecide, land, flight: f };
  if (Math.abs(h.phi) > FOUL) return { verdict: "foul", ...base };
  if (!f.over || h.theta <= 0) return { verdict: "out", ...base };
  // Over. Left of right-centre the outfield bleachers catch it; to right
  // field there is nothing behind the short wall but Vibe Cove.
  const t = Math.min(f.tDecide, f.tOver + 0.25);
  if (f.sea && h.phi >= COVE_FROM) return { verdict: "splash", ...base, t };
  return { verdict: "homer", ...base, t };
}

// ---- A round ------------------------------------------------------------------------

/**
 * Five outs (Jack, Dec 9: ten was too many). A take is not an out; any swing
 * that is not a homer is. Big Sal's record went from 4 to 6 when hitting got
 * easier (Dec 22).
 */
export const OUTS = 5;
/** Big Sal's park record: hit more than this to win the Golden Bat. */
export const CHAMP = 6;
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
