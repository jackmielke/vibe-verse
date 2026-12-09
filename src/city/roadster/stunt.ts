/**
 * The two stunts on the beach by the Volt Skyport, as pure motion.
 *
 *  - **The Volt Loop**: a towering curved ramp. Hit it fast and the car
 *    climbs the curve, past vertical, until it hangs upside down at the
 *    lip, held on by its fans. Then it lets go, a ring of thrusters rolls
 *    it upright on the way down, and it lands on its wheels.
 *  - **The Car Hop**: a kicker in front of five parked cars. The car jumps
 *    the lot with its jets, rolling a full turn on the way over.
 *
 * Both lanes run north (towards -z), so a car on them faces yaw 0. While a
 * stunt runs it owns the car: `stepStunt` moves it, and `index.ts` hands
 * it back to `stepRoadster` when it lands (or when you hold Space on the
 * way down, which flies you out of it).
 */
import { HOP, LOOP, STUNT_MIN_SPEED } from "./layout";

export type StuntKind = "loop" | "hop";
export type StuntPhase = "climb" | "hang" | "drop" | "ramp" | "fly";

export interface Stunt {
  kind: StuntKind;
  phase: StuntPhase;
  /** Seconds in this phase. */
  t: number;
  /** Loop: angle round the curve, 0 at the bottom, PI hanging at the lip. */
  theta: number;
  /** Speed along the path (loop, ramp). */
  v: number;
  pos: { x: number; y: number; z: number };
  vel: { x: number; y: number; z: number };
  yaw: number;
  pitch: number;
  roll: number;
  /** Wheels folded into thrusters, 0..1. */
  fold: number;
  thrust: number;
  /** Ground under the lane, where the stunt began. */
  base: number;
  /** Hop: flight time worked out at take-off. */
  flight: number;
}

const G = 12;
/** How far before the deck's foot the loop takes the car. */
export const LOOP_LINE = 3.6;
const HANG_S = 0.9;
const ROLL_S = 0.85;

/** A point on the loop's curve (the deck the wheels touch). */
export function loopPoint(theta: number, base: number) {
  return { y: base + LOOP.r - LOOP.r * Math.cos(theta), z: LOOP.z0 - LOOP.r * Math.sin(theta) };
}

/** Facing roughly up a lane (north), within this many radians. */
const LINED_UP = 0.4;
function headingNorth(yaw: number) {
  const a = Math.atan2(Math.sin(yaw), Math.cos(yaw));
  return Math.abs(a) < LINED_UP;
}

/**
 * Did this step of a car on its wheels cross a stunt's start line, lined up
 * and in the lane? Returns which one, with `fast` saying whether it is
 * quick enough to go (a slow car just meets the ramp).
 */
export function stuntGate(
  prev: { x: number; z: number },
  cur: { x: number; z: number },
  yaw: number,
  speed: number,
): { kind: StuntKind; fast: boolean } | null {
  if (!headingNorth(yaw) || speed < 2) return null;
  const fast = speed >= STUNT_MIN_SPEED;
  // The line is a car's length out from the deck, so the nose never
  // reaches the ramp's collision before the stunt takes over.
  const loopLine = LOOP.z0 + LOOP_LINE;
  if (Math.abs(cur.x - LOOP.x) < LOOP.w / 2 - 0.8 && prev.z > loopLine && cur.z <= loopLine) return { kind: "loop", fast };
  if (Math.abs(cur.x - HOP.x) < HOP.w / 2 && prev.z > HOP.z && cur.z <= HOP.z) return { kind: "hop", fast };
  return null;
}

export function startLoop(speed: number, x: number, base: number, z = LOOP.z0): Stunt {
  return {
    kind: "loop",
    phase: "climb",
    t: 0,
    theta: 0,
    v: Math.min(32, Math.max(STUNT_MIN_SPEED, speed)),
    pos: { x, y: base, z: Math.max(LOOP.z0, z) },
    vel: { x: 0, y: 0, z: 0 },
    yaw: 0,
    pitch: 0,
    roll: 0,
    fold: 0,
    thrust: 0,
    base,
    flight: 0,
  };
}

export function startHop(speed: number, x: number, base: number): Stunt {
  return {
    kind: "hop",
    phase: "ramp",
    t: 0,
    theta: 0,
    v: Math.min(30, Math.max(18, speed * 1.05)),
    pos: { x, y: base, z: HOP.z },
    vel: { x: 0, y: 0, z: 0 },
    yaw: 0,
    pitch: 0,
    roll: 0,
    fold: 0,
    thrust: 0,
    base,
    flight: 0,
  };
}

/** Where on a lane the car should be, sideways: drawn gently to the middle. */
function centre(st: Stunt, laneX: number, dt: number) {
  st.pos.x += (laneX - st.pos.x) * Math.min(1, dt * 3);
}

const ease = (k: number) => {
  const c = Math.min(1, Math.max(0, k));
  return c * c * (3 - 2 * c);
};

/**
 * One step. `floor(x, z, y)` is the ground under a point. Returns "land"
 * on the frame the wheels touch, otherwise "go".
 */
export function stepStunt(st: Stunt, dt: number, floor: (x: number, z: number, y: number) => number): "go" | "land" {
  dt = Math.min(dt, 0.05);
  st.t += dt;
  if (st.kind === "loop") {
    if (st.phase === "climb" && st.pos.z > LOOP.z0 + 1e-3 && st.theta === 0) {
      // The last few metres of sand to the foot of the deck.
      centre(st, LOOP.x, dt);
      st.pos.z = Math.max(LOOP.z0, st.pos.z - st.v * dt);
      st.pos.y = st.base;
      return "go";
    }
    if (st.phase === "climb") {
      centre(st, LOOP.x, dt);
      // Gravity takes speed off as it climbs; the fans keep it on the deck.
      const h = st.pos.y - st.base;
      const v = Math.sqrt(Math.max(8 * 8, st.v * st.v - 2 * 9.8 * h));
      st.theta = Math.min(Math.PI, st.theta + (v / LOOP.r) * dt);
      const p = loopPoint(st.theta, st.base);
      st.pos.y = p.y;
      st.pos.z = p.z;
      st.pitch = st.theta;
      st.thrust = 0.25 + 0.35 * Math.sin(st.theta * 0.5);
      if (st.theta >= Math.PI) {
        st.phase = "hang";
        st.t = 0;
      }
      return "go";
    }
    if (st.phase === "hang") {
      // Upside down at the lip, held by suction. The fans scream.
      st.thrust = 0.7 + 0.2 * Math.sin(st.t * 30);
      if (st.t >= HANG_S) {
        // Let go. Same attitude written the other way round: facing south,
        // rolled over, so the roll upright is a plain roll.
        st.phase = "drop";
        st.t = 0;
        st.yaw = Math.PI;
        st.pitch = 0;
        st.roll = Math.PI;
        st.vel = { x: 0, y: 0, z: 4.5 };
      }
      return "go";
    }
    // Drop: free fall while the nozzle ring rolls it upright, then the jets
    // underneath catch it and set it down.
    st.roll = Math.PI * (1 - ease(st.t / ROLL_S));
    st.fold = Math.min(1, st.fold + dt / 0.45);
    const ground = floor(st.pos.x, st.pos.z, st.pos.y + 0.5);
    const h = st.pos.y - ground;
    let a = -9.8;
    if (st.t > ROLL_S * 0.7 && st.vel.y < 0) {
      const need = (st.vel.y * st.vel.y) / (2 * Math.max(0.35, h - 0.25));
      if (need > 4) a = Math.min(30, need);
    }
    st.thrust = st.t < ROLL_S ? 1 : Math.min(1, Math.max(0.3, (a + 9.8) / 30));
    st.vel.y += a * dt;
    st.vel.z *= Math.exp(-dt * 0.4);
    st.pos.y += st.vel.y * dt;
    st.pos.z += st.vel.z * dt;
    st.pitch *= Math.exp(-dt * 6);
    const g2 = floor(st.pos.x, st.pos.z, st.pos.y + 0.5);
    if (st.pos.y <= g2 + 0.02 && st.t > ROLL_S * 0.6) {
      st.pos.y = g2;
      st.roll = 0;
      return "land";
    }
    return "go";
  }

  // ---- The hop ----
  if (st.phase === "ramp") {
    centre(st, HOP.x, dt);
    const k = Math.min(1, st.t * st.v / HOP.len);
    st.pos.z = HOP.z - k * HOP.len;
    st.pos.y = st.base + k * HOP.h;
    st.pitch = Math.atan2(HOP.h, HOP.len);
    st.yaw *= Math.exp(-dt * 10);
    if (k >= 1) {
      st.phase = "fly";
      st.t = 0;
      const a = HOP.angle;
      st.vel = { x: 0, y: st.v * Math.sin(a), z: -st.v * Math.cos(a) };
      // Time back down to the lane, for timing the roll.
      const vy = st.vel.y, y0 = HOP.h;
      st.flight = (vy + Math.sqrt(vy * vy + 2 * G * y0)) / G;
    }
    return "go";
  }
  st.yaw *= Math.exp(-dt * 10);
  st.vel.y -= G * dt;
  st.pos.x += st.vel.x * dt;
  st.pos.y += st.vel.y * dt;
  st.pos.z += st.vel.z * dt;
  const hz = Math.hypot(st.vel.x, st.vel.z);
  st.pitch = Math.atan2(st.vel.y, hz) * 0.55;
  // Side jets spin it once round, in the middle of the flight.
  const k = (st.t - st.flight * 0.12) / (st.flight * 0.62);
  st.roll = Math.PI * 2 * ease(k);
  if (k >= 1) st.roll = 0;
  st.fold = st.t < st.flight * 0.75 ? Math.min(1, st.fold + dt / 0.3) : Math.max(0, st.fold - dt / 0.3);
  st.thrust = st.t < 0.35 || st.t > st.flight * 0.8 ? 1 : 0.35;
  const ground = floor(st.pos.x, st.pos.z, st.pos.y + 0.5);
  if (st.vel.y < 0 && st.pos.y <= ground + 0.02) {
    st.pos.y = ground;
    st.roll = 0;
    st.pitch = 0;
    return "land";
  }
  return "go";
}
