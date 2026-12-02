import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { createRings, ringCourse, RING_COUNT, RING_R, throughRing } from "@/city/jets/rings";

describe("Sky Rings", () => {
  it("hangs every ring over the bay, high enough and clear of the city", () => {
    for (const c of ringCourse()) {
      expect(c.pos.y).toBeGreaterThan(RING_R + 10);
      expect(c.pos.z).toBeGreaterThan(440);
      expect(Math.abs(c.dir.length() - 1)).toBeLessThan(1e-6);
    }
  });

  it("counts a pass through the disc either way, and not a miss", () => {
    const c = new THREE.Vector3(0, 50, 0);
    const n = new THREE.Vector3(0, 0, 1);
    expect(throughRing(new THREE.Vector3(3, 52, -40), new THREE.Vector3(3, 52, 40), c, n, RING_R)).toBe(true);
    expect(throughRing(new THREE.Vector3(3, 52, 40), new THREE.Vector3(3, 52, -40), c, n, RING_R)).toBe(true);
    expect(throughRing(new THREE.Vector3(20, 50, -40), new THREE.Vector3(20, 50, 40), c, n, RING_R)).toBe(false);
    expect(throughRing(new THREE.Vector3(0, 50, -40), new THREE.Vector3(0, 50, -5), c, n, RING_R)).toBe(false);
  });

  it("times a full lap, even in big frame-rate steps, and keeps the best", () => {
    const rings = createRings(new THREE.Group());
    const course = ringCourse();
    const step = (from: THREE.Vector3, to: THREE.Vector3) => rings.update(1.5, from, to);
    for (let i = 0; i <= RING_COUNT; i++) {
      const c = course[i % RING_COUNT];
      // One giant step straight through each ring.
      step(c.pos.clone().addScaledVector(c.dir, -60), c.pos.clone().addScaledVector(c.dir, 60));
      if (i === 0) expect(rings.ui()?.passed).toBe(0);
    }
    const evs = rings.events();
    expect(evs[0]).toMatchObject({ phase: "start" });
    expect(evs.filter((e) => e.phase === "ring").length).toBe(RING_COUNT - 1);
    const done = evs.at(-1)!;
    expect(done).toMatchObject({ phase: "done", record: true });
    expect(rings.ui()).toBeNull();
    expect(rings.best()).toBeGreaterThan(0);
  });

  it("skipping a ring does not count, and landing calls the run off", () => {
    const rings = createRings(new THREE.Group());
    const course = ringCourse();
    const through = (i: number) => {
      const c = course[i];
      rings.update(0.5, c.pos.clone().addScaledVector(c.dir, -20), c.pos.clone().addScaledVector(c.dir, 20));
    };
    through(0);
    through(2);
    expect(rings.ui()?.passed).toBe(0);
    through(1);
    expect(rings.ui()?.passed).toBe(1);
    rings.update(0.5, null, null);
    expect(rings.ui()).toBeNull();
    expect(rings.events().at(-1)).toMatchObject({ phase: "off" });
  });
});
