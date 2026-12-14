/**
 * Snowline: how a skier moves. Pure, no three.js, stepped at a fixed rate.
 *
 * The heart of it is the difference between a carve and a skid. Skis point
 * one way (`heading`) and the body travels another (`vel`). On an edge, the
 * ski's sidecut bends the heading round at a rate set by speed and edge angle
 * (a carve: the heading follows the velocity and almost no speed is lost).
 * Twist the skis further than the edge can hold and the body keeps going
 * sideways: that lateral slide is a skid, it scrubs speed and throws snow.
 * Tuck and the air lets you go; stand up and it holds you back.
 *
 * In the air the stick spins (yaw) and flips (pitch) the body, a held grab
 * is style, and the landing is judged on how square the skis are to the
 * direction of travel and how hard the snow hits.
 */
import { heightAt, normalAt, scoreTrick, type TrickResult } from "./layout";

export interface Input {
  /** -1 left .. 1 right. */
  steer: number;
  tuck: boolean;
  brake: boolean;
  /** Held: crouching to pop. Released: jump. */
  jump: boolean;
  grab: boolean;
  /** -1 back .. 1 front, in the air. Defaults to tuck/brake on a keyboard. */
  pitch: number;
}

export const NO_INPUT: Input = { steer: 0, tuck: false, brake: false, jump: false, grab: false, pitch: 0 };

export interface Skier {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** Where the skis point, radians; 0 faces +z (downhill). */
  heading: number;
  /** -1..1, how far over on an edge (negative = turning left). */
  edge: number;
  grounded: boolean;
  crouch: number;
  /** 0..1 eased tuck, for the pose. */
  tucked: number;
  /** Lateral slide speed this step, m/s, for spray and sound. */
  skid: number;
  /** Air state. */
  air: number;
  spin: number;
  flip: number;
  grabTime: number;
  grabbing: boolean;
  grabIndex: number;
  /** Seconds left lying in the snow; > 0 means crashed. */
  crashed: number;
  /** A landing to report, read and cleared by the caller. */
  landed: TrickResult | null;
  landedSoft: boolean;
  /** A crash to report, read and cleared by the caller. */
  wiped: string | null;
  /** Last impact speed into the snow, m/s, for the camera shake. */
  impact: number;
  topSpeed: number;
}

export function makeSkier(x: number, z: number, heading = 0): Skier {
  return {
    x, y: heightAt(x, z), z, vx: 0, vy: 0, vz: 0, heading, edge: 0, grounded: true, crouch: 0, tucked: 0,
    skid: 0, air: 0, spin: 0, flip: 0, grabTime: 0, grabbing: false, grabIndex: 0, crashed: 0,
    landed: null, landedSoft: false, wiped: null, impact: 0, topSpeed: 0,
  };
}

export const G = 9.81;
const SIDECUT = 15;      // metres: the radius of the ski's own curve
const MAX_EDGE = 1.05;   // radians, about 60 degrees
const MU = 0.045;        // waxed skis on groomed snow
const DRAG_UP = 0.0058;  // standing tall
const DRAG_TUCK = 0.0027;
const POP = 3.1;         // m/s off the snow with no crouch
const POP_FULL = 6.4;    // with a full crouch
const CROUCH_TIME = 0.45;

const wrap = (a: number) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
const n = { x: 0, y: 1, z: 0 };

export function speedOf(s: Skier): number {
  return Math.hypot(s.vx, s.vy, s.vz);
}

/** A hook for the world's obstacles: return a name if (x, z) hits one. */
export type Obstacle = (x: number, z: number, speed: number) => string | null;

export function step(s: Skier, inp: Input, dt: number, hit?: Obstacle, wasJump = false): void {
  s.landed = null;
  s.wiped = null;
  s.impact = 0;
  if (s.crashed > 0) {
    s.crashed -= dt;
    // Slide to a stop in the snow.
    const k = Math.exp(-2.4 * dt);
    s.vx *= k; s.vz *= k;
    s.vy -= G * dt;
    s.x += s.vx * dt; s.z += s.vz * dt; s.y += s.vy * dt;
    const gy = heightAt(s.x, s.z);
    if (s.y < gy) { s.y = gy; s.vy = 0; }
    s.edge = 0; s.skid = 0; s.tucked = 0;
    if (s.crashed <= 0) {
      s.crashed = 0;
      s.grounded = true;
      s.y = heightAt(s.x, s.z);
      // Back on your feet pointing down the hill, with a nudge.
      s.heading = Math.abs(wrap(s.heading)) > 1.2 ? 0 : s.heading * 0.5;
      s.vx = Math.sin(s.heading) * 2;
      s.vz = Math.cos(s.heading) * 2;
      s.vy = 0;
      s.spin = 0; s.flip = 0;
    }
    return;
  }

  // Crouch builds while the button is held; the pop is on release.
  const released = wasJump && !inp.jump;
  if (inp.jump) s.crouch = Math.min(1, s.crouch + dt / CROUCH_TIME);

  if (s.grounded) {
    normalAt(s.x, s.z, n);
    // The ski's direction, laid on the snow.
    let fx = Math.sin(s.heading), fz = Math.cos(s.heading);
    let fy = -(fx * n.x + fz * n.z) / n.y;
    let fl = Math.hypot(fx, fy, fz);
    fx /= fl; fy /= fl; fz /= fl;
    // Side vector = n x f (points to the skier's left).
    let sx = n.y * fz - n.z * fy, sy = n.z * fx - n.x * fz, sz = n.x * fy - n.y * fx;
    const sl = Math.hypot(sx, sy, sz);
    sx /= sl; sy /= sl; sz /= sl;

    let along = s.vx * fx + s.vy * fy + s.vz * fz;
    let lat = s.vx * sx + s.vy * sy + s.vz * sz;
    const v = Math.hypot(along, lat);

    const tuck = inp.tuck && !inp.brake;
    s.tucked += ((tuck ? 1 : 0) - s.tucked) * (1 - Math.exp(-8 * dt));
    const maxEdge = MAX_EDGE * (1 - 0.45 * s.tucked);
    const wantEdge = inp.steer * maxEdge;
    s.edge += (wantEdge / MAX_EDGE - s.edge) * (1 - Math.exp(-9 * dt));
    const edgeAng = s.edge * MAX_EDGE;

    // The carve: heading follows the sidecut. Slow, you pivot the skis instead.
    const carveRate = (Math.max(0, along) * Math.sin(edgeAng)) / SIDECUT;
    const pivot = inp.steer * 1.9 * (1 - Math.min(1, v / 9));
    let turn = carveRate + pivot;
    if (inp.brake && v > 2) {
      // Hockey stop: throw the skis across the fall line.
      const travel = Math.atan2(s.vx, s.vz);
      const side = inp.steer !== 0 ? Math.sign(inp.steer) : (wrap(s.heading - travel) >= 0 ? 1 : -1);
      const want = wrap(travel + side * 1.35 - s.heading);
      turn = want * 6;
    }
    // Turning right (positive steer) means heading decreasing toward -x? We
    // keep the arcade convention: steer right turns the skis to the skier's right.
    s.heading = wrap(s.heading - turn * dt);

    // Re-lay the skis after the turn.
    fx = Math.sin(s.heading); fz = Math.cos(s.heading);
    fy = -(fx * n.x + fz * n.z) / n.y;
    fl = Math.hypot(fx, fy, fz);
    fx /= fl; fy /= fl; fz /= fl;
    sx = n.y * fz - n.z * fy; sy = n.z * fx - n.x * fz; sz = n.x * fy - n.y * fx;
    const sl2 = Math.hypot(sx, sy, sz);
    sx /= sl2; sy /= sl2; sz /= sl2;
    along = s.vx * fx + s.vy * fy + s.vz * fz;
    lat = s.vx * sx + s.vy * sy + s.vz * sz;

    // Grip: an edge bites, flat skis drift. What the edge takes from the
    // sideways slide, a clean carve gives back as forward speed.
    const edgeGrip = Math.abs(s.edge);
    const grip = inp.brake ? 3.2 : 3 + 16 * edgeGrip + (v < 4 ? 6 : 0);
    const keep = Math.exp(-grip * dt);
    const slideRatio = Math.abs(lat) / (v + 0.5);
    const efficiency = inp.brake ? 0 : Math.max(0, 0.9 - slideRatio * 2.4);
    const latNew = lat * keep;
    // Energy, not momentum: the part of the slide the edge turns into speed.
    const gained = (lat * lat - latNew * latNew) * efficiency;
    const a2 = Math.sqrt(along * along + gained);
    along = along >= 0 ? a2 : -a2;
    lat = latNew;
    s.skid = Math.abs(lat) + (inp.brake ? v * 0.5 : 0);

    // Friction and air.
    const mu = inp.brake ? 0.55 : MU + Math.abs(lat) * 0.01;
    const fr = mu * G * n.y * dt;
    along = Math.abs(along) <= fr ? 0 : along - Math.sign(along) * fr;
    const drag = DRAG_UP + (DRAG_TUCK - DRAG_UP) * s.tucked + (s.crouch > 0 ? 0.0008 : 0);
    along -= Math.sign(along) * drag * along * along * dt;
    // Skating on the flats.
    if (tuck && v < 8 && n.y > 0.97) along += 2.2 * dt;

    let vx = fx * along + sx * lat, vy = fy * along + sy * lat, vz = fz * along + sz * lat;
    // Gravity along the slope.
    vx += G * n.y * n.x * dt;
    vy += (-G + G * n.y * n.y) * dt;
    vz += G * n.y * n.z * dt;

    if (released) {
      const pop = POP + (POP_FULL - POP) * s.crouch;
      vx += n.x * pop; vy += n.y * pop; vz += n.z * pop;
      s.grounded = false;
    }
    if (!inp.jump) s.crouch = Math.max(0, s.crouch - dt * 4);
    s.vx = vx; s.vy = vy; s.vz = vz;
    s.x += vx * dt; s.y += vy * dt; s.z += vz * dt;
    const gy = heightAt(s.x, s.z);
    if (s.grounded && s.y - gy > 0.05) {
      // The ground fell away faster than we did: a lip, or a roller.
      s.grounded = false;
    } else if (s.y <= gy || s.grounded) {
      s.y = gy;
      s.grounded = true;
      normalAt(s.x, s.z, n);
      const into = s.vx * n.x + s.vy * n.y + s.vz * n.z;
      s.vx -= into * n.x; s.vy -= into * n.y; s.vz -= into * n.z;
    }
    if (!s.grounded) {
      s.air = 0; s.spin = 0; s.flip = 0; s.grabTime = 0; s.grabbing = false;
    }
  } else {
    // In the air.
    s.air += dt;
    const spinRate = inp.steer * 6.2;
    s.heading = wrap(s.heading - spinRate * dt);
    s.spin += spinRate * dt;
    const pitch = inp.pitch !== 0 ? inp.pitch : inp.tuck ? 1 : inp.brake ? -1 : 0;
    s.flip += pitch * 5.4 * dt;
    if (inp.grab && !s.grabbing) { s.grabbing = true; s.grabIndex = (s.grabIndex + 1) % 5; }
    if (!inp.grab) s.grabbing = false;
    if (s.grabbing) s.grabTime += dt;
    s.tucked += (0 - s.tucked) * (1 - Math.exp(-4 * dt));
    s.edge *= Math.exp(-4 * dt);
    s.skid = 0;
    if (!inp.jump) s.crouch = Math.max(0, s.crouch - dt * 4);
    s.vy -= G * dt;
    const sp = speedOf(s);
    const k = 1 - 0.0009 * sp * dt;
    s.vx *= k; s.vy *= k; s.vz *= k;
    s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
    const gy = heightAt(s.x, s.z);
    if (s.y <= gy) land(s, gy);
  }

  const sp = speedOf(s);
  s.topSpeed = Math.max(s.topSpeed, sp);
  if (hit && s.crashed <= 0) {
    const what = hit(s.x, s.z, sp);
    if (what) crash(s, what);
  }
}

function land(s: Skier, gy: number) {
  s.y = gy;
  normalAt(s.x, s.z, n);
  const into = -(s.vx * n.x + s.vy * n.y + s.vz * n.z);
  s.vx += into * n.x; s.vy += into * n.y; s.vz += into * n.z;
  s.impact = into;
  s.grounded = true;
  const travel = Math.atan2(s.vx, s.vz);
  const sp = Math.hypot(s.vx, s.vz);
  let off = Math.abs(wrap(s.heading - travel));
  const switchLanding = off > Math.PI / 2;
  if (switchLanding) off = Math.PI - off;
  const flipOff = Math.abs(wrap(s.flip));
  const air = s.air;
  if (sp > 4 && (off > 0.75 || flipOff > 0.85 || into > 20 || (s.grabbing && air > 0.4))) {
    crash(s, flipOff > 0.85 ? "Over-rotated" : off > 0.75 ? "Caught an edge" : s.grabbing ? "Still grabbing" : "Too hard");
    return;
  }
  // Settle the skis onto the direction of travel; a switch landing rides out backwards
  // for a moment, then the skier swings round.
  if (sp > 1) s.heading = switchLanding ? wrap(travel) : wrap(travel + wrap(s.heading - travel) * 0.4);
  s.landed = air > 0.3 ? scoreTrick(air, s.spin, s.flip, s.grabTime, s.grabIndex, switchLanding) : null;
  s.landedSoft = off < 0.3 && flipOff < 0.35;
  s.air = 0; s.spin = 0; s.flip = 0; s.grabTime = 0; s.grabbing = false;
  // A squashed landing loses a little speed.
  const loss = Math.min(0.25, into * 0.012 + off * 0.12);
  s.vx *= 1 - loss; s.vz *= 1 - loss;
}

export function crash(s: Skier, why: string) {
  s.crashed = 1.6;
  s.wiped = why;
  s.grounded = true;
  s.vx *= 0.45; s.vz *= 0.45; s.vy = 0;
  s.air = 0; s.spin = 0; s.flip = 0; s.grabTime = 0; s.grabbing = false; s.crouch = 0;
}

/**
 * An autopilot that steers toward a point downhill: what the bots ride and
 * what the tests use to prove every event can be finished.
 */
export function steerToward(s: Skier, tx: number, tz: number, aggressive = 1): number {
  const want = Math.atan2(tx - s.x, tz - s.z);
  const travel = speedOf(s) > 3 ? Math.atan2(s.vx, s.vz) : s.heading;
  // Aim the velocity, not just the skis.
  const err = wrap(want - (travel * 0.6 + s.heading * 0.4));
  return Math.max(-1, Math.min(1, -err * 2.6 * aggressive));
}
