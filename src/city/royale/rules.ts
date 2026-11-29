/**
 * Vibe Royale's rules, pure so every device in a match reaches the same
 * answer from the same seed and so node can test them.
 *
 * A match is one number, its start time in ms, which is also its seed. From
 * it everybody derives the same zone (where it is and how big at any second),
 * the same crates with the same things in them, and the same bot names.
 * Nothing here touches three or the page.
 */
import type { GunKind } from "@/city/mayhem";

/** Seconds between pressing Battle Royale and the drop, with or without company. */
export const LOBBY_S = 20;
export const SOLO_LOBBY_S = 8;
/** How high you jump out, and how fast the chute lets you fall. */
export const DROP_Y = 95;
export const CHUTE_FALL = 7.5;
/** Seconds after landing before bots start shooting: time to find a gun. */
export const GRACE_S = 18;

/** How many fighters a match wants. Bots make up the difference. */
export const FIELD = 10;
export const FIELD_LOW = 7;
export function botsFor(humans: number, lowDetail: boolean): number {
  return Math.max(0, (lowDetail ? FIELD_LOW : FIELD) - humans);
}

/**
 * The zone, phase by phase: wait, then shrink to `r` over `shrink` seconds.
 * Outside it you lose `dps` health a second. Start: the whole city.
 */
export const START_R = 215;
export const PHASES: ReadonlyArray<{ wait: number; shrink: number; r: number; dps: number }> = [
  { wait: 40, shrink: 25, r: 135, dps: 3 },
  { wait: 30, shrink: 22, r: 85, dps: 5 },
  { wait: 25, shrink: 20, r: 50, dps: 8 },
  { wait: 20, shrink: 18, r: 25, dps: 12 },
  { wait: 18, shrink: 18, r: 8, dps: 18 },
  { wait: 20, shrink: 25, r: 0, dps: 30 },
];
/** Centres stay this far inside the city so the last circle is on streets. */
const CITY_LIMIT = 150;

/** A small, good, seedable random number generator. */
export function rng(seed: number): () => number {
  let a = (seed >>> 0) ^ 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Every circle the zone will be, centre and radius, starting with the whole city. */
export function circles(seed: number): Array<{ x: number; z: number; r: number }> {
  const out = [{ x: 0, z: 0, r: START_R }];
  const rand = rng(seed * 7 + 11);
  for (const ph of PHASES) {
    const prev = out[out.length - 1];
    // The next circle sits wholly inside the last one.
    const room = Math.max(0, prev.r - ph.r) * 0.85;
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * room;
    let x = prev.x + Math.cos(a) * d;
    let z = prev.z + Math.sin(a) * d;
    const lim = CITY_LIMIT - ph.r * 0.5;
    x = Math.max(-lim, Math.min(lim, x));
    z = Math.max(-lim, Math.min(lim, z));
    out.push({ x, z, r: ph.r });
  }
  return out;
}

export interface Zone {
  x: number;
  z: number;
  r: number;
  /** Where it is going next. */
  nx: number;
  nz: number;
  nr: number;
  /** 0-based phase, PHASES.length once it has closed. */
  phase: number;
  shrinking: boolean;
  /** Seconds until it starts (or stops) shrinking. */
  left: number;
  /** Health a second outside it. */
  dps: number;
}

/** The zone `t` seconds after the drop. */
export function zoneAt(seed: number, t: number, cs = circles(seed)): Zone {
  let at = Math.max(0, t);
  for (let i = 0; i < PHASES.length; i++) {
    const ph = PHASES[i];
    const a = cs[i];
    const b = cs[i + 1];
    if (at < ph.wait) {
      return { x: a.x, z: a.z, r: a.r, nx: b.x, nz: b.z, nr: b.r, phase: i, shrinking: false, left: ph.wait - at, dps: ph.dps };
    }
    at -= ph.wait;
    if (at < ph.shrink) {
      const k = at / ph.shrink;
      return {
        x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, r: a.r + (b.r - a.r) * k,
        nx: b.x, nz: b.z, nr: b.r, phase: i, shrinking: true, left: ph.shrink - at, dps: ph.dps,
      };
    }
    at -= ph.shrink;
  }
  const last = cs[cs.length - 1];
  return { x: last.x, z: last.z, r: 0, nx: last.x, nz: last.z, nr: 0, phase: PHASES.length, shrinking: false, left: 0, dps: PHASES[PHASES.length - 1].dps };
}

/** Seconds from the drop until the zone has closed completely. */
export const MATCH_S = PHASES.reduce((s, p) => s + p.wait + p.shrink, 0);

export function outside(z: Zone, x: number, zz: number): boolean {
  return Math.hypot(x - z.x, zz - z.z) > z.r;
}

// ---- Loot -----------------------------------------------------------------

export type LootKind = GunKind | "pineapple" | "medkit";

/** What turns up in a crate, and how often. */
export const LOOT_TABLE: ReadonlyArray<[LootKind, number]> = [
  ["medkit", 24],
  ["glock", 22],
  ["pineapple", 15],
  ["paint", 10],
  ["rifle", 11],
  ["water", 7],
  ["blaster", 6],
];

export const LOOT_INFO: Record<LootKind, { emoji: string; label: string; color: number }> = {
  medkit: { emoji: "🩹", label: "Med kit", color: 0x4ade80 },
  glock: { emoji: "🔫", label: "Glock 19", color: 0xd8dde6 },
  pineapple: { emoji: "🍍", label: "Pineapple bombs", color: 0xf2c230 },
  paint: { emoji: "🎨", label: "Paintball Marker", color: 0xff4fd8 },
  rifle: { emoji: "🎯", label: "Rifle", color: 0x60a5fa },
  water: { emoji: "💦", label: "Super Soaker", color: 0x6fd0ff },
  blaster: { emoji: "☄️", label: "Nova Blaster", color: 0xffa53a },
};

export const MEDKIT_HP = 50;
export const PINEAPPLES_PER_CRATE = 3;

export function pickLoot(r: number): LootKind {
  const total = LOOT_TABLE.reduce((s, [, w]) => s + w, 0);
  let x = r * total;
  for (const [k, w] of LOOT_TABLE) {
    if (x < w) return k;
    x -= w;
  }
  return LOOT_TABLE[0][0];
}

/**
 * Street lines in the city: block centres sit on multiples of `pitch`, so the
 * streets run half a pitch off them.
 */
export function streetLines(pitch: number, half: number): number[] {
  const out: number[] = [];
  for (let s = -half + pitch; s < half - 1; s += pitch) out.push(s);
  return out;
}

export interface Crate {
  i: number;
  x: number;
  z: number;
  item: LootKind;
}

/**
 * Where the crates are and what is in them. The list and its indices are the
 * same on every device; a crate that lands inside something on one device is
 * simply not shown there, so indices never shift.
 */
export function crates(seed: number, n: number, pitch: number, half: number): Crate[] {
  const rand = rng(seed * 13 + 5);
  const lines = streetLines(pitch, half).filter((s) => Math.abs(s) < half - pitch * 0.5);
  const out: Crate[] = [];
  for (let i = 0; i < n; i++) {
    const line = lines[Math.floor(rand() * lines.length)];
    const along = (rand() * 2 - 1) * (half - pitch * 0.6);
    const side = (rand() - 0.5) * 4;
    const flip = rand() < 0.5;
    const x = flip ? line + side : along;
    const z = flip ? along : line + side;
    out.push({ i, x, z, item: pickLoot(rand()) });
  }
  return out;
}

/** The plaza in the middle always has a couple of guns, so nobody lands empty-handed for long. */
export const CRATE_COUNT = 44;

// ---- Bots ---------------------------------------------------------------------

export const BOT_NAMES = [
  "Noodle", "Ziggy", "Mochi", "Turbo", "Waffles", "Sprocket", "Juniper", "Kiwi", "Taco", "Blip",
  "Pickle", "Comet", "Pepper", "Nugget", "Rascal",
];

export function botName(seed: number, i: number): string {
  const off = Math.floor(rng(seed + 3)() * BOT_NAMES.length);
  return BOT_NAMES[(off + i) % BOT_NAMES.length];
}

/** Where fighter `i` of `n` jumps out: round a ring over the city, from the seed. */
export function dropSpot(seed: number, i: number, n: number): { x: number; z: number } {
  const a0 = rng(seed + 17)() * Math.PI * 2;
  const a = a0 + (i / Math.max(1, n)) * Math.PI * 2;
  const r = 40 + ((i * 37) % 90);
  return { x: Math.cos(a) * r, z: Math.sin(a) * r };
}

// ---- Who runs the bots ---------------------------------------------------

/** The lowest id still around simulates the bots. Same answer on every device. */
export function hostOf(ids: Iterable<string>): string | null {
  let best: string | null = null;
  for (const id of ids) if (best === null || id < best) best = id;
  return best;
}

/** Your place when you go out: one more than everybody still standing. */
export function placeFor(aliveAfter: number): number {
  return aliveAfter + 1;
}
