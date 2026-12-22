import { describe, expect, it } from "vitest";
import { ANIMALS, MIN_DEPTH, PORTAL_X, animalOf, deeperHeading, portalSpot, swimmable, trickName } from "@/city/flipper/layout";
import { waterDepthAt } from "@/city/ocean";

describe("Flipper", () => {
  it("the portal stands in the surf and the leap lands in deep water", () => {
    const s = portalSpot();
    expect(s.x).toBe(PORTAL_X);
    expect(waterDepthAt(s.x, s.z)).toBeGreaterThan(0);
    expect(waterDepthAt(s.x, s.z)).toBeLessThan(MIN_DEPTH);
    expect(waterDepthAt(s.x, s.landZ)).toBeGreaterThanOrEqual(MIN_DEPTH);
    expect(s.landZ - s.z).toBeLessThan(70);
  });

  it("has five distinct animals with sane stats", () => {
    expect(ANIMALS.map((a) => a.key)).toEqual(["dolphin", "orca", "shark", "swordfish", "otter"]);
    for (const a of ANIMALS) {
      expect(a.boost).toBeGreaterThan(a.cruise);
      expect(a.turn).toBeGreaterThan(0);
      expect(a.line).not.toMatch(/\u2014/);
    }
    expect(animalOf("swordfish").boost).toBe(Math.max(...ANIMALS.map((a) => a.boost)));
    expect(animalOf("nope").key).toBe("dolphin");
  });

  it("knows land from sea and turns toward deeper water", () => {
    const s = portalSpot();
    expect(swimmable(s.x, s.landZ, -1, waterDepthAt)).toBe(true);
    expect(swimmable(0, 0, -1, waterDepthAt)).toBe(false);
    const h = deeperHeading(s.x, s.z + 4, Math.PI, waterDepthAt);
    expect(Math.cos(h)).toBeGreaterThan(0);
  });

  it("names tricks", () => {
    expect(trickName(0, 0)).toBeNull();
    expect(trickName(1, 0)).toBeTruthy();
    expect(trickName(0, 1)).toBeTruthy();
  });
});
