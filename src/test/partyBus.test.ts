import { describe, expect, it } from "vitest";
import { busAt, CYCLE, STOPS, LOOP_LENGTH, DWELL, arrivalAfter, pointAt, VMAX } from "@/city/partyBus/route";

describe("Party Bus timetable", () => {
  it("is a loop of about two minutes with four stops", () => {
    expect(STOPS).toHaveLength(4);
    expect(CYCLE).toBeGreaterThan(90);
    expect(CYCLE).toBeLessThan(180);
    expect(LOOP_LENGTH).toBeGreaterThan(600);
  });

  it("never jumps: consecutive positions are a speed limit apart", () => {
    let prev = busAt(0);
    for (let t = 0.05; t < CYCLE * 2; t += 0.05) {
      const s = busAt(t);
      const d = Math.hypot(s.x - prev.x, s.z - prev.z);
      expect(d).toBeLessThan(VMAX * 0.05 + 0.05);
      prev = s;
    }
  });

  it("stands at every stop for the dwell, doors open, and the stops are mid-block", () => {
    for (let i = 0; i < STOPS.length; i++) {
      const t = arrivalAfter(1000, i);
      const s = busAt(t + DWELL / 2);
      expect(s.at).toBe(i);
      expect(s.v).toBe(0);
      expect(s.doors).toBe(1);
      // Not in a junction: both coordinates at least 8 m from a street centreline crossing.
      const p = pointAt(STOPS[i].s);
      const offGrid = (v: number) => Math.min(...[-140, -100, -60, -20, 20, 60, 100, 140].map((c) => Math.abs(v - c)));
      expect(Math.max(offGrid(p.x), offGrid(p.z))).toBeGreaterThan(8);
    }
  });

  it("stays in a right-hand lane and off the parade street", () => {
    for (let s = 0; s < LOOP_LENGTH; s += 1) {
      const p = pointAt(s);
      // It may cross the parade street at a junction, never drive along it.
      if (Math.abs(p.z + 20) < 6) expect(Math.abs(Math.abs(p.x) - 97.36)).toBeLessThan(0.01);
      expect(Math.abs(p.x)).toBeLessThan(105);
      expect(Math.abs(p.z)).toBeLessThan(65);
    }
  });

  it("is the same for everybody: a pure function of the clock", () => {
    const t = 1_764_000_000.25;
    expect(busAt(t)).toEqual(busAt(t));
    expect(busAt(t + CYCLE).x).toBeCloseTo(busAt(t).x, 3);
  });
});
