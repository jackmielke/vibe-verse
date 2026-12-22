/**
 * Glowtide: the ride, pure. An orca (or a dolphin) that cruises at the
 * surface, dives on a held key, breaches when you let go from deep, hops on
 * Space, spins and flips in the air and lands clean or in a belly flop.
 *
 * No three.js here: `src/test/glowtide.test.ts` rides the course on the
 * autopilot below and holds it to most of the rings.
 */
import { waveH, ringGauge, type Ring } from "./course";

export type MountKey = "orca" | "dolphin";

export interface Mount {
  key: MountKey;
  name: string;
  emoji: string;
  line: string;
  /** m/s */
  cruise: number;
  boost: number;
  /** rad/s at full lock */
  turn: number;
  /** upward speed of a hop off the surface */
  hop: number;
  /** body length, metres */
  length: number;
}

/** What the ride reads off a mount. Flipper's animals (src/city/flipper) fit it too. */
export type MountStats = Pick<Mount, "cruise" | "boost" | "turn" | "hop">;

export const MOUNTS: Record<MountKey, Mount> = {
  orca: { key: "orca", name: "Orca", emoji: "🐋", line: "Heavy, smooth, unstoppable. Huge breaches.", cruise: 27, boost: 42, turn: 1.55, hop: 13, length: 8 },
  dolphin: { key: "dolphin", name: "Dolphin", emoji: "🐬", line: "Quicker on the turn and faster flat out.", cruise: 29, boost: 45, turn: 1.95, hop: 13.6, length: 5.6 },
};

/** Body centre under the moving surface while cruising. */
export const SWIM_Y = -0.45;
export const DEEP_Y = -5.4;
export const G = 24;
export const BOOST_DRAIN = 0.3;
const TAU = Math.PI * 2;

export interface Rider {
  x: number;
  y: number;
  z: number;
  vy: number;
  h: number;
  speed: number;
  air: boolean;
  rising: boolean;
  diving: boolean;
  boosting: boolean;
  meter: number;
  spin: number;
  flip: number;
  roll: number;
  airT: number;
  dist: number;
  /** Time left on a sloppy landing's slowdown. */
  stun: number;
}

export interface Input {
  steer: number;
  /** Air: + rolls the nose down (front flip), - back flip. */
  pitch: number;
  boost: boolean;
  dive: boolean;
  /** Edge: pressed this step. */
  jump: boolean;
}

export const NO_INPUT: Input = { steer: 0, pitch: 0, boost: false, dive: false, jump: false };

export type RideEvent =
  | { k: "hop" }
  | { k: "breach"; power: number }
  | { k: "dive" }
  | { k: "land"; clean: boolean; spins: number; flips: number; airT: number };

export function makeRider(m: MountStats, x = 0, z = 0, h = 0): Rider {
  return { x, y: SWIM_Y, z, vy: 0, h, speed: m.cruise, air: false, rising: false, diving: false, boosting: false, meter: 0.5, spin: 0, flip: 0, roll: 0, airT: 0, dist: 0, stun: 0 };
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** Nearest whole turn and how far off it you are. */
export function turns(a: number): { n: number; off: number } {
  const n = Math.round(a / TAU);
  return { n, off: Math.abs(a - n * TAU) };
}

/**
 * `surfAt` is the sea under the rider: Glowtide's own swell by default, Vibe
 * City's `seaSurfaceAt` for Flipper. `deep` is how far under it a held dive
 * goes (Glowtide's is a fixed depth).
 */
export function step(r: Rider, inp: Input, dt: number, t: number, m: MountStats, surfAt: (x: number, z: number, t: number) => number = waveH, deep?: number, glue = false): RideEvent[] {
  const ev: RideEvent[] = [];
  const surf = surfAt(r.x, r.z, t);
  const steer = clamp(inp.steer, -1, 1);

  // Speed.
  r.boosting = inp.boost && r.meter > 0.01 && r.stun <= 0;
  if (r.boosting) r.meter = Math.max(0, r.meter - BOOST_DRAIN * dt);
  const under = r.y < surf - 1.6;
  let target = r.boosting ? m.boost : m.cruise;
  if (under && !r.air) target += 3;
  if (r.stun > 0) { r.stun -= dt; target *= 0.6; }
  r.speed += (target - r.speed) * (1 - Math.exp(-(r.boosting ? 2.2 : 1.1) * dt));

  // Heading.
  r.h += steer * m.turn * dt * (r.air ? 0.18 : 1);
  r.roll += (-steer * (r.air ? 0.1 : 0.55) - r.roll) * (1 - Math.exp(-6 * dt));

  if (!r.air) {
    const wasDiving = r.diving;
    r.diving = inp.dive && !r.rising;
    if (r.diving && !wasDiving && r.y > surf - 1) ev.push({ k: "dive" });
    // Let go from deep and the whale comes up like a rocket.
    const depth = surf + SWIM_Y - r.y;
    if (!r.rising && wasDiving && (!inp.dive || inp.jump) && depth > 1.6) {
      r.rising = true;
      r.diving = false;
      r.vy = Math.max(r.vy, 6 + depth * 2.3 + r.speed * 0.12);
    }
    if (r.rising) {
      r.y += r.vy * dt;
      if (r.y > surf + SWIM_Y + 0.15) {
        r.rising = false;
        r.air = true;
        r.airT = 0;
        ev.push({ k: "breach", power: r.vy });
      }
    } else if (glue && !r.diving && r.y > surf - 1.2) {
      // Big Air: the body rides the face of the swell exactly, and when the
      // sea falls away under it faster than gravity can follow (the crest),
      // it keeps going up. That is the launch.
      const sp = r.speed * dt;
      const s1 = surfAt(r.x + Math.sin(r.h) * sp, r.z + Math.cos(r.h) * sp, t + dt);
      const vs = (s1 - surf) / dt;
      if (r.vy > 4 && r.vy - vs > G * dt * 1.15) {
        r.air = true;
        r.airT = 0;
        ev.push({ k: "breach", power: r.vy });
        r.y += r.vy * dt;
      } else {
        r.vy = vs;
        r.y = surf + SWIM_Y;
        if (inp.jump) {
          r.air = true;
          r.airT = 0;
          r.vy = Math.max(vs, 0) + m.hop + r.speed * 0.05;
          ev.push({ k: "hop" });
        }
      }
    } else {
      const goal = r.diving ? (deep === undefined ? DEEP_Y : surf - deep) : surf + SWIM_Y;
      r.vy += ((goal - r.y) * 9 - r.vy * 4.6) * dt;
      r.y += r.vy * dt;
      if (inp.jump && r.y > surf - 1.3) {
        r.air = true;
        r.airT = 0;
        r.vy = m.hop + r.speed * 0.05;
        ev.push({ k: "hop" });
      }
    }
  } else {
    r.vy -= G * dt;
    r.y += r.vy * dt;
    r.airT += dt;
    r.spin += steer * 7.6 * dt;
    r.flip += clamp(inp.pitch, -1, 1) * 6.6 * dt;
    if (r.vy < 0 && r.y <= surf + SWIM_Y) {
      const s = turns(r.spin);
      const f = turns(r.flip);
      const clean = s.off < 0.8 && f.off < 0.8;
      ev.push({ k: "land", clean, spins: Math.abs(s.n), flips: Math.abs(f.n), airT: r.airT });
      r.air = false;
      r.y = surf + SWIM_Y;
      r.vy = clean ? -2 : -5;
      r.spin = 0;
      r.flip = 0;
      if (clean) {
        const tricks = Math.abs(s.n) + Math.abs(f.n);
        r.meter = Math.min(1, r.meter + 0.12 + 0.2 * tricks);
        if (tricks) r.speed += 6;
      } else {
        r.stun = 1.4;
        r.speed *= 0.6;
      }
    }
  }

  const sp = r.speed * dt;
  r.x += Math.sin(r.h) * sp;
  r.z += Math.cos(r.h) * sp;
  r.dist += sp;
  return ev;
}

const wrapA = (a: number) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };

/**
 * The autopilot: steers for the next ring, dives for deep ones and breaches
 * for high ones. The tests, `?auto=1` and the card clip ride on it. It does
 * no tricks, so a person who spins should beat it.
 */
export function autopilot(r: Rider, ring: Ring, next: Ring | null): Input {
  const dx = ring.x - r.x;
  const dz = ring.z - r.z;
  const g = ringGauge(ring, r.x, r.y, r.z);
  const ahead = -g.side;
  // Aim a little before the ring along its own line, so you go through it square.
  const lead = Math.min(14, Math.max(0, ahead * 0.35));
  const ax = dx - ring.nx * lead;
  const az = dz - ring.nz * lead;
  const err = wrapA(Math.atan2(ax, az) - r.h);
  const steer = clamp(err * 2.6, -1, 1);
  const inp: Input = { steer, pitch: 0, boost: r.meter > 0.35 && Math.abs(err) < 0.25, dive: false, jump: false };
  if (ring.kind === "deep" && ahead < 70) inp.dive = true;
  if (ring.kind === "air") {
    // Go down early, let go at the right distance for the arc to cross the ring.
    const release = 6 + r.speed * 0.95;
    if (ahead < 110 && ahead > release) inp.dive = true;
  }
  if (!inp.dive && next && next.kind === "deep" && ring.kind === "deep") inp.dive = true;
  if (r.air) inp.steer = 0;
  return inp;
}
