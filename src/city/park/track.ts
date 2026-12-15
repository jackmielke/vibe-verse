/**
 * Hypernova's track and clock, pure (three's maths only, no scene).
 *
 * The plan (`heartline()` in layout.ts) is the path of the riders' hearts, not
 * of the rails: the rails hang `HEART` metres below it along the car's up. So
 * banking a turn or rolling the whole train a full turn (the zero-g roll)
 * swings the rails round the riders, which is how a real one feels.
 *
 * The frame: gravity's up, tilted into each turn by the speed there (a turn
 * taken fast is banked steep), plus a full roll through the roll section. In
 * the vertical loop gravity's up flips, so there the frame is carried round
 * the loop without twisting (a rotation-minimising frame) instead.
 *
 * Where the train is is a pure function of the wall clock (`trainAt`), so
 * everybody sees the same train and nobody sends it anywhere.
 */
import * as THREE from "three";
import { CARS, CAR_GAP, COASTER_G, DWELL, GY, HEART, LIFT_SPEED, PARK_AT, STOP_X, heartline, inLoop, inRoll, onLift } from "./layout";

export interface Track {
  n: number;
  /** Per sample, packed xyz: the heartline, its unit tangent and the car's up. */
  heart: Float32Array;
  tan: Float32Array;
  up: Float32Array;
  /** Metres between samples. */
  ds: number;
  length: number;
  /** Speed at each sample, m/s. */
  v: Float64Array;
  /** Seconds at each sample counted from the start of the dwell; tau[0] = DWELL. */
  tau: Float64Array;
  lapTime: number;
  iCrest: number;
  iLiftA: number;
  /** Sample ranges of the loop and the roll. */
  loop: [number, number];
  roll: [number, number];
  /** Sample flags: 1 lift, 2 loop, 4 roll. */
  kind: Uint8Array;
  hMax: number;
}

const v3 = () => new THREE.Vector3();

let cached: Track | null = null;
export function buildTrack(): Track {
  if (cached) return cached;
  const [ox, oz] = PARK_AT;
  const pts = heartline().map(([x, h, z]) => new THREE.Vector3(x + ox, GY + h, z + oz));
  const curve = new THREE.CatmullRomCurve3(pts, true, "centripetal");
  const len = curve.getLength();
  const N = Math.max(1200, Math.round(len / 0.5));
  const raw = curve.getSpacedPoints(N);
  raw.pop();
  // Sample 0 is the stopping point: the middle of the station.
  let i0 = 0;
  let best = 1e9;
  for (let i = 0; i < N; i++) {
    const p = raw[i];
    const lx = p.x - ox;
    const lz = p.z - oz;
    if (Math.abs(lz + 55) > 0.5 || p.y > GY + 3) continue;
    const d = Math.abs(lx - STOP_X);
    if (d < best) {
      best = d;
      i0 = i;
    }
  }
  const P: THREE.Vector3[] = [];
  for (let i = 0; i < N; i++) P.push(raw[(i0 + i) % N]);
  const ds = len / N;
  const heart = new Float32Array(N * 3);
  const tan = new Float32Array(N * 3);
  const up = new Float32Array(N * 3);
  const kind = new Uint8Array(N);
  const T: THREE.Vector3[] = [];
  for (let i = 0; i < N; i++) {
    P[i].toArray(heart, i * 3);
    const t = v3().copy(P[(i + 1) % N]).sub(P[(i + N - 1) % N]).normalize();
    T.push(t);
    t.toArray(tan, i * 3);
    const lx = P[i].x - ox;
    const lz = P[i].z - oz;
    const h = P[i].y - GY;
    kind[i] = (onLift(lx, lz) && h > 1.7 ? 1 : 0) | (inLoop(lx, h, lz) ? 2 : 0) | (inRoll(lx, lz) ? 4 : 0);
  }
  const range = (bit: number): [number, number] => {
    let a = N;
    let b = -1;
    for (let i = 0; i < N; i++) if (kind[i] & bit) { a = Math.min(a, i); b = Math.max(b, i); }
    return [a, b];
  };
  const loop = range(2);
  const roll = range(4);
  for (let i = loop[0]; i <= loop[1]; i++) kind[i] |= 2;
  for (let i = roll[0]; i <= roll[1]; i++) kind[i] |= 4;

  // ---- Speed: the lift drags, everything else coasts on what height is left.
  let hMax = -1e9;
  let iCrest = 0;
  for (let i = 0; i < N; i++) if (P[i].y > hMax) { hMax = P[i].y; iCrest = i; }
  let iLiftA = 0;
  for (let i = 0; i < N; i++) if (kind[i] & 1) { iLiftA = i; break; }
  const v = new Float64Array(N);
  // Friction and drag take a steady bite per metre after the crest.
  const after = (N - iCrest) * ds;
  const k = (2 * COASTER_G * (hMax - (GY + 1.6)) + 9 - 9 * 9) / after;
  for (let i = 0; i < N; i++) {
    if (i >= iLiftA && i <= iCrest) {
      v[i] = LIFT_SPEED;
      continue;
    }
    const s = i > iCrest ? (i - iCrest) * ds : 0;
    v[i] = Math.sqrt(Math.max(4 * 4, 3 * 3 + 2 * COASTER_G * (hMax - P[i].y) - k * s));
  }
  // Brakes into the station, and the tyres that push the train out of it.
  for (let i = 0; i < N; i++) {
    const dIn = (N - i) * ds;
    const dOut = i * ds;
    const capIn = Math.sqrt(2 * 2.6 * Math.max(0, dIn - 2)) + 0.8;
    const capOut = i < iLiftA ? Math.min(LIFT_SPEED, Math.sqrt(2 * 1.6 * dOut) + 0.8) : 1e9;
    v[i] = Math.min(v[i], capIn, capOut);
  }

  // ---- The frame.
  const Y = new THREE.Vector3(0, 1, 0);
  // Signed bank from the speed and the turn: positive leans toward t x up.
  const bank = new Float64Array(N);
  const hd = 6;
  const a = v3();
  const b = v3();
  for (let i = 0; i < N; i++) {
    a.copy(T[(i + N - hd) % N]).setY(0);
    b.copy(T[(i + hd) % N]).setY(0);
    const la = a.length();
    const lb = b.length();
    if (la < 0.2 || lb < 0.2 || kind[i] & 2) continue;
    a.divideScalar(la);
    b.divideScalar(lb);
    const turn = Math.atan2(a.x * b.z - a.z * b.x, a.dot(b));
    const kappa = turn / (2 * hd * ds);
    // kappa > 0 turns toward +x cross: a right-hand turn about -y. The inside
    // of a turn about -y (clockwise from above) is to the right.
    bank[i] = Math.atan((v[i] * v[i] * kappa) / COASTER_G);
  }
  // Smooth it so the train rolls into a turn, not snaps.
  const sm = new Float64Array(N);
  const w = 14;
  for (let i = 0; i < N; i++) {
    let acc = 0;
    let wt = 0;
    for (let j = -w; j <= w; j++) {
      const q = 1 - Math.abs(j) / (w + 1);
      acc += bank[(i + j + N) % N] * q;
      wt += q;
    }
    sm[i] = THREE.MathUtils.clamp(acc / wt, -1.36, 1.36);
  }
  // Fade the bank out on the lift, in the station, and on the steep drop.
  for (let i = 0; i < N; i++) {
    const steep = Math.abs(T[i].y);
    sm[i] *= 1 - smoothstep(0.7, 0.9, steep);
    if (kind[i] & 1 || P[i].y < GY + 2.2) sm[i] *= 0.15;
  }
  const u = v3();
  const side = v3();
  const prev = v3();
  for (let i = 0; i < N; i++) {
    const t = T[i];
    if (kind[i] & 2 && i > loop[0]) {
      // Carry the frame round the loop.
      u.copy(prev).addScaledVector(t, -prev.dot(t)).normalize();
    } else {
      u.copy(Y).addScaledVector(t, -t.y).normalize();
      let ang = sm[i];
      if (kind[i] & 4 && roll[1] > roll[0]) ang += Math.PI * 2 * smoothstep(roll[0], roll[1], i);
      side.crossVectors(t, u);
      u.multiplyScalar(Math.cos(ang)).addScaledVector(side, Math.sin(ang)).normalize();
    }
    // Ease back out of the loop onto gravity's up.
    if (kind[i] & 2) {
      const f = smoothstep(loop[1] - 40, loop[1], i);
      if (f > 0) {
        a.copy(Y).addScaledVector(t, -t.y).normalize();
        u.lerp(a, f).addScaledVector(t, -u.dot(t)).normalize();
      }
    }
    u.toArray(up, i * 3);
    prev.copy(u);
  }

  const tau = new Float64Array(N);
  tau[0] = DWELL;
  for (let i = 1; i < N; i++) tau[i] = tau[i - 1] + ds / ((v[i] + v[i - 1]) / 2);
  const lapTime = tau[N - 1] + ds / ((v[N - 1] + v[0]) / 2);
  cached = { n: N, heart, tan, up, ds, length: len, v, tau, lapTime, iCrest, iLiftA, loop, roll, kind, hMax };
  return cached;
}

function smoothstep(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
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
  return lo + (tauNow - tr.tau[lo]) / (tr.tau[hi] - tr.tau[lo]);
}

/** Lap number and seconds into it, from the wall clock in seconds. */
export function lapClock(tr: Track, wallSeconds: number) {
  const lap = Math.floor(wallSeconds / tr.lapTime);
  return { lap, tau: wallSeconds - lap * tr.lapTime };
}

export interface Pose {
  /** Heartline point. */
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
  out.x = g(tr.heart, 0);
  out.y = g(tr.heart, 1);
  out.z = g(tr.heart, 2);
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

/** Speed at a fractional index. */
export function speedAt(tr: Track, idx: number) {
  const n = tr.n;
  const w = ((idx % n) + n) % n;
  const a = Math.floor(w);
  return tr.v[a] * (1 - (w - a)) + tr.v[(a + 1) % n] * (w - a);
}

/** Car k's index behind the head (k = 0 is the front car). */
export const carIndex = (tr: Track, head: number, k: number) => head - (k * CAR_GAP) / tr.ds;
export { CARS, HEART };
