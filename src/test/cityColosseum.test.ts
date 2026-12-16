import { describe, expect, it } from "vitest";
import {
  ARENA, COL, FLOOR_Y, LAP_LEN, RACE_PAY, TERRACE_Y, TRACK, colosseumHeight, offsetAt, places,
  rivalInput, separate, startGrid, stepChariot, trackAt, trackProject,
} from "@/city/wilds/colosseumLayout";

describe("the Colosseum", () => {
  it("measures distance out from the arena's ellipse", () => {
    expect(offsetAt(ARENA.a, 0)).toBeCloseTo(0, 1);
    expect(offsetAt(0, ARENA.b)).toBeCloseTo(0, 1);
    expect(offsetAt(ARENA.a + 5, 0)).toBeCloseTo(5, 1);
    expect(offsetAt(0, 0)).toBeLessThan(0);
  });

  it("the sand is flat and the seats climb to the terrace", () => {
    expect(colosseumHeight(COL.x, COL.z)).toBeCloseTo(FLOOR_Y, 2);
    const top = colosseumHeight(COL.x, COL.z - ARENA.b - 16.5);
    expect(top).not.toBeNull();
    expect(top!).toBeGreaterThan(FLOOR_Y + 5);
    expect(top!).toBeLessThanOrEqual(TERRACE_Y + 0.01);
    expect(colosseumHeight(COL.x + 200, COL.z)).toBeNull();
  });

  it("the track's centreline and its projection agree all the way round", () => {
    for (let u = 0; u < LAP_LEN; u += 1.7) {
      const p = trackAt(u);
      const q = trackProject(p.x, p.z);
      expect(Math.abs(q.d)).toBeLessThan(1e-6);
      const du = Math.abs(q.u - u);
      expect(Math.min(du, LAP_LEN - du)).toBeLessThan(1e-6);
      // Heading points along the track.
      const n = trackAt(u + 0.05);
      const h = Math.atan2(n.x - p.x, n.z - p.z);
      expect(Math.abs(Math.atan2(Math.sin(h - p.h), Math.cos(h - p.h)))).toBeLessThan(0.05);
    }
    expect(TRACK.half + TRACK.r + TRACK.w).toBeLessThan(ARENA.a);
    expect(TRACK.r + TRACK.w).toBeLessThan(ARENA.b);
  });

  it("four chariots on autopilot finish four laps, and somebody wins", () => {
    const cs = startGrid();
    const lanes = [-1.6, -0.5, 0.5, 1.6];
    let t = 0;
    const dt = 1 / 30;
    while (cs.some((c) => c.finished === null) && t < 240) {
      t += dt;
      cs.forEach((c, i) => {
        if (c.finished !== null) return;
        stepChariot(c, dt, rivalInput(c, lanes[i], 0.7, t));
        if (c.dist >= LAP_LEN * TRACK.laps) c.finished = t;
      });
      separate(cs);
    }
    for (const c of cs) {
      expect(c.finished).not.toBeNull();
      const p = trackProject(c.x, c.z);
      expect(Math.abs(p.d)).toBeLessThan(TRACK.w);
    }
    const pl = places(cs);
    expect([...pl].sort()).toEqual([1, 2, 3, 4]);
    expect(RACE_PAY[0]).toBeGreaterThan(RACE_PAY[3]);
  });
});
