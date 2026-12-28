/**
 * The shared city: one owner per business, for everybody (Jack, Dec 28 2026:
 * "Shared city, one owner each").
 *
 * This is the whole rulebook for what a player may do to a business, as pure
 * functions over one row. The vibe-biz edge function runs it against
 * `vibe_biz_shops` and the wallet; the browser runs the very same code against
 * a fake in memory for `?biz=local` and the tests. So the server is the only
 * one that decides, and the browser can still show exactly what it will say.
 *
 *   - Only signed-in accounts own businesses. A guest can look, not buy.
 *   - Nobody owns more than `MAX_OWNED`, so eight businesses go round.
 *   - A business somebody owns can be bought out from under them for
 *     `BUYOUT_X` times its value, once it has been theirs for `PROTECT_H`
 *     hours. The owner is paid that price plus whatever was in the till, even
 *     while they are away, and finds out next time they look.
 *   - A buyout keeps the place as it was (level, stars, insurance) and starts
 *     the till again for the new owner.
 *   - Tills and tips pay at most `DAY_CAP` a UTC day per account.
 */

import {
  COLLECT_STARS,
  DAY_CAP,
  LEVELS,
  START_STARS,
  SERVE_STARS,
  canInsure,
  cleanName,
  defOf,
  insureCost,
  marketPrice,
  settle,
  shopValue,
  starsAt,
  tend,
  till,
  tillCap,
  tipFor,
  upgradeCost,
  INSURE_DAYS,
  type BizId,
  type OwnedShop,
} from "./rules.ts";

export const MAX_OWNED = 3;
export const PROTECT_H = 24;
export const BUYOUT_X = 1.5;
/** One tip per shop per this many ms, whatever the browser says about its queue. */
export const TIP_GAP_MS = 2500;

const H = 3_600_000;
const DAY_MS = 86_400_000;

export interface TownShop {
  id: BizId;
  /** Account id of the owner, or null while it is for sale. */
  owner: string | null;
  ownerName: string;
  s: OwnedShop | null;
  /** Wall-clock ms it became the owner's (protects it from a buyout for a while). */
  since: number;
  /** Wall-clock ms of the last tip paid here. */
  tipAt: number;
  /** Bumped on every write; a write only lands on the version it read. */
  ver: number;
}

export interface Who {
  ref: string;
  name: string;
}

export interface Ctx {
  now: number;
  /** The caller's wallet. */
  balance: number;
  /** What businesses have paid the caller today (UTC). */
  paidToday: number;
  /** How many businesses the caller owns now. */
  owned: number;
}

export type TownAct =
  | { kind: "buy" }
  | { kind: "collect" }
  | { kind: "serve" }
  | { kind: "upgrade" }
  | { kind: "sell" }
  | { kind: "insure" }
  | { kind: "rename"; name: string };

export interface Outcome {
  next: TownShop;
  /** Taken from the caller. */
  charge: number;
  /** Paid to the caller. Counted against the day's cap when `capped`. */
  pay: number;
  capped: boolean;
  /** When not `capped`: the part of `pay` the cap counts all the same (the till, on a sale). */
  capPart?: number;
  /** Paid to somebody else: the old owner, on a buyout. */
  payOther?: { ref: string; amount: number; memo: string };
  reason: string;
  memo: string;
  msg: string;
}

export type Result = Outcome | { error: string };

export function emptyShop(id: BizId): TownShop {
  return { id, owner: null, ownerName: "", s: null, since: 0, tipAt: 0, ver: 0 };
}

export function protectedUntil(t: TownShop): number {
  return t.owner ? t.since + PROTECT_H * H : 0;
}

/** What it costs to buy this business out from under its owner today. */
export function buyoutPrice(t: TownShop, now: number): number {
  if (!t.s) return marketPrice(defOf(t.id), now);
  return Math.max(1, Math.round(shopValue(defOf(t.id), t.s, now) * BUYOUT_X));
}

export function defaultShopName(player: string, id: BizId): string {
  const def = defOf(id);
  const who = cleanName(player, "").split(" ")[0];
  if (!who) return `Vibe ${def.noun}`;
  return cleanName(`${who}${/s$/i.test(who) ? "'" : "'s"} ${def.noun}`, `Vibe ${def.noun}`);
}

function fresh(t: TownShop, who: Who, now: number, cost: number, keep: OwnedShop | null): OwnedShop {
  const def = defOf(t.id);
  if (keep) {
    // A buyout: the place stays as it was, the till starts again, the name is the new owner's.
    const rep = starsAt(keep, now);
    return { ...keep, t: now, bank: 0, name: defaultShopName(who.name, t.id), served: 0, earned: 0, rep, seen: now, paid: cost };
  }
  return { lvl: 0, t: now, bank: 0, name: defaultShopName(who.name, def.id), served: 0, earned: 0, rep: START_STARS, seen: now, ins: 0, paid: cost, up: 0 };
}

/** Apply one action to one business. Never mutates `t`. */
export function apply(t0: TownShop, who: Who, act: TownAct, ctx: Ctx): Result {
  const def = defOf(t0.id);
  if (!def) return { error: "no such business" };
  const now = ctx.now;
  const t: TownShop = { ...t0, s: t0.s ? { ...t0.s } : null, ver: t0.ver + 1 };
  const mine = !!t0.owner && t0.owner === who.ref;
  const room = Math.max(0, DAY_CAP - ctx.paidToday);
  const out = (o: Omit<Outcome, "next" | "capped"> & { capped?: boolean }): Outcome => ({ next: t, capped: false, ...o });

  if (act.kind === "buy") {
    if (mine) return { error: "you already own it" };
    if (ctx.owned >= MAX_OWNED) return { error: `you can own ${MAX_OWNED} businesses at once` };
    if (!t0.owner) {
      const price = marketPrice(def, now);
      if (ctx.balance < price) return { error: `not enough coins (${price} needed)` };
      t.owner = who.ref;
      t.ownerName = cleanName(who.name, "Somebody");
      t.since = now;
      t.tipAt = 0;
      t.s = fresh(t0, who, now, price, null);
      return out({ charge: price, pay: 0, reason: "biz_buy", memo: def.kind, msg: `You own ${t.s.name}!` });
    }
    const until = protectedUntil(t0);
    if (now < until) return { error: `${t0.ownerName} only just bought it. It can be bought out in ${Math.ceil((until - now) / H)}h` };
    const price = buyoutPrice(t0, now);
    if (ctx.balance < price) return { error: `not enough coins (${price} needed)` };
    const left = t0.s ? Math.floor(till(def, t0.s, now)) : 0;
    t.owner = who.ref;
    t.ownerName = cleanName(who.name, "Somebody");
    t.since = now;
    t.tipAt = 0;
    t.s = fresh(t0, who, now, price, t0.s);
    return out({
      charge: price,
      pay: 0,
      payOther: { ref: t0.owner, amount: price + left, memo: `${cleanName(who.name, "Somebody")} bought out ${t0.s?.name ?? def.kind}` },
      reason: "biz_buyout",
      memo: def.kind,
      msg: `You bought out ${t0.ownerName}. ${t.s.name} is yours!`,
    });
  }

  if (!mine || !t.s) return { error: t0.owner ? `${t0.ownerName} owns this one` : "nobody owns this one yet" };
  const s = t.s;

  switch (act.kind) {
    case "collect": {
      const have = till(def, s, now);
      if (room <= 0) return { error: "your businesses have paid all they can today" };
      const pay = Math.min(Math.floor(have), room);
      if (pay <= 0) return { error: "the till is empty" };
      const full = Math.min(1, have / Math.max(1, tillCap(def, s.lvl)));
      s.bank = have - pay;
      s.t = now;
      tend(def, s, now, COLLECT_STARS * full);
      s.earned += pay;
      return out({ charge: 0, pay, capped: true, reason: "biz_till", memo: s.name, msg: `+${pay} from the till` });
    }
    case "serve": {
      if (now - t0.tipAt < TIP_GAP_MS) return { error: "one customer at a time" };
      const pay = Math.min(tipFor(def, s.lvl), room);
      tend(def, s, now, SERVE_STARS);
      s.served += 1;
      s.earned += pay;
      t.tipAt = now;
      return out({ charge: 0, pay, capped: true, reason: "biz_tip", memo: s.name, msg: pay > 0 ? `+${pay} tip` : "served" });
    }
    case "upgrade": {
      const cost = upgradeCost(def, s.lvl);
      if (cost == null) return { error: "it's as big as it gets" };
      if (ctx.balance < cost) return { error: `not enough coins (${cost} needed)` };
      settle(def, s, now);
      s.lvl += 1;
      s.up += cost;
      tend(def, s, now, 0.2);
      return out({ charge: cost, pay: 0, reason: "biz_upgrade", memo: `${s.name}: ${LEVELS[s.lvl].name}`, msg: LEVELS[s.lvl].name });
    }
    case "insure": {
      if (!canInsure(s, now)) return { error: "already insured as long as it goes" };
      const cost = insureCost(def);
      if (ctx.balance < cost) return { error: `not enough coins (${cost} needed)` };
      settle(def, s, now);
      s.ins = Math.max(s.ins, now) + INSURE_DAYS * DAY_MS;
      tend(def, s, now, 0);
      return out({ charge: cost, pay: 0, reason: "biz_insure", memo: s.name, msg: "Insured for 3 more days" });
    }
    case "sell": {
      const price = shopValue(def, s, now);
      const left = Math.floor(till(def, s, now));
      t.owner = null;
      t.ownerName = "";
      t.s = null;
      t.since = 0;
      t.tipAt = 0;
      // The sale itself is not capped; what was in the till is.
      const tillPart = Math.min(left, room);
      return out({ charge: 0, pay: price + tillPart, capPart: tillPart, reason: "biz_sell", memo: s.name, msg: `Sold ${s.name} for ${price}` });
    }
    case "rename": {
      s.name = cleanName(act.name, s.name);
      return out({ charge: 0, pay: 0, reason: "", memo: "", msg: "Renamed" });
    }
  }
  return { error: "unknown action" };
}

/** What everybody may see of a business. Your own comes back whole. */
export interface PublicShop {
  id: BizId;
  /** null: for sale. */
  ownerName: string | null;
  mine: boolean;
  /** The sign, the level and the stars are public (they are on the building). The rest only for its owner. */
  name: string | null;
  lvl: number;
  stars: number;
  s: OwnedShop | null;
  buyout: number;
  /** Wall-clock ms until it can be bought out (0: now). */
  protectedUntil: number;
}

export function publicView(t: TownShop, me: string | null, now: number): PublicShop {
  const mine = !!me && t.owner === me;
  return {
    id: t.id,
    ownerName: t.owner ? t.ownerName || "Somebody" : null,
    mine,
    name: t.s?.name ?? null,
    lvl: t.s?.lvl ?? 0,
    stars: t.s ? Math.round(starsAt(t.s, now) * 10) / 10 : START_STARS,
    s: mine ? t.s : null,
    buyout: t.owner ? buyoutPrice(t, now) : marketPrice(defOf(t.id), now),
    protectedUntil: protectedUntil(t) > now ? protectedUntil(t) : 0,
  };
}

/** Read a row back from storage, distrusting all of it. */
export function cleanShop(id: BizId, raw: Partial<TownShop> & { s?: unknown }, now: number): TownShop {
  const num = (v: unknown, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const t = emptyShop(id);
  t.ver = Math.max(0, Math.floor(num(raw.ver)));
  if (!raw.owner || !raw.s || typeof raw.s !== "object") return t;
  const def = defOf(id);
  const r = raw.s as unknown as Record<string, unknown>;
  const lvl = Math.max(0, Math.min(LEVELS.length - 1, Math.floor(num(r.lvl))));
  t.owner = String(raw.owner);
  t.ownerName = cleanName(raw.ownerName, "Somebody");
  t.since = Math.min(now, num(raw.since, now));
  t.tipAt = Math.min(now, num(raw.tipAt));
  t.s = {
    lvl,
    t: Math.min(now, num(r.t, now)),
    bank: Math.max(0, Math.min(tillCap(def, lvl), num(r.bank))),
    name: cleanName(r.name, `Vibe ${def.noun}`),
    served: Math.max(0, Math.floor(num(r.served))),
    earned: Math.max(0, Math.floor(num(r.earned))),
    rep: Math.max(1, Math.min(5, num(r.rep, START_STARS))),
    seen: Math.min(now, num(r.seen, now)),
    ins: Math.max(0, Math.min(now + 7 * DAY_MS, num(r.ins))),
    paid: Math.max(0, Math.floor(num(r.paid, def.price))),
    up: Math.max(0, Math.floor(num(r.up))),
  };
  return t;
}
