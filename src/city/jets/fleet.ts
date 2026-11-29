/**
 * The carrier's flight line: which airframes exist, how rare each one is, and
 * which one is parked on each spot right now.
 *
 * Every type is an original design. Rarity is a weighted roll made when a
 * spot is filled; a crashed (or abandoned) jet leaves its spot empty for
 * `RESPAWN_S` while the ground crew brings up a replacement, which is rolled
 * fresh. The spots are remembered on this device, so reloading the page does
 * not reroll a rare one away or skip the wait.
 */
import { ANGEL_SPEC, type JetSpec } from "./flight";

export type JetKind = "angel" | "skylark" | "lancer" | "starwing" | "golden";

export interface JetType {
  kind: JetKind;
  name: string;
  rarity: "Common" | "Uncommon" | "Rare" | "Legendary";
  /** One line for the pill and the toast. */
  blurb: string;
  /** Relative chance a fresh spot gets this type. */
  weight: number;
  spec: JetSpec;
  /** Engine glow, body frame (x, y, z of the nozzle exit). Empty for the prop plane. */
  nozzles: Array<[number, number, number]>;
  /** Where the smoke comes out, metres behind the origin. */
  tail: number;
  /** Flame colour. */
  flame: number;
  propeller?: boolean;
  /** HUD and engine pitch: jets whine, the Skylark buzzes. */
  sound: "jet" | "prop" | "ion";
}

export const JET_TYPES: Record<JetKind, JetType> = {
  angel: {
    kind: "angel",
    name: "Vibe Angel",
    rarity: "Common",
    blurb: "the squadron's blue and gold stunt jet",
    weight: 46,
    spec: ANGEL_SPEC,
    nozzles: [[0.38, -0.05, -7.6], [-0.38, -0.05, -7.6]],
    tail: 7.8,
    flame: 0xffa040,
    sound: "jet",
  },
  skylark: {
    kind: "skylark",
    name: "Skylark",
    rarity: "Common",
    blurb: "a slow, twisty propeller stunt plane",
    weight: 28,
    spec: { cruise: 34, burner: 50, stall: 15, rotate: 20, pitch: 1.9, roll: 3.6, top: 80, accel: 10 },
    nozzles: [],
    tail: 5.4,
    flame: 0xffa040,
    propeller: true,
    sound: "prop",
  },
  lancer: {
    kind: "lancer",
    name: "Lancer",
    rarity: "Uncommon",
    blurb: "a silver interceptor, the fastest thing on the deck",
    weight: 17,
    spec: { cruise: 72, burner: 140, stall: 34, rotate: 40, pitch: 1.15, roll: 2.1, top: 165, accel: 20 },
    nozzles: [[0, 0, -7.35]],
    tail: 7.6,
    flame: 0xff7a30,
    sound: "jet",
  },
  starwing: {
    kind: "starwing",
    name: "Starwing",
    rarity: "Rare",
    blurb: "a ring-wing star fighter that turns on a dime",
    weight: 7,
    spec: { cruise: 62, burner: 150, stall: 12, rotate: 18, pitch: 2.2, roll: 3.4, top: 175, accel: 22 },
    nozzles: [[1.3, -0.6, -4.65], [-1.3, -0.6, -4.65]],
    tail: 4.8,
    flame: 0x7fd8ff,
    sound: "ion",
  },
  golden: {
    kind: "golden",
    name: "Golden Angel",
    rarity: "Legendary",
    blurb: "the all-gold Vibe Angel, with a bigger burner",
    weight: 2,
    spec: { ...ANGEL_SPEC, burner: 118, top: 145, roll: 3.0, accel: 18 },
    nozzles: [[0.38, -0.05, -7.6], [-0.38, -0.05, -7.6]],
    tail: 7.8,
    flame: 0xffd060,
    sound: "jet",
  },
};

export const KINDS = Object.keys(JET_TYPES) as JetKind[];

/** How long a lost jet's spot stays empty, seconds. */
export const RESPAWN_S = 240;

/** Weighted pick; `u` in [0, 1). */
export function rollKind(u: number): JetKind {
  const total = KINDS.reduce((s, k) => s + JET_TYPES[k].weight, 0);
  let t = u * total;
  for (const k of KINDS) {
    t -= JET_TYPES[k].weight;
    if (t < 0) return k;
  }
  return "angel";
}

export interface Spot {
  kind: JetKind;
  /** Epoch ms when the spot has a jet again; 0 means it has one now. */
  readyAt: number;
}

/**
 * A fresh flight line of `n` spots. The first is always a Vibe Angel, so the
 * deck never greets anybody with only rarities they cannot recognise, and
 * there is never more than one Legendary.
 */
export function freshLine(n: number, rand: () => number): Spot[] {
  const out: Spot[] = [];
  for (let i = 0; i < n; i++) {
    let kind: JetKind = i === 0 ? "angel" : rollKind(rand());
    if (kind === "golden" && out.some((s) => s.kind === "golden")) kind = "angel";
    out.push({ kind, readyAt: 0 });
  }
  return out;
}

/** Fill any spot whose wait is over with a freshly rolled jet. Returns the spots that changed. */
export function refill(line: Spot[], now: number, rand: () => number): number[] {
  const changed: number[] = [];
  line.forEach((s, i) => {
    if (s.readyAt && now >= s.readyAt) {
      let kind = rollKind(rand());
      if (kind === "golden" && line.some((o, j) => j !== i && !o.readyAt && o.kind === "golden")) kind = "angel";
      line[i] = { kind, readyAt: 0 };
      changed.push(i);
    }
  });
  return changed;
}

const KEY = "city.jets.line.v1";

export function loadLine(n: number, rand: () => number): Spot[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const v = JSON.parse(raw) as Spot[];
      if (Array.isArray(v) && v.length === n && v.every((s) => s && KINDS.includes(s.kind) && typeof s.readyAt === "number")) return v;
    }
  } catch {
    /* private window or bad data: start fresh */
  }
  return freshLine(n, rand);
}

export function saveLine(line: Spot[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(line));
  } catch {
    /* storage blocked: the line lasts for this visit only */
  }
}
