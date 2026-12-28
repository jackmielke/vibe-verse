/**
 * The undersea lounge in numbers. Pure: no three, no DOM. Metres, y up. The
 * gallery is a round vault lying along x, from the hatch you come in by (-x) to
 * the bar (+x). Its glass faces -z and goes over your head; +z is iron.
 * scripts/lounge/undersea/build.py builds the same room in Blender, whose axes
 * are (x, -z, y).
 */
import { BODY, makeNav, type GuestSeat, type Shot, type Solid, type Spot } from "@/lounge/nav";

/** The vault: its middle's height, its radius, and one bay between ribs. */
export const VAULT = { y: 0.6, r: 3.3, half: 7, bay: 1.75 } as const;
/** Where the glass begins and ends, and the long bars across it, in degrees up from level on the sea side. */
export const GLASS = { from: 2.6, bars: [38, 73], to: 108 } as const;
/** How far up the surface is from the gallery's floor. */
export const SURFACE = 9.5;
export const ROOM = { x0: -7, x1: 7, z0: -3.24, z1: 3.24, h: 3.9 } as const;
export const EYE = 1.62;
export const WALK = 1.5;
export const START = { x: -6.1, z: 0.1, yaw: Math.PI + 0.2 - 0.42, pitch: 0.05 };

const BAR = { x: 7, z: 3, r: 2.5 };
export const SOLIDS: Solid[] = [
  { x: BAR.x, z: BAR.z, r: BAR.r + 0.12 },      // the bar, and whoever is behind it
  { x: -2.75, z: -1.7, r: 0.4 }, { x: -0.75, z: -1.72, r: 0.4 }, { x: 1.35, z: -1.78, r: 0.4 }, { x: 3.35, z: -1.74, r: 0.4 }, { x: -3.55, z: 1.9, r: 0.4 }, { x: -1.45, z: 1.95, r: 0.4 },   // the armchairs
  { x: -1.75, z: -1.95, r: 0.37 }, { x: 2.35, z: -1.98, r: 0.37 }, { x: -2.5, z: 2.05, r: 0.37 },   // their tables
  { x: 0.35, z: 2.35, r: 0.42 },                // the gramophone
  { x: -4.7, z: -1.7, r: 0.42 },                // the telescope
  ...[100, 118, 136, 154].map((a) => ({ x: BAR.x + 2.92 * Math.cos((a * Math.PI) / 180), z: BAR.z - 2.92 * Math.sin((a * Math.PI) / 180), r: 0.2 })),   // stools
];
export const SPOTS: Spot[] = [
  { id: "door", kind: "door", x: -6.45, z: 0, r: 0.8, verb: "Climb back up to the Owner's Lounge", to: "lounge", look: [-7.2, 1.3, 0] },
  { id: "gauge", kind: "read", x: -6.3, z: 1.35, r: 0.75, verb: "Read the depth gauge", look: [-7, 1.66, 1.35], lines: ["Nine and a half metres. Someone has scratched a second mark at thirty, and the word soon.", "The needle ticks up a hair and settles. A big swell just went over."] },
  { id: "telescope", kind: "read", x: -4.25, z: -1.2, r: 0.85, verb: "Look through the telescope", look: [-4.9, 1.3, -1.9], lines: ["A cleaner shrimp, forty times life size, waving at the fish like a barber at his door.", "Pores, ridges, a barnacle the size of a teacup. You have been looking at the whale.", "Nothing but blue, going on. It is oddly restful."] },
  { id: "hull", kind: "read", x: 2.2, z: 2.35, r: 0.85, verb: "Put your ear to the hull", sound: "song", look: [2.2, 1.3, 3.2], lines: ["Long, low, a question at the end of it. Somebody out there is singing.", "It comes through the iron before it comes through the air. You feel it in your teeth.", "The same phrase as yesterday, with one note changed."] },
  { id: "gramophone", kind: "piano", x: 0.35, z: 1.6, r: 0.8, verb: "Put a record on", shut: "Lift the needle", look: [0.35, 1.0, 2.4] },
  { id: "bar", kind: "bar", x: 4.98, z: 0.33, r: 1.35, verb: "Order something cold", look: [5.5, 1.1, 1.0] },
  { id: "chair", kind: "sit", x: -0.75, z: -0.95, r: 0.7, verb: "Sit by the glass", look: [-0.75, 0.6, -1.72], seat: { x: -0.8, y: 1.12, z: -1.72, yaw: 1.05 } },
  { id: "chair2", kind: "sit", x: 1.35, z: -1.0, r: 0.7, verb: "Sit by the glass", look: [1.35, 0.6, -1.78], seat: { x: 1.4, y: 1.12, z: -1.78, yaw: 2.2 } },
  { id: "hatch", kind: "read", x: 6.3, z: -1.35, r: 0.7, verb: "Try the hatch", look: [7, 1.2, -1.35], piece: "undersea", pieceLine: "Something is tucked behind the Back Soon card.", lines: ["The wheel gives a quarter turn and stops. Through the little window, another gallery, dark, with dust sheets on the chairs.", "A card in the frame says Back Soon. The ink has faded to the colour of tea."] },
];
export const BAR_LINES = [
  "A Tide Pool: lime, cucumber, sea salt on the rim. The ice is shaped like a whale. Of course it is.",
  "Ginger beer from the stone bottle. It has been keeping cool against the hull since breakfast.",
  "Hot chocolate in a tin mug. It is colder down here than it looks.",
  "Something blue. The barman says it is only blueberries, and winks, and there is no barman.",
];
export const SHOTS: Shot[] = [
  { a: [-5.9, 1.35, 0.7], at: [0.6, 1.55, -0.7], b: [-4.4, 1.4, 0.55], bt: [2.0, 1.5, -0.6], fov: 58, s: 12 },
  { a: [-0.6, 1.35, 1.5], at: [-1.2, 1.75, -3.2], b: [0.9, 1.35, 1.4], bt: [0.6, 1.9, -3.2], fov: 56, s: 13 },
  { a: [3.0, 1.3, -0.75], at: [5.7, 1.15, 1.2], b: [3.4, 1.35, -0.2], bt: [5.8, 1.2, 1.3], fov: 44, s: 10 },
  { a: [-0.35, 1.0, 1.35], at: [0.4, 1.05, 2.5], b: [-0.15, 1.15, 1.2], bt: [0.4, 1.05, 2.5], fov: 40, s: 9 },
  { a: [5.2, 1.6, -1.6], at: [-2.5, 1.5, -1.0], b: [3.8, 1.55, -1.2], bt: [-3.5, 1.6, -1.4], fov: 56, s: 12 },
  { a: [-3.6, 1.25, -0.6], at: [-5.2, 1.6, -3.0], b: [-3.2, 1.35, -0.4], bt: [-4.9, 1.75, -3.2], fov: 48, s: 10 },
];
/** Where the reflections were taken (rooms.py), as x, y, z here. */
export const PROBES: [number, number, number][] = [[-2.6, 1.45, -0.3], [3.2, 1.5, -0.2], [-5.6, 1.5, 0.3]];
export const SUN = (() => { const az = (55 * Math.PI) / 180, el = (58 * Math.PI) / 180; return [Math.cos(el) * Math.cos(az), Math.sin(el), -Math.cos(el) * Math.sin(az)] as [number, number, number]; })();
export const SUN_E = [12.4, 11.8, 9.8] as const;

/** Day in the water, night in the water, the lamps. */
export function mixFor(t: number, lamp: number): { golden: number; blue: number; lamps: number } {
  const d = Math.pow(1 - t, 1.6), n = t * t * (3 - 2 * t);
  return { golden: 0.8 * d, blue: 9 * n * t, lamps: lamp * (2 + 3 * n) };
}

/** Through the glass and past the bars and ribs: 1 where nothing is in the way from p towards the sun. The shaders ask the same (sea.ts). */
export function sunIn(x: number, y: number, z: number): number {
  const [sx, sy, sz] = SUN, oy = y - VAULT.y, a = sy * sy + sz * sz, b = oy * sy + z * sz, c = oy * oy + z * z - VAULT.r ** 2, t = (-b + Math.sqrt(Math.max(0, b * b - a * c))) / a;
  const q = [x + sx * t, oy + sy * t, z + sz * t], th = (Math.atan2(q[1], -q[2]) * 180) / Math.PI; if (th < GLASS.from + 1 || th > GLASS.to - 1 || Math.abs(q[0]) > VAULT.half) return 0;
  if (GLASS.bars.some((g) => Math.abs(th - g) < 1.4)) return 0; const k = (q[0] + VAULT.half) / VAULT.bay; return Math.abs(k - Math.round(k)) * VAULT.bay < 0.11 ? 0 : 1;
}

const deg = (a: number) => (a * Math.PI) / 180;
const chair = (id: string, x: number, z: number, yaw: number): GuestSeat => { const to: [number, number] = [Math.cos(yaw), -Math.sin(yaw)]; return { id, x: x - to[0] * 0.04, z: z - to[1] * 0.04, top: 0.45, to, from: [x + to[0] * 0.75, z + to[1] * 0.75] }; };
const stool = (id: string, a: number): GuestSeat => { const x = BAR.x + 2.92 * Math.cos(deg(a)), z = BAR.z - 2.92 * Math.sin(deg(a)), l = Math.hypot(BAR.x - x, BAR.z - z); return { id, x, z, top: 0.76, to: [(BAR.x - x) / l, (BAR.z - z) / l], from: [x - ((BAR.x - x) / l) * 0.6, z - ((BAR.z - z) / l) * 0.6] }; };
/** The two chairs in the middle of the glass are yours. */
export const GUEST_SEATS: GuestSeat[] = [
  { ...chair("fore", -2.75, -1.7, 0.42), from: [-2.75, -0.95] }, { ...chair("aft", 3.35, -1.74, Math.PI - 0.42), from: [3.35, -0.95] }, { ...chair("wall1", -3.55, 1.9, 0.3), from: [-3.4, 1.1] }, { ...chair("wall2", -1.45, 1.95, Math.PI - 0.34), from: [-1.5, 1.15] },
  stool("stool1", 100), stool("stool2", 118), stool("stool4", 154),
];
const HALF = Math.sqrt(VAULT.r ** 2 - VAULT.y ** 2) - 0.32;
export const NAV = makeNav({ room: ROOM, start: START, solids: SOLIDS, spots: SPOTS, stroll: (x, z) => x > -5.6 && Math.abs(z) < HALF - BODY });
