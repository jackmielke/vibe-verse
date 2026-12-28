import { describe, expect, it } from "vitest";
import {
  BLOCKS,
  FAILED_TTL_MS,
  HEIGHT,
  MAX_SITES,
  RADIUS,
  arrivedIn,
  blockSlot,
  cleanSite,
  mergeSites,
  placeAhead,
  shortWhat,
  signLines,
  stageOf,
  type BuildSite,
} from "@/city/buildSites/layout";

const ID = "1f2e3d4c-5b6a-4789-8abc-def012345678";
const site = (o: Partial<BuildSite> = {}): BuildSite => ({
  id: ID, by: "Kai", what: "a giant rubber duck", x: 10, y: 0, z: -20, at: 1_000_000, u: 1_000_000, status: "running", ...o,
});

describe("build sites", () => {
  it("cleans what comes off the wire", () => {
    expect(cleanSite(site())).toMatchObject({ id: ID, by: "Kai" });
    expect(cleanSite({ ...site(), id: "<script>" })).toBeNull();
    expect(cleanSite({ ...site(), x: 1e9 })).toBeNull();
    expect(cleanSite({ ...site(), status: "exploded" })).toBeNull();
    expect(cleanSite({ ...site(), what: "x".repeat(500) })!.what.length).toBeLessThanOrEqual(90);
  });

  it("merges by id, newer wins, never goes backward, keeps the first place", () => {
    const now = 1_100_000;
    let s = mergeSites([], [site()], now);
    s = mergeSites(s, [site({ u: 1_050_000, step: "Claude is testing", x: 999 })], now);
    expect(s).toHaveLength(1);
    expect(s[0].step).toBe("Claude is testing");
    expect(s[0].x).toBe(10);
    s = mergeSites(s, [site({ status: "shipped", u: 1_060_000, done: 1_060_000 })], now);
    // A late copy still saying "running" can't undo the ship.
    s = mergeSites(s, [site({ status: "running", u: 1_090_000 })], now);
    expect(s[0].status).toBe("shipped");
  });

  it("keeps a bounded list and forgets failures", () => {
    const now = 2_000_000;
    const many = Array.from({ length: 20 }, (_, i) => site({ id: `${i.toString(16).padStart(8, "0")}-aaaa`, at: now - i * 1000, u: now }));
    expect(mergeSites([], many, now)).toHaveLength(MAX_SITES);
    const failed = site({ status: "failed", u: now - FAILED_TTL_MS - 1 });
    expect(mergeSites([], [failed], now)).toHaveLength(0);
  });

  it("rises while building and is whole when shipped", () => {
    const s = site();
    const a = stageOf(s, s.at + 30_000, null).progress;
    const b = stageOf(s, s.at + 5 * 60_000, null).progress;
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(b).toBeLessThan(1);
    expect(stageOf({ ...s, status: "shipped" }, s.at, null)).toMatchObject({ stage: "built", progress: 1 });
    expect(stageOf(s, s.at, s.at).stage).toBe("arrived");
    expect(stageOf(s, s.at + 60_000, s.at).fade).toBe(0);
  });

  it("says who, what and how it is going, with no em dashes", () => {
    const s = site({ step: "Claude is coding" });
    for (const st of ["waiting", "building", "asking", "built", "held", "arrived", "fizzled"] as const) {
      const l = signLines(s, st, s.at + 120_000);
      expect(`${l.title}${l.what}${l.foot}`).not.toMatch(/\u2014/);
      expect(l.what).toContain("rubber duck");
    }
    expect(signLines(s, "building", s.at + 120_000).title).toBe("Kai is building");
  });

  it("puts the site in front of the builder", () => {
    const p = placeAhead(0, 0, 0, -1);
    expect(p.x).toBeCloseTo(0);
    expect(p.z).toBeLessThan(-5);
  });

  it("shortens long asks to one sentence", () => {
    expect(shortWhat("Add a giant rubber duck to the plaza. Make it squeak when you jump on it and float.")).toBe("Add a giant rubber duck to the plaza.");
    expect(shortWhat("x ".repeat(100)).length).toBeLessThanOrEqual(80);
  });

  it("knows when the real change is in this bundle", () => {
    expect(arrivedIn(ID, ["/src/whatsnew/auto/2026-12-25-0812-1f2e3d4c.json"])).toBe(true);
    expect(arrivedIn(ID, ["/src/whatsnew/auto/2026-12-25-0812-deadbeef.json"])).toBe(false);
  });

  it("stacks blocks inside the plot, the same on every copy", () => {
    for (let i = 0; i < BLOCKS; i++) {
      const b = blockSlot(ID, i);
      expect(Math.hypot(b.x, b.z)).toBeLessThan(RADIUS);
      expect(b.y).toBeLessThan(HEIGHT + 1);
      expect(blockSlot(ID, i)).toEqual(b);
    }
  });
});
