/**
 * Vibe City Chinatown: every number, and nothing that draws.
 *
 * World metres. Chinatown is two district blocks north-west of the plaza,
 * (2, 3) and (3, 3), and the street between them (x = -60), which is its main
 * lantern street, after San Francisco's Grant Avenue. The dragon gate stands
 * over that street at its south end, facing the parade street (z = -20), the
 * way San Francisco's gate faces Bush Street.
 *
 * West block: a row of shophouses on the avenue, a narrow alley behind them
 * (after Ross Alley) with the fortune cookie factory, and a back row.
 * East block: a pagoda corner, the dim sum hall (walk in), a gift shop, a
 * tall painted-balcony building, and a little square with xiangqi tables,
 * benches and the dragon's drum.
 */

export const CHINATOWN_RESERVE = [
  { gx: 2, gz: 3, ground: "pave" as const, trees: false },
  { gx: 3, gz: 3, ground: "pave" as const, trees: false },
];

/** Block centres. `cell(g) = (g - 4) * 40`. */
export const WEST = { x: -80, z: -40 } as const;
export const EAST = { x: -40, z: -40 } as const;
/** The avenue: its centreline, and the stretch Chinatown owns. Road is 12 m wide. */
export const AVE = { x: -60, half: 6, z0: -27, z1: -55 } as const;
/** Sidewalk top. */
export const WALK_Y = 0.15;

export type Front = "e" | "w" | "n" | "s";

export interface House {
  id: string;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** Roof height. */
  h: number;
  /** Faces that get a painted shophouse front; the rest are plain walls. */
  fronts: Front[];
  /** Wall colour. */
  wall: string;
  /** Balcony and trim colour. */
  trim: string;
  /** Shop sign on the main front: Chinese and English. */
  sign?: { zh: string; en: string };
  /** A pagoda tower on the roof (the two corners by the gate). */
  pagoda?: boolean;
  /** The dim sum hall: open at street level, walk in. */
  hall?: boolean;
}

/**
 * The shophouses. Faces stay 11.5 m inside a block's centre so the sidewalk
 * loop (12.8 m) and its walkers stay clear.
 */
export const HOUSES: House[] = [
  // West block, on the avenue (fronts face east, x = -68.5).
  { id: "w-pagoda", x0: -77, x1: -68.5, z0: -34.5, z1: -29.5, h: 12, fronts: ["e", "s"], wall: "#f1e6cf", trim: "#2f7d5b", sign: { zh: "龍門", en: "DRAGON GATE TRADING" }, pagoda: true },
  { id: "w-tea", x0: -77, x1: -68.5, z0: -40, z1: -34.5, h: 9.5, fronts: ["e"], wall: "#e9c9a8", trim: "#b8322a", sign: { zh: "茶", en: "SILK ROAD TEA" } },
  { id: "w-herbs", x0: -77, x1: -68.5, z0: -45.75, z1: -40, h: 11, fronts: ["e"], wall: "#cfe0d2", trim: "#c9a03a", sign: { zh: "藥材", en: "HERBS & GINSENG" } },
  { id: "w-kites", x0: -77, x1: -68.5, z0: -51.5, z1: -45.75, h: 10, fronts: ["e", "n"], wall: "#f3d77d", trim: "#3a6fa8", sign: { zh: "風箏", en: "KITES & LANTERNS" } },
  // West block, back row (fronts on the alley face east, x = -81).
  { id: "w-back1", x0: -91.5, x1: -81, z0: -37, z1: -28.5, h: 10, fronts: ["e", "s", "w"], wall: "#e8dccb", trim: "#7a3b2e", sign: { zh: "麵", en: "NOODLE HOUSE" } },
  { id: "w-cookies", x0: -91.5, x1: -81, z0: -44, z1: -37, h: 8, fronts: ["e", "w"], wall: "#f6efe0", trim: "#b8322a", sign: { zh: "幸運餅", en: "FORTUNE COOKIES" } },
  { id: "w-back3", x0: -91.5, x1: -81, z0: -51.5, z1: -44, h: 12.5, fronts: ["e", "n", "w"], wall: "#d6c3a6", trim: "#2f7d5b" },
  // East block, on the avenue (fronts face west, x = -51.5).
  { id: "e-pagoda", x0: -51.5, x1: -42.5, z0: -34.25, z1: -29.5, h: 11.5, fronts: ["w", "s"], wall: "#f4e9d4", trim: "#b8322a", sign: { zh: "餅家", en: "GOLDEN BAKERY" }, pagoda: true },
  { id: "e-hall", x0: -51.5, x1: -42.5, z0: -45.75, z1: -34.25, h: 9, fronts: ["w"], wall: "#b8322a", trim: "#d9a83a", sign: { zh: "翠燈點心", en: "JADE LANTERN DIM SUM" }, hall: true },
  { id: "e-gifts", x0: -51.5, x1: -42.5, z0: -51.5, z1: -45.75, h: 10.5, fronts: ["w", "n"], wall: "#d9e6ee", trim: "#b8322a", sign: { zh: "玉器", en: "JADE & GIFTS" } },
  // East block, back: the painted-balcony building north of the square.
  { id: "e-balcony", x0: -42.5, x1: -28.5, z0: -51.5, z1: -38, h: 13.5, fronts: ["s", "n", "e"], wall: "#f0e4cc", trim: "#2f7d5b", sign: { zh: "會館", en: "FAMILY ASSOCIATION" } },
];

/** The little square: xiangqi tables, benches, a tree, the drum. */
export const SQUARE = { x0: -42.5, x1: -28.5, z0: -38, z1: -28.5 } as const;
export const XIANGQI = [{ x: -38.6, z: -33.8 }, { x: -33.4, z: -33.8 }] as const;
export const DRUM = { x: -31.4, z: -30.4 } as const;
export const SQUARE_TREE = { x: -36, z: -30.2 } as const;

/** The alley between the west block's rows (after Ross Alley). */
export const ALLEY = { x0: -81, x1: -77, z0: -51.5, z1: -28.5 } as const;
/** The fortune cookie factory's counter, on the alley. */
export const COOKIE_COUNTER = { x: -80.2, z: -40.5 } as const;

/** The dragon gate: three arches, the middle one over the road. */
export const GATE = {
  z: -27.4,
  /** Inner pillars stand at the kerb, outer ones on the sidewalk. */
  inner: 6.3,
  outer: 10.2,
  /** Bottom of the lintel over the road, and the main roof's ridge. */
  clear: 6.4,
  ridge: 10.6,
  sideClear: 4.4,
  sideRidge: 7.6,
} as const;
/** The two guardian lions, just outside the gate. */
export const LIONS = [{ x: AVE.x - 7.9, z: -26.2 }, { x: AVE.x + 7.9, z: -26.2 }] as const;

/** The dim sum hall, inside, local floor at WALK_Y. Open front on the avenue. */
export const HALL = {
  x0: -51.5,
  x1: -42.5,
  z0: -45.75,
  z1: -34.25,
  ceiling: 4.4,
  wall: 0.3,
  /** Door gap in the front (west) wall, along z. */
  door: { z0: -42.4, z1: -37.6 },
} as const;
/** Round tables in the hall. */
export const HALL_TABLES = [
  { x: -48.6, z: -43.4 },
  { x: -48.6, z: -36.6 },
  { x: -45.3, z: -40 },
] as const;
/** Auntie Mei's counter, against the back wall. */
export const HALL_COUNTER = { x: -43.6, z: -40, w: 0.9, d: 4.2 } as const;
/** Where you stand to order. */
export const ORDER_SPOT = { x: -44.9, z: -40 } as const;

/** How close you have to be to a spot to get its prompt. */
export const REACH = 2.0;

export function inHall(x: number, y: number, z: number): boolean {
  return y > -1 && y < HALL.ceiling && x > HALL.x0 && x < HALL.x1 && z > HALL.z0 && z < HALL.z1;
}

/** Anywhere in Chinatown, street included: music, lanterns, the dance. */
export function inChinatown(x: number, z: number, pad = 0): boolean {
  return x > WEST.x - 14 - pad && x < EAST.x + 14 + pad && z > -54 - pad && z < -26 + pad;
}

/** The lantern strings over the avenue and the alley: end points and sag. */
export interface LanternString {
  a: [number, number, number];
  b: [number, number, number];
  sag: number;
  count: number;
}
export function lanternStrings(lowDetail = false): LanternString[] {
  const out: LanternString[] = [];
  const ys = 7.4;
  const avenue = lowDetail ? [-33, -41, -49] : [-31.5, -35.8, -40.2, -44.5, -48.8, -53];
  for (const z of avenue) out.push({ a: [-68.4, ys, z], b: [-51.6, ys, z + 0.6], sag: 1.3, count: lowDetail ? 6 : 8 });
  // Zigzag down the alley.
  const alley = lowDetail ? [-33, -43] : [-31, -34.5, -38, -41.5, -45, -48.5];
  alley.forEach((z, i) => out.push({ a: [-80.9, 4.8, z], b: [-77.1, 4.8, z + (i % 2 ? -1.6 : 1.6)], sag: 0.5, count: 2 }));
  // Over the square, from the balcony building to the bakery.
  if (!lowDetail) {
    out.push({ a: [-41, 6.2, -38.1], b: [-41.2, 6.2, -34.3], sag: 0.4, count: 2 });
    out.push({ a: [-30, 7, -38.1], b: [-42.4, 6.4, -31], sag: 1.1, count: 5 });
  }
  return out;
}

/** A point on a sagging string, t in 0..1. */
export function stringPoint(s: LanternString, t: number): [number, number, number] {
  const x = s.a[0] + (s.b[0] - s.a[0]) * t;
  const z = s.a[2] + (s.b[2] - s.a[2]) * t;
  const y = s.a[1] + (s.b[1] - s.a[1]) * t - s.sag * 4 * t * (1 - t);
  return [x, y, z];
}

/* ------------------------------------------------------------------ */
/* The dragon dance                                                    */
/* ------------------------------------------------------------------ */

/**
 * The dance's loop: up the avenue's east lane, round, down the west lane,
 * round under the gate. Straight runs of `RUN` metres joined by half circles.
 */
export const DANCE = {
  east: AVE.x + 2.6,
  west: AVE.x - 2.6,
  south: -32.5,
  north: -51.5,
  /** Metres a second along the loop. */
  speed: 1.9,
  /** Segments behind the head, and their spacing along the loop. */
  segments: 11,
  spacing: 1.35,
  /** Wall-clock schedule: a dance every PERIOD seconds lasting LENGTH. */
  period: 600,
  length: 240,
} as const;
const R = (DANCE.east - DANCE.west) / 2;
const RUN = DANCE.south - DANCE.north;
export const LOOP_LENGTH = 2 * RUN + 2 * Math.PI * R;

/**
 * Where along the loop `s` metres is, and which way it points (a yaw, forward
 * is (sin yaw, cos yaw), the city's model convention). Pure.
 */
export function loopAt(s: number): { x: number; z: number; yaw: number } {
  const L = LOOP_LENGTH;
  let u = ((s % L) + L) % L;
  if (u < RUN) return { x: DANCE.east, z: DANCE.south - u, yaw: Math.PI };
  u -= RUN;
  const arc = Math.PI * R;
  if (u < arc) {
    const a = u / R; // 0..PI, round the north end, east to west
    const x = AVE.x + Math.cos(a) * R;
    const z = DANCE.north - Math.sin(a) * R;
    return { x, z, yaw: Math.PI + a };
  }
  u -= arc;
  if (u < RUN) return { x: DANCE.west, z: DANCE.north + u, yaw: 0 };
  u -= RUN;
  const a = u / R; // round the south end, west to east
  const x = AVE.x - Math.cos(a) * R;
  const z = DANCE.south + Math.sin(a) * R;
  return { x, z, yaw: a };
}

/** Seconds into the current wall-clock dance, or -1 between dances. */
export function danceClock(nowMs: number): number {
  const t = (nowMs / 1000) % DANCE.period;
  return t < DANCE.length ? t : -1;
}

/** Seconds until the next wall-clock dance starts (0 while one is on). */
export function untilDance(nowMs: number): number {
  const t = (nowMs / 1000) % DANCE.period;
  return t < DANCE.length ? 0 : DANCE.period - t;
}

/**
 * The dragon's pose at `t` seconds into a dance: where each pole is on the
 * ground (head first) and how high it holds its piece. The body rolls in a
 * wave that runs from head to tail; the head bobs after the pearl.
 */
export function dragonPose(t: number, flourish = 0): Array<{ x: number; z: number; y: number; yaw: number }> {
  const out: Array<{ x: number; z: number; y: number; yaw: number }> = [];
  const head = t * DANCE.speed;
  for (let i = 0; i <= DANCE.segments; i++) {
    const s = head - i * DANCE.spacing;
    const p = loopAt(s);
    // A small weave either side of the lane.
    const w = Math.sin(s * 0.55 + t * 0.4) * 0.55;
    const x = p.x + Math.cos(p.yaw) * w;
    const z = p.z - Math.sin(p.yaw) * w;
    const wave = Math.sin(t * 3.1 - i * 0.62);
    const y = 2.15 + wave * (0.55 + flourish * 0.6) + (i === 0 ? 0.35 + flourish * 0.7 : 0);
    out.push({ x, z, y, yaw: p.yaw });
  }
  return out;
}

/** Where the cars on the avenue must wait while the dragon dances. */
export const DANCE_ZONE = { x: AVE.x, z: (DANCE.south + DANCE.north) / 2, hx: 6, hz: 12.8 } as const;
// hz stops short of the cross streets' lanes (z = -57 and -23), so only the avenue waits.
