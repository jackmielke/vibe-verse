/**
 * The Diamond: four Vibe Angels flying their show over Vibe City, forever.
 *
 * The whole display is a pure function of the wall clock, the way Cape Vibe's
 * launch is a pure function of the launch clock. That buys two things: every
 * player in the city sees the same jets in the same place at the same moment
 * with no netcode at all, and a harness can ask for any point of the show
 * without waiting for it under SwiftShader.
 *
 * The circuit is a racetrack around the plate. South straight, over the
 * surf: a vertical loop. East turn, banked. North straight, over the towers:
 * a barrel roll. West turn, banked, and round again. It sits west of Vibe
 * Island on purpose (the island floats at 120 m and the east turn would clip
 * it otherwise) and 170 m up, above everything the city has built.
 */
import * as THREE from "three";

export const SHOW = {
  cx: -70,
  cz: 40,
  /** Half the length of each straight. */
  half: 120,
  /** Turn radius. */
  r: 190,
  alt: 170,
  /** Loop radius. */
  loop: 58,
  /** Barrel roll: length of the roll, and the helix radius. */
  rollLen: 150,
  rollR: 9,
  speed: 50,
};

const LOOP_LEN = 2 * Math.PI * SHOW.loop;
const TURN_LEN = Math.PI * SHOW.r;
const STRAIGHT = 2 * SHOW.half;
/** Segment boundaries, by distance along the circuit. */
const S1 = SHOW.half; // south straight, first half
const S2 = S1 + LOOP_LEN; // the loop
const S3 = S2 + SHOW.half; // south straight, second half
const S4 = S3 + TURN_LEN; // east turn
const S5 = S4 + STRAIGHT; // north straight (barrel roll in the middle)
const S6 = S5 + TURN_LEN; // west turn
export const CIRCUIT = S6;
/** Seconds per lap. */
export const LAP = CIRCUIT / SHOW.speed;

export interface ShowPose {
  pos: THREE.Vector3;
  fwd: THREE.Vector3;
  up: THREE.Vector3;
  /** Smoke on. */
  smoke: boolean;
  /** Which part of the show, for the HUD and for harnesses. */
  phase: "straight" | "loop" | "turn" | "roll";
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const BANK = Math.atan((SHOW.speed * SHOW.speed) / (9.8 * SHOW.r));

/** Where the leader is `d` metres into the circuit. */
export function leaderAt(d: number, out?: ShowPose): ShowPose {
  const p = out ?? { pos: new THREE.Vector3(), fwd: new THREE.Vector3(), up: new THREE.Vector3(), smoke: true, phase: "straight" as const };
  d = ((d % CIRCUIT) + CIRCUIT) % CIRCUIT;
  const { cx, cz, half, r, alt } = SHOW;
  const zs = cz + r;
  const zn = cz - r;
  if (d < S1 || (d >= S2 && d < S3)) {
    const along = d < S1 ? d : d - LOOP_LEN;
    p.pos.set(cx - half + along, alt, zs);
    p.fwd.set(1, 0, 0);
    p.up.set(0, 1, 0);
    p.smoke = true;
    p.phase = "straight";
  } else if (d < S2) {
    const phi = (d - S1) / SHOW.loop;
    // A real loop drifts sideways a few metres so the jets do not fly through
    // their own smoke; it also keeps the trail readable as a loop from below.
    const drift = 3 * (1 - Math.cos(phi));
    p.pos.set(cx + SHOW.loop * Math.sin(phi), alt + SHOW.loop * (1 - Math.cos(phi)), zs + drift);
    p.fwd.set(Math.cos(phi), Math.sin(phi), 0);
    p.up.set(-Math.sin(phi), Math.cos(phi), 0);
    p.smoke = true;
    p.phase = "loop";
  } else if (d < S4 || d >= S5) {
    const east = d < S4;
    const s = east ? d - S3 : d - S5;
    const th = s / r;
    const ox = east ? cx + half : cx - half;
    const sgn = east ? 1 : -1;
    // East: from (ox, zs) round to (ox, zn), heading +x then -x.
    p.pos.set(ox + sgn * r * Math.sin(th), alt, cz + sgn * r * Math.cos(th));
    p.fwd.set(sgn * Math.cos(th), 0, -sgn * Math.sin(th));
    const inward = new THREE.Vector3(-sgn * Math.sin(th), 0, -sgn * Math.cos(th));
    const b = BANK * smooth(0, 70, s) * smooth(0, 70, TURN_LEN - s);
    p.up.set(0, Math.cos(b), 0).addScaledVector(inward, Math.sin(b)).normalize();
    p.smoke = s < 90 || s > TURN_LEN - 90;
    p.phase = "turn";
  } else {
    const s = d - S4;
    p.pos.set(cx + half - s, alt, zn);
    p.fwd.set(-1, 0, 0);
    const start = (STRAIGHT - SHOW.rollLen) / 2;
    const u = Math.min(1, Math.max(0, (s - start) / SHOW.rollLen));
    const psi = u * Math.PI * 2;
    // Rolling to the right about the flight path, on a small helix.
    p.up.set(0, Math.cos(psi), -Math.sin(psi));
    p.pos.y += SHOW.rollR * (1 - Math.cos(psi));
    p.pos.z += -SHOW.rollR * Math.sin(psi) * 0.6;
    p.smoke = true;
    p.phase = u > 0 && u < 1 ? "roll" : "straight";
  }
  return p;
}

/**
 * The Diamond, in the leader's frame: x is toward the left wing, y up, z
 * forward. Lead, left wing, right wing, slot.
 */
export const DIAMOND: Array<[number, number, number]> = [
  [0, 0, 0],
  [8.5, -1.6, -8],
  [-8.5, -1.6, -8],
  [0, -3.2, -16],
];

/** Distance into the circuit at a wall-clock time, in seconds. */
export function showDistance(seconds: number): number {
  return ((seconds * SHOW.speed) % CIRCUIT + CIRCUIT) % CIRCUIT;
}

const tmpLeft = new THREE.Vector3();

/** Pose of jet `i` of the Diamond. Wingmen keep station in the leader's frame. */
export function diamondAt(d: number, i: number, out?: ShowPose): ShowPose {
  const p = leaderAt(d, out);
  const [ox, oy, oz] = DIAMOND[i];
  tmpLeft.crossVectors(p.up, p.fwd).normalize();
  p.pos.addScaledVector(tmpLeft, ox).addScaledVector(p.up, oy).addScaledVector(p.fwd, oz);
  return p;
}
