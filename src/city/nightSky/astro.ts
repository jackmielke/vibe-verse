/**
 * The real sky over San Francisco, worked out from the clock.
 *
 * Pure: no three, no DOM, so `src/test/cityNightSky.test.ts` can hold it to
 * the almanac. Positions are good to a fraction of a degree for the stars
 * and about a degree for the Moon and planets (Paul Schlyter's low precision
 * elements), which is far finer than a star is wide on screen.
 *
 * World axes in Vibe City: +x east, +y up, +z south (north is -z, which is
 * where the aurora hangs).
 */
import { SF_LAT, SF_LON } from "../sfClock";

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
export type Vec3 = [number, number, number];

/** Days since 2000 Jan 0.0 UT, the epoch Schlyter's elements use. */
const dayNumber = (ms: number) => ms / 86400000 + 2440587.5 - 2451543.5;
const wrap = (deg: number) => ((deg % 360) + 360) % 360;

/** Local sidereal time in degrees at a longitude (east positive). */
export function siderealDeg(ms: number, lon = SF_LON): number {
  const d = ms / 86400000 + 2440587.5 - 2451545.0;
  return wrap(280.46061837 + 360.98564736629 * d + lon);
}

/**
 * Column-major 3x3 matrix that turns an equatorial unit vector
 * (x toward RA 0, y toward RA 90, z the celestial north pole) into a world
 * direction over (lat, lon) at `ms`.
 */
export function eqToWorld(ms: number, lat = SF_LAT, lon = SF_LON): number[] {
  const L = siderealDeg(ms, lon) * RAD;
  const p = lat * RAD;
  const cL = Math.cos(L), sL = Math.sin(L), cp = Math.cos(p), sp = Math.sin(p);
  // The hour-angle frame: x' on the meridian at the equator, y' due east,
  // z' the pole. In world terms:
  const X: Vec3 = [0, cp, sp]; // sin(lat) south + cos(lat) up
  const Y: Vec3 = [1, 0, 0]; // east
  const Z: Vec3 = [0, sp, -cp]; // sin(lat) up + cos(lat) north
  // x' = cL x + sL y ; y' = -sL x + cL y ; z' = z
  const col = (a: number, b: number): Vec3 => [X[0] * a + Y[0] * b, X[1] * a + Y[1] * b, X[2] * a + Y[2] * b];
  const cx = col(cL, -sL);
  const cy = col(sL, cL);
  return [...cx, ...cy, ...Z];
}

export const eqVec = (raDeg: number, decDeg: number): Vec3 => {
  const a = raDeg * RAD, d = decDeg * RAD;
  return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
};

export const apply3 = (m: number[], v: Vec3): Vec3 => [
  m[0] * v[0] + m[3] * v[1] + m[6] * v[2],
  m[1] * v[0] + m[4] * v[1] + m[7] * v[2],
  m[2] * v[0] + m[5] * v[1] + m[8] * v[2],
];
/** The inverse of a rotation is its transpose. */
export const applyT3 = (m: number[], v: Vec3): Vec3 => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];

/** Altitude and azimuth (degrees, azimuth from north through east) of a world direction. */
export function altAz(w: Vec3): { alt: number; az: number } {
  return { alt: Math.asin(Math.max(-1, Math.min(1, w[1]))) * DEG, az: wrap(Math.atan2(w[0], -w[2]) * DEG) };
}
/** World direction from altitude and azimuth in degrees. */
export function fromAltAz(alt: number, az: number): Vec3 {
  const a = alt * RAD, z = az * RAD;
  return [Math.cos(a) * Math.sin(z), Math.sin(a), -Math.cos(a) * Math.cos(z)];
}

// ---- Sun, Moon and planets ---------------------------------------------------

interface Elements { N: number; i: number; w: number; a: number; e: number; M: number }

function kepler(M: number, e: number): number {
  let E = M + e * Math.sin(M) * (1 + e * Math.cos(M));
  for (let k = 0; k < 6; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  return E;
}

/** Ecliptic rectangular coordinates of an orbit (same units as `a`). */
function orbitXYZ(o: Elements): Vec3 {
  const M = wrap(o.M) * RAD;
  const E = kepler(M, o.e);
  const xv = o.a * (Math.cos(E) - o.e);
  const yv = o.a * Math.sqrt(1 - o.e * o.e) * Math.sin(E);
  const v = Math.atan2(yv, xv);
  const r = Math.hypot(xv, yv);
  const N = o.N * RAD, i = o.i * RAD, w = o.w * RAD;
  const vw = v + w;
  return [
    r * (Math.cos(N) * Math.cos(vw) - Math.sin(N) * Math.sin(vw) * Math.cos(i)),
    r * (Math.sin(N) * Math.cos(vw) + Math.cos(N) * Math.sin(vw) * Math.cos(i)),
    r * Math.sin(vw) * Math.sin(i),
  ];
}

const obliquity = (d: number) => (23.4393 - 3.563e-7 * d) * RAD;
function eclToEq(v: Vec3, d: number): Vec3 {
  const e = obliquity(d);
  return [v[0], v[1] * Math.cos(e) - v[2] * Math.sin(e), v[1] * Math.sin(e) + v[2] * Math.cos(e)];
}
const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

function sunEcl(d: number): { xyz: Vec3; M: number; w: number } {
  const w = 282.9404 + 4.70935e-5 * d;
  const e = 0.016709 - 1.151e-9 * d;
  const M = 356.047 + 0.9856002585 * d;
  const Mr = wrap(M) * RAD;
  const E = kepler(Mr, e);
  const xv = Math.cos(E) - e;
  const yv = Math.sqrt(1 - e * e) * Math.sin(E);
  const lon = Math.atan2(yv, xv) + w * RAD;
  const r = Math.hypot(xv, yv);
  return { xyz: [r * Math.cos(lon), r * Math.sin(lon), 0], M, w };
}

/** Equatorial unit vector toward the Sun. */
export function sunEq(ms: number): Vec3 {
  const d = dayNumber(ms);
  return unit(eclToEq(sunEcl(d).xyz, d));
}

/** Equatorial unit vector toward the Moon (geocentric). */
export function moonEq(ms: number): Vec3 {
  const d = dayNumber(ms);
  const o: Elements = {
    N: 125.1228 - 0.0529538083 * d,
    i: 5.1454,
    w: 318.0634 + 0.1643573223 * d,
    a: 60.2666,
    e: 0.0549,
    M: 115.3654 + 13.0649929509 * d,
  };
  const [x, y, z] = orbitXYZ(o);
  let lon = Math.atan2(y, x) * DEG;
  let lat = Math.atan2(z, Math.hypot(x, y)) * DEG;
  // The largest perturbations (evection, variation, yearly equation...).
  const s = sunEcl(d);
  const Ms = wrap(s.M) * RAD;
  const Mm = wrap(o.M) * RAD;
  const Ls = wrap(s.M + s.w) * RAD;
  const Lm = wrap(o.M + o.w + o.N) * RAD;
  const D = Lm - Ls;
  const F = Lm - o.N * RAD;
  const sin = Math.sin;
  lon += -1.274 * sin(Mm - 2 * D) + 0.658 * sin(2 * D) - 0.186 * sin(Ms) - 0.059 * sin(2 * Mm - 2 * D)
    - 0.057 * sin(Mm - 2 * D + Ms) + 0.053 * sin(Mm + 2 * D) + 0.046 * sin(2 * D - Ms) + 0.041 * sin(Mm - Ms)
    - 0.035 * sin(D) - 0.031 * sin(Mm + Ms) - 0.015 * sin(2 * F - 2 * D) + 0.011 * sin(Mm - 4 * D);
  lat += -0.173 * sin(F - 2 * D) - 0.055 * sin(Mm - F - 2 * D) - 0.046 * sin(Mm + F - 2 * D)
    + 0.033 * sin(F + 2 * D) + 0.017 * sin(2 * Mm + F);
  const lr = lon * RAD, br = lat * RAD;
  return unit(eclToEq([Math.cos(br) * Math.cos(lr), Math.cos(br) * Math.sin(lr), Math.sin(br)], d));
}

/** Fraction of the Moon's disk that is lit, 0 new to 1 full. */
export function moonIllumination(ms: number): number {
  const s = sunEq(ms), m = moonEq(ms);
  const elong = Math.acos(Math.max(-1, Math.min(1, s[0] * m[0] + s[1] * m[1] + s[2] * m[2])));
  return (1 - Math.cos(elong)) / 2;
}

export type PlanetName = "Venus" | "Mars" | "Jupiter" | "Saturn";
const PLANETS: Record<PlanetName, (d: number) => Elements> = {
  Venus: (d) => ({ N: 76.6799 + 2.4659e-5 * d, i: 3.3946 + 2.75e-8 * d, w: 54.891 + 1.38374e-5 * d, a: 0.72333, e: 0.006773 - 1.302e-9 * d, M: 48.0052 + 1.6021302244 * d }),
  Mars: (d) => ({ N: 49.5574 + 2.11081e-5 * d, i: 1.8497 - 1.78e-8 * d, w: 286.5016 + 2.92961e-5 * d, a: 1.523688, e: 0.093405 + 2.516e-9 * d, M: 18.6021 + 0.5240207766 * d }),
  Jupiter: (d) => ({ N: 100.4542 + 2.76854e-5 * d, i: 1.303 - 1.557e-7 * d, w: 273.8777 + 1.64505e-5 * d, a: 5.20256, e: 0.048498 + 4.469e-9 * d, M: 19.895 + 0.0830853001 * d }),
  Saturn: (d) => ({ N: 113.6634 + 2.3898e-5 * d, i: 2.4886 - 1.081e-7 * d, w: 339.3939 + 2.97661e-5 * d, a: 9.55475, e: 0.055546 - 9.499e-9 * d, M: 316.967 + 0.0334442282 * d }),
};
export const PLANET_NAMES = Object.keys(PLANETS) as PlanetName[];

/** Equatorial unit vector toward a planet, seen from Earth. */
export function planetEq(name: PlanetName, ms: number): Vec3 {
  const d = dayNumber(ms);
  const h = orbitXYZ(PLANETS[name](d));
  const s = sunEcl(d).xyz;
  return unit(eclToEq([h[0] + s[0], h[1] + s[1], h[2] + s[2]], d));
}

export function raDec(v: Vec3): { ra: number; dec: number } {
  return { ra: wrap(Math.atan2(v[1], v[0]) * DEG), dec: Math.asin(Math.max(-1, Math.min(1, v[2]))) * DEG };
}

// ---- Meteor showers ----------------------------------------------------------

export interface Shower { name: string; from: [number, number]; to: [number, number]; peak: [number, number]; ra: number; dec: number; boost: number }
/** [month, day] in UTC; boost multiplies the meteor rate around the peak. */
export const SHOWERS: Shower[] = [
  { name: "Quadrantids", from: [1, 1], to: [1, 6], peak: [1, 3], ra: 230, dec: 49, boost: 4 },
  { name: "Lyrids", from: [4, 16], to: [4, 25], peak: [4, 22], ra: 271, dec: 34, boost: 2 },
  { name: "Eta Aquariids", from: [4, 19], to: [5, 28], peak: [5, 6], ra: 338, dec: -1, boost: 2.5 },
  { name: "Perseids", from: [7, 17], to: [8, 24], peak: [8, 12], ra: 48, dec: 58, boost: 4 },
  { name: "Orionids", from: [10, 2], to: [11, 7], peak: [10, 21], ra: 95, dec: 16, boost: 2 },
  { name: "Leonids", from: [11, 6], to: [11, 30], peak: [11, 17], ra: 152, dec: 22, boost: 2 },
  { name: "Geminids", from: [12, 4], to: [12, 20], peak: [12, 14], ra: 112, dec: 33, boost: 4 },
  { name: "Ursids", from: [12, 17], to: [12, 26], peak: [12, 22], ra: 217, dec: 76, boost: 2.5 },
];

/** The shower that is active on this date, with a 1..boost rate that peaks on the peak day. */
export function showerAt(ms: number): { shower: Shower; rate: number } | null {
  const t = new Date(ms);
  const y = t.getUTCFullYear();
  const day = (m: number, dd: number) => Date.UTC(y, m - 1, dd);
  for (const s of SHOWERS) {
    const a = day(...s.from), b = day(...s.to) + 86400000, p = day(...s.peak) + 43200000;
    if (ms < a || ms >= b) continue;
    const half = ms < p ? p - a : b - p;
    const k = 1 - Math.min(1, Math.abs(ms - p) / Math.max(half, 1));
    return { shower: s, rate: 1 + (s.boost - 1) * k * k };
  }
  return null;
}

// ---- The space station ---------------------------------------------------------

/** A pass every PASS_EVERY ms on the UTC clock, so everybody sees the same one. */
export const ISS_EVERY = 15 * 60 * 1000;
export const ISS_LENGTH = 300 * 1000;

function hash(n: number): number {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

export interface IssPass { index: number; t: number; dir: Vec3; brightness: number }

/**
 * Where the station is, if a pass is under way. A pass rises in the west or
 * south-west, climbs to a peak that differs every pass, and either crosses
 * the whole sky or fades out partway as it enters the Earth's shadow, which
 * is what real evening passes do.
 */
export function issAt(ms: number): IssPass | null {
  const index = Math.floor(ms / ISS_EVERY);
  const t = (ms - index * ISS_EVERY) / ISS_LENGTH;
  if (t < 0 || t >= 1) return null;
  const r1 = hash(index), r2 = hash(index * 7 + 3), r3 = hash(index * 13 + 5);
  const riseAz = 210 + r1 * 100; // SW to NW
  const setAz = riseAz + 140 + r2 * 60;
  const peak = 25 + r3 * 60;
  const R = fromAltAz(0, riseAz), S = fromAltAz(0, setAz);
  const midAz = (riseAz + setAz) / 2;
  const P = fromAltAz(peak, midAz);
  const slerp = (a: Vec3, b: Vec3, k: number): Vec3 => unit([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]);
  // Quadratic Bezier on the sphere, normalised: smooth and through the peak.
  const k = t;
  const a = slerp(R, P, k), b = slerp(P, S, k);
  const dir = slerp(a, b, k);
  const shadowAt = r2 < 0.45 ? 0.55 + r1 * 0.3 : 1.1; // some passes fade out mid sky
  const fadeIn = Math.min(1, t / 0.08);
  const fadeOut = Math.min(1, Math.max(0, (shadowAt - t) / 0.06));
  const alt = Math.asin(dir[1]) * DEG;
  const extinction = Math.min(1, Math.max(0, alt / 12));
  return { index, t, dir, brightness: fadeIn * fadeOut * (0.4 + 0.6 * extinction) };
}
