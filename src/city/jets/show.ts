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
  phase: "straight" | "loop" | "turn" | "roll" | "parked" | "launch" | "recovery";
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

// ---- The carrier and the schedule ---------------------------------------------
//
// The Diamond does not fly all day. It lives on the VVS Daybreak, a carrier
// moored off the south-east shore, and launches about one tenth of the time:
// a roll down the deck and off the bow, a climb north into the east turn, a
// lap and a half of the show, then a long sweep round to the south and a trap
// back aboard, one jet after another. Everything below is still a pure
// function of the wall clock.

export const CARRIER = {
  /** Centre line of the flight deck. */
  x: 200,
  /** Bow (north) and stern (south) ends of the deck. */
  bow: 520,
  stern: 800,
  half: 24,
  top: 16,
  /** The lane the Diamond launches from and lands on. */
  lane: 190,
  /** The lane the player's jets sit in, clear of the Diamond. */
  playerLane: 207,
};

/** Wheels below the jet's origin; matches flight.ts. */
const GEAR_H = 1.15;
const DECK_Y = CARRIER.top + GEAR_H;
/** Where jet i is parked on deck, nose north. */
export const parkZ = (i: number) => 640 + 18 * i;
const ROLL_A = 14;
const ROLL_V = 50;
const ROLL_T = ROLL_V / ROLL_A;
const ROLL_D = (ROLL_V * ROLL_V) / (2 * ROLL_A);
const LAUNCH_GAP = 2.5;
const ROLLOUT = 75;
const TRAP_GAP = 3.5;

const WEST_MID = S5 + TURN_LEN / 2;
const EAST_MID = S3 + TURN_LEN / 2;
const D_JOIN = EAST_MID;
const D_END = WEST_MID + CIRCUIT;

const north = new THREE.Vector3(0, 0, -1);

function framePose(curve: THREE.CatmullRomCurve3, u: number, speed: number, p: ShowPose) {
  u = Math.min(1, Math.max(0, u));
  curve.getPointAt(u, p.pos);
  curve.getTangentAt(u, p.fwd).normalize();
  // Bank from how fast the heading is turning.
  const du = 0.004;
  const a = curve.getTangentAt(Math.max(0, u - du));
  const b = curve.getTangentAt(Math.min(1, u + du));
  const ds = curve.getLength() * (Math.min(1, u + du) - Math.max(0, u - du)) || 1;
  const ha = Math.atan2(a.x, a.z);
  const hb = Math.atan2(b.x, b.z);
  let dh = hb - ha;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  const k = dh / ds;
  const bank = Math.max(-1.1, Math.min(1.1, Math.atan((speed * speed * k) / 9.8)));
  const level = new THREE.Vector3(0, 1, 0);
  const left = new THREE.Vector3().crossVectors(level, p.fwd).normalize();
  const up = new THREE.Vector3().crossVectors(p.fwd, left).normalize();
  // Turning toward +left (dh > 0) banks the left wing down.
  p.up.copy(up).multiplyScalar(Math.cos(bank)).addScaledVector(left, Math.sin(bank)).normalize();
}

interface Leg {
  curve: THREE.CatmullRomCurve3;
  start: number;
  dur: number;
  speed: number;
}

let legs: { climb: Leg[]; ret: Leg[]; tJoin: number; tReturn: number; trap: number[]; showLen: number } | null = null;

function buildLegs() {
  const climbCurves = DIAMOND.map((_, i) => {
    const liftZ = parkZ(i) - ROLL_D;
    const j = diamondAt(D_JOIN, i);
    const pts = [
      new THREE.Vector3(CARRIER.lane, DECK_Y, liftZ),
      new THREE.Vector3(CARRIER.lane, DECK_Y + 7, liftZ - 70),
      new THREE.Vector3(CARRIER.lane + 15, 70, 380),
      j.pos.clone().addScaledVector(j.fwd, -130),
      j.pos.clone(),
    ];
    return new THREE.CatmullRomCurve3(pts, false, "centripetal");
  });
  let tJoin = 0;
  climbCurves.forEach((c, i) => {
    tJoin = Math.max(tJoin, i * LAUNCH_GAP + ROLL_T + c.getLength() / 46);
  });
  const climb = climbCurves.map((curve, i) => {
    const start = i * LAUNCH_GAP + ROLL_T;
    const dur = tJoin - start;
    return { curve, start, dur, speed: curve.getLength() / dur };
  });
  const tReturn = tJoin + (D_END - D_JOIN) / SHOW.speed;
  const retCurves = DIAMOND.map((_, i) => {
    const w = diamondAt(D_END, i);
    const td = parkZ(i) + ROLLOUT;
    const pts = [
      w.pos.clone(),
      w.pos.clone().addScaledVector(w.fwd, 140).setY(160),
      new THREE.Vector3(-330 + i * 6, 135, 470),
      new THREE.Vector3(-150 + i * 6, 100, 880),
      new THREE.Vector3(80, 70, 985),
      new THREE.Vector3(CARRIER.lane, 45, 935),
      new THREE.Vector3(CARRIER.lane, 24, 850),
      new THREE.Vector3(CARRIER.lane, DECK_Y, td),
    ];
    return new THREE.CatmullRomCurve3(pts, false, "centripetal");
  });
  const lead = retCurves[0].getLength() / SHOW.speed;
  const ret = retCurves.map((curve, i) => {
    const dur = lead + i * TRAP_GAP;
    return { curve, start: tReturn, dur, speed: curve.getLength() / dur };
  });
  const trap = ret.map((l) => l.start + l.dur);
  const showLen = Math.max(...ret.map((l, i) => trap[i] + (2 * ROLLOUT) / l.speed)) + 2;
  legs = { climb, ret, tJoin, tReturn, trap, showLen };
  return legs;
}

/** Seconds the whole show takes, launch to the last jet stopped. */
export function showLength(): number {
  return (legs ?? buildLegs()).showLen;
}

/** One airshow every CYCLE seconds; the Diamond is aloft about a tenth of it (Jack, Dec 2). */
export function showCycle(): number {
  return Math.round(showLength() * 10);
}

/** Seconds into the current show, or a value past showLength() when parked. */
export function showClock(seconds: number): number {
  const c = showCycle();
  return ((seconds % c) + c) % c;
}

export type SquadronPose = ShowPose & { gear: boolean; aloft: boolean };

function parkedPose(i: number, p: SquadronPose, z = parkZ(i)) {
  p.pos.set(CARRIER.lane, DECK_Y, z);
  p.fwd.copy(north);
  p.up.set(0, 1, 0);
  p.smoke = false;
  p.gear = true;
  p.aloft = false;
}

/** Where jet `i` of the Diamond is `t` seconds into the show cycle. */
export function squadronAt(t: number, i: number, out?: SquadronPose): SquadronPose {
  const L = legs ?? buildLegs();
  const p = (out ?? { pos: new THREE.Vector3(), fwd: new THREE.Vector3(), up: new THREE.Vector3(), smoke: false, phase: "parked", gear: true, aloft: false }) as SquadronPose;
  const launch = i * LAUNCH_GAP;
  const climb = L.climb[i];
  const ret = L.ret[i];
  if (t < launch || t >= L.showLen) {
    parkedPose(i, p);
    p.phase = "parked";
    return p;
  }
  if (t < climb.start) {
    const tt = t - launch;
    parkedPose(i, p, parkZ(i) - 0.5 * ROLL_A * tt * tt);
    p.phase = "launch";
    return p;
  }
  if (t < L.tJoin) {
    framePose(climb.curve, (t - climb.start) / climb.dur, climb.speed, p);
    p.smoke = false;
    p.gear = t - climb.start < 3;
    p.aloft = true;
    p.phase = "launch";
    return p;
  }
  if (t < L.tReturn) {
    diamondAt(D_JOIN + (t - L.tJoin) * SHOW.speed, i, p);
    p.gear = false;
    p.aloft = true;
    return p;
  }
  const trap = L.trap[i];
  if (t < trap) {
    framePose(ret.curve, (t - ret.start) / ret.dur, ret.speed, p);
    p.smoke = false;
    p.gear = trap - t < 8;
    p.aloft = true;
    p.phase = "recovery";
    return p;
  }
  // Rollout: from touchdown to the parking spot, braking evenly.
  const v = ret.speed;
  const a = (v * v) / (2 * ROLLOUT);
  const tt = Math.min(t - trap, v / a);
  parkedPose(i, p, parkZ(i) + ROLLOUT - (v * tt - 0.5 * a * tt * tt));
  p.phase = "recovery";
  return p;
}
