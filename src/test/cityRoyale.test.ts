import { describe, expect, it } from "vitest";
import {
  botsFor, circles, crates, CRATE_COUNT, dropSpot, FIELD, hostOf, LOOT_TABLE, MATCH_S, outside, PHASES, pickLoot,
  START_R, streetLines, zoneAt,
} from "@/city/royale/rules";

const SEED = 1764400000;

describe("Vibe Royale rules", () => {
  it("every device gets the same zone from the same seed", () => {
    expect(circles(SEED)).toEqual(circles(SEED));
    expect(zoneAt(SEED, 73.5)).toEqual(zoneAt(SEED, 73.5));
    expect(circles(SEED)).not.toEqual(circles(SEED + 1));
  });

  it("each circle sits inside the one before and inside the city", () => {
    const cs = circles(SEED);
    expect(cs[0]).toEqual({ x: 0, z: 0, r: START_R });
    for (let i = 1; i < cs.length; i++) {
      const a = cs[i - 1];
      const b = cs[i];
      expect(Math.hypot(b.x - a.x, b.z - a.z) + b.r).toBeLessThanOrEqual(a.r + 1e-6);
      expect(Math.abs(b.x)).toBeLessThan(160);
      expect(Math.abs(b.z)).toBeLessThan(160);
    }
  });

  it("waits, shrinks smoothly, then closes", () => {
    const z0 = zoneAt(SEED, 0);
    expect(z0.r).toBe(START_R);
    expect(z0.shrinking).toBe(false);
    expect(z0.left).toBe(PHASES[0].wait);
    const mid = zoneAt(SEED, PHASES[0].wait + PHASES[0].shrink / 2);
    expect(mid.shrinking).toBe(true);
    expect(mid.r).toBeCloseTo((START_R + PHASES[0].r) / 2, 5);
    let last = Infinity;
    for (let t = 0; t <= MATCH_S + 5; t += 0.5) {
      const z = zoneAt(SEED, t);
      expect(z.r).toBeLessThanOrEqual(last + 1e-9);
      last = z.r;
    }
    expect(zoneAt(SEED, MATCH_S + 1).r).toBe(0);
  });

  it("knows who is outside", () => {
    const z = zoneAt(SEED, 0);
    expect(outside(z, 0, 0)).toBe(false);
    expect(outside(z, 400, 0)).toBe(true);
  });

  it("puts the same crates in the same places on the streets", () => {
    const a = crates(SEED, CRATE_COUNT, 40, 180);
    expect(a).toEqual(crates(SEED, CRATE_COUNT, 40, 180));
    expect(a).toHaveLength(CRATE_COUNT);
    const lines = streetLines(40, 180);
    expect(lines).toContain(-20);
    expect(lines).toContain(20);
    for (const c of a) {
      const onX = lines.some((s) => Math.abs(c.x - s) <= 2);
      const onZ = lines.some((s) => Math.abs(c.z - s) <= 2);
      expect(onX || onZ).toBe(true);
      expect(Math.abs(c.x)).toBeLessThan(180);
      expect(Math.abs(c.z)).toBeLessThan(180);
    }
  });

  it("loot follows the table", () => {
    const counts = new Map<string, number>();
    for (let i = 0; i < 1000; i++) {
      const k = pickLoot(i / 1000);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    for (const [k] of LOOT_TABLE) expect(counts.get(k)).toBeGreaterThan(0);
  });

  it("bots fill the field and stand aside for a full room", () => {
    expect(botsFor(1, false)).toBe(FIELD - 1);
    expect(botsFor(3, false)).toBe(FIELD - 3);
    expect(botsFor(14, false)).toBe(0);
    expect(botsFor(1, true)).toBeLessThan(botsFor(1, false));
  });

  it("drop spots are spread out and the same everywhere", () => {
    const n = 10;
    const spots = Array.from({ length: n }, (_, i) => dropSpot(SEED, i, n));
    expect(spots).toEqual(Array.from({ length: n }, (_, i) => dropSpot(SEED, i, n)));
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      expect(Math.hypot(spots[i].x - spots[j].x, spots[i].z - spots[j].z)).toBeGreaterThan(3);
    }
  });

  it("the lowest id runs the bots", () => {
    expect(hostOf(["p-zz", "p-aa", "p-mm"])).toBe("p-aa");
    expect(hostOf([])).toBeNull();
  });
});
