/**
 * Vibe Coaster: the track and the clock, pure (three's maths only, no scene).
 *
 * A steel coaster on a deck north of Vibe Pier's head (x -420 to -262, z -128
 * to -88), reached through a gap in the pier's north rail. One lap: the
 * station, a chain lift, a 29 m drop, a U-turn, a vertical loop, a camelback,
 * brakes, a second U-turn and back into the station.
 *
 * Where the train is is a pure function of the wall clock (`trainAt`), so
 * everybody sees the same train and nobody sends it anywhere.
 */
import * as THREE from "three";

export const DECK = 1.5;
export const DECK_BOX = { x0: -420, x1: -262, z0: -128, z1: -88 } as const;
/** Where the station's platform is: stand here and press E. */
export const BOARD = { x: -311, z: -97 } as const;
export const BOARD_REACH = 7;
export const SPAWN = { x: -311, z: -93, yaw: Math.PI } as const;
/** Everything sleeps beyond this. */
export const WAKE_R = 260;
export const CARS = 4;
export const CAR_GAP = 3.3;
export const DWELL = 9;
export const LIFT_SPEED = 5.5;

const LOOP_R = 8;
const LOOP_X0 = -390;
const LOOP_Z0 = -118;

/** Control points as [x, height above the deck, z], in lap order. */
export function controlPoints(): THREE.Vector3[] {
  const raw: Array<[number, number, number]> = [
    // East U-turn into the station, then the station itself (heading west).
    [-280, 1.2, -114],
    [-275.8, 1.2, -112.2],
    [-274, 1.2, -108],
    [-275.8, 1.2, -103.8],
    [-280, 1.2, -102],
    [-290, 1.2, -102],
    [-300, 1.2, -102],
    [-312, 1.2, -102],
    [-322, 1.2, -102],
    // The chain lift and the crest.
    [-336, 4, -102],
    [-350, 14, -102],
    [-364, 25, -102],
    [-376, 30, -102],
    // The drop.
    [-387, 26, -102],
    [-395, 15, -102],
    [-400, 4, -102],
    // West U-turn.
    [-406, 1.5, -104.3],
    [-408, 1.4, -110],
    [-406, 1.5, -115.7],
    [-400, 1.5, -118],
    [-394, 1.5, -118],
  ];
  const pts = raw.map(([x, h, z]) => new THREE.Vector3(x, DECK + h, z));
  // The loop: a circle with some forward drift so the exit clears the entry,
  // and a few metres of sideways drift so the ends do not touch.
  const steps = 12;
  for (let i = 0; i <= steps; i++) {
    const th = (i / steps) * Math.PI * 2;
    const ss = i / steps;
    const sm = ss * ss * (3 - 2 * ss);
    pts.push(new THREE.Vector3(LOOP_X0 + LOOP_R * Math.sin(th) + 0.35 * LOOP_R * th, DECK + 1.5 + LOOP_R * (1 - Math.cos(th)) * 1.15, LOOP_Z0 + 4 * sm));
  }
  const after: Array<[number, number, number]> = [
    [-362, 1.5, -114],
    [-350, 8, -114],
    [-338, 2, -114],
    [-318, 1.3, -114],
    [-296, 1.2, -114],
  ];
  for (const [x, h, z] of after) pts.push(new THREE.Vector3(x, DECK + h, z));
  return pts;
}

export interface Track {
  n: number;
  /** Per sample: position, unit tangent, unit up, all packed xyz. */
  pos: Float32Array;
  tan: Float32Array;
  up: Float32Array;
  /** Metres between samples. */
  ds: number;
  length: number;
  /** Seconds at each sample counted from the start of the dwell; tau[0] = DWELL. */
  tau: Float64Array;
  lapTime: number;
  /** Sample index where the lift starts and where the crest is. */
  iCrest: number;
  iLoopA: number;
  iLoopB: number;
}

const G = 8.2;
const tv = new THREE.Vector3();

let cached: Track | null = null;
export function buildTrack(): Track {
  if (cached) return cached;
  const curve = new THREE.CatmullRomCurve3(controlPoints(), true, "centripetal");
  const N = 1600;
  const raw = curve.getSpacedPoints(N);
  raw.pop();
  const len = curve.getLength();
  // Rotate so sample 0 is the station stop: the point nearest x = -314 on the
  // westbound station leg.
  let i0 = 0;
  let best = 1e9;
  for (let i = 0; i < N; i++) {
    const p = raw[i];
    if (Math.abs(p.z + 102) > 0.6 || p.y > DECK + 2) continue;
    const d = Math.abs(p.x + 314);
    if (d < best) {
      best = d;
      i0 = i;
    }
  }
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < N; i++) pts.push(raw[(i0 + i) % N]);
  const ds = len / N;
  const pos = new Float32Array(N * 3);
  const tan = new Float32Array(N * 3);
  const up = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    pos.set([pts[i].x, pts[i].y, pts[i].z], i * 3);
    tv.copy(pts[(i + 1) % N]).sub(pts[(i + N - 1) % N]).normalize();
    tan.set([tv.x, tv.y, tv.z], i * 3);
  }
  // Rotation-minimising frame, with the leftover twist spread round the lap.
  const u = new THREE.Vector3(0, 1, 0);
  const t = new THREE.Vector3();
  const ups: THREE.Vector3[] = [];
  for (let i = 0; i < N; i++) {
    t.fromArray(tan, i * 3);
    u.addScaledVector(t, -u.dot(t)).normalize();
    ups.push(u.clone());
  }
  // One more step round to measure the twist at the seam.
  t.fromArray(tan, 0);
  u.addScaledVector(t, -u.dot(t)).normalize();
  const side = new THREE.Vector3().crossVectors(t, ups[0]);
  const twist = Math.atan2(u.dot(side), u.dot(ups[0]));
  for (let i = 0; i < N; i++) {
    t.fromArray(tan, i * 3);
    ups[i].applyAxisAngle(t, (twist * i) / N);
    ups[i].toArray(up, i * 3);
  }

  // Speeds: the lift drags, everything else coasts on what height is left.
  let iCrest = 0;
  let hMax = -1;
  for (let i = 0; i < N; i++) if (pos[i * 3 + 1] > hMax) { hMax = pos[i * 3 + 1]; iCrest = i; }
  let iLift = 0;
  for (let i = 0; i < N; i++) {
    if (pos[i * 3] < -321 && pos[i * 3 + 2] > -103 && pos[i * 3 + 2] < -101) { iLift = i; break; }
  }
  let iLoopA = N;
  let iLoopB = 0;
  for (let i = 0; i < N; i++) {
    const x = pos[i * 3];
    const z = pos[i * 3 + 2];
    if (x > LOOP_X0 - 2 && x < LOOP_X0 + 0.35 * LOOP_R * Math.PI * 2 + 10 && z < -112 && pos[i * 3 + 1] > DECK + 2.5) {
      iLoopA = Math.min(iLoopA, i);
      iLoopB = Math.max(iLoopB, i);
    }
  }
  const v = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const h = pos[i * 3 + 1];
    if (i >= iLift && i < iCrest) v[i] = LIFT_SPEED;
    else v[i] = Math.sqrt(Math.max(2.5 * 2.5, 3 * 3 + 2 * G * (hMax - h)));
    // Dissipate: friction takes a little more as the lap goes on.
    if (i > iCrest) v[i] *= 1 - 0.1 * Math.min(1, (i - iCrest) / (N - iCrest));
  }
  // Brake into the station and pull out of it.
  for (let i = 0; i < N; i++) {
    const back = N - i;
    const dStop = Math.min(i, back) * ds;
    const cap = Math.sqrt(2 * 3.2 * dStop) + 1.3;
    v[i] = Math.min(v[i], cap);
  }
  const tau = new Float64Array(N);
  tau[0] = DWELL;
  for (let i = 1; i < N; i++) tau[i] = tau[i - 1] + ds / ((v[i] + v[i - 1]) / 2);
  const lapTime = tau[N - 1] + ds / ((v[N - 1] + v[0]) / 2);
  cached = { n: N, pos, tan, up, ds, length: len, tau, lapTime, iCrest, iLoopA, iLoopB };
  return cached;
}

/** Fractional sample index of the train's head, for a time into the lap. */
export function headIndex(tr: Track, tauNow: number): number {
  if (tauNow < DWELL) return 0;
  let lo = 0;
  let hi = tr.n - 1;
  if (tauNow >= tr.tau[hi]) {
    const f = (tauNow - tr.tau[hi]) / Math.max(1e-3, tr.lapTime - tr.tau[hi]);
    return hi + Math.min(1, f);
  }
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (tr.tau[mid] <= tauNow) lo = mid;
    else hi = mid;
  }
  const f = (tauNow - tr.tau[lo]) / (tr.tau[hi] - tr.tau[lo]);
  return lo + f;
}

/** Seconds into this lap, from the wall clock in seconds. */
export function lapClock(tr: Track, wallSeconds: number) {
  const lap = Math.floor(wallSeconds / tr.lapTime);
  return { lap, tau: wallSeconds - lap * tr.lapTime };
}

export interface Pose {
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  ux: number;
  uy: number;
  uz: number;
}

/** Pose at a fractional sample index (wrapping). */
export function poseAt(tr: Track, idx: number, out: Pose): Pose {
  const n = tr.n;
  const w = ((idx % n) + n) % n;
  const a = Math.floor(w);
  const b = (a + 1) % n;
  const f = w - a;
  const g = (arr: Float32Array, k: number) => arr[a * 3 + k] * (1 - f) + arr[b * 3 + k] * f;
  out.x = g(tr.pos, 0);
  out.y = g(tr.pos, 1);
  out.z = g(tr.pos, 2);
  let tx = g(tr.tan, 0);
  let ty = g(tr.tan, 1);
  let tz = g(tr.tan, 2);
  const tl = Math.hypot(tx, ty, tz) || 1;
  tx /= tl; ty /= tl; tz /= tl;
  out.tx = tx; out.ty = ty; out.tz = tz;
  let ux = g(tr.up, 0);
  let uy = g(tr.up, 1);
  let uz = g(tr.up, 2);
  const d = ux * tx + uy * ty + uz * tz;
  ux -= tx * d; uy -= ty * d; uz -= tz * d;
  const ul = Math.hypot(ux, uy, uz) || 1;
  out.ux = ux / ul; out.uy = uy / ul; out.uz = uz / ul;
  return out;
}

export function nearBoard(x: number, z: number) {
  return Math.hypot(x - BOARD.x, z - BOARD.z) < BOARD_REACH;
}

export function onDeck(x: number, z: number) {
  return x > DECK_BOX.x0 && x < DECK_BOX.x1 && z > DECK_BOX.z0 && z < DECK_BOX.z1;
}
