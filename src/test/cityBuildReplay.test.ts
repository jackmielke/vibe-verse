import { describe, expect, it } from "vitest";
import { CHAPTERS, CHAPTER_FOR, DOWNTOWN_FOR, INTRO, dropLift, fmtDate, pieceStart, popScale, riseSink, slotAt, timeline } from "@/city/buildReplay/layout";

describe("Build Replay layout", () => {
  it("lists every chapter once, oldest first, with a real date", () => {
    const keys = new Set<string>();
    let prev = "";
    for (const c of CHAPTERS) {
      expect(keys.has(c.key)).toBe(false);
      keys.add(c.key);
      expect(c.date).toMatch(/^2026-\d{2}-\d{2}$/);
      expect(c.date >= prev).toBe(true);
      expect(c.name).not.toMatch(/\u2014/);
      prev = c.date;
    }
    expect(keys.has("downtown")).toBe(true);
  });

  it("lays out only the chapters that exist, back to back", () => {
    const { slots, total } = timeline((k) => k !== "zoo");
    expect(slots.find((s) => s.key === "zoo")).toBeUndefined();
    expect(slots[0].start).toBe(INTRO);
    for (let i = 1; i < slots.length; i++) expect(slots[i].start).toBeCloseTo(slots[i - 1].start + slots[i - 1].dur);
    expect(slots.find((s) => s.key === "downtown")!.dur).toBe(DOWNTOWN_FOR);
    expect(slots.find((s) => s.key === "burj")!.dur).toBe(CHAPTER_FOR);
    expect(total).toBeGreaterThan(slots[slots.length - 1].start);
    // Short enough to watch to the end.
    expect(total).toBeLessThan(90);
  });

  it("knows whose turn it is", () => {
    const { slots } = timeline(() => true);
    expect(slotAt(slots, 0)).toBe(-1);
    expect(slotAt(slots, INTRO + 0.01)).toBe(0);
    expect(slotAt(slots, 1e6)).toBe(slots.length - 1);
  });

  it("spreads a chapter's pieces inside the chapter", () => {
    const { slots } = timeline(() => true);
    const s = slots[3];
    for (let r = 0; r < 50; r++) {
      const t = pieceStart(s, r, 50, r);
      expect(t).toBeGreaterThanOrEqual(s.start);
      expect(t).toBeLessThan(s.start + s.dur);
    }
  });

  it("pops past full size and settles exactly", () => {
    expect(popScale(0)).toBe(0);
    expect(popScale(1)).toBe(1);
    let peak = 0;
    for (let k = 0; k <= 1; k += 0.01) peak = Math.max(peak, popScale(k));
    expect(peak).toBeGreaterThan(1.05);
    expect(peak).toBeLessThan(1.35);
  });

  it("drops from the sky and lands home", () => {
    expect(dropLift(0, 50)).toBe(50);
    expect(dropLift(1, 50)).toBe(0);
    for (let k = 0; k <= 1; k += 0.02) expect(dropLift(k, 50)).toBeGreaterThanOrEqual(0);
    expect(riseSink(0, 80)).toBeCloseTo(82);
    expect(riseSink(1, 80)).toBe(0);
  });

  it("writes dates the way players read them", () => {
    expect(fmtDate("2026-12-05")).toBe("Dec 5");
    expect(fmtDate("2026-06-11")).toBe("Jun 11");
  });
});
