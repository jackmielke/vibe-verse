/**
 * Walking about in a photoreal room: sliding off the furniture, what is in
 * reach, and a way round for the guests. Pure: no three, no DOM. A room hands
 * over its numbers (`RoomShape`) and gets back everything the engine asks.
 */
export const BODY = 0.24;
export interface RoomBox { x0: number; x1: number; z0: number; z1: number; h: number }
/** Things you walk round: boxes [x0, z0, x1, z1], or round ones with r. */
export type Solid = { box: [number, number, number, number] } | { x: number; z: number; r: number };
export type SpotKind = "piano" | "bar" | "sit" | "read" | "door" | "lamp" | "desk";
export interface Spot { id: string; kind: SpotKind; x: number; z: number; r: number; verb: string; /** What the same key does while the music plays. */ shut?: string; /** What you hear when you use it. */ sound?: "song"; /** Of a door: the room behind it, or out if left out. */ to?: string; look?: [number, number, number]; /** A piece of the First Drawing hidden here (src/mystery), and what you see as you find it. */ piece?: string; pieceLine?: string; seat?: { x: number; y: number; z: number; yaw: number }; lines?: string[] }
export interface Shot { a: [number, number, number]; at: [number, number, number]; b: [number, number, number]; bt: [number, number, number]; fov: number; s: number; blue?: number }
/**
 * Where a guest may sit: the hips' place, the seat's top, which way they face
 * (as x, z) and where they stand to sit down.
 */
export interface GuestSeat { id: string; x: number; z: number; top: number; to: [number, number]; from: [number, number]; keys?: boolean }
export interface RoomShape {
  room: RoomBox; start: { x: number; z: number }; solids: Solid[]; spots: Spot[];
  /** Where guests may wander off to. Everywhere, if left out. */ stroll?(x: number, z: number): boolean;
  /** For a room that is not a box: puts a body back inside its walls. */ keepIn?(x: number, z: number): { x: number; z: number };
}
export interface Nav {
  settleAt(x: number, z: number): { x: number; z: number }; clear(x: number, z: number, slack?: number): boolean; nearSpot(x: number, z: number, yaw: number): Spot | null;
  route(ax: number, az: number, bx: number, bz: number): { x: number; z: number }[]; placeFor(x: number, z: number, yaw: number, others: { x: number; z: number }[]): { x: number; z: number }; strollTo(r1: number, r2: number): { x: number; z: number };
}

/** Which way a yaw looks: 0 is out to sea, positive turns right, towards the bar. */
export const facing = (yaw: number) => ({ x: -Math.cos(yaw), z: -Math.sin(yaw) });
export const yawTo = (fx: number, fz: number, tx: number, tz: number) => Math.atan2(-(tz - fz), -(tx - fx));

export function makeNav(d: RoomShape): Nav {
  const { room, start, solids, spots } = d; const stroll = d.stroll ?? (() => true);

  /** Slides a body out of whatever it walked into. */
  function settleAt(x: number, z: number): { x: number; z: number } {
    for (let pass = 0; pass < 4; pass++) {
      for (const s of solids) {
        if ("r" in s) {
          const dx = x - s.x, dz = z - s.z, l = Math.hypot(dx, dz), m = s.r + BODY;
          if (l < m) { const k = l > 1e-4 ? m / l : 0; if (k) { x = s.x + dx * k; z = s.z + dz * k; } else x = s.x + m; }
        } else {
          const [a, b, c, e] = s.box; const l = x - (a - BODY), r = c + BODY - x, t = z - (b - BODY), o = e + BODY - z;
          if (l > 0 && r > 0 && t > 0 && o > 0) { const m = Math.min(l, r, t, o); if (m === l) x -= l; else if (m === r) x += r; else if (m === t) z -= t; else z += o; }
        }
      }
      x = Math.max(room.x0 + BODY + 0.12, Math.min(room.x1 - BODY - 0.05, x)); z = Math.max(room.z0 + BODY + 0.05, Math.min(room.z1 - BODY - 0.05, z)); if (d.keepIn) { const q = d.keepIn(x, z); x = q.x; z = q.z; }
    }
    return { x, z };
  }
  function clear(x: number, z: number, slack = 0): boolean {
    if (x < room.x0 + BODY || x > room.x1 - BODY || z < room.z0 + BODY || z > room.z1 - BODY) return false; if (d.keepIn) { const q = d.keepIn(x, z); if (Math.hypot(q.x - x, q.z - z) > 1e-6 + slack) return false; }
    return solids.every((s) => ("r" in s ? Math.hypot(x - s.x, z - s.z) > s.r + BODY - slack : !(x > s.box[0] - BODY + slack && x < s.box[2] + BODY - slack && z > s.box[1] - BODY + slack && z < s.box[3] + BODY - slack)));
  }

  function nearSpot(x: number, z: number, yaw: number): Spot | null {
    const f = facing(yaw); let best: Spot | null = null, top = 0;
    for (const s of spots) {
      const d = Math.hypot(x - s.x, z - s.z); if (d > s.r + 0.35) continue;
      const l = s.look ?? [s.x, 1, s.z]; const n = Math.hypot(l[0] - x, l[2] - z) || 1; const c = ((l[0] - x) * f.x + (l[2] - z) * f.z) / n;
      const v = c * 1.2 - d * 0.35 + 0.5; if (c > 0.35 && v > top) { top = v; best = s; }
    }
    return best;
  }

  const CELL = 0.2, NX = Math.round((room.x1 - room.x0) / CELL), NZ = Math.round((room.z1 - room.z0) / CELL);
  const cellOf = (x: number, z: number) => Math.max(0, Math.min(NX, Math.round((x - room.x0) / CELL))) + Math.max(0, Math.min(NZ, Math.round((z - room.z0) / CELL))) * (NX + 1);
  const spotOf = (c: number) => ({ x: room.x0 + (c % (NX + 1)) * CELL, z: room.z0 + Math.floor(c / (NX + 1)) * CELL });
  let walkable: Uint8Array | null = null;
  /** The floor you can get to from the door, on a 20 cm grid. */
  function floorGrid(): Uint8Array {
    if (walkable) return walkable; const g = new Uint8Array((NX + 1) * (NZ + 1)); const q = [cellOf(start.x, start.z)]; g[q[0]] = 1;
    while (q.length) { const c = q.pop()!; for (const n of around(c)) { const p = spotOf(n); if (!g[n] && clear(p.x, p.z)) { g[n] = 1; q.push(n); } } }
    return (walkable = g);
  }
  function around(c: number): number[] { const i = c % (NX + 1), j = Math.floor(c / (NX + 1)); const o: number[] = []; if (i > 0) o.push(c - 1); if (i < NX) o.push(c + 1); if (j > 0) o.push(c - NX - 1); if (j < NZ) o.push(c + NX + 1); return o; }
  const nearestFloor = (x: number, z: number): number => { const g = floorGrid(); let best = -1, d = Infinity; for (let c = 0; c < g.length; c++) if (g[c]) { const p = spotOf(c), e = (p.x - x) ** 2 + (p.z - z) ** 2; if (e < d) { d = e; best = c; } } return best; };
  const seen = (ax: number, az: number, bx: number, bz: number): boolean => { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.08); for (let i = 1; i < n; i++) if (!clear(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n)) return false; return true; };
  /** A way round the furniture, corners only. Empty when there is none. */
  function route(ax: number, az: number, bx: number, bz: number): { x: number; z: number }[] {
    const g = floorGrid(), a = nearestFloor(ax, az), b = nearestFloor(bx, bz); const from = new Int32Array(g.length).fill(-1); from[b] = b; let edge = [b];
    while (edge.length && from[a] < 0) { const next: number[] = []; for (const c of edge) for (const n of around(c)) if (g[n] && from[n] < 0) { from[n] = c; next.push(n); } edge = next; }
    if (from[a] < 0) return []; const path = [spotOf(a)]; for (let c = a; c !== b; ) { c = from[c]; path.push(spotOf(c)); }
    const out: { x: number; z: number }[] = []; let i = 0; while (i < path.length - 1) { let j = path.length - 1; while (j > i + 1 && !seen(path[i].x, path[i].z, path[j].x, path[j].z)) j--; out.push(path[j]); i = j; }
    if (!out.length) out.push(path[0]); return out;
  }
  /** Where somebody should appear so that you see it happen: ahead of you, on open floor, not on top of anybody. */
  function placeFor(x: number, z: number, yaw: number, others: { x: number; z: number }[]): { x: number; z: number } {
    const g = floorGrid(), f = facing(yaw); let best = { x: start.x, z: start.z }, low = Infinity;
    for (let c = 0; c < g.length; c++) {
      if (!g[c]) continue; const p = spotOf(c); if (!clear(p.x, p.z, -0.1)) continue; const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz); if (d < 1.2) continue;
      const off = Math.acos(Math.max(-1, Math.min(1, (dx * f.x + dz * f.z) / d))); let s = Math.abs(d - 2.5) * 0.7 + off * 2.2; for (const o of others) { const e = Math.hypot(p.x - o.x, p.z - o.z); if (e < 1.1) s += (1.1 - e) * 6; }
      if (s < low) { low = s; best = p; }
    }
    return best;
  }
  /** Open floor to wander to: roll is two numbers from 0 to 1. */
  function strollTo(r1: number, r2: number): { x: number; z: number } {
    const g = floorGrid(); const open: number[] = []; for (let c = 0; c < g.length; c++) if (g[c]) { const p = spotOf(c); if (clear(p.x, p.z, -0.16) && stroll(p.x, p.z)) open.push(c); }
    const p = spotOf(open[Math.min(open.length - 1, Math.floor(r1 * open.length))]); return { x: p.x + (r2 - 0.5) * 0.1, z: p.z };
  }
  return { settleAt, clear, nearSpot, route, placeFor, strollTo };
}
