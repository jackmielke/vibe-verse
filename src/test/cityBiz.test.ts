import { describe, expect, it } from "vitest";
import {
  BIZ,
  BIZ_CENTRE,
  DAY_CAP,
  FRONT_Z,
  LEVELS,
  SHOP_W,
  TILL_HOURS,
  behindCounter,
  buy,
  collect,
  defaultName,
  emptySave,
  queueSpot,
  sanitize,
  serveTip,
  shopAt,
  shopX,
  till,
  tillCap,
  upgrade,
  upgradeCost,
} from "@/city/biz/layout";

const H = 3_600_000;
const T0 = Date.UTC(2026, 11, 8, 12);

describe("Vibe Biz Row", () => {
  it("fits its block and keeps the shops apart", () => {
    const left = shopX(0) - SHOP_W / 2;
    const right = shopX(BIZ.length - 1) + SHOP_W / 2;
    expect(left).toBeGreaterThan(BIZ_CENTRE.x - 13.4);
    expect(right).toBeLessThan(BIZ_CENTRE.x + 13.4);
    expect(FRONT_Z).toBeLessThan(BIZ_CENTRE.z + 13.4);
    for (let i = 0; i < BIZ.length; i++) {
      expect(shopAt(shopX(i), FRONT_Z + 1)).toBe(i);
      expect(shopAt(queueSpot(i, 0).x, queueSpot(i, 0).z)).toBe(i);
      expect(behindCounter(i, shopX(i), FRONT_Z - 2.5)).toBe(true);
      expect(behindCounter(i, shopX(i), FRONT_Z + 0.5)).toBe(false);
    }
  });

  it("a guest's starting coins buy the lemonade stand", () => {
    expect(BIZ[0].price).toBeLessThanOrEqual(25);
    for (let i = 1; i < BIZ.length; i++) expect(BIZ[i].price).toBeGreaterThan(BIZ[i - 1].price);
  });

  it("the till fills on the clock and stops when full", () => {
    const save = emptySave();
    const s = buy(save, "tacos", "Jack's Tacos", T0);
    const def = BIZ[1];
    expect(till(def, s, T0 + H)).toBeCloseTo(def.rate);
    expect(till(def, s, T0 + 100 * H)).toBe(tillCap(def, 0));
    expect(tillCap(def, 0)).toBe(def.rate * TILL_HOURS);
    expect(collect(save, "tacos", T0 + 2 * H)).toBe(def.rate * 2);
    expect(till(def, s, T0 + 2 * H)).toBeCloseTo(0);
  });

  it("the day's cap holds and leftover stays in the till", () => {
    const save = emptySave();
    buy(save, "dogspa", "Spa", T0);
    // 4 h at 70 = 280, over the 250 cap.
    const paid = collect(save, "dogspa", T0 + 4 * H);
    expect(paid).toBe(DAY_CAP);
    expect(Math.round(till(BIZ[3], save.shops.dogspa!, T0 + 4 * H))).toBe(280 - DAY_CAP);
    expect(serveTip(save, "dogspa", T0 + 4 * H)).toBe(0);
    expect(collect(save, "dogspa", T0 + 24 * H)).toBe(DAY_CAP); // a new UTC day, a fresh cap
  });

  it("upgrades multiply the takings and cost what they say", () => {
    const save = emptySave();
    buy(save, "boba", "B", T0);
    const def = BIZ[2];
    expect(upgradeCost(def, 0)).toBe(def.price * LEVELS[1].costX);
    upgrade(save, "boba", T0);
    expect(save.shops.boba!.lvl).toBe(1);
    expect(till(def, save.shops.boba!, T0 + H)).toBeCloseTo(def.rate * LEVELS[1].mult);
    upgrade(save, "boba", T0 + H);
    upgrade(save, "boba", T0 + H);
    expect(save.shops.boba!.lvl).toBe(LEVELS.length - 1);
    expect(upgradeCost(def, LEVELS.length - 1)).toBeNull();
  });

  it("names and saves are cleaned", () => {
    expect(defaultName("Jack Mielke", BIZ[1])).toBe("Jack's Tacos");
    expect(defaultName("Chris", BIZ[2])).toBe("Chris' Boba");
    expect(defaultName("", BIZ[0])).toBe("Vibe Lemonade");
    const s = sanitize({ shops: { tacos: { lvl: 9, t: T0 + 9 * H, name: "<b>x</b>" }, nope: {} }, paid: -5 }, T0);
    expect(s.shops.tacos!.lvl).toBe(LEVELS.length - 1);
    expect(s.shops.tacos!.t).toBe(T0);
    expect(s.shops.tacos!.name).not.toMatch(/[<>]/);
    expect(s.paid).toBe(0);
    expect(Object.keys(s.shops)).toEqual(["tacos"]);
  });
});
