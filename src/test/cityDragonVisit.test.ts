import { describe, expect, it } from "vitest";
import { CARRIER_PERCH, DRAGON_CYCLE, dragonPhase, dragonPoseAt, islandPerch } from "@/city/dragonVisit";

const home = islandPerch(330, 120, -30);

describe("the dragon's visits", () => {
  it("spends five minutes of every twelve on the carrier and the rest mostly at home", () => {
    let carrier = 0, island = 0;
    for (let t = 0; t < DRAGON_CYCLE; t++) {
      const w = dragonPhase(t).where;
      if (w === "carrier") carrier++;
      if (w === "island") island++;
    }
    expect(carrier).toBe(300);
    expect(island).toBe(360);
  });

  it("perches on the carrier and at home exactly, and flies smoothly between, high over the city", () => {
    expect(dragonPoseAt(100, home).pose).toEqual(CARRIER_PERCH);
    expect(dragonPoseAt(500, home).pose).toEqual(home);
    let prev = dragonPoseAt(0, home).pose;
    let maxStep = 0;
    for (let t = 0.1; t < 30; t += 0.1) {
      const p = dragonPoseAt(t, home).pose;
      maxStep = Math.max(maxStep, Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z));
      // Over the city (z under 420) it stays well above the roofs.
      if (p.z < 420 && p.z > -10) expect(p.y).toBeGreaterThan(55);
      prev = p;
    }
    expect(maxStep).toBeLessThan(4.5);
    const end = dragonPoseAt(29.99, home).pose;
    expect(Math.hypot(end.x - CARRIER_PERCH.x, end.z - CARRIER_PERCH.z)).toBeLessThan(1);
  });

  it("is the same for everybody at the same moment", () => {
    expect(dragonPoseAt(1764646000 + 15, home)).toEqual(dragonPoseAt(1764646000 + 15 + DRAGON_CYCLE * 3, home));
  });
});
