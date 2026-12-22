import { describe, expect, it } from "vitest";
import {
  FAIR,
  GATE,
  HALL,
  HALL_THETAS,
  HOME,
  RAIL,
  RAIL_LAP,
  RAIL_PATH,
  RAIL_PERIOD,
  ROCKETS,
  SCRIPT,
  SHOW,
  SPACE,
  SPIRE,
  STATION,
  THEATRE,
  electronAt,
  fromHall,
  hallAt,
  inStation,
  nextTrainIn,
  railAt,
  showAt,
  toHall,
  trainS,
} from "@/city/fair/layout";
import { BRIDGE, POOL, RIVER, RIVER_HALF, TRAILHEAD, coastDist, groundAt, heightAt, polyDist } from "@/city/wilds/layout";
import { PAVILIONS } from "@/city/fair/pavilions";

describe("Vibe '64 stands on The Wilds", () => {
  it("is on dry land with room to spare, clear of the river and the trailhead", () => {
    for (let a = 0; a < Math.PI * 2; a += 0.05) {
      const x = FAIR.x + Math.cos(a) * FAIR.r;
      const z = FAIR.z + Math.sin(a) * FAIR.r;
      expect(coastDist(x, z)).toBeLessThan(-8);
      expect(polyDist(x, z, RIVER).d).toBeGreaterThan(RIVER_HALF + 10);
    }
    expect(Math.hypot(POOL.x - FAIR.x, POOL.z - FAIR.z)).toBeGreaterThan(FAIR.r + 40);
    expect(Math.hypot(TRAILHEAD.x - FAIR.x, TRAILHEAD.z - FAIR.z)).toBeGreaterThan(FAIR.r + TRAILHEAD.r);
    // The bridge's deck never reaches the plaza.
    expect(BRIDGE.x1).toBeLessThan(FAIR.x - FAIR.r);
    expect(BRIDGE.z + BRIDGE.half).toBeLessThan(FAIR.z);
  });
  it("is a level plaza at FAIR.y, and the ground walks out of it with no cliff", () => {
    for (let r = 0; r < FAIR.r; r += 7) for (let a = 0; a < 6.28; a += 0.4) {
      const x = FAIR.x + Math.cos(a) * r;
      const z = FAIR.z + Math.sin(a) * r;
      expect(groundAt(x, z)).toBeCloseTo(FAIR.y, 5);
      expect(heightAt(x, z)).toBeCloseTo(FAIR.y, 5);
    }
    // Walking out toward the trailhead: no step over 0.5 m per metre.
    const dx = TRAILHEAD.x - FAIR.x;
    const dz = TRAILHEAD.z - FAIR.z;
    const L = Math.hypot(dx, dz);
    let prev = groundAt(FAIR.x, FAIR.z);
    for (let s = 1; s < L - TRAILHEAD.r; s += 1) {
      const h = groundAt(FAIR.x + (dx / L) * s, FAIR.z + (dz / L) * s);
      expect(Math.abs(h - prev)).toBeLessThan(0.5);
      prev = h;
    }
  });
  it("faces its gate toward the trailhead", () => {
    const toTrail = Math.atan2(TRAILHEAD.z - FAIR.z, TRAILHEAD.x - FAIR.x);
    const toGate = Math.atan2(GATE.z - FAIR.z, GATE.x - FAIR.x);
    expect(Math.abs(toTrail - toGate)).toBeLessThan(1e-6);
  });
});

describe("the Skyline Monorail", () => {
  it("is one closed loop outside every pavilion and inside the plaza", () => {
    const [x0, z0] = RAIL_PATH.pts[0];
    const [x1, z1] = RAIL_PATH.pts[RAIL_PATH.pts.length - 1];
    expect(Math.hypot(x1 - x0, z1 - z0)).toBeLessThan(1e-6);
    for (const [x, z] of RAIL_PATH.pts) {
      const r = Math.hypot(x - FAIR.x, z - FAIR.z);
      expect(r).toBeGreaterThan(52);
      expect(r).toBeLessThan(FAIR.r - 6);
    }
    for (const p of [SPACE, HOME, THEATRE]) expect(Math.hypot(p.x - FAIR.x, p.z - FAIR.z)).toBeLessThan(46);
    expect(RAIL.y - FAIR.y).toBeGreaterThan(6);
  });
  it("runs on the wall clock: a dwell at the station, then exactly one lap", () => {
    expect(trainS(0)).toBe(0);
    expect(inStation(1)).toBe(true);
    expect(inStation(RAIL.dwell + 1)).toBe(false);
    // Monotonic through the lap, and back to the station at the end.
    let prev = -1;
    for (let t = RAIL.dwell; t < RAIL_PERIOD; t += 0.25) {
      const s = trainS(t);
      expect(s).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = s;
    }
    expect(trainS(RAIL_PERIOD - 1e-6)).toBeCloseTo(RAIL_PATH.len, 1);
    expect(nextTrainIn(RAIL.dwell + 5)).toBeCloseTo(RAIL_PERIOD - RAIL.dwell - 5, 6);
    expect(RAIL_LAP).toBeGreaterThan(25);
    expect(RAIL_LAP).toBeLessThan(70);
  });
  it("keeps the station platform and kiosk on the plaza, off the track", () => {
    for (const p of [STATION, STATION.kiosk]) {
      expect(Math.hypot(p.x - FAIR.x, p.z - FAIR.z)).toBeLessThan(FAIR.r - 1);
      let best = Infinity;
      for (const [x, z] of RAIL_PATH.pts) best = Math.min(best, Math.hypot(x - p.x, z - p.z));
      expect(best).toBeGreaterThan(2);
    }
    const a = railAt(0);
    const b = railAt(RAIL_PATH.len);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(1e-6);
  });
});

describe("Builders' Row", () => {
  it("has six halls, doors to the Orbitron, none overlapping", () => {
    expect(PAVILIONS).toHaveLength(HALL_THETAS.length);
    const ids = new Set(PAVILIONS.map((p) => p.id));
    expect(ids.size).toBe(PAVILIONS.length);
    for (let i = 0; i < HALL_THETAS.length; i++) {
      const h = hallAt(i);
      const door = fromHall(i, 0, HALL.d / 2);
      expect(Math.hypot(door.x - FAIR.x, door.z - FAIR.z)).toBeLessThan(Math.hypot(h.x - FAIR.x, h.z - FAIR.z));
      const back = toHall(i, door.x, door.z);
      expect(back.x).toBeCloseTo(0, 6);
      expect(back.z).toBeCloseTo(HALL.d / 2, 6);
      if (i > 0) {
        const p = hallAt(i - 1);
        expect(Math.hypot(h.x - p.x, h.z - p.z)).toBeGreaterThan(HALL.w + 2);
      }
    }
  });
  it("names Kai's hall and Jack's hall, and leaves the rest open", () => {
    const owners = PAVILIONS.map((p) => p.owner).filter(Boolean);
    expect(owners).toEqual(expect.arrayContaining(["Kai", "Jack"]));
    for (const p of PAVILIONS) {
      expect(p.lines.length).toBeGreaterThan(0);
      for (const l of [p.title, p.tagline, ...p.lines]) expect(l).not.toMatch(/\u2014/);
    }
  });
  it("keeps the gate, the Spire and the rockets clear of the halls", () => {
    for (let i = 0; i < HALL_THETAS.length; i++) {
      const h = hallAt(i);
      for (const p of [GATE, SPIRE, ROCKETS, SPACE]) expect(Math.hypot(p.x - h.x, p.z - h.z)).toBeGreaterThan(12);
    }
  });
});

describe("The Felt Frontier", () => {
  it("runs a show on the wall clock, everybody on the same line", () => {
    let saw = 0;
    for (let t = 0; t < SHOW.every * 2; t += 1) {
      const s = showAt(t);
      if (s.line) saw++;
      if (!s.on) expect(s.startsIn).toBeGreaterThan(0);
    }
    expect(saw).toBeGreaterThan(40);
    expect(SCRIPT[SCRIPT.length - 1].at).toBeLessThan(SHOW.len - 5);
    for (const l of SCRIPT) expect(l.line).not.toMatch(/\u2014/);
  });
});

describe("the Orbitron", () => {
  it("keeps every electron on its orbit", () => {
    for (let i = 0; i < 3; i++) for (let t = 0; t < 20; t += 1.3) {
      const e = electronAt(i, t);
      expect(Math.hypot(e.x, e.y, e.z)).toBeCloseTo(11, 6);
    }
  });
});
