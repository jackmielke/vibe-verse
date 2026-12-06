/**
 * Where everything in the deep is, as pure functions.
 *
 * No three.js, no DOM: the physics, the camera, the submarine and the tests
 * all read the floor from here, and the meshes are built from the same
 * numbers. Two profiles that merely resemble each other is how a diver ends
 * up hovering a metre above visible rock, or inside it.
 *
 * The map, south-east of the city, off the carrier's starboard side:
 *
 *  - **Atlantis** sits in a crater a hundred and thirty metres across the
 *    rim, sunk into the shelf. Plato's plan, drowned: rings of land and rings
 *    of water (here, rivers of light) round a central hill with the Great
 *    Temple on it. The shelf is about twenty-four metres down; the outer
 *    terrace is at fifty-eight, the canals at nearly seventy.
 *  - **Barnacle Bottom**, a cartoon town on the open shelf west of the
 *    carrier, with the Bubble Dome: a glass dome full of air you walk around
 *    in.
 *  - **The Sub Pen**, a floating dock at the crater's rim beside the carrier,
 *    where the Vibe Nautilus waits.
 */
import { bedHeight } from "@/city/ocean";

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---- Atlantis --------------------------------------------------------------

export const ATLANTIS = {
  x: 360,
  z: 700,
  /** Where the crater meets the shelf. Inside this the floor is ours. */
  rim: 130,
  /** Bottom of the cliff: the outer terrace starts here. */
  cliffFoot: 110,
  /** Outer terrace, where the houses and the towers stand. */
  terrace: -58,
  /** The two canals: centre radius, half width, floor. */
  canals: [
    { r: 74, w: 7.5, floor: -68 },
    { r: 38, w: 6, floor: -66 },
  ],
  /** The inner ring between the canals. */
  ring: -60,
  /** The acropolis plateau the Great Temple stands on. */
  hill: -50,
  hillR: 18,
  /** Bearing (radians, atan2(dx, dz) convention) of the Grand Gate: toward the carrier. */
  gate: -Math.PI / 2,
} as const;

/** Distance from Atlantis' centre. */
export function atlantisDist(x: number, z: number) {
  return Math.hypot(x - ATLANTIS.x, z - ATLANTIS.z);
}

/** Inside the crater's footprint at all. */
export function inAtlantis(x: number, z: number) {
  return atlantisDist(x, z) < ATLANTIS.rim;
}

/** Low, broad undulation so the terraces are not machined flat. */
function swell(x: number, z: number) {
  return Math.sin(x * 0.11 + z * 0.07) * 0.5 + Math.sin(x * 0.043 - z * 0.091 + 1.3) * 0.7;
}

/**
 * The crater floor ignoring the shelf: terraces, canals and the hill.
 * Exported for the mesh, which needs it without the rim blend.
 */
export function craterProfile(x: number, z: number) {
  const d = atlantisDist(x, z);
  let y = ATLANTIS.terrace + swell(x, z);
  // Inner ring: a little higher than the outer terrace, inside the first canal.
  y += (ATLANTIS.ring - ATLANTIS.terrace) * (1 - smooth(ATLANTIS.canals[0].r - 2, ATLANTIS.canals[0].r + 2, d));
  for (const c of ATLANTIS.canals) {
    const k = 1 - smooth(c.w * 0.55, c.w, Math.abs(d - c.r));
    y = y + (c.floor - y) * k;
  }
  // The acropolis.
  const hk = 1 - smooth(ATLANTIS.hillR, ATLANTIS.canals[1].r - ATLANTIS.canals[1].w, d);
  y = y + (ATLANTIS.hill - y) * hk;
  return y;
}

/** The crater's floor, blended into the shelf at the rim. Null outside. */
export function atlantisFloor(x: number, z: number): number | null {
  const d = atlantisDist(x, z);
  if (d >= ATLANTIS.rim) return null;
  const k = smooth(ATLANTIS.cliffFoot, ATLANTIS.rim, d);
  return craterProfile(x, z) * (1 - k) + bedHeight(x, z) * k;
}

/** A point on the ring at radius `r`, bearing `a`. */
export function atlantisAt(r: number, a: number): [number, number] {
  return [ATLANTIS.x + Math.sin(a) * r, ATLANTIS.z + Math.cos(a) * r];
}

// ---- Barnacle Bottom -------------------------------------------------------

export const TOWN = { x: 92, z: 700, r: 52 } as const;

export function inTown(x: number, z: number) {
  return Math.hypot(x - TOWN.x, z - TOWN.z) < TOWN.r;
}

// ---- Air pockets -----------------------------------------------------------

/**
 * A dome full of air. Inside it you walk; outside it you swim. The floor is
 * flat at `floor`, and the air is a hemisphere of radius `r` on it.
 */
export interface AirPocket {
  key: "bubble" | "temple";
  name: string;
  x: number;
  z: number;
  floor: number;
  r: number;
}

/** The Bubble Dome stands in Barnacle Bottom, a little north of the square. */
const BUBBLE_X = TOWN.x + 10;
const BUBBLE_Z = TOWN.z + 30;
export const AIR_POCKETS: AirPocket[] = [
  {
    key: "bubble",
    name: "the Bubble Dome",
    x: BUBBLE_X,
    z: BUBBLE_Z,
    floor: bedHeight(BUBBLE_X, BUBBLE_Z) + 0.6,
    r: 15,
  },
  {
    key: "temple",
    name: "the Hall of Air",
    x: ATLANTIS.x,
    z: ATLANTIS.z,
    // On top of the temple podium (see TEMPLE below).
    floor: ATLANTIS.hill + 3.6,
    r: 11,
  },
];

/** The air pocket a point is inside, or null. Feet a little below the floor still count. */
export function airPocketAt(x: number, y: number, z: number): AirPocket | null {
  for (const p of AIR_POCKETS) {
    const dx = x - p.x;
    const dz = z - p.z;
    const h = Math.hypot(dx, dz);
    if (h > p.r - 0.6) continue;
    const up = y - p.floor;
    if (up < -1.2) continue;
    // Hemisphere: the dome comes down toward the edge.
    if (up > Math.sqrt(Math.max(0, p.r * p.r - h * h)) - 0.4) continue;
    return p;
  }
  return null;
}

// ---- Solids ---------------------------------------------------------------

/**
 * The big masses a diver or the submarine cannot pass through, as vertical
 * cylinders: centre, radius, and the top. Small things (columns, lamps,
 * houses' trim) are left passable on purpose; a swimmer snagging on every
 * column of a colonnade is not a feature.
 */
export interface Solid {
  x: number;
  z: number;
  r: number;
  base: number;
  top: number;
}

/** The colossus of Poseidon on the inner ring, astride the gate's way, facing out. */
export const POSEIDON = { r: 56, plinthR: 4.6, plinthH: 4 } as const;

export const TEMPLE = { podium: 3.6, podiumR: 13, colR: 9.2, colH: 9, domeR: 8.2 } as const;

function buildSolids(): Solid[] {
  const out: Solid[] = [];
  // The temple podium (the floor of the Hall of Air is its top).
  out.push({ x: ATLANTIS.x, z: ATLANTIS.z, r: TEMPLE.podiumR, base: ATLANTIS.hill - 4, top: ATLANTIS.hill + TEMPLE.podium });
  // Poseidon's plinth.
  {
    const [x, z] = atlantisAt(POSEIDON.r, ATLANTIS.gate);
    out.push({ x, z, r: POSEIDON.plinthR, base: ATLANTIS.ring - 2, top: ATLANTIS.ring + POSEIDON.plinthH });
  }
  // Eight towers on the outer terrace.
  for (let i = 0; i < 8; i++) {
    const [x, z] = atlantisAt(98, (i / 8) * Math.PI * 2 + Math.PI / 8);
    out.push({ x, z, r: 4.2, base: ATLANTIS.terrace - 2, top: ATLANTIS.terrace + 30 });
  }
  return out;
}
export const SOLIDS: Solid[] = buildSolids();

// ---- The Sub Pen ----------------------------------------------------------

/** Floating dock on the crater's west rim, off the carrier's starboard bow. */
export const SUB_PEN = { x: 252, z: 600, yaw: Math.PI } as const;

// ---- One floor for everything ---------------------------------------------

/**
 * The highest thing under (x, z) at or below `y`: the crater, the solids'
 * tops, or null to let the caller use the ordinary seabed.
 */
export function deepFloorAt(x: number, z: number, y = Infinity): number | null {
  const f = atlantisFloor(x, z);
  let best = f;
  for (const s of SOLIDS) {
    if (s.top > y + 0.5) continue;
    if (Math.hypot(x - s.x, z - s.z) > s.r) continue;
    if (best === null || s.top > best) best = s.top;
  }
  if (best === null) return null;
  return Math.max(best, f ?? -Infinity);
}

/** The floor anywhere in the sea: the deep's if it has one, the bay's otherwise. */
export function seaFloorAt(x: number, z: number, y = Infinity) {
  return deepFloorAt(x, z, y) ?? bedHeight(x, z);
}

/**
 * Push a point out of every solid it is inside (horizontally), for a body of
 * radius `rad` whose feet are at `y`. Mutates and returns `p`.
 */
export function pushOutOfSolids<T extends { x: number; z: number }>(p: T, y: number, rad: number): T {
  for (const s of SOLIDS) {
    if (y > s.top - 0.2 || y < s.base) continue;
    const dx = p.x - s.x;
    const dz = p.z - s.z;
    const d = Math.hypot(dx, dz);
    const min = s.r + rad;
    if (d >= min || d < 1e-6) continue;
    p.x = s.x + (dx / d) * min;
    p.z = s.z + (dz / d) * min;
  }
  return p;
}

// ---- Arrivals ---------------------------------------------------------------

export interface Arrival {
  x: number;
  y: number;
  z: number;
  /** Camera yaw (the chase camera's convention: it looks along -(sin, cos)). */
  yaw: number;
}

/** Standing in the Bubble Dome, facing the door. */
export function domeArrival(key: AirPocket["key"] = "bubble"): Arrival {
  const p = AIR_POCKETS.find((a) => a.key === key)!;
  return { x: p.x, y: p.floor, z: p.z + (key === "bubble" ? 6 : 4), yaw: 0 };
}
