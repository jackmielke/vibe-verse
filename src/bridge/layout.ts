/**
 * The Life Star's bridge in numbers, and the rules for walking it. Pure: no
 * three, no DOM. Metres, y up. -x is the curved window and the Earth, +x the
 * back wall and the door to the Command Center, -z the right hand side looking
 * out. scripts/bridge/build.py builds the same room in Blender, whose axes are
 * (x, -z, y).
 */
export const ROOM = { x0: -4.6, x1: 4.4, z0: -4.1, z1: 4.1, h: 3.25 } as const;
/** The front wall is an arc round (CX, 0) of radius RF. */
export const CX = 2.0, RF = 6.6;
export const EYE = 1.62;
export const BODY = 0.24;
export const WALK = 1.5;
export const START = { x: 3.55, z: -0.35, yaw: 0.06, pitch: -0.05 };

export type Solid = { box: [number, number, number, number] } | { x: number; z: number; r: number };
export const SOLIDS: Solid[] = [
  { box: [-2.95, 2.5, -2.2, 4.1] }, { box: [-2.3, 2.95, 1.02, 4.1] },       // the left console and its curl
  { box: [-1.7, -4.1, 1.3, -2.95] }, { box: [-2.5, -3.2, -1.6, -2.55] },     // the right one
  { box: [-3.45, -1.28, -2.42, 1.28] },                                       // the helm under the window
  { x: -0.4, z: 2.25, r: 0.34 }, { x: 0.2, z: -2.35, r: 0.34 },              // two chairs
  { x: 3.75, z: 3.55, r: 0.36 }, { x: 3.75, z: -3.55, r: 0.36 },             // planters by the door
];
/** Inside the walls: the arc, the sides (and the ferns out of the living walls), the back. */
function inside(x: number, z: number, m: number): boolean {
  if (Math.hypot(x - CX, z) > RF - 0.22 - m) return false;
  if (x > ROOM.x1 - m) return false;
  const side = x > -2.8 && x < 1.6 ? 3.55 : 3.8;
  return Math.abs(z) < side - m;
}
/** Slides a body out of whatever it walked into. */
export function settleAt(x: number, z: number): { x: number; z: number } {
  for (let pass = 0; pass < 4; pass++) {
    for (const s of SOLIDS) {
      if ("r" in s) {
        const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz), m = s.r + BODY;
        if (d < m) { const k = d > 1e-4 ? m / d : 0; if (k) { x = s.x + dx * k; z = s.z + dz * k; } else x = s.x + m; }
      } else {
        const [a, b, c, d] = s.box; const l = x - (a - BODY), r = c + BODY - x, t = z - (b - BODY), o = d + BODY - z;
        if (l > 0 && r > 0 && t > 0 && o > 0) { const m = Math.min(l, r, t, o); if (m === l) x -= l; else if (m === r) x += r; else if (m === t) z -= t; else z += o; }
      }
    }
    // the walls: back along the arc's radius, or straight in from the sides and back
    const d = Math.hypot(x - CX, z), lim = RF - 0.22 - BODY; if (d > lim) { x = CX + ((x - CX) * lim) / d; z = (z * lim) / d; }
    const side = (x > -2.8 && x < 1.6 ? 3.55 : 3.8) - BODY; z = Math.max(-side, Math.min(side, z)); x = Math.min(ROOM.x1 - BODY - 0.05, x);
  }
  return { x, z };
}
export function clear(x: number, z: number, slack = 0): boolean {
  if (!inside(x, z, BODY - slack)) return false;
  return SOLIDS.every((s) => ("r" in s ? Math.hypot(x - s.x, z - s.z) > s.r + BODY - slack : !(x > s.box[0] - BODY + slack && x < s.box[2] + BODY - slack && z > s.box[1] - BODY + slack && z < s.box[3] + BODY - slack)));
}

/** Which way a yaw looks: 0 is out of the window, positive turns right. */
export const facing = (yaw: number) => ({ x: -Math.cos(yaw), z: -Math.sin(yaw) });
export const yawTo = (fx: number, fz: number, tx: number, tz: number) => Math.atan2(-(tz - fz), -(tx - fx));

export type SpotKind = "door" | "read" | "down" | "helm";
export interface Spot { id: string; kind: SpotKind; x: number; z: number; r: number; verb: string; look?: [number, number, number]; lines?: string[] }
export const SPOTS: Spot[] = [
  { id: "door", kind: "door", x: 3.85, z: 0, r: 0.9, verb: "Back to the Command Center", look: [4.4, 1.3, 0] },
  { id: "helm", kind: "helm", x: -2.05, z: 0, r: 0.95, verb: "Bring the screens up", look: [-3.0, 1.0, 0], lines: ["Course held. Altitude sixteen hundred kilometres. Everyone aboard is asleep but you.", "The Bloom reports ninety eight percent. Dawn is dreaming about rivers again."] },
  { id: "floor", kind: "down", x: 0.4, z: 0, r: 0.75, verb: "Look straight down", look: [0.4, 0, 0], lines: ["Sixteen hundred kilometres of nothing, then the lights of a continent still asleep.", "The glass is thicker than your hand is long. It still feels like standing on air."] },
  { id: "log", kind: "read", x: -0.9, z: 2.3, r: 1.0, verb: "Read the night log", look: [-0.9, 1.0, 3.4], lines: ["05:38, garden misted. 05:12, seedship two docked. 04:31, city lights below, all of them on.", "02:58, a comet in view, west north west. Nobody woke up to see it. It was written down anyway."] },
  { id: "orbit", kind: "read", x: -0.3, z: -2.35, r: 1.0, verb: "Check the orbit", look: [-0.3, 1.0, -3.4], lines: ["One lap every hundred and eighteen minutes. Twelve sunrises a day, if you stay up for them.", "The track runs north east over the ocean. In four minutes it will be morning down there too."] },
  { id: "mossL", kind: "read", x: 0.9, z: 3.0, r: 0.9, verb: "Breathe in the garden", look: [0.9, 1.7, 4.1], lines: ["Wet stone and green. The fern in the third pocket was planted by a child on the first day of the Bloom.", "A fine mist hisses through the moss every eleven minutes. It is the only weather up here."] },
  { id: "mossR", kind: "read", x: 0.9, z: -3.0, r: 0.9, verb: "Breathe in the garden", look: [0.9, 1.7, -4.1], lines: ["Wet stone and green, a long way from any ground.", "Somebody tied a thread round one frond to see how fast it grows. Two centimetres since Tuesday."] },
];
export function nearSpot(x: number, z: number, yaw: number, pitch = 0): Spot | null {
  const f = facing(yaw); let best: Spot | null = null, top = 0;
  for (const s of SPOTS) {
    const d = Math.hypot(x - s.x, z - s.z); if (d > s.r + 0.35) continue;
    if (s.kind === "down") { const v = 1 - d / (s.r + 0.35) + (pitch < -0.5 ? 0.4 : 0); if (v > top) { top = v; best = s; } continue; }
    const l = s.look ?? [s.x, 1, s.z]; const n = Math.hypot(l[0] - x, l[2] - z) || 1; const c = ((l[0] - x) * f.x + (l[2] - z) * f.z) / n;
    const v = c * 1.2 - d * 0.35 + 0.5; if (c > 0.35 && v > top) { top = v; best = s; }
  }
  return best;
}

/** Slow camera moves for "Take it in": eye and target from, eye and target to, lens, seconds. */
export interface Shot { a: [number, number, number]; at: [number, number, number]; b: [number, number, number]; bt: [number, number, number]; fov: number; s: number }
export const SHOTS: Shot[] = [
  { a: [3.9, 1.62, -0.35], at: [-4.6, 1.35, 0.2], b: [2.6, 1.55, -0.25], bt: [-4.6, 1.3, 0.4], fov: 64, s: 12 },
  { a: [-1.2, 1.2, 1.6], at: [-4.0, 1.7, -1.0], b: [-1.6, 1.3, 1.1], bt: [-4.2, 1.6, -1.3], fov: 46, s: 10 },
  { a: [1.2, 1.5, 1.4], at: [0.0, 1.4, 4.1], b: [0.2, 1.5, 1.6], bt: [-1.0, 1.5, 4.1], fov: 52, s: 10 },
  { a: [0.8, 2.1, 0.6], at: [-0.6, 0.0, -0.2], b: [-0.4, 2.0, 0.5], bt: [-1.6, 0.0, -0.2], fov: 50, s: 10 },
  { a: [-2.0, 1.05, -1.9], at: [-0.6, 1.0, -3.4], b: [-1.2, 1.1, -1.9], bt: [0.4, 1.0, -3.4], fov: 40, s: 9 },
];

/** Where the pictures used for reflections were taken (scripts/bridge/bake.py), as x, y, z here. */
export const PROBES: [number, number, number][] = [[-2.6, 1.4, 0], [0.3, 1.45, 0], [2.9, 1.5, 0]];   // front, mid, back: the order of the columns in probes_*.webp
/** The box rays leave the room through, for reflections (lo, hi). */
export const WALLS: [[number, number, number], [number, number, number]] = [[-4.75, 0, -4.1], [4.4, 3.25, 4.1]];

// ---------------------------------------------------------------- the orbit
// scripts/bridge/sky.py placed these (its orbit.json), in Blender axes there;
// here they are turned into this file's axes.
/** Towards the Sun as it was baked: 3.9 degrees over the Earth's limb. */
export const SUN0: [number, number, number] = [-0.91925, 0.13053, 0.3714];
/** Towards the centre of the Earth, and the frame at the point under the station. */
export const EARTH: [number, number, number] = [-0.69466, -0.71934, 0];
export const EAST: [number, number, number] = [-0.64495, 0.62283, 0.44286];
export const NORTH: [number, number, number] = [0.31857, -0.30763, 0.89659];
export const UP: [number, number, number] = [0.69466, 0.71934, 0];
export const LAT0 = 0.66323, LON0 = -1.69297, R_EARTH = 6371, ALT = 1600;
/** The Earth's angular radius from here, radians. */
export const ALPHA = Math.asin(R_EARTH / (R_EARTH + ALT));

type V3 = [number, number, number];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** The axis the Sun climbs round as the station moves along its orbit (away from the Earth). */
export const CLIMB = norm(cross(EARTH, SUN0));
/** The Sun after the station has gone theta radians further round (negative: before the bake's moment). */
export function sunAt(theta: number): V3 {
  const c = Math.cos(theta), s = Math.sin(theta), a = CLIMB, v = SUN0, k = dot(a, v), x = cross(a, v);
  return norm([v[0] * c + x[0] * s + a[0] * k * (1 - c), v[1] * c + x[1] * s + a[1] * k * (1 - c), v[2] * c + x[2] * s + a[2] * k * (1 - c)]);
}
/** Degrees of the Sun's disc over the limb (its radius is 0.27). */
export const overLimb = (sun: V3) => (Math.acos(Math.max(-1, Math.min(1, dot(sun, EARTH)))) - ALPHA) * 180 / Math.PI;

/**
 * Dawn: 0 is the last minutes of night (the Sun behind the Earth), 1 the Sun
 * well clear of the limb. The theta for each, and how much of each baked light
 * to use, already exposed for the eye.
 */
export const DAWN = { from: -7.5 * Math.PI / 180, to: 5.5 * Math.PI / 180 };
export const thetaFor = (t: number) => DAWN.from + (DAWN.to - DAWN.from) * Math.max(0, Math.min(1, t));
export function mixFor(t: number, lamp: number): { golden: number; blue: number; lamps: number; sun: number } {
  const up = overLimb(sunAt(thetaFor(t)));
  // The disc comes out from behind the limb over half a degree, then the air in front of it clears.
  const seen = Math.max(0, Math.min(1, (up + 0.27) / 0.54)); const clear = 0.35 + 0.65 * Math.max(0, Math.min(1, up / 3));
  const sun = seen * clear;
  // Blue is a little earthshine for fill; the room's own lamps carry it, as on a ship at night.
  return { golden: 0.9 * sun, blue: 3, lamps: lamp * (2.4 + 1.2 * (1 - sun)), sun };
}
