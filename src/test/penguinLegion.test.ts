import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { createPenguinWar, LEGION, MILITIA } from "@/city/snow/penguinWar";

/** Three of each army, face to face on open ground, fought to the end. */
function battle(seed: number) {
  let s = seed;
  const rnd = Math.random;
  Math.random = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  try {
    const war = createPenguinWar({ groundAt: () => 0 });
    const me = new THREE.Vector3(500, 0, 500);
    for (let i = 0; i < 3; i++) {
      war.hatch(LEGION, new THREE.Vector3(i * 1.6, 0, 6), Math.PI);
      war.hatch(MILITIA, new THREE.Vector3(i * 1.6, 0, 0), 0);
    }
    war.settle(40, me);
    const c = war.count();
    war.dispose();
    return [c[LEGION], c[MILITIA]];
  } finally {
    Math.random = rnd;
  }
}

describe("Red Legion vs Brown Militia", () => {
  it("they fight it out to one side", () => {
    const [l, m] = battle(7);
    expect(l === 0 || m === 0).toBe(true);
    expect(l + m).toBeGreaterThan(0);
  });
  it("either army can win", () => {
    const wins = { legion: 0, militia: 0 };
    for (let i = 1; i <= 30; i++) {
      const [l, m] = battle(i * 37);
      if (l > 0 && m === 0) wins.legion++;
      if (m > 0 && l === 0) wins.militia++;
    }
    expect(wins.legion).toBeGreaterThan(5);
    expect(wins.militia).toBeGreaterThan(5);
  });
});
