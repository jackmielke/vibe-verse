/**
 * Holidays on Vibe City and the Vibe Day Parade: which holiday it is (the same
 * for everybody), that God mode's weather is shared and wears off, and that the parade walks its
 * route the same way on every machine. The look is checked in a browser
 * (`scripts/city-holiday.mjs`); these pin what a screenshot cannot.
 */
import { describe, expect, it } from "vitest";
import { holidayPinned, loadHoliday, loadParade, parseSharedHoliday, seasonFor } from "@/city/holiday";
import { WEATHER_HOLD_MS, sharedWeatherRow, weatherExpiresIn, weatherFromRow } from "@/city/sharedWeather";
import { LINEUP, PARADE_ROUTE, paradeD, paradeScale, paradeTimeFor, paradeX } from "@/city/parade";

const utc = (y: number, m: number, d: number, h = 12) => new Date(Date.UTC(y, m, d, h));

describe("which holiday it is", () => {
  it("follows the calendar when nobody has chosen", () => {
    expect(seasonFor(utc(2026, 10, 26))).toBe("thanksgiving");
    expect(seasonFor(utc(2026, 10, 19))).toBe("off");
    expect(seasonFor(utc(2026, 11, 1))).toBe("christmas");
    expect(seasonFor(utc(2027, 0, 6))).toBe("christmas");
    expect(seasonFor(utc(2027, 0, 7))).toBe("off");
    expect(loadHoliday("", utc(2026, 11, 20))).toBe("christmas");
  });

  it("reads the calendar in UTC, so two time zones agree on the day", () => {
    // 04:17 UTC on Dec 2 is still Dec 1 in California and Dec 2 in Berlin.
    expect(seasonFor(new Date("2026-12-02T04:17:00Z"))).toBe("christmas");
    // The last minute of November in UTC is Thanksgiving for everybody.
    expect(seasonFor(new Date("2026-11-30T23:59:00Z"))).toBe("thanksgiving");
  });

  it("follows the world's shared choice, and the URL beats it", () => {
    const shared = parseSharedHoliday({ holiday: "thanksgiving", parade: true });
    expect(loadHoliday("", utc(2026, 11, 20), shared)).toBe("thanksgiving");
    expect(loadHoliday("?holiday=christmas", utc(2026, 11, 20), shared)).toBe("christmas");
    expect(loadHoliday("?christmas", utc(2026, 6, 4))).toBe("christmas");
    expect(loadHoliday("?thanksgiving=off", utc(2026, 10, 26))).toBe("off");
    expect(loadHoliday("", utc(2026, 11, 20), parseSharedHoliday({ holiday: "auto" }))).toBe("christmas");
    expect(holidayPinned("?holiday=off")).toBe(true);
    expect(holidayPinned("?parade")).toBe(true);
    expect(holidayPinned("?room=x")).toBe(false);
  });

  it("ignores whatever this device once saved for itself", () => {
    // The old per-device choice is what split one city into two: it must not count.
    localStorage.setItem("city.holiday", "off");
    localStorage.setItem("city.parade", "on");
    expect(loadHoliday("", utc(2026, 11, 5))).toBe("christmas");
    expect(loadParade("")).toBe(false);
    localStorage.clear();
  });

  it("rejects a malformed shared row", () => {
    expect(parseSharedHoliday(null)).toBeNull();
    expect(parseSharedHoliday({ holiday: "halloween" })).toBeNull();
    expect(parseSharedHoliday("christmas")).toBeNull();
  });

  it("keeps the parade off until somebody turns it on", () => {
    expect(loadParade("")).toBe(false);
    expect(loadParade("", { holiday: "christmas", parade: true })).toBe(true);
    expect(loadParade("?parade")).toBe(true);
    expect(loadParade("?parade=off", { holiday: "christmas", parade: true })).toBe(false);
  });
});

describe("God mode weather is shared and wears off", () => {
  it("lasts its hold and then reads as clear for everybody", () => {
    const row = sharedWeatherRow("snow", 1000);
    expect(weatherFromRow(row, 1000)).toBe("snow");
    expect(weatherFromRow(row, 1000 + WEATHER_HOLD_MS - 1)).toBe("snow");
    expect(weatherFromRow(row, 1000 + WEATHER_HOLD_MS + 1)).toBe("clear");
    expect(weatherExpiresIn(row, 1000)).toBe(WEATHER_HOLD_MS);
    expect(weatherExpiresIn(sharedWeatherRow("clear", 1000), 1000)).toBeNull();
  });

  it("treats anything unknown as clear", () => {
    expect(weatherFromRow(null)).toBe("clear");
    expect(weatherFromRow({ kind: "hail", until: Date.now() + 1e6 })).toBe("clear");
    expect(weatherFromRow({ kind: "rain" })).toBe("clear");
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
