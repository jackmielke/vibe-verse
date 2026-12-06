/**
 * How the Volt Roadster moves. Pure: no three.js scene, no DOM, so the
 * whole thing runs in node (`src/test/cityRoadster.test.ts`).
 *
 * Two modes and the hop between them:
 *
 *  - **drive**: a very quick electric sports car. Grip, a little slide at
 *    speed, steering that tightens as you slow down, regen that refills the
 *    battery while you roll.
 *  - **air**: the wheels fold flat and become four thruster rings. The
 *    thrusters hold your height on their own (letting go of everything
 *    is a hover, which is the whole trick of a flying car), Space climbs,
 *    C sinks, W pushes the nose forward. Momentum carries; turns bank.
 *  - Takeoff folds the wheels over `FOLD_S` while the thrusters spool up;
 *    touching down slowly unfolds them and you are a car again. Come down
 *    hard and you bounce, not die: this is a toy, the punishment is speed.
 *
 * Heading is a yaw where 0 faces -z, the same as City's camYaw.
 */

export interface V3 {
  x: number;
  y: number;
  z: number;
}

export interface RoadsterWorld {
  /** Height of whatever is under (x, z) at or below y (sea level is 0). */
  floor(x: number, z: number, y: number): number;
  /** Is the point inside something solid. */
  blocked(x: number, z: number, y: number): boolean;
  /** Open water at (x, z). */
  wet(x: number, z: number): boolean;
}

export interface RoadsterInput {
  /** -1 (brake / reverse) .. 1 (go). */
  throttle: number;
  /** -1 left .. 1 right. */
  steer: number;
  /** 0..1: climb (and, on the ground, take off). */
  lift: number;
  /** 0..1: sink. */
  sink: number;
  /** 0 or 1: the boost. */
  boost: number;
}

export type Mode = "drive" | "takeoff" | "air";

export interface RoadsterState {
  pos: V3;
  vel: V3;
  yaw: number;
  mode: Mode;
  /** 0 wheels down .. 1 folded flat as thrusters. */
  fold: number;
  /** 0..1, the battery. */
  battery: number;
  /** Visual lean, radians: nose down is negative. */
  pitch: number;
  /** Visual bank, radians: right wing down is positive. */
  roll: number;
  /** 0..1 how hard the thrusters are working, for the glow and the sound. */
  thrust: number;
  /** Seconds since the last bump, for the camera shake. */
  bumpAge: number;
  /** Wheel spin, radians, for the model. */
  spin: number;
  /** Front wheel steer angle, radians, for the model. */
  wheelSteer: number;
}

export type StepEvent = "liftoff" | "touchdown" | "bump" | "splashdown" | "flat";

/** Metres per second. Top speed on the road and with the boost. */
export const DRIVE_TOP = 58;
export const DRIVE_BOOST_TOP = 72;
/** Electric: everything at once. About 1.9 s to 27 m/s (60 mph). */
export const DRIVE_ACCEL = 14.5;
export const AIR_TOP = 70;
export const AIR_BOOST_TOP = 96;
export const AIR_ACCEL = 17;
/** Fastest climb and sink with the stick held, m/s. */
export const CLIMB = 15;
export const SINK = 12;
/** How long the wheels take to fold or unfold. */
export const FOLD_S = 0.7;
/** Soft ceiling: the thrusters run out of air above it. */
export const CEILING = 380;
/** Over water the thrusters keep this much air under you. */
export const WATER_CUSHION = 1.4;
/** Faster than this downwards at touchdown and it is a bounce, not a landing. */
export const HARD_LANDING = 11;
/** A full battery is this many seconds of cruising in the air. */
export const FLIGHT_SECONDS = 210;
/** Car half extents for the wall test: half width, half length. */
export const HALF_W = 0.95;
export const HALF_L = 2.15;
const G = 20;

export function parked(x: number, y: number, z: number, yaw: number): RoadsterState {
  return {
    pos: { x, y, z },
    vel: { x: 0, y: 0, z: 0 },
    yaw,
    mode: "drive",
    fold: 0,
    battery: 1,
    pitch: 0,
    roll: 0,
    thrust: 0,
    bumpAge: 99,
    spin: 0,
    wheelSteer: 0,
  };
}

export function idleInput(): RoadsterInput {
  return { throttle: 0, steer: 0, lift: 0, sink: 0, boost: 0 };
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** Signed speed along the heading. */
export function forwardSpeed(s: RoadsterState): number {
  return -Math.sin(s.yaw) * s.vel.x + -Math.cos(s.yaw) * s.vel.z;
}

export function groundSpeed(s: RoadsterState): number {
  return Math.hypot(s.vel.x, s.vel.z);
}

/** The ground (or the water cushion) under the car. */
export function groundUnder(world: RoadsterWorld, x: number, z: number, y: number): number {
  const f = world.floor(x, z, y + 0.6);
  return world.wet(x, z) ? Math.max(f, 0) : f;
}

/**
 * Would the car's footprint at (x, z), with its belly at y, be inside
 * something? Five points: the corners and the middle, at knee height, so a
 * kerb or a ramp does not count as a wall.
 */
export function hits(world: RoadsterWorld, x: number, z: number, y: number, yaw: number): boolean {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const rx = -fz, rz = fx;
  const h = y + 0.65;
  if (world.blocked(x, z, h)) return true;
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    const px = x + fx * HALF_L * a + rx * HALF_W * b;
    const pz = z + fz * HALF_L * a + rz * HALF_W * b;
    if (world.blocked(px, pz, h)) return true;
  }
  return false;
}

/**
 * Advance one step. Returns what happened worth telling the player.
 */
export function stepRoadster(s: RoadsterState, input: RoadsterInput, world: RoadsterWorld, dt: number): StepEvent[] {
  const out: StepEvent[] = [];
  dt = Math.min(dt, 0.05);
  if (dt <= 0) return out;
  const throttle = clamp(input.throttle, -1, 1);
  const steer = clamp(input.steer, -1, 1);
  const boost = input.boost > 0.5 && s.battery > 0.02 ? 1 : 0;
  const empty = s.battery <= 0;
  const lift = empty ? 0 : clamp(input.lift, 0, 1);
  const sink = clamp(input.sink, 0, 1);
  s.bumpAge += dt;
  const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw);
  let fwd = s.vel.x * fx + s.vel.z * fz;
  let side = s.vel.x * -fz + s.vel.z * fx;

  if (s.mode === "drive") {
    // ---- On the wheels ------------------------------------------------
    s.fold = Math.max(0, s.fold - dt / FOLD_S);
    const top = boost ? DRIVE_BOOST_TOP : DRIVE_TOP;
    if (throttle > 0.05) {
      // Full torque from a standstill, tapering towards the top.
      const taper = 1 - clamp(fwd / top, 0, 1) ** 2;
      fwd += (fwd < -0.5 ? 26 : DRIVE_ACCEL * (boost ? 1.35 : 1) * taper) * throttle * dt;
    } else if (throttle < -0.05) {
      // Brake, then creep backwards.
      fwd += (fwd > 0.5 ? -30 : -7 * (fwd > -9 ? 1 : 0)) * -throttle * dt;
    } else {
      // Coasting: rolling resistance and regen.
      const d = (0.9 + Math.abs(fwd) * 0.035) * dt;
      fwd = Math.abs(fwd) <= d ? 0 : fwd - Math.sign(fwd) * d;
    }
    fwd -= fwd * Math.abs(fwd) * 0.0006 * dt;
    // Steering tightens at low speed and calms at high speed.
    const sp = Math.abs(fwd);
    const turn = steer * Math.min(1, sp / 4) * (2.1 / (1 + sp * 0.045)) * Math.sign(fwd || 1);
    s.yaw -= turn * dt;
    s.wheelSteer += (steer * 0.5 / (1 + sp * 0.03) - s.wheelSteer) * Math.min(1, dt * 10);
    // Grip: sideways speed dies fast, a touch slower at speed (a little slide).
    side *= Math.exp(-dt * (sp > 35 ? 5 : 9));
    s.spin += (fwd / 0.36) * dt;
    // Regen and the trickle while you drive.
    s.battery = Math.min(1, s.battery + dt * (0.012 + sp * 0.0004));
    s.roll += (clamp(-turn * sp * 0.012, -0.08, 0.08) - s.roll) * Math.min(1, dt * 6);
    const accelLean = throttle > 0.05 ? 0.035 : throttle < -0.05 && fwd > 1 ? -0.05 : 0;
    s.pitch += (accelLean - s.pitch) * Math.min(1, dt * 5);
    s.thrust += (0 - s.thrust) * Math.min(1, dt * 4);
    // A takeoff needs a little charge in hand, or a flat car would hop.
    if (lift > 0.1 && s.battery > 0.05) {
      s.mode = "takeoff";
      s.vel.y = Math.max(s.vel.y, 1.2);
    }
  } else {
    // ---- Thrusters ----------------------------------------------------
    if (s.mode === "takeoff") {
      s.fold = Math.min(1, s.fold + dt / FOLD_S);
      if (s.fold >= 1) {
        s.mode = "air";
        out.push("liftoff");
      }
    } else s.fold = Math.min(1, s.fold + dt / FOLD_S);
    const folding = s.mode === "takeoff";
    const top = boost ? AIR_BOOST_TOP : AIR_TOP;
    const authority = folding ? 0.35 : 1;
    if (throttle > 0.05) {
      const taper = 1 - clamp(fwd / top, 0, 1) ** 2;
      fwd += AIR_ACCEL * (boost ? 1.5 : 1) * taper * throttle * authority * dt;
    } else if (throttle < -0.05) {
      fwd += (fwd > 0.5 ? -24 : -8 * (fwd > -12 ? 1 : 0)) * -throttle * authority * dt;
    } else {
      // Let go and the thrusters bring you to a hover.
      fwd *= Math.exp(-dt * 0.55);
    }
    fwd -= fwd * Math.abs(fwd) * 0.0007 * dt;
    // Air turns are a yaw, slower at speed, with a long slide into them.
    const sp = Math.abs(fwd);
    const turn = steer * (1.75 / (1 + sp * 0.012)) * authority;
    s.yaw -= turn * dt;
    s.wheelSteer += (0 - s.wheelSteer) * Math.min(1, dt * 6);
    side *= Math.exp(-dt * 2.4);
    // Vertical: the thrusters chase a climb rate, so nothing held is a hover.
    let want = (lift - sink) * (lift > sink ? CLIMB : SINK) * (boost && lift > 0.1 ? 1.25 : 1);
    if (folding) want = Math.max(want, 2.2);
    // Landing assist: close to the ground the thrusters flare, so holding
    // sink all the way down ends in a touchdown, not a bounce.
    {
      const below = groundUnder(world, s.pos.x, s.pos.z, s.pos.y);
      const h = s.pos.y - (world.wet(s.pos.x, s.pos.z) ? Math.max(below, WATER_CUSHION) : below);
      if (h < 6) want = Math.max(want, -2.5 - h * 1.4);
    }
    if (empty) want = -3.2;
    if (s.pos.y > CEILING) want = Math.min(want, -2);
    s.vel.y += (want - s.vel.y) * Math.min(1, dt * (empty ? 1.2 : 2.8));
    // The battery: cruising, climbing and boosting all cost.
    const draw = 1 / FLIGHT_SECONDS * (0.7 + 0.4 * lift + 0.8 * boost + Math.abs(throttle) * 0.25);
    const was = s.battery;
    s.battery = Math.max(0, s.battery - draw * dt);
    if (was > 0 && s.battery <= 0) out.push("flat");
    s.thrust += (clamp(0.45 + lift * 0.45 + Math.abs(throttle) * 0.2 + boost * 0.4 - sink * 0.25, 0.15, 1) - s.thrust) * Math.min(1, dt * 5);
    s.roll += (clamp(turn * sp * 0.022 + side * 0.01, -0.6, 0.6) - s.roll) * Math.min(1, dt * 3.5);
    const accelLean = throttle > 0.05 ? -0.07 - boost * 0.05 : throttle < -0.05 && fwd > 2 ? 0.12 : 0;
    s.pitch += (accelLean + clamp(s.vel.y * 0.006, -0.08, 0.08) - s.pitch) * Math.min(1, dt * 3);
    s.spin += dt * 30 * s.thrust;
  }

  // Back to world velocity.
  const nfx = -Math.sin(s.yaw), nfz = -Math.cos(s.yaw);
  s.vel.x = nfx * fwd + -nfz * side;
  s.vel.z = nfz * fwd + nfx * side;

  // ---- Move, with walls ---------------------------------------------------
  const nx = s.pos.x + s.vel.x * dt;
  const nz = s.pos.z + s.vel.z * dt;
  const hitSpeed = Math.hypot(s.vel.x, s.vel.z);
  if (!hits(world, nx, nz, s.pos.y, s.yaw)) {
    s.pos.x = nx;
    s.pos.z = nz;
  } else if (!hits(world, nx, s.pos.z, s.pos.y, s.yaw)) {
    // Slide along a wall facing z.
    s.pos.x = nx;
    s.vel.z *= -0.25;
    if (hitSpeed > 9) bump(s, out, 0.75);
  } else if (!hits(world, s.pos.x, nz, s.pos.y, s.yaw)) {
    s.pos.z = nz;
    s.vel.x *= -0.25;
    if (hitSpeed > 9) bump(s, out, 0.75);
  } else {
    s.vel.x *= -0.3;
    s.vel.z *= -0.3;
    if (hitSpeed > 4) bump(s, out, 0.3);
  }

  // ---- Up and down ----------------------------------------------------------
  const ground = groundUnder(world, s.pos.x, s.pos.z, s.pos.y);
  const overWater = world.wet(s.pos.x, s.pos.z);
  if (s.mode === "drive") {
    if (overWater && ground <= 0.05 && s.pos.y <= ground + 0.3) {
      // Drove off the quay. The thrusters catch it, a little embarrassed.
      s.mode = "takeoff";
      s.vel.y = 3;
      out.push("splashdown");
    } else if (s.pos.y - ground > 0.45) {
      // Off a ledge: fall.
      s.vel.y -= G * dt;
      s.pos.y += s.vel.y * dt;
      if (s.pos.y <= ground) {
        if (s.vel.y < -HARD_LANDING) bump(s, out, 0.6);
        s.pos.y = ground;
        s.vel.y = 0;
      }
    } else {
      // On the road: follow it, up a kerb or a ramp included.
      s.pos.y = ground;
      s.vel.y = 0;
    }
  } else {
    const ny = s.pos.y + s.vel.y * dt;
    const floor = overWater ? Math.max(ground, WATER_CUSHION) : ground;
    if (s.vel.y > 0 && hits(world, s.pos.x, s.pos.z, ny + 0.8, s.yaw)) {
      // Something overhead.
      s.vel.y = -1;
    } else if (ny <= floor) {
      if (overWater && floor === WATER_CUSHION && ground < WATER_CUSHION) {
        // Riding the cushion of air over the water.
        s.pos.y = WATER_CUSHION;
        s.vel.y = Math.max(0, s.vel.y);
      } else if (s.mode === "air" && s.vel.y < -HARD_LANDING) {
        s.pos.y = floor;
        s.vel.y = 5;
        bump(s, out, 0.4);
      } else if (s.mode === "air" && lift < 0.1) {
        // Touchdown: the wheels come back down.
        s.pos.y = floor;
        s.vel.y = 0;
        s.mode = "drive";
        out.push("touchdown");
      } else {
        s.pos.y = floor;
        s.vel.y = Math.max(0, s.vel.y);
      }
    } else s.pos.y = ny;
  }
  return out;
}

function bump(s: RoadsterState, out: StepEvent[], keep: number) {
  s.vel.x *= keep;
  s.vel.z *= keep;
  if (s.bumpAge > 0.35) out.push("bump");
  s.bumpAge = 0;
}
