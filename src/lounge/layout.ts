/**
 * The Owner's Lounge in numbers, and the rules for walking it. Pure: no three,
 * no DOM. Metres, y up. +x is the back wall with the door, -x the glass and the
 * sea, -z the bar, +z the painting. scripts/lounge/build.py builds the same
 * room in Blender, whose axes are (x, -z, y).
 */
import { BODY, facing, makeNav, yawTo, type GuestSeat, type Shot, type Solid, type Spot } from "./nav";
export { BODY, facing, yawTo };

export const ROOM = { x0: -6, x1: 6, z0: -4.5, z1: 4.5, h: 3.1 } as const;
export const EYE = 1.62;
export const WALK = 1.55;
export const START = { x: 5.4, z: -3.5, yaw: -0.36, pitch: -0.03 };

export const SOLIDS: Solid[] = [
  { box: [-2.4, -3.1, 2.0, -1.9] },             // the bar, and the gap behind its stools
  { box: [-2.8, -4.5, 2.5, -4.0] },             // the back bar
  { x: 2.62, z: 0.02, r: 0.5 }, { x: 2.62, z: 0.95, r: 0.52 }, { x: 2.62, z: 1.85, r: 0.5 },   // the sofa
  { x: -1.02, z: 1.9, r: 0.43 }, { x: -1.07, z: 0.03, r: 0.43 },   // the two chairs
  { x: 0.55, z: 0.95, r: 0.6 }, { x: 0.62, z: 0.1, r: 0.2 },       // the tables
  { x: -3.55, z: 2.35, r: 0.8 }, { x: -3.0, z: 2.6, r: 0.8 }, { x: -2.35, z: 2.75, r: 0.35 },   // the piano and its bench
  { box: [5.62, -2.4, 6, 2.4] },                // books
  { box: [0.55, 4.05, 2.65, 4.5] },             // the console
  { x: 3.35, z: 2.95, r: 0.2 }, { x: -4.95, z: -1.75, r: 0.36 }, { x: 4.75, z: -2.9, r: 0.42 }, { box: [5.0, 3.6, 7, 5.5] }, { x: 4.75, z: 0.2, r: 0.4 },
  { x: -1.75, z: -1.8, r: 0.2 }, { x: -0.75, z: -1.8, r: 0.2 }, { x: 0.25, z: -1.8, r: 0.2 }, { x: 1.25, z: -1.8, r: 0.2 },   // stools
];

export const SPOTS: Spot[] = [
  { id: "door", kind: "door", x: 5.6, z: -3.72, r: 0.95, verb: "Back out on deck", look: [6, 1.3, -3.72] },
  { id: "piano", kind: "piano", x: -2.0, z: 2.2, r: 1.05, verb: "Lift the lid and let it play", shut: "Close the lid", look: [-2.95, 0.9, 2.65] },
  { id: "bar", kind: "bar", x: -0.2, z: -1.75, r: 1.7, verb: "Order something cold", look: [-0.2, 1.1, -2.9] },
  { id: "sofa", kind: "sit", x: 1.95, z: 0.95, r: 0.95, verb: "Sink into the sofa", look: [2.6, 0.5, 0.95], seat: { x: 2.4, y: 1.12, z: 0.95, yaw: 0.0 } },
  { id: "chair", kind: "sit", x: -0.55, z: 0.75, r: 0.8, verb: "Take the armchair", look: [-1.07, 0.5, 0.05], seat: { x: -0.92, y: 1.1, z: 0.06, yaw: 2.65 } },
  { id: "map", kind: "desk", x: 1.35, z: 0.55, r: 0.75, verb: "Open the map", look: [0.55, 0.45, 0.95] },
  { id: "globe", kind: "read", x: 4.1, z: -2.6, r: 0.9, verb: "Look at the globe", look: [4.75, 0.95, -2.9], lines: ["A small brass pin marks where the ship is tonight. It has been in the same place since the vote: 82 to 81, stay for the winter.", "Every coastline the ship has followed is worn a little paler, from fingers."] },
  { id: "telescope", kind: "read", x: -4.6, z: -1.1, r: 0.9, verb: "Look through the telescope", look: [-4.95, 1.3, -1.75], lines: ["Vibe City, forty times closer. Somebody on the pier is waving at nobody in particular.", "Nothing but water and light. You look for longer than you meant to."] },
  { id: "painting", kind: "read", x: 1.6, z: 3.5, r: 1.1, verb: "Look at the painting", look: [1.6, 1.7, 4.5], lines: ["The harbour at first light, painted from this window the winter the ship stayed.", "Up close it is only strokes. Three steps back, it is morning."] },
  { id: "stairs", kind: "door", x: 5.1, z: -1.45, r: 0.8, verb: "Pull the green book", look: [6, 1.4, -1.45], to: "undersea" },
  { id: "chart", kind: "read", x: 5.0, z: 1.2, r: 1.0, verb: "Pull out a book", look: [6, 1.4, 1.2], lines: ["The Voyages of The World, volume nine. The last page is blank and a pencil is tucked into it.", "A tide table from 1987 with a pressed flower at the fourth of June."] },
];
/** What the bar sends over. Mocktails only aboard The World. */
export const BAR_LINES = [
  "A sparkling yuzu with a twist, compliments of the Purser.",
  "The house float: vanilla, cold brew, a gold leaf you are allowed to eat.",
  "Coconut water, served in the coconut, served on a silver tray.",
  "A Pemberton Special. He will not tell anybody what is in it. Tastes of summer.",
  "Hot cocoa with a marshmallow shaped like the ship. Biscuit gets the leftovers.",
];
/** Slow camera moves for "Take it in": eye and target from, eye and target to, lens. */
export const SHOTS: Shot[] = [
  { a: [5.0, 1.45, 2.75], at: [-2.6, 1.05, -0.3], b: [4.3, 1.4, 2.35], bt: [-2.8, 1.05, -0.4], fov: 46, s: 11 },
  { a: [1.75, 0.95, -0.2], at: [0.35, 0.42, 1.05], b: [1.45, 0.82, -0.45], bt: [0.4, 0.45, 1.0], fov: 36, s: 9 },
  { a: [-3.0, 1.5, 0.75], at: [0.6, 1.2, -3.6], b: [-2.2, 1.45, 0.2], bt: [0.8, 1.2, -3.6], fov: 44, s: 10 },
  { a: [-0.5, 1.45, 0.75], at: [-4.0, 0.95, 2.8], b: [-1.0, 1.3, 1.1], bt: [-3.9, 0.95, 2.8], fov: 42, s: 10 },
  { a: [-1.9, 1.15, -0.8], at: [0.2, 1.0, -2.9], b: [-1.2, 1.12, -0.7], bt: [0.6, 1.0, -2.9], fov: 36, s: 9 },
  { a: [-1.3, 1.6, -1.3], at: [-6, 1.35, 0.4], b: [-2.6, 1.6, -0.9], bt: [-7, 1.45, 0.5], fov: 50, s: 11 },
];

/** Where the pictures used for reflections were taken (scripts/lounge/bake.py), as x, y, z here. */
export const PROBES: [number, number, number][] = [[0.1, 1.3, 0.75], [-0.3, 1.45, -1.75], [-2.6, 1.45, 1.2]];
export const SUN = (() => { const az = Math.PI - (16 * Math.PI) / 180, el = (6 * Math.PI) / 180; return [Math.cos(el) * Math.cos(az), Math.sin(el), -Math.cos(el) * Math.sin(az)] as [number, number, number]; })();
export const SUN_E = [31.0, 18.2, 8.0] as const;

/** Turns the blue hour's bake, which is only light from a wide open sky, into the light of a sky at noon. */
export const NOON_TINT: [number, number, number] = [1.52, 1, 0.345];
/** The hour: -1 is the middle of the day, 0 golden hour, 1 the blue hour. Weights are already exposed for the eye. */
export function mixFor(t: number, lamp: number): { golden: number; blue: number; lamps: number; tint?: [number, number, number] } {
  if (t < 0) { const d = Math.min(1, -t), s = d * d * (3 - 2 * d); return { golden: 0.2 * Math.pow(1 - d, 1.6), blue: 165 * s, lamps: lamp * (0.9 + 0.9 * s), tint: NOON_TINT }; }
  const g = Math.pow(1 - t, 1.6), b = t * t * (3 - 2 * t);
  return { golden: 0.2 * g, blue: 6.2 * b * t, lamps: lamp * (0.9 + 6.2 * b) };
}

/**
 * Where a guest may sit: the hips' place, the seat's top, which way they face
 * (as x, z) and where they stand to sit down. The middle of the sofa and the
 * near armchair are yours, so nobody is ever sitting on you.
 */
export const GUEST_SEATS: GuestSeat[] = [
  { id: "sofa1", x: 2.5, z: 0.26, top: 0.47, to: [-1, 0.12], from: [1.75, 0.5] },
  { id: "sofa2", x: 2.5, z: 1.5, top: 0.47, to: [-1, -0.1], from: [1.7, 1.45] },
  { id: "tub", x: -1.0, z: 1.9, top: 0.43, to: [0.913, -0.408], from: [-0.25, 1.75] },
  { id: "stool1", x: -1.75, z: -1.8, top: 0.76, to: [0.12, -1], from: [-1.75, -1.2] },
  { id: "stool3", x: 0.25, z: -1.8, top: 0.76, to: [0.05, -1], from: [0.25, -1.2] },
  { id: "stool4", x: 1.25, z: -1.8, top: 0.76, to: [0.5, -1], from: [1.25, -1.2] },
  { id: "bench", x: -2.38, z: 2.6, top: 0.5, to: [-1, -0.04], from: [-1.8, 2.75], keys: true },
];

/** Walking this room. */
export const NAV = makeNav({ room: ROOM, start: START, solids: SOLIDS, spots: SPOTS, stroll: (x) => x < 4.6 });
export const { settleAt, clear, nearSpot, route, placeFor, strollTo } = NAV;
