import { describe, expect, it } from "vitest";
import {
  BOOTHS,
  BOOTH_D,
  BOOTH_W,
  CAROUSEL,
  CAROUSEL_GATE,
  DECK,
  HEAD,
  PAY,
  PRIZES,
  THROWS,
  WALK,
  WHEEL,
  WHEEL_GATE,
  ZONES,
  bottomGondola,
  duckPrize,
  gamePrize,
  gondolaPos,
  horsePos,
  isHit,
  meterAt,
  nearestBooth,
  onPier,
  payout,
} from "@/city/pier/layout";
import { SEA_ISLANDS } from "@/city/ocean";

describe("Vibe Pier layout", () => {
  it("keeps clear of the islands, Vibe Hill and the ballpark", () => {
    for (const i of SEA_ISLANDS) {
      const qx = Math.max(HEAD.x0 - i.x, 0, i.x - WALK.x1);
      const qz = Math.max(HEAD.z0 - i.z, 0, i.z - HEAD.z1);
      expect(Math.hypot(qx, qz)).toBeGreaterThan(i.r + 20);
    }
    // Vibe Hill (cable cars) claims x -335..-185, z 70..190; the ballpark is north at z -275.
    expect(HEAD.z1).toBeLessThan(70);
    expect(HEAD.z0).toBeGreaterThan(-140 + 20); // the Vibe Gate Bridge deck
  });

  it("puts the wheel and the carousel on the head platform", () => {
    expect(WHEEL.x - 12).toBeGreaterThan(HEAD.x0);
    expect(WHEEL.z - WHEEL.r).toBeGreaterThan(HEAD.z0);
    expect(WHEEL.z + WHEEL.r).toBeLessThan(HEAD.z1);
    expect(CAROUSEL.x - CAROUSEL.r).toBeGreaterThan(HEAD.x0);
    expect(CAROUSEL.x + CAROUSEL.r).toBeLessThanOrEqual(HEAD.x1);
    expect(CAROUSEL.z + CAROUSEL.r).toBeLessThan(HEAD.z1);
    expect(onPier(WHEEL_GATE.x, WHEEL_GATE.z)).toBe(true);
    expect(onPier(CAROUSEL_GATE.x, CAROUSEL_GATE.z)).toBe(true);
  });

  it("never lets a gondola dip through the deck", () => {
    for (let t = 0; t < WHEEL.period; t += 0.5)
      for (let i = 0; i < WHEEL.gondolas; i++) expect(gondolaPos(i, t).y).toBeGreaterThan(DECK + 0.4);
  });

  it("boards the gondola at the bottom, and one turn brings it back", () => {
    for (const t of [0, 7.3, 33, 60]) {
      const g = bottomGondola(t);
      const p = gondolaPos(g, t);
      expect(p.y).toBeLessThan(DECK + 2);
      const later = gondolaPos(g, t + WHEEL.period);
      expect(later.y).toBeCloseTo(p.y, 5);
      expect(gondolaPos(g, t + WHEEL.period / 2).y).toBeGreaterThan(DECK + WHEEL.axle + WHEEL.r - WHEEL.hang - 1);
    }
  });

  it("keeps the horses on the platform", () => {
    for (let t = 0; t < CAROUSEL.period; t += 0.7)
      for (let i = 0; i < CAROUSEL.horses; i++) {
        const h = horsePos(i, t);
        expect(Math.hypot(h.x - CAROUSEL.x, h.z - CAROUSEL.z)).toBeLessThan(CAROUSEL.r - 1);
        expect(h.y).toBeGreaterThan(DECK + 1);
      }
  });

  it("puts the booths against the south rail, inside the boardwalk", () => {
    for (const b of BOOTHS) {
      expect(b.z - BOOTH_D).toBeGreaterThanOrEqual(WALK.z0);
      expect(b.x - BOOTH_W / 2).toBeGreaterThan(WALK.x0);
      expect(b.x + BOOTH_W / 2).toBeLessThan(WALK.x1);
      expect(nearestBooth(b.x, b.z + 1.2)?.id).toBe(b.id);
    }
  });

  it("judges a throw by the meter", () => {
    expect(meterAt(0)).toBeCloseTo(0, 5);
    expect(isHit(0.5, 0)).toBe(true);
    expect(isHit(0.5 + ZONES[0] + 0.01, 0)).toBe(false);
    expect(isHit(0.5 + ZONES[2] + 0.01, 2)).toBe(false);
    expect(ZONES.length).toBe(THROWS);
  });

  it("pays prizes under the daily cap", () => {
    for (let r = 0; r < 1; r += 0.01) {
      expect(PRIZES).toContain(duckPrize(r));
      expect(gamePrize(3, r).big).toBe(true);
      expect(gamePrize(2, r).big).toBe(false);
    }
    expect(payout(true, 0)).toBe(PAY.big);
    expect(payout(false, PAY.dailyCap - 2)).toBe(2);
    expect(payout(true, PAY.dailyCap)).toBe(0);
  });
});
