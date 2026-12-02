/**
 * A closed, smooth loop through waypoints, walked by arc length.
 *
 * Pure 2D Catmull-Rom (centripetal enough for these spacings) with a lookup
 * table so `at(u)` moves at constant speed: an animal on a raw spline
 * parameter would surge on long legs and crawl on short ones.
 */
import type { Route } from "./waters";

/** Water the always-on animals need under them, in metres. */
export const BLUE_MIN_DEPTH = 10;
export const SHARK_MIN_DEPTH = 5;

export interface RouteCurve {
  length: number;
  /** Point at fraction u of the way round (wraps). */
  at(u: number): [number, number];
  /** Heading (atan2(dx, dz)) at fraction u. */
  heading(u: number): number;
}

function cr(p0: number, p1: number, p2: number, p3: number, t: number) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

export function routeCurve(points: Route, samples = 1200): RouteCurve {
  const n = points.length;
  const raw = (s: number): [number, number] => {
    const f = ((s % n) + n) % n;
    const i = Math.floor(f);
    const t = f - i;
    const a = points[(i - 1 + n) % n];
    const b = points[i];
    const c = points[(i + 1) % n];
    const d = points[(i + 2) % n];
    return [cr(a[0], b[0], c[0], d[0], t), cr(a[1], b[1], c[1], d[1], t)];
  };
  // Cumulative length at evenly spaced spline parameters.
  const cum = new Float64Array(samples + 1);
  let prev = raw(0);
  for (let i = 1; i <= samples; i++) {
    const p = raw((i / samples) * n);
    cum[i] = cum[i - 1] + Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    prev = p;
  }
  const length = cum[samples];
  const paramAt = (u: number) => {
    const target = (((u % 1) + 1) % 1) * length;
    let lo = 0;
    let hi = samples;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] < target) lo = mid;
      else hi = mid;
    }
    const span = cum[hi] - cum[lo] || 1;
    return ((lo + (target - cum[lo]) / span) / samples) * n;
  };
  return {
    length,
    at: (u) => raw(paramAt(u)),
    heading: (u) => {
      const s = paramAt(u);
      const a = raw(s - 0.01);
      const b = raw(s + 0.01);
      return Math.atan2(b[0] - a[0], b[1] - a[1]);
    },
  };
}
