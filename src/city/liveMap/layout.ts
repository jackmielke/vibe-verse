/**
 * The live map's numbers and pure helpers: no DOM, no three, so every rule
 * here is tested in `src/test/cityLiveMap.test.ts`.
 *
 * Map space: +x is east (right) and -z is north (up), the way the city is
 * laid out top-down. One metre is `scale` pixels.
 */

/** How far out the painted base map reaches from the plaza, metres. */
export const MAP_EXTENT = 1060;
/** Minimap radius in world metres at its default zoom. */
export const MINI_RANGE = 140;
/** Above this a player is in the sky worlds (Vibe Island, the moon, Mars...). */
export const SKY_Y = 60;
/** Below this a player is under the sea or underground. */
export const UNDER_Y = -12;

/** Bright, easy to tell apart on dark water, none of them the player's own white. */
export const PLAYER_COLORS = [
  "#ff5d73", "#ffb23f", "#ffe15a", "#7dff8a", "#3fe0d0",
  "#5aa8ff", "#a78bff", "#ff7de9", "#ff8a4c", "#b6ff5a",
];

export function hashId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** One colour per player, the same on every device (it comes from their id). */
export function colorFor(id: string): string {
  return PLAYER_COLORS[hashId(id) % PLAYER_COLORS.length];
}

/** Eight-way compass word for a step of (dx, dz) in world metres. */
export function compass(dx: number, dz: number): string {
  if (Math.hypot(dx, dz) < 1e-6) return "";
  // atan2 with north = -z, east = +x, clockwise.
  const deg = (Math.atan2(dx, -dz) * 180) / Math.PI;
  const i = Math.round(((deg + 360) % 360) / 45) % 8;
  return ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][i];
}

/** "35 m", "1.2 km". */
export function distanceLabel(m: number): string {
  if (m < 995) return `${Math.max(1, Math.round(m / 5) * 5)} m`;
  return `${(m / 1000).toFixed(1)} km`;
}

export type Layer = "ground" | "sky" | "under";
export function layerOf(y: number): Layer {
  return y > SKY_Y ? "sky" : y < UNDER_Y ? "under" : "ground";
}

export interface Place { name: string; x: number; z: number; y?: number }

/**
 * Where somebody is, in words: the nearest named place within `within`
 * metres, and whether they are up in the sky or down below.
 */
export function whereLabel(x: number, y: number, z: number, places: readonly Place[], within = 90): string {
  const layer = layerOf(y);
  let best: Place | null = null;
  let bestD = within;
  for (const p of places) {
    // A place in the sky only describes somebody in the sky, and so on.
    if (p.y !== undefined && layerOf(p.y) !== layer) continue;
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < bestD) { bestD = d; best = p; }
  }
  if (best) return `at ${shortName(best.name)}`;
  if (layer === "sky") return "up in the sky";
  if (layer === "under") return y < -100 ? "deep underground" : "under the sea";
  return "";
}

/** "Vibe Circus (the big top)" reads as "Vibe Circus" on a map. */
export function shortName(name: string): string {
  return name.replace(/\s*\(.*\)\s*$/, "").replace(/ Spawn$/, "").trim();
}

export interface View {
  /** World point at the centre of the view. */
  cx: number;
  cz: number;
  /** Pixels per metre. */
  scale: number;
  /** Radians the map is turned (minimap: so the camera's forward is up). */
  rot: number;
  /** View size in pixels. */
  w: number;
  h: number;
}

/** World (x, z) to view pixels. */
export function toView(v: View, x: number, z: number): [number, number] {
  const dx = (x - v.cx) * v.scale;
  const dz = (z - v.cz) * v.scale;
  const c = Math.cos(v.rot), s = Math.sin(v.rot);
  return [v.w / 2 + dx * c - dz * s, v.h / 2 + dx * s + dz * c];
}

/** View pixels back to world (x, z). */
export function fromView(v: View, px: number, py: number): [number, number] {
  const ux = px - v.w / 2, uy = py - v.h / 2;
  const c = Math.cos(-v.rot), s = Math.sin(-v.rot);
  return [v.cx + (ux * c - uy * s) / v.scale, v.cz + (ux * s + uy * c) / v.scale];
}

/**
 * Turn the minimap so the way the camera looks is up. `fx, fz` is the
 * camera's forward on the ground.
 */
export function headingRot(fx: number, fz: number): number {
  if (Math.hypot(fx, fz) < 1e-6) return 0;
  // Rotating by -atan2(fx, -fz) brings forward onto (0, -1), screen up.
  return -Math.atan2(fx, -fz);
}

/**
 * Pin a point to a circle's rim when it is outside it, for the minimap's
 * "they are that way" markers. Returns the pixel and whether it was pinned.
 */
export function pinToRim(px: number, py: number, cx: number, cy: number, r: number): { x: number; y: number; pinned: boolean } {
  const dx = px - cx, dy = py - cy;
  const d = Math.hypot(dx, dy);
  if (d <= r) return { x: px, y: py, pinned: false };
  return { x: cx + (dx / d) * r, y: cy + (dy / d) * r, pinned: true };
}

/** Clamp a full-map view so the base map never scrolls off entirely. */
export function clampView(v: View, minScale: number, maxScale: number): View {
  const scale = Math.min(maxScale, Math.max(minScale, v.scale));
  const lim = MAP_EXTENT;
  return { ...v, scale, cx: Math.max(-lim, Math.min(lim, v.cx)), cz: Math.max(-lim, Math.min(lim, v.cz)) };
}

/** Initials for a dot: "Maya" -> "M", "dj flux" -> "DF". */
export function initials(name: string): string {
  const parts = name.replace(/^👤\s*/, "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  const s = parts.length > 1 ? parts[0][0] + parts[1][0] : parts[0][0];
  return [...s].slice(0, 2).join("").toUpperCase();
}

/** Where to drop somebody who asked to go to a friend: beside them, not on them. */
export function besideSpot(x: number, z: number, fromX: number, fromZ: number, gap = 2.5): [number, number] {
  const dx = fromX - x, dz = fromZ - z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-3) return [x + gap, z];
  return [x + (dx / d) * gap, z + (dz / d) * gap];
}
