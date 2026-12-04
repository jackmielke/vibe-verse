import { describe, expect, it } from "vitest";
import { DAILY, dayLabel, pickDaily, toEpisode, type DailyEpisode } from "@/whatsnew/daily";
import { existsSync, readdirSync } from "node:fs";

const ep = (date: string): DailyEpisode => ({ date, title: "t", video: "/v.mp4", poster: "/p.jpg", writeup: [] });

describe("The Daily", () => {
  it("pops up once a day, for a fresh episode nobody here has watched", () => {
    const list = [ep("2026-12-03"), ep("2026-12-02")];
    expect(pickDaily(list, "2026-12-03", null, null)?.date).toBe("2026-12-03");
    // A new film the same afternoon still shows after the morning one.
    expect(pickDaily(list, "2026-12-03", "2026-12-03", "2026-12-02")?.date).toBe("2026-12-03");
    expect(pickDaily(list, "2026-12-04", "2026-12-03", "2026-12-03")).toBeNull();
    expect(pickDaily(list, "2026-12-04", "2026-12-03", "2026-12-02")?.date).toBe("2026-12-03");
    expect(pickDaily(list, "2026-12-09", null, null)).toBeNull();
    expect(pickDaily([], "2026-12-03", null, null)).toBeNull();
  });

  it("labels the day honestly", () => {
    expect(dayLabel("2026-12-04", "2026-12-04")).toBe("Today");
    expect(dayLabel("2026-12-03", "2026-12-04")).toBe("Yesterday");
    expect(dayLabel("2026-12-02", "2026-12-04")).toBe("Wednesday");
  });

  it("every file in src/whatsnew/daily is a valid episode", () => {
    // A file missing date, video or poster is dropped silently at runtime,
    // which is how the Dec 4 film never showed. Fail loudly here instead.
    const files = readdirSync("src/whatsnew/daily").filter((f) => f.endsWith(".json"));
    expect(DAILY.map((e) => `${e.date}.json`).sort()).toEqual(files.sort());
  });

  it("drops malformed files", () => {
    expect(toEpisode({ date: "Dec 3", title: "x", video: "a", poster: "b" })).toBeNull();
    expect(toEpisode({ date: "2026-12-03", title: "", video: "a", poster: "b" })).toBeNull();
  });

  it("every episode's video and poster are in public/", () => {
    expect(DAILY.length).toBeGreaterThan(0);
    for (const e of DAILY) {
      expect(existsSync(`public${e.video}`), e.video).toBe(true);
      expect(existsSync(`public${e.poster}`), e.poster).toBe(true);
      expect(e.writeup.join(" ")).not.toMatch(/—/);
    }
  });
});
