import { describe, expect, it } from "vitest";
import { raidClock } from "@/city/bureau/layout";
import { warClock } from "@/city/snowwar/schedule";
import { CALL_S, finalePlan, forceOffset, kindForDay, KINDS, nightClock, sfClockLabel, sfDay, sfMs, sfParts, SHOWS } from "@/city/nightly/schedule";

describe("the Nightly Show", () => {
  it("reads San Francisco's wall clock across daylight saving", () => {
    // 8:15 PM PST on Dec 25 2026 is 04:15 UTC on the 26th; in July, PDT, 03:15.
    expect(new Date(sfMs(2026, 12, 25, 20, 15)).toISOString()).toBe("2026-12-26T04:15:00.000Z");
    expect(new Date(sfMs(2026, 7, 4, 20, 15)).toISOString()).toBe("2026-07-05T03:15:00.000Z");
    expect(sfParts(Date.UTC(2026, 11, 26, 4, 15)).slice(0, 5)).toEqual([2026, 12, 25, 20, 15]);
    expect(sfClockLabel(sfMs(2026, 12, 25, 20, 15))).toBe("8:15 PM");
  });

  it("takes turns, one kind a night", () => {
    const seen = new Set<string>();
    for (let d = 0; d < 3; d++) seen.add(kindForDay(20000 + d));
    expect(seen.size).toBe(KINDS.length);
    expect(kindForDay(20000)).toBe(kindForDay(20003));
  });

  it("calls ten minutes before, runs, says goodbye, then points at tomorrow", () => {
    for (let d = 0; d < 6; d++) {
      const day = Date.UTC(2026, 11, 20 + d, 12);
      const k = kindForDay(sfDay(day));
      const def = SHOWS[k];
      const start = sfMs(2026, 12, 20 + d, 20, def.startMin);
      expect(nightClock(start - CALL_S * 1000 - 1000).phase).toBe("off");
      expect(nightClock(start - 60_000).phase).toBe("call");
      const on = nightClock(start + 1000);
      expect(on.phase).toBe("show");
      expect(on.kind).toBe(k);
      expect(on.id).toBe(start);
      expect(nightClock(start + (def.lengthS + 10) * 1000).phase).toBe("after");
      const late = nightClock(start + (def.lengthS + 120) * 1000);
      expect(late.phase).toBe("off");
      expect(late.id).toBeGreaterThan(start);
      expect(late.kind).toBe(on.next);
    }
  });

  it("keeps clear of the Snow War, and a Bureau night is the hourly raid", () => {
    for (let d = 0; d < 6; d++) {
      const noon = Date.UTC(2026, 11, 20 + d, 20);
      const k = kindForDay(sfDay(noon));
      const def = SHOWS[k];
      const start = sfMs(2026, 12, 20 + d, 20, def.startMin);
      for (let s = 0; s < def.lengthS; s += 15) expect(warClock(start + s * 1000).phase === "battle").toBe(false);
      if (k === "bureau") {
        expect(raidClock(start).phase).toBe("warning");
        expect(raidClock(start + def.finale[0] * 1000).phase).toBe("wrap");
      } else {
        for (let s = 0; s < def.lengthS; s += 15) expect(raidClock(start + s * 1000).phase).toBe("quiet");
      }
    }
  });

  it("launch night: the countdown, the catch, then the fireworks, all inside the show", () => {
    const def = SHOWS.launch;
    expect(def.launchAt).toBeDefined();
    // Big Steel's catch is 49 s into the flight; the pad is ready again at 70.
    expect(def.finale[0]).toBeGreaterThan((def.launchAt ?? 0) + 49);
    expect((def.launchAt ?? 0) + 70).toBeLessThan(def.lengthS);
    expect(def.finale[1]).toBeLessThanOrEqual(def.lengthS);
  });

  it("the finale is the same for everybody, and ends in a barrage", () => {
    const id = sfMs(2026, 12, 25, 20, 15);
    for (const k of KINDS) {
      const a = finalePlan(id, SHOWS[k]);
      const b = finalePlan(id, SHOWS[k]);
      expect(a).toEqual(b);
      const len = SHOWS[k].finale[1] - SHOWS[k].finale[0];
      expect(a.length).toBeGreaterThan(20);
      expect(a.every((x) => x.at > 0 && x.at < len)).toBe(true);
      const last = a.filter((x) => x.at > len - 14).length;
      const first = a.filter((x) => x.at < 14).length;
      expect(last).toBeGreaterThan(first * 3);
    }
    expect(finalePlan(id + 86_400_000, SHOWS.concert)).not.toEqual(finalePlan(id, SHOWS.concert));
  });

  it("?nightly pulls the show close for one visitor", () => {
    const now = Date.UTC(2026, 11, 25, 18);
    const off = forceOffset(now, "finale", "concert");
    const c = nightClock(now, off, "concert");
    expect(c.phase).toBe("show");
    expect(c.finaleT).toBeCloseTo(-3, 1);
    expect(nightClock(now, forceOffset(now, "call"), null).phase).toBe("call");
  });
});
