import { describe, expect, it } from "vitest";
import {
  apply, available, CITY_HP, lead, MAX, medal, offer, RAIDER, segHits, START_UPGRADES, totalRaiders, waveSchedule, waveSpec, WAVES_TO_WIN,
} from "@/london/rules";
import { hurtPlane, newFlight, stepFlight } from "@/london/flight";

describe("Defend London rules", () => {
  it("waves grow and are deterministic", () => {
    let prev = 0;
    for (let n = 1; n <= 8; n++) {
      const s = waveSpec(n);
      expect(totalRaiders(s)).toBeGreaterThanOrEqual(prev);
      prev = totalRaiders(s);
      expect(waveSpec(n)).toEqual(s);
      const sch = waveSchedule(s);
      expect(sch.length).toBe(totalRaiders(s));
      for (let i = 1; i < sch.length; i++) expect(sch[i].at).toBeGreaterThan(sch[i - 1].at);
    }
    expect(waveSpec(1).zeppelins).toBe(0);
    expect(waveSpec(3).zeppelins).toBeGreaterThan(0);
  });

  it("offers at most three upgrades, cocoa first when the city is cold", () => {
    const o = offer(START_UPGRADES, 30, 2);
    expect(o.length).toBeLessThanOrEqual(3);
    expect(o[0]).toBe("repair");
    expect(new Set(o).size).toBe(o.length);
    const full = { crews: MAX.crews, aim: MAX.aim, lights: MAX.lights, balloons: MAX.balloons, rapid: MAX.rapid };
    expect(available(full, CITY_HP)).toEqual([]);
  });

  it("upgrades stay inside their caps", () => {
    let u = START_UPGRADES;
    let hp = 10;
    for (let i = 0; i < 20; i++) {
      for (const id of ["crew", "aim", "lights", "balloons", "rapid", "repair"] as const) ({ u, hp } = apply(u, hp, id));
    }
    expect(u.crews).toBe(MAX.crews);
    expect(u.lights).toBe(MAX.lights);
    expect(hp).toBe(CITY_HP);
  });

  it("medals need every wave", () => {
    expect(medal(WAVES_TO_WIN - 1, 100)).toBe("none");
    expect(medal(WAVES_TO_WIN, 90)).toBe("gold");
    expect(medal(WAVES_TO_WIN, 50)).toBe("silver");
    expect(medal(WAVES_TO_WIN, 5)).toBe("bronze");
  });

  it("lead hits a moving target and shells sweep", () => {
    const L = lead([0, 0, 0], [300, 100, 0], [0, 0, 30], 300);
    expect(L[2]).toBeGreaterThan(0);
    expect(segHits(0, 0, 0, 10, 0, 0, 5, 1, 0, 2)).toBe(true);
    expect(segHits(0, 0, 0, 10, 0, 0, 5, 5, 0, 2)).toBe(false);
    for (const k of Object.values(RAIDER)) expect(k.hp).toBeGreaterThan(0);
  });
});

describe("Defend London flight", () => {
  it("climbs, turns and bounces off roofs", () => {
    const f = newFlight(0, 50, 0, 0);
    for (let i = 0; i < 60; i++) stepFlight(f, { pitch: 1, roll: 0, throttle: 0 }, 1 / 30, () => 0);
    expect(f.y).toBeGreaterThan(50);
    const yaw0 = f.yaw;
    for (let i = 0; i < 60; i++) stepFlight(f, { pitch: 0, roll: 1, throttle: 0 }, 1 / 30, () => 0);
    expect(f.yaw).toBeLessThan(yaw0);
    const g = newFlight(0, 20, 0, 0);
    let bumped = false;
    for (let i = 0; i < 30; i++) if (stepFlight(g, { pitch: 0, roll: 0, throttle: 0 }, 1 / 30, () => 30) === "bump") bumped = true;
    expect(bumped).toBe(true);
    expect(g.y).toBeGreaterThanOrEqual(30);
  });

  it("runs out of health into a death spiral, then bails", () => {
    const f = newFlight(0, 200, 0, 0);
    hurtPlane(f, 100);
    expect(f.spiral).toBeGreaterThan(0);
    let out: string | null = null;
    for (let i = 0; i < 600 && !out; i++) out = stepFlight(f, { pitch: 0, roll: 0, throttle: 0 }, 1 / 30, () => 0);
    expect(out).toBe("bail");
  });
});
