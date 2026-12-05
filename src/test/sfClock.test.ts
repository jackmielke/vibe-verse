import { describe, expect, it } from "vitest";
import { clockCover, clockSky, effectiveSky, sunAt, sunTimes } from "@/city/sfClock";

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
    expect(clockSky(pst(2026, 12, 5, 3)).look).toBe("night");
    const dawn = clockSky(pst(2026, 12, 5, 7, 10));
    expect(dawn).toMatchObject({ look: "sunset", dawn: true });
    expect(clockSky(pst(2026, 12, 5, 12)).look).toBe("day");
    const dusk = clockSky(pst(2026, 12, 5, 16, 50));
    expect(dusk).toMatchObject({ look: "sunset", dawn: false });
    expect(clockSky(pst(2026, 12, 5, 19)).look).toBe("night");
    expect(clockCover(pst(2026, 12, 5, 7, 10))).toBe("sunrise");
    expect(clockCover(pst(2026, 12, 5, 16, 50))).toBe("sunset");
  });

  it("keeps summer hours too", () => {
    // June 21: the sun is up at 8 PM PDT (03:00 UTC next day) in golden hour.
    expect(clockSky(Date.UTC(2026, 5, 22, 3, 0)).look).toBe("sunset");
    expect(sunAt(Date.UTC(2026, 5, 21, 20, 0)).elevation).toBeGreaterThan(70);
  });

  it("lets a God mode pick hold, then lets go", () => {
    const now = pst(2026, 12, 5, 12);
    expect(effectiveSky({ day: false, look: "aurora", until: now + 1000 }, now)).toMatchObject({ look: "aurora", source: "override" });
    expect(effectiveSky({ day: false, look: "aurora", until: now - 1 }, now)).toMatchObject({ look: "day", source: "clock" });
    expect(effectiveSky({ day: false, look: "night" }, now)).toMatchObject({ look: "day", source: "clock" });
  });
});
