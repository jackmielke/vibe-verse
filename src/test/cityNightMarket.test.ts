import { describe, expect, it } from "vitest";
import {
  ADVICE_LINES,
  FLOAT_LIFE,
  FOOD_LINES,
  FORTUNE_LINES,
  GLOVE_LINES,
  MARKET,
  MARKET_HALF,
  MARKET_RESERVE,
  SPAWN,
  STALLS,
  STALL_D,
  STALL_W,
  floatAt,
  inMarket,
  nearestStall,
  pickLine,
  standAt,
} from "@/city/nightMarket/layout";

const PITCH = 40; // block 28 + street 12, grid 9 centred on cell 4

describe("the Night Market", () => {
  it("sits exactly on its reserved block, west of Chinatown", () => {
    expect((MARKET_RESERVE.gx - 4) * PITCH).toBe(MARKET.x);
    expect((MARKET_RESERVE.gz - 4) * PITCH).toBe(MARKET.z);
    // Chinatown takes blocks (2,3) and (3,3) and the street x = -60 between them.
    expect(MARKET.x + 14).toBeLessThan(-94);
  });

  it("keeps every stall inside the kerb", () => {
    const kerb = 14 - 0.36;
    for (const s of STALLS) {
      for (const [lx, lz] of [[-STALL_W / 2, 0.6], [STALL_W / 2, 0.6], [-STALL_W / 2, -STALL_D], [STALL_W / 2, -STALL_D]]) {
        const x = s.x + lx * Math.cos(s.face) + lz * Math.sin(s.face);
        const z = s.z - lx * Math.sin(s.face) + lz * Math.cos(s.face);
        expect(Math.abs(x - MARKET.x), s.id).toBeLessThan(kerb);
        expect(Math.abs(z - MARKET.z), s.id).toBeLessThan(kerb);
      }
    }
  });

  it("has a day self and a night self for every stall, all different", () => {
    const names = new Set<string>();
    for (const s of STALLS) {
      expect(s.day.name).not.toBe(s.night.name);
      names.add(s.day.name);
      names.add(s.night.name);
    }
    expect(names.size).toBe(STALLS.length * 2);
    expect(STALLS.find((s) => s.id === "gloves")?.night.name).toBe("Glow Gloves");
  });

  it("finds the stall you are standing at, and nothing from the aisle's middle", () => {
    for (const s of STALLS) expect(nearestStall(standAt(s).x, standAt(s).z)?.id).toBe(s.id);
    expect(nearestStall(MARKET.x, MARKET.z + 4)).toBeNull();
    expect(inMarket(SPAWN.x, SPAWN.z)).toBe(true);
    expect(inMarket(MARKET.x + MARKET_HALF + 5, MARKET.z)).toBe(false);
  });

  it("has lines for every food stall by day and night, and no em dashes anywhere", () => {
    const all: string[] = [...ADVICE_LINES, ...FORTUNE_LINES, ...Object.values(GLOVE_LINES)];
    for (const v of Object.values(FOOD_LINES)) {
      expect(v.day.length).toBeGreaterThan(1);
      expect(v.night.length).toBeGreaterThan(1);
      all.push(...v.day, ...v.night);
    }
    for (const s of STALLS) all.push(s.day.name, s.night.name, s.day.verb, s.night.verb);
    for (const l of all) expect(l.includes("—"), l).toBe(false);
    expect(pickLine(["a", "b"], -1)).toBe("b");
  });

  it("lets lanterns rise and fade out", () => {
    const a = floatAt(0, 2, 0, 0.5, 3, false);
    const b = floatAt(0, 2, 0, 30, 3, false);
    expect(b.y).toBeGreaterThan(a.y + 20);
    expect(floatAt(0, 2, 0, FLOAT_LIFE, 3, false).fade).toBe(0);
    expect(floatAt(0, 2, 0, 20, 3, true).y).toBeGreaterThan(b.y - 10);
  });
});
