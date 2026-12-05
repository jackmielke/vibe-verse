import { describe, expect, it } from "vitest";
import { lookFromRow, moodFromRows } from "@/city/loader/mood";
import { clockSky } from "@/city/sfClock";

/* The loading screen has to read the shared sky exactly the way City.tsx
   does, or it shows a sunset and then drops you into night. */
describe("city loader mood", () => {
  // 2026-12-05 21:00 UTC is 1 PM in San Francisco: broad daylight.
  const noonish = Date.UTC(2026, 11, 5, 21, 0);
  // 2026-12-06 07:00 UTC is 11 PM in San Francisco.
  const late = Date.UTC(2026, 11, 6, 7, 0);

  it("reads a God mode pick while it holds", () => {
    expect(lookFromRow({ day: true, look: "sunset", until: late + 1 }, late)).toBe("sunset");
    expect(lookFromRow({ day: false, look: "aurora", until: noonish + 1 }, noonish)).toBe("aurora");
    // A look that disagrees with its day flag falls back to plain day or night.
    expect(lookFromRow({ day: false, look: "sunset", until: late + 1 }, late)).toBe("night");
  });

  it("follows San Francisco's sun otherwise", () => {
    // Old rows (no until), expired picks and no row at all.
    expect(lookFromRow({ day: false, look: "aurora" }, noonish)).toBe("day");
    expect(lookFromRow({ day: true, look: "day", until: late - 1 }, late)).toBe(clockSky(late).look);
    expect(["night", "aurora"]).toContain(lookFromRow(null, late));
  });

  it("only counts weather that has not worn off", () => {
    const now = noonish;
    const rows = [
      { key: "time_mode", value: { day: false, look: "night", until: now + 60_000 } },
      { key: "weather", value: { kind: "snow", until: now + 60_000 } },
    ];
    expect(moodFromRows(rows, now)).toEqual({ look: "night", weather: "snow", until: now + 60_000 });
    const stale = [{ key: "weather", value: { kind: "snow", until: now - 1 } }];
    expect(moodFromRows(stale, now)).toEqual({ look: clockSky(now).look, weather: "clear" });
  });
});
