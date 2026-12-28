import { describe, expect, it } from "vitest";
import { DAY_CAP, marketPrice, defOf, till } from "../../supabase/functions/vibe-biz/rules.ts";
import { BUYOUT_X, MAX_OWNED, PROTECT_H, TIP_GAP_MS, apply, buyoutPrice, cleanShop, emptyShop, publicView, type Outcome, type TownShop } from "../../supabase/functions/vibe-biz/town.ts";

const T0 = Date.UTC(2026, 11, 28, 1, 0, 0);
const H = 3_600_000;
const kai = { ref: "kai", name: "Kai" };
const jack = { ref: "jack", name: "Jack Mielke" };
const ctx = (o: Partial<{ now: number; balance: number; paidToday: number; owned: number }> = {}) => ({ now: T0, balance: 10_000, paidToday: 0, owned: 0, ...o });
const ok = (r: ReturnType<typeof apply>): Outcome => {
  if ("error" in r) throw new Error(r.error);
  return r;
};

describe("Vibe Biz shared city", () => {
  it("buys an empty business at the market price", () => {
    const r = ok(apply(emptyShop("tacos"), kai, { kind: "buy" }, ctx()));
    expect(r.charge).toBe(marketPrice(defOf("tacos"), T0));
    expect(r.next.owner).toBe("kai");
    expect(r.next.s?.name).toBe("Kai's Tacos");
    expect(r.next.ver).toBe(1);
  });

  it("refuses without the coins, past the cap on businesses, and on someone else's till", () => {
    expect("error" in apply(emptyShop("dogspa"), kai, { kind: "buy" }, ctx({ balance: 10 }))).toBe(true);
    expect("error" in apply(emptyShop("tacos"), kai, { kind: "buy" }, ctx({ owned: MAX_OWNED }))).toBe(true);
    const mine = ok(apply(emptyShop("tacos"), kai, { kind: "buy" }, ctx())).next;
    for (const kind of ["collect", "serve", "upgrade", "sell", "insure"] as const) {
      expect("error" in apply(mine, jack, { kind }, ctx({ now: T0 + 5 * H }))).toBe(true);
    }
  });

  it("protects a new owner, then lets anybody buy them out and pays the owner", () => {
    const mine = ok(apply(emptyShop("boba"), kai, { kind: "buy" }, ctx())).next;
    expect("error" in apply(mine, jack, { kind: "buy" }, ctx({ now: T0 + 2 * H }))).toBe(true);
    const at = T0 + (PROTECT_H + 1) * H;
    const price = buyoutPrice(mine, at);
    const left = Math.floor(till(defOf("boba"), mine.s!, at));
    const r = ok(apply(mine, jack, { kind: "buy" }, ctx({ now: at })));
    expect(r.charge).toBe(price);
    expect(r.payOther).toEqual({ ref: "kai", amount: price + left, memo: expect.stringContaining("Jack") });
    expect(r.next.owner).toBe("jack");
    expect(r.next.s?.name).toBe("Jack's Boba");
    expect(r.next.s?.bank).toBe(0);
    expect(price).toBeGreaterThan(marketPrice(defOf("boba"), at) * BUYOUT_X * 0.5);
  });

  it("keeps the level and stars through a buyout", () => {
    let t = ok(apply(emptyShop("hotdog"), kai, { kind: "buy" }, ctx())).next;
    t = ok(apply(t, kai, { kind: "upgrade" }, ctx({ now: T0 + H }))).next;
    const r = ok(apply(t, jack, { kind: "buy" }, ctx({ now: T0 + 30 * H })));
    expect(r.next.s?.lvl).toBe(1);
  });

  it("caps the day's takings and spaces the tips", () => {
    let t = ok(apply(emptyShop("lemonade"), kai, { kind: "buy" }, ctx())).next;
    const c = ok(apply(t, kai, { kind: "collect" }, ctx({ now: T0 + 3 * H, paidToday: DAY_CAP - 2 })));
    expect(c.pay).toBe(2);
    expect(c.capped).toBe(true);
    t = c.next;
    t = ok(apply(t, kai, { kind: "serve" }, ctx({ now: T0 + 4 * H }))).next;
    expect("error" in apply(t, kai, { kind: "serve" }, ctx({ now: T0 + 4 * H + TIP_GAP_MS / 2 }))).toBe(true);
    expect("error" in apply(t, kai, { kind: "collect" }, ctx({ now: T0 + 5 * H, paidToday: DAY_CAP }))).toBe(true);
  });

  it("sells back to the market and counts only the till against the cap", () => {
    const t = ok(apply(emptyShop("gelato"), kai, { kind: "buy" }, ctx())).next;
    const r = ok(apply(t, kai, { kind: "sell" }, ctx({ now: T0 + 2 * H })));
    expect(r.next.owner).toBeNull();
    expect(r.capped).toBe(false);
    expect(r.capPart).toBeGreaterThan(0);
    expect(r.pay).toBeGreaterThan(r.capPart!);
  });

  it("shows owners' sign and stars to everybody, the books only to the owner", () => {
    const t = ok(apply(emptyShop("surf"), kai, { kind: "buy" }, ctx())).next;
    const theirs = publicView(t, "jack", T0);
    expect(theirs.ownerName).toBe("Kai");
    expect(theirs.s).toBeNull();
    expect(theirs.name).toBe("Kai's Surf Co.");
    expect(theirs.protectedUntil).toBe(T0 + PROTECT_H * H);
    expect(publicView(t, "kai", T0).s).not.toBeNull();
  });

  it("distrusts what comes back from storage", () => {
    const raw = { owner: "kai", ownerName: "<b>Kai</b>", since: T0 + 99 * H, ver: 3, s: { lvl: 9, t: T0 + 9e9, bank: 1e9, rep: 40, name: "x".repeat(99) } } as unknown as Partial<TownShop>;
    const t = cleanShop("tacos", raw, T0);
    expect(t.s!.lvl).toBe(2);
    expect(t.s!.rep).toBe(5);
    expect(t.s!.t).toBe(T0);
    expect(t.since).toBe(T0);
    expect(t.ownerName).not.toContain("<");
    expect(t.s!.name.length).toBeLessThanOrEqual(22);
    expect(cleanShop("tacos", { ver: 2 }, T0).owner).toBeNull();
  });
});
