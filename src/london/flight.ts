/**
 * The player's biplane: arcade flight as a pure step, so a script can fly it
 * without a frame rate (`window.__london.settle`).
 *
 * Bank to turn, pitch to climb, a throttle that never stalls. Hitting a roof
 * bounces you off it with a dent; out of health, the plane goes into a death
 * spiral (Kai's favourite) and the pilot bails out.
 */

export interface Flight {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  hp: number;
  /** Seconds left in the death spiral, or 0. */
  spiral: number;
  /** Seconds before another bump can dent the plane. */
  bumpCool: number;
}

export interface FlightInput {
  /** -1 dive .. 1 climb. */
  pitch: number;
  /** -1 bank left .. 1 bank right. */
  roll: number;
  /** -1 slow .. 1 fast. */
  throttle: number;
}

export const PLANE_HP = 12;
export const CRUISE = 42;
export const CEILING = 420;

export function newFlight(x: number, y: number, z: number, yaw: number): Flight {
  return { x, y, z, yaw, pitch: 0, roll: 0, speed: CRUISE, hp: PLANE_HP, spiral: 0, bumpCool: 0 };
}

export function forward(f: Flight): [number, number, number] {
  const c = Math.cos(f.pitch);
  return [Math.sin(f.yaw) * c, Math.sin(f.pitch), Math.cos(f.yaw) * c];
}

/**
 * Advance `f` by `dt` seconds. `floor(x, z)` is the height of whatever is
 * under the plane (ground or roof). Returns "bump" on a scrape, "bail" when a
 * spiral ends, else null.
 */
export function stepFlight(f: Flight, inp: FlightInput, dt: number, floor: (x: number, z: number) => number): "bump" | "bail" | null {
  f.bumpCool = Math.max(0, f.bumpCool - dt);
  if (f.spiral > 0) {
    f.spiral -= dt;
    f.roll += dt * 5.5;
    f.pitch += (-0.75 - f.pitch) * Math.min(1, dt * 2);
    f.yaw -= dt * 1.9;
    f.speed += (30 - f.speed) * Math.min(1, dt);
  } else {
    const targetRoll = inp.roll * 1.05;
    f.roll += (targetRoll - f.roll) * Math.min(1, dt * 3.2);
    f.pitch = Math.max(-1.15, Math.min(1.15, f.pitch + inp.pitch * 1.25 * dt));
    // Let go and it levels out, slowly.
    if (Math.abs(inp.pitch) < 0.05) f.pitch *= 1 - Math.min(1, dt * 0.35);
    f.yaw -= Math.sin(f.roll) * 1.05 * dt;
    const target = CRUISE + inp.throttle * 18;
    f.speed += (target - f.speed) * Math.min(1, dt * 0.8);
    f.speed -= Math.sin(f.pitch) * 10 * dt;
    f.speed = Math.max(24, Math.min(70, f.speed));
  }
  const [fx, fy, fz] = forward(f);
  f.x += fx * f.speed * dt;
  f.y += fy * f.speed * dt;
  f.z += fz * f.speed * dt;
  if (f.y > CEILING) {
    f.y = CEILING;
    f.pitch = Math.min(f.pitch, 0);
  }
  // Keep inside the map: a gentle turn back toward the city.
  const r = Math.hypot(f.x, f.z);
  if (r > 900 && f.spiral <= 0) {
    const home = Math.atan2(-f.x, -f.z);
    let d = home - f.yaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    f.yaw += Math.sign(d) * Math.min(Math.abs(d), dt * 1.2);
  }
  const g = floor(f.x, f.z) + 2.5;
  if (f.y < g) {
    f.y = g;
    if (f.spiral > 0) {
      f.spiral = 0;
      return "bail";
    }
    f.pitch = Math.max(f.pitch, 0.35);
    if (f.bumpCool <= 0) {
      f.bumpCool = 1;
      f.hp -= 2;
      if (f.hp <= 0) f.spiral = 0.01;
      return "bump";
    }
  }
  if (f.spiral > 0 && f.spiral <= dt) {
    // Spiral timer ran out in the air: bail anyway.
    f.spiral = 0;
    return "bail";
  }
  return null;
}

/** Take a hit; starts the spiral when the plane runs out. */
export function hurtPlane(f: Flight, dmg: number) {
  if (f.spiral > 0) return;
  f.hp -= dmg;
  if (f.hp <= 0) {
    f.hp = 0;
    f.spiral = 6;
  }
}
