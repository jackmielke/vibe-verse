/**
 * Camera moves for studio films, as Story Mode shots.
 *
 * Every move is a pure function of the shot's eased progress `k`, so a take
 * is identical however slowly the recorder draws, and there is nothing to
 * jitter: no follow cameras with springs, no physics, no player input. The
 * story engine eases `k` with a smoothstep, so every move starts and lands
 * at rest; that is the "stable camera" half of the clean-capture rule.
 *
 *   static(at, eye, look)                    a locked-off frame
 *   dolly(at, eye, eye2, look, look2?)       a straight move (push in, pull out, truck)
 *   orbit(at, centre, r, a0, a1, h, h2?)     an arc round a point, at height h
 *   crane(at, base, look, rise, back)        up and away (an ending)
 *   overShoulder(at, from, to, side)         behind one actor, on another
 *   closeUp(at, who, faceTo, dist, h)        a single, from where they look
 */
import type { Shot, Vec3 } from "@/city/story/script";

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const lerp3 = (a: Vec3, b: Vec3, k: number): Vec3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

export const static_ = (at: number, eye: Vec3, look: Vec3, fov = 45): Shot => ({ at, eye, look, fov });
export { static_ as still };

export const dolly = (at: number, eye: Vec3, eye2: Vec3, look: Vec3, look2: Vec3 = look, fov = 45): Shot => ({ at, eye, eye2, look, look2, fov });

/** An arc round `c` from angle a0 to a1 (radians, 0 = +z), radius r, height h above c (to h2). */
export function orbit(at: number, c: Vec3, r: number, a0: number, a1: number, h: number, h2 = h, fov = 45, lookUp = 0.8): Shot {
  const eyeAt = (k: number): Vec3 => {
    const a = lerp(a0, a1, k);
    return [c[0] + Math.sin(a) * r, c[1] + lerp(h, h2, k), c[2] + Math.cos(a) * r];
  };
  const look: Vec3 = [c[0], c[1] + lookUp, c[2]];
  return { at, eye: eyeAt(0), look, fov, cam: (k) => ({ eye: eyeAt(k), look }) };
}

/** Rise and pull back from `base` while looking at `look`: the way out of a scene. */
export function crane(at: number, base: Vec3, look: Vec3, rise: number, back: Vec3, fov = 45, lookRise = 0): Shot {
  const end: Vec3 = [base[0] + back[0], base[1] + rise + back[1], base[2] + back[2]];
  return { at, eye: base, look, fov, cam: (k) => ({ eye: lerp3(base, end, k), look: [look[0], look[1] + lookRise * k, look[2]] }) };
}

/** Behind `from`'s shoulder, framing `to`. `side` is +1 for the right shoulder, -1 for the left. */
export function overShoulder(at: number, from: Vec3, to: Vec3, side = 1, height = 1.25, back = 1.4, fov = 40, drift = 0.25): Shot {
  const dx = to[0] - from[0];
  const dz = to[2] - from[2];
  const d = Math.hypot(dx, dz) || 1;
  const ux = dx / d;
  const uz = dz / d;
  const eye: Vec3 = [from[0] - ux * back + -uz * 0.55 * side, from[1] + height, from[2] - uz * back + ux * 0.55 * side];
  const eye2: Vec3 = [eye[0] + ux * drift, eye[1], eye[2] + uz * drift];
  const look: Vec3 = [to[0], to[1] + height * 0.75, to[2]];
  return { at, eye, eye2, look, look2: look, fov };
}

/** A single on `who`, from the direction of `faceTo`, `dist` metres out, eye height `h`. A slow push of `push` metres. */
export function closeUp(at: number, who: Vec3, faceTo: Vec3, dist = 2.2, h = 1.0, fov = 38, push = 0.3, side = 0.35): Shot {
  const dx = faceTo[0] - who[0];
  const dz = faceTo[2] - who[2];
  const d = Math.hypot(dx, dz) || 1;
  const ux = dx / d;
  const uz = dz / d;
  const eye: Vec3 = [who[0] + ux * dist - uz * side, who[1] + h, who[2] + uz * dist + ux * side];
  const eye2: Vec3 = [who[0] + ux * (dist - push) - uz * side, who[1] + h, who[2] + uz * (dist - push) + ux * side];
  const look: Vec3 = [who[0], who[1] + h * 0.85, who[2]];
  return { at, eye, eye2, look, look2: look, fov };
}
