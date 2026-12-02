/**
 * The Deep Blue's layout: the crater meets the shelf without a step, the
 * air pockets are where the meshes say, nothing sits inside the carrier or in
 * the whales' way, and the floor the physics reads is the floor you see.
 */
import { describe, expect, it } from "vitest";
import { bedHeight, waterDepthAt } from "@/city/ocean";
import {
  AIR_POCKETS,
  ATLANTIS,
  SOLIDS,
  SUB_PEN,
  TOWN,
  airPocketAt,
  atlantisFloor,
  deepFloorAt,
  pushOutOfSolids,
  seaFloorAt,
} from "@/city/abyss/layout";
import { CARRIER } from "@/city/jets/show";
import { BLUE_ROUTE, SHARK_ROUTE } from "@/city/sealife/waters";
import { routeCurve } from "@/city/sealife/route";

describe("Atlantis' crater", () => {
  it("meets the shelf at the rim with no step", () => {
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      const r = ATLANTIS.rim - 0.01;
      const x = ATLANTIS.x + Math.sin(a) * r;
      const z = ATLANTIS.z + Math.cos(a) * r;
      expect(Math.abs((atlantisFloor(x, z) ?? 0) - bedHeight(x, z))).toBeLessThan(0.05);
    }
  });

  it("is a real hole: the terraces are far below the shelf", () => {
    const shelf = bedHeight(ATLANTIS.x, ATLANTIS.z + ATLANTIS.rim + 5);
    const terrace = atlantisFloor(ATLANTIS.x, ATLANTIS.z + 95)!;
    expect(shelf - terrace).toBeGreaterThan(25);
    for (const c of ATLANTIS.canals) {
      expect(atlantisFloor(ATLANTIS.x + c.r, ATLANTIS.z)!).toBeLessThan(terrace - 4);
    }
  });

  it("stays clear of the carrier's hull", () => {
    const dx = ATLANTIS.x - (CARRIER.x + CARRIER.half);
    expect(dx).toBeGreaterThan(ATLANTIS.rim - 1);
  });

  it("is out of the resident whales' way", () => {
    for (const route of [BLUE_ROUTE, SHARK_ROUTE]) {
      const c = routeCurve(route);
      for (let i = 0; i < 2000; i++) {
        const [x, z] = c.at(i / 2000);
        expect(Math.hypot(x - ATLANTIS.x, z - ATLANTIS.z)).toBeGreaterThan(ATLANTIS.rim + 20);
        expect(Math.hypot(x - TOWN.x, z - TOWN.z)).toBeGreaterThan(TOWN.r + 20);
      }
    }
  });
});

describe("air pockets", () => {
  it("find you standing on their floor and not outside the glass", () => {
    for (const p of AIR_POCKETS) {
      expect(airPocketAt(p.x, p.floor, p.z)?.key).toBe(p.key);
      expect(airPocketAt(p.x + p.r * 0.6, p.floor + 0.1, p.z)?.key).toBe(p.key);
      expect(airPocketAt(p.x + p.r + 1, p.floor, p.z)).toBeNull();
      expect(airPocketAt(p.x, p.floor + p.r + 1, p.z)).toBeNull();
    }
  });

  it("the Bubble Dome stands on the town's seabed, under the sea", () => {
    const dome = AIR_POCKETS.find((p) => p.key === "bubble")!;
    expect(Math.abs(dome.floor - 0.6 - bedHeight(dome.x, dome.z))).toBeLessThan(1e-6);
    // Its top is still well under the surface.
    expect(dome.floor + dome.r).toBeLessThan(-4);
  });

  it("the Hall of Air is the top of the temple podium", () => {
    const hall = AIR_POCKETS.find((p) => p.key === "temple")!;
    expect(deepFloorAt(hall.x, hall.z, hall.floor + 0.2)).toBeCloseTo(hall.floor, 5);
  });
});

describe("the floor", () => {
  it("is the bay's outside the crater and the crater's inside", () => {
    expect(deepFloorAt(TOWN.x, TOWN.z)).toBeNull();
    expect(seaFloorAt(TOWN.x, TOWN.z)).toBe(bedHeight(TOWN.x, TOWN.z));
    expect(seaFloorAt(ATLANTIS.x + 95, ATLANTIS.z)).toBeLessThan(-50);
  });

  it("solids push bodies out sideways and let them stand on top", () => {
    const t = SOLIDS[1];
    const p = pushOutOfSolids({ x: t.x + 0.5, z: t.z }, t.base + 2, 1);
    expect(Math.hypot(p.x - t.x, p.z - t.z)).toBeCloseTo(t.r + 1, 5);
    const q = pushOutOfSolids({ x: t.x + 0.5, z: t.z }, t.top + 0.1, 1);
    expect(q.x).toBe(t.x + 0.5);
  });

  it("the Sub Pen floats over water deep enough for the Nautilus", () => {
    expect(waterDepthAt(SUB_PEN.x, SUB_PEN.z)).toBeGreaterThan(8);
    expect(Math.hypot(SUB_PEN.x - ATLANTIS.x, SUB_PEN.z - ATLANTIS.z)).toBeGreaterThan(ATLANTIS.rim);
  });
});
