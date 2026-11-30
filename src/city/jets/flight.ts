/**
 * How a Vibe Angel flies. Arcade, not simulation, and on purpose.
 *
 * `src/angels` already has a real flight model, and it is the wrong one for
 * Vibe City: a real jet crosses this whole 360 m city in two and a half
 * seconds and turns on a radius wider than the plate. So these jets cruise at
 * about 55 m/s, turn on a few hundred metres, and keep the two things that
 * make flying feel like flying: you bank to turn, and the nose drops when you
 * run out of speed.
 *
 * Everything here is pure (state in, state out, no renderer) so it can be
 * tested. Body frame: nose +Z, canopy +Y, left wing +X, matching the city's
 * convention that forward is (sin yaw, 0, cos yaw).
 */
import * as THREE from "three";

export interface JetInput {
  /** Nose up +1, nose down -1. */
  pitch: number;
  /** Roll right +1, roll left -1. */
  roll: number;
  /** Afterburner, 0..1. */
  burner: number;
  /** Airbrake (and wheel brakes on the runway), 0..1. */
  brake: number;
  /** Blasters held down. */
  fire?: boolean;
}

export interface JetState {
  pos: THREE.Vector3;
  q: THREE.Quaternion;
  speed: number;
  /** Rolling on the runway rather than flying. */
  rolling: boolean;
}

/** The runway, as a rectangle with a deck height. Wheels only work on it. */
export interface Runway {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  top: number;
}

export interface FlightWorld {
  /** Height of whatever is under (x, z), sea included. */
  floor(x: number, z: number, y: number): number;
  /** Is (x, y, z) inside something solid. */
  blocked(x: number, z: number, y: number): boolean;
  /** Open water at (x, z): a crash there is a splash. */
  wet(x: number, z: number): boolean;
  /** Every deck a jet can roll on (the carrier). */
  runways: Runway[];
}

export type StepOutcome = "ok" | "crash" | "splash" | "touchdown" | "liftoff";

export const CRUISE = 52;
export const BURNER = 92;
export const STALL = 24;
export const ROTATE = 30;

/** What makes one airframe fly differently from another. */
export interface JetSpec {
  cruise: number;
  burner: number;
  stall: number;
  /** Rolling speed at which she will leave the deck. */
  rotate: number;
  /** Pitch rate, rad/s at full stick. */
  pitch: number;
  /** Roll rate, rad/s at full stick. */
  roll: number;
  /** Hard top speed (a dive adds to the burner). */
  top: number;
  /** Ground roll acceleration, m/s^2, without and with the burner. */
  accel: number;
}

/** The Vibe Angel: the reference airframe. */
export const ANGEL_SPEC: JetSpec = { cruise: CRUISE, burner: BURNER, stall: STALL, rotate: ROTATE, pitch: 1.45, roll: 2.6, top: 120, accel: 14 };
/** How far the wheels hang below the jet's origin. */
export const GEAR = 1.15;
const MAX_ALT = 900;

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const fwd = new THREE.Vector3();
const up = new THREE.Vector3();
const left = new THREE.Vector3();
const dq = new THREE.Quaternion();

export function axes(q: THREE.Quaternion) {
  return {
    fwd: new THREE.Vector3(0, 0, 1).applyQuaternion(q),
    up: new THREE.Vector3(0, 1, 0).applyQuaternion(q),
    left: new THREE.Vector3(1, 0, 0).applyQuaternion(q),
  };
}

/** Bank in radians, right wing down positive. */
export function bankOf(q: THREE.Quaternion): number {
  left.copy(X).applyQuaternion(q);
  up.copy(Y).applyQuaternion(q);
  return Math.atan2(left.y, up.y);
}

export function onRunway(r: Runway, x: number, z: number): boolean {
  return x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;
}

/** The runway under (x, z), if any. */
export function runwayAt(rs: Runway[], x: number, z: number): Runway | null {
  for (const r of rs) if (onRunway(r, x, z)) return r;
  return null;
}

/** A jet sitting on the runway, nose pointing along `heading` (radians, city yaw). */
export function parked(x: number, z: number, top: number, heading: number): JetState {
  return {
    pos: new THREE.Vector3(x, top + GEAR, z),
    q: new THREE.Quaternion().setFromAxisAngle(Y, heading),
    speed: 0,
    rolling: true,
  };
}

/**
 * Advance one step. Mutates `s` and says if anything happened.
 * `dt` is clamped, so a hitch does not fling the jet through a tower.
 */
export function stepJet(s: JetState, input: JetInput, world: FlightWorld, dt: number, spec: JetSpec = ANGEL_SPEC): StepOutcome {
  const { cruise: CRUISE, burner: BURNER, stall: STALL, rotate: ROTATE } = spec;
  dt = Math.min(dt, 0.05);
  const pitch = THREE.MathUtils.clamp(input.pitch, -1, 1);
  const roll = THREE.MathUtils.clamp(input.roll, -1, 1);
  const r = runwayAt(world.runways, s.pos.x, s.pos.z) ?? world.runways[0];
  let outcome: StepOutcome = "ok";

  if (s.rolling) {
    // On the wheels: throttle, steer with the roll input, rotate past ROTATE.
    const target = (CRUISE + (BURNER - CRUISE) * input.burner) * (1 - input.brake);
    const accel = input.brake > 0.1 ? -18 * input.brake : spec.accel + 10 * input.burner;
    s.speed = THREE.MathUtils.clamp(s.speed + accel * dt, 0, Math.max(target, 0));
    fwd.copy(Z).applyQuaternion(s.q);
    let yaw = Math.atan2(fwd.x, fwd.z);
    yaw -= roll * dt * (s.speed > 2 ? 0.7 : 0.35);
    s.q.setFromAxisAngle(Y, yaw);
    fwd.set(Math.sin(yaw), 0, Math.cos(yaw));
    s.pos.addScaledVector(fwd, s.speed * dt);
    s.pos.y = r.top + GEAR;
    const nearEnd = !onRunway(r, s.pos.x + fwd.x * 12, s.pos.z + fwd.z * 12);
    if (s.speed >= ROTATE && (pitch > 0.2 || nearEnd)) {
      s.rolling = false;
      // Rotate: nose up a few degrees and off we go.
      dq.setFromAxisAngle(X, -0.16);
      s.q.multiply(dq);
      s.pos.y += 0.2;
      return "liftoff";
    }
    if (!onRunway(r, s.pos.x, s.pos.z)) {
      // Rolled off the end too slowly: into the bay.
      return "splash";
    }
    return "ok";
  }

  // ---- In the air -------------------------------------------------------
  // Pitch and roll in the body frame.
  // Slow jets answer the stick lazily, so a pull just off the deck is a
  // climb and not a loop into the runway.
  const authority = THREE.MathUtils.clamp(s.speed / (CRUISE * 0.87), 0.45, 1);
  dq.setFromAxisAngle(X, -pitch * spec.pitch * authority * dt);
  s.q.multiply(dq);
  dq.setFromAxisAngle(Z, roll * spec.roll * dt);
  s.q.multiply(dq);

  fwd.copy(Z).applyQuaternion(s.q);
  up.copy(Y).applyQuaternion(s.q);
  left.copy(X).applyQuaternion(s.q);
  const bank = Math.atan2(left.y, up.y);

  // Bank to turn: a coordinated turn about the world's vertical. Uses sin, not
  // tan, so a knife edge turns hard instead of infinitely.
  const level = Math.sqrt(Math.max(0, 1 - fwd.y * fwd.y));
  const turn = (9.8 / Math.max(s.speed, 20)) * Math.sin(bank) * 1.6 * level;
  dq.setFromAxisAngle(Y, -turn * dt);
  s.q.premultiply(dq);

  // Let go of the stick and she levels her wings, unless you are upside down
  // in the middle of a loop (then leave the pilot alone).
  if (Math.abs(roll) < 0.1 && up.y > 0.2) {
    dq.setFromAxisAngle(Z, -bank * Math.min(1, dt * 1.6));
    s.q.multiply(dq);
  }

  // Speed: throttle toward a target, gravity along the flight path.
  const target = CRUISE + (BURNER - CRUISE) * input.burner - 22 * input.brake;
  s.speed += (target - s.speed) * Math.min(1, dt * 0.55);
  s.speed -= 9.8 * fwd.y * dt * 0.7;
  s.speed = THREE.MathUtils.clamp(s.speed, Math.min(12, STALL * 0.5), spec.top);

  // Stall: below STALL the nose falls through toward the ground.
  if (s.speed < STALL) {
    const drop = (STALL - s.speed) * 0.09 * dt;
    // Rotate the nose toward straight down, about the axis between them.
    const down = new THREE.Vector3(0, -1, 0);
    const axis = fwd.clone().cross(down);
    if (axis.lengthSq() > 1e-6) {
      axis.normalize();
      dq.setFromAxisAngle(axis, drop);
      s.q.premultiply(dq);
    }
  }
  s.q.normalize();

  fwd.copy(Z).applyQuaternion(s.q);
  s.pos.addScaledVector(fwd, s.speed * dt);
  // A little sink when slow, so a stalled jet actually comes down.
  s.pos.y -= Math.max(0, STALL + 6 - s.speed) * 0.25 * dt;
  if (s.pos.y > MAX_ALT) s.pos.y = MAX_ALT;

  // ---- Did we hit anything -------------------------------------------------
  const { x, y, z } = s.pos;
  const under = runwayAt(world.runways, x, z);
  if (under && y - GEAR <= under.top + 0.05) {
    up.copy(Y).applyQuaternion(s.q);
    const gentle = fwd.y > -0.3 && Math.abs(Math.atan2(left.copy(X).applyQuaternion(s.q).y, up.y)) < 0.5 && up.y > 0.7;
    if (gentle) {
      s.rolling = true;
      s.pos.y = under.top + GEAR;
      const yaw = Math.atan2(fwd.x, fwd.z);
      s.q.setFromAxisAngle(Y, yaw);
      s.speed = Math.min(s.speed, CRUISE);
      return "touchdown";
    }
    return "crash";
  }
  const floor = world.floor(x, z, y);
  if (y < floor + 0.6) {
    outcome = world.wet(x, z) ? "splash" : "crash";
  } else if (world.blocked(x, z, y)) {
    outcome = "crash";
  }
  return outcome;
}

/** A fresh input with nothing pressed. */
export function idleInput(): JetInput {
  return { pitch: 0, roll: 0, burner: 0, brake: 0 };
}
