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

export type BizId = "lemonade" | "tacos" | "boba" | "dogspa";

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
}

export const BIZ: BizDef[] = [
  {
    id: "lemonade", kind: "Lemonade Stand", noun: "Lemonade", emoji: "🍋", price: 25, rate: 8, tip: 1,
    awning: ["#ffd84a", "#ffffff"], sign: { bg: "#fff3a6", ink: "#3a7a1c" },
    thanks: ["Sour! Perfect.", "Tastes like summer.", "One more? Kidding. Unless..."],
  },
  {
    id: "tacos", kind: "Taco Window", noun: "Tacos", emoji: "🌮", price: 120, rate: 20, tip: 2,
    awning: ["#ff7a1a", "#2e9e5b"], sign: { bg: "#2e9e5b", ink: "#fff4d6" },
    thanks: ["Extra salsa, you get me.", "Best taco on the parade street.", "I'd tip twice if I could."],
  },
  {
    id: "boba", kind: "Boba Bar", noun: "Boba", emoji: "🧋", price: 300, rate: 40, tip: 3,
    awning: ["#ff8fc7", "#9ff0d4"], sign: { bg: "#ffe1f0", ink: "#7a2a5c" },
    thanks: ["The pearls are perfect.", "Half sugar, full happiness.", "Brain freeze. Worth it."],
  },
  {
    id: "dogspa", kind: "Dog Spa", noun: "Dog Spa", emoji: "🐶", price: 600, rate: 70, tip: 5,
    awning: ["#4aa8ff", "#ffffff"], sign: { bg: "#1f5fa8", ink: "#ffffff" },
    thanks: ["He's never been this fluffy.", "She smells like a cupcake now.", "Same time next week? He insists."],
  },
];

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
/** Most coins businesses pay out per UTC day on this device (till plus tips). */
export const DAY_CAP = 250;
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
  /** Wall-clock ms the till was last at zero. */
  t: number;
  name: string;
  served: number;
  earned: number;
}

export interface BizSave {
  v: 1;
  shops: Partial<Record<BizId, OwnedShop>>;
  /** UTC day of `paid`. */
  day: string;
  paid: number;
}

export function emptySave(): BizSave {
  return { v: 1, shops: {}, day: "", paid: 0 };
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

/** Anything read back from storage goes through here. */
export function sanitize(raw: unknown, now: number): BizSave {
  const out = emptySave();
  if (!raw || typeof raw !== "object") return out;
  const r = raw as Record<string, unknown>;
  const shops = (r.shops && typeof r.shops === "object" ? r.shops : {}) as Record<string, unknown>;
  for (const def of BIZ) {
    const s = shops[def.id] as Record<string, unknown> | undefined;
    if (!s || typeof s !== "object") continue;
    const lvl = Math.max(0, Math.min(LEVELS.length - 1, Math.floor(Number(s.lvl) || 0)));
    let t = Number(s.t);
    if (!Number.isFinite(t) || t > now) t = now;
    out.shops[def.id] = {
      lvl,
      t,
      name: cleanName(s.name, `Vibe ${def.noun}`),
      served: Math.max(0, Math.floor(Number(s.served) || 0)),
      earned: Math.max(0, Math.floor(Number(s.earned) || 0)),
    };
  }
  out.day = typeof r.day === "string" ? r.day.slice(0, 10) : "";
  out.paid = Math.max(0, Math.floor(Number(r.paid) || 0));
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

/** Coins in the till now (not yet capped by the day). */
export function till(def: BizDef, s: OwnedShop, now: number): number {
  const hours = Math.max(0, now - s.t) / 3_600_000;
  return Math.min(tillCap(def, s.lvl), hours * ratePerHour(def, s.lvl));
}

/** Seconds until the till is full, 0 if it is. */
export function fullIn(def: BizDef, s: OwnedShop, now: number): number {
  const left = tillCap(def, s.lvl) - till(def, s, now);
  return left <= 0 ? 0 : Math.ceil((left / ratePerHour(def, s.lvl)) * 3600);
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
 * cuts it short, the rest stays in the till (the clock is moved back by what
 * is left), so nothing is lost, only waited for.
 */
export function collect(save: BizSave, id: BizId, now: number): number {
  const def = BIZ[bizIndex(id)];
  const s = save.shops[id];
  if (!def || !s) return 0;
  const have = till(def, s, now);
  const pay = Math.min(Math.floor(have), roomToday(save, now));
  if (pay <= 0) return 0;
  const left = have - pay;
  s.t = now - (left / ratePerHour(def, s.lvl)) * 3_600_000;
  s.earned += pay;
  save.paid += pay;
  return pay;
}

/** A tip for serving one customer. Returns the coins paid (0 once the day is spent). */
export function serveTip(save: BizSave, id: BizId, now: number): number {
  const def = BIZ[bizIndex(id)];
  const s = save.shops[id];
  if (!def || !s) return 0;
  const pay = Math.min(tipFor(def, s.lvl), roomToday(save, now));
  s.served += 1;
  s.earned += pay;
  save.paid += pay;
  return pay;
}

/** Buy a shop. The caller has already taken `def.price` from the wallet. */
export function buy(save: BizSave, id: BizId, name: string, now: number): OwnedShop {
  const s: OwnedShop = { lvl: 0, t: now, name, served: 0, earned: 0 };
  save.shops[id] = s;
  return s;
}

/** Level up. The caller has already taken `upgradeCost` from the wallet. Collects first so the new rate starts now. */
export function upgrade(save: BizSave, id: BizId, now: number): number {
  const s = save.shops[id];
  if (!s || s.lvl >= LEVELS.length - 1) return 0;
  const paid = collect(save, id, now);
  // Whatever the cap kept back stays, converted to the new rate.
  const def = BIZ[bizIndex(id)];
  const keep = till(def, s, now);
  s.lvl += 1;
  s.t = now - (keep / ratePerHour(def, s.lvl)) * 3_600_000;
  return paid;
}

export function fmtWait(sec: number): string {
  if (sec <= 0) return "full";
  const h = Math.floor(sec / 3600);
  const m = Math.ceil((sec % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}

/** Spawn on the plaza side of the parade street, looking at the row. */
export const SPAWN = { x: BIZ_CENTRE.x + 2, z: FRONT_Z + 9, yaw: Math.PI } as const;
