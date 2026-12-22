/**
 * Glowtide: the sea and the course, pure numbers.
 *
 * The swell is one function (`waveH`) that the CPU and the ocean shader both
 * read (`WAVE_GLSL` is the same sum), so the orca rides the very surface you
 * see. The course is an endless line of light rings laid down from a seed:
 * surface arches, high rings you breach for and deep rings you dive through.
 */

export type RingKind = "surface" | "air" | "deep";

export interface Ring {
  i: number;
  x: number;
  y: number;
  z: number;
  /** Unit direction of travel through the ring (its plane's normal). */
  nx: number;
  nz: number;
  r: number;
  kind: RingKind;
}

export interface Spark {
  x: number;
  y: number;
  z: number;
}

export const RING_Y: Record<RingKind, number> = { surface: 1.6, air: 7.6, deep: -4.9 };
export const RING_R: Record<RingKind, number> = { surface: 3.4, air: 4.2, deep: 3.4 };
/** Seconds a ring puts back on the clock. */
export const RING_TIME: Record<RingKind, number> = { surface: 2.4, air: 3.4, deep: 3.2 };
export const START_TIME = 45;
/** Rings give back less as a run goes on, so every run ends. */
export const ringTime = (kind: RingKind, ringsSoFar: number) => RING_TIME[kind] * Math.max(0.3, 1 - ringsSoFar * 0.012);
export const SPARKS_PER_GAP = 4;

/**
 * Big Air's giant swell: sharp-crested ridges, BIG_A metres high and
 * BIG_LEN apart, rolling toward -z (into the rider, who sets off along +z),
 * their crest lines bent a little across x so no two launches are the same.
 * 0 outside Big Air. Keep in step with WAVE_GLSL.
 */
export const BIG_A = 13;
export const BIG_LEN = 120;
export const BIG_SPEED = 9;
let bigK = 0;
export const setBigSwell = (k: number) => { bigK = k; };
export const bigSwell = () => bigK;

function big(x: number, z: number, t: number): number {
  const k = (Math.PI * 2) / BIG_LEN;
  const ph = k * (z + BIG_SPEED * t) + 1.4 * Math.sin(0.011 * x) + 0.6 * Math.sin(0.027 * x + 1.7);
  const u = 0.5 + 0.5 * Math.sin(ph);
  // A tall swell every second ridge, a smaller one between.
  const tall = 0.75 + 0.25 * Math.sin(ph * 0.5 + 0.9);
  return BIG_A * tall * (Math.pow(u, 2.4) - 0.28);
}

/** The swell. Keep in step with WAVE_GLSL. */
export function waveH(x: number, z: number, t: number): number {
  return (
    0.34 * Math.sin(0.08 * x + 0.9 * t) +
    0.26 * Math.sin(0.11 * z - 1.1 * t + 1.3) +
    0.14 * Math.sin(0.21 * (x + z) + 1.7 * t) +
    (bigK > 0 ? bigK * big(x, z, t) : 0)
  );
}

export const WAVE_GLSL = /* glsl */ `
uniform float uBig;
float waveH(vec2 p, float t) {
  float h = 0.34 * sin(0.08 * p.x + 0.9 * t)
       + 0.26 * sin(0.11 * p.y - 1.1 * t + 1.3)
       + 0.14 * sin(0.21 * (p.x + p.y) + 1.7 * t);
  if (uBig > 0.0) {
    float k = 6.28318530718 / ${BIG_LEN.toFixed(1)};
    float ph = k * (p.y + ${BIG_SPEED.toFixed(1)} * t) + 1.4 * sin(0.011 * p.x) + 0.6 * sin(0.027 * p.x + 1.7);
    float u = 0.5 + 0.5 * sin(ph);
    float tall = 0.75 + 0.25 * sin(ph * 0.5 + 0.9);
    h += uBig * ${BIG_A.toFixed(2)} * tall * (pow(u, 2.4) - 0.28);
  }
  return h;
}
`;

/** Small, fast, seedable. */
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export interface Course {
  ring(i: number): Ring;
  /** The sparks laid on the way into ring i (none before ring 0). */
  sparks(i: number): Spark[];
}

export function makeCourse(seed = 7): Course {
  const rand = rng(seed);
  const rings: Ring[] = [];
  let x = 0;
  let z = 0;
  let h = 0;
  let lastKind: RingKind = "surface";

  const grow = () => {
    const i = rings.length;
    let kind: RingKind = "surface";
    if (i >= 3) {
      const p = rand();
      if (lastKind !== "surface") kind = p < 0.85 ? "surface" : lastKind === "air" ? "deep" : "air";
      else kind = p < 0.58 ? "surface" : p < 0.8 ? "air" : "deep";
    } else rand();
    // Turn gently; never wind back on yourself.
    const turn = i < 2 ? 0 : (rand() - 0.5) * 0.9;
    h += turn;
    if (Math.abs(h) > 1.4) h *= 0.7;
    const gap = (i === 0 ? 90 : 64) + rand() * 22 + (kind === "air" ? 14 : 0);
    x += Math.sin(h) * gap;
    z += Math.cos(h) * gap;
    rings.push({ i, x, y: RING_Y[kind], z, nx: Math.sin(h), nz: Math.cos(h), r: RING_R[kind], kind });
    lastKind = kind;
  };

  const ring = (i: number) => {
    while (rings.length <= i) grow();
    return rings[i];
  };

  const sparks = (i: number): Spark[] => {
    if (i <= 0) return [];
    const a = ring(i - 1);
    const b = ring(i);
    const out: Spark[] = [];
    // Plankton runs along the surface between rings; a trail between two deep
    // rings stays down there with them.
    const deep = a.kind === "deep" && b.kind === "deep";
    for (let k = 1; k <= SPARKS_PER_GAP; k++) {
      const u = (k + 0.5) / (SPARKS_PER_GAP + 1.5);
      const sway = Math.sin(u * Math.PI) * ((i % 2 ? 1 : -1) * 4);
      const px = a.x + (b.x - a.x) * u + b.nz * sway;
      const pz = a.z + (b.z - a.z) * u - b.nx * sway;
      out.push({ x: px, y: deep ? -4.4 : 0.6, z: pz });
    }
    return out;
  };

  return { ring, sparks };
}

/** Points for a ring at a given streak (the streak counts this ring). */
export const ringPoints = (streak: number) => Math.round(100 * (1 + 0.25 * Math.min(streak - 1, 12)));

/** Signed distance past a ring's plane, and how far from its centre you are in it. */
export function ringGauge(r: Ring, x: number, y: number, z: number): { side: number; off: number } {
  const dx = x - r.x;
  const dz = z - r.z;
  const side = dx * r.nx + dz * r.nz;
  const lat = dx * r.nz - dz * r.nx;
  const vert = y - r.y;
  return { side, off: Math.hypot(lat, vert) };
}
