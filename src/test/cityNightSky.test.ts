import { describe, expect, it } from "vitest";
import { altAz, apply3, eqToWorld, eqVec, issAt, ISS_EVERY, moonIllumination, planetEq, raDec, showerAt } from "@/city/nightSky/astro";
import { CONSTELLATIONS, LINES, NAV_STARS, STARS } from "@/city/nightSky/catalog";

// 9 PM Pacific, Dec 22 2026.
const NIGHT = Date.UTC(2026, 11, 23, 5, 0);
const sky = (ra: number, dec: number, ms = NIGHT) => altAz(apply3(eqToWorld(ms), eqVec(ra, dec)));

describe("Vibe City's real night sky", () => {
  it("keeps Polaris over the north horizon at San Francisco's latitude, all night", () => {
    for (const h of [0, 3, 6, 9]) {
      const p = sky(37.95, 89.26, NIGHT + h * 3600e3);
      expect(Math.abs(p.alt - 37.77)).toBeLessThan(1.2);
      expect(Math.min(p.az, 360 - p.az)).toBeLessThan(1.5);
    }
  });

  it("has Sirius rising in the east-south-east on a December evening", () => {
    const s = sky(101.29, -16.72);
    expect(s.alt).toBeGreaterThan(5);
    expect(s.alt).toBeLessThan(25);
    expect(s.az).toBeGreaterThan(110);
    expect(s.az).toBeLessThan(140);
  });

  it("matches the almanac's Moon phases", () => {
    expect(moonIllumination(Date.UTC(2026, 11, 24, 1, 28))).toBeGreaterThan(0.99); // full
    expect(moonIllumination(Date.UTC(2026, 11, 9, 0, 52))).toBeLessThan(0.01); // new
  });

  it("puts Jupiter in Leo and Saturn in Pisces in late 2026", () => {
    const j = raDec(planetEq("Jupiter", NIGHT));
    const s = raDec(planetEq("Saturn", NIGHT));
    expect(j.ra).toBeGreaterThan(135);
    expect(j.ra).toBeLessThan(165);
    expect(s.ra < 30 || s.ra > 350).toBe(true);
  });

  it("carries all 57 navigational stars plus Polaris, with constellation figures", () => {
    expect(NAV_STARS).toHaveLength(58);
    expect(new Set(NAV_STARS.map((n) => n[0])).size).toBe(58);
    expect(STARS.length / 4).toBeGreaterThan(2000);
    expect(LINES.length % 4).toBe(0);
    expect(CONSTELLATIONS.map((c) => c[0])).toContain("Orion");
  });

  it("flies the ISS over in a pass every quarter hour, the same for everybody", () => {
    const start = Math.floor(NIGHT / ISS_EVERY) * ISS_EVERY;
    const mid = issAt(start + 150_000)!;
    expect(mid).not.toBeNull();
    expect(mid.dir[1]).toBeGreaterThan(0.3);
    expect(issAt(start + 6 * 60_000)).toBeNull();
    expect(issAt(start + 150_000)!.dir).toEqual(mid.dir);
  });

  it("knows the Ursids peak on Dec 22 and nothing is on in early March", () => {
    expect(showerAt(Date.UTC(2026, 11, 22, 12))?.shower.name).toBe("Ursids");
    expect(showerAt(Date.UTC(2026, 2, 5))).toBeNull();
  });
});
