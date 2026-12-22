/**
 * VIBEY PINBALL: the table, as numbers.
 *
 * Pure data, no drawing and no DOM, so the physics, the rules, the renderer
 * and the tests all read the same table. Units are table units: the playfield
 * is `W` wide and `H` long, y grows toward the player (down the glass), and
 * one unit is about a millimetre on a real cabinet (the ball is 22 across).
 *
 * The shape is a classic wide-body single-level table: a round top with four
 * rollover lanes (V I B E), three pop bumpers, a standup target on each side,
 * Vibey himself in the middle as the third target, his charge meter (the
 * bonus ladder) down his belly, slingshots, in and outlanes with a kickback
 * on each outlane, two flippers and a shooter lane on the right.
 */

export const W = 560;
export const H = 1000;
export const BALL_R = 11;
/** The playfield's middle, left of the shooter lane. */
export const CX = 262;

export interface Vec { x: number; y: number }
export const v = (x: number, y: number): Vec => ({ x, y });

export type WallKind = "wall" | "rubber" | "sling" | "target" | "gate";

export interface Wall {
  a: Vec;
  b: Vec;
  /** Half thickness: the wall is a capsule around a-b. */
  r: number;
  /** Bounce, 0 to 1. */
  e: number;
  kind: WallKind;
  /** Which sling or target this is. */
  id?: string;
  /** Collide only with a ball moving +y (down), for the shooter gate. */
  oneWayDown?: boolean;
}

export interface Post {
  c: Vec;
  r: number;
  e: number;
  /** Bumpers kick, Vibey reacts, the dunk bullseye drops him in the tank, posts just bounce. */
  kind: "bumper" | "vibey" | "dunk" | "post";
  id: string;
}

export interface Rollover {
  c: Vec;
  r: number;
  id: string;
}

export interface FlipperDef {
  side: "L" | "R";
  pivot: Vec;
  len: number;
  /** Radius at the pivot and at the tip. */
  r0: number;
  r1: number;
  /** Angles in radians from the flipper's own "pointing inward" axis; +down. */
  rest: number;
  up: number;
}

const walls: Wall[] = [];
const wall = (ax: number, ay: number, bx: number, by: number, kind: WallKind = "wall", extra: Partial<Wall> = {}) => {
  walls.push({ a: v(ax, ay), b: v(bx, by), r: kind === "wall" ? 4 : 5, e: kind === "rubber" ? 0.7 : 0.45, kind, ...extra });
};
const chain = (pts: [number, number][], kind: WallKind = "wall", extra: Partial<Wall> = {}) => {
  for (let i = 0; i + 1 < pts.length; i++) wall(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], kind, extra);
};

// ---- The round top: an arc from the left wall to the right side wall ------
export const ARC = { cx: 280, cy: 280, r: 262 };
{
  const pts: [number, number][] = [];
  const N = 36;
  for (let i = 0; i <= N; i++) {
    const t = Math.PI + (Math.PI * i) / N; // left (pi) over the top to right (2pi)
    pts.push([ARC.cx + ARC.r * Math.cos(t), ARC.cy + ARC.r * Math.sin(t)]);
  }
  chain(pts);
}
const LEFT_X = ARC.cx - ARC.r; // 18
const RIGHT_X = ARC.cx + ARC.r; // 542

// ---- Outer walls ------------------------------------------------------------
wall(LEFT_X, 280, LEFT_X, 1010);
wall(RIGHT_X, 280, RIGHT_X, 1010);

// ---- The shooter lane: the inner wall, the gate and the stop -----------------
export const LANE_X = 505;
export const SHOOTER = { x: (LANE_X + RIGHT_X) / 2, y: 962, top: 330 };
wall(LANE_X, SHOOTER.top, LANE_X, 1010);
// Lets a launched ball out the top and stops a falling one dropping back in.
wall(LANE_X - 2, 304, RIGHT_X, 268, "gate", { oneWayDown: true, r: 3, e: 0.3 });
wall(LANE_X, 975, RIGHT_X, 975); // the plunger tip's floor

// ---- Top lanes: V I B E ------------------------------------------------------
export const LANE_POSTS = [132, 197, 262, 327, 392];
export const LANE_Y = { top: 96, bottom: 158 };
for (const x of LANE_POSTS) wall(x, LANE_Y.top, x, LANE_Y.bottom, "wall", { r: 5, e: 0.4 });
export const LANES: Rollover[] = ["V", "I", "B", "E"].map((id, i) => ({
  c: v((LANE_POSTS[i] + LANE_POSTS[i + 1]) / 2, 128),
  r: 16,
  id,
}));

// ---- Pop bumpers, Vibey and posts ---------------------------------------------
export const BUMPERS: Post[] = [
  { c: v(CX - 72, 262), r: 29, e: 0.5, kind: "bumper", id: "b1" },
  { c: v(CX + 72, 262), r: 29, e: 0.5, kind: "bumper", id: "b2" },
  { c: v(CX, 348), r: 29, e: 0.5, kind: "bumper", id: "b3" },
];
export const VIBEY: Post = { c: v(CX, 540), r: 30, e: 0.55, kind: "vibey", id: "vibey" };
/**
 * The dunk tank (Kai's idea, Dec 21 2026: "a Vibe Pinball machine that's
 * actually a dunk machine"). Vibey sits on a seat over a tank of water; hit
 * the bullseye up on the left and the seat drops him in.
 */
export const DUNK: Post = { c: v(112, 372), r: 15, e: 0.45, kind: "dunk", id: "dunk" };
/** The tank under Vibey's head: glass walls, water line, floor. */
export const TANK = { x0: CX - 56, x1: CX + 56, top: 562, water: 586, floor: 609 };
/**
 * The Vortex: a flat spinning disc set into the playfield under the bumpers,
 * after the spinning disc on the 1970s table this one is inspired by. A ball
 * rolling over it is dragged round with it and flung off somewhere new.
 */
export const DISC = { c: v(CX, 432), r: 30, spin: 7 };

export const POSTS: Post[] = [
  ...BUMPERS,
  VIBEY,
  DUNK,
  // Rubber posts that keep the lower playfield lively.
  { c: v(64, 420), r: 8, e: 0.6, kind: "post", id: "p1" },
  { c: v(460, 420), r: 8, e: 0.6, kind: "post", id: "p2" },
];

// ---- Side guides with the standup targets ----------------------------------
// The left and right "bolt" targets sit on angled guides halfway down.
export const TARGETS = [
  { id: "t1", a: v(LEFT_X + 6, 470), b: v(LEFT_X + 30, 540) },
  { id: "t2", a: v(LANE_X - 6, 470), b: v(LANE_X - 30, 540) },
];
for (const t of TARGETS) walls.push({ a: t.a, b: t.b, r: 5, e: 0.35, kind: "target", id: t.id });

// Side rollovers (advance the charge), just below the targets.
export const SIDE_ROLLS: Rollover[] = [
  { c: v(44, 640), r: 14, id: "sl" },
  { c: v(480, 640), r: 14, id: "sr" },
];

// ---- Lower playfield: in/outlanes, slings, flippers ---------------------------
const OUT_L = 62;
const OUT_R = 2 * CX - OUT_L; // 462
export const FLIP_L: FlipperDef = { side: "L", pivot: v(CX - 92, 898), len: 74, r0: 11, r1: 6, rest: 0.52, up: -0.5 };
export const FLIP_R: FlipperDef = { side: "R", pivot: v(CX + 92, 898), len: 74, r0: 11, r1: 6, rest: 0.52, up: -0.5 };

// Inlane guides: the separator post down to the flipper pivot.
wall(OUT_L, 760, OUT_L, 962);
wall(OUT_R, 760, OUT_R, 962);
wall(OUT_L, 846, FLIP_L.pivot.x - 4, FLIP_L.pivot.y - 6);
wall(OUT_R, 846, FLIP_R.pivot.x + 4, FLIP_R.pivot.y - 6);
// Outlane floors run down to the drain; the outer walls are already there.

// Slingshots: the face toward the middle kicks.
export const SLINGS = [
  { id: "sL", a: v(102, 728), b: v(152, 838), back: [v(102, 728), v(102, 812), v(152, 838)] },
  { id: "sR", a: v(2 * CX - 102, 728), b: v(2 * CX - 152, 838), back: [v(2 * CX - 102, 728), v(2 * CX - 102, 812), v(2 * CX - 152, 838)] },
];
for (const s of SLINGS) {
  walls.push({ a: s.a, b: s.b, r: 5, e: 0.5, kind: "sling", id: s.id });
  chain([[s.back[0].x, s.back[0].y], [s.back[1].x, s.back[1].y], [s.back[2].x, s.back[2].y]], "rubber");
}


/** Kickbacks sit at the bottom of each outlane. */
export const KICKBACKS = [
  { id: "kL", x0: LEFT_X, x1: OUT_L, y: 930 },
  { id: "kR", x0: OUT_R, x1: LANE_X, y: 930 },
];

/** A ball past this line is gone (unless it is in the shooter lane). */
export const DRAIN_Y = H + 20;

export const WALLS: readonly Wall[] = walls;

/** The bonus ladder ("charge meter") lamp positions down Vibey's belly. */
export const LADDER = Array.from({ length: 10 }, (_, i) => v(CX, 800 - i * 20));

export const inShooterLane = (p: Vec) => p.x > LANE_X && p.y > SHOOTER.top - 40;
