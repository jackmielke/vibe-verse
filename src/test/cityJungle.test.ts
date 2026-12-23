import { describe, expect, it } from "vitest";
import {
  BALCONY,
  BRIDGE,
  DOOR_X,
  GLASS_FOOT,
  OCULUS,
  R,
  RING,
  SPAWNS,
  SPECIES,
  SPUR,
  WALK,
  blockedLocal,
  bridgeHeight,
  ceilingLocal,
  glassGuard,
  groundAt,
  inReach,
  parseSave,
  speciesSpots,
  supportLocal,
  walkHeight,
  type V3,
} from "@/city/jungle/layout";
import { NO_FLY } from "@/city/airport/airspace";

/**
 * Walk a path the way City does: each step asks for support from just above
 * the last height, as a grounded walker does, and must never find none.
 */
function walk(pts: [number, number][], y0: number, step = 0.5, stride = 1) {
  let y = y0;
  const ys: number[] = [];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (step * stride)));
    for (let k = 1; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n;
      const s = supportLocal(x, z, y + 0.42);
      if (s === null) throw new Error(`no floor at ${x.toFixed(1)}, ${z.toFixed(1)} from y ${y.toFixed(2)}`);
      if (y - s > 1.2) throw new Error(`dropped ${(y - s).toFixed(2)} m at ${x.toFixed(1)}, ${z.toFixed(1)}`);
      y = s;
      ys.push(y);
    }
  }
  return ys;
}

describe("The Glass Jungle", () => {
  it("has a floor from the airport, over the bridge, through the door, to the pool", () => {
    const ys = walk([[BRIDGE.x1 + 0.2, 0], [BRIDGE.x0, 0], [BALCONY.x0, 0], [40, 0], [16, 0], [0, 0]], BRIDGE.y1);
    expect(ys[ys.length - 1]).toBeLessThan(0);
    expect(Math.abs(bridgeHeight(BRIDGE.x1)! - BRIDGE.y1)).toBeLessThan(0.01);
  });

  it("still has a floor when a slow frame takes a 3 m step up the bridge", () => {
    walk([[BRIDGE.x1, 0], [BRIDGE.x0, 0]], BRIDGE.y1, 3);
  });

  it("walks up the Canopy Walk, along the spur, and round the Falls Platform", () => {
    const pts: [number, number][] = [];
    for (let a = WALK.a0 + 0.01; a <= WALK.a2 - 0.05; a += 0.02) pts.push([Math.cos(a) * WALK.r, Math.sin(a) * WALK.r]);
    const ys = walk([[Math.cos(WALK.a0 - 0.3) * WALK.r, Math.sin(WALK.a0 - 0.3) * WALK.r], ...pts], groundAt(Math.cos(WALK.a0 - 0.3) * WALK.r, Math.sin(WALK.a0 - 0.3) * WALK.r)!);
    expect(ys[ys.length - 1]).toBeCloseTo(WALK.top, 3);
    const c = Math.cos(SPUR.a), s = Math.sin(SPUR.a);
    const spur = walk([[c * WALK.r, s * WALK.r], [c * (RING.r0 + 1.5), s * (RING.r0 + 1.5)]], WALK.top);
    expect(Math.min(...spur)).toBeCloseTo(WALK.top, 3);
    const ring: [number, number][] = [];
    const rr = (RING.r0 + RING.r1) / 2;
    for (let a = SPUR.a; a < SPUR.a + Math.PI * 2; a += 0.1) ring.push([Math.cos(a) * rr, Math.sin(a) * rr]);
    expect(Math.min(...walk(ring, WALK.top))).toBeCloseTo(WALK.top, 3);
  });

  it("keeps you on the walk: its rails stop a step off the side", () => {
    const a = (WALK.a0 + WALK.a1) / 2, h = walkHeight(a)!;
    expect(blockedLocal(Math.cos(a) * (WALK.r + WALK.half + 0.25), Math.sin(a) * (WALK.r + WALK.half + 0.25), h)).toBe(true);
    expect(blockedLocal(Math.cos(a) * (WALK.r - WALK.half - 0.25), Math.sin(a) * (WALK.r - WALK.half - 0.25), h)).toBe(true);
    expect(blockedLocal(Math.cos(a) * WALK.r, Math.sin(a) * WALK.r, h)).toBe(false);
    // And on the bridge.
    expect(blockedLocal((BRIDGE.x0 + BRIDGE.x1) / 2, BRIDGE.half + 0.25, bridgeHeight((BRIDGE.x0 + BRIDGE.x1) / 2)!)).toBe(true);
  });

  it("lets you walk under the high part of the walk but not into its low end", () => {
    const hi = WALK.a1 - 0.1, lo = WALK.a0 + 0.35;
    const g = groundAt(Math.cos(hi) * WALK.r, Math.sin(hi) * WALK.r)!;
    expect(supportLocal(Math.cos(hi) * WALK.r, Math.sin(hi) * WALK.r, g + 0.42)).toBeCloseTo(g, 3);
    expect(blockedLocal(Math.cos(hi) * WALK.r, Math.sin(hi) * WALK.r, g)).toBe(false);
    const h = walkHeight(lo)!;
    expect(h).toBeGreaterThan(0.5);
    expect(h).toBeLessThan(2);
    expect(blockedLocal(Math.cos(lo) * WALK.r, Math.sin(lo) * WALK.r, 0)).toBe(true);
  });

  it("has glass you cannot walk through, except at the door", () => {
    const a = 2.2;
    const x = Math.cos(a) * (GLASS_FOOT - 1.4), z = Math.sin(a) * (GLASS_FOOT - 1.4);
    // Up against the glass, at the berm.
    const g = groundAt(x, z)!;
    let blocked = false;
    for (let r = GLASS_FOOT - 6; r < GLASS_FOOT + 2; r += 0.25) blocked ||= blockedLocal(Math.cos(a) * r, Math.sin(a) * r, groundAt(Math.cos(a) * r, Math.sin(a) * r)!);
    expect(g).toBeGreaterThan(0);
    expect(blocked).toBe(true);
    for (let x2 = 40; x2 < BALCONY.x1; x2 += 0.25) expect(blockedLocal(x2, 0, 0)).toBe(false);
    expect(DOOR_X).toBeGreaterThan(GLASS_FOOT);
  });

  it("will not let you off the island's edge", () => {
    for (let a = 0.4; a < Math.PI * 2 - 0.4; a += 0.3) {
      let hit = false;
      for (let r = GLASS_FOOT + 1; r < 72; r += 0.2) {
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (blockedLocal(x, z, groundAt(x, z) ?? 0)) hit = true;
      }
      expect(hit).toBe(true);
    }
  });

  it("puts a jetpack back inside when it tries to fly through a pane", () => {
    const prev: V3 = [0, 30, 0];
    const fix = glassGuard([0, 13, R - 2], [0, 15, R + 6]);
    expect(fix).not.toBeNull();
    expect(Math.hypot(fix![0], fix![1] + 0.9 - 14, fix![2])).toBeLessThan(R);
    expect(glassGuard(prev, [0, 31, 10])).toBeNull();
    // Out through the Rain Well is allowed.
    expect(glassGuard([0, OCULUS.y - 3, 0], [0, OCULUS.y + 4, 0])).toBeNull();
    // And through the door.
    expect(glassGuard([DOOR_X - 3, 1, 0], [DOOR_X + 3, 1, 0])).toBeNull();
    // Coming in from outside, it stays out.
    const out = glassGuard([0, 13, R + 5], [0, 13, R - 8]);
    expect(Math.hypot(out![0], out![1] + 0.9 - 14, out![2])).toBeGreaterThan(R);
  });

  it("bumps your head on the glass, not through it", () => {
    const c = ceilingLocal(10, 10, 60, 80);
    expect(c).not.toBeNull();
    expect(c!).toBeLessThan(76);
  });

  it("has every animal somewhere you can reach and count it", () => {
    for (const t of [0, 47, 300, 1234]) {
      const spots = speciesSpots(t);
      for (const s of SPECIES) {
        const reachable = spots[s.id].some(([x, , z]) => {
          for (let dx = -s.reach + 1; dx <= s.reach - 1; dx += 1) {
            for (let dz = -s.reach + 1; dz <= s.reach - 1; dz += 1) {
              for (const yy of [0, WALK.top]) {
                const f = supportLocal(x + dx, z + dz, yy + 0.42);
                if (f === null || Math.abs(f - yy) > 3) continue;
                if (inReach([x + dx, f, z + dz], t).includes(s.id)) return true;
              }
            }
          }
          return false;
        });
        expect(reachable, `${s.id} at ${t}`).toBe(true);
      }
    }
  });

  it("spawns on a floor", () => {
    for (const s of Object.values(SPAWNS)) {
      const f = supportLocal(s.pos[0], s.pos[2], s.pos[1] + 0.42);
      expect(f).not.toBeNull();
      expect(Math.abs(f! - s.pos[1])).toBeLessThan(0.5);
    }
  });

  it("keeps Vibe Air out", () => {
    expect(NO_FLY.some((v) => v.name === "The Glass Jungle")).toBe(true);
  });

  it("reads a broken save as empty", () => {
    expect(parseSave("nope")).toEqual({ seen: [], paidAll: false });
    expect(parseSave(JSON.stringify({ seen: ["jaguar", "dragon", "jaguar"], paidAll: true }))).toEqual({ seen: ["jaguar"], paidAll: true });
  });
});
