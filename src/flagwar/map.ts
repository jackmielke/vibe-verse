/**
 * FLAG WAR — the archipelago.
 *
 * Islands are never circles. Each one is a polar blob with a big low-frequency
 * wobble (peanuts, kidneys, long thin spits) plus a little high-frequency
 * squiggle along the coast, then stretched and turned. They are scattered by
 * rejection sampling so none overlap, and linked by sea lanes to their nearest
 * neighbours, with a spanning tree on top so the map is always one piece.
 */
import { islandName, pickLand, rng, type Land } from "./data";

export const MAP_W = 1600;
export const MAP_H = 1000;

export interface Island {
  id: number;
  name: string;
  x: number;
  y: number;
  /** coastline, absolute map coordinates */
  pts: [number, number][];
  /** rough radius */
  r: number;
  land: Land;
  links: number[];
}

export type MapSize = "small" | "medium" | "large";
export const SIZE_COUNT: Record<MapSize, number> = { small: 18, medium: 26, large: 34 };

function blob(r: () => number, cx: number, cy: number, R: number): [number, number][] {
  const N = 84;
  const harmonics: { k: number; a: number; p: number }[] = [];
  // big shape: 2 and 3 lobes make peanuts and kidneys
  harmonics.push({ k: 2, a: 0.08 + r() * 0.22, p: r() * 6.28 });
  harmonics.push({ k: 3, a: r() * 0.2, p: r() * 6.28 });
  harmonics.push({ k: 4, a: r() * 0.1, p: r() * 6.28 });
  harmonics.push({ k: 5, a: r() * 0.08, p: r() * 6.28 });
  // squiggle: some islands get a much wigglier coast
  const wiggly = r() < 0.6;
  harmonics.push({ k: 7 + Math.floor(r() * 3), a: (wiggly ? 0.1 : 0.04) * (0.5 + r()), p: r() * 6.28 });
  harmonics.push({ k: 11 + Math.floor(r() * 4), a: (wiggly ? 0.06 : 0.02) * (0.5 + r()), p: r() * 6.28 });
  const stretch = 1 + r() * 0.8;
  const rot = r() * Math.PI;
  const cr = Math.cos(rot);
  const sr = Math.sin(rot);
  const pts: [number, number][] = [];
  for (let i = 0; i < N; i++) {
    const t = (i / N) * Math.PI * 2;
    let m = 1;
    for (const h of harmonics) m += h.a * Math.sin(h.k * t + h.p);
    m = Math.max(0.35, m);
    const lx = Math.cos(t) * R * m * Math.sqrt(stretch);
    const ly = (Math.sin(t) * R * m) / Math.sqrt(stretch);
    pts.push([cx + lx * cr - ly * sr, cy + lx * sr + ly * cr]);
  }
  return pts;
}

function gap(a: Island, b: Island): number {
  let best = Infinity;
  for (let i = 0; i < a.pts.length; i += 2) {
    const [ax, ay] = a.pts[i];
    for (let j = 0; j < b.pts.length; j += 2) {
      const dx = ax - b.pts[j][0];
      const dy = ay - b.pts[j][1];
      const d = dx * dx + dy * dy;
      if (d < best) best = d;
    }
  }
  return Math.sqrt(best);
}

/** Centroid of the polygon, which is where the flag goes. */
function centroid(pts: [number, number][]): [number, number] {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    const f = x0 * y1 - x1 * y0;
    a += f;
    cx += (x0 + x1) * f;
    cy += (y0 + y1) * f;
  }
  a *= 0.5;
  return [cx / (6 * a), cy / (6 * a)];
}

export function makeMap(seed: number, size: MapSize): Island[] {
  const r = rng(seed);
  const want = SIZE_COUNT[size];
  const scale = size === "small" ? 1.15 : size === "large" ? 0.86 : 1;
  const placed: { x: number; y: number; R: number }[] = [];
  let tries = 0;
  while (placed.length < want && tries < 6000) {
    tries++;
    const big = r() < 0.18;
    const R = (big ? 70 + r() * 30 : 34 + r() * 34) * scale;
    const x = 70 + R + r() * (MAP_W - 140 - 2 * R);
    const y = 70 + R + r() * (MAP_H - 140 - 2 * R);
    let ok = true;
    for (const p of placed) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < (p.R + R) * 1.45 + 26) {
        ok = false;
        break;
      }
    }
    if (ok) placed.push({ x, y, R });
  }
  const used = new Set<string>();
  const islands: Island[] = placed.map((p, id) => {
    const pts = blob(r, p.x, p.y, p.R);
    const [cx, cy] = centroid(pts);
    return { id, name: islandName(r, used), x: cx, y: cy, pts, r: p.R, land: pickLand(r), links: [] };
  });

  // sea lanes
  const n = islands.length;
  const g: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) g[i][j] = g[j][i] = gap(islands[i], islands[j]);
  const link = (i: number, j: number) => {
    if (i === j || islands[i].links.includes(j)) return;
    islands[i].links.push(j);
    islands[j].links.push(i);
  };
  const LANE = 125 * scale;
  for (let i = 0; i < n; i++) {
    const near = [...Array(n).keys()].filter((j) => j !== i).sort((a, b) => g[i][a] - g[i][b]);
    for (const j of near) if (g[i][j] < LANE) link(i, j);
    // everyone gets at least two neighbours
    for (const j of near.slice(0, 2)) link(i, j);
  }
  // drop lanes that cross straight over a third island (looks wrong, plays wrong)
  for (const a of islands) {
    a.links = a.links.filter((bId) => {
      const b = islands[bId];
      if (a.links.length <= 2 && b.links.length <= 2) return true;
      for (const c of islands) {
        if (c.id === a.id || c.id === b.id) continue;
        const t = Math.max(0, Math.min(1, ((c.x - a.x) * (b.x - a.x) + (c.y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2)));
        const px = a.x + t * (b.x - a.x);
        const py = a.y + t * (b.y - a.y);
        if (Math.hypot(px - c.x, py - c.y) < c.r * 0.7 && t > 0.1 && t < 0.9) return false;
      }
      return true;
    });
  }
  // make the filter symmetric
  const keep = islands.map((a) => a.links.filter((b) => islands[b].links.includes(a.id)));
  islands.forEach((a, i) => { a.links = keep[i]; });
  // spanning tree so the archipelago is one piece
  const reach = (): Set<number> => {
    const seen = new Set([0]);
    const q = [0];
    while (q.length) for (const k of islands[q.pop()!].links) if (!seen.has(k)) { seen.add(k); q.push(k); }
    return seen;
  };
  for (let inTree = reach(); inTree.size < n; inTree = reach()) {
    let best: [number, number] = [0, 0];
    let bd = Infinity;
    for (const i of inTree) for (let j = 0; j < n; j++) if (!inTree.has(j) && g[i][j] < bd) { bd = g[i][j]; best = [i, j]; }
    link(best[0], best[1]);
  }
  return islands;
}

/** Point-in-polygon for taps. */
export function hitIsland(islands: Island[], x: number, y: number): Island | null {
  for (const isl of islands) {
    if (Math.hypot(isl.x - x, isl.y - y) > isl.r * 2.2) continue;
    let inside = false;
    const p = isl.pts;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      if ((p[i][1] > y) !== (p[j][1] > y) && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) inside = !inside;
    }
    if (inside) return isl;
  }
  // forgiving: nearest centre within its radius
  let best: Island | null = null;
  let bd = Infinity;
  for (const isl of islands) {
    const d = Math.hypot(isl.x - x, isl.y - y);
    if (d < isl.r * 1.1 && d < bd) { bd = d; best = isl; }
  }
  return best;
}
