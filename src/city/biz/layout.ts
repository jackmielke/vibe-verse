/**
 * Vibe Biz Row's numbers and rules, kept pure so a test can hold them.
 *
 * Block (4, 3), straight across the parade street from the plaza (centre
 * x 0, z -40). Four storefronts face the street, each for sale. Buy one and it
 * is yours: your name on the sign, the shutter rolls up, customers start to
 * queue. The till fills on the wall clock while you are away (up to
 * `TILL_HOURS`), you collect it at the counter, and you can step behind the
 * counter and serve the queue yourself for tips. Upgrades hire a helper and
 * then make the place famous.
 *
 * A prototype: ownership lives on this device (localStorage `city.biz`), and
 * coins go through the city jar mirror like every other city payout, capped
 * at `DAY_CAP` a UTC day from businesses.
 */

export const BIZ_CENTRE = { x: 0, z: -40 } as const;
export const BIZ_RESERVE = { gx: 4, gz: 3, ground: "pave" as const, trees: false };

/** Each storefront's width along the street, and the gap between neighbours. */
export const SHOP_W = 6.3;
export const SHOP_GAP = 0.3;
/** The shop fronts' face, the open side toward the parade street (+z). */
export const FRONT_Z = BIZ_CENTRE.z + 10;
/** How deep the open shop is, front to back wall. */
export const ROOM_D = 5;
/** The counter runs across the room this far inside the front. */
export const COUNTER_IN = 1.3;
export const COUNTER_H = 1.05;
/** The building goes back to here (the block's north kerb). */
export const BACK_Z = BIZ_CENTRE.z - 12.8;
/** The gap at the counter's east end, to walk behind it. */
export const FLAP_W = 1.0;
/** Close enough to the shop to buy, collect or upgrade. */
export const ACT_R = 3.6;
/** Things that move stop when nobody is this close. */
export const WAKE_R = 150;

import { SHIFT_MS, effectsFor, hash32, multOf, newsFor, shiftOf, shiftStart, type BizTag, type BizWhere, type Effect } from "./news";

export type BizId = "lemonade" | "tacos" | "boba" | "dogspa" | "hotdog" | "gelato" | "churros" | "surf";

export interface BizDef {
  id: BizId;
  /** What it is, on the For Sale board. */
  kind: string;
  /** Default sign after "<name>'s". */
  noun: string;
  emoji: string;
  price: number;
  /** Coins an hour at level 1. */
  rate: number;
  /** A tip for serving one customer yourself, at level 1. */
  tip: number;
  /** Awning stripes and the sign's colours. */
  awning: [string, string];
  sign: { bg: string; ink: string };
  /** What a served customer says. */
  thanks: string[];
  /** Where it stands: the row, or a cart somewhere in the city. */
  where: BizWhere;
  /** What the Business News reads to decide if a story touches it. */
  tags: BizTag[];
}

export const BIZ: BizDef[] = [
  {
    id: "lemonade", kind: "Lemonade Stand", noun: "Lemonade", emoji: "🍋", price: 25, rate: 8, tip: 1,
    awning: ["#ffd84a", "#ffffff"], sign: { bg: "#fff3a6", ink: "#3a7a1c" },
    thanks: ["Sour! Perfect.", "Tastes like summer.", "One more? Kidding. Unless..."],
    where: "row", tags: ["cold", "outdoor"],
  },
  {
    id: "tacos", kind: "Taco Window", noun: "Tacos", emoji: "🌮", price: 120, rate: 20, tip: 2,
    awning: ["#ff7a1a", "#2e9e5b"], sign: { bg: "#2e9e5b", ink: "#fff4d6" },
    thanks: ["Extra salsa, you get me.", "Best taco on the parade street.", "I'd tip twice if I could."],
    where: "row", tags: ["food"],
  },
  {
    id: "boba", kind: "Boba Bar", noun: "Boba", emoji: "🧋", price: 300, rate: 40, tip: 3,
    awning: ["#ff8fc7", "#9ff0d4"], sign: { bg: "#ffe1f0", ink: "#7a2a5c" },
    thanks: ["The pearls are perfect.", "Half sugar, full happiness.", "Brain freeze. Worth it."],
    where: "row", tags: ["cold", "cozy"],
  },
  {
    id: "dogspa", kind: "Dog Spa", noun: "Dog Spa", emoji: "🐶", price: 600, rate: 70, tip: 5,
    awning: ["#4aa8ff", "#ffffff"], sign: { bg: "#1f5fa8", ink: "#ffffff" },
    thanks: ["He's never been this fluffy.", "She smells like a cupcake now.", "Same time next week? He insists."],
    where: "row", tags: ["cozy"],
  },
];

/**
 * Carts for sale out in the city, away from the row. They earn, level, take
 * the news and sell like a shop; there is no counter to serve from. Where each
 * one stands is City's to say (it knows the places), see `buildBiz`'s sites.
 */
export const KIOSKS: BizDef[] = [
  {
    id: "hotdog", kind: "Hot Dog Cart", noun: "Dogs", emoji: "🌭", price: 60, rate: 12, tip: 1,
    awning: ["#e3262f", "#ffd84a"], sign: { bg: "#e3262f", ink: "#fff4d6" },
    thanks: ["Mustard and onions, perfect."], where: "pier", tags: ["food", "outdoor", "tourist"],
  },
  {
    id: "churros", kind: "Churro Cart", noun: "Churros", emoji: "🥨", price: 90, rate: 16, tip: 1,
    awning: ["#c8742b", "#fff1d6"], sign: { bg: "#7a3e12", ink: "#ffe1a8" },
    thanks: ["Cinnamon everywhere. Worth it."], where: "park", tags: ["food", "tourist"],
  },
  {
    id: "gelato", kind: "Gelato Cart", noun: "Gelato", emoji: "🍨", price: 180, rate: 28, tip: 2,
    awning: ["#9ff0d4", "#ffc2e0"], sign: { bg: "#ffffff", ink: "#2a7a64" },
    thanks: ["Pistachio. Every time."], where: "fair", tags: ["cold", "outdoor", "tourist"],
  },
  {
    id: "surf", kind: "Surf Rentals", noun: "Surf Co.", emoji: "🏄", price: 450, rate: 55, tip: 4,
    awning: ["#1fb5c9", "#ffffff"], sign: { bg: "#0f5f7a", ink: "#ffffff" },
    thanks: ["Bringing it back with sand in it."], where: "marina", tags: ["outdoor", "tourist", "sporty"],
  },
];

/** Every business in town, row first. The Business News picks from this order. */
export const ALL: BizDef[] = [...BIZ, ...KIOSKS];
export const ALL_IDS: BizId[] = ALL.map((d) => d.id);

export function defOf(id: BizId): BizDef {
  return ALL.find((d) => d.id === id)!;
}

export function isKiosk(id: BizId): boolean {
  return KIOSKS.some((d) => d.id === id);
}

export interface LevelDef {
  name: string;
  /** What the upgrade button says to reach this level. */
  verb: string;
  /** Rate and tip multiplier. */
  mult: number;
  /** Cost to reach this level, as a multiple of the shop's price. */
  costX: number;
  /** Seconds between new customers joining the queue. */
  every: number;
}

export const LEVELS: LevelDef[] = [
  { name: "Just you", verb: "", mult: 1, costX: 0, every: 14 },
  { name: "Hired help", verb: "Hire a helper", mult: 2, costX: 1, every: 10 },
  { name: "Famous", verb: "Go famous (neon + a second line)", mult: 3.5, costX: 2.5, every: 7 },
];

/** The till holds this many hours of takings, then stops filling. */
export const TILL_HOURS = 4;
/** Most coins businesses pay out per UTC day on this device (till plus tips). Selling a business is not counted. */
export const DAY_CAP = 400;
/** Queue length at the counter. */
export const QUEUE_MAX = 3;
export const NAME_MAX = 22;

export function shopX(i: number): number {
  const span = BIZ.length * SHOP_W + (BIZ.length - 1) * SHOP_GAP;
  return BIZ_CENTRE.x - span / 2 + SHOP_W / 2 + i * (SHOP_W + SHOP_GAP);
}

export function bizIndex(id: BizId): number {
  return BIZ.findIndex((b) => b.id === id);
}

/** Where the first customer in line stands, and the ones behind them. */
export function queueSpot(i: number, k: number): { x: number; z: number } {
  return { x: shopX(i) - 0.6 - k * 0.85, z: FRONT_Z + 0.75 + k * 0.25 };
}

/** Behind the counter: where you stand to serve. */
export function behindCounter(i: number, x: number, z: number): boolean {
  const cx = shopX(i);
  return Math.abs(x - cx) < SHOP_W / 2 - 0.2 && z < FRONT_Z - COUNTER_IN - 0.15 && z > FRONT_Z - ROOM_D + 0.1;
}

/** The shop you are at (in front of it or inside it), or -1. */
export function shopAt(x: number, z: number): number {
  if (z > FRONT_Z + ACT_R || z < FRONT_Z - ROOM_D) return -1;
  for (let i = 0; i < BIZ.length; i++) if (Math.abs(x - shopX(i)) < SHOP_W / 2 + 0.1) return i;
  return -1;
}

// ---- Ownership and money ----------------------------------------------------

export interface OwnedShop {
  /** 0, 1 or 2: index into LEVELS. */
  lvl: number;
  /** Wall-clock ms the till started counting from (with `bank` already in it). */
  t: number;
  /** Coins already in the till at `t` (what the day's cap held back last time). */
  bank: number;
  name: string;
  served: number;
  earned: number;
  /** Stars (1 to 5) as of `seen`. They slip while nobody looks after the place. */
  rep: number;
  /** Wall-clock ms somebody last looked after it (collected, served, upgraded, insured). */
  seen: number;
  /** Insured until this wall-clock ms (0: never). */
  ins: number;
  /** What the shop cost, and what went into upgrades, for its value. */
  paid: number;
  up: number;
}

export interface BizSave {
  v: 1;
  shops: Partial<Record<BizId, OwnedShop>>;
  /** UTC day of `paid`. */
  day: string;
  paid: number;
  /** Coins made selling businesses, all time, for the portfolio. */
  sold: number;
}

export function emptySave(): BizSave {
  return { v: 1, shops: {}, day: "", paid: 0, sold: 0 };
}

export function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function cleanName(s: unknown, fallback: string): string {
  const t = String(s ?? "").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, NAME_MAX);
  return t || fallback;
}

export function defaultName(player: string, def: BizDef): string {
  const who = cleanName(player, "").split(" ")[0];
  if (!who) return `Vibe ${def.noun}`;
  return cleanName(`${who}${/s$/i.test(who) ? "'" : "'s"} ${def.noun}`, `Vibe ${def.noun}`);
}

const num = (v: unknown, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

/** Anything read back from storage goes through here. Old saves (before stars and the news) come through intact. */
export function sanitize(raw: unknown, now: number): BizSave {
  const out = emptySave();
  if (!raw || typeof raw !== "object") return out;
  const r = raw as Record<string, unknown>;
  const shops = (r.shops && typeof r.shops === "object" ? r.shops : {}) as Record<string, unknown>;
  for (const def of ALL) {
    const s = shops[def.id] as Record<string, unknown> | undefined;
    if (!s || typeof s !== "object") continue;
    const lvl = Math.max(0, Math.min(LEVELS.length - 1, Math.floor(num(s.lvl))));
    let t = num(s.t, now);
    if (t > now) t = now;
    let seen = num(s.seen, now);
    if (seen > now) seen = now;
    out.shops[def.id] = {
      lvl,
      t,
      bank: Math.max(0, Math.min(tillCap(def, lvl), num(s.bank))),
      name: cleanName(s.name, `Vibe ${def.noun}`),
      served: Math.max(0, Math.floor(num(s.served))),
      earned: Math.max(0, Math.floor(num(s.earned))),
      rep: Math.max(1, Math.min(5, num(s.rep, START_STARS))),
      seen,
      ins: Math.max(0, Math.min(now + INSURE_MAX_DAYS * DAY_MS, num(s.ins))),
      paid: Math.max(0, Math.floor(num(s.paid, def.price))),
      up: Math.max(0, Math.floor(num(s.up))),
    };
  }
  out.day = typeof r.day === "string" ? r.day.slice(0, 10) : "";
  out.paid = Math.max(0, Math.floor(num(r.paid)));
  out.sold = Math.max(0, Math.floor(num(r.sold)));
  return out;
}

export function ratePerHour(def: BizDef, lvl: number): number {
  return def.rate * LEVELS[lvl].mult;
}

export function tipFor(def: BizDef, lvl: number): number {
  return Math.max(1, Math.round(def.tip * LEVELS[lvl].mult));
}

export function tillCap(def: BizDef, lvl: number): number {
  return Math.round(ratePerHour(def, lvl) * TILL_HOURS);
}

// ---- Stars -------------------------------------------------------------------

const DAY_MS = 86_400_000;
export const START_STARS = 3;
/** Nobody minds for this long; after it the stars slip `SLIP_PER_DAY` a day. */
export const GRACE_H = 12;
export const SLIP_PER_DAY = 1;
/** Stars for emptying the till after a full till's wait (less for a quick look). */
export const COLLECT_STARS = 0.3;
export const SERVE_STARS = 0.05;

/** A shop's stars at a moment, with the slip from neglect since `seen`. */
export function starsAt(s: OwnedShop, at: number): number {
  const idle = Math.max(0, at - s.seen - GRACE_H * 3_600_000);
  return Math.max(1, Math.min(5, s.rep - (idle / DAY_MS) * SLIP_PER_DAY));
}

/** Stars scale the takings: 1 star 0.6x, 3 stars 1x, 5 stars 1.4x. */
export function starMult(stars: number): number {
  return 0.4 + 0.2 * stars;
}

// ---- The news, per shop ------------------------------------------------------

const newsCache = new Map<number, ReturnType<typeof newsFor>>();
const nameOf = (id: string) => defOf(id as BizId)?.kind ?? id;

/** The paper for one shift (cached; it never changes). */
export function shiftNews(shift: number) {
  let n = newsCache.get(shift);
  if (!n) {
    n = newsFor(shift, ALL_IDS, nameOf);
    if (newsCache.size > 64) newsCache.clear();
    newsCache.set(shift, n);
  }
  return n;
}

export function insuredAt(s: OwnedShop | undefined, at: number): boolean {
  return !!s && s.ins > at;
}

/** What the shift's news does to this business (owned or not). */
export function shopEffects(def: BizDef, s: OwnedShop | undefined, at: number): Effect[] {
  const sh = shiftOf(at);
  return effectsFor(shiftNews(sh), def, { stars: s ? starsAt(s, shiftStart(sh)) : START_STARS, insured: insuredAt(s, shiftStart(sh)) });
}

/** Coins an hour right now, everything counted. */
export function rateNow(def: BizDef, s: OwnedShop, at: number): number {
  return ratePerHour(def, s.lvl) * starMult(starsAt(s, at)) * multOf(shopEffects(def, s, at));
}

/** Coins in the till now (not yet capped by the day). Walks the shifts since the till last started. */
export function till(def: BizDef, s: OwnedShop, now: number): number {
  const cap = tillCap(def, s.lvl);
  let have = s.bank;
  let t = s.t;
  for (let k = 0; k < 4000 && t < now && have < cap; k++) {
    const sh = shiftOf(t);
    const end = Math.min(now, shiftStart(sh + 1));
    have += (rateNow(def, s, t) * (end - t)) / 3_600_000;
    t = end;
  }
  return Math.min(cap, Math.max(0, have));
}

/** Seconds until the till is full at the current rate, 0 if it is, -1 if nothing is coming in. */
export function fullIn(def: BizDef, s: OwnedShop, now: number): number {
  const left = tillCap(def, s.lvl) - till(def, s, now);
  if (left <= 0) return 0;
  const r = rateNow(def, s, now);
  return r <= 0 ? -1 : Math.ceil((left / r) * 3600);
}

/** Put what is in the till into `bank` and restart its clock (before anything that changes the rate). */
export function settle(def: BizDef, s: OwnedShop, now: number) {
  s.bank = till(def, s, now);
  s.t = now;
}

/** Somebody looked after the shop: the slip so far is kept and `bonus` stars added. */
export function tend(def: BizDef, s: OwnedShop, now: number, bonus: number) {
  settle(def, s, now);
  s.rep = Math.min(5, starsAt(s, now) + bonus);
  s.seen = now;
}

export function upgradeCost(def: BizDef, lvl: number): number | null {
  const next = LEVELS[lvl + 1];
  return next ? Math.round(def.price * next.costX) : null;
}

/** How much more businesses may pay today. Rolls the day over. */
export function roomToday(save: BizSave, now: number): number {
  const d = utcDay(now);
  if (save.day !== d) {
    save.day = d;
    save.paid = 0;
  }
  return Math.max(0, DAY_CAP - save.paid);
}

/**
 * Empty the till into the wallet. Returns the coins paid. If the day's cap
 * cuts it short, the rest stays in the till, so nothing is lost, only waited
 * for. Collecting is looking after the place: stars, more for a fuller till.
 */
export function collect(save: BizSave, id: BizId, now: number): number {
  const def = defOf(id);
  const s = save.shops[id];
  if (!def || !s) return 0;
  const have = till(def, s, now);
  const pay = Math.min(Math.floor(have), roomToday(save, now));
  if (pay <= 0) return 0;
  const full = Math.min(1, have / Math.max(1, tillCap(def, s.lvl)));
  s.bank = have - pay;
  s.t = now;
  tend(def, s, now, COLLECT_STARS * full);
  s.earned += pay;
  save.paid += pay;
  return pay;
}

/** A tip for serving one customer. Returns the coins paid (0 once the day is spent). */
export function serveTip(save: BizSave, id: BizId, now: number): number {
  const def = defOf(id);
  const s = save.shops[id];
  if (!def || !s) return 0;
  const pay = Math.min(tipFor(def, s.lvl), roomToday(save, now));
  tend(def, s, now, SERVE_STARS);
  s.served += 1;
  s.earned += pay;
  save.paid += pay;
  return pay;
}

/** Buy a shop. The caller has already taken `cost` (today's market price) from the wallet. */
export function buy(save: BizSave, id: BizId, name: string, now: number, cost = defOf(id).price): OwnedShop {
  const s: OwnedShop = { lvl: 0, t: now, bank: 0, name, served: 0, earned: 0, rep: START_STARS, seen: now, ins: 0, paid: cost, up: 0 };
  save.shops[id] = s;
  return s;
}

/** Level up. The caller has already taken `upgradeCost` from the wallet. Collects first so the new rate starts now. */
export function upgrade(save: BizSave, id: BizId, now: number): number {
  const s = save.shops[id];
  if (!s || s.lvl >= LEVELS.length - 1) return 0;
  const def = defOf(id);
  const cost = upgradeCost(def, s.lvl) ?? 0;
  const paid = collect(save, id, now);
  // Whatever the cap kept back stays in the till.
  settle(def, s, now);
  s.lvl += 1;
  s.up += cost;
  tend(def, s, now, 0.2);
  return paid;
}

// ---- The market --------------------------------------------------------------

export function dayNumber(now: number): number {
  return Math.floor(now / DAY_MS);
}

/**
 * How the market prices this kind of business on a UTC day: two slow waves and
 * a daily wobble, different per business, about 0.7x to 1.3x. The same for
 * everybody, so "buy low, sell high" is a real thing to watch for.
 */
export function marketIdx(id: BizId, day: number): number {
  const k = Math.max(0, ALL_IDS.indexOf(id)) + 1;
  const p1 = (hash32(k, 1) / 4294967296) * Math.PI * 2;
  const p2 = (hash32(k, 2) / 4294967296) * Math.PI * 2;
  const wob = hash32(k, day) / 4294967296 - 0.5;
  return 1 + 0.17 * Math.sin(day / 6.1 + p1) + 0.09 * Math.sin(day / 2.7 + p2) + 0.08 * wob;
}

/** Today's asking price for a business nobody owns. */
export function marketPrice(def: BizDef, now: number): number {
  return Math.max(1, Math.round(def.price * marketIdx(def.id, dayNumber(now))));
}

/** Today's market against yesterday's, as a fraction (+0.06 is up 6%). */
export function marketTrend(def: BizDef, now: number): number {
  const d = dayNumber(now);
  return marketIdx(def.id, d) / marketIdx(def.id, d - 1) - 1;
}

/** What a buyer would pay you today: the market price, half of what went into upgrades, scaled by the stars. */
export function shopValue(def: BizDef, s: OwnedShop, now: number): number {
  const stars = starsAt(s, now);
  return Math.max(1, Math.round((def.price * marketIdx(def.id, dayNumber(now)) + s.up * 0.5) * (0.7 + 0.1 * stars)));
}

/** Sell: the shop goes back on the market. Returns the price, which the caller pays out (and the till, collected first). */
export function sell(save: BizSave, id: BizId, now: number): { price: number; till: number } {
  const s = save.shops[id];
  if (!s) return { price: 0, till: 0 };
  const def = defOf(id);
  const price = shopValue(def, s, now);
  const t = collect(save, id, now);
  delete save.shops[id];
  save.sold += price;
  return { price, till: t };
}

// ---- Insurance -----------------------------------------------------------------

export const INSURE_DAYS = 3;
export const INSURE_MAX_DAYS = 7;

/** Three days of cover against raccoons, burst pipes and power cuts. */
export function insureCost(def: BizDef): number {
  return Math.max(5, Math.round(def.price * 0.12));
}

/** False if the cover already runs as far as it can. The caller has taken `insureCost`. */
export function canInsure(s: OwnedShop, now: number): boolean {
  return Math.max(s.ins, now) + INSURE_DAYS * DAY_MS <= now + INSURE_MAX_DAYS * DAY_MS;
}

export function insure(save: BizSave, id: BizId, now: number): boolean {
  const s = save.shops[id];
  if (!s || !canInsure(s, now)) return false;
  const def = defOf(id);
  settle(def, s, now);
  s.ins = Math.max(s.ins, now) + INSURE_DAYS * DAY_MS;
  tend(def, s, now, 0);
  return true;
}

export { SHIFT_MS, shiftOf, shiftStart };


export function fmtWait(sec: number): string {
  if (sec < 0) return "closed this shift";
  if (sec === 0) return "full";
  const h = Math.floor(sec / 3600);
  const m = Math.ceil((sec % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}

/** Spawn on the plaza side of the parade street, looking at the row. */
export const SPAWN = { x: BIZ_CENTRE.x + 2, z: FRONT_Z + 9, yaw: Math.PI } as const;
