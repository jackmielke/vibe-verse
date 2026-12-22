/**
 * Gravity Isles: every number. Three floating islands, three rules.
 *
 * - Stickyside: gravity pulls you toward the NEAREST surface. Walk up a wall,
 *   across a ceiling, round the edge of the island onto its underside. A
 *   bounce pad under something floating flings you up until that thing is
 *   nearer than the ground, and then you fall UP onto it.
 * - Flipside: gravity is plain up or down, and you choose. Flip on the
 *   ground, or once in the air, and fall to the other island.
 * - Floatside: no gravity at all. Drift, thrust, push off rocks, and bump
 *   into the cows.
 *
 * Coordinates are each isle's own; `at` is where the isle hangs in the sky.
 * Pure, so `src/test/gravity.test.ts` can walk all of it.
 */
import type { Field, Prim, V3 } from "./sdf";

export type IsleKey = "stick" | "flip" | "float";
export type GravityMode = "nearest" | "flip" | "zero";

export interface Pad {
  /** On the surface; the pad pushes along the surface's up. */
  c: V3;
  r: number;
  power: number;
}

export interface Isle {
  key: IsleKey;
  name: string;
  emoji: string;
  line: string;
  how: string;
  mode: GravityMode;
  /** Where the isle hangs in the shared sky. */
  at: V3;
  field: Field;
  /** Body centre at spawn, and the up you arrive with. */
  spawn: V3;
  spawnUp: V3;
  /** Facing at spawn, along the surface. */
  spawnFwd: V3;
  gems: V3[];
  pads: Pad[];
  /** The ring that sends you on to the next isle (its centre). */
  gate: { c: V3; up: V3 };
  /** Hold this far from the field (or out of these bounds) and you are lost. */
  lost: (p: V3, dist: number) => boolean;
  colors: { sky: string; horizon: string; fog: string; grass: string; rock: string; accent: string };
}

const box = (c: V3, h: V3, r = 0.5, paint?: string): Prim => ({ k: "box", c, h, r, paint });

// ---------------------------------------------------------------------------
// Stickyside
// ---------------------------------------------------------------------------

/** The wall house: you walk in the door, then up the walls and onto the ceiling. */
const HOUSE: Prim[] = [
  box([-14.3, 3, 14], [0.3, 3, 4.6], 0.15, "wall"),
  box([-5.7, 3, 14], [0.3, 3, 4.6], 0.15, "wall"),
  box([-10, 3, 9.7], [4.6, 3, 0.3], 0.15, "wall"),
  box([-13, 3, 18.3], [1.6, 3, 0.3], 0.15, "wall"),
  box([-7, 3, 18.3], [1.6, 3, 0.3], 0.15, "wall"),
  box([-10, 5, 18.3], [1.4, 1, 0.3], 0.15, "wall"),
  box([-10, 6.3, 14], [4.9, 0.3, 4.9], 0.15, "roof"),
];

const STICK: Isle = {
  key: "stick",
  name: "Stickyside",
  emoji: "🧲",
  line: "Gravity pulls you to whatever is closest. Walk up walls, over edges and upside down.",
  how: "Walk off any edge and you keep walking. Bounce pads fling you up until the thing above is closer than the ground, then you fall up onto it.",
  mode: "nearest",
  at: [0, 0, 0],
  field: {
    blend: 0.5,
    prims: [
      // The island itself, thick enough to walk round onto its underside.
      box([0, -3, 0], [26, 3, 26], 1.4, "island-both"),
      // The Cube Moon.
      box([14, 15, -8], [4, 4, 4], 0.7, "#ff8fc8"),
      // The Donut, standing on its edge: walk the loop inside it.
      { k: "torus", c: [-12, 7.2, -6], R: 6, r: 1.6, axis: "z", paint: "donut" },
      // The tower and the ball on top.
      { k: "cyl", c: [10, 6, 12], r: 2, h: 6, paint: "#8fd3ff" },
      { k: "ball", c: [10, 14.5, 12], r: 2.8, paint: "#ffd23f" },
      // The Marble, floating.
      { k: "ball", c: [-2, 16, -16], r: 3.5, paint: "marble" },
      ...HOUSE,
    ],
  },
  spawn: [4, 0.5, 20],
  spawnUp: [0, 1, 0],
  spawnFwd: [0, 0, -1],
  gems: [
    [0, -6.9, 0],        // under the island
    [14, 19.9, -8],      // on top of the Cube Moon
    [-12, 11.0, -6],     // the ceiling of the Donut's loop
    [-10, 5.4, 14],      // the house's ceiling
    [10, 17.9, 12],      // on top of the tower's ball
    [-2, 20.1, -16],     // the far side of the Marble
  ],
  pads: [
    { c: [14, 0, -8], r: 1.4, power: 17 },
    { c: [-2, 0, -16], r: 1.4, power: 17 },
  ],
  gate: { c: [20, 1.9, 20], up: [0, 1, 0] },
  lost: (_p, d) => d > 45,
  colors: { sky: "#7ec8ff", horizon: "#ffe3f3", fog: "#cfe4ff", grass: "#6fdc8c", rock: "#b08a6e", accent: "#ff5fae" },
};

// ---------------------------------------------------------------------------
// Flipside
// ---------------------------------------------------------------------------

const FLIP: Isle = {
  key: "flip",
  name: "Flipside",
  emoji: "🙃",
  line: "Two islands, one upside down over the other. Flip gravity and fall to the ceiling.",
  how: "Flip whenever you are standing, and once more in the air. Flip halfway down to land on the floating ledges.",
  mode: "flip",
  at: [260, 30, -140],
  field: {
    blend: 0.3,
    prims: [
      // The floor island and the ceiling island, 18 m apart.
      box([0, -3, 0], [22, 3, 18], 1, "island"),
      box([0, 21, 0], [22, 3, 18], 1, "island-down"),
      // Ledges in the middle of the gap.
      box([12, 9, 0], [3, 0.5, 3], 0.3, "#ffd23f"),
      box([-12, 9, -6], [3, 0.5, 3], 0.3, "#7fe0ff"),
      box([0, 9, 10], [2.5, 0.5, 2.5], 0.3, "#ff7aa8"),
      // The house on the floor and its upside-down twin on the ceiling.
      box([-14, 2, 10], [3, 2, 3], 0.3, "house"),
      box([14, 16, -10], [3, 2, 3], 0.3, "house-down"),
      // A pillar on each side, to stand on and flip from.
      box([6, 1.5, -12], [1, 1.5, 1], 0.3, "#f5f0e6"),
      box([-6, 16.5, 12], [1, 1.5, 1], 0.3, "#f5f0e6"),
    ],
  },
  spawn: [2, 0.5, 3],
  spawnUp: [0, 1, 0],
  spawnFwd: [0, 0, -1],
  gems: [
    [-18, 17.4, -14],    // the ceiling's far corner
    [18, 0.6, 14],       // the floor's far corner
    [12, 10.1, 0],       // on a ledge
    [-12, 7.9, -6],      // under a ledge
    [0, 10.1, 10],       // on the little ledge
    [0, 9, -12],         // in mid air: flip and fall through it
  ],
  pads: [],
  gate: { c: [-19, 1.9, 0], up: [0, 1, 0] },
  lost: (p) => p[1] < -45 || p[1] > 63 || Math.abs(p[0]) > 70 || Math.abs(p[2]) > 70,
  colors: { sky: "#ff9a6b", horizon: "#ffd8a8", fog: "#ffcfae", grass: "#9be36d", rock: "#8a6a8f", accent: "#ffd23f" },
};

// ---------------------------------------------------------------------------
// Floatside
// ---------------------------------------------------------------------------

const FLOAT: Isle = {
  key: "float",
  name: "Floatside",
  emoji: "🪐",
  line: "No gravity at all. Drift between the rocks, push off, and boop the floating cows.",
  how: "Thrust where the camera looks. Touch a rock and jump to push off it. Nothing stops you but your own brakes.",
  mode: "zero",
  at: [-240, 50, -200],
  field: {
    blend: 0.4,
    prims: [
      { k: "ball", c: [0, 0, 0], r: 6, paint: "moon" },
      { k: "ball", c: [18, 6, -10], r: 4, paint: "rock" },
      { k: "ball", c: [-16, -4, 8], r: 5, paint: "rock" },
      { k: "ball", c: [4, 14, 16], r: 3, paint: "rock" },
      { k: "ball", c: [-6, 12, -18], r: 3.5, paint: "rock" },
      box([22, -8, 14], [5, 1.2, 5], 0.6, "station"),
      { k: "torus", c: [0, 0, -30], R: 4.5, r: 0.6, axis: "z", paint: "ring" },
      { k: "torus", c: [30, 10, 0], R: 4, r: 0.6, axis: "x", paint: "ring" },
      { k: "torus", c: [-28, 6, -6], R: 4, r: 0.6, axis: "x", paint: "ring" },
    ],
  },
  spawn: [0, 6.6, 7],
  spawnUp: [0, 1, 0],
  spawnFwd: [0, 0, -1],
  gems: [
    [0, 0, -30],         // through the first ring
    [30, 10, 0],         // through the east ring
    [-28, 6, -6],        // through the west ring
    [22, -6.2, 14],      // on the deck of the old station
    [6, -20, 4],         // deep below
    [-10, 22, 10],       // high above
  ],
  pads: [],
  gate: { c: [8, 4, 12], up: [0, 1, 0] },
  // Nobody is lost in space: the engine just pulls you home past 90 m.
  lost: () => false,
  colors: { sky: "#1b1446", horizon: "#6a3bb5", fog: "#2a1f5e", grass: "#c7b6ff", rock: "#5d5a7a", accent: "#7cf2ff" },
};

export const ISLES: Record<IsleKey, Isle> = { stick: STICK, flip: FLIP, float: FLOAT };
export const ISLE_ORDER: IsleKey[] = ["stick", "flip", "float"];
export const nextIsle = (k: IsleKey): IsleKey => ISLE_ORDER[(ISLE_ORDER.indexOf(k) + 1) % ISLE_ORDER.length];

/** How close a body's centre must come to a gem, or a gate, to take it. */
export const GEM_REACH = 1.4;
export const GATE_REACH = 1.6;
/** Past this distance from its centre, Floatside pulls you home. */
export const FLOAT_HOME = 90;

export const TOTAL_GEMS = ISLE_ORDER.reduce((n, k) => n + ISLES[k].gems.length, 0);
