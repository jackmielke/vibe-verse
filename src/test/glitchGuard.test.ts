import { describe, expect, it } from "vitest";
import { bigEnough, decide, summarize, TIERS, GUARD_MODES } from "@/city/glitchGuard";

const frames = (ms: number, n: number) => Array.from({ length: n }, () => ms);

describe("Glitch Guard decisions", () => {
  it("stays put on a smooth 60 until it has been smooth for a while", () => {
    const w = summarize(frames(16.7, 150));
    expect(decide(w, 2)).toBe(0);
    expect(decide(w, 12)).toBe(1);
  });

  it("steps down when the frame rate sags under 35", () => {
    expect(decide(summarize(frames(32, 80)), 0)).toBe(-1);
    expect(decide(summarize(frames(26, 100)), 0)).toBe(0);
  });

  it("steps down on a run of freezes even when the average looks fine", () => {
    const s = [...frames(16, 140), 180, 16, 16, 220, 16, 260, 16, 200, 16, 170];
    const w = summarize(s);
    expect(w.mean).toBeLessThan(25);
    expect(w.hitches).toBe(5);
    expect(decide(w, 0)).toBe(-1);
  });

  it("shrugs off one or two loading hitches", () => {
    const w = summarize([...frames(16.7, 140), 400, 16, 300]);
    expect(decide(w, 0)).toBe(0);
  });

  it("never judges a window shorter than two seconds", () => {
    expect(decide(summarize(frames(60, 10)), 0)).toBe(0);
  });

  it("a steady 45 fps is left alone rather than flapping", () => {
    expect(decide(summarize(frames(22, 100)), 30)).toBe(0);
  });
});

describe("the size cull", () => {
  // 750 px tall, 60 degree field of view.
  const k = 375 / Math.tan(Math.PI / 6);
  it("keeps a building across the district", () => {
    expect(bigEnough(20, 300 * 300, k, TIERS[3].cullPx)).toBe(true);
  });
  it("skips a 10 cm trinket 200 m away", () => {
    expect(bigEnough(0.1, 200 * 200, k, TIERS[0].cullPx)).toBe(false);
  });
  it("keeps a person at the far side of the plaza even on Lowest", () => {
    expect(bigEnough(0.9, 60 * 60, k, TIERS[3].cullPx)).toBe(true);
  });
});

describe("tiers", () => {
  it("keep full resolution and a live shadow until Low", () => {
    expect(TIERS[0].dpr).toBe(2);
    expect(TIERS[1].dpr).toBe(2);
    expect(TIERS.slice(0, 3).every((t) => t.shadowEvery === 1)).toBe(true);
    expect(Math.min(...TIERS.map((t) => t.dpr))).toBeGreaterThanOrEqual(1);
  });
  it("get cheaper on every lever as they go down", () => {
    for (let i = 1; i < TIERS.length; i++) {
      const a = TIERS[i - 1];
      const b = TIERS[i];
      expect(b.dpr).toBeLessThanOrEqual(a.dpr);
      expect(b.cullPx).toBeGreaterThan(a.cullPx);
      expect(b.shadowCullPx).toBeGreaterThan(a.shadowCullPx);
      expect(b.lights).toBeLessThan(a.lights);
      expect(b.shadowEvery).toBeGreaterThanOrEqual(a.shadowEvery);
    }
  });
  it("offers Auto first and every tier after it", () => {
    expect(GUARD_MODES.map((m) => m.mode)).toEqual(["auto", ...TIERS.map((t) => t.key)]);
  });
});

import { altitudeRelief } from "@/city/glitchGuard";

describe("altitudeRelief", () => {
  it("changes nothing on the ground or a low rooftop", () => {
    expect(altitudeRelief(2, 0)).toEqual({ cull: 1, shadowCull: 1, shadowEvery: 1 });
    expect(altitudeRelief(30, 0)).toEqual({ cull: 1, shadowCull: 1, shadowEvery: 1 });
  });
  it("raises the size bar with the camera, capped at 2.5x", () => {
    expect(altitudeRelief(90, 0).cull).toBeCloseTo(2);
    expect(altitudeRelief(400, 0).cull).toBe(2.5);
  });
  it("only slows the shadow when the player is well off the ground", () => {
    expect(altitudeRelief(95, 0).shadowEvery).toBe(1); // standing on a tall tower
    expect(altitudeRelief(95, 60).shadowEvery).toBe(3);
  });
});
