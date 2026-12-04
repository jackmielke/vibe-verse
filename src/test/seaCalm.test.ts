import { afterEach, describe, expect, it } from "vitest";
import { buildCalmField, calmAt, calmRectsFromBoxes, seaSurfaceAt, setSeaCalm, MAX_CREST } from "@/city/ocean";

// The Sub Pen's deck: 6 x 16 m at 0.75 m, in deep water off the carrier.
const PEN = { minX: 249, maxX: 255, minZ: 592, maxZ: 608, base: -1, height: 0.75 };

describe("calm water under docks", () => {
  afterEach(() => setSeaCalm(null));

  it("finds decks in the sea and ignores land, high decks and empty boxes", () => {
    const land = { minX: -10, maxX: 10, minZ: -10, maxZ: 10, base: 0, height: 0.5 };
    const high = { ...PEN, height: 20 };
    const unplaced = { minX: 0, maxX: 0, minZ: 0, maxZ: 0, base: 0, height: 1 };
    expect(calmRectsFromBoxes([PEN, land, high, unplaced])).toHaveLength(1);
  });

  it("stills the swell on and round a deck, and leaves open water alone", () => {
    setSeaCalm(buildCalmField(calmRectsFromBoxes([PEN])));
    expect(calmAt(252, 600)).toBeGreaterThan(0.99);
    expect(calmAt(252, 400)).toBe(0);
    let top = -Infinity;
    for (let t = 0; t < 60; t += 0.37) top = Math.max(top, seaSurfaceAt(252, 600, t));
    expect(top).toBeLessThan(0.05);
    let open = -Infinity;
    for (let t = 0; t < 60; t += 0.37) open = Math.max(open, seaSurfaceAt(252, 400, t));
    expect(open).toBeGreaterThan(0.75);
    expect(open).toBeLessThan(MAX_CREST);
  });
});
