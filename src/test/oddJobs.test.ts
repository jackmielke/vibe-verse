import { describe, expect, it } from "vitest";
import {
  ADDRESSES, JOBS_DAILY_CAP, KIOSK, SNIFF_STOPS, capRoom, pickAddress, pizzaHeat, pizzaPay, pizzaPar, taxiPay, taxiPar, walkPay, walkRoute,
} from "@/city/quests/jobsRules";
import { BOXING_PURSES, NEW_CAREER, PRIZE_DAILY_CAP, boxingPurse, capPrize, prizeFor, proRank, recordFight } from "@/arcade/prizes";
import { ROSTER } from "@/boxing/fight";

describe("odd jobs", () => {
  it("routes a walk through three different hydrants", () => {
    for (let s = 0; s < 200; s++) {
      const r = walkRoute(s);
      expect(r).toHaveLength(3);
      expect(new Set(r).size).toBe(3);
      r.forEach((i) => expect(SNIFF_STOPS[i]).toBeTruthy());
    }
  });

  it("keeps the kiosk and the hydrants on the plaza, clear of other builds", () => {
    expect(Math.abs(KIOSK.x)).toBeLessThan(14);
    expect(Math.abs(KIOSK.z)).toBeLessThan(14);
    for (const s of SNIFF_STOPS) expect(Math.max(Math.abs(s.x), Math.abs(s.z))).toBeLessThan(14);
  });

  it("picks addresses in the asked band and never the excluded one", () => {
    for (let s = 0; s < 50; s++) {
      const i = pickAddress(0, 0, s, 45, 140);
      const d = Math.hypot(ADDRESSES[i].x, ADDRESSES[i].z);
      expect(d).toBeGreaterThanOrEqual(45);
      expect(d).toBeLessThanOrEqual(140);
      const j = pickAddress(ADDRESSES[i].x, ADDRESSES[i].z, s, 70, 200, i);
      expect(j).not.toBe(i);
    }
  });

  it("pays more for a hot pizza and a quick cab", () => {
    const par = pizzaPar(100);
    expect(pizzaHeat(0, par)).toBe(1);
    expect(pizzaHeat(par * 2, par)).toBe(0);
    const hot = pizzaPay(100, pizzaHeat(5, par));
    const cold = pizzaPay(100, pizzaHeat(par * 3, par));
    expect(hot.tip).toBeGreaterThan(cold.tip);
    expect(cold.tip).toBe(0);
    const quick = taxiPay(150, taxiPar(150) - 1);
    const slow = taxiPay(150, taxiPar(150) * 3);
    expect(quick.tip).toBe(10);
    expect(slow.tip).toBe(0);
    expect(walkPay(true).tip).toBeGreaterThan(walkPay(false).tip);
  });

  it("stops paying at the daily cap", () => {
    expect(capRoom(0)).toBe(JOBS_DAILY_CAP);
    expect(capRoom(JOBS_DAILY_CAP + 10)).toBe(0);
    // A single job never comes near the server's 400-per-call ceiling.
    expect(pizzaPay(400, 1).base + pizzaPay(400, 1).tip).toBeLessThan(100);
  });
});

describe("arcade prizes", () => {
  it("has a purse for every opponent on the Haymaker card, rising", () => {
    expect(BOXING_PURSES).toHaveLength(ROSTER.length);
    for (let i = 1; i < BOXING_PURSES.length; i++) expect(BOXING_PURSES[i]).toBeGreaterThan(BOXING_PURSES[i - 1]);
    expect(boxingPurse(0, true)).toBeGreaterThan(boxingPurse(0, false));
  });

  it("pays only for a win", () => {
    expect(prizeFor("boxing", false, { tier: 3, ko: true })).toBe(0);
    expect(prizeFor("hoops", false)).toBe(0);
    expect(prizeFor("hoops", true)).toBeGreaterThan(0);
    expect(prizeFor("mortmaze", true)).toBe(0);
  });

  it("builds a pro record up to the belt", () => {
    let c = { ...NEW_CAREER };
    expect(proRank(c)).toBe("Rookie");
    c = recordFight(c, true, 0, true);
    c = recordFight(c, false, 1, false);
    c = recordFight(c, true, 3, false);
    expect(c).toMatchObject({ w: 2, l: 1, ko: 1, best: 4, belt: true });
    expect(proRank(c)).toBe("Champion");
  });

  it("caps a day's prize money", () => {
    expect(capPrize(50, PRIZE_DAILY_CAP - 20)).toBe(20);
    expect(capPrize(50, PRIZE_DAILY_CAP)).toBe(0);
  });
});
