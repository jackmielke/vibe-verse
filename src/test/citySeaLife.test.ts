/**
 * The sea life's routes have to stay in water deep enough for the animal and
 * clear of every island, tower and ship. A whale through a cliff is invisible
 * to a build and obvious to a player.
 */
import { describe, expect, it } from "vitest";
import { BLUE_ROUTE, SHARK_ROUTE, clearance, openWater, type Route } from "@/city/sealife/waters";
import { waterDepthAt } from "@/city/ocean";
import { routeCurve, BLUE_MIN_DEPTH, SHARK_MIN_DEPTH } from "@/city/sealife/route";

function worst(route: Route) {
  const c = routeCurve(route);
  let minDepth = Infinity;
  let minClear = Infinity;
  for (let i = 0; i < 2000; i++) {
    const [x, z] = c.at(i / 2000);
    minDepth = Math.min(minDepth, waterDepthAt(x, z));
    minClear = Math.min(minClear, clearance(x, z));
  }
  return { minDepth, minClear, length: c.length };
}

describe("sea life routes", () => {
  it("keeps the blue whale in deep, open water", () => {
    const w = worst(BLUE_ROUTE);
    expect(w.minClear).toBeGreaterThan(0);
    expect(w.minDepth).toBeGreaterThanOrEqual(BLUE_MIN_DEPTH);
  });
  it("keeps the whale shark in open water", () => {
    const w = worst(SHARK_ROUTE);
    expect(w.minClear).toBeGreaterThan(0);
    expect(w.minDepth).toBeGreaterThanOrEqual(SHARK_MIN_DEPTH);
  });
  it("knows the islands are not water", () => {
    expect(openWater(-492, -134, 1)).toBe(false);
    expect(openWater(-340, -300, 1)).toBe(false);
    expect(openWater(200, 650, 1)).toBe(false);
    expect(openWater(0, 0, 1)).toBe(false);
    expect(openWater(-700, 0, 10)).toBe(true);
  });
});
