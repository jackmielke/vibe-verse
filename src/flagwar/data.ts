/**
 * FLAG WAR — the nations, the landscapes, and the dice.
 *
 * Inspired by Jack's Six-Flag War films (plan arrows over a flat map), but
 * with its own six nations and flags. Everything here is plain data plus a
 * seeded RNG, so a map from a seed is the same map on every machine.
 */

export type FlagKind = "sun" | "stripe" | "slash" | "peak" | "bars" | "wave";
export type Personality = "proud" | "merchant" | "schemer" | "loyal" | "hothead" | "cautious";

export interface NationDef {
  name: string;
  color: string;
  dark: string;
  flag: FlagKind;
  personality: Personality;
  motto: string;
}

export const NATION_DEFS: NationDef[] = [
  { name: "Quillon", color: "#d62839", dark: "#7d1220", flag: "sun", personality: "proud", motto: "Proud, never forgets an insult" },
  { name: "Bramwick", color: "#2251d6", dark: "#11296e", flag: "stripe", personality: "merchant", motto: "Merchants, love a trade deal" },
  { name: "Saffra", color: "#f2c230", dark: "#8a6a07", flag: "slash", personality: "schemer", motto: "Schemers, smile and then stab" },
  { name: "Tazmerra", color: "#6a2bbf", dark: "#35136a", flag: "peak", personality: "loyal", motto: "Loyal, keeps every promise" },
  { name: "Kaldera", color: "#ff7a1a", dark: "#8f3b00", flag: "bars", personality: "hothead", motto: "Hotheads, attack first" },
  { name: "Nimbril", color: "#00b8d9", dark: "#00596b", flag: "wave", personality: "cautious", motto: "Cautious, builds walls" },
];

export interface Traits {
  aggression: number; // 0..1 how willing to start wars
  treachery: number; // 0..1 how willing to betray an ally
  trade: number; // 0..1 how much they like trade pacts
  grudge: number; // multiplier on trust lost
}

export const TRAITS: Record<Personality, Traits> = {
  proud: { aggression: 0.5, treachery: 0.25, trade: 0.4, grudge: 1.6 },
  merchant: { aggression: 0.25, treachery: 0.3, trade: 1, grudge: 0.8 },
  schemer: { aggression: 0.5, treachery: 0.9, trade: 0.6, grudge: 1 },
  loyal: { aggression: 0.35, treachery: 0.02, trade: 0.5, grudge: 1.2 },
  hothead: { aggression: 0.95, treachery: 0.45, trade: 0.2, grudge: 1.3 },
  cautious: { aggression: 0.15, treachery: 0.15, trade: 0.7, grudge: 1 },
};

export const NATIVE_COLOR = "#8d939c";
export const NATIVE_DARK = "#4a4f57";

export type Land =
  | "meadow" | "forest" | "peaks" | "dunes" | "tundra"
  | "ash" | "marsh" | "crystal" | "bloom" | "coral";

export interface LandDef {
  name: string;
  color: string;
  /** troops grown per turn on top of the base 1 */
  grow: number;
  /** gold per turn on top of the base 1 */
  gold: number;
  /** defender strength multiplier */
  def: number;
  note: string;
}

export const LANDS: Record<Land, LandDef> = {
  meadow: { name: "Green Meadow", color: "#a8d672", grow: 1, gold: 0, def: 1, note: "+1 troop a turn" },
  forest: { name: "Deep Forest", color: "#3e8f50", grow: 0, gold: 1, def: 1.3, note: "Hard to attack" },
  peaks: { name: "Grey Peaks", color: "#a49a90", grow: 0, gold: 1, def: 1.6, note: "Very hard to attack" },
  dunes: { name: "Gold Dunes", color: "#ecd59a", grow: 0, gold: 3, def: 1, note: "+3 gold a turn" },
  tundra: { name: "Ice Shelf", color: "#eef5f8", grow: 0, gold: 1, def: 1.35, note: "Cold, hard to attack" },
  ash: { name: "Ash Fields", color: "#5e4c4c", grow: 0, gold: 4, def: 1.1, note: "Volcanic, +4 gold" },
  marsh: { name: "Fog Marsh", color: "#86a27a", grow: 1, gold: 0, def: 1.4, note: "Attackers get stuck" },
  crystal: { name: "Crystal Flats", color: "#c3a6f0", grow: 0, gold: 5, def: 0.9, note: "Rich, +5 gold, weak walls" },
  bloom: { name: "Bubblegum Bloom", color: "#f6a6cb", grow: 2, gold: 0, def: 0.9, note: "+2 troops a turn" },
  coral: { name: "Coral Shelf", color: "#ffb48a", grow: 1, gold: 1, def: 1.1, note: "+1 troop, +1 gold" },
};

const LAND_WEIGHTS: [Land, number][] = [
  ["meadow", 5], ["forest", 4], ["peaks", 2.5], ["dunes", 2.5], ["tundra", 2],
  ["ash", 1.4], ["marsh", 2], ["crystal", 1], ["bloom", 1.6], ["coral", 2],
];

export function pickLand(r: () => number): Land {
  const total = LAND_WEIGHTS.reduce((s, [, w]) => s + w, 0);
  let x = r() * total;
  for (const [l, w] of LAND_WEIGHTS) {
    x -= w;
    if (x <= 0) return l;
  }
  return "meadow";
}

/** mulberry32 */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SYL_A = ["Moss", "Pell", "Grim", "Sal", "Tor", "Wren", "Brin", "Kor", "Lum", "Fen", "Ash", "Dov", "Cray", "Mar", "Ost", "Vel", "Hal", "Rook", "Tam", "Zan", "Quarr", "Bell", "Nok", "Orr", "Sculp", "Thim", "Gull", "Pip"];
const SYL_B = ["back", "wick", "holm", "rock", "ey", "more", "spit", "fold", "reach", "mouth", "cay", "tooth", "skerry", "ness", "hollow", "drift", "bay", "horn", "key", "loaf", "shoal", "crag", "tail", "nook"];

export function islandName(r: () => number, used: Set<string>): string {
  for (let i = 0; i < 40; i++) {
    const n = SYL_A[Math.floor(r() * SYL_A.length)] + SYL_B[Math.floor(r() * SYL_B.length)];
    if (!used.has(n)) {
      used.add(n);
      return n;
    }
  }
  const n = `Isle ${used.size + 1}`;
  used.add(n);
  return n;
}

const PACT_WORDS = ["Coral", "Lantern", "Salt", "Kelp", "Iron Gull", "Low Tide", "Two Moons", "Driftwood", "Glass Dune", "Quiet Harbour", "Bubblegum", "Seven Shells"];
export function pactName(r: () => number): string {
  const w = PACT_WORDS[Math.floor(r() * PACT_WORDS.length)];
  return r() < 0.5 ? `the ${w} Pact` : `the ${w} Accord`;
}

/** Draw a nation's flag into a w x h box. Flat, no detail, like the films. */
export function drawFlag(ctx: CanvasRenderingContext2D, kind: FlagKind | "native", color: string, x: number, y: number, w: number, h: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = kind === "native" ? NATIVE_COLOR : color;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = "#ffffff";
  switch (kind) {
    case "sun":
      ctx.beginPath();
      ctx.arc(x + w * 0.36, y + h * 0.5, h * 0.27, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "stripe":
      ctx.fillRect(x, y + h * 0.38, w, h * 0.24);
      ctx.fillStyle = "#f2c230";
      ctx.fillRect(x + w * 0.08, y + h * 0.1, h * 0.22, h * 0.22);
      break;
    case "slash":
      ctx.fillStyle = "#1b1b1b";
      ctx.beginPath();
      ctx.moveTo(x, y + h);
      ctx.lineTo(x + w * 0.22, y + h);
      ctx.lineTo(x + w, y + h * 0.1);
      ctx.lineTo(x + w, y - 0.0001);
      ctx.lineTo(x + w * 0.8, y);
      ctx.lineTo(x, y + h * 0.9);
      ctx.closePath();
      ctx.fill();
      break;
    case "peak":
      ctx.fillStyle = "#f2c230";
      ctx.beginPath();
      ctx.moveTo(x + w * 0.2, y + h);
      ctx.lineTo(x + w * 0.5, y + h * 0.22);
      ctx.lineTo(x + w * 0.8, y + h);
      ctx.closePath();
      ctx.fill();
      break;
    case "bars":
      ctx.fillRect(x + w * 0.22, y, w * 0.14, h);
      ctx.fillRect(x + w * 0.5, y, w * 0.14, h);
      break;
    case "wave": {
      ctx.beginPath();
      const steps = 4;
      ctx.moveTo(x, y + h * 0.5);
      for (let i = 0; i < steps; i++) {
        const x0 = x + (w / steps) * i;
        ctx.lineTo(x0 + w / steps / 2, y + h * 0.32);
        ctx.lineTo(x0 + w / steps, y + h * 0.5);
      }
      ctx.lineTo(x + w, y + h * 0.7);
      for (let i = steps - 1; i >= 0; i--) {
        const x0 = x + (w / steps) * i;
        ctx.lineTo(x0 + w / steps / 2, y + h * 0.52);
        ctx.lineTo(x0, y + h * 0.7);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "native":
      ctx.fillStyle = "#c7cbd1";
      ctx.fillRect(x, y + h * 0.42, w, h * 0.16);
      break;
  }
  ctx.restore();
  ctx.strokeStyle = "rgba(0,0,0,0.55)";
  ctx.lineWidth = Math.max(1, h * 0.06);
  ctx.strokeRect(x, y, w, h);
}
