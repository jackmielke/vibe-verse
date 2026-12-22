/**
 * The bug these exist to prevent: for a long time "am I standing on a
 * cloud?" was answered by asking whether the surface sat between y=140
 * and y=260. That was true when it was written, and then the Moon
 * settled at 175, Moon II at 205 and Mars at 240, and every step on
 * three entire worlds launched the player 16 m/s into the sky.
 *
 * So the first block below walks a box up through every altitude the
 * world uses and asserts it is still just ground. If someone ever
 * reintroduces a height-based special case, that is the test that goes
 * red.
 */
import { describe, it, expect } from "vitest";
import { CollisionWorld } from "./collision";
import type { WorldBox } from "@/components/city/cardboardIsland";

const box = (b: Partial<WorldBox> & { height: number }): WorldBox => ({
  minX: -10, maxX: 10, minZ: -10, maxZ: 10,
  base: b.height - 5,
  ...b,
});

const world = (boxes: WorldBox[], analyticHeightAt?: (x: number, z: number) => number | null) =>
  new CollisionWorld(boxes, { radius: 0.4, analyticHeightAt });

describe("bounciness is a property of the surface, not its altitude", () => {
  // Every altitude a real world in this game sits at, plus the range
  // that used to be hard-coded as "cloud".
  const ALTITUDES = [0, 55, 85, 115, 120, 139, 140, 150, 175, 205, 240, 259, 260, 300];

  it.each(ALTITUDES)("an untagged surface at y=%i is solid ground", (y) => {
    const w = world([box({ height: y })]);
    expect(w.supportAt(0, 0, y + 5).bouncy).toBe(0);
  });

  it("reports the launch speed the cloud itself carries", () => {
    const w = world([box({ height: 175, bouncy: 16 })]);
    expect(w.supportAt(0, 0, 200)).toMatchObject({ height: 175, bouncy: 16 });
  });

  it("keeps the Cloud Kingdom's stronger launch distinct from a puff's", () => {
    const puff = world([box({ height: 200, bouncy: 16 })]);
    const kingdom = world([box({ height: 250, bouncy: 30 })]);
    expect(puff.supportAt(0, 0, 260).bouncy).toBe(16);
    expect(kingdom.supportAt(0, 0, 260).bouncy).toBe(30);
  });

  it("does not leak bounciness from a taller cloud onto the ground below it", () => {
    // Landing on the plaza while a bouncy cloud drifts overhead.
    const w = world([box({ height: 0 }), box({ height: 200, bouncy: 16 })]);
    expect(w.supportAt(0, 0, 1)).toMatchObject({ height: 0, bouncy: 0 });
  });

  it("clears bounciness left over from a previous query", () => {
    const w = world([box({ height: 200, bouncy: 16 }), box({ minX: 100, maxX: 120, height: 240 })]);
    expect(w.supportAt(0, 0, 210).bouncy).toBe(16);
    expect(w.supportAt(110, 0, 250).bouncy).toBe(0);
  });
});

describe("support selection", () => {
  it("ignores surfaces above the player, so a floating island can be flown under", () => {
    const w = world([box({ height: 120 })]);
    expect(w.supportHeightAt(0, 0, 40)).toBe(0); // street, not the island
  });

  it("picks the highest surface at or below the player", () => {
    const w = world([box({ height: 10 }), box({ height: 40 }), box({ height: 90 })]);
    expect(w.supportHeightAt(0, 0, 50)).toBe(40);
  });

  it("lets the street plate beat a box with a sunken top", () => {
    // The Gremlin Mines floor once sat directly under the plaza and the
    // player dropped 300m through downtown.
    const w = world([box({ height: -300, base: -400 })]);
    expect(w.supportHeightAt(0, 0, 2)).toBe(0);
  });

  it("drops the implicit street plate below the underworld line", () => {
    const w = world([]);
    expect(w.supportHeightAt(0, 0, -200)).toBeLessThan(-200);
  });

  it("treats analytic terrain slightly above the player as a step up", () => {
    // Walking uphill on Powder Peak should behave like stairs.
    const w = world([], () => 10.5);
    expect(w.supportHeightAt(0, 0, 10)).toBe(10.5);
  });

  it("does not treat analytic terrain far above the player as support", () => {
    const w = world([], () => 40);
    expect(w.supportHeightAt(0, 0, 10)).toBe(0);
  });

  it("never reports analytic snow as bouncy", () => {
    const w = world([box({ height: 200, bouncy: 16 })], () => 210);
    expect(w.supportAt(0, 0, 220).bouncy).toBe(0);
  });

  it("respects the player's radius at a box edge", () => {
    const w = world([box({ minX: -10, maxX: 10, height: 20 })]);
    expect(w.supportHeightAt(10.3, 0, 30)).toBe(20);  // toes still on
    expect(w.supportHeightAt(10.5, 0, 30)).toBe(0);   // stepped off
  });
});

describe("blocking and ceilings", () => {
  it("blocks a body inside a column", () => {
    const w = world([box({ height: 20, base: 0 })]);
    expect(w.isBlocked(0, 0, 5)).toBe(true);
  });

  it("does not block standing on top of that column", () => {
    const w = world([box({ height: 20, base: 0 })]);
    expect(w.isBlocked(0, 0, 20)).toBe(false);
  });

  it("lets the player step up onto a low ledge rather than walling them off", () => {
    const w = world([box({ height: 0.3, base: 0 })]);
    expect(w.isBlocked(0, 0, 0)).toBe(false);
  });

  it("catches a head rising into the underside of a floating world", () => {
    const w = world([box({ height: 130, base: 120 })]);
    expect(w.ceilingAt(0, 0, 110, 119)).toBeCloseTo(120 - 1.8);
  });

  it("leaves a clear head alone", () => {
    const w = world([box({ height: 130, base: 120 })]);
    expect(w.ceilingAt(0, 0, 100, 105)).toBeNull();
  });

  it("sees boxes that move after construction, as drifting clouds do", () => {
    const drifting = box({ height: 200, bouncy: 16 });
    const boxes = [drifting];
    const w = world(boxes);
    expect(w.supportAt(0, 0, 210).height).toBe(200);
    drifting.height = 205;
    drifting.minX = 40; drifting.maxX = 60;
    expect(w.supportAt(0, 0, 210).height).toBe(0);   // drifted away
    expect(w.supportAt(50, 0, 210).height).toBe(205); // and arrived here
  });
});

describe("segmentFraction (the chase camera's wall check)", () => {
  // A room 10 x 10 with a wall on the east side (x 5..5.3) and a ceiling.
  const wall: WorldBox = { minX: 5, maxX: 5.3, minZ: -5, maxZ: 5, base: 0, height: 6 };
  const ceiling: WorldBox = { minX: -5, maxX: 5.3, minZ: -5, maxZ: 5, base: 6, height: 6.4 };
  const w = new CollisionWorld([wall, ceiling], { radius: 0.4 });

  it("stops a camera that would go through a wall, short of the wall", () => {
    const t = w.segmentFraction(0, 1.5, 0, 10, 1.5, 0);
    // Enters the padded wall at x = 4.75.
    expect(t).toBeCloseTo(0.475, 3);
  });

  it("stops a camera that would rise through the ceiling", () => {
    const t = w.segmentFraction(0, 1.5, 0, 0, 11.5, 0);
    expect(t).toBeCloseTo((5.75 - 1.5) / 10, 3);
  });

  it("leaves a clear shot alone", () => {
    expect(w.segmentFraction(0, 1.5, 0, -4, 3, 0)).toBe(1);
  });

  it("still stops at the wall when the player has their back to it", () => {
    // Head 0.1 m from the wall: inside the padded shell, so the bare wall counts.
    const t = w.segmentFraction(4.9, 1.5, 0, 9.9, 1.5, 0);
    expect(t).toBeCloseTo(0.02, 3);
  });

  it("ignores a box the head is inside", () => {
    const inside = new CollisionWorld([{ minX: -1, maxX: 1, minZ: -1, maxZ: 1, base: 0, height: 3 }], { radius: 0.4 });
    expect(inside.segmentFraction(0, 1.5, 0, 5, 1.5, 0)).toBe(1);
  });
});

describe("skip predicate", () => {
  it("lets a caller fly through boxes it skips (a jet through a cloud)", () => {
    const w = world([box({ height: 200, base: 180, bouncy: 16 })]);
    expect(w.isBlocked(0, 0, 190)).toBe(true);
    expect(w.isBlocked(0, 0, 190, (b) => !!b.bouncy)).toBe(false);
    expect(w.supportAt(0, 0, 210, (b) => !!b.bouncy).height).toBe(0);
  });
});

/**
 * Round solids (Jack, Dec 22 2026: "I'm able to fly through the moon").
 * The Moon was a square pad on a sphere; everything but the pad was air.
 */
import { frustum } from "./solids";

describe("round solids: you cannot fly through the moon", () => {
  // The Moon as it sits in Vibe City: pad at 175, a 38 m body under it.
  const moon = { kind: "sphere" as const, x: 360, y: 175 - 40.5, z: -200, r: 37.7, name: "moon" };
  const solidWorld = () => new CollisionWorld([], { radius: 0.4, solids: [moon] });

  it("blocks a jetpack flying level into the side", () => {
    const w = solidWorld();
    // Level with the centre, approaching from the west.
    expect(w.isBlocked(360 - 60, -200, 134.5)).toBe(false);
    expect(w.isBlocked(360 - 37, -200, 134.5)).toBe(true);
    expect(w.isBlocked(360, -200, 134.5)).toBe(true);
  });

  it("blocks the underside and the top, not just the middle", () => {
    const w = solidWorld();
    expect(w.isBlocked(360, -200, 134.5 - 37)).toBe(true);
    expect(w.isBlocked(360 + 20, -200, 160)).toBe(true);
  });

  it("lets you stand on the cap away from the pad", () => {
    const w = solidWorld();
    const x = 360 + 20;
    const s = w.supportAt(x, -200, 200).height;
    expect(s).toBeGreaterThan(160);
    expect(s).toBeLessThan(175);
    // Standing there is not being inside it, and a step uphill is allowed.
    expect(w.isBlocked(x, -200, s)).toBe(false);
    expect(w.isBlocked(x - 0.3, -200, s)).toBe(false);
  });

  it("does not hold you up from below or on the steep side", () => {
    const w = solidWorld();
    // Under the moon, the moon is not a floor.
    expect(w.supportAt(360, -200, 90).height).toBe(0);
    // Past 50 degrees the side is too steep to stand on.
    expect(w.supportAt(360 + 36, -200, 200).height).toBe(0);
  });

  it("pushes a body that got inside back out and stops it going further in", () => {
    const w = solidWorld();
    // Diving into the side, two metres deep.
    const pos = { x: 360 - 36, y: 134.5, z: -200 };
    const vel = { x: 40, y: -5, z: 0 };
    const p = w.pushOut(pos, vel);
    expect(p).not.toBeNull();
    expect(w.pushOut({ ...pos }, null)).toBeNull();
    // Nothing left of the dive into the face.
    expect(vel.x * p!.nx + vel.y * p!.ny + vel.z * p!.nz).toBeGreaterThanOrEqual(-1e-9);
    expect(pos.x).toBeLessThan(360 - 37.7);
    // A climb into the underside comes back down, with the climb taken away.
    const under = { x: 360 + 5, y: 134.5 - 39, z: -200 };
    const up = { x: 0, y: 30, z: 0 };
    const q = w.pushOut(under, up)!;
    expect(q.ny).toBeLessThan(-0.9);
    expect(up.x * q.nx + up.y * q.ny + up.z * q.nz).toBeGreaterThanOrEqual(-1e-9);
    expect(up.y).toBeLessThan(3);
    expect(w.isBlocked(under.x, under.z, under.y)).toBe(false);
  });

  it("a jetpack flight through it never ends up inside", () => {
    const w = solidWorld();
    const pos = { x: 360 - 80, y: 150, z: -200 };
    const vel = { x: 25, y: 0, z: 0 };
    for (let i = 0; i < 600; i++) {
      const nx = pos.x + vel.x / 60;
      if (!w.isBlocked(nx, pos.z, pos.y)) pos.x = nx;
      else vel.x = 0;
      w.pushOut(pos, vel);
      const dx = pos.x - moon.x, dy = pos.y + 0.85 - moon.y;
      expect(Math.hypot(dx, dy)).toBeGreaterThan(moon.r);
    }
    expect(pos.x).toBeLessThan(360);
  });

  it("gives the camera a wall at the moon", () => {
    const w = solidWorld();
    const f = w.segmentFraction(360 - 60, 134.5, -200, 360 + 60, 134.5, -200);
    expect(f).toBeGreaterThan(0.1);
    expect(f).toBeLessThan(0.2);
  });
});

describe("round solids: the rock under a floating island", () => {
  // A sky island: grass top at 80, a point 30 m below.
  const keel = frustum(40, -230, 79, 50, 15, 0, "keel");
  const w = new CollisionWorld([], { radius: 0.4, solids: [keel] });

  it("stands you on top anywhere out to the rim", () => {
    expect(w.supportAt(40 + 14, -230, 85).height).toBe(79);
    expect(w.isBlocked(40 + 14, -230, 79)).toBe(false);
  });

  it("blocks flying into the rock, and is thinner near the point", () => {
    expect(w.isBlocked(40 + 10, -230, 72)).toBe(true);
    expect(w.isBlocked(40 + 10, -230, 55)).toBe(false);
    expect(w.isBlocked(40 + 1, -230, 55)).toBe(true);
  });

  it("a jetpack rising into the underside slides off it, never into it", () => {
    const pos = { x: 40 + 6, y: 40, z: -230 };
    const vel = { x: 0, y: 20, z: 0 };
    for (let i = 0; i < 240; i++) {
      pos.y += vel.y / 60;
      w.pushOut(pos, vel);
      expect(w.pushOut({ ...pos }, null)).toBeNull();
    }
    // It went round the rock, out past the rim, rather than through it.
    expect(Math.hypot(pos.x - 40, pos.z + 230)).toBeGreaterThan(15);
  });

  it("straight up under the point is a ceiling", () => {
    const pos = { x: 40, y: 49, z: -230 };
    const vel = { x: 0, y: 20, z: 0 };
    w.pushOut(pos, vel);
    expect(vel.y).toBeLessThanOrEqual(0);
    expect(pos.y + 1.7).toBeLessThanOrEqual(50 + 1e-6);
  });

  it("a walker on the top edge is never pushed", () => {
    const pos = { x: 40 + 14.5, y: 79, z: -230 };
    expect(w.pushOut(pos, null)).toBeNull();
  });
});

describe("round solids: stacked solids do not bounce you between them", () => {
  // A Trader Joe's islet: a drum on top of a cone.
  const drum = frustum(0, 0, 120, 115, 9, 11, "drum", "below");
  const rock = frustum(0, 0, 115, 95, 9.5, 0, "rock", "above");
  const w = new CollisionWorld([], { radius: 0.4, solids: [drum, rock] });

  it("a body caught where they meet ends up outside both", () => {
    const pos = { x: 0, y: 114.5, z: 0 };
    const vel = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 40; i++) w.pushOut(pos, vel);
    expect(w.pushOut({ ...pos }, null)).toBeNull();
    expect(Math.hypot(pos.x, pos.z) > 9 || pos.y >= 120 || pos.y + 1.7 <= 95).toBe(true);
  });
});
