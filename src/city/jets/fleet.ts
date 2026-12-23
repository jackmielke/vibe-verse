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
import type { Palette } from "./model";
import { SEED_PAINT } from "./seedship";

export type JetKind =
  | "angel" | "skylark" | "lancer" | "spearhead" | "starwing" | "trident" | "nomad" | "golden"
  | "honeybug" | "manta" | "dart" | "skydisc" | "origami" | "comet" | "seedship";

/**
 * How a type's blasters shoot. twin: steady pairs. rapid: a stream of small
 * bolts. spread: a fan of three. heavy: slow, fat bolts that hit wide.
 */
export type Blaster = "twin" | "rapid" | "spread" | "heavy";

export const BLASTERS: Record<Blaster, { name: string; cool: number; size: number; fan: number }> = {
  twin: { name: "twin blasters", cool: 0.14, size: 1, fan: 0 },
  rapid: { name: "rapid blasters", cool: 0.065, size: 0.7, fan: 0 },
  spread: { name: "spread shot", cool: 0.24, size: 0.9, fan: 0.07 },
  heavy: { name: "plasma cannon", cool: 0.42, size: 2.4, fan: 0 },
};

/** A named paint scheme for the star fighters. */
export interface Livery {
  name: string;
  p: Palette;
}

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
  /** Star fighters come in several paint schemes, rolled per plane. */
  liveries?: Livery[];
  /** One of the space-opera fighters. */
  space?: boolean;
  /** Blaster muzzles, body frame; they fire in turn. */
  guns: Array<[number, number, number]>;
  /** Bolt colour. */
  bolt: number;
  /** How it shoots; twin when left out. */
  blaster?: Blaster;
}

const L = (name: string, hull: number, trim: number, dark: number, glow: number): Livery => ({ name, p: { hull, trim, dark, glow } });
/** Paint schemes, shared by the star fighters; each type takes its own subset. */
export const LIVERIES = {
  sunrise: L("Sunrise", 0xeceff3, 0xf27a1f, 0x6d737c, 0x7fd8ff),
  crimson: L("Crimson", 0xe9e6e2, 0xc62a2a, 0x4a4f57, 0xff8a6a),
  cobalt: L("Cobalt", 0xdfe6ee, 0x2f6fe0, 0x3d4652, 0x8fd0ff),
  jade: L("Jade", 0xd8e2d6, 0x2fae6a, 0x45524a, 0x9dffc8),
  nightfall: L("Nightfall", 0x2b2f38, 0x9b5cff, 0x15171c, 0xc59bff),
  desert: L("Desert", 0xcbb58e, 0x8a4b2a, 0x5b5040, 0xffc27a),
  royal: L("Royal", 0x2a2350, 0xf3c13a, 0x14112a, 0xffe08a),
  rogue: L("Rogue", 0x3b3f46, 0xe8e2d0, 0x1d1f24, 0xff5a5a),
};

export const JET_TYPES: Record<JetKind, JetType> = {
  angel: {
    kind: "angel",
    guns: [[1.1, -0.45, 4.5], [-1.1, -0.45, 4.5]],
    bolt: 0xff3a3a,
    name: "Vibe Angel",
    rarity: "Common",
    blurb: "the squadron's blue and gold stunt jet",
    weight: 9,
    spec: ANGEL_SPEC,
    nozzles: [[0.38, -0.05, -7.6], [-0.38, -0.05, -7.6]],
    tail: 7.8,
    flame: 0xffa040,
    sound: "jet",
  },
  skylark: {
    kind: "skylark",
    guns: [[2.6, -0.15, 1.2], [-2.6, -0.15, 1.2]],
    bolt: 0xff9a2a,
    name: "Skylark",
    rarity: "Common",
    blurb: "a slow, twisty propeller stunt plane",
    weight: 20,
    spec: { cruise: 34, burner: 50, stall: 15, rotate: 20, pitch: 1.9, roll: 3.6, top: 80, accel: 10 },
    nozzles: [],
    tail: 5.4,
    flame: 0xffa040,
    propeller: true,
    sound: "prop",
  },
  lancer: {
    kind: "lancer",
    guns: [[0.75, -0.35, 5.5], [-0.75, -0.35, 5.5]],
    bolt: 0xff3a3a,
    blaster: "rapid",
    name: "Lancer",
    rarity: "Uncommon",
    blurb: "a silver interceptor, the fastest thing on the deck",
    weight: 13,
    spec: { cruise: 72, burner: 140, stall: 34, rotate: 40, pitch: 1.15, roll: 2.1, top: 165, accel: 20 },
    nozzles: [[0, 0, -7.35]],
    tail: 7.6,
    flame: 0xff7a30,
    sound: "jet",
  },
  spearhead: {
    kind: "spearhead",
    guns: [[2.9, 0, 2.2], [-2.9, 0, 2.2]],
    bolt: 0xff3a3a,
    name: "Spearhead",
    rarity: "Uncommon",
    blurb: "a wedge-shaped star interceptor, very fast in a straight line",
    weight: 12,
    spec: { cruise: 70, burner: 145, stall: 28, rotate: 34, pitch: 1.5, roll: 3.0, top: 170, accel: 22 },
    nozzles: [[2.9, 0, -5.05], [-2.9, 0, -5.05]],
    tail: 5.2,
    flame: 0x8fd0ff,
    sound: "ion",
    space: true,
    liveries: [LIVERIES.crimson, LIVERIES.cobalt, LIVERIES.jade, LIVERIES.nightfall, LIVERIES.desert],
  },
  trident: {
    kind: "trident",
    guns: [[0, 2.1, 1.2], [1.8, -0.6, 1.2], [-1.8, -0.6, 1.2]],
    bolt: 0x4dff6a,
    blaster: "spread",
    name: "Trident",
    rarity: "Rare",
    blurb: "a three-blade dogfighter, the twitchiest thing in the sky",
    weight: 6,
    spec: { cruise: 56, burner: 120, stall: 10, rotate: 16, pitch: 2.5, roll: 4.2, top: 150, accel: 22 },
    nozzles: [[0, 0.45, -2.65]],
    tail: 3.0,
    flame: 0x9dffc8,
    sound: "ion",
    space: true,
    liveries: [LIVERIES.nightfall, LIVERIES.rogue, LIVERIES.jade, LIVERIES.sunrise, LIVERIES.royal],
  },
  nomad: {
    kind: "nomad",
    guns: [[2.6, 0.1, 3.4], [-2.6, 0.1, 3.4]],
    bolt: 0x4dff6a,
    blaster: "heavy",
    name: "Nomad",
    rarity: "Rare",
    blurb: "a heavy twin-hull fighter with four engines",
    weight: 4,
    spec: { cruise: 50, burner: 112, stall: 14, rotate: 22, pitch: 1.3, roll: 1.9, top: 140, accel: 16 },
    nozzles: [[2.6, 0.1, -4.65], [-2.6, 0.1, -4.65], [0.7, 0.25, -4.25], [-0.7, 0.25, -4.25]],
    tail: 5.0,
    flame: 0xffc27a,
    sound: "ion",
    space: true,
    liveries: [LIVERIES.desert, LIVERIES.rogue, LIVERIES.cobalt, LIVERIES.royal],
  },
  starwing: {
    kind: "starwing",
    guns: [[2.3, -0.6, 1.6], [-2.3, -0.6, 1.6]],
    bolt: 0xff3a3a,
    name: "Starwing",
    rarity: "Rare",
    blurb: "a ring-wing star fighter that turns on a dime",
    weight: 7,
    space: true,
    liveries: [LIVERIES.sunrise, LIVERIES.crimson, LIVERIES.cobalt, LIVERIES.jade, LIVERIES.nightfall],
    spec: { cruise: 62, burner: 150, stall: 12, rotate: 18, pitch: 2.2, roll: 3.4, top: 175, accel: 22 },
    nozzles: [[1.3, -0.6, -4.65], [-1.3, -0.6, -4.65]],
    tail: 4.8,
    flame: 0x7fd8ff,
    sound: "ion",
  },
  golden: {
    kind: "golden",
    guns: [[1.1, -0.45, 4.5], [-1.1, -0.45, 4.5]],
    bolt: 0xffd23a,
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
  honeybug: {
    kind: "honeybug",
    guns: [[0.9, 0.2, 2.2], [-0.9, 0.2, 2.2]],
    bolt: 0xffb020,
    blaster: "spread",
    name: "Honeybug",
    rarity: "Common",
    blurb: "a round, buzzing bug of a jet that fires a fan of honey bolts",
    weight: 12,
    spec: { cruise: 40, burner: 88, stall: 10, rotate: 16, pitch: 2.4, roll: 3.9, top: 112, accel: 16 },
    nozzles: [[0, 0.3, -3.6]],
    tail: 3.8,
    flame: 0xffb020,
    sound: "prop",
  },
  manta: {
    kind: "manta",
    guns: [[3.2, 0, 1.6], [-3.2, 0, 1.6]],
    bolt: 0x3affe0,
    blaster: "rapid",
    name: "Manta",
    rarity: "Uncommon",
    blurb: "a flat ray-shaped flying wing that pours out rapid bolts",
    weight: 9,
    spec: { cruise: 58, burner: 128, stall: 14, rotate: 20, pitch: 1.9, roll: 2.7, top: 158, accel: 20 },
    nozzles: [[1.0, 0.05, -3.1], [-1.0, 0.05, -3.1]],
    tail: 3.4,
    flame: 0x7fd8ff,
    sound: "ion",
    space: true,
    liveries: [LIVERIES.nightfall, LIVERIES.cobalt, LIVERIES.jade, LIVERIES.crimson, LIVERIES.royal],
  },
  dart: {
    kind: "dart",
    guns: [[0.55, -0.1, 6.5], [-0.55, -0.1, 6.5]],
    bolt: 0xff4fa0,
    blaster: "rapid",
    name: "Dart",
    rarity: "Rare",
    blurb: "a needle racer with an engine far too big for it",
    weight: 5,
    spec: { cruise: 82, burner: 175, stall: 40, rotate: 46, pitch: 1.05, roll: 2.8, top: 200, accel: 28 },
    nozzles: [[0, 0, -6.6]],
    tail: 6.8,
    flame: 0xff6a3a,
    sound: "jet",
  },
  skydisc: {
    kind: "skydisc",
    guns: [[1.6, -0.2, 4.4], [-1.6, -0.2, 4.4]],
    bolt: 0x7dff4a,
    blaster: "heavy",
    name: "Skydisc",
    rarity: "Rare",
    blurb: "a flying saucer that turns like nothing else and lobs plasma",
    weight: 4,
    spec: { cruise: 46, burner: 102, stall: 4, rotate: 8, pitch: 2.8, roll: 4.6, top: 132, accel: 24 },
    nozzles: [[0, 0.05, -4.45]],
    tail: 4.6,
    flame: 0x9dffc8,
    sound: "ion",
    space: true,
    liveries: [
      L("Martian", 0xc9ced6, 0x7dff4a, 0x4a4f57, 0x9dff6a),
      L("Cosmic", 0x2b2f38, 0xff4fd8, 0x15171c, 0xff9bf0),
      L("Retro", 0xe8dcc0, 0xe2244a, 0x6b6250, 0xffd23a),
      L("Glacier", 0xe6f4ff, 0x3aa8ff, 0x5a6878, 0xaee8ff),
    ],
  },
  origami: {
    kind: "origami",
    guns: [[1.2, 0.6, 5.0], [-1.2, 0.6, 5.0]],
    bolt: 0xff5ad8,
    name: "Origami",
    rarity: "Uncommon",
    blurb: "a giant paper plane, slow and floaty and silly",
    weight: 8,
    spec: { cruise: 30, burner: 56, stall: 9, rotate: 13, pitch: 1.8, roll: 2.5, top: 72, accel: 8 },
    nozzles: [],
    tail: 6.4,
    flame: 0xffa040,
    sound: "prop",
  },
  comet: {
    kind: "comet",
    guns: [[1.3, 0.25, 3.6], [-1.3, 0.25, 3.6]],
    bolt: 0xff8a1a,
    blaster: "heavy",
    name: "Comet",
    rarity: "Uncommon",
    blurb: "a fat finned rocket: huge thrust, wide turns, a plasma cannon",
    weight: 8,
    spec: { cruise: 70, burner: 165, stall: 30, rotate: 36, pitch: 1.05, roll: 3.6, top: 185, accel: 32 },
    nozzles: [[0, 0.25, -4.6]],
    tail: 4.8,
    flame: 0xffb04a,
    sound: "jet",
  },
  // Never on the carrier (weight 0): these three live in the Life Star's dock.
  seedship: {
    kind: "seedship",
    guns: [[1.1, 0.2, 3.4], [-1.1, 0.2, 3.4]],
    bolt: 0x7dff8a,
    name: "Seedship",
    rarity: "Rare",
    blurb: "a leaf-winged teardrop from the Life Star that shoots seeds",
    weight: 0,
    spec: { cruise: 50, burner: 112, stall: 5, rotate: 9, pitch: 2.4, roll: 3.8, top: 140, accel: 26 },
    nozzles: [[0, 0.2, -3.9]],
    tail: 4.8,
    flame: 0x9ff3ff,
    sound: "ion",
    liveries: SEED_PAINT.map((p) => L(p.name, p.hull, p.trim, 0x1c3d5c, 0x9ff3ff)),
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
  /** Which of the type's liveries (star fighters only). */
  paint?: number;
  /** Epoch ms when the spot has a jet again; 0 means it has one now. */
  readyAt: number;
}

/**
 * A fresh flight line of `n` spots. The second is always a star fighter, and
 * there is never more than one Legendary. The Vibe Angels are the airshow's;
 * on the deck they are just one type among many (Jack, Dec 2: "less Blue
 * Angels").
 */
export function freshLine(n: number, rand: () => number): Spot[] {
  const out: Spot[] = [];
  for (let i = 0; i < n; i++) {
    let kind: JetKind = i === 1 ? rollSpace(rand()) : rollKind(rand());
    if (kind === "golden" && out.some((s) => s.kind === "golden")) kind = "honeybug";
    out.push({ kind, paint: rollPaint(kind, rand()), readyAt: 0 });
  }
  return out;
}

/** A star fighter, weighted among themselves: every fresh deck shows at least one. */
export function rollSpace(u: number): JetKind {
  const space = KINDS.filter((k) => JET_TYPES[k].space);
  const total = space.reduce((s, k) => s + JET_TYPES[k].weight, 0);
  let t = u * total;
  for (const k of space) {
    t -= JET_TYPES[k].weight;
    if (t < 0) return k;
  }
  return space[0];
}

export function rollPaint(kind: JetKind, u: number): number {
  const n = JET_TYPES[kind].liveries?.length ?? 0;
  return n ? Math.min(n - 1, Math.floor(u * n)) : 0;
}

/** The livery a spot's plane wears, if its type has liveries. */
export function liveryOf(s: Spot): Livery | null {
  const ls = JET_TYPES[s.kind].liveries;
  return ls ? ls[(s.paint ?? 0) % ls.length] : null;
}

/** Fill any spot whose wait is over with a freshly rolled jet. Returns the spots that changed. */
export function refill(line: Spot[], now: number, rand: () => number): number[] {
  const changed: number[] = [];
  line.forEach((s, i) => {
    if (s.readyAt && now >= s.readyAt) {
      let kind = rollKind(rand());
      if (kind === "golden" && line.some((o, j) => j !== i && !o.readyAt && o.kind === "golden")) kind = "angel";
      line[i] = { kind, paint: rollPaint(kind, rand()), readyAt: 0 };
      changed.push(i);
    }
  });
  return changed;
}

const KEY = "city.jets.line.v3";
const AT_KEY = "city.jets.line.at";

/**
 * The deck turns over by itself (Jack, Dec 22 2026: the Angels "should spawn
 * from time to time"). Every `ROTATE_S` the ground crew swaps one parked jet
 * for another, so a deck you never crash on still changes. A swap is the
 * Golden Angel `GOLDEN_SWAP` of the time and a Vibe Angel `ANGEL_SWAP` of the
 * time (both only if none is already parked); otherwise the usual roll. With
 * one swap every three minutes, a Golden Angel turns up about every twenty.
 */
export const ROTATE_S = 180;
export const GOLDEN_SWAP = 0.15;
export const ANGEL_SWAP = 0.2;

/**
 * Swap one parked jet. `skip(i)` keeps a spot as it is (the one being flown,
 * one somebody is standing at). Returns the spot that changed, or -1.
 */
export function rotate(line: Spot[], rand: () => number, skip: (i: number) => boolean = () => false): number {
  const open = line.map((s, i) => i).filter((i) => !line[i].readyAt && !skip(i));
  if (!open.length) return -1;
  const i = open[Math.min(open.length - 1, Math.floor(rand() * open.length))];
  const has = (k: JetKind) => line.some((o, j) => j !== i && !o.readyAt && o.kind === k);
  const u = rand();
  let kind: JetKind;
  if (u < GOLDEN_SWAP && !has("golden")) kind = "golden";
  else if (u < GOLDEN_SWAP + ANGEL_SWAP && !has("angel")) kind = "angel";
  else {
    // Keep a swap a real change, and never two Legendaries.
    kind = rollKind(rand());
    for (let n = 0; kind === line[i].kind && n < 4; n++) kind = rollKind(rand());
    if (kind === "golden" && has("golden")) kind = "angel";
  }
  line[i] = { kind, paint: rollPaint(kind, rand()), readyAt: 0 };
  return i;
}

export function loadLine(n: number, rand: () => number): Spot[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const v = JSON.parse(raw) as Spot[];
      if (Array.isArray(v) && v.length === n && v.every((s) => s && KINDS.includes(s.kind) && typeof s.readyAt === "number")) {
        // Away for a while: the crew kept swapping jets (up to the whole deck).
        const at = Number(localStorage.getItem(AT_KEY));
        const swaps = at > 0 ? Math.min(n, Math.floor((Date.now() - at) / (ROTATE_S * 1000))) : 0;
        for (let k = 0; k < swaps; k++) rotate(v, rand);
        return v;
      }
    }
  } catch {
    /* private window or bad data: start fresh */
  }
  return freshLine(n, rand);
}

export function saveLine(line: Spot[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(line));
    localStorage.setItem(AT_KEY, String(Date.now()));
  } catch {
    /* storage blocked: the line lasts for this visit only */
  }
}
