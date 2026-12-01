import { describe, expect, it } from "vitest";
import { findBench, type Bench } from "@/city/seats";
import { DANCES, REST_POSES, findDance, isHeldPose } from "@/components/city/dances";

// A gallery-style bench: runs along x, backless, seat 0.5 up.
const gallery: Bench = { x: 10, z: 20, top: 0.5, yaw: 0, half: 1.8, depth: 0.45, backless: true };
// A park-style bench facing +x (yaw pi/2), with a back.
const park: Bench = { x: 0, z: 0, top: 0.5, yaw: Math.PI / 2, half: 1.1, depth: 0.25 };

describe("findBench", () => {
  it("sits you on the spot along the bench nearest you", () => {
    const s = findBench([gallery], { x: 11, y: 0.09, z: 21 }, 0)!;
    expect(s).not.toBeNull();
    expect(s.x).toBeCloseTo(11);
    expect(s.z).toBeCloseTo(20);
    expect(s.y).toBe(0.5);
  });

  it("keeps you off the very ends", () => {
    const s = findBench([gallery], { x: 12.5, y: 0, z: 19 }, 0)!;
    expect(s.x).toBeLessThan(10 + 1.8);
    expect(s.x).toBeGreaterThan(11);
  });

  it("faces a backless bench the way you are looking", () => {
    expect(findBench([gallery], { x: 10, y: 0, z: 21 }, 0)!.yaw).toBeCloseTo(0);
    expect(Math.abs(findBench([gallery], { x: 10, y: 0, z: 21 }, Math.PI)!.yaw)).toBeCloseTo(Math.PI);
  });

  it("always faces a backed bench forward", () => {
    const s = findBench([park], { x: 0.9, y: 0, z: 0.4 }, -Math.PI / 2)!;
    expect(s.yaw).toBeCloseTo(Math.PI / 2);
    // Its run is along z.
    expect(s.z).toBeCloseTo(0.4);
  });

  it("ignores benches out of reach or on another floor", () => {
    expect(findBench([gallery], { x: 10, y: 0, z: 23 }, 0)).toBeNull();
    expect(findBench([gallery], { x: 10, y: 6, z: 20.8 }, 0)).toBeNull();
  });

  it("picks the nearest of several", () => {
    const b2: Bench = { ...gallery, x: 14 };
    const s = findBench([gallery, b2], { x: 14.2, y: 0, z: 20.9 }, 0)!;
    expect(s.bench).toBe(b2);
  });
});

describe("rest poses", () => {
  it("are held, findable, and not on the emote wheel", () => {
    for (const p of REST_POSES) {
      expect(isHeldPose(p.id)).toBe(true);
      expect(findDance(p.id)).toBe(p);
      expect(DANCES.some((d) => d.id === p.id)).toBe(false);
    }
    for (const d of DANCES) expect(isHeldPose(d.id), d.id).toBe(false);
    expect(findDance("rest-bench")).not.toBeNull();
  });
});
