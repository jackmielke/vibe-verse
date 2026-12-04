/**
 * An apartment is data: a room style and a list of things in it.
 *
 * Everything in here is pure, so the same rules run in the browser, in a
 * test, and on whatever device a visitor opens a link on. Two rules hold it
 * together:
 *
 *  - **Everything that arrives is sanitised.** A share link, a friend's edit
 *    over the wire, a saved copy in localStorage: all of it goes through
 *    `sanitize`, which only keeps known kinds, clamps every number into the
 *    room, and caps the count. That is why a stranger's apartment can be
 *    drawn on anybody's machine.
 *  - **Placement is a pure function of where you point.** `placeAt` decides
 *    floor, wall, ceiling or tabletop, and the renderer only draws the answer.
 */
import { KINDS, KIND_ORDER, kindOf, WALL_PAINTS, FLOORS, VIEWS, type Kind, type View } from "./catalog";

/* ------------------------------------------------------------------ */
/* The room                                                           */
/* ------------------------------------------------------------------ */

/**
 * Half-width (x), half-depth (z) and height of the room, in metres.
 *
 * The Loft's numbers by default. Vibe Heights in /city sells three sizes of
 * home (`tiers.ts`), and every rule in this file (sanitising, placement,
 * collision) reads these fields at call time, so `setRoom` swaps the size
 * before a home is loaded or built and everything follows. Only one room is
 * ever open at once, which is what makes a module-level size safe.
 */
export const ROOM: { hx: number; hz: number; h: number } = { hx: 6, hz: 4.5, h: 3.6 };
/** The front door, on the south wall (z = +hz), centred here. */
export const DOOR: { x: number; w: number; h: number } = { x: 4.2, w: 1.1, h: 2.3 };

export type TierId = "studio" | "loft" | "penthouse";
/** Room sizes of the three Vibe Heights homes: half-width, half-depth, height. */
export const TIER_ROOMS: Record<TierId, [number, number, number]> = {
  studio: [4.2, 3.4, 3.1],
  loft: [6, 4.5, 3.6],
  penthouse: [8, 6, 4.4],
};
/** Which tier an apartment (or raw saved data) is. */
export function tierOf(a: unknown): TierId {
  const t = a && typeof a === "object" ? (a as { t?: unknown }).t : undefined;
  return t === "studio" || t === "penthouse" ? t : "loft";
}
/** Make the room the size of this tier. Call before sanitising or building a home of that tier. */
export function sizeRoomFor(t: TierId): void {
  const [hx, hz, h] = TIER_ROOMS[t];
  setRoom(hx, hz, h);
}
/** The tier the room is sized for right now. */
export function currentTier(): TierId {
  return ROOM.hx === TIER_ROOMS.studio[0] ? "studio" : ROOM.hx === TIER_ROOMS.penthouse[0] ? "penthouse" : "loft";
}

/** Resize the room (and move the door and the guest spawn with it). */
export function setRoom(hx: number, hz: number, h: number): void {
  ROOM.hx = hx; ROOM.hz = hz; ROOM.h = h;
  DOOR.x = hx - 1.8;
  ENTRY.x = DOOR.x; ENTRY.z = hz - 0.7;
}
export const GRID = 0.25;
export const MAX_ITEMS = 120;
/** How close to a wall an item may stand (its back to the wall). */
const WALL_GAP = 0.02;

export interface Item {
  /** Unique within this apartment. */
  i: number;
  /** Kind id from the catalog. */
  k: string;
  x: number;
  z: number;
  /** Height of the item's base: 0 on the floor, the tabletop for things on tables, centre height on walls. */
  y: number;
  /** Rotation in eighths of a turn (0..7). 0 faces +z (into the room from the north wall). */
  r: number;
  /** Colour or design index. */
  c: number;
  /** Switched on (lamps, the TV, the record player...). */
  o?: 1;
}

export interface Apartment {
  v: 1;
  name: string;
  wall: number;
  floor: number;
  view: View;
  /** Friends can move things too while the owner is home. */
  coop?: 1;
  /** A Vibe Heights home that is not Loft sized (`tiers.ts`). Absent means the Loft. */
  t?: "studio" | "penthouse";
  items: Item[];
}

/* ------------------------------------------------------------------ */
/* Sanitising                                                          */
/* ------------------------------------------------------------------ */

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const int = (v: unknown, lo: number, hi: number, d = lo) => clamp(Math.round(num(v, d)), lo, hi);

export function cleanName(s: unknown, fallback = "My Loft"): string {
  if (typeof s !== "string") return fallback;
  // Printable text only, no markup characters, one line.
  const t = s.replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 32);
  return t || fallback;
}

/** Keep a known thing, inside the room, with sane numbers. */
export function cleanItem(raw: unknown, id: number): Item | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const kind = typeof o.k === "string" ? kindOf(o.k) : undefined;
  if (!kind || kind.hidden) return null;
  const it: Item = {
    i: id,
    k: kind.id,
    x: num(o.x),
    z: num(o.z),
    y: num(o.y),
    r: int(o.r, 0, 7) ,
    c: int(o.c, 0, kind.colors.length - 1),
  };
  if (o.o === 1 || o.o === true) it.o = 1;
  const fitted = fitInRoom(it, kind);
  // Centimetres are plenty, and they make a share link lossless.
  fitted.x = Math.round(fitted.x * 100) / 100;
  fitted.z = Math.round(fitted.z * 100) / 100;
  fitted.y = Math.round(fitted.y * 100) / 100;
  return fitted;
}

/** Pull an item back inside the walls, and onto the right surface for its mount. */
export function fitInRoom(it: Item, kind = kindOf(it.k)!): Item {
  if (kind.mount === "wall") return snapToWall(it, it.x, it.z, kind);
  const [ex, ez] = extents(kind, it.r);
  it.x = clamp(it.x, -ROOM.hx + ex + WALL_GAP, ROOM.hx - ex - WALL_GAP);
  it.z = clamp(it.z, -ROOM.hz + ez + WALL_GAP, ROOM.hz - ez - WALL_GAP);
  if (kind.mount === "floor") it.y = 0;
  else if (kind.mount === "ceiling") { it.y = ROOM.h - 0.9; it.r = 0; }
  else it.y = clamp(it.y, 0, 2.5);
  return it;
}

export function sanitize(raw: unknown): Apartment {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const list = Array.isArray(o.items) ? o.items.slice(0, MAX_ITEMS) : [];
  const items: Item[] = [];
  for (const r of list) {
    const it = cleanItem(r, items.length + 1);
    if (it) items.push(it);
  }
  const view = VIEWS.some((v) => v.id === o.view) ? (o.view as View) : "sunset";
  const apt: Apartment = {
    v: 1,
    name: cleanName(o.name),
    wall: int(o.wall, 0, WALL_PAINTS.length - 1),
    floor: int(o.floor, 0, FLOORS.length - 1),
    view,
    items,
  };
  if (o.coop === 1 || o.coop === true) apt.coop = 1;
  if (o.t === "studio" || o.t === "penthouse") apt.t = o.t;
  return apt;
}

/* ------------------------------------------------------------------ */
/* Geometry                                                            */
/* ------------------------------------------------------------------ */

/** Angle in radians for an eighth-turn index. */
export const angleOf = (r: number) => (r * Math.PI) / 4;

/** Half-extents of a kind's footprint on the floor after rotation (an axis-aligned box around it). */
export function extents(kind: Kind, r: number): [number, number] {
  const a = angleOf(r);
  const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  const hw = kind.w / 2, hd = kind.d / 2;
  return [hw * c + hd * s, hw * s + hd * c];
}

export interface Box { x0: number; z0: number; x1: number; z1: number }
export function footprint(it: Item, kind = kindOf(it.k)!): Box {
  const [ex, ez] = extents(kind, it.r);
  return { x0: it.x - ex, z0: it.z - ez, x1: it.x + ex, z1: it.z + ez };
}
const overlaps = (a: Box, b: Box, pad = 0) => a.x0 < b.x1 - pad && a.x1 > b.x0 + pad && a.z0 < b.z1 - pad && a.z1 > b.z0 + pad;

/** Does this floor item overlap another solid floor item? (Rugs, wall and table things never clash.) */
export function clashes(apt: Apartment, it: Item): boolean {
  const kind = kindOf(it.k);
  if (!kind || kind.mount !== "floor" || !kind.solid) return false;
  const box = footprint(it, kind);
  if (doorBlocked(box)) return true;
  return apt.items.some((o) => {
    if (o.i === it.i) return false;
    const ok = kindOf(o.k);
    return !!ok && ok.mount === "floor" && ok.solid && overlaps(box, footprint(o, ok), 0.02);
  });
}

/** Keep the doorway clear, so nobody can be locked out of their own loft. */
export function doorBlocked(b: Box): boolean {
  return overlaps(b, { x0: DOOR.x - DOOR.w / 2, x1: DOOR.x + DOOR.w / 2, z0: ROOM.hz - 0.9, z1: ROOM.hz }, 0);
}

const snap = (v: number) => Math.round(v / GRID) * GRID;

/** Which wall is nearest a point: 0 north (windows), 1 east, 2 south (door), 3 west. */
export function nearestWall(x: number, z: number): 0 | 1 | 2 | 3 {
  const d = [z + ROOM.hz, ROOM.hx - x, ROOM.hz - z, x + ROOM.hx];
  let best = 0;
  for (let i = 1; i < 4; i++) if (d[i] < d[best]) best = i;
  return best as 0 | 1 | 2 | 3;
}

/**
 * The north wall is glass (the view), so wall things go on the other three.
 * Facing: r=0 faces +z (hung on the north wall), r=2 faces -x (east wall),
 * r=4 faces -z (south), r=6 faces +x (west).
 */
export function snapToWall(it: Item, x: number, z: number, kind = kindOf(it.k)!): Item {
  let w = nearestWall(x, z);
  if (w === 0) w = Math.abs(x) > ROOM.hx - 2 ? (x > 0 ? 1 : 3) : 2;
  const half = kind.w / 2 + 0.05;
  const off = kind.d / 2 + 0.01;
  if (w === 1 || w === 3) {
    it.x = w === 1 ? ROOM.hx - off : -ROOM.hx + off;
    it.z = clamp(snap(z), -ROOM.hz + half, ROOM.hz - half);
    it.r = w === 1 ? 6 : 2;
  } else {
    it.z = ROOM.hz - off;
    it.x = clamp(snap(x), -ROOM.hx + half, ROOM.hx - half);
    // Never over the door.
    if (Math.abs(it.x - DOOR.x) < DOOR.w / 2 + half && (it.y || kind.hang || 1.6) - kind.h / 2 < DOOR.h + 0.1) {
      it.x = it.x < DOOR.x ? DOOR.x - DOOR.w / 2 - half : Math.min(ROOM.hx - half, DOOR.x + DOOR.w / 2 + half);
      if (Math.abs(it.x - DOOR.x) < DOOR.w / 2 + half) it.x = DOOR.x - DOOR.w / 2 - half;
    }
    it.r = 4;
  }
  const hang = it.y > 0 ? it.y : kind.hang ?? 1.6;
  it.y = clamp(hang, kind.h / 2 + 0.3, ROOM.h - kind.h / 2 - 0.05);
  return it;
}

/**
 * The surface under a point, for things that sit on tables: the highest flat
 * top among floor items whose footprint contains it, or the floor.
 */
export function surfaceAt(apt: Apartment, x: number, z: number, ignore = -1): number {
  let best = 0;
  for (const o of apt.items) {
    if (o.i === ignore) continue;
    const k = kindOf(o.k);
    if (!k || k.top === undefined) continue;
    if (k.mount === "wall") {
      // A wall shelf: its top is centre + half its height... we treat the plank as at y.
      const b = footprint(o, k);
      if (x > b.x0 && x < b.x1 && z > b.z0 - 0.05 && z < b.z1 + 0.05) best = Math.max(best, o.y - k.h / 2 + 0.03);
      continue;
    }
    if (k.mount !== "floor") continue;
    const b = footprint(o, k);
    if (x > b.x0 + 0.05 && x < b.x1 - 0.05 && z > b.z0 + 0.05 && z < b.z1 - 0.05) best = Math.max(best, k.top);
  }
  return best;
}

/** Move an item to where the pointer is, by the rules of its mount. Returns the same item, changed. */
export function placeAt(apt: Apartment, it: Item, x: number, z: number): Item {
  const kind = kindOf(it.k)!;
  if (kind.mount === "wall") return snapToWall(it, x, z, kind);
  it.x = snap(x);
  it.z = snap(z);
  if (kind.mount === "surface") {
    it.x = Math.round(x * 20) / 20; // finer, tabletops are small
    it.z = Math.round(z * 20) / 20;
    it.y = surfaceAt(apt, it.x, it.z, it.i);
  }
  return fitInRoom(it, kind);
}

/** A free spot near a point for a new item, trying a spiral of grid cells. */
export function freeSpot(apt: Apartment, it: Item, x = 0, z = 0.5): Item {
  const kind = kindOf(it.k)!;
  if (kind.mount === "wall") return placeAt(apt, it, x, ROOM.hz);
  if (kind.mount === "surface") {
    // Put it on the first table-like thing that has room, else the floor near the middle.
    for (const o of apt.items) {
      const k = kindOf(o.k);
      if (!k || k.top === undefined || k.mount !== "floor") continue;
      const taken = apt.items.some((p) => p.i !== it.i && kindOf(p.k)?.mount === "surface" && Math.hypot(p.x - o.x, p.z - o.z) < 0.3);
      if (!taken) return placeAt(apt, it, o.x, o.z);
    }
    return placeAt(apt, it, x, z);
  }
  for (let ring = 0; ring < 14; ring++) {
    for (let a = 0; a < Math.max(1, ring * 6); a++) {
      const t = (a / Math.max(1, ring * 6)) * Math.PI * 2;
      placeAt(apt, it, x + Math.cos(t) * ring * 0.5, z + Math.sin(t) * ring * 0.5);
      if (!clashes(apt, it)) return it;
    }
  }
  return placeAt(apt, it, x, z);
}

export function nextId(apt: Apartment): number {
  return apt.items.reduce((m, it) => Math.max(m, it.i), 0) + 1;
}

/** Things on top of a table move with it. Returns the ids that sit on `base`. */
export function riders(apt: Apartment, base: Item): number[] {
  const k = kindOf(base.k);
  if (!k || k.top === undefined || k.mount !== "floor") return [];
  const b = footprint(base, k);
  return apt.items
    .filter((o) => o.i !== base.i && kindOf(o.k)?.mount === "surface" && Math.abs(o.y - k.top!) < 0.02 && o.x > b.x0 && o.x < b.x1 && o.z > b.z0 && o.z < b.z1)
    .map((o) => o.i);
}

/* ------------------------------------------------------------------ */
/* Walking                                                             */
/* ------------------------------------------------------------------ */

/** Push a walker of radius `rad` out of walls and solid furniture. */
export function collide(apt: Apartment, x: number, z: number, rad = 0.28): [number, number] {
  x = clamp(x, -ROOM.hx + rad, ROOM.hx - rad);
  z = clamp(z, -ROOM.hz + rad, ROOM.hz - rad);
  for (let pass = 0; pass < 2; pass++) {
    for (const o of apt.items) {
      const k = kindOf(o.k);
      if (!k || !k.solid || k.mount !== "floor") continue;
      const b = footprint(o, k);
      const cx = clamp(x, b.x0, b.x1), cz = clamp(z, b.z0, b.z1);
      const dx = x - cx, dz = z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= rad * rad) continue;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        x = cx + (dx / d) * rad;
        z = cz + (dz / d) * rad;
      } else {
        // Inside the box: leave by the nearest side.
        const opts: Array<[number, number, number]> = [
          [x - b.x0, b.x0 - rad, z], [b.x1 - x, b.x1 + rad, z],
        ];
        const l = x - b.x0, r = b.x1 - x, f = z - b.z0, bk = b.z1 - z;
        const m = Math.min(l, r, f, bk);
        if (m === l) x = b.x0 - rad; else if (m === r) x = b.x1 + rad; else if (m === f) z = b.z0 - rad; else z = b.z1 + rad;
        void opts;
      }
    }
  }
  return [clamp(x, -ROOM.hx + rad, ROOM.hx - rad), clamp(z, -ROOM.hz + rad, ROOM.hz - rad)];
}

/** Where a guest appears: just inside the front door. */
export const ENTRY: { x: number; z: number; readonly yaw: number } = { x: DOOR.x, z: ROOM.hz - 0.7, yaw: Math.PI };

/* ------------------------------------------------------------------ */
/* The first apartment                                                 */
/* ------------------------------------------------------------------ */

/** Furnished, so the first thing anybody sees is a home and not a box. */
export function starter(name = "My Loft"): Apartment {
  const raw = {
    name,
    wall: 0,
    floor: 0,
    view: "sunset",
    items: [
      { k: "rug_rect", x: -1.5, z: 0.25, c: 0 },
      { k: "sofa", x: -1.5, z: 1.5, r: 4, c: 1 },
      { k: "coffee_table", x: -1.5, z: 0.25, c: 0 },
      { k: "tv_stand", x: -1.5, z: -1.6, r: 0, c: 1 },
      { k: "armchair", x: -3.4, z: 0.25, r: 2, c: 0 },
      { k: "floor_lamp", x: -3.4, z: 1.5, c: 0, o: 1 },
      { k: "monstera", x: 0.5, z: 1.7, c: 1 },
      { k: "bed", x: 4.6, z: -2.9, r: 0, c: 0 },
      { k: "side_table", x: 3.45, z: -3.9, c: 0 },
      { k: "table_lamp", x: 3.45, z: -3.9, y: 0.55, c: 0, o: 1 },
      { k: "bookshelf", x: -5.75, z: -2.6, r: 2, c: 1 },
      { k: "desk", x: 2.0, z: 3.95, r: 4, c: 3 },
      { k: "gaming_chair", x: 2.0, z: 3.25, r: 0, c: 1 },
      { k: "record_player", x: 1.7, z: 3.95, y: 0.75, c: 1 },
      { k: "fiddle", x: -5.4, z: 3.9, c: 0 },
      { k: "neon", x: -1.5, z: ROOM.hz, y: 2.2, c: 0, o: 1 },
      { k: "poster", x: 5.9, z: 1.5, y: 1.75, c: 1 },
      { k: "clock", x: -5.9, z: 1.0, y: 2.2, c: 0 },
      { k: "cat", x: -0.6, z: 0.2, r: 3, c: 0 },
      { k: "flowers", x: -1.2, z: 0.25, y: 0.42, c: 0 },
    ],
  };
  return sanitize(raw);
}

/* ------------------------------------------------------------------ */
/* Share links                                                         */
/* ------------------------------------------------------------------ */

/*
 * A link carries the whole apartment, so a friend sees it the instant they
 * open it, even when the owner is offline and nothing is saved anywhere.
 * Compact arrays, then deflate, then base64url, in the URL's fragment (so it
 * never reaches a server log). About 300 characters for a furnished loft.
 */

type Packed = [1, string, number, number, number, number, Array<number[]>] | [1, string, number, number, number, number, Array<number[]>, number];
const PACK_TIERS = ["", "studio", "penthouse"] as const;

export function pack(apt: Apartment): Packed {
  const out: Packed = [
    1,
    apt.name,
    apt.wall,
    apt.floor,
    Math.max(0, VIEWS.findIndex((v) => v.id === apt.view)),
    apt.coop ? 1 : 0,
    apt.items.map((it) => {
      const row = [KIND_ORDER.indexOf(it.k), Math.round(it.x * 100), Math.round(it.z * 100), Math.round(it.y * 100), it.r, it.c];
      if (it.o) row.push(1);
      return row;
    }),
  ];
  if (apt.t) out.push(PACK_TIERS.indexOf(apt.t));
  return out;
}

export function unpack(p: unknown): Apartment {
  if (!Array.isArray(p) || p[0] !== 1) return sanitize({});
  const rows = Array.isArray(p[6]) ? p[6] : [];
  const t = PACK_TIERS[num(p[7])] || undefined;
  // A link to a Studio or a Penthouse opens a room that size (one room is open at a time).
  sizeRoomFor(t ?? "loft");
  return sanitize({
    name: p[1],
    wall: p[2],
    floor: p[3],
    view: VIEWS[num(p[4])]?.id,
    coop: p[5] === 1,
    t,
    items: rows.map((r: unknown) => {
      if (!Array.isArray(r)) return null;
      return { k: KIND_ORDER[num(r[0], -1)], x: num(r[1]) / 100, z: num(r[2]) / 100, y: num(r[3]) / 100, r: r[4], c: r[5], o: r[6] === 1 };
    }),
  });
}

const b64url = {
  enc(bytes: Uint8Array): string {
    let s = "";
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  },
  dec(s: string): Uint8Array {
    const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
    const out = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
    return out;
  },
};

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

/** `z.` + deflated, or `j.` + plain JSON where the browser has no CompressionStream. */
export async function encodeShare(apt: Apartment): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(pack(apt)));
  try {
    if (typeof CompressionStream !== "undefined") return "z." + b64url.enc(await pipe(json, new CompressionStream("deflate-raw")));
  } catch { /* fall through */ }
  return "j." + b64url.enc(json);
}

export async function decodeShare(code: string): Promise<Apartment | null> {
  try {
    const [tag, body] = [code.slice(0, 2), code.slice(2)];
    let bytes = b64url.dec(body);
    if (tag === "z.") bytes = await pipe(bytes, new DecompressionStream("deflate-raw"));
    else if (tag !== "j.") return null;
    if (bytes.length > 64_000) return null;
    return unpack(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return null;
  }
}

/** A stable flat number for the door plate, like "Loft 4B". */
export function unitLabel(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return `${(h % 24) + 2}${"ABCDEFGH"[(h >>> 8) % 8]}`;
}

export function newAptId(): string {
  const A = "abcdefghjkmnpqrstuvwxyz23456789";
  let s = "";
  const r = new Uint32Array(10);
  (globalThis.crypto ?? { getRandomValues: (a: Uint32Array) => a.map(() => Math.random() * 2 ** 32) }).getRandomValues(r);
  for (let i = 0; i < 10; i++) s += A[r[i] % A.length];
  return s;
}

export function isAptId(s: unknown): s is string {
  return typeof s === "string" && /^[a-z0-9]{6,16}$/.test(s);
}

export { KINDS };
