/**
 * Holidays on Vibe City and the Vibe Day Parade: which holiday it is, that the
 * old Thanksgiving switch is still honoured, and that the parade walks its
 * route the same way on every machine. The look is checked in a browser
 * (`scripts/city-holiday.mjs`); these pin what a screenshot cannot.
 */
import { describe, expect, it } from "vitest";
import { loadHoliday, loadParade, seasonFor } from "@/city/holiday";
import { LINEUP, PARADE_ROUTE, paradeD, paradeScale, paradeTimeFor, paradeX } from "@/city/parade";

const store = (o: Record<string, string>) => (k: string) => o[k] ?? null;

describe("which holiday it is", () => {
  it("follows the calendar when nobody has chosen", () => {
    expect(seasonFor(new Date(2026, 10, 26))).toBe("thanksgiving");
    expect(seasonFor(new Date(2026, 10, 19))).toBe("off");
    expect(seasonFor(new Date(2026, 11, 1))).toBe("christmas");
    expect(seasonFor(new Date(2027, 0, 6))).toBe("christmas");
    expect(seasonFor(new Date(2027, 0, 7))).toBe("off");
    expect(loadHoliday("", new Date(2026, 11, 20), store({}))).toBe("christmas");
  });

  it("remembers a choice, and the URL beats it", () => {
    const s = store({ "city.holiday": "christmas" });
    expect(loadHoliday("", new Date(2026, 6, 4), s)).toBe("christmas");
    expect(loadHoliday("?holiday=thanksgiving", new Date(2026, 6, 4), s)).toBe("thanksgiving");
    expect(loadHoliday("?thanksgiving", new Date(2026, 6, 4), s)).toBe("thanksgiving");
    expect(loadHoliday("?christmas", new Date(2026, 6, 4), s)).toBe("christmas");
    expect(loadHoliday("?thanksgiving=off", new Date(2026, 10, 26), s)).toBe("off");
  });

  it("still honours somebody who switched Thanksgiving off before the menu existed", () => {
    expect(loadHoliday("", new Date(2026, 10, 26), store({ "city.thanks": "off" }))).toBe("off");
    // ...but only for Thanksgiving: December is still Christmas.
    expect(loadHoliday("", new Date(2026, 11, 5), store({ "city.thanks": "off" }))).toBe("christmas");
  });

  it("keeps the parade off until somebody turns it on", () => {
    expect(loadParade("", store({}))).toBe(false);
    expect(loadParade("", store({ "city.parade": "on" }))).toBe(true);
    expect(loadParade("?parade", store({}))).toBe(true);
    expect(loadParade("?parade=off", store({ "city.parade": "on" }))).toBe(false);
  });
});

describe("the parade", () => {
  const len = PARADE_ROUTE.x1 - PARADE_ROUTE.x0;

  it("walks east down the route at its own pace and wraps at the end", () => {
    expect(paradeX(0, 0)).toBe(PARADE_ROUTE.x0);
    expect(paradeX(10, 0)).toBeCloseTo(PARADE_ROUTE.x0 + 10 * PARADE_ROUTE.speed);
    const lap = len / PARADE_ROUTE.speed;
    expect(paradeX(lap + 3, 2)).toBeCloseTo(paradeX(3, 2));
    for (let t = 0; t < lap; t += 7) for (let i = 0; i < LINEUP.length; i++) {
      const x = paradeX(t, i);
      expect(x).toBeGreaterThanOrEqual(PARADE_ROUTE.x0);
      expect(x).toBeLessThan(PARADE_ROUTE.x1);
    }
  });

  it("keeps the lineup in order and evenly spaced", () => {
    const t = 1234.5;
    for (let i = 1; i < LINEUP.length; i++) {
      const gap = (paradeD(t, i - 1) - paradeD(t, i) + len) % len;
      expect(gap).toBeCloseTo(len / LINEUP.length);
    }
  });

  it("grows out of the start arch and shrinks into the finish", () => {
    expect(paradeScale(0)).toBe(0);
    expect(paradeScale(len)).toBe(0);
    expect(paradeScale(len / 2)).toBe(1);
    expect(paradeScale(5)).toBeGreaterThan(0);
    expect(paradeScale(5)).toBeLessThan(1);
  });

  it("can be sought: the time a unit stands at a spot puts it there", () => {
    for (let i = 0; i < LINEUP.length; i++) {
      expect(paradeX(paradeTimeFor(i, -50), i)).toBeCloseTo(-50);
    }
  });

  it("is all original characters, with no other parade's name on it", () => {
    const names = LINEUP.map((u) => u.name).join(" ").toLowerCase();
    expect(names).not.toMatch(/macy/);
    expect(LINEUP.filter((u) => u.kind === "balloon").length).toBeGreaterThanOrEqual(4);
    expect(LINEUP.some((u) => u.kind === "band")).toBe(true);
    expect(LINEUP.some((u) => u.kind === "float")).toBe(true);
  });
});
