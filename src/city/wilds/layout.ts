/**
 * The Wilds: Vibe City's second land, every number and rule in it.
 *
 * Pure: no three.js, no DOM, so `src/test/cityWilds.test.ts` can walk the
 * bridge, climb the pyramid and play the puzzles in node.
 *
 * World coordinates throughout (x east, z south, metres) unless a name says
 * local. Jack's map (Dec 9 2026): Vibe City stays all city, and everything
 * wild lives on one big land east of it, over a bridge: the Safari, a desert
 * running out to the Great Pyramid, the Watchers (stone heads) on its north
 * coast, jungle and Thunder Falls in the south. The Spirit of Vibes, a
 * harbour statue, stands on a rock in the strait between the two lands.
 *
 *   city plate  x -180..180
 *   the strait  x  200..440   (Circus at 285,100; the statue at 320,-60)
 *   The Wilds   x  440..1000, z -380..340
 *
 * Keep in step with `SEA_ISLANDS` (src/city/ocean.ts), `NO_FLY`
 * (src/city/airport/airspace.ts) and the sea life's obstacles.
 */

import { COL, ARENA, OUTER, colosseumApron, colosseumHeight } from "./colosseumLayout";
import { FAIR, fairApron } from "../fair/layout";
import { frustum, sphere, type Solid } from "@/city/player/solids";

/** The land, as a rounded rectangle: centre, half size, corner radius. */
export const WILDS = { x: 720, z: -20, hx: 220, hz: 300, r: 60 } as const;
export const WILDS_BOUNDS = {
  minX: WILDS.x - WILDS.hx - WILDS.r - 40,
  maxX: WILDS.x + WILDS.hx + WILDS.r + 40,
  minZ: WILDS.z - WILDS.hz - WILDS.r - 40,
  maxZ: WILDS.z + WILDS.hz + WILDS.r + 40,
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Signed distance to a rounded rectangle (negative inside). */
export function sdRoundRect(x: number, z: number, cx: number, cz: number, hx: number, hz: number, r: number) {
  const qx = Math.abs(x - cx) - hx;
  const qz = Math.abs(z - cz) - hz;
  const ox = Math.max(qx, 0);
  const oz = Math.max(qz, 0);
  return Math.hypot(ox, oz) + Math.min(Math.max(qx, qz), 0) - r;
}

// ---- The bridge -------------------------------------------------------------------

/**
 * The Wilds Bridge runs out the city's south edge street at z = 180, south
 * of the Circus, to the trailhead on the west coast. Not z = 20: the Volt
 * Loop's stunt lane runs up the east beach at x 194 from z 45 north, with
 * parked cars across it at z 14 to 24.
 */
export const BRIDGE = {
  z: 180,
  /** Deck half-width, kerb to kerb, plus the walkways. */
  half: 7,
  x0: 176,
  /** Top of the climb and start of the descent. */
  up: 236,
  down: 386,
  x1: 468,
  /** Deck height at the city end, over the span, and at the land end. */
  y0: 0.25,
  span: 9,
  /** The two towers. */
  towers: [262, 360] as const,
  towerTop: 46,
} as const;

/** The trailhead plaza where the bridge lands. */
export const TRAILHEAD = { x: 492, z: 180, r: 26, y: 2.4 } as const;

/** Deck height along the bridge (null off it). Eased at both ends of each ramp. */
export function bridgeDeckAt(x: number, z: number): number | null {
  if (Math.abs(z - BRIDGE.z) > BRIDGE.half || x < BRIDGE.x0 || x > BRIDGE.x1) return null;
  if (x <= BRIDGE.up) return lerp(BRIDGE.y0, BRIDGE.span, smooth(BRIDGE.x0, BRIDGE.up, x));
  if (x <= BRIDGE.down) return BRIDGE.span;
  return lerp(BRIDGE.span, TRAILHEAD.y, smooth(BRIDGE.down, BRIDGE.x1, x));
}

// ---- The Safari, moved here ------------------------------------------------------

/** Copied from src/city/zoo/layout.ts (ZOO_AT, ZOO_R, GY) so this file stays standalone. */
export const SAFARI = { x: 515, z: -160, r: 70, gy: 3.4 } as const;

// ---- The Great Pyramid -----------------------------------------------------------

/**
 * Base 160 m, 102 m tall, which is the real one's 51.8 degrees. The desert
 * around its foot is flat at `y`. The faces are climbable on purpose: the
 * collision floor is the face itself (`heightAt`), and a body only steps up
 * a surface less than 0.6 m above its feet, so from inside the passages the
 * face overhead is ignored.
 */
export const PYRAMID = { x: 860, z: -60, half: 80, height: 102, y: 3 } as const;

/** Height of the pyramid's face over a point, or null off its footprint. */
export function pyramidSurface(x: number, z: number): number | null {
  const m = Math.max(Math.abs(x - PYRAMID.x), Math.abs(z - PYRAMID.z));
  if (m >= PYRAMID.half) return null;
  return PYRAMID.y + PYRAMID.height * (1 - m / PYRAMID.half);
}

/** Interior rooms, local to the pyramid's centre (lx east, lz south), y absolute. */
export interface Room { name: string; x0: number; x1: number; z0: number; z1: number; floor: number; ceil: number }
const PY = PYRAMID.y;
/** The way in: a passage through the west face, facing the bridge. */
export const PASSAGE: Room = { name: "Hall of Glyphs", x0: -80, x1: -40, z0: -3, z1: 3, floor: PY, ceil: PY + 6.5 };
/** The great hall with the four braziers and the sealed door. */
export const SUN_HALL: Room = { name: "Sun Chamber", x0: -40, x1: 32, z0: -20, z1: 20, floor: PY, ceil: PY + 20 };
/** The Grand Gallery: a stair up the north side, behind the sealed door. */
export const GALLERY: Room = { name: "Grand Gallery", x0: -40, x1: 34, z0: -30, z1: -22, floor: PY, ceil: PY + 40 };
/** The stair: from the landing at x = 24 up to the King's level at x = -36. */
export const STAIR = { x0: 24, x1: -36, rise: 28, steps: 80 } as const;
export const KING_Y = PY + STAIR.rise;
/** The King's Chamber, over the Sun Chamber. */
export const KINGS: Room = { name: "King's Chamber", x0: -40, x1: -6, z0: -22, z1: 0, floor: KING_Y, ceil: KING_Y + 10 };
/** The door from the Sun Chamber into the Gallery's landing (in the wall at lz -21). */
export const SEALED_DOOR = { x0: 25, x1: 31, z: -21, h: 6 } as const;
/** The wall thickness between rooms. */
export const WALL = 1;

/** The stair's floor height at local x (null off the stair strip). */
export function stairFloorAt(lx: number): number {
  // Landing (flat) from x 24 to 34, then the climb west, then the top landing.
  if (lx >= STAIR.x0) return PY;
  if (lx <= STAIR.x1) return KING_Y;
  const t = (STAIR.x0 - lx) / (STAIR.x0 - STAIR.x1);
  const step = Math.min(STAIR.steps, Math.ceil(t * STAIR.steps));
  return PY + (step / STAIR.steps) * STAIR.rise;
}

/** The four braziers round the sarcophagus dais (local), each with its sign. */
export const BRAZIERS = [
  { sign: "star", glyph: "✶", name: "the Star", x: -14, z: -8 },
  { sign: "sun", glyph: "☀", name: "the Sun", x: 6, z: -8 },
  { sign: "wave", glyph: "≈", name: "the Wave", x: 6, z: 8 },
  { sign: "moon", glyph: "☾", name: "the Moon", x: -14, z: 8 },
] as const;
export type Sign = (typeof BRAZIERS)[number]["sign"];
/** The order the Hall of Glyphs tells, panel by panel. */
export const ORDER: Sign[] = ["star", "wave", "sun", "moon"];
export const DAIS = { x: -4, z: 0, hx: 6, hz: 4 } as const;

/** The star shaft in the King's Chamber's south wall: it throws you to the capstone. */
export const SHAFT = { x: -22, z: -1.2 } as const;
/** The sarcophagus of Queen Ama-Vibe, in the King's Chamber. */
export const SARCOPHAGUS = { x: -22, z: -13 } as const;

/** Lore panels down the Hall of Glyphs (local x, side: -1 north wall, +1 south). */
export const PANELS: Array<{ x: number; side: -1 | 1; title: string; text: string }> = [
  {
    x: -72, side: -1, title: "I. Before the City",
    text: "Before the towers, before the streets, there was only the hum. The first people called it the Vibe, and they built this house to keep it.",
  },
  {
    x: -64, side: 1, title: "II. The Star",
    text: "First a star fell into the desert, and where it landed the sand sang. That is where the Vibe began. Light the Star first.",
  },
  {
    x: -56, side: -1, title: "III. The Wave",
    text: "Then the sea came to hear the song, and carried it to every shore. The Wave follows the Star.",
  },
  {
    x: -48, side: 1, title: "IV. The Sun and the Moon",
    text: "The Sun rose to keep it warm by day, and the Moon kept watch by night, and has never once looked away. Sun, then Moon, and the way up opens.",
  },
];

/** Room-local test: which room a point is in (null outside every room). */
export function roomAt(x: number, y: number, z: number): Room | null {
  const lx = x - PYRAMID.x;
  const lz = z - PYRAMID.z;
  for (const r of [PASSAGE, SUN_HALL, GALLERY, KINGS]) {
    if (lx >= r.x0 && lx <= r.x1 && lz >= r.z0 && lz <= r.z1 && y >= r.floor - 1 && y <= r.ceil + 0.5) return r;
  }
  return null;
}

/**
 * The pyramid is solid stone. Its faces are an analytic floor, and a floor
 * only holds you when it is within 0.6 m of your feet, so a jetpack (or a
 * fast run) carried you sideways into the slope and you fell through the
 * inside (Jack, Dec 9). Inside the stone and not in a room, this is the
 * nearest point back out on the face you came through; null when you are
 * fine. Feet within `skin` of the face count as standing on it.
 */
export function pyramidPushOut(x: number, y: number, z: number, skin = 0.25): { x: number; y: number; z: number } | null {
  const dx = x - PYRAMID.x;
  const dz = z - PYRAMID.z;
  const ax = Math.abs(dx);
  const az = Math.abs(dz);
  const m = Math.max(ax, az);
  if (m >= PYRAMID.half || y < PYRAMID.y - 0.5) return null;
  const surface = PYRAMID.y + PYRAMID.height * (1 - m / PYRAMID.half);
  const f = surface - y;
  if (f <= skin) return null;
  // Rooms grown by their walls' thickness and a bit, so the doorways between
  // them (the sealed door, the gallery's mouth) count as hollow too.
  for (const r of [PASSAGE, SUN_HALL, GALLERY, KINGS]) {
    if (dx >= r.x0 - 1.6 && dx <= r.x1 + 1.6 && dz >= r.z0 - 1.6 && dz <= r.z1 + 1.6 && y >= r.floor - 1.2 && y <= r.ceil + 0.5) return null;
  }
  // Along the face's normal: k is the slope, (k, 1) / sqrt(1 + k^2) the normal.
  const k = PYRAMID.height / PYRAMID.half;
  const d = f / (1 + k * k);
  if (ax >= az) return { x: x + Math.sign(dx || 1) * k * d, y: y + d, z };
  return { x, y: y + d, z: z + Math.sign(dz || 1) * k * d };
}

// ---- The Sphinx ------------------------------------------------------------------

/** The Vibe Sphinx: a lion with Vibey's head, guarding the west face. */
export const SPHINX = { x: 742, z: -60, len: 44, y: PYRAMID.y } as const;

/** Its riddles; the day's one is `riddleFor(day)`. Each answer is one of three. */
export const RIDDLES: Array<{ q: string; a: string[]; ok: number }> = [
  { q: "I have streets but no cars, lakes but no water, and I fit in your pocket. What am I?", a: ["A map", "A dream", "A cloud"], ok: 0 },
  { q: "The more of me you take, the more you leave behind. What am I?", a: ["Coins", "Footsteps", "Photos"], ok: 1 },
  { q: "I speak without a mouth and hear without ears. In the canyons I answer you back. What am I?", a: ["A ghost", "The wind", "An echo"], ok: 2 },
  { q: "What has a head and a tail, but no body?", a: ["A coin", "A comet", "A snake"], ok: 0 },
  { q: "I am always in front of you and can never be seen. What am I?", a: ["The sky", "The future", "Your nose"], ok: 1 },
  { q: "I go up and never come down, no matter how old you get. What am I?", a: ["A balloon", "Smoke", "Your age"], ok: 2 },
  { q: "What can fill a room but takes up no space?", a: ["Light", "Water", "Sand"], ok: 0 },
];
export function riddleFor(dayIndex: number) {
  const n = RIDDLES.length;
  return RIDDLES[((dayIndex % n) + n) % n];
}
export const utcDay = (ms: number) => Math.floor(ms / 86400000);

// ---- The Watchers (stone heads on the north coast) -------------------------------

/**
 * Fifteen places on a long stone platform, facing inland, as the real ones
 * do. Fourteen stand; slot `EMPTY_SLOT` waits for the Last Watcher, who never
 * left the quarry until you walk her home. Seven of them are awake (they have
 * eyes, they talk, and they turn their heads to watch you).
 */
export const AHU = { x: 590, z: -330, hx: 62, hz: 5, y: 2.6 } as const;
/** The platform's top, where the heads stand. */
export const AHU_TOP = AHU.y + 1.4;
export const SLOT_COUNT = 15;
export const EMPTY_SLOT = 8;
/** The Elder, the tallest, in the middle. */
export const ELDER_SLOT = 7;
export const AWAKE_SLOTS = [1, 3, 5, 7, 10, 12, 14] as const;
export function slotX(i: number) {
  return AHU.x - AHU.hx + 6 + i * ((AHU.hx * 2 - 12) / (SLOT_COUNT - 1));
}
/** Height of the head in each slot (metres, base of torso to crown). */
export function slotHeight(i: number) {
  if (i === ELDER_SLOT) return 14.5;
  return 9.4 + ((i * 37) % 7) * 0.55;
}
/** Which slots wear a red stone topknot. */
export const TOPKNOTS = new Set([2, 5, 7, 11, 13]);

const WATCHER_LINES = [
  "We have watched the pyramid for ten thousand years. It has not moved. We respect that.",
  "Somebody built a city over there. Loud. We like the lights, though.",
  "The Star, the Wave, the Sun, the Moon. We told the Sphinx. The Sphinx never listens.",
  "I am the Elder. One of us never arrived. She is still up at the quarry, waiting. Walk her home and our row is whole again.",
  "Do not ask us to turn around. We have seen the sea. It is mostly wet.",
  "The falls in the south sing at night. Go and listen, small one.",
  "There is a shaft in the King's Chamber that points at the stars. We are not saying more.",
];
/** The seven who are awake, left to right. */
export const WATCHERS: Array<{ x: number; z: number; h: number; yaw: number; line: string; slot: number }> = AWAKE_SLOTS.map((slot, i) => ({
  slot,
  line: WATCHER_LINES[i],
  x: slotX(slot),
  z: AHU.z,
  h: slotHeight(slot),
  yaw: 0,
}));

/**
 * The quarry: a grassy volcanic hill east of the platform with a crater lake
 * in its top. The Dreamers (heads buried to the chin) lie about its west
 * slope, and an unfinished one is still in the rock.
 */
export const QUARRY = { x: 706, z: -290, r: 46, h: 22, crater: 13, lake: 13.4 } as const;

/** The quarry hill's height over the land (0 off it). */
export function quarryLift(x: number, z: number): number {
  const d = Math.hypot(x - QUARRY.x, z - QUARRY.z);
  if (d >= QUARRY.r) return 0;
  const t = d / QUARRY.r;
  // A dome with soft feet and a rim, then the crater inside the rim.
  let h = QUARRY.h * Math.pow(Math.cos(t * Math.PI * 0.5), 1.4);
  const rim = QUARRY.crater;
  if (d < rim + 4) {
    const k = smooth(rim + 4, rim - 3, d);
    h = lerp(h, QUARRY.lake - 1.4, k);
  }
  return h;
}
export function quarryness(x: number, z: number) {
  return 1 - smooth(QUARRY.r * 0.7, QUARRY.r * 1.15, Math.hypot(x - QUARRY.x, z - QUARRY.z));
}

/** The Dreamers: heads buried in the slope (angle round the hill, metres from its centre, tilt). */
export const DREAMERS: Array<{ a: number; d: number; h: number; tilt: number }> = [
  { a: 2.55, d: 25, h: 8.2, tilt: 0.12 },
  { a: 2.78, d: 30, h: 7.4, tilt: -0.08 },
  { a: 3.0, d: 23, h: 8.8, tilt: 0.05 },
  { a: 3.2, d: 31, h: 7.0, tilt: 0.22 },
  { a: 3.42, d: 26, h: 8.0, tilt: -0.15 },
  { a: 3.66, d: 32, h: 6.8, tilt: 0.1 },
  { a: 3.9, d: 24, h: 7.8, tilt: -0.05 },
  { a: 2.3, d: 33, h: 6.5, tilt: -0.25 },
  { a: 4.1, d: 30, h: 7.2, tilt: 0.18 },
];
export function dreamerAt(d: (typeof DREAMERS)[number]) {
  return { x: QUARRY.x + Math.cos(d.a) * d.d, z: QUARRY.z + Math.sin(d.a) * d.d };
}

// ---- Walk the Stone -------------------------------------------------------------------

/**
 * The legend says the heads walked to the coast. The Last Watcher waits at
 * the quarry's foot; you walk her home by rocking her with two ropes: pull
 * left when she leans left, right when she leans right, and every good pull
 * is a step. The path ends up the platform's steps into the empty slot.
 */
export const WALK_PATH: Array<[number, number]> = [
  [664, -300],
  [642, -310],
  [620, -317],
  [slotX(EMPTY_SLOT), -318],
  [slotX(EMPTY_SLOT), AHU.z],
];
export const LAST_WATCHER_H = 10.2;
export const WALK = {
  /** One full sway, left and back, seconds. */
  period: 1.3,
  /** How far over she must lean (of full) for a pull to count, and for a perfect one. */
  good: 0.55,
  perfect: 0.88,
  stepGood: 2.3,
  stepPerfect: 3.4,
  /** Where the climb up the steps starts, metres before the end. */
  climb: 12,
  pay: 20,
} as const;

/** Total length of a polyline. */
export function pathLength(line: Array<[number, number]>) {
  let L = 0;
  for (let i = 1; i < line.length; i++) L += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
  return L;
}
export const WALK_LEN = pathLength(WALK_PATH);

/** A point and heading (direction of travel) a distance along a polyline. */
export function alongPath(line: Array<[number, number]>, s: number) {
  let run = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1];
    const [bx, bz] = line[i];
    const L = Math.hypot(bx - ax, bz - az);
    if (s <= run + L || i === line.length - 1) {
      const t = L > 0 ? clamp01((s - run) / L) : 0;
      return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, dx: (bx - ax) / (L || 1), dz: (bz - az) / (L || 1) };
    }
    run += L;
  }
  const [x, z] = line[line.length - 1];
  return { x, z, dx: 0, dz: -1 };
}

/** Her lean at time t since the walk began: -1 full left .. +1 full right. */
export const swayAt = (t: number) => Math.sin((2 * Math.PI * t) / WALK.period);

export type Pull = "perfect" | "good" | "early" | "wrong" | "again";
/**
 * Judge a pull. `last` is the side of the last counted pull: you must
 * alternate, one step per lean.
 */
export function judgePull(t: number, side: "left" | "right", last: "left" | "right" | null): { pull: Pull; step: number } {
  const s = swayAt(t);
  const lean = side === "left" ? -s : s;
  if (side === last) return { pull: "again", step: 0 };
  if (lean < -0.2) return { pull: "wrong", step: 0 };
  if (lean < WALK.good) return { pull: "early", step: 0 };
  if (lean < WALK.perfect) return { pull: "good", step: WALK.stepGood };
  return { pull: "perfect", step: WALK.stepPerfect };
}

// ---- Thunder Falls and the jungle ------------------------------------------------

/** The falls' plateau: a mesa in the south-east, cliff on all sides. */
export const MESA = { x: 875, z: 250, hx: 70, hz: 45, r: 22, top: 30 } as const;
/** Where the river leaves the mesa's west lip, and the plunge pool under it. */
export const FALLS = { x: MESA.x - MESA.hx - MESA.r, z: 250, width: 16 } as const;
export const POOL = { x: FALLS.x - 14, z: 250, r: 15, y: 1.6 } as const;
/** The river from the plunge pool to the south coast. */
export const RIVER: Array<[number, number]> = [
  [POOL.x, POOL.z],
  [740, 268],
  [700, 296],
  [668, 330],
  [650, 372],
];
/** The river on the mesa top, from its spring to the lip. */
export const UPPER_RIVER: Array<[number, number]> = [
  [930, 236],
  [900, 252],
  [FALLS.x + 1, FALLS.z],
];
export const RIVER_HALF = 6;

/** Distance to a polyline, and how far along it (0..1) the nearest point is. */
export function polyDist(x: number, z: number, line: Array<[number, number]>) {
  let best = Infinity;
  let at = 0;
  let total = 0;
  const lens: number[] = [];
  for (let i = 1; i < line.length; i++) {
    const l = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
    lens.push(l);
    total += l;
  }
  let run = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1];
    const [bx, bz] = line[i];
    const dx = bx - ax;
    const dz = bz - az;
    const L2 = dx * dx + dz * dz;
    const t = L2 > 0 ? clamp01(((x - ax) * dx + (z - az) * dz) / L2) : 0;
    const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
    if (d < best) {
      best = d;
      at = (run + t * lens[i - 1]) / total;
    }
    run += lens[i - 1];
  }
  return { d: best, at };
}

// ---- The Spirit of Vibes (the harbour statue) ------------------------------------

/** On its own rock in the strait, facing the city across the water. */
export const STATUE = { x: 320, z: -60, r: 20, y: 3.2 } as const;

/**
 * The statue's figure as collision solids (the pedestal under it is a box):
 * the robe, shoulders, head and the raised arm with its torch, matching the
 * shapes `index.ts` draws. A jetpack used to pass straight through her.
 */
export function statueSolids(): Solid[] {
  const { x, z } = STATUE;
  const fy = STATUE.y + 17;
  const out: Solid[] = [
    frustum(x, z, fy + 17, fy, 2.6, 4.2, "statue-robe", "both"),
    sphere(x, fy + 17.2, z, 3.2, "statue-shoulders"),
    sphere(x, fy + 20.4, z, 2.7, "statue-head"),
  ];
  // The arm, shoulder to hand, as a row of balls, then the torch.
  const sh = [x, fy + 17.6, z - 3.2], hd = [x + 0.6, fy + 27.5, z - 4.4];
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    out.push(sphere(sh[0] + (hd[0] - sh[0]) * t, sh[1] + (hd[1] - sh[1]) * t, sh[2] + (hd[2] - sh[2]) * t, 1.1, "statue-arm"));
  }
  out.push(frustum(hd[0], hd[2], hd[1] + 3.9, hd[1] - 0.3, 1.5, 0.6, "statue-torch", "below"));
  return out;
}

/** The rock's top: a star fort, flat inside. */
export function statueRockAt(x: number, z: number): number | null {
  const d = Math.hypot(x - STATUE.x, z - STATUE.z);
  if (d > STATUE.r + 8) return null;
  if (d <= STATUE.r) return STATUE.y;
  const h = STATUE.y - (d - STATUE.r) * 0.75;
  return h > 0.05 ? h : null;
}

// ---- The terrain -----------------------------------------------------------------

/** The coastline's wobble, kept to +-8 m so the shoal in ocean.ts still fits it. */
function wobble(x: number, z: number) {
  const w = 4.6 * Math.sin(x * 0.021 + z * 0.013 + 0.7) + 3.2 * Math.sin(x * 0.047 - z * 0.031 + 1.7);
  // Straight where the bridge and the Safari causeway come ashore.
  const nearWest = 1 - smooth(470, 560, x);
  const calm = Math.min(smooth(18, 60, Math.abs(z - BRIDGE.z)), smooth(18, 60, Math.abs(z + 140)));
  return w * (1 - nearWest * (1 - calm));
}

/** Signed distance to the coast (negative on land). */
export function coastDist(x: number, z: number) {
  return sdRoundRect(x, z, WILDS.x, WILDS.z, WILDS.hx, WILDS.hz, WILDS.r) + wobble(x, z);
}

/** How desert a point is (0 savanna/jungle .. 1 sand). */
export function desertness(x: number, z: number) {
  return smooth(640, 760, x) * (1 - smooth(110, 190, z)) * (1 - quarryness(x, z));
}
/** How jungle a point is. */
export function jungleness(x: number, z: number) {
  return smooth(110, 190, z);
}

function mesaHeight(x: number, z: number) {
  const d = sdRoundRect(x, z, MESA.x, MESA.z, MESA.hx, MESA.hz, MESA.r);
  // A steep cliff over 7 m, a few metres of talus at its foot.
  const cliff = 1 - smooth(-3, 4, d);
  const talus = (1 - smooth(4, 16, d)) * 2.5;
  let h = cliff * MESA.top + talus * (1 - cliff);
  // The upper river cuts a shallow channel across the top to the lip.
  const ur = polyDist(x, z, UPPER_RIVER);
  if (cliff > 0.5) h -= (1 - smooth(RIVER_HALF - 2, RIVER_HALF + 2, ur.d)) * 1.6;
  return h;
}

/**
 * The land's height, with nothing standing on it: the mesh is built from
 * this, and `heightAt` adds the bridge, the pyramid and the statue's rock.
 * Below 0.05 is sea.
 */
export function groundAt(x: number, z: number): number {
  const h = baseGround(x, z);
  // The oasis: a spring-fed pool in a hollow on the way to the Sphinx.
  const d = Math.hypot(x - OASIS.x, z - OASIS.z);
  if (d > OASIS.r * 2) return h;
  const level = oasisLevel();
  const floor = Math.max(0.62, level - 1.0);
  return Math.min(h, lerp(floor, Math.max(h, level + 0.6), smooth(OASIS.r * 0.75, OASIS.r * 2, d)));
}

function baseGround(x: number, z: number): number {
  const sd = coastDist(x, z);
  if (sd > 60) return -6;
  // The beach: under water a gentle shelf, on land up to a 1.8 m berm.
  const coast = sd >= 0 ? -Math.min(sd * 0.12, 6) : Math.min(-sd * 0.09, 1.8);
  const k = smooth(8, 60, -sd);
  // Rolling ground everywhere, dunes in the desert, a lift towards the jungle.
  const roll =
    1.4 + 1.1 * Math.sin(x * 0.013 + 0.5) * Math.cos(z * 0.011) + 0.55 * Math.sin(x * 0.037 + z * 0.029 + 1.1);
  const wd = desertness(x, z);
  const dunes = 2.6 * (0.5 + 0.5 * Math.sin(x * 0.045 + 1.4 * Math.sin(z * 0.021))) * (0.65 + 0.35 * Math.sin(z * 0.033 + x * 0.011));
  const wj = jungleness(x, z);
  let inner = roll + wd * dunes + wj * (1.2 + 0.8 * Math.sin(x * 0.06) * Math.sin(z * 0.05));
  inner = Math.max(inner, mesaHeight(x, z));
  let h = coast + k * inner;

  // The pyramid's apron: flat desert at PYRAMID.y round its foot.
  const pm = Math.max(Math.abs(x - PYRAMID.x), Math.abs(z - PYRAMID.z));
  h = lerp(PYRAMID.y, h, smooth(PYRAMID.half + 14, PYRAMID.half + 60, pm));
  // The Sphinx's terrace.
  const sp = sdRoundRect(x, z, SPHINX.x, SPHINX.z, SPHINX.len * 0.6, 14, 6);
  h = lerp(PYRAMID.y, h, smooth(0, 24, sp));
  // The trailhead.
  const th = Math.hypot(x - TRAILHEAD.x, z - TRAILHEAD.z);
  h = lerp(TRAILHEAD.y, h, smooth(TRAILHEAD.r, TRAILHEAD.r + 30, th));
  // The Watchers' platform sits on a level strip.
  const ah = sdRoundRect(x, z, AHU.x, AHU.z, AHU.hx + 6, AHU.hz + 14, 4);
  if (sd < 0) h = lerp(AHU.y - 0.6, h, smooth(0, 18, ah));
  // The quarry hill and its crater.
  if (sd < 0) h += quarryLift(x, z) * k;
  // The Colosseum stands on a levelled apron.
  if (sd < 0) {
    const ca = colosseumApron(x, z);
    if (ca > 0) h = lerp(h, COL.y, ca);
  }
  // Vibe '64, the World's Fair, stands on a level plaza south of the trailhead.
  if (sd < 0) {
    const fa = fairApron(x, z);
    if (fa > 0) h = lerp(h, FAIR.y, fa);
  }
  // The Safari's savanna sits just under the top of its old cliff.
  const sr = Math.hypot(x - SAFARI.x, z - SAFARI.z);
  if (sd < 0) h = lerp(SAFARI.gy - 0.45, h, smooth(SAFARI.r, SAFARI.r + 28, sr));

  // The plunge pool and the river: water a little under the banks.
  const pool = Math.hypot(x - POOL.x, z - POOL.z);
  const riv = polyDist(x, z, RIVER);
  const inPool = pool / POOL.r < riv.d / RIVER_HALF;
  const bed = Math.min(pool / POOL.r, riv.d / RIVER_HALF);
  if (bed < 2.2) {
    const bank = smooth(0.6, 2.2, bed);
    const level = inPool ? POOL.y : riverLevel(riv.at);
    // Never down to the sand shoal under the land (0.4), or the two z-fight.
    const floor = Math.max(0.62, level - 0.9);
    h = Math.min(h, lerp(floor, Math.max(h, level + 0.7), bank));
  }
  return h;
}

/** The river's water level at a point along it (0 at the pool, 1 at the sea). */
export function riverLevel(at: number) {
  return lerp(POOL.y - 0.2, 0.85, smooth(0.45, 1, at));
}

/** Inside the Safari's disc, its own boxes are the ground. */
export function inSafari(x: number, z: number) {
  return Math.hypot(x - SAFARI.x, z - SAFARI.z) < SAFARI.r + 0.6;
}

/** The passage's roof slabs: boxes over the way in, so the face is solid above it. */
export function passageFootprint(lx: number, lz: number) {
  return lx >= PASSAGE.x0 - 0.5 && lx <= PASSAGE.x1 && lz >= PASSAGE.z0 - 0.5 && lz <= PASSAGE.z1 + 0.5;
}

/**
 * The collision floor for City's `analyticHeightAt`: the land, the bridge,
 * the pyramid's faces and the statue's rock. Null where something else (the
 * Safari's boxes, the sea) is the truth.
 */
export function heightAt(x: number, z: number): number | null {
  const deck = bridgeDeckAt(x, z);
  if (deck !== null) return deck;
  const rock = statueRockAt(x, z);
  if (rock !== null) return rock;
  if (x < WILDS_BOUNDS.minX || x > WILDS_BOUNDS.maxX || z < WILDS_BOUNDS.minZ || z > WILDS_BOUNDS.maxZ) return null;
  if (inSafari(x, z)) return null;
  const lx = x - PYRAMID.x;
  const lz = z - PYRAMID.z;
  if (passageFootprint(lx, lz)) return PYRAMID.y;
  const face = pyramidSurface(x, z);
  if (face !== null) return face;
  const col = colosseumHeight(x, z);
  if (col !== null) return col;
  const h = groundAt(x, z);
  return h > 0.05 ? h : null;
}

/** True anywhere on The Wilds or its bridge (for the music, toasts and the map). */
export function inWilds(x: number, z: number) {
  return bridgeDeckAt(x, z) !== null || coastDist(x, z) < 6;
}

// ---- Trees -----------------------------------------------------------------------

export type TreeKind = "palm" | "broadleaf" | "acacia" | "fern";
/** Seeded scatter of trees: where, which kind, how big. Pure and repeatable. */
export function scatterTrees(count: number, seed = 7) {
  let s = seed >>> 0;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const out: Array<{ x: number; z: number; y: number; kind: TreeKind; s: number; yaw: number }> = [];
  let tries = 0;
  while (out.length < count && tries < count * 30) {
    tries++;
    const x = WILDS.x + (rand() * 2 - 1) * (WILDS.hx + WILDS.r);
    const z = WILDS.z + (rand() * 2 - 1) * (WILDS.hz + WILDS.r);
    const sd = coastDist(x, z);
    if (sd > -14) continue;
    if (inSafari(x, z) || Math.hypot(x - SAFARI.x, z - SAFARI.z) < SAFARI.r + 8) continue;
    if (Math.max(Math.abs(x - PYRAMID.x), Math.abs(z - PYRAMID.z)) < PYRAMID.half + 30) continue;
    if (sdRoundRect(x, z, SPHINX.x, SPHINX.z, SPHINX.len * 0.6, 14, 6) < 12) continue;
    if (Math.hypot(x - TRAILHEAD.x, z - TRAILHEAD.z) < TRAILHEAD.r + 4) continue;
    if (sdRoundRect(x, z, AHU.x, AHU.z, AHU.hx + 6, AHU.hz + 14, 4) < 4) continue;
    if (Math.hypot(x - QUARRY.x, z - QUARRY.z) < QUARRY.r + 4 || polyDist(x, z, WALK_PATH).d < 7) continue;
    if (polyDist(x, z, RIVER).d < RIVER_HALF + 3 || Math.hypot(x - POOL.x, z - POOL.z) < POOL.r + 4) continue;
    if (polyDist(x, z, UPPER_RIVER).d < RIVER_HALF + 2) continue;
    if (Math.abs(z - BRIDGE.z) < 12 && x < 560) continue;
    if (Math.hypot(x - OASIS.x, z - OASIS.z) < OASIS.r * 2.2) continue;
    if (Math.hypot(x - FAIR.x, z - FAIR.z) < FAIR.r + 6) continue;
    if (Math.hypot((x - COL.x) / (ARENA.a + OUTER), (z - COL.z) / (ARENA.b + OUTER)) < 1.5) continue;
    if (Math.abs(z - TRAIL_Z(x)) < 5 && x > 520 && x < SPHINX.x) continue;
    const wd = desertness(x, z);
    const wj = jungleness(x, z);
    // Thick in the jungle, sparse on the savanna, almost none in the desert.
    const want = wj > 0.5 ? 0.95 : wd > 0.6 ? 0.03 : 0.22;
    if (rand() > want) continue;
    const kind: TreeKind = wj > 0.5 ? (rand() < 0.25 ? "palm" : rand() < 0.35 ? "fern" : "broadleaf") : wd > 0.3 ? "palm" : rand() < 0.75 ? "acacia" : "palm";
    out.push({ x, z, y: groundAt(x, z), kind, s: 0.8 + rand() * 0.6, yaw: rand() * Math.PI * 2 });
  }
  return out;
}

/** The sand road from the trailhead to the Sphinx, a gentle S (z as a function of x). */
export function TRAIL_Z(x: number) {
  const t = clamp01((x - TRAILHEAD.x) / (SPHINX.x - TRAILHEAD.x));
  return lerp(TRAILHEAD.z, SPHINX.z, t * t * (3 - 2 * t)) + Math.sin(t * Math.PI) * 18;
}

// ---- The oasis, the scarabs and the Pyramid Dash ------------------------------

/** A palm-ringed spring beside the trail, between the savanna and the dunes. */
export const OASIS = { x: 690, z: 42, r: 14 } as const;
let oasisMemo: number | null = null;
/** The oasis's water level: under the lowest of its banks, never down to the shoal. */
export function oasisLevel(): number {
  if (oasisMemo !== null) return oasisMemo;
  let lo = Infinity;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    lo = Math.min(lo, baseGround(OASIS.x + Math.cos(a) * OASIS.r * 1.6, OASIS.z + Math.sin(a) * OASIS.r * 1.6));
  }
  oasisMemo = Math.max(1.3, lo - 0.6);
  return oasisMemo;
}

/**
 * Nine golden scarabs hidden round The Wilds, inside the pyramid too. Walk
 * into one to pick it up; this device keeps them for good. `y` null means on
 * the ground there; `hint` is what the Scarab Keeper's tablet says.
 */
export const SCARABS: Array<{ id: string; x: number; z: number; y: number | null; hint: string }> = [
  { id: "glyphs", x: PYRAMID.x - 58, z: PYRAMID.z - 2.2, y: PYRAMID.y + 0.5, hint: "Where the story is written on the walls." },
  { id: "colossus", x: PYRAMID.x + 21, z: PYRAMID.z + 9, y: PYRAMID.y + 0.5, hint: "At the feet of the king who never stands up." },
  { id: "treasury", x: PYRAMID.x - 38, z: PYRAMID.z - 4, y: KING_Y + 1.45, hint: "On a chest in the Queen's own room." },
  { id: "sphinx", x: SPHINX.x - 27, z: SPHINX.z, y: null, hint: "Between the paws of the one who asks." },
  { id: "oasis", x: OASIS.x + 9, z: OASIS.z - 11, y: null, hint: "In the shade by the water, where the palms drink." },
  { id: "falls", x: POOL.x + 2, z: POOL.z - POOL.r - 7, y: null, hint: "Where the thunder falls into the pool." },
  { id: "mesa", x: MESA.x + 24, z: MESA.z - 12, y: null, hint: "Up where the river starts." },
  { id: "watchers", x: AHU.x + 34, z: AHU.z - 6, y: null, hint: "Behind the platform where the stone heads stand." },
  { id: "arch", x: TRAILHEAD.x, z: TRAILHEAD.z, y: TRAILHEAD.y + 11.35, hint: "On top of the gate you walked in through." },
];
export function scarabY(s: (typeof SCARABS)[number]) {
  return s.y ?? groundAt(s.x, s.z) + 0.5;
}

/** The Pyramid Dash: from the start stone on the Sphinx's terrace to the capstone. */
export const DASH = { x: SPHINX.x - 34, z: SPHINX.z + 20, r: 3.2, limit: 240 } as const;
/** On the capstone, for the Dash's finish and the capstone pay. */
export function onCapstone(x: number, y: number, z: number) {
  return y > PYRAMID.y + PYRAMID.height - 7 && Math.abs(x - PYRAMID.x) < 6 && Math.abs(z - PYRAMID.z) < 6;
}

// ---- Rewards ---------------------------------------------------------------------

/** Coins for each find, once per UTC day on a device, through the city jar. */
export const PAY = {
  braziers: 40,
  sarcophagus: 30,
  riddle: 15,
  capstone: 20,
  watchers: 15,
  walk: WALK.pay,
  dash: 15,
  scarabs: 30,
  dailyCap: 200,
} as const;
/** Each golden scarab found pays this once (inside the daily cap); all nine pay `PAY.scarabs`. */
export const SCARAB_PAY = 5;
export type PayKind = Exclude<keyof typeof PAY, "dailyCap">;

/**
 * The brazier puzzle as a pure step: given what is lit so far and the
 * brazier just lit, the new state. A wrong one puts them all out.
 */
export function lightBrazier(lit: Sign[], sign: Sign): { lit: Sign[]; result: "ok" | "wrong" | "solved" | "already" } {
  if (lit.includes(sign)) return { lit, result: "already" };
  const next = ORDER[lit.length];
  if (sign !== next) return { lit: [], result: "wrong" };
  const out = [...lit, sign];
  return { lit: out, result: out.length === ORDER.length ? "solved" : "ok" };
}

/** Spawn points for `?spawn=`. */
export const SPAWNS = {
  wilds: { x: TRAILHEAD.x - 6, z: TRAILHEAD.z, yaw: -Math.PI / 2 },
  wildsbridge: { x: 200, z: BRIDGE.z, yaw: -Math.PI / 2 },
  pyramid: { x: PYRAMID.x - PYRAMID.half - 34, z: PYRAMID.z + 10, yaw: -Math.PI / 2 },
  sphinx: { x: SPHINX.x - 30, z: SPHINX.z + 6, yaw: -Math.PI / 2 },
  tomb: { x: PYRAMID.x - 30, z: PYRAMID.z + 12, yaw: -Math.PI / 2 },
  watchers: { x: AHU.x, z: AHU.z + 30, yaw: 0 },
  quarry: { x: 657, z: -297, yaw: Math.PI / 2 + 0.4 },
  falls: { x: POOL.x - 40, z: POOL.z + 18, yaw: -Math.PI / 2 - 0.3 },
  statue: { x: STATUE.x + 12, z: STATUE.z + 6, yaw: Math.PI / 2 },
  oasis: { x: OASIS.x - 30, z: OASIS.z + 4, yaw: -Math.PI / 2 },
  colosseum: { x: COL.x - ARENA.a - OUTER - 8, z: COL.z, yaw: -Math.PI / 2 },
  chariot: { x: COL.x - 17.5, z: COL.z - 7.2, yaw: -Math.PI / 2 },
} as const;
export type WildsSpawn = keyof typeof SPAWNS;
