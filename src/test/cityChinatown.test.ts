import { describe, expect, it } from "vitest";
import {
  AVE, CHINATOWN_RESERVE, DANCE, DANCE_ZONE, EAST, GATE, HOUSES, LOOP_LENGTH, WEST, danceClock, dragonPose, lanternStrings,
  loopAt, stringPoint, untilDance,
} from "@/city/chinatown/layout";
import { COOKIE_DAILY_CAP, DIM_SUM, FORTUNES, cookiePay, luckyNumbers, pickFortune } from "@/city/chinatown/fortunes";

describe("Chinatown layout", () => {
  it("reserves the two blocks it builds on", () => {
    expect(CHINATOWN_RESERVE.map((r) => [r.gx, r.gz])).toEqual([[2, 3], [3, 3]]);
    expect((2 - 4) * 40).toBe(WEST.x);
    expect((3 - 4) * 40).toBe(EAST.x);
  });

  it("keeps every house inside its block and off the sidewalk loop", () => {
    for (const h of HOUSES) {
      const c = h.x1 <= AVE.x ? WEST : EAST;
      expect(h.x0, h.id).toBeGreaterThanOrEqual(c.x - 11.5);
      expect(h.x1, h.id).toBeLessThanOrEqual(c.x + 11.5);
      expect(h.z0, h.id).toBeGreaterThanOrEqual(c.z - 11.5);
      expect(h.z1, h.id).toBeLessThanOrEqual(c.z + 11.5);
    }
  });

  it("lets traffic through the gate and under the lanterns", () => {
    expect(GATE.inner).toBeGreaterThan(AVE.half);
    expect(GATE.clear).toBeGreaterThan(5);
    for (const s of lanternStrings()) for (let t = 0; t <= 1; t += 0.1) {
      const [x, y] = stringPoint(s, t);
      if (Math.abs(x - AVE.x) < AVE.half) expect(y - 0.9).toBeGreaterThan(5);
    }
  });

  it("runs the dance loop without jumps", () => {
    let prev = loopAt(0);
    for (let s = 0.25; s <= LOOP_LENGTH + 0.01; s += 0.25) {
      const p = loopAt(s);
      expect(Math.hypot(p.x - prev.x, p.z - prev.z)).toBeLessThan(0.3);
      prev = p;
    }
    const a = loopAt(0), b = loopAt(LOOP_LENGTH);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(1e-6);
  });

  it("keeps the dragon on the avenue, inside the zone cars wait for", () => {
    for (let t = 0; t < DANCE.length; t += 1.7) {
      for (const p of dragonPose(t, 1)) {
        expect(Math.abs(p.x - AVE.x)).toBeLessThan(AVE.half);
        expect(Math.abs(p.z - DANCE_ZONE.z)).toBeLessThan(DANCE_ZONE.hz + 0.5);
        expect(p.z).toBeLessThan(GATE.z);
        expect(p.y).toBeGreaterThan(0.8);
      }
    }
    // Only the avenue waits: the cross streets' nearest lanes stay clear.
    expect(Math.abs(-57 - DANCE_ZONE.z)).toBeGreaterThan(DANCE_ZONE.hz + 1);
    expect(Math.abs(-23 - DANCE_ZONE.z)).toBeGreaterThan(DANCE_ZONE.hz + 1);
  });

  it("schedules a dance every period on the wall clock", () => {
    const base = 1_700_000_000_000 - (1_700_000_000_000 % (DANCE.period * 1000));
    expect(danceClock(base + 5000)).toBeCloseTo(5);
    expect(danceClock(base + (DANCE.length + 1) * 1000)).toBe(-1);
    expect(untilDance(base + (DANCE.length + 10) * 1000)).toBeCloseTo(DANCE.period - DANCE.length - 10);
  });
});

describe("Chinatown fortunes and dim sum", () => {
  it("has plenty of fortunes and no em dashes anywhere", () => {
    expect(FORTUNES.length).toBeGreaterThanOrEqual(30);
    for (const f of FORTUNES) expect(f).not.toMatch(/[—–]/);
    for (const d of DIM_SUM) expect(d.line + d.name).not.toMatch(/[—–]/);
  });
  it("never repeats a fortune twice running and draws six different numbers", () => {
    for (let s = 0; s < 200; s++) {
      const a = pickFortune(s);
      expect(pickFortune(s, a.index).index).not.toBe(a.index);
      const n = luckyNumbers(s);
      expect(new Set(n).size).toBe(6);
      for (const k of n) expect(k >= 1 && k <= 49).toBe(true);
    }
  });
  it("caps the coins a device earns from cookies each day", () => {
    let earned = 0;
    for (let i = 0; i < 20; i++) earned += cookiePay(earned);
    expect(earned).toBe(COOKIE_DAILY_CAP);
  });
});
