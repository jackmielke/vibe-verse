import { describe, expect, it } from "vitest";
import { CollisionWorld } from "@/city/player/collision";
import { PLAYER_RADIUS } from "@/lib/worldPhysics";
import { SEA_ISLANDS, bedHeight } from "@/city/ocean";
import {
  BRIDGE,
  HALF_B,
  HALF_L,
  INSIDE,
  ROOMS,
  roomAt,
  roomCentre,
  JETTY,
  LOUNGE,
  MAIN,
  PLATFORM,
  RISE,
  SHIP,
  SPOTS,
  STAIRS,
  SUN,
  TENDER_T,
  TERRACES,
  shipBoxes,
  tenderAt,
  wx,
  wz,
} from "@/city/cruise/layout";

/**
 * Walk like the city's frame loop does: a short move only if the body is not
 * blocked at the new spot, then stand on the highest surface within a step
 * of the feet, or fall onto whatever is under them.
 */
function walker(start: [number, number, number], ground: number | null = null) {
  const world = new CollisionWorld(shipBoxes(), { radius: PLAYER_RADIUS, analyticHeightAt: () => ground });
  const p = { x: start[0], y: start[1], z: start[2] };
  let maxDrop = 0;
  const goTo = (x: number, z: number) => {
    for (let i = 0; i < 4000; i++) {
      const dx = x - p.x;
      const dz = z - p.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.05) return true;
      const s = Math.min(0.08, d);
      const nx = p.x + (dx / d) * s;
      const nz = p.z + (dz / d) * s;
      if (world.isBlocked(nx, nz, p.y)) return false;
      p.x = nx;
      p.z = nz;
      const h = world.supportAt(p.x, p.z, p.y + 0.42).height;
      maxDrop = Math.max(maxDrop, p.y - h);
      p.y = h;
    }
    return false;
  };
  return { p, goTo, drop: () => maxDrop };
}

describe("The World", () => {
  it("stays clear of the city's islands and in deep water", () => {
    for (const i of SEA_ISLANDS) {
      const qx = Math.max(Math.abs(SHIP.x - i.x) - i.hx, 0);
      const qz = Math.max(Math.abs(SHIP.z - i.z) - i.hz, 0);
      // The far end of the hull to the island's shore.
      expect(Math.hypot(qx, qz) - i.r - HALF_L, i.name).toBeGreaterThan(10);
    }
    for (const lx of [-HALF_L, 0, HALF_L]) for (const lz of [-HALF_B, HALF_B]) expect(bedHeight(wx(lx), wz(lz))).toBeLessThan(-7);
  });

  it("climbs from the tender platform to the bridge wing without a step over RISE", () => {
    const w = walker([wx(PLATFORM.x0 + 2), PLATFORM.top, wz(0)]);
    // Up the Grand Stair to the main deck.
    expect(w.goTo(wx(-86.5), wz(0))).toBe(true);
    expect(w.p.y).toBeCloseTo(MAIN, 3);
    // Up the six open stairs, terrace by terrace.
    for (const s of STAIRS) {
      const mid = (s.x0 + s.x1) / 2;
      expect(w.goTo(wx(mid), wz(s.z0 - s.dir * 0.6)), `to stair ${s.k}`).toBe(true);
      expect(w.p.y, `foot of stair ${s.k}`).toBeCloseTo(s.from, 3);
      const top = s.z0 + s.dir * (s.steps * s.run + s.landing * 0.55);
      expect(w.goTo(wx(mid), wz(top)), `up stair ${s.k}`).toBe(true);
      expect(w.p.y, `landing of stair ${s.k}`).toBeCloseTo(s.to, 3);
      expect(w.goTo(wx(s.x1 + 1.6), wz(top)), `off stair ${s.k}`).toBe(true);
      expect(w.p.y, `level ${s.k}`).toBeCloseTo(s.to, 3);
    }
    expect(w.p.y).toBeCloseTo(SUN, 3);
    // Round the pool, down the side of the lounge between its hedge and the rail, past its door and into the bridge.
    expect(w.goTo(wx(-30), w.p.z)).toBe(true);
    expect(w.goTo(wx(LOUNGE.x + LOUNGE.roof.x0 - 2), wz(-9))).toBe(true);
    expect(w.goTo(wx(LOUNGE.x + LOUNGE.x1 + 2), wz(-9))).toBe(true);
    expect(w.goTo(wx(LOUNGE.x + LOUNGE.x1 + 1.2), wz(-3.72))).toBe(true);
    // The door is opened, not walked through: out here the room is solid.
    expect(w.goTo(wx(LOUNGE.x), wz(-3.72))).toBe(false);
    expect(w.goTo(wx(LOUNGE.x + 9.5), wz(0))).toBe(true);
    expect(w.goTo(wx(BRIDGE.x0 + 3), wz(0))).toBe(true);
    expect(w.goTo(wx(65), wz(HALF_B - 1))).toBe(true);
    expect(w.p.y).toBeCloseTo(SUN, 3);
    expect(w.drop()).toBeLessThan(0.05);
  });

  it("every stair rises less than RISE a step", () => {
    for (const s of STAIRS) expect((s.to - s.from) / s.steps).toBeLessThanOrEqual(RISE);
    expect((MAIN - PLATFORM.top) / 36).toBeLessThanOrEqual(RISE);
  });

  it("rails keep you on the sun deck and the terraces", () => {
    const w = walker([wx(0), SUN, wz(8)]);
    expect(w.goTo(wx(0), wz(HALF_B + 4))).toBe(false);
    expect(w.p.y).toBeCloseTo(SUN, 3);
    const t = TERRACES[2];
    const v = walker([wx(t.x0 + 4), t.top, wz(-2)]);
    expect(v.goTo(wx(t.x0 - 4), wz(-2))).toBe(false);
    expect(v.p.y).toBeCloseTo(t.top, 3);
  });

  it("walks out the jetty from the promenade", () => {
    // The promenade is analytic in the city (0.8 at the plate's edge).
    const w = walker([JETTY.x, 0.8, JETTY.z0 - 2], 0.8);
    expect(w.goTo(JETTY.x, JETTY.z1 - 3)).toBe(true);
    expect(w.p.y).toBeCloseTo(JETTY.top, 3);
  });

  it("walks in off the promenade, through every room inside, and out the other side", () => {
    // In at the Galley's starboard door, down the middle, out of the Spa to port.
    const promenade = (INSIDE.hz + HALF_B) / 2 + 0.6;
    const w = walker([wx(roomCentre(ROOMS[0])), MAIN, wz(promenade)]);
    for (const r of ROOMS) {
      const c = roomCentre(r);
      expect(w.goTo(wx(c), wz(promenade)), `along to ${r.id}'s door`).toBe(true);
      expect(w.goTo(wx(c), wz(0)), `in to ${r.id}`).toBe(true);
      expect(roomAt(w.p.x, w.p.z, w.p.y)?.id).toBe(r.id);
      // Out the other door and back in, so both doors are open.
      expect(w.goTo(wx(c), wz(-promenade)), `out of ${r.id} to port`).toBe(true);
      expect(w.goTo(wx(c), wz(0)), `back in to ${r.id}`).toBe(true);
      // And room to room down the centre line.
      expect(w.goTo(wx(r.x1 - 0.8), wz(0)), `through ${r.id}`).toBe(true);
      expect(w.goTo(wx(c), wz(0))).toBe(true);
      expect(w.goTo(wx(c), wz(promenade)), `back out of ${r.id}`).toBe(true);
    }
    expect(w.p.y).toBeCloseTo(MAIN, 3);
    expect(w.drop()).toBeLessThan(0.05);
    // A wall between rooms is a wall.
    const v = walker([wx(-32), MAIN, wz(6)]);
    expect(v.goTo(wx(-28), wz(6))).toBe(false);
  });

  it("puts every E spot on a floor", () => {
    const world = new CollisionWorld(shipBoxes(), { radius: 0.01, analyticHeightAt: () => null });
    for (const s of SPOTS) expect(world.supportAt(s.x, s.z, s.y + 0.3).height, s.id).toBeCloseTo(s.y, 1);
  });

  it("rides the tender both ways without touching the hull", () => {
    const a = tenderAt(0, true);
    const b = tenderAt(TENDER_T, true);
    expect(b.done).toBe(true);
    expect(Math.hypot(a.x - JETTY.x, a.z - JETTY.z1)).toBeLessThan(12);
    expect(Math.abs(b.x - wx(PLATFORM.x0))).toBeLessThan(6);
    for (let t = 0; t <= TENDER_T; t += 0.5) {
      const p = tenderAt(t, true);
      // Never through the hull.
      const lx = p.x - SHIP.x;
      const lz = p.z - SHIP.z;
      expect(!(Math.abs(lx) < HALF_L && Math.abs(lz) < HALF_B)).toBe(true);
    }
  });
});
