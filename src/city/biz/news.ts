/**
 * The Vibe City Business News: luck and trouble for every business in town.
 *
 * Time is cut into six-hour shifts on the UTC clock. Each shift has a
 * weather report, maybe a city happening and maybe some trouble, all picked
 * from the shift's number, so every device in the world reads the same paper
 * (and a shared economy later needs nothing more). Nothing here is random at
 * runtime and nothing is stored.
 *
 * An event touches businesses by tag (`cold`, `food`, `tourist` ...), by
 * where they stand (`row`, `pier` ...) or one business by id, and multiplies
 * what it takes in that shift. Two kinds read your own shop:
 *
 *  - an **inspection** shuts a shop under three stars for the shift (ON HOLD)
 *    and gives a clean one a little bump, so neglect has a price;
 *  - **insurable** trouble (raccoons, a power cut, a burst pipe) does nothing
 *    to a shop with cover.
 */

export const SHIFT_MS = 6 * 3_600_000;

export type BizTag = "cold" | "food" | "cozy" | "outdoor" | "tourist" | "sporty";
export type BizWhere = "row" | "pier" | "fair" | "park" | "marina";

/** What an event needs to know about a business to decide if it applies. */
export interface NewsTarget {
  id: string;
  where: BizWhere;
  tags: readonly BizTag[];
}

export interface NewsEvent {
  /** Stable key for the kind of event. */
  key: string;
  emoji: string;
  headline: string;
  /** One line on what it means for a business. */
  blurb: string;
  good: boolean;
  /** Who it touches: everybody with any of these tags, at any of these places, or these ids. */
  tags?: BizTag[];
  where?: BizWhere[];
  ids?: string[];
  mult: number;
  insurable?: boolean;
  inspection?: boolean;
}

/** Below this many stars an inspection puts the shop ON HOLD for the shift. */
export const INSPECT_PASS = 3;
/** A clean shop's bump when the inspector leaves happy. */
export const INSPECT_BONUS = 1.15;

// ---- The seed --------------------------------------------------------------

/** A small integer hash, the same everywhere. */
export function hash32(...n: number[]): number {
  let h = 2166136261 >>> 0;
  for (const v of n) {
    h ^= v >>> 0;
    h = Math.imul(h, 16777619) >>> 0;
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995) >>> 0;
    h ^= h >>> 15;
  }
  return h >>> 0;
}

/** A float in [0, 1) from a shift and a slot. */
function roll(shift: number, slot: number): number {
  return hash32(shift, slot, 0x9e37) / 4294967296;
}

export function shiftOf(now: number): number {
  return Math.floor(now / SHIFT_MS);
}

export function shiftStart(shift: number): number {
  return shift * SHIFT_MS;
}

// ---- What can happen ---------------------------------------------------------

const WEATHER: Array<Omit<NewsEvent, "key"> & { key: string; w: number }> = [
  { key: "sunny", w: 5, emoji: "☀️", headline: "Sunny and mild", blurb: "A normal day for business.", good: true, mult: 1 },
  { key: "heat", w: 2, emoji: "🥵", headline: "Heat wave!", blurb: "Cold drinks and treats fly off the counter.", good: true, tags: ["cold"], mult: 1.8 },
  { key: "rain", w: 2, emoji: "🌧️", headline: "Rain all shift", blurb: "Outdoor stands go quiet. Cozy places fill up.", good: false, tags: ["outdoor"], mult: 0.5 },
  { key: "fog", w: 1, emoji: "🌫️", headline: "Thick fog rolls in", blurb: "The tourists stay in their hotels.", good: false, tags: ["tourist"], mult: 0.7 },
  { key: "surf", w: 1, emoji: "🌊", headline: "Big swell on the beaches", blurb: "Everybody wants a board.", good: true, tags: ["sporty"], mult: 2 },
];

/** The cozy half of the rain: a second effect riding along with it. */
const RAIN_COZY: NewsEvent = { key: "rain-cozy", emoji: "☕", headline: "Everybody ducks inside", blurb: "Cozy places are packed while it pours.", good: true, tags: ["cozy"], mult: 1.4 };

const HAPPENINGS: Array<NewsEvent & { w: number }> = [
  { key: "parade", w: 2, emoji: "🎉", headline: "Parade down the parade street", blurb: "Crowds right outside Biz Row.", good: true, where: ["row"], mult: 1.5 },
  { key: "cruise", w: 2, emoji: "🛳️", headline: "A cruise ship is in", blurb: "Tourists everywhere, wallets out.", good: true, tags: ["tourist"], mult: 1.6 },
  { key: "game", w: 2, emoji: "⚾", headline: "Big game at the Ballpark", blurb: "Hungry fans on every corner.", good: true, tags: ["food"], mult: 1.3 },
  { key: "pierfest", w: 1, emoji: "🎡", headline: "Night at the pier", blurb: "The Sunset Wheel has a line round the block.", good: true, where: ["pier"], mult: 1.8 },
  { key: "regatta", w: 1, emoji: "⛵", headline: "Regatta at the marina", blurb: "The harbour is full of sailors.", good: true, where: ["marina"], mult: 1.8 },
  { key: "supply", w: 2, emoji: "📦", headline: "Supply prices up", blurb: "Ingredients cost more, margins shrink.", good: false, tags: ["food"], mult: 0.75 },
];

/** Trouble or luck aimed at one business. `{id}` is replaced with its name later. */
const AIMED: Array<Omit<NewsEvent, "ids"> & { w: number }> = [
  { key: "viral", w: 2, emoji: "📱", headline: "A video of {id} goes viral", blurb: "Lines down the street all shift.", good: true, mult: 3 },
  { key: "critic", w: 2, emoji: "⭐", headline: "A food critic raves about {id}", blurb: "Twice the customers.", good: true, mult: 2 },
  { key: "raccoons", w: 2, emoji: "🦝", headline: "Raccoons raid {id}'s stockroom", blurb: "Nothing to sell this shift, unless you're insured.", good: false, mult: 0, insurable: true },
  { key: "pipe", w: 1, emoji: "🚰", headline: "A pipe bursts at {id}", blurb: "Mopping, not selling. Insurance covers it.", good: false, mult: 0.3, insurable: true },
  { key: "copycat", w: 2, emoji: "🪧", headline: "A copycat opens next to {id}", blurb: "Competition. Customers split for the shift.", good: false, mult: 0.7 },
  { key: "inspect", w: 3, emoji: "📋", headline: "The Bureau inspects {id}", blurb: `Under ${INSPECT_PASS} stars: ON HOLD for the shift. Clean shops get a gold star.`, good: false, mult: INSPECT_BONUS, inspection: true },
];

/** A power cut takes out one whole place at once. */
const POWER: NewsEvent = { key: "power", emoji: "🔌", headline: "Power cut at {where}", blurb: "Registers down for the shift, unless you're insured.", good: false, mult: 0, insurable: true };

export const WHERE_NAME: Record<BizWhere, string> = {
  row: "Biz Row",
  pier: "Vibe Pier",
  fair: "Vibe '64 Fair",
  park: "Vibe Park",
  marina: "Vibe Marina",
};

function weighted<T extends { w: number }>(list: T[], r: number): T {
  const total = list.reduce((a, b) => a + b.w, 0);
  let x = r * total;
  for (const it of list) {
    x -= it.w;
    if (x < 0) return it;
  }
  return list[list.length - 1];
}

/**
 * Everything in the paper for one shift. `ids` is every business id in town,
 * in a fixed order (aimed events pick from it), and `names` turns an id into
 * the words a headline uses.
 */
export function newsFor(shift: number, ids: readonly string[], names: (id: string) => string = (id) => id): NewsEvent[] {
  const out: NewsEvent[] = [];
  const w = weighted(WEATHER, roll(shift, 1));
  out.push({ ...w });
  if (w.key === "rain") out.push({ ...RAIN_COZY });
  if (roll(shift, 2) < 0.55) out.push({ ...weighted(HAPPENINGS, roll(shift, 3)) });
  // Up to two aimed events, never at the same business.
  const used = new Set<string>();
  for (let k = 0; k < 2; k++) {
    if (roll(shift, 10 + k) > (k === 0 ? 0.8 : 0.45) || !ids.length) continue;
    const id = ids[Math.floor(roll(shift, 20 + k) * ids.length)];
    if (used.has(id)) continue;
    used.add(id);
    const a = weighted(AIMED, roll(shift, 30 + k));
    out.push({ ...a, ids: [id], headline: a.headline.replace("{id}", names(id)) });
  }
  if (roll(shift, 40) < 0.12) {
    const places = Object.keys(WHERE_NAME) as BizWhere[];
    const where = places[Math.floor(roll(shift, 41) * places.length)];
    out.push({ ...POWER, where: [where], headline: POWER.headline.replace("{where}", WHERE_NAME[where]) });
  }
  return out;
}

export function touches(e: NewsEvent, t: NewsTarget): boolean {
  if (e.ids) return e.ids.includes(t.id);
  if (e.where) return e.where.includes(t.where);
  if (e.tags) return e.tags.some((g) => t.tags.includes(g));
  return false;
}

export interface Effect {
  event: NewsEvent;
  /** What it actually does to this shop, after insurance and inspection. */
  mult: number;
  /** A short note on why ("insured", "ON HOLD", "passed"). */
  note: string;
}

/**
 * How one shift's news treats one business. `stars` and `insured` are the
 * shop's own; a business nobody owns still gets the effects, so the card can
 * show what a buyer would be walking into.
 */
export function effectsFor(news: NewsEvent[], t: NewsTarget, o: { stars: number; insured: boolean }): Effect[] {
  const out: Effect[] = [];
  for (const e of news) {
    if (!touches(e, t)) continue;
    if (e.inspection) {
      const pass = o.stars >= INSPECT_PASS;
      out.push({ event: e, mult: pass ? e.mult : 0, note: pass ? "passed, gold star" : "ON HOLD" });
    } else if (e.insurable && o.insured) out.push({ event: e, mult: 1, note: "insured" });
    else out.push({ event: e, mult: e.mult, note: "" });
  }
  return out;
}

export function multOf(effects: Effect[]): number {
  return effects.reduce((m, e) => m * e.mult, 1);
}
