import { describe, expect, it } from "vitest";
import {
  BEND_R,
  CAR,
  CHECKPOINTS,
  CROOKED,
  CROOKED_PATH,
  CYCLE,
  DASH,
  HILL,
  HILL_BOUNDS,
  HILL_ISLAND,
  HOUSES,
  LINE,
  STREET,
  carAt,
  crookedNearest,
  dashPay,
  dashPayToday,
  hillGround,
  hillHeightAt,
  profileAt,
} from "@/city/cableCar/layout";
import { SEA_ISLANDS } from "@/city/ocean";

/** Rectangles other things own near the west shore, world x/z. */
const NEIGHBOURS = [
  { name: "marina pier", x0: -272, x1: -170, z0: 56, z1: 64 },
  { name: "seaside pier", x0: -352, x1: -170, z0: -88, z1: -32 },
  { name: "radio islet", x0: -270, x1: -210, z0: 210, z1: 270 },
];

describe("Vibe Hill", () => {
  it("stays clear of the marina, the pier and the radio islet", () => {
    for (const n of NEIGHBOURS) {
      const overlap = HILL_BOUNDS.minX < n.x1 && HILL_BOUNDS.maxX > n.x0 && HILL_BOUNDS.minZ < n.z1 && HILL_BOUNDS.maxZ > n.z0;
      expect(overlap, n.name).toBe(false);
    }
  });

  it("is a shoal in the sea, in step with ocean.ts", () => {
    const i = SEA_ISLANDS.find((s) => s.name === "Vibe Hill");
    expect(i).toBeTruthy();
    expect(i).toMatchObject({ x: HILL_ISLAND.x, z: HILL_ISLAND.z, hx: HILL_ISLAND.hx, hz: HILL_ISLAND.hz, r: HILL_ISLAND.r });
  });

  it("climbs from the plate to the summit, steep but walkable, with no kinks", () => {
    expect(profileAt(HILL.xEdge + 5)).toBeLessThan(0.2);
    expect(profileAt(HILL.xBrow - 5)).toBeCloseTo(HILL.topY, 1);
    let steepest = 0;
    // From just past the plate edge, where the gentle ramp over the dune starts.
    let prevSlope = (profileAt(HILL.xEdge - 1.25) - profileAt(HILL.xEdge - 1)) / 0.25;
    for (let x = HILL.xEdge - 1; x > HILL.xCliff; x -= 0.25) {
      const s = profileAt(x - 0.25) - profileAt(x);
      expect(s).toBeGreaterThanOrEqual(-1e-4);
      steepest = Math.max(steepest, s / 0.25);
      // No step change in grade over a quarter metre.
      expect(Math.abs(s / 0.25 - prevSlope)).toBeLessThan(0.05);
      prevSlope = s / 0.25;
    }
    // San Francisco steep: over 30%, under 50%.
    expect(steepest).toBeGreaterThan(0.3);
    expect(steepest).toBeLessThan(0.5);
    // A frame's step at a sprint never climbs more than the collision world's 0.6 m allowance.
    expect(steepest * 12 * 0.1).toBeLessThan(0.6);
  });

  it("only answers on the hill, and meets the beach without a step", () => {
    expect(hillHeightAt(0, 0)).toBeNull();
    expect(hillHeightAt(-250, 30)).toBeNull();
    expect(hillHeightAt(-260, STREET.z)).toBeGreaterThan(10);
    for (const z of [100, 120, 140, 160]) expect(Math.abs(hillGround(HILL.xEdge - 0.5, z) - hillGround(HILL.xEdge + 0.5, z))).toBeLessThan(0.35);
  });

  it("runs both cars downtown to summit and back on the clock, never on the same track", () => {
    expect(CYCLE).toBeGreaterThan(60);
    expect(CYCLE).toBeLessThan(120);
    let sawTop = false;
    let sawBottom = false;
    let prev = carAt(0, 0);
    for (let t = 0; t < CYCLE; t += 0.1) {
      const a = carAt(t, 0);
      const b = carAt(t, 1);
      expect(a.z).not.toBe(b.z);
      expect(a.x).toBeLessThanOrEqual(LINE.x0 + 1e-6);
      expect(a.x).toBeGreaterThanOrEqual(LINE.x1 - 1e-6);
      expect(Math.abs(a.x - prev.x)).toBeLessThan(LINE.speed * 0.1 + 0.01);
      expect(a.y).toBeCloseTo(profileAt(a.x), 5);
      if (a.at === "top") sawTop = true;
      if (a.at === "bottom") sawBottom = true;
      prev = a;
    }
    expect(sawTop && sawBottom).toBe(true);
    // Half a cycle apart: when one stands downtown the other stands at the summit.
    // The line starts in the city (the hill is part of it), at a street crossing.
    expect(LINE.x0).toBeGreaterThan(HILL.xEdge + 60);
    expect(((LINE.x0 + 180) % 40 + 40) % 40).toBe(0);
    expect(carAt(1, 0).at).toBe("bottom");
    expect(carAt(1, 1).at).toBe("top");
  });

  it("faces uphill going up, downhill coming down, and noses up on the climb", () => {
    // Downtown it runs flat; find a moment halfway up the steep part each way.
    const onClimb = (from: number) => {
      for (let t = from; t < from + CYCLE / 2; t += 0.25) if (Math.abs(carAt(t, 0).x - (HILL.xFoot + HILL.xBrow) / 2) < 2) return t;
      throw new Error("never on the climb");
    };
    expect(carAt(LINE.dwell + 2, 0).pitch).toBeCloseTo(0, 5);
    const up = carAt(onClimb(LINE.dwell), 0);
    expect(up.up).toBe(true);
    expect(Math.sin(up.yaw)).toBeLessThan(-0.99);
    expect(up.pitch).toBeGreaterThan(0.15);
    const down = carAt(onClimb(CYCLE / 2 + LINE.dwell), 0);
    expect(down.up).toBe(false);
    expect(Math.sin(down.yaw)).toBeGreaterThan(0.99);
    expect(down.pitch).toBeLessThan(-0.15);
  });

  it("keeps the houses off the street and the Crooked Street", () => {
    expect(HOUSES.length).toBeGreaterThan(16);
    const walk = STREET.road + STREET.walk;
    for (const h of HOUSES) {
      const zMin = Math.min(h.zFront, h.zBack);
      const zMax = Math.max(h.zFront, h.zBack);
      expect(zMax < STREET.z - walk || zMin > STREET.z + walk).toBe(true);
      expect(zMin).toBeGreaterThan(CROOKED.z + CROOKED.swing + CROOKED.half + 2);
      expect(h.top).toBeGreaterThan(h.floor + 5);
    }
  });

  it("gives a rider room on the car, running boards included", () => {
    expect(CAR.deck.x1).toBeGreaterThan(CAR.board);
    expect(CAR.deck.z1 - CAR.deck.z0).toBeLessThan(CAR.length);
  });

  it("winds the Crooked Street through eight hairpins and puts a checkpoint at each", () => {
    expect(CROOKED_PATH[0].x).toBeCloseTo(CROOKED.xStart, 3);
    expect(CROOKED_PATH[CROOKED_PATH.length - 1].x).toBeCloseTo(CROOKED.xEnd, 3);
    expect(CROOKED_PATH[CROOKED_PATH.length - 1].z).toBeCloseTo(CROOKED.z, 3);
    expect(CHECKPOINTS.length).toBe(CROOKED.turns - 1);
    for (const c of CHECKPOINTS) expect(crookedNearest(c.x, c.z).d).toBeLessThan(DASH.checkR - 1);
    // Checkpoints come in order down the street.
    const s = CHECKPOINTS.map((c) => crookedNearest(c.x, c.z).s);
    for (let i = 1; i < s.length; i++) expect(s[i]).toBeGreaterThan(s[i - 1]);
    // The road is gentler than the hill: that is the point of the bends.
    const i0 = CROOKED_PATH.findIndex((p) => p.x > CROOKED.xTop);
    let i1 = CROOKED_PATH.length - 1;
    while (CROOKED_PATH[i1].x > CROOKED.xBot) i1--;
    let len = 0;
    for (let i = i0; i < i1; i++) len += Math.hypot(CROOKED_PATH[i + 1].x - CROOKED_PATH[i].x, CROOKED_PATH[i + 1].z - CROOKED_PATH[i].z);
    const drop = profileAt(CROOKED_PATH[i0].x) - profileAt(CROOKED_PATH[i1].x);
    expect(drop / len).toBeLessThan(0.2);
    // It stays inside its band, and every bend is wider than the road.
    for (const p of CROOKED_PATH) expect(Math.abs(p.z - CROOKED.z)).toBeLessThanOrEqual(CROOKED.swing + 1e-6);
    expect(BEND_R).toBeGreaterThan(CROOKED.half + 0.5);
    // The samples are evenly spaced (no jumps).
    for (let i = 1; i < CROOKED_PATH.length; i++) expect(Math.hypot(CROOKED_PATH[i].x - CROOKED_PATH[i - 1].x, CROOKED_PATH[i].z - CROOKED_PATH[i - 1].z)).toBeLessThan(0.75);
    // Start at the top, finish at the bottom.
    expect(DASH.startX).toBeLessThan(CROOKED.xTop);
    expect(DASH.finishX).toBeGreaterThan(CROOKED.xBot);
  });

  it("pays for a good run, more for a record, and caps the day", () => {
    expect(dashPay(30, false)).toBe(DASH.pay.finish);
    expect(dashPay(30, true)).toBe(DASH.pay.record);
    expect(dashPay(DASH.pay.slowerThan + 1, true)).toBe(0);
    expect(dashPayToday(20, DASH.pay.dailyCap - 5)).toBe(5);
    expect(dashPayToday(20, DASH.pay.dailyCap)).toBe(0);
  });
});
