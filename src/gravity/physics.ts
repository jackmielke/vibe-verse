/**
 * Gravity Isles: the body. One sphere, one velocity, and an "up" that the
 * isle's rule decides:
 *
 * - nearest: up is the field's normal where you are, so gravity pulls you to
 *   the closest surface, and a snap keeps you hugging an edge as it turns.
 * - flip: up is +y or -y, and flipping swaps it (on the ground, or once in
 *   the air).
 * - zero: no gravity. Thrust where you look, bounce off rocks, push off them.
 *
 * Pure and fixed-step, so the tests can walk round the Cube Moon in node.
 */
import { fieldDist, fieldNormal, type Field, type V3 } from "./sdf";
import { FLOAT_HOME, GEM_REACH, type Isle } from "./isles";

export const STEP = 1 / 60;
export const RADIUS = 0.5;
export const G = 18;
export const WALK = 6.5;
export const SPRINT = 10;
export const JUMP = 8.5;
const GROUND_ACCEL = 45;
const AIR_ACCEL = 12;
/** Floatside. */
export const THRUST = 9;
export const FLOAT_MAX = 14;
const FLOAT_DRAG = 0.25;
const PUSH_OFF = 9;
const BOUNCE = 0.5;

export interface Body {
  p: V3;
  v: V3;
  /** The up gravity says (nearest: the field's normal; flip: +-y; zero: whatever it was). */
  up: V3;
  grounded: boolean;
  /** Flipside: which way is down, 1 = normal. */
  sign: 1 | -1;
  /** Flipside: the one flip you get in the air has been spent. */
  airFlip: boolean;
  /** Seconds since the last jump, so the snap does not eat it. */
  sinceJump: number;
  /** Seconds in the air, for the HUD and the landing thud. */
  air: number;
}

export interface Input {
  /** x right, y forward, each -1..1. */
  move: [number, number];
  /** The camera's forward and up, world (isle) space, unit. */
  camFwd: V3;
  camUp: V3;
  jump: boolean;
  flip: boolean;
  sprint: boolean;
  /** Floatside: -1 down .. 1 up, along the camera's up. */
  rise: number;
  /** Floatside: hold to brake. */
  brake: boolean;
}

export type BodyEvent =
  | { k: "jump" }
  | { k: "land"; speed: number }
  | { k: "flip"; sign: 1 | -1 }
  | { k: "pad" }
  | { k: "bump"; speed: number }
  | { k: "lost" };

export const NO_INPUT: Input = { move: [0, 0], camFwd: [0, 0, -1], camUp: [0, 1, 0], jump: false, flip: false, sprint: false, rise: 0, brake: false };

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: V3) => Math.sqrt(dot(a, a));
const norm = (a: V3): V3 => { const l = len(a); return l > 1e-9 ? scale(a, 1 / l) : [0, 1, 0]; };
export const v3 = { dot, cross, scale, add, sub, len, norm };

export function newBody(isle: Isle): Body {
  return { p: [...isle.spawn] as V3, v: [0, 0, 0], up: [...isle.spawnUp] as V3, grounded: false, sign: 1, airFlip: false, sinceJump: 1, air: 0 };
}

/** A unit vector along the surface: `dir` with its `up` part taken out. */
export function alongSurface(dir: V3, up: V3, fallback: V3): V3 {
  const t = sub(dir, scale(up, dot(dir, up)));
  if (len(t) > 1e-3) return norm(t);
  const f = sub(fallback, scale(up, dot(fallback, up)));
  return len(f) > 1e-3 ? norm(f) : norm(cross(up, [1, 0, 0]));
}

/** Push the body out of the field and take away the velocity into it. */
function collide(f: Field, b: Body, restitution: number, events: BodyEvent[]): void {
  for (let i = 0; i < 4; i++) {
    const d = fieldDist(f, b.p[0], b.p[1], b.p[2]);
    if (d >= RADIUS) return;
    const n = fieldNormal(f, b.p[0], b.p[1], b.p[2]);
    b.p = add(b.p, scale(n, RADIUS - d));
    const vn = dot(b.v, n);
    if (vn < 0) {
      if (restitution > 0 && vn < -2) events.push({ k: "bump", speed: -vn });
      b.v = sub(b.v, scale(n, vn * (1 + restitution)));
    }
  }
}

export function upFor(isle: Isle, b: Body): V3 {
  if (isle.mode === "nearest") return fieldNormal(isle.field, b.p[0], b.p[1], b.p[2]);
  if (isle.mode === "flip") return [0, b.sign, 0];
  return b.up;
}

/** One fixed step. Returns what happened, for sound and the HUD. */
export function step(isle: Isle, b: Body, inp: Input, dt = STEP): BodyEvent[] {
  const events: BodyEvent[] = [];
  const f = isle.field;
  b.sinceJump += dt;

  if (isle.mode === "zero") {
    stepZero(isle, b, inp, dt, events);
    return events;
  }

  // Flipside: the flip.
  if (inp.flip && isle.mode === "flip" && (b.grounded || !b.airFlip)) {
    if (!b.grounded) b.airFlip = true;
    b.sign = b.sign === 1 ? -1 : 1;
    b.grounded = false;
    b.sinceJump = 0;
    events.push({ k: "flip", sign: b.sign });
  }

  const up = upFor(isle, b);
  b.up = up;
  const fwd = alongSurface(inp.camFwd, up, inp.camUp);
  const right = cross(fwd, up);
  const speed = inp.sprint ? SPRINT : WALK;
  const mx = inp.move[0], my = inp.move[1];
  const ml = Math.min(1, Math.hypot(mx, my));
  const k = ml > 1e-3 ? ml / Math.hypot(mx, my) : 0;
  const want = add(scale(fwd, my * k * speed), scale(right, mx * k * speed));

  let vn = dot(b.v, up);
  let vt = sub(b.v, scale(up, vn));
  const accel = (b.grounded ? GROUND_ACCEL : AIR_ACCEL) * dt;
  const dv = sub(want, vt);
  const dl = len(dv);
  vt = dl <= accel ? want : add(vt, scale(dv, accel / dl));
  vn -= G * dt;

  if (b.grounded && inp.jump) {
    vn = JUMP;
    b.sinceJump = 0;
    b.grounded = false;
    events.push({ k: "jump" });
  }
  // Bounce pads, along the pad's own up.
  if (b.grounded) {
    for (const pad of isle.pads) {
      if (len(sub(b.p, pad.c)) < pad.r + RADIUS) {
        vn = pad.power;
        b.sinceJump = 0;
        b.grounded = false;
        events.push({ k: "pad" });
        break;
      }
    }
  }
  b.v = add(vt, scale(up, vn));
  const wasGrounded = b.grounded;
  b.p = add(b.p, scale(b.v, dt));
  collide(f, b, 0, events);

  // Hug the surface over a convex edge (nearest mode only): without this the
  // body flies off the corner of the Cube Moon at walking speed.
  let d = fieldDist(f, b.p[0], b.p[1], b.p[2]);
  if (isle.mode === "nearest" && wasGrounded && b.sinceJump > 0.15 && d > RADIUS && d < RADIUS + 0.6) {
    const n = fieldNormal(f, b.p[0], b.p[1], b.p[2]);
    b.p = sub(b.p, scale(n, d - RADIUS));
    const out = dot(b.v, n);
    if (out > 0) b.v = sub(b.v, scale(n, out));
    d = RADIUS;
  }

  const upNow = upFor(isle, b);
  const n = d < RADIUS + 0.06 ? fieldNormal(f, b.p[0], b.p[1], b.p[2]) : null;
  const grounded = !!n && dot(n, upNow) > 0.55 && dot(b.v, upNow) < 1.5;
  if (grounded && !b.grounded) {
    events.push({ k: "land", speed: b.air });
    b.airFlip = false;
  }
  b.grounded = grounded;
  b.air = grounded ? 0 : b.air + dt;
  b.up = upNow;

  if (isle.lost(b.p, d)) events.push({ k: "lost" });
  return events;
}

function stepZero(isle: Isle, b: Body, inp: Input, dt: number, events: BodyEvent[]): void {
  const f = isle.field;
  const fwd = norm(inp.camFwd);
  const right = norm(cross(fwd, inp.camUp));
  const upc = cross(right, fwd);
  const dir = add(add(scale(fwd, inp.move[1]), scale(right, inp.move[0])), scale(upc, inp.rise));
  const dl = len(dir);
  if (dl > 1e-3) b.v = add(b.v, scale(dir, (THRUST * (inp.sprint ? 1.6 : 1) * dt) / Math.max(1, dl)));
  const drag = inp.brake ? 3 : FLOAT_DRAG;
  b.v = scale(b.v, Math.exp(-drag * dt));
  const sp = len(b.v);
  if (sp > FLOAT_MAX) b.v = scale(b.v, FLOAT_MAX / sp);
  // Home: past FLOAT_HOME a soft pull brings you back.
  const r = len(b.p);
  if (r > FLOAT_HOME) b.v = add(b.v, scale(b.p, (-(r - FLOAT_HOME) * 0.08 * dt) / r));

  const d0 = fieldDist(f, b.p[0], b.p[1], b.p[2]);
  if (inp.jump && d0 < RADIUS + 0.4) {
    const n = fieldNormal(f, b.p[0], b.p[1], b.p[2]);
    b.v = add(b.v, scale(n, PUSH_OFF));
    b.sinceJump = 0;
    events.push({ k: "jump" });
  }
  b.p = add(b.p, scale(b.v, dt));
  collide(f, b, BOUNCE, events);
  const d = fieldDist(f, b.p[0], b.p[1], b.p[2]);
  b.grounded = d < RADIUS + 0.06;
  b.air = b.grounded ? 0 : b.air + dt;
}

/** Indices of the gems this body is touching. */
export function gemsTouched(isle: Isle, p: V3, taken: ReadonlySet<number>): number[] {
  const out: number[] = [];
  isle.gems.forEach((g, i) => {
    if (!taken.has(i) && len(sub(p, g)) < GEM_REACH) out.push(i);
  });
  return out;
}

// ---------------------------------------------------------------------------
// Floatside props: cows, ducks and beach balls that drift and bounce.
// ---------------------------------------------------------------------------

export interface Prop {
  p: V3;
  v: V3;
  r: number;
  /** Spin, radians a second about each axis. */
  w: V3;
}

export function stepProp(isle: Isle, prop: Prop, body: Body, dt = STEP): boolean {
  const f = isle.field;
  prop.p = add(prop.p, scale(prop.v, dt));
  let hit = false;
  const d = fieldDist(f, prop.p[0], prop.p[1], prop.p[2]);
  if (d < prop.r) {
    const n = fieldNormal(f, prop.p[0], prop.p[1], prop.p[2]);
    prop.p = add(prop.p, scale(n, prop.r - d));
    const vn = dot(prop.v, n);
    if (vn < 0) prop.v = sub(prop.v, scale(n, vn * 1.7));
  }
  // The player boops it.
  const rel = sub(prop.p, body.p);
  const dist = len(rel);
  const reach = prop.r + RADIUS;
  if (dist < reach && dist > 1e-6) {
    const n = scale(rel, 1 / dist);
    prop.p = add(body.p, scale(n, reach));
    const closing = dot(sub(body.v, prop.v), n);
    if (closing > 0) {
      prop.v = add(prop.v, scale(n, closing * 1.4 + 1));
      prop.w = add(prop.w, [(Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4]);
      hit = closing > 1;
    }
  }
  // Keep the herd near home.
  const r = len(prop.p);
  if (r > 40) prop.v = add(prop.v, scale(prop.p, (-0.4 * dt) / r));
  const sp = len(prop.v);
  if (sp > 8) prop.v = scale(prop.v, 8 / sp);
  return hit;
}

/**
 * Carry a direction along as "up" turns from `a` to `b` (both unit): the
 * smallest rotation that takes a to b, applied to `dir`. This is what keeps
 * "forward" meaning forward as you walk over an edge onto a wall. When a and
 * b are opposite (a Flipside flip) it turns about `axis`.
 */
export function transport(dir: V3, a: V3, b: V3, axis?: V3): V3 {
  const c = dot(a, b);
  let k = cross(a, b);
  let s = len(k);
  if (s < 1e-6) {
    if (c > 0) return dir;
    // Opposite: a half turn about an axis at right angles to a.
    k = axis ? norm(sub(axis, scale(a, dot(axis, a)))) : norm(cross(a, Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1]));
    s = 0;
  } else k = scale(k, 1 / s);
  // Rodrigues.
  const cs = Math.max(-1, Math.min(1, c));
  const sn = s;
  const kxd = cross(k, dir);
  const kd = dot(k, dir);
  return add(add(scale(dir, cs), scale(kxd, sn)), scale(k, kd * (1 - cs)));
}
