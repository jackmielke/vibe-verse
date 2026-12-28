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
  ALL,
  ALL_IDS,
  KIOSKS,
  START_STARS,
  defOf,
  insure,
  insureCost,
  marketIdx,
  marketPrice,
  rateNow,
  sell,
  shopEffects,
  shopValue,
  starMult,
  starsAt,
  type BizId,
} from "@/city/biz/layout";
import { INSPECT_PASS, effectsFor, newsFor, shiftOf, shiftStart, type NewsEvent } from "@/city/biz/news";

const H = 3_600_000;
const T0 = Date.UTC(2026, 11, 8, 12);

/** The start of a shift whose news leaves this business alone, so the arithmetic is plain. */
function quiet(id: BizId, from = T0): number {
  for (let sh = shiftOf(from); ; sh++) {
    const t = shiftStart(sh);
    if (shopEffects(defOf(id), undefined, t).length === 0) return t;
  }
}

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
    const T = quiet("tacos");
    const save = emptySave();
    const s = buy(save, "tacos", "Jack's Tacos", T);
    const def = BIZ[1];
    expect(till(def, s, T + H)).toBeCloseTo(def.rate);
    expect(till(def, s, T + 100 * H)).toBe(tillCap(def, 0));
    expect(tillCap(def, 0)).toBe(def.rate * TILL_HOURS);
    expect(collect(save, "tacos", T + 2 * H)).toBe(def.rate * 2);
    expect(till(def, s, T + 2 * H)).toBeCloseTo(0);
  });

  it("the day's cap holds and leftover stays in the till", () => {
    const save = emptySave();
    const T = quiet("dogspa");
    // Two famous spas: 4 h at 245 is far over the cap.
    buy(save, "dogspa", "Spa", T);
    save.shops.dogspa!.lvl = 2;
    const have = till(BIZ[3], save.shops.dogspa!, T + 4 * H);
    const paid = collect(save, "dogspa", T + 4 * H);
    expect(paid).toBe(DAY_CAP);
    expect(Math.round(till(BIZ[3], save.shops.dogspa!, T + 4 * H))).toBe(Math.round(have - DAY_CAP));
    expect(serveTip(save, "dogspa", T + 4 * H)).toBe(0);
    expect(collect(save, "dogspa", T + 28 * H)).toBeGreaterThan(0); // a new UTC day, a fresh cap
  });

  it("upgrades multiply the takings and cost what they say", () => {
    const T = quiet("boba");
    const save = emptySave();
    buy(save, "boba", "B", T);
    const def = BIZ[2];
    expect(upgradeCost(def, 0)).toBe(def.price * LEVELS[1].costX);
    upgrade(save, "boba", T);
    const s = save.shops.boba!;
    expect(s.lvl).toBe(1);
    expect(till(def, s, T + H)).toBeCloseTo(def.rate * LEVELS[1].mult * starMult(starsAt(s, T)));
    upgrade(save, "boba", T + H);
    upgrade(save, "boba", T + H);
    expect(s.lvl).toBe(LEVELS.length - 1);
    expect(s.up).toBe(def.price * (LEVELS[1].costX + LEVELS[2].costX));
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

  it("old saves load with three stars and no cover", () => {
    const s = sanitize({ shops: { boba: { lvl: 1, t: T0 - H, name: "Old" } } }, T0);
    expect(s.shops.boba!.rep).toBe(START_STARS);
    expect(s.shops.boba!.bank).toBe(0);
    expect(s.shops.boba!.ins).toBe(0);
    expect(s.sold).toBe(0);
  });
});

describe("Vibe Biz: the Business News", () => {
  const SH = shiftOf(T0);
  it("is the same paper for everybody and always has weather", () => {
    for (let k = 0; k < 400; k++) {
      const a = newsFor(SH + k, ALL_IDS);
      expect(a).toEqual(newsFor(SH + k, ALL_IDS));
      expect(a.length).toBeGreaterThanOrEqual(1);
      expect(a[0].emoji).toBeTruthy();
    }
  });

  it("has luck and trouble in a sensible mix", () => {
    let good = 0;
    let bad = 0;
    let quietShifts = 0;
    for (let k = 0; k < 2000; k++) {
      const n = newsFor(SH + k, ALL_IDS);
      const real = n.filter((e) => e.mult !== 1);
      for (const d of ALL) if (!effectsFor(n, d, { stars: 3, insured: false }).length) quietShifts++;
      for (const e of real) (e.mult > 1 && !e.inspection ? good++ : bad++);
    }
    expect(good).toBeGreaterThan(400);
    expect(bad).toBeGreaterThan(400);
    // For any one business, most shifts are ordinary.
    expect(quietShifts / (2000 * ALL.length)).toBeGreaterThan(0.4);
  });

  it("evens out over time: no business is a sure thing or a sure loss", () => {
    for (const d of ALL) {
      let sum = 0;
      for (let k = 0; k < 4000; k++) {
        const n = newsFor(SH + k, ALL_IDS);
        sum += effectsFor(n, d, { stars: 3, insured: false }).reduce((m, e) => m * e.mult, 1);
      }
      const avg = sum / 4000;
      expect(avg).toBeGreaterThan(0.85);
      expect(avg).toBeLessThan(1.3);
    }
  });

  it("an inspection shuts a shop under three stars and rewards a clean one", () => {
    const e: NewsEvent = { key: "inspect", emoji: "📋", headline: "x", blurb: "", good: false, ids: ["tacos"], mult: 1.15, inspection: true };
    const t = defOf("tacos");
    expect(effectsFor([e], t, { stars: INSPECT_PASS - 0.1, insured: true })[0].mult).toBe(0);
    expect(effectsFor([e], t, { stars: INSPECT_PASS, insured: false })[0].mult).toBeGreaterThan(1);
    expect(effectsFor([e], defOf("boba"), { stars: 1, insured: false })).toHaveLength(0);
  });

  it("insurance covers raccoons and power cuts, not the weather", () => {
    const rac: NewsEvent = { key: "raccoons", emoji: "🦝", headline: "x", blurb: "", good: false, ids: ["gelato"], mult: 0, insurable: true };
    const rain: NewsEvent = { key: "rain", emoji: "🌧️", headline: "x", blurb: "", good: false, tags: ["outdoor"], mult: 0.5 };
    const t = defOf("gelato");
    expect(effectsFor([rac, rain], t, { stars: 3, insured: true }).map((x) => x.mult)).toEqual([1, 0.5]);
    expect(effectsFor([rac, rain], t, { stars: 3, insured: false }).map((x) => x.mult)).toEqual([0, 0.5]);
  });
});

describe("Vibe Biz: stars, market, selling, carts", () => {
  it("stars slip when nobody looks after a shop, and collecting brings them back", () => {
    const save = emptySave();
    const s = buy(save, "tacos", "T", T0);
    expect(starsAt(s, T0 + 10 * H)).toBe(START_STARS);
    expect(starsAt(s, T0 + 36 * H)).toBeCloseTo(START_STARS - 1);
    expect(starsAt(s, T0 + 30 * 24 * H)).toBe(1);
    expect(starMult(1)).toBeLessThan(starMult(3));
    expect(starMult(5)).toBeGreaterThan(starMult(3));
    collect(save, "tacos", T0 + 4 * H);
    expect(starsAt(s, T0 + 4 * H)).toBeGreaterThan(START_STARS);
  });

  it("market prices wander about 0.7x to 1.3x, differently per business", () => {
    const d0 = Math.floor(T0 / 86_400_000);
    for (const id of ALL_IDS) {
      let lo = 9;
      let hi = 0;
      for (let d = 0; d < 365; d++) {
        const m = marketIdx(id, d0 + d);
        lo = Math.min(lo, m);
        hi = Math.max(hi, m);
      }
      expect(lo).toBeGreaterThan(0.6);
      expect(hi).toBeLessThan(1.4);
      expect(hi - lo).toBeGreaterThan(0.3);
    }
    expect(marketIdx("tacos", d0)).not.toBeCloseTo(marketIdx("boba", d0), 3);
  });

  it("selling pays today's value plus the till and frees the shop", () => {
    const T = quiet("boba");
    const save = emptySave();
    const s = buy(save, "boba", "B", T, marketPrice(defOf("boba"), T));
    const value = shopValue(defOf("boba"), s, T + H);
    const r = sell(save, "boba", T + H);
    expect(r.price).toBe(value);
    expect(r.till).toBeGreaterThan(0);
    expect(save.shops.boba).toBeUndefined();
    expect(save.sold).toBe(value);
  });

  it("insurance stacks to a week and costs a slice of the price", () => {
    const save = emptySave();
    buy(save, "surf", "S", T0);
    expect(insureCost(defOf("surf"))).toBe(Math.round(defOf("surf").price * 0.12));
    expect(insure(save, "surf", T0)).toBe(true);
    expect(insure(save, "surf", T0)).toBe(true);
    expect(insure(save, "surf", T0)).toBe(false); // 9 days would pass the week
  });

  it("carts are businesses like any other, with their own ids and places", () => {
    expect(new Set(ALL_IDS).size).toBe(ALL.length);
    for (const k of KIOSKS) {
      expect(k.where).not.toBe("row");
      expect(k.price).toBeGreaterThan(0);
      const save = emptySave();
      const s = buy(save, k.id, "x", T0);
      expect(rateNow(k, s, T0)).toBeGreaterThanOrEqual(0);
      expect(till(k, s, T0 + 100 * H)).toBe(tillCap(k, 0));
    }
  });
});
