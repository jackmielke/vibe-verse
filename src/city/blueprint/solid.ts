/**
 * Planet Blueprint's floors, walls and roofs, as the city's collision asks for
 * them (`HollowSolid`), in world coordinates.
 *
 * Nobody may ever fall through it (Jack, Dec 22 2026, who did, on the stairs).
 * Two rules hold that, whatever the frame rate: `lift` puts feet that sank
 * into a step back on top of it before gravity is asked, and `keep` ends every
 * frame by checking the body is in open air, and puts it back where it last
 * was if it is not.
 */
import type { HollowSolid } from "@/city/player/collision";
import { CENTER, DOCK_SPOT, R, airAt, blockedAt, ceilingAt, ledgeAt, sightLine, supportAt, wayOut, type V3 } from "./layout";

export interface Prop {
  x: number;
  y: number;
  z: number;
  r: number;
  h: number;
}

/** The most a walker is lifted out of a step. A little over what `blockedAt` lets them walk into. */
const STEP = 0.6;
/** Further than this from the last good spot is a teleport, not a fall. */
const JUMPED = 8;
const EPS = 0.01;

export function blueprintSolid(props: readonly Prop[]): HollowSolid {
  const [cx, cy, cz] = CENTER;
  const over = (x: number, z: number) => (x - cx) ** 2 + (z - cz) ** 2 < (R + 2) ** 2;
  let safe: V3 | null = null;

  /** Are these feet (planet coordinates) in open air, or standing on a floor? */
  const open = (x: number, y: number, z: number) => x * x + y * y + z * z >= R * R || airAt(x, z).some(([a, b]) => y >= a - EPS && y < b);
  /** The lowest floor at or over y with room to stand on it. */
  const floorOver = (x: number, y: number, z: number): number | null => {
    for (const [a, b] of airAt(x, z)) if (a >= y - EPS && b - a > 1.7) return a;
    return null;
  };
  const lift = (x: number, y: number, z: number): number | null => {
    if (!over(x, z)) return null;
    const lx = x - cx, lz = z - cz;
    let ly = y - cy;
    if (!open(lx, ly, lz)) {
      const f = floorOver(lx, ly, lz);
      if (f !== null && f - ly <= STEP) ly = f;
    }
    for (const q of props) {
      const top = q.y + q.h;
      if (ly < top && ly >= top - STEP && Math.hypot(lx - q.x, lz - q.z) < q.r + 0.3) ly = top;
    }
    return ly + cy > y ? ly + cy : null;
  };

  return {
    near: (x, y, z) => (x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2 < (R + 4) ** 2,
    lift,
    wayOut: (x, y, z) => (over(x, z) ? wayOut(x - cx, z - cz, y - cy) : null),
    ledge(x, z, y) {
      const f = over(x, z) ? ledgeAt(x - cx, z - cz, y - cy) : null;
      return f === null ? null : f + cy;
    },
    keep(pos) {
      const l: V3 = [pos.x - cx, pos.y - cy, pos.z - cz];
      if (open(...l)) {
        safe = l;
        return false;
      }
      const up = lift(pos.x, pos.y, pos.z);
      if (up !== null && open(l[0], up - cy, l[2])) {
        pos.y = up;
      } else {
        if (!safe || Math.hypot(l[0] - safe[0], l[1] - safe[1], l[2] - safe[2]) > JUMPED) {
          // Put down inside the stone by something that was not walking.
          const f = floorOver(...l);
          safe = f !== null && f < R ? [l[0], f, l[2]] : [...DOCK_SPOT];
        }
        pos.x = safe[0] + cx;
        pos.y = safe[1] + cy;
        pos.z = safe[2] + cz;
      }
      safe = [pos.x - cx, pos.y - cy, pos.z - cz];
      return true;
    },
    supportAt(x, z, ref) {
      if (!over(x, z)) return null;
      const lx = x - cx, lz = z - cz, ly = ref - cy;
      let y = supportAt(lx, lz, ly);
      for (const q of props) if (q.y + q.h <= ly && (y === null || q.y + q.h > y) && Math.hypot(lx - q.x, lz - q.z) < q.r + 0.3) y = q.y + q.h;
      return y === null ? null : y + cy;
    },
    isBlocked(x, z, y) {
      if (!over(x, z)) return false;
      const lx = x - cx, lz = z - cz, ly = y - cy;
      for (const q of props) if (ly < q.y + q.h - 0.4 && ly + 1.7 > q.y && Math.hypot(lx - q.x, lz - q.z) < q.r + 0.45) return true;
      return blockedAt(lx, lz, ly);
    },
    ceilingAt(x, z, y0, y) {
      if (!over(x, z)) return null;
      const c = ceilingAt(x - cx, z - cz, y0 - cy, y - cy);
      return c === null ? null : c + cy;
    },
    sight(ax, ay, az, bx, by, bz) {
      if (!over(ax, az) && !over(bx, bz)) return 1;
      return sightLine([ax - cx, ay - cy, az - cz], [bx - cx, by - cy, bz - cz]);
    },
  };
}
