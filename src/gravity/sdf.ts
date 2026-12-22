/**
 * Gravity Isles: the shape of each island as a signed distance field.
 *
 * Every solid thing you can stand on is a primitive here, and the meshes in
 * `scene.ts` are drawn from the same list, so what you see is what you walk
 * on. A distance field is what makes Stickyside possible at all: its
 * gradient is "away from the nearest surface", which is exactly the up of a
 * person whose gravity pulls them toward the nearest surface. Walk off the
 * edge of a cube and the nearest surface turns the corner with you.
 *
 * Pure: no three.js, so the physics runs in node for the tests.
 */

export type V3 = [number, number, number];

export type Prim = (
  /** An axis-aligned box with rounded edges. `h` is the half size. */
  | { k: "box"; c: V3; h: V3; r?: number }
  | { k: "ball"; c: V3; r: number }
  /** A ring. `axis` is the direction the hole faces. R is the ring's radius, r the tube's. */
  | { k: "torus"; c: V3; R: number; r: number; axis: "x" | "y" | "z" }
  /** An upright cylinder, `h` its half height. */
  | { k: "cyl"; c: V3; r: number; h: number }
) & {
  /**
   * How the scene paints it (the physics ignores it): "island" grass on top
   * and rock below, "island-down" grass underneath, "island-both", "rock",
   * or a colour.
   */
  paint?: string;
};

const len3 = (x: number, y: number, z: number) => Math.sqrt(x * x + y * y + z * z);

export function primDist(p: Prim, x: number, y: number, z: number): number {
  switch (p.k) {
    case "ball":
      return len3(x - p.c[0], y - p.c[1], z - p.c[2]) - p.r;
    case "box": {
      const r = p.r ?? 0;
      const qx = Math.abs(x - p.c[0]) - (p.h[0] - r);
      const qy = Math.abs(y - p.c[1]) - (p.h[1] - r);
      const qz = Math.abs(z - p.c[2]) - (p.h[2] - r);
      const out = len3(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0));
      return out + Math.min(Math.max(qx, qy, qz), 0) - r;
    }
    case "torus": {
      let a = x - p.c[0], b = y - p.c[1], c = z - p.c[2];
      // Rotate so the hole faces y.
      if (p.axis === "x") { const t = a; a = b; b = t; }
      else if (p.axis === "z") { const t = c; c = b; b = t; }
      const q = Math.sqrt(a * a + c * c) - p.R;
      return Math.sqrt(q * q + b * b) - p.r;
    }
    case "cyl": {
      const dx = Math.hypot(x - p.c[0], z - p.c[2]) - p.r;
      const dy = Math.abs(y - p.c[1]) - p.h;
      return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
    }
  }
}

/** Polynomial smooth minimum: rounds the inside corner where two shapes meet. */
export function smin(a: number, b: number, k: number): number {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

export interface Field {
  prims: Prim[];
  /** How much the inside corners are rounded, in metres. */
  blend: number;
}

/** Distance from (x, y, z) to the nearest surface of the field. */
export function fieldDist(f: Field, x: number, y: number, z: number): number {
  let d = Infinity;
  for (const p of f.prims) {
    const e = primDist(p, x, y, z);
    d = d === Infinity ? e : smin(d, e, f.blend);
  }
  return d;
}

const EPS = 0.01;

/** The unit normal of the field at a point: away from the nearest surface. */
export function fieldNormal(f: Field, x: number, y: number, z: number): V3 {
  // Tetrahedral gradient: four samples instead of six.
  const a = fieldDist(f, x + EPS, y - EPS, z - EPS);
  const b = fieldDist(f, x - EPS, y - EPS, z + EPS);
  const c = fieldDist(f, x - EPS, y + EPS, z - EPS);
  const d = fieldDist(f, x + EPS, y + EPS, z + EPS);
  const nx = a - b - c + d, ny = -a - b + c + d, nz = -a + b - c + d;
  const l = len3(nx, ny, nz) || 1;
  return [nx / l, ny / l, nz / l];
}

/**
 * March from `o` along unit `dir` until a surface is hit. Returns the
 * distance travelled, or null within `max`. Used for the blob shadow and
 * the camera's "do not go inside a wall".
 */
export function march(f: Field, o: V3, dir: V3, max: number): number | null {
  let t = 0;
  for (let i = 0; i < 64 && t < max; i++) {
    const d = fieldDist(f, o[0] + dir[0] * t, o[1] + dir[1] * t, o[2] + dir[2] * t);
    if (d < 0.02) return t;
    t += Math.max(d, 0.03);
  }
  return null;
}
