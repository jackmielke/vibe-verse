import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { createDogfight, PLAYER_HP, RASCALS } from "@/city/jets/dogfight";
import { createLasers } from "@/city/jets/lasers";

const sea = { floor: () => 0 };

describe("dogfight", () => {
  it("the Rascals close in on you, stay above the sea, and shoot you down if you just fly straight", () => {
    const df = createDogfight(new THREE.Group(), sea);
    const pos = new THREE.Vector3(200, 80, 900);
    const fwd = new THREE.Vector3(0, 0, -1);
    df.start(pos, fwd);
    expect(df.active()).toBe(true);
    const start = Math.min(...df.live().map((r) => new THREE.Vector3(...r.pos).distanceTo(pos)));
    let downed = false;
    let closest = Infinity;
    for (let i = 0; i < 1200 && !downed; i++) {
      pos.addScaledVector(fwd, 50 * 0.05);
      if (pos.z < 500) fwd.set(0, 0, 1);
      if (pos.z > 1000) fwd.set(0, 0, -1);
      downed = df.update(0.05, { pos, vel: fwd.clone().multiplyScalar(50) });
      for (const r of df.live()) {
        expect(r.pos[1]).toBeGreaterThanOrEqual(21);
        closest = Math.min(closest, new THREE.Vector3(...r.pos).distanceTo(pos));
      }
    }
    expect(closest).toBeLessThan(start / 3);
    expect(downed).toBe(true);
    const evs = df.events();
    expect(evs.filter((e) => e.phase === "hurt").length).toBe(PLAYER_HP);
    expect(evs.at(-1)).toMatchObject({ phase: "lost" });
    expect(df.active()).toBe(false);
  });

  it("your bolts knock Rascals down, and three down is a win", () => {
    const df = createDogfight(new THREE.Group(), sea);
    const lasers = createLasers(new THREE.Group(), { floor: () => 0, blocked: () => false, wet: () => true });
    lasers.setTargets(df.targets);
    df.start(new THREE.Vector3(200, 80, 900), new THREE.Vector3(0, 0, -1));
    for (let i = 0; i < RASCALS; i++) {
      const target = new THREE.Vector3(...df.live()[i].pos);
      lasers.fire(target.clone().add(new THREE.Vector3(0, 0, -100)), new THREE.Quaternion(), 0, [0, 0, 0], 0xff3a3a);
      for (const h of lasers.update(0.3)) if (h.type === "target") df.hit(h.index);
    }
    const evs = df.events();
    expect(evs.filter((e) => e.phase === "down").length).toBe(RASCALS);
    expect(evs.at(-1)).toMatchObject({ phase: "won" });
    expect(df.active()).toBe(false);
  });

  it("landing or getting out calls it off", () => {
    const df = createDogfight(new THREE.Group(), sea);
    df.start(new THREE.Vector3(200, 80, 900), new THREE.Vector3(0, 0, -1));
    df.update(0.1, null);
    expect(df.active()).toBe(false);
    expect(df.events().at(-1)).toMatchObject({ phase: "off" });
  });
});
