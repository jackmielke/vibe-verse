/**
 * The walk through the lounge's door, as numbers: where the eye is, how far the
 * door has swung. One set of numbers drives two cameras, the city's and the
 * photoreal room's, so the two pictures are the same view of the same doorway
 * and there is no cut between them (threshold.ts does the driving).
 *
 * Everything is in the room's metres: the deck is past x = 6.25, the door hangs
 * at x = 6 between z -4.17 and -3.27, and a yaw of 0 looks along -x, into the room.
 */
export interface Pose { x: number; y: number; z: number; /** Facing (-cos, -sin). */ yaw: number; pitch: number; fov: number }

const clamp = (t: number) => Math.max(0, Math.min(1, t));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Starts and stops with no jerk. */
export const ease = (t: number) => { const k = clamp(t); return k * k * k * (k * (k * 6 - 15) + 10); };
const between = (t: number, a: number, b: number) => ease((t - a) / (b - a));
export const nearYaw = (from: number, to: number) => { const d = (to - from) % (2 * Math.PI); return from + (d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d); };

export const EYE = 1.62;
/** Half way through the wall: outside of this the city draws the page, inside it the room does. */
export const WALL = { out: 6.25, in: 6 } as const;
export const DOOR_Z = -3.72;
/** In front of the door with a hand out, and where you come to a stop inside. */
export const BEFORE = { x: 8.05, z: DOOR_Z } as const;
export const INSIDE = { x: 4.75, z: -3.6, yaw: -0.36, pitch: -0.03 } as const;
/** Out on the deck again, turned to the city across the water. */
export const AFTER = { x: 9.4, z: DOOR_Z - 0.5, yaw: 1.26 } as const;
export const roomFov = (aspect: number) => (aspect < 1 ? 68 : aspect < 1.4 ? 58 : 52);

/** The walls and the hedges, with room to spare for a camera going round them. */
const ROUND = { x0: -9.3, x1: 7.7, z: 7.2 };
/** The way from (x, z) to the door that does not go through the building. */
export function wayRound(x: number, z: number): [number, number][] {
  const end: [number, number] = [BEFORE.x, BEFORE.z]; if (x >= ROUND.x1) return [[x, z], end];
  const side = z > 0.5 ? 1 : -1; const way: [number, number][] = [[x, z]];
  if (x < ROUND.x0 && Math.abs(z) < ROUND.z) way.push([ROUND.x0, side * ROUND.z]);
  way.push([ROUND.x1, side * ROUND.z], end); return way;
}
export const lengthOf = (w: [number, number][]) => w.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - w[i][0], p[1] - w[i][1]), 0);
/** Along the way with its corners rounded off. */
export function along(w: [number, number][], k: number): [number, number] {
  const L = lengthOf(w); const at = (s: number): [number, number] => { let d = clamp(s / (L || 1)) * L; for (let i = 1; i < w.length; i++) { const l = Math.hypot(w[i][0] - w[i - 1][0], w[i][1] - w[i - 1][1]); if (d <= l || i === w.length - 1) { const q = l ? Math.min(1, d / l) : 1; return [lerp(w[i - 1][0], w[i][0], q), lerp(w[i - 1][1], w[i][1], q)]; } d -= l; } return w[w.length - 1]; };
  if (w.length < 3) return at(k * L); const r = Math.min(1.4, L / 6) * Math.sin(Math.PI * clamp(k)); let x = 0, z = 0; for (let i = -2; i <= 2; i++) { const p = at(k * L + (i / 2) * r); x += p[0] / 5; z += p[1] / 5; } return [x, z];
}
/** Seconds to come up to the door from wherever the camera is. */
export const approachTime = (w: [number, number][]) => Math.max(1.15, Math.min(3.4, 0.7 + lengthOf(w) / 7));
export function approach(from: Pose, w: [number, number][], t: number, aspect: number): Pose {
  const T = approachTime(w), k = ease(t / T); const [x, z] = along(w, k); const turn = between(t, 0, T * 0.96);
  return { x, z, y: lerp(from.y, EYE, ease(Math.min(1, (t / T) * 1.25))), yaw: lerp(from.yaw, nearYaw(from.yaw, 0), turn), pitch: lerp(from.pitch, -0.05, turn), fov: lerp(from.fov, roomFov(aspect), k) };
}

/** Seconds, from the hand on the lever. */
export const IN = { swing: [0.32, 1.75], walk: [1.0, 3.3], end: 3.3 } as const;
export const OUT = { turn: 1.05, swing: [0.95, 2.35], walk: [1.75, 4.5], round: [2.95, 4.75], end: 4.75 } as const;
export interface Through { pose: Pose; open: number; lever: number }
const steps = (k: number, n: number) => Math.sin(k * n * Math.PI) ** 2 * 0.013 * Math.sin(Math.PI * clamp(k));

export function goingIn(t: number, aspect: number): Through {
  const w = between(t, IN.walk[0], IN.walk[1]); const lean = between(t, 0.2, IN.walk[0] + 0.5) * 0.12;
  return {
    open: between(t, IN.swing[0], IN.swing[1]), lever: between(t, 0, 0.26) * (1 - between(t, 0.75, 1.15)),
    pose: { x: lerp(BEFORE.x - lean, INSIDE.x, w), z: lerp(BEFORE.z, INSIDE.z, between(t, IN.walk[0] + 0.7, IN.walk[1])), y: EYE + steps(w, 4), yaw: lerp(0, INSIDE.yaw, between(t, IN.walk[0] + 0.7, IN.walk[1])), pitch: lerp(-0.05, INSIDE.pitch, w), fov: roomFov(aspect) },
  };
}
/** `stand` is where the leaf clears you as it swings in. */
export function goingOut(from: Pose, stand: { x: number; z: number }, t: number, aspect: number): Through {
  const k = between(t, 0, OUT.turn), w = between(t, OUT.walk[0], OUT.walk[1]), r = between(t, OUT.round[0], OUT.round[1]);
  return {
    open: between(t, OUT.swing[0], OUT.swing[1]), lever: between(t, 0.7, 0.93) * (1 - between(t, 1.5, 1.9)),
    pose: { x: lerp(lerp(from.x, stand.x, k), AFTER.x, w), z: lerp(lerp(from.z, stand.z, k), AFTER.z, r), y: lerp(from.y, EYE, k) + steps(w, 5), yaw: lerp(lerp(from.yaw, nearYaw(from.yaw, Math.PI), k), nearYaw(from.yaw, Math.PI) + AFTER.yaw - Math.PI, r), pitch: lerp(from.pitch, -0.04, k), fov: lerp(lerp(from.fov, roomFov(aspect), k), 60, r) },
  };
}
