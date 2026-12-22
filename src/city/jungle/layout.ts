/**
 * The Glass Jungle, as numbers: a geodesic glass ball full of rainforest on a
 * floating rock over the north-west sea, a sky bridge to Vibe Airport, a
 * canopy walk that spirals up to a platform round the waterfall, and the
 * animals that live in it.
 *
 * Everything here is pure (no three.js), so the floors and walls can be
 * walked in node: `src/test/cityJungle.test.ts`. Coordinates are local to
 * CENTER, the middle of the jungle floor; +x faces the airport and the door.
 *
 *                 glass ball, R 64, centre 14 m over the floor
 *      oculus (the Rain Well) at the top, the falls drop through it
 *            canopy walk: a spiral ramp at r 30, 0 -> 14 m
 *      door ring on +x, balcony, then the Sky Bridge down to the airport
 */

/** The middle of the jungle floor, world space. */
export const CENTER: readonly [number, number, number] = [-360, 76, -460];

/** The glass: a ball of radius R whose centre is GLASS_Y over the floor. */
export const R = 64;
export const GLASS_Y = 14;
/** Where the glass meets the floor. */
export const GLASS_FOOT = Math.sqrt(R * R - GLASS_Y * GLASS_Y);
/** The island's walkable rim runs out past the glass to here. */
export const RIM = 70;
/** How far down the rock under it hangs. */
export const KEEL = 46;

/** The round door: a ring standing in the glass on +x. */
export const DOOR = { y: 8.6, r: 8.6, clear: 7.6 } as const;
export const DOOR_X = Math.sqrt(R * R - (DOOR.y - GLASS_Y) ** 2);
/** The Rain Well: the hole in the top of the glass the falls come through. */
export const OCULUS = { r: 9, y: GLASS_Y + Math.sqrt(R * R - 81) } as const;

/** The pool at the foot of the falls. */
export const POOL = { r: 13, depth: 0.7 } as const;
export const FALLS_R = 4.4;

/**
 * The Canopy Walk: a spiral ramp round the pool at radius WALK.r, from the
 * ground at angle a0 up to WALK.top at a1, then level to a2. Angles in
 * radians, counter-clockwise from +x seen from above (atan2(z, x)).
 */
export const WALK = {
  r: 30,
  half: 1.5,
  top: 14,
  a0: (25 * Math.PI) / 180,
  a1: (300 * Math.PI) / 180,
  a2: (340 * Math.PI) / 180,
} as const;
/** The plank bridge from the walk's top in to the Falls Platform. */
export const SPUR = { a: (322 * Math.PI) / 180, r0: 8.6, r1: WALK.r - WALK.half + 0.2, half: 1.2 } as const;
/** The Falls Platform: a ring round the waterfall at the walk's height. */
export const RING = { r0: 5.6, r1: 8.8 } as const;

/** The balcony outside the door, and the Sky Bridge down to Vibe Airport. */
export const BALCONY = { x0: DOOR_X - 3, x1: 76, half: 6.5 } as const;
/** Vibe Airport's deck (src/city/airport/layout.ts GY 42, ISLE.x0 -206). */
export const AIRPORT_Y = 42;
export const BRIDGE = {
  x0: BALCONY.x1,
  x1: -206 - CENTER[0] + 3,
  y0: 0,
  y1: AIRPORT_Y - CENTER[1],
  half: 1.6,
  sag: 1.5,
} as const;

export const RAIL = 0.5;
const BODY = 1.7;

export type V3 = [number, number, number];

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Angle in [0, 2pi). */
export const ang = (x: number, z: number) => {
  const a = Math.atan2(z, x);
  return a < 0 ? a + Math.PI * 2 : a;
};

/** Close to the door path (+x, from the pool's edge to the door). */
const pathFlat = (x: number, z: number) => {
  if (x < 14) return 0;
  // Wider by the door, where the balcony comes in through the ring.
  const w = 3.5 + smooth(44, 56, x) * 5;
  return 1 - smooth(w, w + 4, Math.abs(z));
};

/** The jungle floor's height, or null off the island. */
export function groundAt(x: number, z: number): number | null {
  const r = Math.hypot(x, z);
  if (r > RIM) return null;
  let h = 0.85 * Math.sin(x * 0.11 + 1.3) * Math.cos(z * 0.09 - 0.4) + 0.55 * Math.sin((x + z) * 0.07 + 0.6);
  // A berm against the glass hides where it meets the ground.
  h += smooth(48, GLASS_FOOT - 0.5, r) * 2.4 - smooth(GLASS_FOOT + 1, RIM, r) * 1.2;
  // The Canopy Walk's footprint and the door path are near level.
  h *= 1 - (1 - smooth(WALK.half + 0.5, WALK.half + 4, Math.abs(r - WALK.r))) * 0.85;
  h *= 1 - pathFlat(x, z);
  // The pool.
  const edge = smooth(POOL.r - 3, POOL.r + 1.5, r);
  return h * edge - POOL.depth * (1 - edge);
}

/** The walk's height at angle a, or null where there is no walk. */
export function walkHeight(a: number): number | null {
  if (a < WALK.a0 || a > WALK.a2) return null;
  if (a >= WALK.a1) return WALK.top;
  const t = (a - WALK.a0) / (WALK.a1 - WALK.a0);
  return WALK.top * t;
}

/** Every raised floor at (x, z): the walk, the spur, the falls ring, the balcony, the bridge. */
function decks(x: number, z: number, out: number[]): number[] {
  out.length = 0;
  const r = Math.hypot(x, z);
  if (Math.abs(r - WALK.r) <= WALK.half) {
    const h = walkHeight(ang(x, z));
    if (h !== null) out.push(h);
  }
  const s = spurLocal(x, z);
  if (s && s.along >= SPUR.r0 - 0.2 && s.along <= SPUR.r1 + 0.4 && Math.abs(s.side) <= SPUR.half) out.push(WALK.top);
  if (r >= RING.r0 && r <= RING.r1) out.push(WALK.top);
  if (x >= BALCONY.x0 && x <= BALCONY.x1 && Math.abs(z) <= BALCONY.half) out.push(0);
  const b = bridgeHeight(x);
  if (b !== null && Math.abs(z) <= BRIDGE.half) out.push(b);
  return out;
}
const scratch: number[] = [];

/** Along and across the spur, from the falls outward. */
export function spurLocal(x: number, z: number) {
  const c = Math.cos(SPUR.a), s = Math.sin(SPUR.a);
  return { along: x * c + z * s, side: -x * s + z * c };
}

/** The Sky Bridge's deck height at x, or null off its length. */
export function bridgeHeight(x: number): number | null {
  if (x < BRIDGE.x0 - 0.3 || x > BRIDGE.x1 + 0.3) return null;
  const t = clamp((x - BRIDGE.x0) / (BRIDGE.x1 - BRIDGE.x0), 0, 1);
  return BRIDGE.y0 + (BRIDGE.y1 - BRIDGE.y0) * t - BRIDGE.sag * Math.sin(Math.PI * t);
}

/**
 * The highest floor at or a little above refY. The ground and the bridge
 * accept a floor up to 2 m above you, because nothing else is there and a
 * slow frame up a slope must never drop you into the sea; the raised decks
 * only 1 m, so you can walk under them.
 */
export function supportLocal(x: number, z: number, refY: number): number | null {
  let best: number | null = null;
  const g = groundAt(x, z);
  if (g !== null && g <= refY + 2) best = g;
  for (const h of decks(x, z, scratch)) {
    const onBridge = x > BALCONY.x0;
    if (h <= refY + (onBridge ? 2.5 : 1) && (best === null || h > best)) best = h;
  }
  return best;
}

/** True where the glass is open: the door, and the Rain Well at the top. */
export function inHole(x: number, y: number, z: number): boolean {
  if (x > 0 && (Math.hypot(y - DOOR.y, z) < DOOR.r - 0.2 || (y < DOOR.y && Math.abs(z) < 5))) return true;
  if (y > OCULUS.y - 12 && Math.hypot(x, z) < OCULUS.r - 0.6) return true;
  return false;
}
/** Distance from the glass ball's centre. */
export const glassDist = (x: number, y: number, z: number) => Math.hypot(x, y - GLASS_Y, z);

/** True when a body with its feet at (x, y, z) is in a wall or a rail. */
export function blockedLocal(x: number, z: number, y: number): boolean {
  // The glass, at the knees, the chest and the head.
  for (const dy of [0.3, 1.0, BODY]) {
    const yy = y + dy;
    if (yy < 0) continue;
    if (Math.abs(glassDist(x, yy, z) - R) < 0.7 && !inHole(x, yy, z)) return true;
  }
  const r = Math.hypot(x, z);
  // The island's edge: a low kerb of rock and fern you cannot walk off.
  const onBalcony = x >= BALCONY.x0 - 0.5 && Math.abs(z) <= BALCONY.half;
  if (r > RIM - 0.7 && r < RIM + 2 && !onBalcony) {
    const g = groundAt(Math.min(r, RIM) * (x / r), Math.min(r, RIM) * (z / r)) ?? 0;
    if (y < g + 1.6 && y > g - 3) return true;
  }
  // The balcony's rails (open to the door and the bridge).
  if (x > BALCONY.x0 && x < BALCONY.x1 + 0.4 && Math.abs(z) > BALCONY.half && Math.abs(z) < BALCONY.half + RAIL && y > -0.6 && y < 1.2) return true;
  if (x > BALCONY.x1 && x < BALCONY.x1 + RAIL && Math.abs(z) > BRIDGE.half && Math.abs(z) < BALCONY.half + RAIL && y > -0.6 && y < 1.2) return true;
  // The bridge's rails.
  const b = bridgeHeight(x);
  if (b !== null && x > BRIDGE.x0 && Math.abs(z) > BRIDGE.half && Math.abs(z) < BRIDGE.half + RAIL && y > b - 0.6 && y < b + 1.2) return true;
  // The Canopy Walk: its deck from below, and its rails from on top.
  const a = ang(x, z);
  const wh = walkHeight(a);
  if (wh !== null) {
    const off = Math.abs(r - WALK.r);
    if (off <= WALK.half && y < wh - 0.4 && y + BODY > wh - 0.35) return true;
    const spurGap = a > WALK.a1 && Math.abs(a - SPUR.a) < (SPUR.half + 0.3) / WALK.r && r < WALK.r;
    if (off > WALK.half && off < WALK.half + RAIL && wh > 0.6 && y > wh - 0.6 && y < wh + 1.2 && !spurGap) return true;
  }
  // The open end of the walk's top, past a2.
  if (Math.abs(r - WALK.r) <= WALK.half + RAIL && a > WALK.a2 && a < WALK.a2 + 0.6 / WALK.r && y > WALK.top - 0.6 && y < WALK.top + 1.2) return true;
  // The spur's rails, and the falls ring's.
  const s = spurLocal(x, z);
  if (s.along > SPUR.r0 + 0.3 && s.along < SPUR.r1 && Math.abs(s.side) > SPUR.half && Math.abs(s.side) < SPUR.half + RAIL && y > WALK.top - 0.6 && y < WALK.top + 1.2) return true;
  if (y > WALK.top - 0.6 && y < WALK.top + 1.2) {
    const inSpur = s.along > 0 && Math.abs(s.side) <= SPUR.half;
    if (r > RING.r1 && r < RING.r1 + RAIL && !inSpur) return true;
    if (r < RING.r0 && r > RING.r0 - RAIL) return true;
  }
  return false;
}

/** Rising into the glass from inside, or into a deck from below. Feet y. */
export function ceilingLocal(x: number, z: number, prevY: number, y: number): number | null {
  const head = BODY + 0.1;
  const r = Math.hypot(x, z);
  if (r < R - 1) {
    const top = GLASS_Y + Math.sqrt(Math.max(0, (R - 0.8) ** 2 - r * r));
    if (prevY + head <= top && y + head > top && !inHole(x, top, z)) return top - head;
  }
  for (const h of decks(x, z, scratch)) {
    if (h > 0.2 && prevY + head <= h - 0.3 && y + head > h - 0.3) return h - 0.3 - head;
  }
  return null;
}

/** How far along a -> b the camera can see before it goes into the ground. */
export function sightLocal(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
  const n = 12;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const x = ax + (bx - ax) * t, y = ay + (by - ay) * t, z = az + (bz - az) * t;
    const g = groundAt(x, z);
    if (g !== null && y < g + 0.15 && y > g - KEEL) return Math.max(0, (i - 1) / n);
  }
  return 1;
}

/**
 * Keep a body on its own side of the glass. A walker is held by
 * `blockedLocal`, but a jetpack can cross the pane in one frame. If the
 * chest went from one side to the other since last frame, away from the
 * door and the Rain Well, it goes back. Returns the corrected feet, or null.
 */
export function glassGuard(prev: V3, now: V3): V3 | null {
  const cy = 0.9;
  const d0 = glassDist(prev[0], prev[1] + cy, prev[2]);
  const d1 = glassDist(now[0], now[1] + cy, now[2]);
  const inside0 = d0 < R, inside1 = d1 < R;
  if (inside0 === inside1) return null;
  if (now[1] + cy < -0.5 && prev[1] + cy < -0.5) return null;
  // Where it crossed.
  const t = clamp((d0 - R) / (d0 - d1 || 1e-6), 0, 1);
  const cx = prev[0] + (now[0] - prev[0]) * t;
  const cyy = prev[1] + cy + (now[1] - prev[1]) * t;
  const cz = prev[2] + (now[2] - prev[2]) * t;
  if (inHole(cx, cyy, cz) || cyy < 0) return null;
  const want = inside0 ? R - 0.9 : R + 0.9;
  const dx = now[0], dy = now[1] + cy - GLASS_Y, dz = now[2];
  const k = want / (Math.hypot(dx, dy, dz) || 1);
  return [dx * k, dy * k + GLASS_Y - cy, dz * k];
}

/* ------------------------------------------------------------------ */
/* Animals.                                                            */
/* ------------------------------------------------------------------ */

export type Species = "jaguar" | "macaw" | "toucan" | "monkey" | "sloth" | "morpho" | "frog" | "capybara";

export interface SpeciesInfo {
  id: Species;
  name: string;
  emoji: string;
  /** How close you have to be to count it. */
  reach: number;
  line: string;
}

export const SPECIES: readonly SpeciesInfo[] = [
  { id: "jaguar", name: "Mango the jaguar", emoji: "🐆", reach: 10, line: "She walks the Loop Path all day and has never once been in a hurry. Do not offer her a sandwich. She has opinions." },
  { id: "macaw", name: "Scarlet macaws", emoji: "🦜", reach: 20, line: "Four of them, loud, round and round under the glass. They think the Rain Well is the exit. It is, a bit." },
  { id: "toucan", name: "Professor the toucan", emoji: "🐦", reach: 7, line: "Lives on the rail of the Falls Platform and judges your footwear. The beak is mostly air, like a good argument." },
  { id: "monkey", name: "Spider monkeys", emoji: "🐒", reach: 14, line: "Three swing on the lianas by the big kapok. They have learned the airport's boarding announcements." },
  { id: "sloth", name: "Gerald the sloth", emoji: "🦥", reach: 9, line: "Hangs under the Canopy Walk. He started moving to the next branch in October." },
  { id: "morpho", name: "Blue morpho butterflies", emoji: "🦋", reach: 7, line: "Electric blue on top, dead-leaf brown underneath. They flash, vanish, and flash again somewhere else." },
  { id: "frog", name: "Glass frogs", emoji: "🐸", reach: 8, line: "Lime and see-through, on the lily pads in the pool. In a glass jungle, naturally." },
  { id: "capybara", name: "The capybaras", emoji: "🍊", reach: 9, line: "Three of them by the pool. One wears an orange. Nobody put it there. It is calm about it." },
];

/** Coins: each species once per device, and a bonus for all of them. */
export const PAY = { each: 5, all: 20 } as const;

/** Mango's walk: the Loop Path at r 45, a lap every LAP seconds. */
export const JAGUAR = { r: 45, lap: 190 } as const;
export function jaguarAt(sec: number): { x: number; z: number; yaw: number } {
  const a = (sec / JAGUAR.lap) * Math.PI * 2;
  const r = JAGUAR.r + Math.sin(a * 5) * 1.2;
  const x = Math.cos(a) * r, z = Math.sin(a) * r;
  // Facing along the way she walks (counter-clockwise).
  return { x, z, yaw: Math.atan2(-Math.cos(a), Math.sin(a)) };
}

/** The macaws' circuits under the glass. */
export function macawAt(i: number, sec: number): V3 {
  const r = [22, 36, 26, 41][i % 4];
  const a = sec * (0.32 - i * 0.03) * (i % 2 ? -1 : 1) + i * 1.7;
  return [Math.cos(a) * r, 18 + i * 2.5 + Math.sin(sec * 0.7 + i) * 2, Math.sin(a) * r];
}

/** The big trees: x, z, height, canopy radius. The monkeys hang off the first. */
export const KAPOKS: readonly [number, number, number, number][] = [
  [-18, 16, 34, 13],
  [40, -28, 28, 11],
  [-46, -20, 31, 12],
  [-12, -46, 26, 10],
  [18, 44, 27, 10],
  [-44, 22, 24, 9],
  [42, 22, 25, 9],
  [-38, 2, 22, 8],
  [12, -40, 23, 9],
  [-26, 42, 21, 8],
  [48, -8, 20, 7],
  [-22, -30, 19, 8],
  [18, -16, 18, 7],
]
/** Palms: x, z, height. */
export const PALMS: readonly [number, number, number][] = [
  [20, 8, 10], [18, -14, 12], [-20, -6, 11], [8, 22, 9], [-6, -22, 10],
  [52, 14, 12], [55, -12, 10], [38, 36, 11], [-36, 44, 12], [-56, 4, 10],
  [-34, -44, 11], [8, -55, 12], [30, -52, 10], [-22, 55, 11], [50, 30, 9],
];
/** The Capybara Beach on the pool's edge. */
export const CAPYS: readonly [number, number, number][] = [
  [-12.5, 9, 0.6], [-14.2, 5.5, 2.1], [-10.6, 12.2, -0.4],
];
/** Lily pads with frogs. */
export const PADS: readonly [number, number][] = [
  [6, 5], [-4, 7.5], [8, -5], [-7, -6], [2, -9],
];
/** Gerald hangs under the walk at this angle. */
export const SLOTH_A = (200 * Math.PI) / 180;
/** Professor sits on the falls ring rail at this angle. */
export const TOUCAN_A = (150 * Math.PI) / 180;
/** Where the morphos gather. */
export const MORPHO_SPOTS: readonly V3[] = [
  [26, 2, 4], [-30, 3, -18], [-6, 2.5, 34], [40, 2.5, -40], [-40, 2, 32],
];
export function morphoAt(i: number, sec: number): V3 {
  const s = MORPHO_SPOTS[i % MORPHO_SPOTS.length];
  const k = i * 2.39;
  return [
    s[0] + Math.sin(sec * 0.6 + k) * 4 + Math.sin(sec * 1.7 + k * 3) * 1.2,
    s[1] + Math.sin(sec * 1.1 + k * 1.3) * 1.3 + (i % 4) * 0.6,
    s[2] + Math.cos(sec * 0.5 + k * 0.7) * 4 + Math.cos(sec * 1.9 + k) * 1.2,
  ];
}
/** How far up the first kapok the monkeys' branches are. */
export const MONKEY_BRANCH = 0.55;
/** The monkeys hang on lianas from the first kapok's branches. */
export function monkeyAt(i: number, sec: number): { x: number; y: number; z: number; swing: number } {
  const [kx, kz, kh] = KAPOKS[0];
  const a = i * 2.1 + 0.4;
  const px = kx + Math.cos(a) * 8, pz = kz + Math.sin(a) * 8;
  const top = kh * MONKEY_BRANCH;
  const len = 7 + i * 1.5;
  const swing = Math.sin(sec * (1.2 - i * 0.15) + i) * 0.55;
  return { x: px + Math.sin(swing) * len * Math.cos(a), y: top - Math.cos(swing) * len, z: pz + Math.sin(swing) * len * Math.sin(a), swing };
}

/** Where to count each species from, at a given second. */
export function speciesSpots(sec: number): Record<Species, V3[]> {
  const j = jaguarAt(sec);
  const sloth: V3 = [Math.cos(SLOTH_A) * WALK.r, (walkHeight(SLOTH_A) ?? 8) - 1.6, Math.sin(SLOTH_A) * WALK.r];
  return {
    jaguar: [[j.x, 0.8, j.z]],
    macaw: [0, 1, 2, 3].map((i) => macawAt(i, sec)),
    toucan: [[Math.cos(TOUCAN_A) * RING.r1, WALK.top + 1.2, Math.sin(TOUCAN_A) * RING.r1]],
    monkey: [0, 1, 2].map((i) => {
      const m = monkeyAt(i, sec);
      return [m.x, m.y, m.z] as V3;
    }),
    sloth: [sloth],
    morpho: MORPHO_SPOTS.map((s) => [s[0], s[1] + 1, s[2]] as V3),
    frog: PADS.map(([x, z]) => [x, 0, z] as V3),
    capybara: CAPYS.map(([x, z]) => [x, (groundAt(x, z) ?? 0) + 0.5, z] as V3),
  };
}

/** The species close enough to count from feet p (local), birds a little further. */
export function inReach(p: V3, sec: number): Species[] {
  const spots = speciesSpots(sec);
  const out: Species[] = [];
  for (const s of SPECIES) {
    for (const q of spots[s.id]) {
      if (Math.hypot(q[0] - p[0], q[1] - (p[1] + 1), q[2] - p[2]) < s.reach) {
        out.push(s.id);
        break;
      }
    }
  }
  return out;
}

/** Places, for the title as you walk in. */
export type Zone = "bridge" | "balcony" | "jungle" | "walk" | "falls";
export const ZONE_NAMES: Record<Zone, { name: string; blurb: string }> = {
  bridge: { name: "The Sky Bridge", blurb: "Vibe Airport to the Glass Jungle, planks and rope over the sea" },
  balcony: { name: "The Glass Jungle", blurb: "A rainforest in a glass ball, floating. Somebody asked the Wizard nicely" },
  jungle: { name: "The Glass Jungle", blurb: "Eight kinds of animal live in here. Find them all for the Jungle Log" },
  walk: { name: "The Canopy Walk", blurb: "Up through the treetops to the falls" },
  falls: { name: "The Rain Well Falls", blurb: "One cloud lives in the top of the glass and never leaves" },
};

export function zoneAt(x: number, y: number, z: number): Zone | null {
  const r = Math.hypot(x, z);
  const b = bridgeHeight(x);
  if (b !== null && x > BRIDGE.x0 && Math.abs(z) < 6 && Math.abs(y - b) < 12) return "bridge";
  if (x >= BALCONY.x0 && x <= BALCONY.x1 && Math.abs(z) < BALCONY.half + 2 && y > -4 && y < 20) return "balcony";
  if (glassDist(x, y + 0.9, z) > R + 2 || y < -6) return null;
  if (y > WALK.top - 1.5 && r < RING.r1 + 3) return "falls";
  if (y > 2 && Math.abs(r - WALK.r) < WALK.half + 1) return "walk";
  return "jungle";
}

/** The save, per device: which species have been logged. */
export interface Save {
  seen: Species[];
  paidAll: boolean;
}
export function parseSave(raw: string | null): Save {
  try {
    const v = JSON.parse(raw ?? "null") as Partial<Save> | null;
    const ids = new Set(SPECIES.map((s) => s.id));
    const seen = Array.isArray(v?.seen) ? (v!.seen.filter((s) => ids.has(s as Species)) as Species[]) : [];
    return { seen: [...new Set(seen)], paidAll: v?.paidAll === true };
  } catch {
    return { seen: [], paidAll: false };
  }
}

/** Where `?spawn=` puts you: local feet, and a point to face. */
export const SPAWNS = {
  door: { pos: [BALCONY.x1 - 3, 0, 0] as V3, look: [0, 6, 0] as V3 },
  bridge: { pos: [BRIDGE.x1 - 5, bridgeHeight(BRIDGE.x1 - 5) ?? 0, 0] as V3, look: [0, 20, 0] as V3 },
  canopy: { pos: [Math.cos(WALK.a1 + 0.12) * WALK.r, WALK.top, Math.sin(WALK.a1 + 0.12) * WALK.r] as V3, look: [0, 12, 0] as V3 },
  pool: { pos: [-18, groundAt(-18, 2) ?? 0, 2] as V3, look: [0, 4, 0] as V3 },
} as const;
export type JungleSpawn = keyof typeof SPAWNS;
