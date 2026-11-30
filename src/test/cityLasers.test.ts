import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { createLasers, droneAt, DRONES } from "@/city/jets/lasers";
import { JET_TYPES, KINDS } from "@/city/jets/fleet";

const sea = { floor: () => 0, blocked: () => false, wet: () => true };

describe("jet blasters", () => {
  it("every jet has guns and a bolt colour", () => {
    for (const k of KINDS) {
      expect(JET_TYPES[k].guns.length).toBeGreaterThan(0);
      expect(JET_TYPES[k].bolt).toBeGreaterThan(0);
    }
  });

  it("drones fly over the bay, clear of the sea", () => {
    const p = new THREE.Vector3();
    for (let i = 0; i < DRONES; i++) {
      for (let t = 0; t < 600; t += 37) {
        droneAt(i, t, p);
        expect(p.y).toBeGreaterThan(30);
        expect(p.z).toBeGreaterThan(300);
      }
    }
  });

  it("a bolt fired at a drone knocks it down, even at a slow frame rate", () => {
    const lasers = createLasers(new THREE.Group(), sea);
    const d = droneAt(0, Date.now() / 1000, new THREE.Vector3());
    const from = d.clone().add(new THREE.Vector3(0, 0, -120));
    lasers.fire(from, new THREE.Quaternion(), 60, [0, 0, 0], 0xff3a3a);
    let downed = false;
    for (let i = 0; i < 4 && !downed; i++) downed = lasers.update(0.25).some((h) => h.type === "drone");
    expect(downed).toBe(true);
    expect(lasers.drones()[0].up).toBe(false);
  });

  it("a bolt fired down hits the sea", () => {
    const lasers = createLasers(new THREE.Group(), sea);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
    lasers.fire(new THREE.Vector3(0, 60, -2000), q, 0, [0, 0, 0], 0x4dff6a);
    const hits = [0, 1, 2].flatMap(() => [...lasers.update(0.1)]);
    expect(hits.some((h) => h.type === "zap" && h.wet)).toBe(true);
  });
});
