import { describe, expect, it } from "vitest";
import { boardLine, cycle, GHOST_LINE, nextBoardingAt, trainAt, VIBE_LINE } from "@/city/metro/schedule";

describe("Vibe Metro timetable", () => {
  it("stands at each end of each line and moves between them", () => {
    for (const line of [VIBE_LINE, GHOST_LINE]) {
      const seen = new Set<string>();
      for (let t = 0; t < cycle(line); t += 0.5) {
        const s = trainAt(line, t);
        seen.add(String(s.at));
        const lo = Math.min(line.stops[0].x, line.stops[1].x);
        const hi = Math.max(line.stops[0].x, line.stops[1].x);
        expect(s.x).toBeGreaterThanOrEqual(lo - 1e-6);
        expect(s.x).toBeLessThanOrEqual(hi + 1e-6);
        if (s.at === null) expect(s.doors).toBe(0);
        else expect(s.x).toBe(line.stops[s.at].x);
      }
      expect(seen).toEqual(new Set(["0", "1", "null"]));
    }
  });

  it("never jumps: consecutive samples are close", () => {
    for (const line of [VIBE_LINE, GHOST_LINE]) {
      let prev = trainAt(line, 0).x;
      for (let t = 0.1; t < cycle(line) * 2; t += 0.1) {
        const x = trainAt(line, t).x;
        expect(Math.abs(x - prev)).toBeLessThan(3);
        prev = x;
      }
    }
  });

  it("opens the doors only while standing, and closes them before leaving", () => {
    for (let t = 0; t < cycle(VIBE_LINE); t += 0.25) {
      const s = trainAt(VIBE_LINE, t);
      if (s.boarding) expect(s.at).not.toBeNull();
      if (s.at !== null && s.leavesIn < 0.4) expect(s.doors).toBe(0);
    }
  });

  it("says when the next train is", () => {
    const t = 1000;
    const n = nextBoardingAt(VIBE_LINE, 1, t);
    expect(n).toBeGreaterThanOrEqual(0);
    expect(n).toBeLessThanOrEqual(cycle(VIBE_LINE));
    expect(trainAt(VIBE_LINE, t + n + 0.01).at).toBe(1);
    expect(boardLine(VIBE_LINE, 0, t)).toMatch(/Boarding|Arriving|Next train|Doors|platform/);
  });
});
