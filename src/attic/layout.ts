/**
 * The Attic in numbers: the room behind the round door in the first drawing
 * (src/mystery). Pure: no three, no DOM. Metres, y up. It runs along x, from the
 * round window over the sea (-x) to the round blue door you come in by (+x),
 * under a roof that slopes down to knee walls at z = -2.4 and +2.4.
 * scripts/lounge/attic/build.py builds the same room in Blender, whose axes are
 * (x, -z, y).
 */
import { makeNav, type GuestSeat, type Shot, type Solid, type Spot } from "@/lounge/nav";

export const ROOF = { x0: -3.6, x1: 3.6, half: 2.4, knee: 1.1, ridge: 3.1 } as const;
/** The round window on the -x gable: its middle's z and height, and its radius. */
export const WINDOW = { x: -3.65, z: 0, y: 1.6, r: 0.62 } as const;
export const ROOM = { x0: -3.6, x1: 3.6, z0: -2.4, z1: 2.4, h: 3.1 } as const;
export const EYE = 1.56;
export const WALK = 1.2;
/** Just inside the door, looking down the room at the window. */
export const START = { x: 2.7, z: 0.15, yaw: 0, pitch: -0.04 };
/** Where the roof leaves a grown-up room to stand. */
const HEAD = 1.55;

export const SOLIDS: Solid[] = [
  { box: [-3.42, -0.7, -2.82, 0.7] },     // the desk under the window
  { box: [-0.98, -0.82, 1.32, 0.82] },    // the cardboard city
  { box: [2.4, 1.48, 3.3, 2.02] },        // the trunk
  { box: [0.9, -2.4, 2.5, -2.1] },        // the shelf
];
export const SPOTS: Spot[] = [
  { id: "door", kind: "door", x: 3.05, z: 0, r: 0.8, verb: "Go back out to Vibe Island", look: [3.6, 0.95, 0] },
  { id: "drawing", kind: "read", x: 0.3, z: 1.45, r: 0.95, verb: "Look at the drawing", look: [0.3, 0.62, 2.4], lines: [
    "Me and Vibey. A cardboard house with a round door, a sun with a face. Four pieces, taped back together, crooked.",
    "Under the green YES you can still read the red one. DENIED. Somebody stamped the first thing ever drawn here, and then, years later, the same somebody stamped it again.",
    "By me, age 6. The chick who drew it grew up to run the Bureau. This is the only thing in the Vibe Verse the Grand Inspector ever approved without a form.",
  ] },
  { id: "clipboard", kind: "read", x: 1.05, z: 1.4, r: 0.75, verb: "Pick up the little clipboard", look: [0.95, 0, 1.85], lines: [
    "A clipboard, child sized. Form 0, Application to Build. Name: me. What: a house with a round door, for Vibey. Signed in crayon.",
    "The box marked OFFICE USE ONLY has been filled in anyway, in the same crayon: YES. Then, much smaller, in grown-up pen: Approved. G.I.",
  ] },
  { id: "city", kind: "read", x: 0.2, z: 1.15, r: 0.9, verb: "Look at the cardboard city", look: [0.2, 0.25, 0], lines: [
    "The first Vibe City, in boxes. A road made of a strip of paper, a tower with a crayon roof, windows coloured in one at a time.",
    "You know these streets. The tall one is where the Burj stands now. The little red roofs are where the Night Market is.",
    "Everything out there started on this rug.",
  ] },
  { id: "window", kind: "read", x: -2.55, z: -1.05, r: 0.85, verb: "Look out of the round window", look: [-3.6, 1.6, 0], lines: [
    "The sea, and the sun sitting on it. From up here Vibe City is a line of lights you could cover with your thumb.",
    "The glass is old and a little wavy. At this hour the sun comes straight through it and lays the window's cross on the far wall, by the door.",
  ] },
  { id: "cushion", kind: "sit", x: -2.15, z: 0.35, r: 0.7, verb: "Sit at the little desk", look: [-3.1, 0.5, 0], seat: { x: -2.42, y: 0.92, z: 0, yaw: 0 } },
  { id: "books", kind: "read", x: 1.7, z: -1.45, r: 0.8, verb: "Look along the shelf", look: [1.7, 0.4, -2.25], lines: [
    "Picture books. How Bridges Stand Up. The Big Book of Boxes. A Rocket for Everyone. Every one of them has been read until the spine went soft.",
    "A notebook of plans, mostly towers. On the last page: things to build when I am big. The list goes on for nine pages.",
  ] },
  { id: "trunk", kind: "read", x: 2.85, z: 1.1, r: 0.75, verb: "Try the old trunk", look: [2.85, 0.5, 1.75], lines: [
    "Locked. A paper label on the lid, in crayon: FOR LATER.",
    "It is heavier than it looks. Something inside shifts, like a lot of cardboard.",
  ] },
];
export const SHOTS: Shot[] = [
  { a: [3.0, 1.55, -0.35], at: [-3.6, 1.3, 0], b: [2.2, 1.5, -0.3], bt: [-3.6, 1.35, 0.1], fov: 60, s: 12 },
  { a: [1.9, 1.4, -1.4], at: [0.2, 0.2, 0], b: [1.4, 1.2, -1.2], bt: [0.0, 0.15, 0.1], fov: 46, s: 11 },
  { a: [0.35, 1.05, 1.1], at: [0.3, 0.62, 2.4], b: [0.25, 1.0, 1.25], bt: [0.3, 0.62, 2.4], fov: 46, s: 9 },
  { a: [-1.5, 1.45, -0.6], at: [-3.6, 1.45, 0], b: [-1.8, 1.4, -0.4], bt: [-3.6, 1.5, 0], fov: 54, s: 10 },
  { a: [-2.3, 1.6, 0.5], at: [3.6, 1.0, 0], b: [-1.6, 1.55, 0.3], bt: [3.6, 1.0, 0], fov: 58, s: 11 },
];
/** Where the reflections were taken (rooms.py), as x, y, z here. */
export const PROBES: [number, number, number][] = [[0.2, 1.45, 0], [-2.6, 1.35, 0], [2.6, 1.45, 0]];
/** The Owner's Lounge's sun, six degrees over the sea. */
export const SUN = (() => { const az = Math.PI - (16 * Math.PI) / 180, el = (6 * Math.PI) / 180; return [Math.cos(el) * Math.cos(az), Math.sin(el), -Math.cos(el) * Math.sin(az)] as [number, number, number]; })();
export const SUN_E = [31.0, 18.2, 8.0] as const;

/** 0 is golden hour, 1 the blue hour. One small window, so the lamps carry it. */
export function mixFor(t: number, lamp: number): { golden: number; blue: number; lamps: number } {
  const g = Math.pow(1 - t, 1.6), b = t * t * (3 - 2 * t);
  return { golden: 0.85 * g, blue: 9 * b * t, lamps: lamp * (1.7 + 3.9 * b) };
}
/** The sun through the round window and past its cross of bars: 1 where nothing is in the way from p. The shaders ask the same (attic.ts). */
export function sunIn(x: number, y: number, z: number, bars = true): number {
  const t = (WINDOW.x - x) / Math.min(SUN[0], -1e-3), oy = y + SUN[1] * t - WINDOW.y, oz = z + SUN[2] * t - WINDOW.z;
  if (Math.hypot(oy, oz) > WINDOW.r - 0.02) return 0; return bars && (Math.abs(oy) < 0.02 || Math.abs(oz) < 0.02) ? 0 : 1;
}
/** How high the ceiling is over a point. */
export const ceilingAt = (z: number) => ROOF.knee + (ROOF.ridge - ROOF.knee) * (1 - Math.min(1, Math.abs(z) / ROOF.half));
export const GUEST_SEATS: GuestSeat[] = [];
export const NAV = makeNav({ room: ROOM, start: START, solids: SOLIDS, spots: SPOTS, keepIn: (x, z) => ({ x, z: Math.max(-HEAD, Math.min(HEAD, z)) }), stroll: (x, z) => Math.abs(z) < HEAD - 0.2 && ceilingAt(z) > 1.9 });
