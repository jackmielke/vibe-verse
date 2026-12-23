/**
 * The terrain query layer for Vibe Island's player.
 *
 * Three questions, asked every frame: what am I standing on, is this
 * spot solid, and did I just hit my head. They used to be closures
 * halfway down a 7,400-line component, sharing a mutable module variable
 * with the movement code four hundred lines below them — which is how
 * "am I on a cloud?" ended up being answered by an altitude band. The
 * band was correct when it was written. Then the Moon settled at y=175,
 * Moon II at 205 and Mars at 240, and three entire worlds started
 * trampolining the player on every single step, because nothing in the
 * type system or the tests said a surface's bounciness is a property of
 * the surface.
 *
 * Now it is. `supportAt` returns the surface it actually found, carrying
 * its own bounciness, and a world cannot become springy by drifting into
 * a magic range of altitudes.
 */
import type { WorldBox } from "@/components/city/cardboardIsland";
import { GRAVITY } from "@/lib/worldPhysics";
import { pushOutOfSolid, solidOverlaps, solidRayEnter, solidTop, type Push, type Solid } from "./solids";

/** What the player is standing on. */
export interface Surface {
  /** Absolute world Y of the surface top. */
  height: number;
  /**
   * Launch speed in m/s if this surface throws you back up, 0 if it is
   * ordinary ground. Only clouds set it.
   */
  bouncy: number;
}

/**
 * A solid with rooms in it: neither a box, nor a round body, nor one height
 * per column. Planet Blueprint's canyons, tunnel and rooms sit one above
 * another inside a ball. Every answer is null (or false, or 1) away from it.
 */
export interface HollowSolid {
  /** The highest floor at or below refY. */
  supportAt(x: number, z: number, refY: number): number | null;
  isBlocked(x: number, z: number, y: number): boolean;
  ceilingAt(x: number, z: number, prevY: number, y: number): number | null;
  /** How far along a -> b can be seen, 0 to 1. */
  sight(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number;
  /** Is this close enough that a body has to be moved in small steps? */
  near(x: number, y: number, z: number): boolean;
  /** Feet that sank a little way into a floor: the height to stand at, or null. */
  lift(x: number, y: number, z: number): number | null;
  /** Feet that landed with a shoulder in a wall: which way is out, or null. */
  wayOut?(x: number, y: number, z: number): [number, number] | null;
  /** A low wall here that a walker hops up on their own: its top, or null. */
  ledge?(x: number, z: number, y: number): number | null;
  /** The last word each frame: a body inside the stone goes back to open air. True if it was moved. */
  keep(pos: { x: number; y: number; z: number }): boolean;
}

/** Near a hollow solid a walker moves this far at a time, so a slow frame climbs like a fast one. */
const SMALL_STEP = 0.2;
/** The headings tried along a wall, either side of the way you are going, radians. */
const GLANCE = [0.2, -0.2, 0.45, -0.45, 0.7, -0.7, 0.95, -0.95, 1.2, -1.2, 1.4, -1.4];
/** How far ahead a walker looks for a low wall to hop up. */
const HOP_REACH = 0.95;

/** Several hollow solids as one: the highest floor, any wall, the nearest ceiling and the shortest sight. */
export function joinHollow(...list: HollowSolid[]): HollowSolid {
  return {
    supportAt(x, z, refY) {
      let best: number | null = null;
      for (const h of list) {
        const f = h.supportAt(x, z, refY);
        if (f !== null && (best === null || f > best)) best = f;
      }
      return best;
    },
    isBlocked: (x, z, y) => list.some((h) => h.isBlocked(x, z, y)),
    ceilingAt(x, z, prevY, y) {
      let best: number | null = null;
      for (const h of list) {
        const c = h.ceilingAt(x, z, prevY, y);
        if (c !== null && (best === null || c < best)) best = c;
      }
      return best;
    },
    sight(ax, ay, az, bx, by, bz) {
      let t = 1;
      for (const h of list) t = Math.min(t, h.sight(ax, ay, az, bx, by, bz));
      return t;
    },
    near: (x, y, z) => list.some((h) => h.near(x, y, z)),
    lift(x, y, z) {
      let best: number | null = null;
      for (const h of list) {
        const f = h.lift(x, y, z);
        if (f !== null && (best === null || f > best)) best = f;
      }
      return best;
    },
    wayOut(x, y, z) {
      for (const h of list) {
        const w = h.wayOut?.(x, y, z) ?? null;
        if (w) return w;
      }
      return null;
    },
    ledge(x, z, y) {
      for (const h of list) {
        const f = h.ledge?.(x, z, y) ?? null;
        if (f !== null) return f;
      }
      return null;
    },
    keep(pos) {
      let moved = false;
      for (const h of list) if (h.keep(pos)) moved = true;
      return moved;
    },
  };
}

export interface CollisionOptions {
  /**
   * Terrain that is computed rather than boxed — Powder Peak's snow.
   * Returns null away from that terrain. Treated as support even when it
   * sits slightly ABOVE the player, so walking uphill behaves like
   * stairs instead of running into an invisible wall.
   */
  analyticHeightAt?: (x: number, z: number) => number | null;
  /** Horizontal half-width of the player's body. */
  radius: number;
  /** Standing height, for head-bonk and blocked tests. */
  standHeight?: number;
  /**
   * Round bodies (the moons, Mars, the rock under floating islands), held
   * live by reference like `boxes`. See ./solids.ts.
   */
  solids?: Solid[];
  /** A computed solid with floors above floors (see `HollowSolid`). */
  hollow?: HollowSolid;
}

/**
 * The street plate at y=0 is real ground everywhere on the surface, and
 * it COMPETES with box tops rather than acting as a fallback — otherwise
 * any box with a sunken top (the Gremlin Mines floor at y=-300 once sat
 * directly under the plaza) silently wins and the player drops through
 * downtown. Below this line the plate disappears, so visitors to the
 * mines aren't snapped 300m up to the surface.
 */
const UNDERWORLD_Y = -50;

export class CollisionWorld {
  private readonly boxes: WorldBox[];
  private readonly analyticHeightAt: ((x: number, z: number) => number | null) | null;
  private readonly radius: number;
  private readonly standHeight: number;
  private readonly solids: Solid[];
  private readonly hollow: HollowSolid | null;
  /** Reused so the per-frame queries don't allocate. */
  private readonly scratch: Surface = { height: 0, bouncy: 0 };

  /** `boxes` is held live by reference — callers mutate it as worlds
   *  load and as clouds drift, and those edits must be visible here. */
  constructor(boxes: WorldBox[], opts: CollisionOptions) {
    this.boxes = boxes;
    this.analyticHeightAt = opts.analyticHeightAt ?? null;
    this.radius = opts.radius;
    this.standHeight = opts.standHeight ?? 1.7;
    this.solids = opts.solids ?? [];
    this.hollow = opts.hollow ?? null;
  }

  private overlapsXZ(b: WorldBox, x: number, z: number) {
    return (
      x >= b.minX - this.radius && x <= b.maxX + this.radius &&
      z >= b.minZ - this.radius && z <= b.maxZ + this.radius
    );
  }

  /**
   * The highest surface at or below `refY` under (x, z).
   *
   * Only surfaces at or below refY can hold you up, so a floating island
   * doesn't catch a pilot flying far beneath it.
   *
   * The returned object is REUSED between calls — read what you need
   * before calling again.
   */
  supportAt(x: number, z: number, refY: number, skip?: (b: WorldBox) => boolean): Surface {
    const out = this.scratch;
    let h = -Infinity;
    out.bouncy = 0;

    for (const b of this.boxes) {
      if (skip?.(b)) continue;
      if (b.height <= refY && b.height > h && this.overlapsXZ(b, x, z)) {
        h = b.height;
        out.bouncy = b.bouncy ?? 0;
      }
    }

    for (const s of this.solids) {
      const top = solidTop(s, x, z, this.radius);
      if (top <= refY && top > h) {
        h = top;
        out.bouncy = 0;
      }
    }

    const floor = this.hollow?.supportAt(x, z, refY) ?? null;
    if (floor !== null && floor > h) {
      h = floor;
      out.bouncy = 0;
    }

    const analytic = this.analyticHeightAt?.(x, z) ?? null;
    if (analytic !== null && analytic <= refY + 0.6 && analytic > h) {
      h = analytic;
      out.bouncy = 0;
    }

    if (refY >= UNDERWORLD_Y && h < 0) {
      h = 0;
      out.bouncy = 0;
    }

    out.height = h !== -Infinity ? h : refY < UNDERWORLD_Y ? refY - 9999 : 0;
    return out;
  }

  /** Convenience for callers that only want the height. */
  supportHeightAt(x: number, z: number, refY: number): number {
    return this.supportAt(x, z, refY).height;
  }

  /**
   * True when the body (feet at y, head at y+standHeight) is inside a column.
   * `skip` leaves some boxes out of the question: a jet flies through clouds
   * and lamp posts rather than exploding on them (Jack, Dec 7).
   */
  isBlocked(x: number, z: number, y: number, skip?: (b: WorldBox) => boolean): boolean {
    for (const b of this.boxes) {
      if (skip?.(b)) continue;
      // The 0.4 lets you step up onto a low ledge instead of being
      // stopped dead by it.
      if (y < b.height - 0.4 && y + this.standHeight > b.base && this.overlapsXZ(b, x, z)) {
        return true;
      }
    }
    for (const s of this.solids) {
      if (solidOverlaps(s, x, y, z, this.radius, this.standHeight, 0.4)) return true;
    }
    return this.hollow?.isBlocked(x, z, y) ?? false;
  }

  /**
   * Walk a body to (nx, nz), one axis at a time when it meets a wall, taking
   * away the speed it had into it. Near a hollow solid this goes in small
   * steps and lifts the feet over each stair, jumping or not: `isBlocked`
   * lets feet 0.4 m into a step, and a body in the air used to be left there,
   * under the floor, and fall out of the bottom of the planet.
   */
  slide(
    pos: { x: number; y: number; z: number },
    vel: { x: number; y: number; z: number },
    nx: number,
    nz: number,
    /** Which way the player is pushing. Speed says less: a wall has already eaten it. */
    want?: { x: number; z: number },
  ): void {
    const hollow = this.hollow?.near(pos.x, pos.y, pos.z) ? this.hollow : null;
    const out = hollow?.wayOut?.(pos.x, pos.y, pos.z);
    if (out) {
      pos.x += out[0] * 0.05;
      pos.z += out[1] * 0.05;
      nx += out[0] * 0.05;
      nz += out[1] * 0.05;
    }
    const n = hollow ? Math.max(1, Math.ceil(Math.hypot(nx - pos.x, nz - pos.z) / SMALL_STEP)) : 1;
    let dx = (nx - pos.x) / n, dz = (nz - pos.z) / n;
    if (hollow && want) this.hop(hollow, pos, vel, want.x, want.z);
    for (let i = 0; i < n; i++) {
      // The whole way in one step is exactly (nx, nz), with no rounding.
      const tx = n === 1 ? nx : pos.x + dx, tz = n === 1 ? nz : pos.z + dz;
      if (!this.isBlocked(tx, tz, pos.y)) {
        pos.x = tx;
        pos.z = tz;
      } else if (hollow && this.glance(pos, vel, dx, dz)) {
        // Along the wall, at whatever angle it stands.
      } else if (!this.isBlocked(tx, pos.z, pos.y)) {
        pos.x = tx;
        vel.z = 0;
        dz = 0;
      } else if (!this.isBlocked(pos.x, tz, pos.y)) {
        pos.z = tz;
        vel.x = 0;
        dx = 0;
      } else {
        vel.x = 0;
        vel.z = 0;
        return;
      }
      const up = hollow?.lift(pos.x, pos.y, pos.z) ?? null;
      if (up !== null) pos.y = up;
    }
  }

  /**
   * One step along a wall that is not square to the world. Planet Blueprint's
   * walls all curve, and sliding by axis alone stuck people to them: rub along
   * the garden side of the stairs and you stopped dead (Jack, Dec 23 2026).
   */
  private glance(pos: { x: number; y: number; z: number }, vel: { x: number; z: number }, dx: number, dz: number): boolean {
    for (const turn of GLANCE) {
      const c = Math.cos(turn), k = c * c, m = c * Math.sin(turn);
      // The part of the step that lies along that heading.
      const gx = dx * k - dz * m, gz = dx * m + dz * k;
      if (this.isBlocked(pos.x + gx, pos.z + gz, pos.y)) continue;
      pos.x += gx;
      pos.z += gz;
      const vx = vel.x * k - vel.z * m;
      vel.z = vel.x * m + vel.z * k;
      vel.x = vx;
      return true;
    }
    return false;
  }

  /**
   * Walking straight at a low wall hops you up it, so a terraced garden is not
   * a flight of dead ends. Only when it is squarely ahead (there and 25 degrees to
   * one side), so brushing along one never throws you onto it.
   */
  private hop(
    hollow: HollowSolid,
    pos: { x: number; y: number; z: number },
    vel: { y: number },
    dx: number,
    dz: number,
  ): void {
    const go = Math.hypot(dx, dz);
    if (!hollow.ledge || vel.y > 0 || go < 0.2 || !this.isBlocked(pos.x + (dx / go) * 0.2, pos.z + (dz / go) * 0.2, pos.y)) return;
    const floor = hollow.supportAt(pos.x, pos.z, pos.y + 0.1);
    if (floor === null || pos.y - floor > 0.06) return;
    let top = 0, hits = 0;
    for (const turn of [0, 0.44, -0.44]) {
      const c = Math.cos(turn), s = Math.sin(turn);
      let best = -Infinity;
      // The highest one in reach: some shelves are too narrow to stand on.
      for (let r = 0.2; r <= HOP_REACH; r += 0.15) {
        const f = hollow.ledge(pos.x + ((dx * c - dz * s) / go) * r, pos.z + ((dx * s + dz * c) / go) * r, pos.y);
        if (f !== null) best = Math.max(best, f);
      }
      if (turn === 0) top = best;
      if (best > -Infinity) hits++;
    }
    // Straight ahead and to one side at least: the other may be a corner.
    if (top === -Infinity || hits < 2) return;
    vel.y = Math.sqrt(2 * GRAVITY * (top - pos.y + 0.3));
  }

  /** The last word each frame on a hollow solid (see `HollowSolid.keep`). */
  keep(pos: { x: number; y: number; z: number }): boolean {
    return this.hollow?.keep(pos) ?? false;
  }

  /**
   * Put a body that ended up inside a round solid back on its nearest face,
   * and take away the velocity it carried into it. Boxes never need this
   * (isBlocked, supportAt and ceilingAt keep you out of them axis by axis),
   * but a sphere's side is neither a wall nor a floor. Feet at `pos`;
   * both arguments are changed in place. Returns the last push, or null.
   */
  pushOut(
    pos: { x: number; y: number; z: number },
    vel: { x: number; y: number; z: number } | null,
  ): Push | null {
    let last: Push | null = null;
    for (const s of this.solids) {
      const p = pushOutOfSolid(s, pos, vel, this.radius, this.standHeight);
      if (p) last = p;
    }
    return last;
  }

  /** The live list of round solids, for debug hooks. */
  solidList(): readonly Solid[] {
    return this.solids;
  }

  /**
   * How far along the segment a -> b the camera may go before it touches a
   * box, as a fraction in [0, 1] (1 = clear the whole way).
   *
   * This is the third-person camera's wall check. The rooms in Vibe City are
   * built from single-sided walls, so a chase camera that drifts through one
   * is not looking at a wall, it is looking at the street outside (or at
   * nothing). Every interior wall and ceiling here is already a collision
   * box, so the camera asks the same boxes the player does.
   *
   * Boxes are grown by `pad` so the near plane never pokes through a wall.
   * A box whose padded shell already contains `a` (the player has their back
   * against a wall) is tested without the pad, otherwise the camera would be
   * stopped at the start of every ray. A box that contains `a` outright is
   * not a wall between you and the camera, so it is ignored.
   */
  segmentFraction(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    pad = 0.25,
  ): number {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const loX = Math.min(ax, bx), hiX = Math.max(ax, bx);
    const loY = Math.min(ay, by), hiY = Math.max(ay, by);
    const loZ = Math.min(az, bz), hiZ = Math.max(az, bz);
    let best = 1;
    for (const b of this.boxes) {
      // Cheap reject on the padded bounds of the whole segment.
      if (b.maxX + pad < loX || b.minX - pad > hiX) continue;
      if (b.maxZ + pad < loZ || b.minZ - pad > hiZ) continue;
      if (b.height + pad < loY || b.base - pad > hiY) continue;
      let p = pad;
      if (
        ax > b.minX - p && ax < b.maxX + p && az > b.minZ - p && az < b.maxZ + p &&
        ay > b.base - p && ay < b.height + p
      ) {
        if (ax > b.minX && ax < b.maxX && az > b.minZ && az < b.maxZ && ay > b.base && ay < b.height) continue;
        p = 0;
      }
      const t = slabEnter(ax, dx, b.minX - p, b.maxX + p, ay, dy, b.base - p, b.height + p, az, dz, b.minZ - p, b.maxZ + p);
      if (t >= 0 && t < best) best = t;
    }
    for (const s of this.solids) {
      const t = solidRayEnter(s, ax, ay, az, bx, by, bz, pad);
      if (t >= 0 && t < best) best = t;
    }
    if (this.hollow) best = Math.min(best, this.hollow.sight(ax, ay, az, bx, by, bz));
    return best;
  }

  /**
   * Rising into the underside of a floating world. Returns the Y the
   * player should be clamped to, or null if the head is clear.
   */
  ceilingAt(x: number, z: number, prevY: number, y: number): number | null {
    const head = this.standHeight + 0.1; // matches the old inline 1.8
    for (const b of this.boxes) {
      if (prevY + head <= b.base && y + head > b.base && this.overlapsXZ(b, x, z)) {
        return b.base - head;
      }
    }
    return this.hollow?.ceilingAt(x, z, prevY, y) ?? null;
  }
}

/**
 * Entry fraction of the ray a + t*d (t in [0, 1]) into an axis-aligned box,
 * or -1 if it misses or starts inside. Unrolled so the per-frame loop over
 * every box allocates nothing.
 */
function slabEnter(
  ax: number, dx: number, x0: number, x1: number,
  ay: number, dy: number, y0: number, y1: number,
  az: number, dz: number, z0: number, z1: number,
): number {
  if (ax > x0 && ax < x1 && ay > y0 && ay < y1 && az > z0 && az < z1) return -1;
  let tmin = 0, tmax = 1;
  let t0: number, t1: number, s: number;
  if (Math.abs(dx) < 1e-9) {
    if (ax <= x0 || ax >= x1) return -1;
  } else {
    t0 = (x0 - ax) / dx; t1 = (x1 - ax) / dx;
    if (t0 > t1) { s = t0; t0 = t1; t1 = s; }
    if (t0 > tmin) tmin = t0;
    if (t1 < tmax) tmax = t1;
    if (tmin > tmax) return -1;
  }
  if (Math.abs(dy) < 1e-9) {
    if (ay <= y0 || ay >= y1) return -1;
  } else {
    t0 = (y0 - ay) / dy; t1 = (y1 - ay) / dy;
    if (t0 > t1) { s = t0; t0 = t1; t1 = s; }
    if (t0 > tmin) tmin = t0;
    if (t1 < tmax) tmax = t1;
    if (tmin > tmax) return -1;
  }
  if (Math.abs(dz) < 1e-9) {
    if (az <= z0 || az >= z1) return -1;
  } else {
    t0 = (z0 - az) / dz; t1 = (z1 - az) / dz;
    if (t0 > t1) { s = t0; t0 = t1; t1 = s; }
    if (t0 > tmin) tmin = t0;
    if (t1 < tmax) tmax = t1;
    if (tmin > tmax) return -1;
  }
  return tmin;
}
