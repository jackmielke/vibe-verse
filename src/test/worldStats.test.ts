import { describe, expect, it } from "vitest";
import { worldForLocation, overall, formatHours, shouldAskRating, RATE_GAP_MS, type WorldStatsRow } from "@/lib/worldStats";
import { PLAYABLE } from "@/worlds/registry";

const row = (o: Partial<WorldStatsRow>): WorldStatsRow => ({
  world_key: "x", play_seconds: 0, players: 0, sessions: 0, fps_sum: 0, fps_n: 0,
  lore_sum: 0, lore_n: 0, fun_sum: 0, fun_n: 0, smooth_sum: 0, smooth_n: 0, ...o,
});

describe("worldStats", () => {
  it("resolves every playable world from its own route", () => {
    for (const w of PLAYABLE) {
      const [path, q] = w.route.split("?");
      expect(worldForLocation(path, q ? `?${q}` : "")?.key, w.route).toBe(w.key);
    }
  });
  it("does not count the app's own pages", () => {
    for (const p of ["/", "/scores", "/auth/callback", "/admin/games"]) expect(worldForLocation(p)).toBeUndefined();
  });
  it("keys are valid for the database check", () => {
    for (const w of PLAYABLE) expect(w.key).toMatch(/^[a-z0-9][a-z0-9-]{0,47}$/);
  });
  it("averages only the criteria with votes", () => {
    expect(overall(row({}))).toBeNull();
    expect(overall(row({ fun_sum: 8, fun_n: 2 }))).toBe(4);
    expect(overall(row({ fun_sum: 8, fun_n: 2, lore_sum: 2, lore_n: 1 }))).toBe(3);
  });
  it("formats hours", () => {
    expect(formatHours(0)).toBe("0");
    expect(formatHours(90)).toBe("2m");
    expect(formatHours(5400)).toBe("1.5h");
  });
});

describe("scoreboard featured worlds", () => {
  it("every featured key is a playable world", async () => {
    const { FEATURED_KEYS } = await import("@/pages/Scores");
    for (const k of FEATURED_KEYS) expect(PLAYABLE.some((w) => w.key === k), k).toBe(true);
  });
});

describe("shouldAskRating", () => {
  const base = {
    pathname: "/",
    pending: "city",
    visits: 3,
    lastShownAt: 0,
    now: 10 * 24 * 3600e3,
    rated: false,
    snoozed: false,
  };
  it("asks on the front page after a played world on a return visit", () => {
    expect(shouldAskRating(base)).toBe(true);
  });
  it("never on a first visit", () => {
    expect(shouldAskRating({ ...base, visits: 1 })).toBe(false);
  });
  it("only on the front page", () => {
    expect(shouldAskRating({ ...base, pathname: "/scores" })).toBe(false);
    expect(shouldAskRating({ ...base, pathname: "/city" })).toBe(false);
  });
  it("needs a world played this visit", () => {
    expect(shouldAskRating({ ...base, pending: null })).toBe(false);
  });
  it("at most once a day", () => {
    expect(shouldAskRating({ ...base, lastShownAt: base.now - RATE_GAP_MS + 1000 })).toBe(false);
    expect(shouldAskRating({ ...base, lastShownAt: base.now - RATE_GAP_MS })).toBe(true);
  });
  it("respects rated and snoozed", () => {
    expect(shouldAskRating({ ...base, rated: true })).toBe(false);
    expect(shouldAskRating({ ...base, snoozed: true })).toBe(false);
  });
});
