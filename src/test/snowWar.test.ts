import { describe, expect, it } from "vitest";
import { BATTLE_S, FIELD, PERIOD_S, WARN_S, WRAP_S, fortSide, forceOffset, inField, outcomeOf, rng, warClock } from "@/city/snowwar/schedule";

const P = PERIOD_S * 1000;

describe("Snow War schedule", () => {
  it("walks warning, battle, wrap, quiet in one hourly cycle", () => {
    expect(PERIOD_S).toBe(3600);
  });

  it("walks the phases in order", () => {
    const base = 1_800_000_000_000 - (1_800_000_000_000 % P);
    expect(warClock(base + 1000).phase).toBe("warning");
    expect(warClock(base + (WARN_S + 1) * 1000).phase).toBe("battle");
    expect(warClock(base + (WARN_S + BATTLE_S + 1) * 1000).phase).toBe("wrap");
    expect(warClock(base + (WARN_S + BATTLE_S + WRAP_S + 1) * 1000).phase).toBe("quiet");
    expect(warClock(base + P - 1000).phase).toBe("quiet");
    expect(warClock(base + P + 1000).id).toBe(base + P);
  });

  it("is the same war for everybody at the same moment", () => {
    const t = 1_800_000_123_456;
    expect(warClock(t)).toEqual(warClock(t));
    expect(warClock(t).id % P).toBe(0);
  });

  it("counts down to the next battle", () => {
    const base = 1_800_000_000_000 - (1_800_000_000_000 % P);
    expect(warClock(base).untilNext).toBeCloseTo(WARN_S);
    expect(warClock(base + (WARN_S + 10) * 1000).untilNext).toBe(0);
    const q = warClock(base + (WARN_S + BATTLE_S + WRAP_S) * 1000);
    expect(q.untilNext).toBeCloseTo(PERIOD_S - WARN_S - BATTLE_S - WRAP_S + WARN_S);
  });

  it("opens waves in order through the battle", () => {
    const base = 1_800_000_000_000 - (1_800_000_000_000 % P);
    const at = (bt: number) => warClock(base + (WARN_S + bt) * 1000).wave;
    expect(at(1)).toBe(0);
    expect(at(150)).toBe(1);
    expect(at(300)).toBe(2);
  });

  it("?snowwar pulls a battle to a few seconds away, from any moment", () => {
    for (const now of [1_800_000_000_000, 1_800_000_777_000, 1_800_001_111_111]) {
      const c = warClock(now, forceOffset(now, null, 8));
      expect(c.phase).toBe("warning");
      expect(c.left).toBeCloseTo(8, 3);
      expect(warClock(now, forceOffset(now, "battle")).phase).toBe("battle");
      expect(warClock(now, forceOffset(now, "wave3")).wave).toBe(1);
      expect(warClock(now + 3000, forceOffset(now, "wave3")).wave).toBe(2);
      expect(warClock(now, forceOffset(now, "wrap")).phase).toBe("wrap");
    }
  });

  it("decides the outcome", () => {
    expect(outcomeOf(0, 0, true)).toBe("victory");
    expect(outcomeOf(10, 1, false)).toBe("held");
    expect(outcomeOf(10, 0, false)).toBe("frozen");
    expect(outcomeOf(10, 2, true)).toBe("frozen");
  });

  it("lays the field out on the parade street, forts east of the plaza line", () => {
    expect(inField(50, FIELD.z)).toBe(true);
    expect(inField(50, FIELD.z + 20)).toBe(false);
    for (const fx of FIELD.forts) expect(fx).toBeGreaterThan(FIELD.lineX);
    expect(FIELD.fortressX).toBeGreaterThan(Math.max(...FIELD.forts));
    expect(fortSide(0)).toBe(-fortSide(1));
    // Clear of the Zoo (x 215 to 390) and the Airport (x -300 to -60, z < -210).
    expect(FIELD.x1).toBeLessThan(215);
    expect(FIELD.x0).toBeGreaterThan(-60);
  });

  it("seeds the same layout on every client", () => {
    const a = rng(42);
    const b = rng(42);
    for (let i = 0; i < 5; i++) expect(a()).toBe(b());
  });
});
