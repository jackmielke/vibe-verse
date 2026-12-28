/**
 * The World: every number for the residence ship moored south of Vibe City,
 * pure, so `src/test/cityCruise.test.ts` can walk it without a renderer.
 *
 * The ship lies east-west with her bow to the east, so ship coordinates are
 * world coordinates shifted by `SHIP` and nothing is rotated: a box here is a
 * box in the city's CollisionWorld as it stands. `lx` is metres forward of
 * amidships (+ is the bow), `lz` metres to starboard... well, to +z, which is
 * south and therefore her starboard side.
 *
 * Everything you can stand on is a box, on purpose. Jack fell through a
 * planet's stairs on Dec 22, so this ship has no analytic floors and no
 * hollow spans: decks are solid columns, every stair is a run of solid steps
 * no higher than `RISE`, and `walkPath` in the test climbs from the tender
 * platform to the bridge one step at a time.
 */
import type { WorldBox } from "@/components/city/cardboardIsland";

/** Amidships on the waterline, in world metres. */
export const SHIP = { x: 40, z: 440 } as const;
/** Half her length and half her beam. */
export const HALF_L = 105;
export const HALF_B = 16;
/** Keel (the hull's bottom, under water) and the main deck's top. */
export const KEEL = -6;
export const MAIN = 14;
/** One deck's height. Twelve decks: the main deck is Deck 5, the sun deck Deck 11. */
export const DECK_H = 3.5;
/** Tallest step anybody climbs here; the collision lets you up 0.4. */
export const RISE = 0.36;
/** Height of every guard rail above the floor it guards. */
export const RAIL_H = 1.05;

/** World x of a ship x. */
export const wx = (lx: number) => SHIP.x + lx;
/** World z of a ship z. */
export const wz = (lz: number) => SHIP.z + lz;

/**
 * Half the beam at `lx`: parallel-sided amidships, a long fine bow that
 * comes to a point at the stem, and a stern that rounds a little into a
 * 28 m transom.
 */
export function halfBeam(lx: number) {
  if (lx >= HALF_L || lx < -HALF_L) return 0;
  if (lx > 55) {
    // A long, fine entry: fuller than a wedge, sharper than an ellipse.
    const u = (lx - 55) / (HALF_L - 55);
    return HALF_B * Math.pow(Math.max(0, 1 - Math.pow(u, 1.8)), 0.62);
  }
  if (lx < -96) {
    const u = (-96 - lx) / 16;
    return HALF_B * Math.sqrt(Math.max(0, 1 - u * u));
  }
  return HALF_B;
}

/** The superstructure: a block of residences from the main deck to the sun deck. */
export const SUPER = { x0: -50, x1: 72, hz: 12.5 } as const;
/** The sun deck (Deck 11) is the superstructure's roof. */
export const SUN = MAIN + DECK_H * 6; // 35

/**
 * The aft terraces, stepped like a wedding cake from the main deck up to the
 * sun deck: Terrace k (1..5) stands at `MAIN + k * DECK_H` from `x0` to the
 * superstructure, so 7 m of each one is open sky.
 */
export const TERRACES = [1, 2, 3, 4, 5].map((k) => ({
  k,
  x0: SUPER.x0 - 7 * (6 - k),
  x1: SUPER.x0,
  top: MAIN + k * DECK_H,
  name: ["The Aft Lido", "The Terrace Grill", "The Garden Terrace", "The Reading Deck", "The Sunset Bar"][k - 1],
}));

/** The tender platform at the stern, a hand above the water. */
export const PLATFORM = { x0: -112, x1: -HALF_L, hz: 8, top: 1.6 } as const;

/** Bathing steps down the platform's south side into the sea. */
export const BATH = { x0: -110.5, x1: -107, run: 0.6, tops: [1.25, 0.9, 0.55, 0.2, -0.15, -0.5] } as const;

/**
 * The Grand Stair: a straight flight cut into the stern on her centreline,
 * from the tender platform up to the main deck.
 */
export const STERN_STAIR = { x0: -HALF_L, x1: -90, hz: 2, steps: 36 } as const;

/**
 * The open-air stairs between the terraces. Stair k climbs from level k - 1
 * (0 is the main deck) to level k (6 is the sun deck), on level k - 1's top,
 * against level k's aft face, running across the ship; odd ones run to +z,
 * even ones to -z, and each ends on a landing you step forward off.
 */
export interface Stair {
  k: number;
  /** Fore-and-aft strip it stands in. */
  x0: number;
  x1: number;
  /** Where the first step starts and which way it climbs. */
  z0: number;
  dir: 1 | -1;
  from: number;
  to: number;
  steps: number;
  run: number;
  landing: number;
}
export const STAIRS: Stair[] = [1, 2, 3, 4, 5, 6].map((k) => {
  const face = k <= 5 ? TERRACES[k - 1].x0 : SUPER.x0;
  const from = MAIN + (k - 1) * DECK_H;
  const to = MAIN + k * DECK_H;
  const dir: 1 | -1 = k % 2 ? 1 : -1;
  return { k, x0: face - 2.6, x1: face, z0: 4.8 * dir, dir, from, to, steps: 10, run: 0.42, landing: 2.6 };
});

/** The infinity pool at the aft edge of the sun deck, looking down the wake. */
export const POOL = { x0: SUPER.x0, x1: SUPER.x0 + 14, hz: 8, floor: SUN - 1 } as const;
/** The funnel, gold banded, wearing the crest. */
export const FUNNEL = { x0: -14, x1: 0, hz: 4.5, top: SUN + 12 } as const;
/** The padel court between the funnel and the lounge. */
export const COURT = { x0: 5, x1: 31, hz: 6 } as const;
/**
 * The Owner's Lounge: the photoreal room (src/lounge) from outside, wall for
 * wall. `x` is where the room's own middle stands; every other number is in the
 * room's metres, so a spot in there is the same spot out here (`fromRoom`).
 * Glass towards the stern at -6.1, the door in the forward wall.
 */
export const LOUNGE = { x: 44.6, x0: -6.1, x1: 6.25, hz: 4.8, h: 3.14, roof: { x0: -8.35, x1: 6.95, hz: 6.2, top: 3.44 }, rail: { x: -8.24, hz: 6.1 }, door: { z0: -4.17, z1: -3.27, h: 2.2, leaf: 6 } } as const;
/** A point of the photoreal room, in the city. */
export const fromRoom = (x: number, y: number, z: number): [number, number, number] => [wx(LOUNGE.x + x), SUN + y, wz(z)];
/** How far (x, z) is from the pavilion's walls, 0 inside them. */
export function offLounge(x: number, z: number): number {
  const rx = x - wx(LOUNGE.x), rz = z - SHIP.z;
  return Math.hypot(Math.max(LOUNGE.rail.x - rx, 0, rx - LOUNGE.x1), Math.max(Math.abs(rz) - LOUNGE.hz, 0));
}
/** The hedges down both sides of the lounge, in the room's metres. */
export const PLANTER = { x0: -5.4, x1: 5.4, z0: 4.95, z1: 5.6, h: 0.95 } as const;
/** The bridge, forward on the sun deck, with wings out over the sides. */
export const BRIDGE = { x0: 58, x1: SUPER.x1, hz: SUPER.hz, h: 3.7, door: 1.4, wingX0: 60, wingX1: 70, wingHz: HALF_B + 0.8 } as const;
/**
 * Inside the superstructure, on the main deck (Jack, Dec 23 2026: "go inside
 * the world yacht ... galleys and stuff"). One run of four rooms down the
 * middle, each with a door off the promenade on both sides and a doorway
 * into the next, so the centre line (|z| < INSIDE.door) is a clear walk from
 * the Galley to the Spa. Ceilings are a slab at MAIN + INSIDE.h.
 */
export const INSIDE = { x0: -46, x1: 40, hz: 11, h: 3.6, door: 1.5, side: 1.3, wall: 0.3 } as const;
export type RoomId = "galley" | "atrium" | "cove" | "spa";
export const ROOMS: Array<{ id: RoomId; name: string; x0: number; x1: number }> = [
  { id: "galley", name: "The Galley", x0: -46, x1: -30 },
  { id: "atrium", name: "The Atrium", x0: -30, x1: -4 },
  { id: "cove", name: "The Cove", x0: -4, x1: 20 },
  { id: "spa", name: "The Spa", x0: 20, x1: 40 },
];
export const roomCentre = (r: { x0: number; x1: number }) => (r.x0 + r.x1) / 2;
/** Which room a world point is in, if any (main deck height only). */
export function roomAt(x: number, z: number, y: number): (typeof ROOMS)[number] | null {
  const lx = x - SHIP.x;
  const lz = z - SHIP.z;
  if (y < MAIN - 0.5 || y > MAIN + INSIDE.h || Math.abs(lz) > INSIDE.hz) return null;
  return ROOMS.find((r) => lx >= r.x0 && lx < r.x1) ?? null;
}
/**
 * The solid furniture, in ship coordinates: what you see is what you bump
 * into. Kept off the centre line and the side doors' paths.
 */
export interface Fixture { room: RoomId; kind: string; x0: number; x1: number; z0: number; z1: number; h: number }
export const FIXTURES: Fixture[] = [
  // The Galley: counters down both walls, two islands, the cold room at the back.
  { room: "galley", kind: "counter", x0: -45.4, x1: -40, z0: 9.9, z1: 11, h: 0.95 },
  { room: "galley", kind: "counter", x0: -36, x1: -30.6, z0: 9.9, z1: 11, h: 0.95 },
  { room: "galley", kind: "range", x0: -45.4, x1: -40, z0: -11, z1: -9.9, h: 0.95 },
  { room: "galley", kind: "counter", x0: -36, x1: -30.6, z0: -11, z1: -9.9, h: 0.95 },
  { room: "galley", kind: "island", x0: -44, x1: -40, z0: 3.4, z1: 5.4, h: 0.95 },
  { room: "galley", kind: "island", x0: -36, x1: -32, z0: 3.4, z1: 5.4, h: 0.95 },
  { room: "galley", kind: "island", x0: -44, x1: -40, z0: -5.4, z1: -3.4, h: 0.95 },
  { room: "galley", kind: "island", x0: -36, x1: -32, z0: -5.4, z1: -3.4, h: 0.95 },
  { room: "galley", kind: "fridge", x0: -46, x1: -45.2, z0: -8, z1: -3, h: 2.4 },
  { room: "galley", kind: "fridge", x0: -46, x1: -45.2, z0: 3, z1: 8, h: 2.4 },
  // The Atrium: the concierge's desk, the globe on its plinth, palms.
  { room: "atrium", kind: "desk", x0: -27, x1: -21, z0: 5.6, z1: 7, h: 1.1 },
  { room: "atrium", kind: "plinth", x0: -12, x1: -8, z0: -8.2, z1: -4.2, h: 0.6 },
  { room: "atrium", kind: "planter", x0: -29, x1: -27.6, z0: 8.6, z1: 10, h: 0.7 },
  { room: "atrium", kind: "planter", x0: -29, x1: -27.6, z0: -10, z1: -8.6, h: 0.7 },
  { room: "atrium", kind: "planter", x0: -6.4, x1: -5, z0: 8.6, z1: 10, h: 0.7 },
  { room: "atrium", kind: "planter", x0: -6.4, x1: -5, z0: -10, z1: -8.6, h: 0.7 },
  // The Cove: the aquarium wall, low sofas round two tables, the record deck.
  { room: "cove", kind: "aquarium", x0: -3, x1: 6, z0: -11, z1: -10.2, h: 3.2 },
  { room: "cove", kind: "aquarium", x0: 10, x1: 19, z0: -11, z1: -10.2, h: 3.2 },
  { room: "cove", kind: "sofa", x0: -1, x1: 5, z0: -8, z1: -6.8, h: 0.45 },
  { room: "cove", kind: "sofa", x0: 11, x1: 17, z0: -8, z1: -6.8, h: 0.45 },
  { room: "cove", kind: "table", x0: 1, x1: 3, z0: -5.4, z1: -4, h: 0.4 },
  { room: "cove", kind: "table", x0: 13, x1: 15, z0: -5.4, z1: -4, h: 0.4 },
  { room: "cove", kind: "sofa", x0: -1, x1: 5, z0: 6.8, z1: 8, h: 0.45 },
  { room: "cove", kind: "sofa", x0: 11, x1: 17, z0: 6.8, z1: 8, h: 0.45 },
  { room: "cove", kind: "decks", x0: 18, x1: 19.4, z0: 3, z1: 6, h: 1.0 },
  // The Spa: the hot pool, two treatment beds, the steam room.
  { room: "spa", kind: "tub", x0: 21, x1: 28, z0: -9.6, z1: -4, h: 0.55 },
  { room: "spa", kind: "bed", x0: 22, x1: 24.4, z0: 5, z1: 7, h: 0.7 },
  { room: "spa", kind: "bed", x0: 33, x1: 35.4, z0: 5, z1: 7, h: 0.7 },
  { room: "spa", kind: "steam", x0: 35, x1: 39.7, z0: -10.7, z1: -5, h: 3.6 },
];

/** The helipad on the foredeck. */
export const HELIPAD = { x: 84, z: 0, r: 8.5 } as const;

/**
 * World Landing: the jetty at the foot of the x = 60 street on the south
 * beach, where the tender calls. Two entry steps up off the promenade.
 */
export const JETTY = { x: 60, hx: 3, z0: 176, z1: 262, top: 1.45 } as const;
/** Where the tender lies alongside: off the jetty's east side at its end. */
export const TENDER_JETTY = { x: JETTY.x + JETTY.hx + 2.4, z: JETTY.z1 - 4 } as const;
/** And off the stern platform. */
export const TENDER_SHIP = { x: wx(PLATFORM.x0) - 3.2, z: wz(0) } as const;

/** How close you must stand to something to press E on it. */
export const REACH = 3.2;

/** One E spot: what it is, where, and the floor it stands on. */
export interface Spot {
  id: "tender-jetty" | "tender-ship" | "heli" | "helm" | "lounge" | "plaque" | "board" | "pool" | "telescope" | "galley" | "concierge" | "aquarium" | "spa";
  name: string;
  emoji: string;
  verb: string;
  x: number;
  y: number;
  z: number;
  reach?: number;
}
export const SPOTS: Spot[] = [
  { id: "tender-jetty", name: "World Landing", emoji: "🛥️", verb: "Take the tender to The World", x: JETTY.x, y: JETTY.top, z: JETTY.z1 - 3 },
  { id: "tender-ship", name: "Tender platform", emoji: "🛥️", verb: "Tender back to Vibe City", x: wx(PLATFORM.x0 + 2), y: PLATFORM.top, z: wz(0) },
  { id: "heli", name: "Helipad", emoji: "🚁", verb: "Fly the helicopter", x: wx(HELIPAD.x), y: MAIN, z: wz(HELIPAD.z), reach: 6 },
  { id: "helm", name: "The Bridge", emoji: "📯", verb: "Sound the horn", x: wx(BRIDGE.x1 - 2.4), y: SUN, z: wz(0) },
  { id: "lounge", name: "The Owner's Lounge", emoji: "🥃", verb: "Open the door", x: wx(LOUNGE.x + LOUNGE.x1 + 0.9), y: SUN, z: wz(-3.72), reach: 3.4 },
  { id: "plaque", name: "Founders' Plaque", emoji: "🌐", verb: "Read the plaque", x: wx(-97), y: MAIN, z: wz(-7) },
  { id: "board", name: "Voyage Board", emoji: "🗺️", verb: "Read the voyage board", x: wx(-97), y: MAIN, z: wz(7) },
  { id: "pool", name: "The Infinity Pool", emoji: "🏊", verb: "Take a dip", x: wx(POOL.x1 + 1.2), y: SUN, z: wz(0) },
  { id: "telescope", name: "Bridge wing", emoji: "🔭", verb: "Look through the telescope", x: wx(65), y: SUN, z: wz(HALF_B - 0.2) },
  { id: "galley", name: "The Galley", emoji: "🍳", verb: "Ask what's cooking", x: wx(-38), y: MAIN, z: wz(-7.5) },
  { id: "concierge", name: "The Atrium", emoji: "🛎️", verb: "Ring for the concierge", x: wx(-24), y: MAIN, z: wz(4.2) },
  { id: "aquarium", name: "The Cove", emoji: "🐠", verb: "Watch the fish", x: wx(4), y: MAIN, z: wz(-8.6) },
  { id: "spa", name: "The Spa", emoji: "♨️", verb: "Book a treatment", x: wx(28.7), y: MAIN, z: wz(4.6) },
];

/** Where "take me to The World" stands you: the top of the Grand Stair, looking forward. */
export const SPAWN = { x: wx(-86), y: MAIN, z: wz(0), yaw: Math.PI / 2 } as const;
/** The sun deck, by the pool. */
export const SPAWN_SUN = { x: wx(-30), y: SUN, z: wz(10), yaw: -Math.PI / 2 } as const;
/** The landing, looking out at her. */
export const SPAWN_LANDING = { x: JETTY.x, y: JETTY.top, z: JETTY.z0 + 14, yaw: 0 } as const;

/** Anywhere on board or on the landing (for the HUD and waking up). */
export function aboard(x: number, z: number, y: number) {
  const lx = x - SHIP.x;
  const lz = z - SHIP.z;
  if (y > 0.8 && y < SUN + 14 && lx > PLATFORM.x0 - 1 && lx < HALF_L + 1 && Math.abs(lz) < HALF_B + 2) return true;
  return false;
}
export function onLanding(x: number, z: number) {
  return Math.abs(x - JETTY.x) < JETTY.hx + 4 && z > JETTY.z0 - 2 && z < JETTY.z1 + 4;
}

/** Which deck you are on, by height, for the HUD. */
export function deckName(x: number, z: number, y: number): string {
  const lx = x - SHIP.x;
  if (y < PLATFORM.top + 0.6) return "Deck 1 · Tender Platform";
  if (y < MAIN - 0.6 && lx < STERN_STAIR.x1 + 1) return "The Grand Stair";
  const room = roomAt(x, z, y);
  if (room) return `Deck 5 · ${room.name}`;
  if (y < MAIN + 1) return lx > 72 ? "Deck 5 · Foredeck and Helipad" : "Deck 5 · Promenade";
  if (y >= SUN - 1.3) {
    if (lx < POOL.x1 && y < SUN - 0.3) return "Deck 11 · In the Infinity Pool";
    if (lx > BRIDGE.x0 && y < SUN + 3) return "Deck 11 · The Bridge";
    if (offLounge(x, z) < 5) return "Deck 11 · The Owner's Lounge";
    return "Deck 11 · Sun Deck";
  }
  const t = TERRACES.find((t) => Math.abs(y - t.top) < 1.2);
  return t ? `Deck ${5 + t.k} · ${t.name}` : "On the stairs";
}

// ---------------------------------------------------------------------------
// Collision. Everything is a solid column; a floor is the top of one.

function box(x0: number, x1: number, z0: number, z1: number, base: number, height: number): WorldBox {
  return { minX: wx(Math.min(x0, x1)), maxX: wx(Math.max(x0, x1)), minZ: wz(Math.min(z0, z1)), maxZ: wz(Math.max(z0, z1)), base, height };
}

/** A guard rail from (x0, z0) to (x1, z1) on a floor at `y`, axis aligned. */
function rail(out: WorldBox[], x0: number, z0: number, x1: number, z1: number, y: number) {
  const t = 0.14;
  if (Math.abs(x1 - x0) > Math.abs(z1 - z0)) out.push(box(x0, x1, z0 - t, z0 + t, y, y + RAIL_H));
  else out.push(box(x0 - t, x0 + t, z0, z1, y, y + RAIL_H));
}

/** The hull is sliced this long fore and aft so the fine bow is followed. */
const SLICE = 2.5;

/** Every collision box of the ship and the landing, in world coordinates. */
export function shipBoxes(): WorldBox[] {
  const out: WorldBox[] = [];
  // ---- The hull, slice by slice, with the Grand Stair's well cut out.
  for (let a = -HALF_L; a < HALF_L - 0.01; a += SLICE) {
    const b = Math.min(HALF_L, a + SLICE);
    const hb = Math.min(halfBeam(a), halfBeam(b - 0.001)) - 0.15;
    if (hb < 0.6) continue;
    const inWell = b <= STERN_STAIR.x1 + 0.01;
    if (inWell) {
      out.push(box(a, b, -hb, -STERN_STAIR.hz, KEEL, MAIN));
      out.push(box(a, b, STERN_STAIR.hz, hb, KEEL, MAIN));
    } else out.push(box(a, b, -hb, hb, KEEL, MAIN));
    // The bulwark rail along the main deck's edge.
    if (a >= STERN_STAIR.x0 - 0.01) {
      out.push(box(a, b, -hb, -hb + 0.28, MAIN, MAIN + RAIL_H));
      out.push(box(a, b, hb - 0.28, hb, MAIN, MAIN + RAIL_H));
    }
  }
  // The transom rail, with the stair's mouth open.
  rail(out, -HALF_L + 0.15, -halfBeam(-HALF_L + 0.2), -HALF_L + 0.15, -STERN_STAIR.hz - 0.3, MAIN);
  rail(out, -HALF_L + 0.15, STERN_STAIR.hz + 0.3, -HALF_L + 0.15, halfBeam(-HALF_L + 0.2), MAIN);
  // ---- The Grand Stair: solid steps from the platform to the main deck.
  {
    const n = STERN_STAIR.steps;
    const run = (STERN_STAIR.x1 - STERN_STAIR.x0) / n;
    const rise = (MAIN - PLATFORM.top) / n;
    for (let i = 0; i < n; i++) {
      out.push(box(STERN_STAIR.x0 + i * run, STERN_STAIR.x0 + (i + 1) * run, -STERN_STAIR.hz, STERN_STAIR.hz, KEEL, PLATFORM.top + (i + 1) * rise));
    }
    // Rails round the well on the main deck, so nobody steps in sideways.
    rail(out, STERN_STAIR.x0, -STERN_STAIR.hz - 0.3, STERN_STAIR.x1 - 1.2, -STERN_STAIR.hz - 0.3, MAIN);
    rail(out, STERN_STAIR.x0, STERN_STAIR.hz + 0.3, STERN_STAIR.x1 - 1.2, STERN_STAIR.hz + 0.3, MAIN);
  }
  // ---- The tender platform, with a rail round its three sea sides.
  out.push(box(PLATFORM.x0, PLATFORM.x1, -PLATFORM.hz, PLATFORM.hz, KEEL, PLATFORM.top));
  rail(out, PLATFORM.x0, -PLATFORM.hz, PLATFORM.x1, -PLATFORM.hz, PLATFORM.top);
  // The south rail has a gap for the bathing steps, the way back up out of the sea.
  rail(out, PLATFORM.x0, PLATFORM.hz, BATH.x0, PLATFORM.hz, PLATFORM.top);
  rail(out, BATH.x1, PLATFORM.hz, PLATFORM.x1, PLATFORM.hz, PLATFORM.top);
  BATH.tops.forEach((top, i) => out.push(box(BATH.x0, BATH.x1, PLATFORM.hz + i * BATH.run, PLATFORM.hz + (i + 1) * BATH.run, KEEL, top)));
  // The stern rail has a gate in the middle where the tender comes alongside.
  rail(out, PLATFORM.x0 + 0.15, -PLATFORM.hz, PLATFORM.x0 + 0.15, -2.2, PLATFORM.top);
  rail(out, PLATFORM.x0 + 0.15, 2.2, PLATFORM.x0 + 0.15, PLATFORM.hz, PLATFORM.top);

  // ---- The superstructure, up to the pool's floor, then the sun deck round the pool.
  {
    // Solid above the ceiling; on the main deck, walls round the rooms.
    const ceil = MAIN + INSIDE.h;
    const w = INSIDE.wall / 2;
    out.push(box(SUPER.x0, SUPER.x1, -SUPER.hz, SUPER.hz, ceil, POOL.floor));
    out.push(box(SUPER.x0, INSIDE.x0, -SUPER.hz, SUPER.hz, MAIN, ceil));
    out.push(box(INSIDE.x1, SUPER.x1, -SUPER.hz, SUPER.hz, MAIN, ceil));
    for (const s of [1, -1]) {
      // The outer wall, with a door into each room's middle.
      let from = INSIDE.x0;
      for (const r of ROOMS) {
        const c = roomCentre(r);
        out.push(box(from, c - INSIDE.side, s * INSIDE.hz, s * SUPER.hz, MAIN, ceil));
        from = c + INSIDE.side;
      }
      out.push(box(from, INSIDE.x1, s * INSIDE.hz, s * SUPER.hz, MAIN, ceil));
    }
    // Between the rooms, a wall with a doorway on the centre line.
    for (const r of ROOMS.slice(1)) {
      out.push(box(r.x0 - w, r.x0 + w, -INSIDE.hz, -INSIDE.door, MAIN, ceil));
      out.push(box(r.x0 - w, r.x0 + w, INSIDE.door, INSIDE.hz, MAIN, ceil));
    }
    for (const f of FIXTURES) out.push(box(f.x0, f.x1, f.z0, f.z1, MAIN, MAIN + f.h));
  }
  out.push(box(POOL.x0, POOL.x1, POOL.hz, SUPER.hz, POOL.floor - 0.4, SUN));
  out.push(box(POOL.x0, POOL.x1, -SUPER.hz, -POOL.hz, POOL.floor - 0.4, SUN));
  out.push(box(POOL.x1, SUPER.x1, -SUPER.hz, SUPER.hz, POOL.floor - 0.4, SUN));
  // Two steps out of the pool at its forward end.
  out.push(box(POOL.x1 - 2.4, POOL.x1 - 1.2, -POOL.hz, POOL.hz, POOL.floor - 0.4, POOL.floor + 0.33));
  out.push(box(POOL.x1 - 1.2, POOL.x1, -POOL.hz, POOL.hz, POOL.floor - 0.4, POOL.floor + 0.67));
  // ---- The terraces.
  for (const t of TERRACES) out.push(box(t.x0, t.x1, -SUPER.hz, SUPER.hz, MAIN, t.top));
  // ---- The stairs between them.
  for (const s of STAIRS) {
    const rise = (s.to - s.from) / s.steps;
    for (let i = 0; i < s.steps; i++) {
      const za = s.z0 + s.dir * i * s.run;
      const zb = s.z0 + s.dir * (i + 1) * s.run;
      out.push(box(s.x0, s.x1, za, zb, s.from - 0.3, s.from + (i + 1) * rise));
    }
    const za = s.z0 + s.dir * s.steps * s.run;
    out.push(box(s.x0, s.x1, za, za + s.dir * s.landing, s.from - 0.3, s.to));
  }
  // ---- Rails round every terrace and the sun deck: the open aft edge (with a
  // gap where the stair below lands) and both sides.
  const levels = [...TERRACES.map((t) => ({ x0: t.x0, x1: t.x1, top: t.top, k: t.k })), { x0: SUPER.x0, x1: SUPER.x1, top: SUN, k: 6 }];
  for (const L of levels) {
    const s = STAIRS[L.k - 1];
    const lz0 = s.z0 + s.dir * s.steps * s.run;
    const lz1 = lz0 + s.dir * s.landing;
    const gapLo = Math.min(lz0, lz1) - 0.1;
    const gapHi = Math.max(lz0, lz1) + 0.1;
    rail(out, L.x0 + 0.15, -SUPER.hz, L.x0 + 0.15, gapLo, L.top);
    rail(out, L.x0 + 0.15, gapHi, L.x0 + 0.15, SUPER.hz, L.top);
    const sideX1 = L.k === 6 ? BRIDGE.wingX0 : L.x1;
    rail(out, L.x0, -SUPER.hz + 0.15, sideX1, -SUPER.hz + 0.15, L.top);
    rail(out, L.x0, SUPER.hz - 0.15, sideX1, SUPER.hz - 0.15, L.top);
    // The landing stands on the level below, so its open end and aft side
    // need rails too.
    const outer = s.dir > 0 ? Math.max(lz0, lz1) : Math.min(lz0, lz1);
    rail(out, s.x0, outer, s.x1, outer, s.to);
    rail(out, s.x0 + 0.15, Math.min(lz0, lz1), s.x0 + 0.15, Math.max(lz0, lz1), s.to);
  }
  // The sun deck's bow edge, either side of the bridge.
  rail(out, SUPER.x1 - 0.15, -SUPER.hz, SUPER.x1 - 0.15, SUPER.hz, SUN);

  // ---- The funnel.
  out.push(box(FUNNEL.x0, FUNNEL.x1, -FUNNEL.hz, FUNNEL.hz, SUN, FUNNEL.top));
  // ---- The Owner's Lounge: glass walls with doors fore and aft, and a roof.
  {
    // The room inside is the photoreal one, so out here it is one solid block:
    // the door is the only way in. The roof can be stood on.
    const { x, x0, x1, hz, h, roof, rail: r } = LOUNGE;
    out.push(box(x + x0, x + x1, -hz, hz, SUN, SUN + h));
    out.push(box(x + roof.x0, x + roof.x1, -roof.hz, roof.hz, SUN + h, SUN + roof.top));
    rail(out, x + r.x, -r.hz, x + r.x, r.hz, SUN);
    for (const s of [1, -1]) {
      rail(out, x + r.x, s * r.hz, x + x0, s * r.hz, SUN);
      rail(out, x + x0, s * hz, x + x0, s * r.hz, SUN);
      out.push(box(x + PLANTER.x0, x + PLANTER.x1, s * PLANTER.z0, s * PLANTER.z1, SUN, SUN + PLANTER.h));
    }
  }
  // ---- The bridge: walls, a door aft, open sides onto the wings, a roof.
  {
    const { x0, x1, hz, h, door, wingX0, wingX1, wingHz } = BRIDGE;
    const g = 0.15;
    out.push(box(x0 - g, x0 + g, -hz, -door, SUN, SUN + h));
    out.push(box(x0 - g, x0 + g, door, hz, SUN, SUN + h));
    out.push(box(x1 - 0.5, x1, -hz, hz, SUN, SUN + 1.1));
    // Side walls stop where the wings open.
    out.push(box(x0, wingX0, -hz - g, -hz + g, SUN, SUN + h));
    out.push(box(x0, wingX0, hz - g, hz + g, SUN, SUN + h));
    out.push(box(wingX1, x1, -hz - g, -hz + g, SUN, SUN + h));
    out.push(box(wingX1, x1, hz - g, hz + g, SUN, SUN + h));
    out.push(box(x0, x1, -hz, hz, SUN + h, SUN + h + 0.4));
    // The wings: floors out over the sea, railed on three sides.
    for (const sgn of [-1, 1]) {
      out.push(box(wingX0, wingX1, sgn * hz, sgn * wingHz, SUN - 0.5, SUN));
      rail(out, wingX0, sgn * (wingHz - 0.15), wingX1, sgn * (wingHz - 0.15), SUN);
      rail(out, wingX0 + 0.15, sgn * hz, wingX0 + 0.15, sgn * wingHz, SUN);
      rail(out, wingX1 - 0.15, sgn * hz, wingX1 - 0.15, sgn * wingHz, SUN);
    }
  }

  // ---- World Landing: the jetty and its two entry steps.
  {
    const j = JETTY;
    const L = (x0: number, x1: number, z0: number, z1: number, base: number, top: number): WorldBox => ({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, base, height: top });
    out.push(L(j.x - j.hx, j.x + j.hx, j.z0, j.z0 + 1.0, -1, 1.08));
    out.push(L(j.x - j.hx, j.x + j.hx, j.z0 + 1.0, j.z1, -6, j.top));
    out.push(L(j.x - j.hx, j.x - j.hx + 0.25, j.z0 + 3, j.z1, j.top, j.top + RAIL_H));
    out.push(L(j.x + j.hx - 0.25, j.x + j.hx, j.z0 + 3, j.z1 - 8, j.top, j.top + RAIL_H));
    out.push(L(j.x - j.hx, j.x + j.hx, j.z1 - 0.25, j.z1, j.top, j.top + RAIL_H));
  }
  return out;
}

// ---------------------------------------------------------------------------
// The tender is a pure function of its own clock, so a crossing is the
// same whatever the frame rate. The helicopter is yours to fly.

export const TENDER_T = 26;
const smooth = (t: number) => t * t * (3 - 2 * t);
type V2 = [number, number];
/** The tender's crossing, jetty to stern platform, as one cubic. */
const TENDER_PATH: [V2, V2, V2, V2] = [
  [TENDER_JETTY.x, TENDER_JETTY.z],
  [TENDER_JETTY.x + 6, 360],
  [TENDER_SHIP.x - 60, wz(-30)],
  [TENDER_SHIP.x, TENDER_SHIP.z],
];
function cubic(p: [V2, V2, V2, V2], u: number): V2 {
  const v = 1 - u;
  const a = v * v * v, b = 3 * v * v * u, c = 3 * v * u * u, d = u * u * u;
  return [a * p[0][0] + b * p[1][0] + c * p[2][0] + d * p[3][0], a * p[0][1] + b * p[1][1] + c * p[2][1] + d * p[3][1]];
}
/** Where the tender is `t` seconds into a crossing, and which way it points (0 is +z). */
export function tenderAt(t: number, outbound: boolean): { x: number; z: number; yaw: number; done: boolean } {
  const s = Math.min(1, Math.max(0, t / TENDER_T));
  const e = smooth(s);
  const u = outbound ? e : 1 - e;
  const [x, z] = cubic(TENDER_PATH, u);
  const [x2, z2] = cubic(TENDER_PATH, Math.min(1, u + 0.002));
  const [x1, z1] = cubic(TENDER_PATH, Math.max(0, u - 0.002));
  let yaw = Math.atan2(x2 - x1, z2 - z1);
  if (!outbound) yaw += Math.PI;
  return { x, z, yaw, done: s >= 1 };
}
/** The tender resting at either end, bow toward the shore. */
export function tenderRest(atShip: boolean) {
  return atShip ? { x: TENDER_SHIP.x, z: TENDER_SHIP.z, yaw: Math.PI / 2 } : { x: TENDER_JETTY.x, z: TENDER_JETTY.z, yaw: 0 };
}

// ---------------------------------------------------------------------------
// Words. The World is ours: not anybody's real ship, line or logo.

export const PLAQUE = [
  "THE WORLD · Residences at Sea",
  "Owned by the 165 households of the Founders' Circle, who vote each season on which sea comes next.",
  "Length 210 m · Twelve decks · Two crew for every resident · One infinity pool facing the wake.",
  "Laid down in the Glowtide yards from a single unfinished build that nobody was allowed to stop.",
  "\"Never the same port twice. Never the same sunset twice.\" The Founders' motto.",
];

export const VOYAGES: Array<{ when: string; where: string; note: string }> = [
  { when: "Spring", where: "The Neon Abyss, Glowtide", note: "Orcas escorted her in. The residents still talk about it." },
  { when: "Early summer", where: "Snowline Fjords", note: "Hot cocoa on the Aft Lido, glaciers on both sides." },
  { when: "Summer", where: "Bay of Thalassa", note: "Anchored a week. Twelve residents learned to free-dive." },
  { when: "Autumn", where: "The Wilds Strait", note: "Saluted the Spirit of Vibes. She did not salute back." },
  { when: "This winter", where: "Vibe City", note: "Voted 82 to 81. Biscuit the pug's paw broke the tie." },
  { when: "Next", where: "Sealed until the vote", note: "Rumour says the sea under Planet Blueprint." },
];

export const GALLEY_LINES = [
  "Chef Aurélie's brigade: \"Tonight, lobster for the residents and a grilled cheese, crusts off, for Biscuit.\"",
  "\"Hands off the soufflé. It has feelings and a schedule.\"",
  "The bread starter is older than the ship. It has its own cabin.",
  "\"Yes, we have a mocktail station in here too. Sir Reginald needed one closer to the toast.\"",
];
export const CONCIERGE_LINES = [
  "\"Welcome to the Atrium. The globe is the ship's crest, cast from the residents' old house keys.\"",
  "\"The helicopter? On the bow. Press E on the pad and she's yours. Please return her with the rotor attached.\"",
  "\"Lost something? We found three monocles and a single roller skate this week.\"",
  "\"The Spa is through the Cove. Mind the fish, they are judgmental.\"",
];
export const AQUARIUM_LINES = [
  "That one's Admiral Bubbles. He was here before the ship was.",
  "The pufferfish is called Mortgage. Nobody remembers why.",
  "A tiny diver figurine is opening a tiny treasure chest. It's empty. Very on brand for the economy.",
  "Two clownfish are having what looks like a residents' meeting. One of them abstains.",
];
export const SPA_LINES = [
  "\"Today's treatment: the Seaweed Wrap. It's mostly just a nap, but with seaweed.\"",
  "\"Hot pool's at 38 degrees. Madame Opaline insists on 38.4. We compromise at 38.4.\"",
  "\"The steam room is eucalyptus on weekdays and pine on Sundays. Mondays are a surprise.\"",
  "\"Shoes off, worries off. Phones can stay, they also need to relax.\"",
];
export const POOL_LINES = [
  "The water is exactly 28 degrees. Somebody checks it every hour.",
  "From the edge of the pool the wake goes all the way to the city.",
  "A steward appears with a warm towel before you have finished getting out.",
];
export const TELESCOPE_LINES = [
  "Through the brass telescope: the Burj, the Ferris wheel on the pier, and somebody waving from the Opera House.",
  "You find the Life Star overhead. It is bigger than it looks.",
  "You can see the Wilds' pyramid from here. A resident says she owns a timeshare in it. She does not.",
];
export const HORN_LINES = [
  "Two long blasts. Every gull in Vibe City takes off at once.",
  "The horn rolls across the bay. On the beach, somebody waves back.",
  "Captain Marrow lets you hold the lanyard. \"Not too long. The residents are napping.\"",
];
