import { describe, expect, it } from "vitest";
import { lookFromRow, moodFromRows } from "@/city/loader/mood";

/* The loading screen has to read the shared sky exactly the way City.tsx
   does, or it shows a sunset and then drops you into night. */
describe("city loader mood", () => {
  it("reads the look the way the city does", () => {
    expect(lookFromRow({ day: true, look: "sunset" })).toBe("sunset");
    expect(lookFromRow({ day: false, look: "aurora" })).toBe("aurora");
    // An old client wrote only `day`, or a look that disagrees with it.
    expect(lookFromRow({ day: true })).toBe("day");
    expect(lookFromRow({ day: false, look: "sunset" })).toBe("night");
    expect(lookFromRow(null)).toBe("night");
  });

  it("only counts weather that has not worn off", () => {
    const now = 1_000_000;
    const rows = [
      { key: "time_mode", value: { day: true, look: "day" } },
      { key: "weather", value: { kind: "snow", until: now + 60_000 } },
    ];
    expect(moodFromRows(rows, now)).toEqual({ look: "day", weather: "snow" });
    const stale = [{ key: "weather", value: { kind: "snow", until: now - 1 } }];
    expect(moodFromRows(stale, now)).toEqual({ look: "night", weather: "clear" });
  });
});
