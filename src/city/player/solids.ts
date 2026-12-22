/**
 * Round solids: the bodies in Vibe City that are not boxes.
 *
 * Collision here is axis-aligned boxes, and for a long time that was the
 * whole story, so every round thing in the sky was only as solid as the box
 * somebody laid on top of it. The Moon was a square landing pad on a 38 m
 * sphere: land on the pad and it held, fly at the side and you went straight
 * through it (Jack, Dec 22 2026: "I'm able to fly through the moon"). Mars,
 * Moon II and the rock keels under every floating island were the same.
 *
 * A solid is a sphere or an upright frustum (a cone with its point down is a
 * frustum whose bottom radius is 0). `CollisionWorld` takes a live list of
 * them next to its boxes, so walking, the jetpack, the jets, the Volt Roadster
 * and the chase camera all meet them through the questions they already ask:
 * `supportAt` stands you on a sphere's cap or a frustum's top, `isBlocked`
 * stops you running into one, and `pushOut` puts a body that ended up inside
 * (a fall down a steep side, a jetpack climb into an underside) back on the
 * nearest face and takes away the speed it was carrying into it.
 *
 * Everything in this file is pure; `src/city/player/collision.test.ts`
 * flies at each kind from every side.
 */

export type Solid =
  | {
      kind: "sphere";
      x: number;
      y: number;
      z: number;
      r: number;
      /** Who registered it, for `__citySolids` and test messages. */
      name?: string;
    }
  | {
      kind: "frustum";
      x: number;
      z: number;
      /** Absolute Y of the flat top and of the bottom (the point, for a cone). */
      top: number;
      bottom: number;
      /** Radius at the top and at the bottom (0 for a point). */
      rTop: number;
      rBottom: number;
      name?: string;
      /**
       * Which ends another solid (or the ground's boxes) sits against. A
       * body is never pushed out through a capped end, or a body caught
       * between two stacked solids is bounced from one into the other.
       */
      capped?: "above" | "below" | "both";
    };

/** The steepest sphere cap you can stand on, as a sine. sin(50°). */
const CAP_STAND = Math.sin((50 * Math.PI) / 180);

/** A sphere of radius r centred (x, y, z). */
export const sphere = (x: number, y: number, z: number, r: number, name?: string): Solid => ({ kind: "sphere", x, y, z, r, name });

/**
 * An upright frustum. With rBottom = 0 it is the rock keel under a floating
 * island: wide and flat on top, a point far below.
 */
export const frustum = (
  x: number, z: number, top: number, bottom: number, rTop: number, rBottom: number, name?: string,
  capped?: "above" | "below" | "both",
): Solid => ({ kind: "frustum", x, z, top, bottom, rTop, rBottom, name, capped });

/** The frustum's radius at height h (clamped to its ends). */
function radiusAt(s: Extract<Solid, { kind: "frustum" }>, h: number): number {
  const span = s.top - s.bottom;
  if (span <= 0) return s.rTop;
  const t = Math.min(1, Math.max(0, (h - s.bottom) / span));
  return s.rBottom + (s.rTop - s.rBottom) * t;
}

/**
 * Highest standable surface of a solid at (x, z), or -Infinity. Only the
 * walkable part counts: a sphere's cap up to 50 degrees, a frustum's top.
 * `rad` is the body's radius; a sphere is met by the body's rounded foot, so
 * the cap is the sphere grown by `rad` and dropped by `rad`.
 */
export function solidTop(s: Solid, x: number, z: number, rad: number): number {
  const dx = x - s.x, dz = z - s.z;
  const d2 = dx * dx + dz * dz;
  if (s.kind === "sphere") {
    const R = s.r + rad;
    if (d2 > R * R * CAP_STAND * CAP_STAND) return -Infinity;
    return s.y - rad + Math.sqrt(R * R - d2);
  }
  if (d2 > s.rTop * s.rTop) return -Infinity;
  return s.top;
}

/**
 * Does a standing body overlap the solid? Feet at (x, y, z), a vertical
 * capsule of radius `rad` up to y + h. `step` ignores the lowest part of the
 * body, the same allowance boxes give, so the edge of a cap you are walking
 * up is a slope and not a wall.
 */
export function solidOverlaps(s: Solid, x: number, y: number, z: number, rad: number, h: number, step = 0): boolean {
  const dx = x - s.x, dz = z - s.z;
  const d = Math.sqrt(dx * dx + dz * dz);
  const y0 = y + step;
  const y1 = y + h;
  if (s.kind === "sphere") {
    const lo = y0 + rad, hi = Math.max(lo, y1 - rad);
    const py = Math.min(hi, Math.max(lo, s.y));
    const dy = py - s.y;
    const R = s.r + rad;
    return d * d + dy * dy < R * R - 1e-6;
  }
  const a = Math.max(y0, s.bottom), b = Math.min(y1, s.top);
  if (a >= b) return false;
  const widest = Math.max(radiusAt(s, a), radiusAt(s, b));
  return d - rad < widest - 1e-6;
}

/** What `pushOut` did, so a caller can tell a landing from a scrape. */
export interface Push {
  /** Displacement applied to the feet. */
  dx: number;
  dy: number;
  dz: number;
  /** Unit normal of the face that was hit (points out of the solid). */
  nx: number;
  ny: number;
  nz: number;
}

/**
 * Put a body that is inside the solid back outside it, by the shortest way
 * out, and take the velocity it carried into the face away. `pos` and `vel`
 * are changed in place. Returns what was done, or null if it was clear.
 */
export function pushOutOfSolid(
  s: Solid,
  pos: { x: number; y: number; z: number },
  vel: { x: number; y: number; z: number } | null,
  rad: number,
  h: number,
): Push | null {
  if (!solidOverlaps(s, pos.x, pos.y, pos.z, rad, h)) return null;
  const dx = pos.x - s.x, dz = pos.z - s.z;
  const d = Math.sqrt(dx * dx + dz * dz);
  // Horizontal direction away from the axis (east if dead centre).
  const hx = d > 1e-6 ? dx / d : 1, hz = d > 1e-6 ? dz / d : 0;
  let mx = 0, my = 0, mz = 0, nx = 0, ny = 0, nz = 0;

  if (s.kind === "sphere") {
    const lo = pos.y + rad, hi = Math.max(lo, pos.y + h - rad);
    const py = Math.min(hi, Math.max(lo, s.y));
    let ox = dx, oy = py - s.y, oz = dz;
    let len = Math.sqrt(ox * ox + oy * oy + oz * oz);
    if (len < 1e-6) { ox = 0; oy = 1; oz = 0; len = 1; }
    nx = ox / len; ny = oy / len; nz = oz / len;
    const by = s.r + rad - len;
    mx = nx * by; my = ny * by; mz = nz * by;
  } else {
    const y0 = pos.y, y1 = pos.y + h;
    const a = Math.max(y0, s.bottom), b = Math.min(y1, s.top);
    const widest = Math.max(radiusAt(s, a), radiusAt(s, b));
    // Out through the side.
    const side = widest + rad - d;
    // Up onto the top.
    const noUp = s.capped === "above" || s.capped === "both";
    const noDown = s.capped === "below" || s.capped === "both";
    const up = noUp ? Infinity : s.top - y0;
    // Down under the slope: the head must end below the face at this radius.
    let face = s.bottom;
    const reach = Math.max(0, d - rad);
    if (s.rTop > s.rBottom && reach > s.rBottom) {
      face = s.bottom + ((s.top - s.bottom) * (reach - s.rBottom)) / (s.rTop - s.rBottom);
    }
    const down = noDown ? Infinity : s.rTop >= s.rBottom ? y1 - Math.min(face, s.top) : y1 - s.bottom;
    if (up <= side && up <= down) {
      my = up; ny = 1;
    } else if (down < side) {
      my = -down; ny = -1;
    } else {
      mx = hx * side; mz = hz * side; nx = hx; nz = hz;
    }
  }

  pos.x += mx; pos.y += my; pos.z += mz;
  if (vel) {
    const into = vel.x * nx + vel.y * ny + vel.z * nz;
    if (into < 0) {
      vel.x -= into * nx; vel.y -= into * ny; vel.z -= into * nz;
    }
  }
  return { dx: mx, dy: my, dz: mz, nx, ny, nz };
}

/**
 * Entry fraction of the segment a -> b into the solid grown by `pad`, in
 * [0, 1], or -1 if it misses or starts inside. For the chase camera.
 */
export function solidRayEnter(
  s: Solid,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  pad: number,
): number {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  if (s.kind === "sphere") {
    const R = s.r + pad;
    const ox = ax - s.x, oy = ay - s.y, oz = az - s.z;
    const c = ox * ox + oy * oy + oz * oz - R * R;
    if (c <= 0) return -1;
    const A = dx * dx + dy * dy + dz * dz;
    if (A < 1e-12) return -1;
    const B = 2 * (ox * dx + oy * dy + oz * dz);
    const disc = B * B - 4 * A * c;
    if (disc < 0) return -1;
    const t = (-B - Math.sqrt(disc)) / (2 * A);
    return t >= 0 && t <= 1 ? t : -1;
  }
  // A frustum is marched: it is only ever the camera under an island, and
  // twenty-four samples of a few metres each are plenty for that.
  const inside = (t: number) => {
    const x = ax + dx * t, y = ay + dy * t, z = az + dz * t;
    if (y < s.bottom - pad || y > s.top + pad) return false;
    return Math.hypot(x - s.x, z - s.z) < radiusAt(s, y) + pad;
  };
  if (inside(0)) return -1;
  const N = 24;
  for (let i = 1; i <= N; i++) {
    if (inside(i / N)) {
      // Bisect the last step for a clean edge.
      let lo = (i - 1) / N, hi = i / N;
      for (let k = 0; k < 6; k++) {
        const m = (lo + hi) / 2;
        if (inside(m)) hi = m; else lo = m;
      }
      return lo;
    }
  }
  return -1;
}

/** Rough horizontal reach of a solid, for a cheap reject. */
export function solidReach(s: Solid): number {
  return s.kind === "sphere" ? s.r : Math.max(s.rTop, s.rBottom);
}
