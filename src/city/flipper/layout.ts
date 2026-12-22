/**
 * Flipper: ride a sea animal round Vibe City's waters. Every number lives
 * here, pure, so `src/test/cityFlipper.test.ts` can check them without three.
 *
 * The ride itself is Glowtide's (`src/glowtide/physics.ts`, `step`) run on
 * the city's own sea (`seaSurfaceAt`), with a guard that keeps the animal off
 * the sand, the islands and anything built in the water.
 */
import { waterDepthAt } from "../ocean";
import type { MountStats } from "@/glowtide/physics";

export type AnimalKey = "dolphin" | "orca" | "shark" | "swordfish" | "otter";

export interface Animal extends MountStats {
  key: AnimalKey;
  name: string;
  emoji: string;
  line: string;
  /** A colour for its card and its sparkle. */
  color: string;
  /** How long the body is, in metres, as it is drawn. */
  length: number;
  /** Fish beat their tails side to side; mammals up and down. */
  fish: boolean;
  /** Lifts the body so its back (and the rider) breaks the surface. */
  float: number;
}

/** In the order the picker shows them. Dolphin first: the mode is named for one. */
export const ANIMALS: Animal[] = [
  { key: "dolphin", name: "Dolphin", emoji: "🐬", line: "Quick, playful, flips for fun.", color: "#7fd8ff", cruise: 24, boost: 40, turn: 1.95, hop: 13.6, length: 5.6, fish: false, float: 0.05 },
  { key: "orca", name: "Orca", emoji: "🐋", line: "Heavy and unstoppable. The biggest breaches.", color: "#e9f4ff", cruise: 22, boost: 36, turn: 1.5, hop: 13, length: 8, fish: false, float: 0.4 },
  { key: "shark", name: "Great White", emoji: "🦈", line: "Sharp turns, a mean burst of speed.", color: "#b8c4cc", cruise: 23, boost: 41, turn: 2.1, hop: 11.5, length: 6.5, fish: true, float: 0.4 },
  { key: "swordfish", name: "Swordfish", emoji: "🗡️", line: "The fastest thing in the sea. Hard to steer.", color: "#6f8cff", cruise: 28, boost: 52, turn: 1.4, hop: 12.5, length: 5.5, fish: true, float: 0.45 },
  { key: "otter", name: "Sea Otter", emoji: "🦦", line: "Slow, bouncy, turns on a dime. Very cute.", color: "#d9a36a", cruise: 14, boost: 24, turn: 2.8, hop: 12, length: 3.8, fish: false, float: 0.5 },
];

export const animalOf = (k: string): Animal => ANIMALS.find((a) => a.key === k) ?? ANIMALS[0];

/**
 * The portal: on the south beach, in the shallows at the foot of the x = -100
 * street, facing out to sea (+z). Clear of Vibe FM (-240, 240), Vibe Hill
 * (to x -200) and the Wilds bridge (x 176).
 */
export const PORTAL_X = -100;
/** Water this deep is the portal's foot, as found down the beach by `portalSpot`. */
export const PORTAL_WADE = 0.25;
/** Step into this radius (metres, flat) and the picker opens. */
export const PORTAL_R = 2.6;
/** The portal ring's radius and the height of its centre over its foot. */
export const RING_R = 3.2;
export const RING_Y = 3.6;

/** The animal needs this much water under it, or it turns away. */
export const MIN_DEPTH = 2.2;
/** How far under the surface a held dive goes, capped by the bed. */
export const DIVE = 5.2;
/** Never further than this from the middle of the city. */
export const SEA_LIMIT = 1500;

/** The transformation: rise into the ring, swirl, then leap out to sea. */
export const T_RISE = 1.0;
export const T_SWIRL = 1.0;
export const T_LEAP = 1.3;
export const T_TOTAL = T_RISE + T_SWIRL + T_LEAP;

/** Where the beach reaches `PORTAL_WADE` deep, and where the leap lands. */
export function portalSpot(depthAt: (x: number, z: number) => number = waterDepthAt) {
  let z = 150;
  while (z < 400 && depthAt(PORTAL_X, z) < PORTAL_WADE) z += 0.5;
  let land = z + 22;
  while (land < 500 && depthAt(PORTAL_X, land) < MIN_DEPTH + 0.6) land += 1;
  return { x: PORTAL_X, z, landZ: land };
}

/**
 * Off the sand and the islands: is there water enough here for the animal?
 * `blocked` is anything built (piers, boats, hulls) at that height.
 */
export function swimmable(x: number, z: number, y: number, depthAt: (x: number, z: number) => number, blocked?: (x: number, z: number, y: number) => boolean) {
  if (Math.hypot(x, z) > SEA_LIMIT) return false;
  if (depthAt(x, z) < MIN_DEPTH) return false;
  return !blocked?.(x, z, y);
}

/**
 * Which way is open water: the downhill of the bed, sampled round a point,
 * as a heading (0 = +z). The animal turns toward it when it meets the shore.
 */
export function deeperHeading(x: number, z: number, h: number, depthAt: (x: number, z: number) => number) {
  let best = h + Math.PI;
  let bestD = -Infinity;
  for (let i = 0; i < 16; i++) {
    const a = h + Math.PI * 0.5 + (i / 16) * Math.PI;
    const d = depthAt(x + Math.sin(a) * 14, z + Math.cos(a) * 14);
    if (d > bestD) { bestD = d; best = a; }
  }
  if (Math.hypot(x, z) > SEA_LIMIT - 20) best = Math.atan2(-x, -z);
  return best;
}

/** Trick names for the toast. */
export function trickName(spins: number, flips: number): string | null {
  const word = (n: number) => (n === 1 ? "" : n === 2 ? "Double " : n === 3 ? "Triple " : `${n}x `);
  const parts: string[] = [];
  if (flips) parts.push(`${word(flips)}Flip`);
  if (spins) parts.push(`${word(spins)}${spins >= 2 ? "Spin" : "360"}`);
  return parts.length ? parts.join(" + ") : null;
}
