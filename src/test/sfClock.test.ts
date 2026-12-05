import { describe, expect, it } from "vitest";
import { AURORA_SHARE, auroraWindow, clockCover, clockSky, effectiveSky, holdUntil, sunAt, sunTimes } from "@/city/sfClock";

/* Real San Francisco times, so a slip in the solar maths shows up as minutes. */
const pst = (y: number, mo: number, d: number, h: number, mi = 0) => Date.UTC(y, mo - 1, d, h + 8, mi);

describe("San Francisco clock", () => {
  it("finds the real sunrise and sunset", () => {
    // Dec 5 2026: sunrise about 7:12 AM, sunset about 4:51 PM PST.
    const { sunrise, sunset } = sunTimes(pst(2026, 12, 5, 0, 0));
    expect(Math.abs(sunrise! - pst(2026, 12, 5, 7, 12))).toBeLessThan(6 * 60_000);
    expect(Math.abs(sunset! - pst(2026, 12, 5, 16, 51))).toBeLessThan(6 * 60_000);
  });

  it("walks through the day", () => {
    expect(["night", "aurora"]).toContain(clockSky(pst(2026, 12, 5, 3)).look);
    const dawn = clockSky(pst(2026, 12, 5, 7, 10));
    expect(dawn).toMatchObject({ look: "sunset", dawn: true });
    expect(clockSky(pst(2026, 12, 5, 12)).look).toBe("day");
    const dusk = clockSky(pst(2026, 12, 5, 16, 50));
    expect(dusk).toMatchObject({ look: "sunset", dawn: false });
    expect(["night", "aurora"]).toContain(clockSky(pst(2026, 12, 5, 19)).look);
    expect(clockCover(pst(2026, 12, 5, 7, 10))).toBe("sunrise");
    expect(clockCover(pst(2026, 12, 5, 16, 50))).toBe("sunset");
  });

  it("keeps summer hours too", () => {
    // June 21: the sun is up at 8 PM PDT (03:00 UTC next day) in golden hour.
    expect(clockSky(Date.UTC(2026, 5, 22, 3, 0)).look).toBe("sunset");
    expect(sunAt(Date.UTC(2026, 5, 21, 20, 0)).elevation).toBeGreaterThan(70);
  });

  it("puts the aurora out for a quarter of every night", () => {
    for (let night = 0; night < 10; night++) {
      const mid = pst(2026, 12, 5 + night, 23);
      const w = auroraWindow(mid)!;
      expect(w).not.toBeNull();
      // Every device lands on the same window from anywhere in the night.
      expect(auroraWindow(pst(2026, 12, 5 + night, 18, 30))).toEqual(w);
      let on = 0;
      let total = 0;
      for (let t = pst(2026, 12, 5 + night, 12); t < pst(2026, 12, 6 + night, 12); t += 5 * 60_000) {
        const c = clockSky(t);
        if (c.look === "night" || c.look === "aurora") total++;
        if (c.look === "aurora") on++;
      }
      expect(Math.abs(on / total - AURORA_SHARE)).toBeLessThan(0.03);
    }
    expect(clockCover(auroraWindow(pst(2026, 12, 5, 23))!.start + 60_000)).toBe("night");
  });

  it("lets a pick go at the next sunrise or sunset", () => {
    // Day picked at 4:30 PM: golden hour starts about 4:10, so pick at 3:55 PM.
    const at = pst(2026, 12, 5, 15, 55);
    const until = holdUntil(at);
    expect(until).toBeLessThan(at + 30 * 60_000);
    expect(clockSky(until).look).toBe("sunset");
    expect(effectiveSky({ day: false, look: "night", until: at + 30 * 60_000, at }, until + 1000).source).toBe("clock");
    // At noon nothing changes for hours, so the full half hour holds.
    expect(holdUntil(pst(2026, 12, 5, 12))).toBe(pst(2026, 12, 5, 12) + 30 * 60_000);
  });

  it("lets a God mode pick hold, then lets go", () => {
    const now = pst(2026, 12, 5, 12);
    expect(effectiveSky({ day: false, look: "aurora", until: now + 1000 }, now)).toMatchObject({ look: "aurora", source: "override" });
    expect(effectiveSky({ day: false, look: "aurora", until: now - 1 }, now)).toMatchObject({ look: "day", source: "clock" });
    expect(effectiveSky({ day: false, look: "night" }, now)).toMatchObject({ look: "day", source: "clock" });
  });
});
