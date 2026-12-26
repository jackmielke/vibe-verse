/**
 * The Vibe Metro: a subway under Vibe City, and what is at the end of it.
 *
 * Everything down here sits at y = METRO_Y (-160), below the line where the
 * street plate stops holding you up (`UNDERWORLD_Y` in collision.ts), so the
 * floors are ordinary `WorldBox`es and walking, jumping and benches all just
 * work. Nobody walks between the surface and the platforms: the kiosks and
 * the hatch move you, behind a quick fade, like a cut in a film.
 *
 *  - Plaza station, under the plaza: violet tiles, a concourse, an escalator
 *    up to the kiosk on the plaza's south-east corner.
 *  - Pier station, under the bay end of town: an island platform between two
 *    tracks, stairs up to the kiosk on the beach by the ferry pier.
 *  - The Vibe Line shuttles between those two on the city clock
 *    (`schedule.ts`), so everybody sees the same train.
 *  - The Ghost Line leaves from the far side of Pier's island platform. The
 *    boards say "not in service". A translucent train runs it anyway, to a
 *    station that is not on the map: an abandoned platform under The Rock.
 *  - Set the old clock there to midnight and the wall beside it slides up on
 *    The Hollow: a cave HQ with a waterfall, a turntable with a car on it,
 *    a wall of monitors watching the city, suits in glass, a giant Vibe Coin,
 *    bats in the roof and a cage lift up to a rusty hatch on The Rock.
 *
 * No real lights (the Glitch Guard rule): every glow is emissive or basic.
 */
import { findPiece, hasPiece } from "@/mystery/firstDrawing";
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";
import type { Bench } from "../seats";
import { canvas, merge, signTexture, tex } from "../landmarks/common";
import { boardLine, GHOST_LINE, trainAt, VIBE_LINE, type MetroLine, type TrainState } from "./schedule";

export { trainAt, VIBE_LINE, GHOST_LINE, boardLine } from "./schedule";

/** Platform level, world metres. */
export const METRO_Y = -160;
const Y0 = METRO_Y;

/** Track centre lines (world z). */
const ZA = 0;
const ZG = 13;
/** Rooms, world x/z. */
const PLAZA = { x0: -32, x1: 32, z0: -4, z1: 24, h: 8 };
const PIER = { x0: -162, x1: -98, z0: -4, z1: 17, h: 8 };
const ROCK = { x0: -292, x1: -228, z0: 9, z1: 27, h: 7 };
const LAIR = { x0: -320, x1: -200, z0: 27, z1: 97, h: 24 };
const PASSAGE = { x0: -98, x1: -86, z0: 3.5, z1: 8.5 };
const TUNNEL_H = 5.5;
const DOOR = { x0: -262, x1: -258, h: 3.6 };
const TURNTABLE = { x: -262, z: 58, r: 7 };
const DECK = { x0: -285, x1: -235, z0: 82, z1: 96, top: 1.6 };
const CHAIR = { x: -260, z: 87.5 };
const COIN = { x: -214, z: 88 };
const LIFT = { x: -310, z: 34 };
const CLOCK = { x: -252, y: 2.6, z: 26.85 };

/** Surface: the kiosks and the hatch, world coordinates. */
// In the plaza's south-east corner, off the arrival view (it was at 8, 8).
const KIOSK_PLAZA = { x: 10, y: 0, z: 10.8 };
const KIOSK_PIER = { x: -184, y: 0.9, z: -164 };
const HATCH = { x: -336, y: 4.2, z: -289 };

const CAR_L = 13;
const CAR_GAP = 0.7;
const CAR_W = 3;
const CAR_H = 3.3;

export type MetroAction =
  | "down-plaza"
  | "down-pier"
  | "down-hatch"
  | "up-plaza"
  | "up-pier"
  | "up-rock"
  | "board"
  | "clock"
  | "watch"
  | "cruiser"
  | "coin"
  | "scrap";

export interface MetroUi {
  /** Under the city (anywhere in the metro or The Hollow). */
  below: boolean;
  /** Where you are, for the card: "Plaza station". Null on the surface away from a kiosk. */
  place: string | null;
  /** Departure board lines for this station. */
  boards: string[];
  action: { kind: MetroAction; emoji: string; label: string } | null;
  riding: null | { line: string; to: string; ghost: boolean; secs: number };
  watching: null | { label: string; index: number; count: number };
  toast: string;
}

export type MetroEvent =
  | { type: "arrive"; ghost: boolean }
  | { type: "doors" }
  | { type: "secret" }
  | { type: "found"; title: string; body: string }
  | { type: "move" };

export interface MetroPlace {
  pos: THREE.Vector3;
  yaw: number;
}

export interface Metro {
  group: THREE.Group;
  boxes: WorldBox[];
  benches: Bench[];
  /** By the Plaza kiosk, for "take me to the metro". */
  entrance: THREE.Vector3;
  /** Plaza station concourse, for /city?spawn=metro. */
  spawn: MetroPlace;
  /** Inside The Hollow by the lift, for /city?spawn=hollow. */
  hollowSpawn: MetroPlace;
  /** Anywhere under the city. */
  below(p: THREE.Vector3): boolean;
  /** In the halls and passages (a tight camera fits), not the big cave. */
  indoors(p: THREE.Vector3): boolean;
  inHollow(p: THREE.Vector3): boolean;
  /** E. Returns where to put the player if it moves them. */
  act(p: THREE.Vector3): MetroPlace | null;
  /** Drive it. Returns where the player must stand (riding a train, watching the monitors), or null. */
  update(dt: number, player: THREE.Vector3, o: { night: boolean; cameraY?: number }): THREE.Vector3 | null;
  cameraShot(aspect?: number): { eye: THREE.Vector3; look: THREE.Vector3; fov: number; player?: boolean } | null;
  ui(): MetroUi;
  events(): MetroEvent[];
  /** Scripts: shift the metro clock by `s` seconds. */
  seek(s: number): void;
  clock(): number;
  /** Scripts: what the trains are doing. */
  trains(): { vibe: TrainState; ghost: TrainState };
  hollowOpen(): boolean;
  dispose(): void;
}

const HOLLOW_KEY = "city.metro.hollow";

export function buildMetro(opts: { lowDetail?: boolean; boxes?: WorldBox[] } = {}): Metro {
  const low = !!opts.lowDetail;
  const group = new THREE.Group();
  group.name = "vibe-metro";
  /** The city's live collision list: the secret wall's box is taken back out of it when the wall opens. */
  const boxes: WorldBox[] = opts.boxes ?? [];
  const benches: Bench[] = [];
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T): T => {
    trash.push(t);
    return t;
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  // ---- Textures and materials ------------------------------------------------
  const tileTex = (band: string, grime = 0) => {
    const { c, x } = canvas(256, 256);
    x.fillStyle = grime ? "#b9b4a3" : "#eef0f2";
    x.fillRect(0, 0, 256, 256);
    // Subway tiles, offset rows.
    for (let r = 0; r < 16; r++) {
      for (let k = -1; k < 9; k++) {
        const ox = (r % 2) * 16 + k * 32;
        const shade = grime ? 160 + Math.random() * 40 : 228 + Math.random() * 20;
        x.fillStyle = `rgb(${shade},${shade},${shade + (grime ? -8 : 4)})`;
        x.fillRect(ox + 1, r * 16 + 1, 30, 14);
      }
    }
    x.fillStyle = band;
    x.fillRect(0, 150, 256, 26);
    x.fillStyle = "rgba(0,0,0,0.25)";
    x.fillRect(0, 176, 256, 4);
    if (grime) {
      for (let i = 0; i < 120; i++) {
        x.fillStyle = `rgba(60,50,30,${Math.random() * 0.18})`;
        x.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 6, 6 + Math.random() * 40);
      }
    }
    const t = keep(tex(c));
    return t;
  };
  const terrazzo = (() => {
    const { c, x } = canvas(256, 256);
    x.fillStyle = "#5b5f6b";
    x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1400; i++) {
      const g = 70 + Math.random() * 120;
      x.fillStyle = `rgb(${g},${g},${g + 10})`;
      x.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 3, 1 + Math.random() * 3);
    }
    return keep(tex(c));
  })();
  const rockTex = (() => {
    const { c, x } = canvas(256, 256);
    x.fillStyle = "#2c2f36";
    x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) {
      const g = 30 + Math.random() * 40;
      x.fillStyle = `rgba(${g},${g + 2},${g + 8},0.8)`;
      x.beginPath();
      x.arc(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 7, 0, Math.PI * 2);
      x.fill();
    }
    return keep(tex(c));
  })();

  const mat = (m: THREE.Material) => keep(m);
  const tilesPlaza = tileTex("#7c4dff");
  tilesPlaza.repeat.set(10, 2.5);
  const tilesPier = tileTex("#14b8a6");
  tilesPier.repeat.set(10, 2.5);
  const tilesRock = tileTex("#5b6b2f", 1);
  tilesRock.repeat.set(10, 2.2);
  terrazzo.repeat.set(16, 8);
  rockTex.repeat.set(10, 6);
  const wallPlazaM = mat(new THREE.MeshStandardMaterial({ map: tilesPlaza, roughness: 0.5, emissive: 0xffffff, emissiveMap: tilesPlaza, emissiveIntensity: 0.18, side: THREE.DoubleSide }));
  const wallPierM = mat(new THREE.MeshStandardMaterial({ map: tilesPier, roughness: 0.5, emissive: 0xffffff, emissiveMap: tilesPier, emissiveIntensity: 0.16, side: THREE.DoubleSide }));
  const wallRockM = mat(new THREE.MeshStandardMaterial({ map: tilesRock, roughness: 0.9, emissive: 0xffffff, emissiveMap: tilesRock, emissiveIntensity: 0.05, side: THREE.DoubleSide }));
  const floorM = mat(new THREE.MeshStandardMaterial({ map: terrazzo, roughness: 0.45, metalness: 0.1, emissive: 0xaab2c4, emissiveMap: terrazzo, emissiveIntensity: 0.32, side: THREE.DoubleSide }));
  const tunnelM = mat(new THREE.MeshStandardMaterial({ color: 0x3a3d45, roughness: 0.95, emissive: 0x15171c, side: THREE.DoubleSide }));
  const ceilM = mat(new THREE.MeshStandardMaterial({ color: 0x3a3f4c, roughness: 0.9, emissive: 0x23262f, side: THREE.DoubleSide }));
  const caveM = mat(new THREE.MeshStandardMaterial({ map: rockTex, color: 0x9aa0b0, roughness: 1, flatShading: true, side: THREE.DoubleSide, emissive: 0x5a6c98, emissiveMap: rockTex, emissiveIntensity: 1.6 }));
  const steelM = mat(new THREE.MeshStandardMaterial({ color: 0x8a919c, roughness: 0.35, metalness: 0.75 }));
  const darkSteelM = mat(new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.4, metalness: 0.6 }));
  const railM = mat(new THREE.MeshStandardMaterial({ color: 0x9b9fa6, roughness: 0.3, metalness: 0.9 }));
  const sleeperM = mat(new THREE.MeshStandardMaterial({ color: 0x3b2f27, roughness: 1 }));
  const yellowM = mat(new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xffc400, emissiveIntensity: 0.35, roughness: 0.6 }));
  const glassM = mat(new THREE.MeshStandardMaterial({ color: 0xbfe6ff, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }));
  const lampM = mat(new THREE.MeshBasicMaterial({ color: 0xfff4dc }));
  const violetGlow = mat(new THREE.MeshBasicMaterial({ color: 0x9d7bff }));
  const tealGlow = mat(new THREE.MeshBasicMaterial({ color: 0x3ff3d6 }));
  const blueGlow = mat(new THREE.MeshBasicMaterial({ color: 0x4fb8ff }));
  const amberGlow = mat(new THREE.MeshBasicMaterial({ color: 0xffb347 }));
  const redGlow = mat(new THREE.MeshBasicMaterial({ color: 0xff4a5a }));
  const woodM = mat(new THREE.MeshStandardMaterial({ color: 0x8a5a35, roughness: 0.8 }));

  const addMesh = (g: THREE.BufferGeometry, m: THREE.Material, shadow = false) => {
    const mesh = new THREE.Mesh(keep(g), m);
    mesh.castShadow = shadow && !low;
    mesh.receiveShadow = !low;
    group.add(mesh);
    return mesh;
  };

  // ---- Shell builders ---------------------------------------------------------
  type Hole = { a0: number; a1: number; h: number };
  /**
   * A wall along x (at z) or along z (at x), from a0 to a1, height h, with
   * holes cut out of it. Returns plane geometries in world space.
   */
  const wallGeos = (axis: "x" | "z", at: number, a0: number, a1: number, h: number, holes: Hole[] = [], y0 = Y0, tile = 4) => {
    const out: THREE.BufferGeometry[] = [];
    const seg = (s0: number, s1: number, b: number, t: number) => {
      if (s1 - s0 < 0.01 || t - b < 0.01) return;
      const g = new THREE.PlaneGeometry(s1 - s0, t - b);
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * (s1 - s0)) / tile + s0 / tile, (uv.getY(i) * (t - b)) / tile + b / tile);
      if (axis === "x") g.translate((s0 + s1) / 2, y0 + (b + t) / 2, at);
      else {
        g.rotateY(Math.PI / 2);
        g.translate(at, y0 + (b + t) / 2, (s0 + s1) / 2);
      }
      out.push(g);
    };
    const hs = [...holes].sort((p, q) => p.a0 - q.a0);
    let cur = a0;
    for (const hole of hs) {
      seg(cur, hole.a0, 0, h);
      seg(hole.a0, hole.a1, hole.h, h);
      cur = hole.a1;
    }
    seg(cur, a1, 0, h);
    return out;
  };
  const flat = (x0: number, x1: number, z0: number, z1: number, y: number, tile = 4) => {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
    g.rotateX(-Math.PI / 2);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * (x1 - x0)) / tile, (uv.getY(i) * (z1 - z0)) / tile);
    g.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
    return g;
  };

  // ---- Collision ---------------------------------------------------------------
  const floorBox = (x0: number, x1: number, z0: number, z1: number, top = 0) =>
    boxes.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, base: Y0 + top - 1, height: Y0 + top });
  const wallBox = (x0: number, x1: number, z0: number, z1: number, h = 12) => {
    const b = { minX: x0, maxX: x1, minZ: z0, maxZ: z1, base: Y0 - 1, height: Y0 + h };
    boxes.push(b);
    return b;
  };

  // ---- Track beds and rails ------------------------------------------------------
  const trackGeos: THREE.BufferGeometry[] = [];
  const sleeperGeos: THREE.BufferGeometry[] = [];
  const bedGeos: THREE.BufferGeometry[] = [];
  const track = (z: number, x0: number, x1: number) => {
    bedGeos.push(flat(x0, x1, z - 3, z + 3, Y0 - 1.1, 3));
    for (const s of [-0.72, 0.72]) {
      const g = new THREE.BoxGeometry(x1 - x0, 0.14, 0.09);
      g.translate((x0 + x1) / 2, Y0 - 0.92, z + s);
      trackGeos.push(g);
    }
    for (let x = x0 + 0.4; x < x1; x += 1.1) {
      const g = new THREE.BoxGeometry(0.26, 0.12, 2.3);
      g.translate(x, Y0 - 1.03, z);
      sleeperGeos.push(g);
    }
  };
  track(ZA, -170, 40);
  track(ZG, -300, -90);
  addMesh(merge(bedGeos), tunnelM);
  addMesh(merge(trackGeos), railM);
  addMesh(merge(sleeperGeos), sleeperM);

  // ---- Tunnels ---------------------------------------------------------------------
  const tunnelGeos: THREE.BufferGeometry[] = [];
  const tunnelLights: THREE.BufferGeometry[] = [];
  const tunnel = (z: number, x0: number, x1: number, capW = false, capE = false) => {
    tunnelGeos.push(...wallGeos("x", z - 3, x0, x1, TUNNEL_H + 1.1, [], Y0 - 1.1));
    tunnelGeos.push(...wallGeos("x", z + 3, x0, x1, TUNNEL_H + 1.1, [], Y0 - 1.1));
    tunnelGeos.push(flat(x0, x1, z - 3, z + 3, Y0 + TUNNEL_H));
    if (capW) tunnelGeos.push(...wallGeos("z", x0, z - 3, z + 3, TUNNEL_H + 1.1, [], Y0 - 1.1));
    if (capE) tunnelGeos.push(...wallGeos("z", x1, z - 3, z + 3, TUNNEL_H + 1.1, [], Y0 - 1.1));
    for (let x = x0 + 3; x < x1 - 1; x += 7) {
      for (const s of [-1, 1]) {
        const g = new THREE.BoxGeometry(1.4, 0.12, 0.12);
        g.translate(x, Y0 + 2.6, z + s * 2.92);
        tunnelLights.push(g);
      }
    }
  };
  tunnel(ZA, PLAZA.x1, 40, false, true);
  tunnel(ZA, PIER.x1, PLAZA.x0);
  tunnel(ZA, -170, PIER.x0, true, false);
  tunnel(ZG, PIER.x1, -90, false, true);
  tunnel(ZG, ROCK.x1, PIER.x0);
  tunnel(ZG, -300, ROCK.x0, true, false);
  addMesh(merge(tunnelGeos), tunnelM);
  addMesh(merge(tunnelLights), lampM);
  // Buffer stops at the dead ends: red lamps.
  {
    const g: THREE.BufferGeometry[] = [];
    for (const [x, z] of [[39.6, ZA], [-169.6, ZA], [-89.6, ZG], [-299.6, ZG]] as const) {
      for (const s of [-0.8, 0.8]) g.push(new THREE.SphereGeometry(0.18, 10, 8).translate(x, Y0 + 0.4, z + s));
    }
    addMesh(merge(g), redGlow);
  }

  // ---- A station hall ------------------------------------------------------------------
  interface Hall {
    x0: number;
    x1: number;
    z0: number;
    z1: number;
    h: number;
    wall: THREE.Material;
    holes: { n?: Hole[]; s?: Hole[]; e?: Hole[]; w?: Hole[] };
    platforms: Array<[number, number, number, number]>;
    glow: THREE.Material;
  }
  const hall = (o: Hall) => {
    const g: THREE.BufferGeometry[] = [];
    g.push(...wallGeos("x", o.z0, o.x0, o.x1, o.h + 1.1, o.holes.s ?? [], Y0 - 1.1));
    g.push(...wallGeos("x", o.z1, o.x0, o.x1, o.h, o.holes.n ?? []));
    g.push(...wallGeos("z", o.x0, o.z0, o.z1, o.h + 1.1, (o.holes.w ?? []).map((h) => ({ ...h, h: h.h + 1.1 })), Y0 - 1.1));
    g.push(...wallGeos("z", o.x1, o.z0, o.z1, o.h + 1.1, (o.holes.e ?? []).map((h) => ({ ...h, h: h.h + 1.1 })), Y0 - 1.1));
    addMesh(merge(g), o.wall);
    addMesh(flat(o.x0, o.x1, o.z0, o.z1, Y0 + o.h), ceilM, true);
    const fl: THREE.BufferGeometry[] = [];
    const edges: THREE.BufferGeometry[] = [];
    for (const [x0, x1, z0, z1] of o.platforms) {
      fl.push(flat(x0, x1, z0, z1, Y0 + 0.001, 3));
      // Platform face down to the track bed.
      for (const zz of [z0, z1]) {
        const face = new THREE.PlaneGeometry(x1 - x0, 1.1);
        face.translate((x0 + x1) / 2, Y0 - 0.55, zz);
        fl.push(face);
      }
      // The yellow line.
      for (const zz of [z0 + 0.35, z1 - 0.35]) edges.push(flat(x0, x1, zz - 0.15, zz + 0.15, Y0 + 0.012));
    }
    addMesh(merge(fl), floorM);
    if (edges.length) addMesh(merge(edges), yellowM);
    // Ceiling light strips, and a coloured cove along the tops of the walls.
    const strips: THREE.BufferGeometry[] = [];
    for (let z = o.z0 + 3; z < o.z1 - 1; z += 5) strips.push(new THREE.BoxGeometry(o.x1 - o.x0 - 6, 0.08, 0.35).translate((o.x0 + o.x1) / 2, Y0 + o.h - 0.06, z));
    addMesh(merge(strips), lampM);
    const cove: THREE.BufferGeometry[] = [];
    cove.push(new THREE.BoxGeometry(o.x1 - o.x0, 0.12, 0.12).translate((o.x0 + o.x1) / 2, Y0 + o.h - 0.4, o.z1 - 0.08));
    cove.push(new THREE.BoxGeometry(o.x1 - o.x0, 0.12, 0.12).translate((o.x0 + o.x1) / 2, Y0 + o.h - 0.4, o.z0 + 0.08));
    addMesh(merge(cove), o.glow);
  };

  // Platform screen doors: a glass wall with sliding panels, along x at z.
  interface ScreenDoors {
    panels: THREE.Mesh[];
    homes: number[];
    open: number;
  }
  const screenDoors = (z: number, x0: number, x1: number, side: 1 | -1, line: MetroLine, stop: 0 | 1): ScreenDoors & { line: MetroLine; stop: 0 | 1 } => {
    const frame: THREE.BufferGeometry[] = [];
    frame.push(new THREE.BoxGeometry(x1 - x0, 0.25, 0.25).translate((x0 + x1) / 2, Y0 + 2.4, z));
    for (let x = x0; x <= x1 + 0.01; x += 3.2) frame.push(new THREE.BoxGeometry(0.16, 2.4, 0.2).translate(x, Y0 + 1.2, z));
    addMesh(merge(frame), steelM);
    const panels: THREE.Mesh[] = [];
    const homes: number[] = [];
    const pg = keep(new THREE.PlaneGeometry(1.5, 2.2));
    for (let x = x0 + 1.6; x < x1; x += 3.2) {
      for (const s of [-1, 1]) {
        const m = new THREE.Mesh(pg, glassM);
        m.position.set(x + s * 0.78, Y0 + 1.15, z + side * 0.02);
        group.add(m);
        panels.push(m);
        homes.push(x + s * 0.78);
      }
    }
    wallBox(x0, x1, z - 0.2, z + 0.2, 3);
    return { panels, homes, open: 0, line, stop };
  };

  // ---- Plaza station ---------------------------------------------------------------
  hall({
    ...PLAZA,
    wall: wallPlazaM,
    glow: violetGlow,
    holes: { w: [{ a0: ZA - 3, a1: ZA + 3, h: TUNNEL_H }], e: [{ a0: ZA - 3, a1: ZA + 3, h: TUNNEL_H }] },
    platforms: [[PLAZA.x0, PLAZA.x1, 2.2, PLAZA.z1]],
  });
  floorBox(PLAZA.x0, PLAZA.x1, 2.2, PLAZA.z1);
  wallBox(PLAZA.x0 - 0.5, PLAZA.x0, 2, PLAZA.z1);
  wallBox(PLAZA.x1, PLAZA.x1 + 0.5, 2, PLAZA.z1);
  wallBox(PLAZA.x0, PLAZA.x1, PLAZA.z1, PLAZA.z1 + 0.5);
  const doorsPlaza = screenDoors(2.3, -24, 24, 1, VIBE_LINE, 0);
  // Escalator up, at the back of the concourse: a ramp rising into a bright mouth.
  {
    const g: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 14; i++) g.push(new THREE.BoxGeometry(2.6, 0.22, 0.5).translate(0, Y0 + 0.11 + i * 0.42, 17.6 + i * 0.45));
    addMesh(merge(g), darkSteelM);
    const sides: THREE.BufferGeometry[] = [];
    for (const s of [-1.55, 1.55]) {
      const r = new THREE.BoxGeometry(0.25, 1.0, 9.2);
      r.rotateX(-Math.atan2(0.42, 0.45));
      r.translate(s, Y0 + 3.2, 20.6);
      sides.push(r);
    }
    addMesh(merge(sides), steelM);
    const mouth = new THREE.PlaneGeometry(3.6, 3.4);
    mouth.translate(0, Y0 + 6.4, PLAZA.z1 - 0.05);
    addMesh(mouth, lampM);
    boxes.push({ minX: -1.8, maxX: 1.8, minZ: 18.4, maxZ: PLAZA.z1, base: Y0 - 1, height: Y0 + 1.5 });
  }
  // Turnstiles across the concourse.
  {
    const g: THREE.BufferGeometry[] = [];
    const glow: THREE.BufferGeometry[] = [];
    for (let x = -10; x <= 10; x += 2.5) {
      if (Math.abs(x) < 2) continue;
      g.push(new THREE.BoxGeometry(0.35, 1.0, 1.2).translate(x, Y0 + 0.5, 14));
      glow.push(new THREE.BoxGeometry(0.37, 0.06, 0.4).translate(x, Y0 + 1.0, 14));
    }
    addMesh(merge(g), steelM);
    addMesh(merge(glow), tealGlow);
  }
  // Pillars down the platform.
  {
    const g: THREE.BufferGeometry[] = [];
    for (let x = -20; x <= 20; x += 10) {
      g.push(new THREE.CylinderGeometry(0.45, 0.45, PLAZA.h, 16).translate(x, Y0 + PLAZA.h / 2, 7.5));
      boxes.push({ minX: x - 0.45, maxX: x + 0.45, minZ: 7.05, maxZ: 7.95, base: Y0 - 1, height: Y0 + PLAZA.h });
    }
    addMesh(merge(g), wallPlazaM);
  }

  // ---- Pier station: an island platform between the two lines ----------------------
  hall({
    ...PIER,
    wall: wallPierM,
    glow: tealGlow,
    holes: {
      w: [{ a0: ZA - 3, a1: ZA + 3, h: TUNNEL_H }, { a0: ZG - 3, a1: ZG + 3, h: TUNNEL_H }],
      e: [{ a0: ZA - 3, a1: ZA + 3, h: TUNNEL_H }, { a0: PASSAGE.z0, a1: PASSAGE.z1, h: 3.4 }, { a0: ZG - 3, a1: ZG + 3, h: TUNNEL_H }],
    },
    platforms: [[PIER.x0, PIER.x1, 2.2, 9.8]],
  });
  floorBox(PIER.x0, PIER.x1, 2.2, 9.8);
  wallBox(PIER.x0 - 0.5, PIER.x0, 2, 10);
  wallBox(PIER.x1, PIER.x1 + 0.5, 2, PASSAGE.z0);
  wallBox(PIER.x1, PIER.x1 + 0.5, PASSAGE.z1, 10);
  const doorsPierA = screenDoors(2.3, -152, -108, -1, VIBE_LINE, 1);
  const doorsPierG = screenDoors(9.7, -152, -108, 1, GHOST_LINE, 0);
  // The exit passage east, with stairs climbing to daylight.
  {
    const g: THREE.BufferGeometry[] = [];
    g.push(...wallGeos("x", PASSAGE.z0, PASSAGE.x0, PASSAGE.x1, 7));
    g.push(...wallGeos("x", PASSAGE.z1, PASSAGE.x0, PASSAGE.x1, 7));
    g.push(...wallGeos("z", PASSAGE.x1, PASSAGE.z0, PASSAGE.z1, 7));
    addMesh(merge(g), wallPierM);
    addMesh(flat(PASSAGE.x0, PASSAGE.x1, PASSAGE.z0, PASSAGE.z1, Y0 + 0.002, 3), floorM);
    addMesh(flat(PASSAGE.x0, PASSAGE.x1, PASSAGE.z0, PASSAGE.z1, Y0 + 7), ceilM);
    const st: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 12; i++) st.push(new THREE.BoxGeometry(0.5, 0.4 + i * 0.45, PASSAGE.z1 - PASSAGE.z0).translate(-91.5 + i * 0.45, Y0 + (0.4 + i * 0.45) / 2, 6));
    addMesh(merge(st), floorM);
    const sky = new THREE.PlaneGeometry(PASSAGE.z1 - PASSAGE.z0, 2.2);
    sky.rotateY(-Math.PI / 2);
    sky.translate(PASSAGE.x1 - 0.05, Y0 + 5.8, 6);
    addMesh(sky, lampM);
    floorBox(PASSAGE.x0 - 0.5, PASSAGE.x1, PASSAGE.z0, PASSAGE.z1);
    wallBox(PASSAGE.x0, PASSAGE.x1, PASSAGE.z0 - 0.5, PASSAGE.z0);
    wallBox(PASSAGE.x0, PASSAGE.x1, PASSAGE.z1, PASSAGE.z1 + 0.5);
    wallBox(-91.6, PASSAGE.x1 + 0.5, PASSAGE.z0, PASSAGE.z1);
  }
  // A fish mural on the far walls, and benches down the middle.
  {
    const { c, x } = canvas(1024, 256);
    const grd = x.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0, "#0b4f6c");
    grd.addColorStop(1, "#0a2a3d");
    x.fillStyle = grd;
    x.fillRect(0, 0, 1024, 256);
    for (let i = 0; i < 26; i++) {
      const fx = Math.random() * 1024;
      const fy = 30 + Math.random() * 200;
      const s = 10 + Math.random() * 22;
      x.fillStyle = ["#ffb347", "#3ff3d6", "#ff7ab6", "#ffe66d", "#9d7bff"][i % 5];
      x.beginPath();
      x.ellipse(fx, fy, s, s * 0.5, 0, 0, Math.PI * 2);
      x.fill();
      x.beginPath();
      x.moveTo(fx - s, fy);
      x.lineTo(fx - s * 1.7, fy - s * 0.5);
      x.lineTo(fx - s * 1.7, fy + s * 0.5);
      x.fill();
    }
    x.fillStyle = "#ffffff";
    x.font = "700 64px Georgia, serif";
    x.textAlign = "center";
    x.fillText("PIER", 512, 150);
    const t = keep(tex(c, false));
    const m = mat(new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }));
    for (const z of [PIER.z0 + 0.06, PIER.z1 - 0.06]) {
      const p = new THREE.Mesh(keep(new THREE.PlaneGeometry(24, 6)), m);
      p.position.set(-130, Y0 + 3.6, z);
      if (z > 0) p.rotation.y = Math.PI;
      group.add(p);
    }
    const b: THREE.BufferGeometry[] = [];
    for (const x0 of [-146, -114]) {
      b.push(new THREE.BoxGeometry(5, 0.12, 1.1).translate(x0, Y0 + 0.5, 6));
      b.push(new THREE.BoxGeometry(0.3, 0.5, 0.9).translate(x0 - 2, Y0 + 0.25, 6), new THREE.BoxGeometry(0.3, 0.5, 0.9).translate(x0 + 2, Y0 + 0.25, 6));
      benches.push({ x: x0, z: 6, top: Y0 + 0.56, yaw: 0, half: 2.4, depth: 0.55, backless: true });
    }
    addMesh(merge(b), woodM);
  }

  // ---- The Rock: the station that is not on the map ---------------------------------
  hall({
    ...ROCK,
    wall: wallRockM,
    glow: mat(new THREE.MeshBasicMaterial({ color: 0x5c7a3a })),
    holes: {
      w: [{ a0: ZG - 3, a1: ZG + 3, h: TUNNEL_H }],
      e: [{ a0: ZG - 3, a1: ZG + 3, h: TUNNEL_H }],
      n: [{ a0: DOOR.x0, a1: DOOR.x1, h: DOOR.h }],
    },
    platforms: [[ROCK.x0, ROCK.x1, 16.2, ROCK.z1]],
  });
  floorBox(ROCK.x0, ROCK.x1, 16.2, ROCK.z1 + 0.5);
  wallBox(ROCK.x0 - 0.5, ROCK.x0, 16, ROCK.z1);
  wallBox(ROCK.x1, ROCK.x1 + 0.5, 16, ROCK.z1);
  wallBox(ROCK.x0, DOOR.x0, ROCK.z1, ROCK.z1 + 0.5);
  wallBox(DOOR.x1, ROCK.x1, ROCK.z1, ROCK.z1 + 0.5);
  const doorBox = wallBox(DOOR.x0, DOOR.x1, ROCK.z1 - 0.1, ROCK.z1 + 0.5);
  // An old railing instead of screen doors.
  {
    const g: THREE.BufferGeometry[] = [];
    g.push(new THREE.BoxGeometry(ROCK.x1 - ROCK.x0 - 8, 0.08, 0.08).translate(-260, Y0 + 1.0, 16.5));
    for (let x = ROCK.x0 + 4; x <= ROCK.x1 - 4; x += 2.5) g.push(new THREE.BoxGeometry(0.08, 1.0, 0.08).translate(x, Y0 + 0.5, 16.5));
    addMesh(merge(g), darkSteelM);
    wallBox(ROCK.x0, ROCK.x1, 16.3, 16.7, 1.2);
    // Leave the far ends open where the ghost train's doors are? No: board with E.
    const b = new THREE.BoxGeometry(4.5, 0.12, 1.0).translate(-276, Y0 + 0.5, 24);
    const l1 = new THREE.BoxGeometry(0.3, 0.5, 0.8).translate(-278, Y0 + 0.25, 24);
    const l2 = new THREE.BoxGeometry(0.3, 0.5, 0.8).translate(-274, Y0 + 0.25, 24);
    addMesh(merge([b, l1, l2]), woodM);
    benches.push({ x: -276, z: 24, top: Y0 + 0.56, yaw: Math.PI, half: 2.1, depth: 0.5, backless: true });
    // Cobwebs: pale triangles in the corners.
    const webM = mat(new THREE.MeshBasicMaterial({ color: 0xdddddd, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false }));
    const w: THREE.BufferGeometry[] = [];
    for (const [x, z, r] of [[ROCK.x0 + 0.05, ROCK.z1 - 0.05, 0], [ROCK.x1 - 0.05, ROCK.z1 - 0.05, Math.PI / 2]] as const) {
      const t = new THREE.BufferGeometry();
      t.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 2.2, 0, 0, 0, -2.2, 0], 3));
      t.rotateY(r);
      t.translate(x, Y0 + ROCK.h - 0.05, z);
      w.push(t);
    }
    addMesh(merge(w), webM);
  }
  // The secret wall: rock painted like tiles, which rises when the clock strikes twelve.
  const secretWall = new THREE.Mesh(keep(new THREE.BoxGeometry(DOOR.x1 - DOOR.x0, DOOR.h, 0.3)), wallRockM);
  secretWall.position.set((DOOR.x0 + DOOR.x1) / 2, Y0 + DOOR.h / 2, ROCK.z1);
  group.add(secretWall);
  // The station clock beside it.
  const clockFace = (() => {
    const { c, x } = canvas(256, 256);
    x.fillStyle = "#e8e0c8";
    x.beginPath();
    x.arc(128, 128, 120, 0, Math.PI * 2);
    x.fill();
    x.strokeStyle = "#2b2b2b";
    x.lineWidth = 10;
    x.stroke();
    x.fillStyle = "#2b2b2b";
    x.font = "700 30px Georgia, serif";
    x.textAlign = "center";
    x.textBaseline = "middle";
    for (let i = 1; i <= 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      x.fillText(String(i), 128 + Math.sin(a) * 92, 128 - Math.cos(a) * 92);
    }
    return keep(tex(c, false));
  })();
  const clock = new THREE.Mesh(keep(new THREE.CircleGeometry(0.7, 32)), mat(new THREE.MeshStandardMaterial({ map: clockFace, emissive: 0xffffff, emissiveMap: clockFace, emissiveIntensity: 0.25 })));
  clock.position.set(CLOCK.x, Y0 + CLOCK.y, CLOCK.z - 0.02);
  clock.rotation.y = Math.PI;
  group.add(clock);
  const handM = mat(new THREE.MeshBasicMaterial({ color: 0x151515 }));
  const mkHand = (len: number, w: number) => {
    const g = new THREE.PlaneGeometry(w, len);
    g.translate(0, len / 2, 0);
    const m = new THREE.Mesh(keep(g), handM);
    m.position.set(CLOCK.x, Y0 + CLOCK.y, CLOCK.z - 0.04);
    m.rotation.y = Math.PI;
    group.add(m);
    return m;
  };
  const hourHand = mkHand(0.36, 0.06);
  const minHand = mkHand(0.55, 0.04);
  hourHand.rotation.z = -2.1;
  minHand.rotation.z = -4.3;

  // ---- The Hollow -------------------------------------------------------------------
  {
    // The cave: rough rock walls and roof, pushed inward a little at random so
    // it reads as stone, never out past the collision line.
    const rough = (g: THREE.BufferGeometry, inward: THREE.Vector3, amt: number, seed: number) => {
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const z = p.getZ(i);
        const n = Math.abs(Math.sin(x * 0.31 + seed) * Math.cos(z * 0.27 + y * 0.19 + seed * 2) + Math.sin(y * 0.5 + x * 0.13) * 0.5);
        p.setXYZ(i, x + inward.x * n * amt, y + inward.y * n * amt, z + inward.z * n * amt);
      }
      g.computeVertexNormals();
      return g;
    };
    const L = LAIR;
    const seg = (w: number, h: number) => new THREE.PlaneGeometry(w, h, Math.ceil(w / 2.5), Math.ceil(h / 2.5));
    const parts: THREE.BufferGeometry[] = [];
    // West (waterfall) and east walls.
    {
      const g = seg(L.z1 - L.z0, L.h);
      g.rotateY(Math.PI / 2);
      g.translate(L.x0, Y0 + L.h / 2, (L.z0 + L.z1) / 2);
      parts.push(rough(g, V(1, 0, 0), 1.0, 1));
      const e = seg(L.z1 - L.z0, L.h);
      e.rotateY(Math.PI / 2);
      e.translate(L.x1, Y0 + L.h / 2, (L.z0 + L.z1) / 2);
      parts.push(rough(e, V(-1, 0, 0), 1.0, 2));
      const n = seg(L.x1 - L.x0, L.h);
      n.translate((L.x0 + L.x1) / 2, Y0 + L.h / 2, L.z1);
      parts.push(rough(n, V(0, 0, -1), 0.6, 3));
      // South wall, either side of the station, and above it.
      for (const [a, b] of [[L.x0, ROCK.x0], [ROCK.x1, L.x1]] as const) {
        const s = seg(b - a, L.h);
        s.translate((a + b) / 2, Y0 + L.h / 2, L.z0);
        parts.push(rough(s, V(0, 0, 1), 0.8, 4 + a));
      }
      const over = seg(ROCK.x1 - ROCK.x0, L.h - ROCK.h);
      over.translate((ROCK.x0 + ROCK.x1) / 2, Y0 + ROCK.h + (L.h - ROCK.h) / 2, L.z0 + 0.2);
      parts.push(over);
      // The roof, sagging into points.
      const r = seg(L.x1 - L.x0, L.z1 - L.z0);
      r.rotateX(Math.PI / 2);
      r.translate((L.x0 + L.x1) / 2, Y0 + L.h, (L.z0 + L.z1) / 2);
      parts.push(rough(r, V(0, -1, 0), 4, 5));
    }
    addMesh(merge(parts), caveM, true);
    const floorG = flat(L.x0, L.x1, L.z0, L.z1, Y0 + 0.003, 6);
    addMesh(floorG, mat(new THREE.MeshStandardMaterial({ map: rockTex, color: 0x5d6270, roughness: 0.95, emissive: 0x4a5578, emissiveMap: rockTex, emissiveIntensity: 1.4 })));
    // The polished floor of the base itself, set into the cave.
    addMesh(flat(-290, -226, 40, 80, Y0 + 0.01, 4), floorM);
    floorBox(L.x0, L.x1, L.z0, L.z1);
    wallBox(L.x0 - 0.5, L.x0 + 1.2, L.z0, L.z1, 30);
    wallBox(L.x1 - 1.2, L.x1 + 0.5, L.z0, L.z1, 30);
    wallBox(L.x0, L.x1, L.z1 - 1, L.z1 + 0.5, 30);
    wallBox(L.x0, ROCK.x0, L.z0 - 0.5, L.z0 + 0.8, 30);
    wallBox(ROCK.x1, L.x1, L.z0 - 0.5, L.z0 + 0.8, 30);

    // Stalactites and stalagmites.
    const spikes: THREE.BufferGeometry[] = [];
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < (low ? 30 : 70); i++) {
      const x = L.x0 + 4 + rnd() * (L.x1 - L.x0 - 8);
      const z = L.z0 + 4 + rnd() * (L.z1 - L.z0 - 8);
      const h = 2 + rnd() * 6;
      const g = new THREE.ConeGeometry(0.4 + rnd() * 0.9, h, 6);
      g.rotateX(Math.PI);
      g.translate(x, Y0 + L.h - 2 - h / 2 + 1, z);
      spikes.push(g);
    }
    const mites: Array<[number, number, number]> = [[-312, 52, 3], [-306, 84, 4.5], [-212, 34, 3.5], [-298, 92, 2.6], [-206, 60, 3], [-236, 34, 2.2], [-316, 78, 2.4]];
    for (const [x, z, h] of mites) {
      spikes.push(new THREE.ConeGeometry(0.9, h, 7).translate(x, Y0 + h / 2, z));
      boxes.push({ minX: x - 0.7, maxX: x + 0.7, minZ: z - 0.7, maxZ: z + 0.7, base: Y0 - 1, height: Y0 + h });
    }
    addMesh(merge(spikes), caveM);

    // Glowing crystals in clusters.
    const crys: THREE.BufferGeometry[] = [];
    for (const [cx, cz] of [[-314, 40], [-216, 44], [-300, 90], [-204, 72], [-240, 92], [-318, 64]] as const) {
      for (let k = 0; k < 5; k++) {
        const h = 0.8 + rnd() * 1.8;
        const g = new THREE.OctahedronGeometry(0.35, 0);
        g.scale(1, h * 1.6, 1);
        g.rotateZ((rnd() - 0.5) * 0.9);
        g.rotateX((rnd() - 0.5) * 0.9);
        g.translate(cx + (rnd() - 0.5) * 2.4, Y0 + h * 0.5, cz + (rnd() - 0.5) * 2.4);
        crys.push(g);
      }
    }
    addMesh(merge(crys), blueGlow);
  }

  // Pools of light on the floor: soft additive discs, since there are no real lights.
  {
    const { c, x } = canvas(128, 128);
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,0.9)");
    g.addColorStop(0.5, "rgba(255,255,255,0.3)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    const t = keep(tex(c, false));
    const pool = (px: number, pz: number, r: number, color: number, y = 0.03, o = 0.5) => {
      const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(r * 2, r * 2)), mat(new THREE.MeshBasicMaterial({ map: t, color, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending })));
      m.rotation.x = -Math.PI / 2;
      m.position.set(px, Y0 + y, pz);
      group.add(m);
    };
    pool(TURNTABLE.x, TURNTABLE.z, 14, 0x7c4dff, 0.45, 0.45);
    pool(-260, 88, 18, 0x2f8fff, DECK.top + 0.03, 0.4);
    pool(LAIR.x0 + 8, 58, 16, 0x3ff3d6, 0.08, 0.35);
    pool(LAIR.x1 - 5, 58, 14, 0x4fb8ff, 0.03, 0.3);
    pool(COIN.x, COIN.z, 7, 0xffb347, 0.03, 0.5);
    pool(LIFT.x, LIFT.z, 6, 0xffb347, 0.03, 0.35);
    pool(-260, 32, 10, 0x9fb06a, 0.03, 0.25);
  }

  // The waterfall down the west wall, into a pool.
  const fallTex = (() => {
    const { c, x } = canvas(128, 512);
    x.fillStyle = "rgba(160,210,255,0.35)";
    x.fillRect(0, 0, 128, 512);
    for (let i = 0; i < 160; i++) {
      x.fillStyle = `rgba(235,248,255,${0.25 + Math.random() * 0.5})`;
      x.fillRect(Math.random() * 128, Math.random() * 512, 1 + Math.random() * 3, 20 + Math.random() * 80);
    }
    const t = keep(tex(c));
    t.repeat.set(4, 2);
    return t;
  })();
  const fallM = mat(new THREE.MeshBasicMaterial({ map: fallTex, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
  {
    const fall = new THREE.Mesh(keep(new THREE.PlaneGeometry(26, LAIR.h)), fallM);
    fall.rotation.y = Math.PI / 2;
    fall.position.set(LAIR.x0 + 2.4, Y0 + LAIR.h / 2, 58);
    group.add(fall);
    const pool = new THREE.Mesh(keep(flat(LAIR.x0 + 1, LAIR.x0 + 13, 44, 72, Y0 + 0.06)), mat(new THREE.MeshStandardMaterial({ color: 0x1b5d8c, roughness: 0.08, metalness: 0.4, transparent: true, opacity: 0.85, emissive: 0x0b2a44 })));
    group.add(pool);
    const rim: THREE.BufferGeometry[] = [];
    for (let z = 44; z <= 72; z += 2) rim.push(new THREE.DodecahedronGeometry(0.7, 0).translate(LAIR.x0 + 13.5, Y0 + 0.2, z));
    addMesh(merge(rim), caveM);
  }
  // Mist off the pool.
  const mistN = low ? 40 : 110;
  const mistPos = new Float32Array(mistN * 3);
  const mistSeed: number[] = [];
  for (let i = 0; i < mistN; i++) mistSeed.push(Math.random() * 100);
  const mistGeo = keep(new THREE.BufferGeometry());
  mistGeo.setAttribute("position", new THREE.BufferAttribute(mistPos, 3));
  const mist = new THREE.Points(mistGeo, mat(new THREE.PointsMaterial({ color: 0xdff2ff, size: 1.6, transparent: true, opacity: 0.35, depthWrite: false })));
  mist.frustumCulled = false;
  group.add(mist);

  // The turntable, and the car on it.
  const turntable = new THREE.Group();
  turntable.position.set(TURNTABLE.x, Y0, TURNTABLE.z);
  group.add(turntable);
  {
    const base = new THREE.Mesh(keep(new THREE.CylinderGeometry(TURNTABLE.r, TURNTABLE.r + 0.2, 0.4, 48)), darkSteelM);
    base.position.y = 0.2;
    base.receiveShadow = !low;
    turntable.add(base);
    const ring = new THREE.Mesh(keep(new THREE.TorusGeometry(TURNTABLE.r - 0.3, 0.06, 6, 64)), violetGlow);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.42;
    turntable.add(ring);
    boxes.push({ minX: TURNTABLE.x - TURNTABLE.r + 1, maxX: TURNTABLE.x + TURNTABLE.r - 1, minZ: TURNTABLE.z - TURNTABLE.r + 1, maxZ: TURNTABLE.z + TURNTABLE.r - 1, base: Y0 - 1, height: Y0 + 0.4 });
  }
  const cruiser = new THREE.Group();
  cruiser.position.y = 0.4;
  turntable.add(cruiser);
  const underglow = mat(new THREE.MeshBasicMaterial({ color: 0x9d7bff, transparent: true, opacity: 0.6, depthWrite: false }));
  {
    // An original low, wide coupe: a wedge body, a canopy, fins and big wheels.
    const bodyM = mat(new THREE.MeshStandardMaterial({ color: 0x15171d, roughness: 0.25, metalness: 0.8 }));
    const body = new THREE.Shape();
    body.moveTo(-2.6, 0.35);
    body.lineTo(2.7, 0.35);
    body.lineTo(2.85, 0.75);
    body.lineTo(1.2, 1.05);
    body.lineTo(-1.6, 1.15);
    body.lineTo(-2.7, 0.95);
    body.closePath();
    const bg = new THREE.ExtrudeGeometry(body, { depth: 2.1, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2 });
    bg.translate(0, 0, -1.05);
    const bm = new THREE.Mesh(keep(bg), bodyM);
    bm.castShadow = !low;
    cruiser.add(bm);
    const canopy = new THREE.Mesh(keep(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2)), mat(new THREE.MeshStandardMaterial({ color: 0x2a3d66, roughness: 0.05, metalness: 0.5, transparent: true, opacity: 0.8 })));
    canopy.scale.set(1.5, 0.55, 0.85);
    canopy.position.set(-0.4, 1.1, 0);
    cruiser.add(canopy);
    const fins: THREE.BufferGeometry[] = [];
    for (const s of [-0.9, 0.9]) {
      const f = new THREE.Shape();
      f.moveTo(0, 0);
      f.lineTo(-1.2, 0);
      f.lineTo(-1.5, 0.75);
      f.closePath();
      const g = new THREE.ExtrudeGeometry(f, { depth: 0.08, bevelEnabled: false });
      g.translate(-1.2, 1.0, s);
      fins.push(g);
    }
    cruiser.add(new THREE.Mesh(keep(merge(fins)), bodyM));
    const wheelG = keep(new THREE.CylinderGeometry(0.48, 0.48, 0.36, 20));
    wheelG.rotateX(Math.PI / 2);
    const tyreM = mat(new THREE.MeshStandardMaterial({ color: 0x0b0b0d, roughness: 0.8 }));
    for (const [x, z] of [[1.8, 1.1], [1.8, -1.1], [-1.8, 1.15], [-1.8, -1.15]] as const) {
      const w = new THREE.Mesh(wheelG, tyreM);
      w.position.set(x, 0.48, z);
      cruiser.add(w);
    }
    const lights: THREE.BufferGeometry[] = [];
    for (const s of [-0.7, 0.7]) lights.push(new THREE.BoxGeometry(0.06, 0.08, 0.5).translate(2.92, 0.62, s));
    cruiser.add(new THREE.Mesh(keep(merge(lights)), lampM));
    const tail: THREE.BufferGeometry[] = [];
    tail.push(new THREE.BoxGeometry(0.06, 0.08, 1.8).translate(-2.78, 0.85, 0));
    cruiser.add(new THREE.Mesh(keep(merge(tail)), redGlow));
    const glow = new THREE.Mesh(keep(new THREE.PlaneGeometry(5.6, 2.6)), underglow);
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.03;
    cruiser.add(glow);
    boxes.push({ minX: TURNTABLE.x - 2, maxX: TURNTABLE.x + 2, minZ: TURNTABLE.z - 2, maxZ: TURNTABLE.z + 2, base: Y0 - 1, height: Y0 + 1.6 });
  }

  // The command deck: a raised steel stage, a chair and the monitor wall.
  {
    const g: THREE.BufferGeometry[] = [];
    g.push(new THREE.BoxGeometry(DECK.x1 - DECK.x0, DECK.top, DECK.z1 - DECK.z0).translate((DECK.x0 + DECK.x1) / 2, Y0 + DECK.top / 2, (DECK.z0 + DECK.z1) / 2));
    for (let i = 0; i < 3; i++) g.push(new THREE.BoxGeometry(20, 0.4 * (i + 1), 0.8).translate(-260, Y0 + 0.2 * (i + 1), DECK.z0 - 2.0 + i * 0.8));
    addMesh(merge(g), darkSteelM, true);
    boxes.push({ minX: DECK.x0, maxX: DECK.x1, minZ: DECK.z0, maxZ: DECK.z1, base: Y0 - 1, height: Y0 + DECK.top });
    for (let i = 0; i < 3; i++) boxes.push({ minX: -270, maxX: -250, minZ: DECK.z0 - 2.4 + i * 0.8, maxZ: DECK.z0 - 1.6 + i * 0.8, base: Y0 - 1, height: Y0 + 0.4 * (i + 1) });
    const edge: THREE.BufferGeometry[] = [];
    edge.push(new THREE.BoxGeometry(DECK.x1 - DECK.x0, 0.06, 0.06).translate((DECK.x0 + DECK.x1) / 2, Y0 + DECK.top + 0.01, DECK.z0 + 0.04));
    addMesh(merge(edge), blueGlow);
    // Railings either side of the stairs.
    const rail: THREE.BufferGeometry[] = [];
    for (const [a, b] of [[DECK.x0, -270], [-250, DECK.x1]] as const) {
      rail.push(new THREE.BoxGeometry(b - a, 0.06, 0.06).translate((a + b) / 2, Y0 + DECK.top + 1.0, DECK.z0 + 0.1));
      for (let x = a; x <= b; x += 2.5) rail.push(new THREE.BoxGeometry(0.06, 1.0, 0.06).translate(x, Y0 + DECK.top + 0.5, DECK.z0 + 0.1));
    }
    addMesh(merge(rail), steelM);
    // The chair.
    const ch: THREE.BufferGeometry[] = [];
    ch.push(new THREE.CylinderGeometry(0.08, 0.3, 0.6, 10).translate(CHAIR.x, Y0 + DECK.top + 0.3, CHAIR.z));
    ch.push(new THREE.BoxGeometry(0.9, 0.18, 0.9).translate(CHAIR.x, Y0 + DECK.top + 0.65, CHAIR.z));
    ch.push(new THREE.BoxGeometry(0.9, 1.3, 0.16).translate(CHAIR.x, Y0 + DECK.top + 1.3, CHAIR.z - 0.45));
    addMesh(merge(ch), mat(new THREE.MeshStandardMaterial({ color: 0x2b2f3a, roughness: 0.5 })));
    // The console desk.
    addMesh(new THREE.BoxGeometry(12, 0.9, 1.2).translate(-260, Y0 + DECK.top + 0.45, 91.5), darkSteelM);
    addMesh(new THREE.BoxGeometry(11.6, 0.04, 0.9).translate(-260, Y0 + DECK.top + 0.92, 91.4), tealGlow);
    boxes.push({ minX: -266, maxX: -254, minZ: 90.9, maxZ: 92.1, base: Y0 - 1, height: Y0 + DECK.top + 0.9 });
  }
  // The monitor wall: one canvas, redrawn a few times a second, on an arc of screens.
  const MON_W = 1024;
  const MON_H = 384;
  const mon = canvas(MON_W, MON_H);
  const monTex = keep(tex(mon.c, false));
  const monM = mat(new THREE.MeshBasicMaterial({ map: monTex, side: THREE.DoubleSide }));
  {
    const screens = 7;
    for (let i = 0; i < screens; i++) {
      const a = ((i - (screens - 1) / 2) / screens) * 1.3;
      const g = new THREE.PlaneGeometry(4.6, 3.2);
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, (uv.getX(k) + (screens - 1 - i)) / screens, 0.25 + uv.getY(k) * 0.75);
      const m = new THREE.Mesh(keep(g), monM);
      const R = 14;
      m.position.set(-260 + Math.sin(a) * R, Y0 + DECK.top + 3.6 + (i % 2 ? 0 : 0.2), 95 - (1 - Math.cos(a)) * R * 0.6);
      m.rotation.y = Math.PI - a * 0.9;
      group.add(m);
      const frame = new THREE.Mesh(keep(new THREE.BoxGeometry(4.9, 3.5, 0.2)), darkSteelM);
      frame.position.copy(m.position);
      frame.rotation.copy(m.rotation);
      frame.translateZ(-0.12);
      group.add(frame);
    }
    // A big map screen above them.
    const big = new THREE.Mesh(keep(new THREE.PlaneGeometry(14, 4)), monM);
    const ug = big.geometry.attributes.uv as THREE.BufferAttribute;
    for (let k = 0; k < ug.count; k++) ug.setY(k, ug.getY(k) * 0.25);
    big.position.set(-260, Y0 + DECK.top + 7.6, 95.4);
    big.rotation.y = Math.PI;
    group.add(big);
  }

  // Suits in glass cases along the east wall.
  {
    const caseG: THREE.BufferGeometry[] = [];
    const suitColors = [0x1c1f2b, 0x3b2b6b, 0x0f4a46];
    const visorColors = [0x4fb8ff, 0xff4a5a, 0x3ff3d6];
    for (let i = 0; i < 3; i++) {
      const z = 46 + i * 12;
      const x = LAIR.x1 - 5;
      caseG.push(new THREE.BoxGeometry(2.6, 0.3, 2.6).translate(x, Y0 + 0.15, z));
      caseG.push(new THREE.BoxGeometry(2.6, 0.3, 2.6).translate(x, Y0 + 3.6, z));
      boxes.push({ minX: x - 1.3, maxX: x + 1.3, minZ: z - 1.3, maxZ: z + 1.3, base: Y0 - 1, height: Y0 + 3.8 });
      const glass = new THREE.Mesh(keep(new THREE.BoxGeometry(2.4, 3.2, 2.4)), glassM);
      glass.position.set(x, Y0 + 1.9, z);
      group.add(glass);
      const sm = mat(new THREE.MeshStandardMaterial({ color: suitColors[i], roughness: 0.4, metalness: 0.5 }));
      const suit: THREE.BufferGeometry[] = [];
      suit.push(new THREE.CapsuleGeometry(0.42, 0.9, 4, 12).translate(x, Y0 + 1.75, z));
      suit.push(new THREE.CapsuleGeometry(0.15, 0.85, 4, 8).translate(x, Y0 + 0.75, z - 0.2), new THREE.CapsuleGeometry(0.15, 0.85, 4, 8).translate(x, Y0 + 0.75, z + 0.2));
      suit.push(new THREE.CapsuleGeometry(0.12, 0.8, 4, 8).translate(x, Y0 + 1.75, z - 0.6), new THREE.CapsuleGeometry(0.12, 0.8, 4, 8).translate(x, Y0 + 1.75, z + 0.6));
      suit.push(new THREE.SphereGeometry(0.3, 16, 12).translate(x, Y0 + 2.7, z));
      addMesh(merge(suit), sm);
      addMesh(new THREE.BoxGeometry(0.1, 0.12, 0.42).translate(x - 0.27, Y0 + 2.74, z), mat(new THREE.MeshBasicMaterial({ color: visorColors[i] })));
      addMesh(new THREE.BoxGeometry(0.06, 0.06, 0.06).translate(x - 0.43, Y0 + 1.95, z), mat(new THREE.MeshBasicMaterial({ color: visorColors[i] })));
      // A strip of light under each case.
      addMesh(new THREE.BoxGeometry(2.62, 0.06, 2.62).translate(x, Y0 + 0.32, z), mat(new THREE.MeshBasicMaterial({ color: visorColors[i] })));
    }
    addMesh(merge(caseG), darkSteelM);
  }

  // The giant Vibe Coin on its plinth.
  const coin = new THREE.Group();
  coin.position.set(COIN.x, Y0 + 4.6, COIN.z);
  group.add(coin);
  {
    const coinFace = (() => {
      const { c, x } = canvas(256, 256);
      const g = x.createRadialGradient(128, 110, 10, 128, 128, 128);
      g.addColorStop(0, "#fff2a8");
      g.addColorStop(1, "#d79a12");
      x.fillStyle = g;
      x.fillRect(0, 0, 256, 256);
      x.strokeStyle = "#a86f00";
      x.lineWidth = 12;
      x.beginPath();
      x.arc(128, 128, 112, 0, Math.PI * 2);
      x.stroke();
      x.fillStyle = "#8a5a00";
      x.font = "900 150px Georgia, serif";
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.fillText("V", 128, 136);
      return keep(tex(c, false));
    })();
    const goldM = mat(new THREE.MeshStandardMaterial({ color: 0xf0b429, roughness: 0.25, metalness: 0.9, emissive: 0x6a4300, emissiveIntensity: 0.6 }));
    const faceM = mat(new THREE.MeshStandardMaterial({ map: coinFace, roughness: 0.3, metalness: 0.6, emissive: 0xffffff, emissiveMap: coinFace, emissiveIntensity: 0.35 }));
    const cg = keep(new THREE.CylinderGeometry(2.6, 2.6, 0.5, 48));
    cg.rotateX(Math.PI / 2);
    coin.add(new THREE.Mesh(cg, [goldM, faceM, faceM]));
    addMesh(new THREE.CylinderGeometry(1.4, 1.8, 2.0, 8).translate(COIN.x, Y0 + 1.0, COIN.z), darkSteelM);
    addMesh(new THREE.TorusGeometry(1.5, 0.05, 6, 32).rotateX(Math.PI / 2).translate(COIN.x, Y0 + 2.02, COIN.z), amberGlow);
    boxes.push({ minX: COIN.x - 1.8, maxX: COIN.x + 1.8, minZ: COIN.z - 1.8, maxZ: COIN.z + 1.8, base: Y0 - 1, height: Y0 + 2 });
  }

  // The cage lift up to The Rock.
  const liftCage = new THREE.Group();
  liftCage.position.set(LIFT.x, Y0, LIFT.z);
  group.add(liftCage);
  {
    const g: THREE.BufferGeometry[] = [];
    for (const [x, z] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]] as const) g.push(new THREE.BoxGeometry(0.12, 3, 0.12).translate(x, 1.5, z));
    for (let y = 0.5; y < 3; y += 0.5) {
      g.push(new THREE.BoxGeometry(3.2, 0.04, 0.04).translate(0, y, -1.6), new THREE.BoxGeometry(0.04, 0.04, 3.2).translate(-1.6, y, 0));
      g.push(new THREE.BoxGeometry(0.04, 0.04, 3.2).translate(1.6, y, 0));
    }
    g.push(new THREE.BoxGeometry(3.3, 0.12, 3.3).translate(0, 3, 0));
    liftCage.add(new THREE.Mesh(keep(merge(g)), darkSteelM));
    liftCage.add(new THREE.Mesh(keep(new THREE.BoxGeometry(3.2, 0.1, 3.2).translate(0, 0.05, 0)), steelM));
    // The shaft above, disappearing into the roof.
    const shaft: THREE.BufferGeometry[] = [];
    for (const [x, z] of [[-1.8, -1.8], [1.8, -1.8], [-1.8, 1.8], [1.8, 1.8]] as const) shaft.push(new THREE.BoxGeometry(0.2, LAIR.h, 0.2).translate(LIFT.x + x, Y0 + LAIR.h / 2, LIFT.z + z));
    addMesh(merge(shaft), steelM);
    addMesh(new THREE.SphereGeometry(0.16, 10, 8).translate(LIFT.x + 1.9, Y0 + 1.4, LIFT.z + 1.9), amberGlow);
  }

  // Bats in the roof: two-winged little shapes that flap and circle.
  const bats: Array<{ m: THREE.Group; wl: THREE.Mesh; wr: THREE.Mesh; r: number; a: number; s: number; y: number; cx: number; cz: number }> = [];
  {
    const batM = mat(new THREE.MeshBasicMaterial({ color: 0x0c0c10, side: THREE.DoubleSide }));
    const wing = keep(new THREE.BufferGeometry());
    wing.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0.55, 0.05, -0.25, 0.45, 0, 0.2], 3));
    const bodyG = keep(new THREE.SphereGeometry(0.1, 6, 4));
    for (let i = 0; i < (low ? 8 : 18); i++) {
      const m = new THREE.Group();
      const wl = new THREE.Mesh(wing, batM);
      const wr = new THREE.Mesh(wing, batM);
      wr.scale.x = -1;
      m.add(wl, wr, new THREE.Mesh(bodyG, batM));
      m.scale.setScalar(1.4);
      group.add(m);
      bats.push({ m, wl, wr, r: 6 + Math.random() * 18, a: Math.random() * Math.PI * 2, s: (0.3 + Math.random() * 0.4) * (Math.random() < 0.5 ? -1 : 1), y: LAIR.h - 6 - Math.random() * 6, cx: -262 + (Math.random() - 0.5) * 30, cz: 62 + (Math.random() - 0.5) * 20 });
    }
  }

  // ---- Signs and departure boards -------------------------------------------------------
  const logo = (() => {
    const { c, x } = canvas(256, 256);
    x.fillStyle = "#7c4dff";
    x.beginPath();
    x.arc(128, 128, 120, 0, Math.PI * 2);
    x.fill();
    x.strokeStyle = "#ffffff";
    x.lineWidth = 20;
    x.lineCap = "round";
    x.lineJoin = "round";
    x.beginPath();
    x.moveTo(62, 80);
    x.lineTo(128, 186);
    x.lineTo(194, 80);
    x.stroke();
    x.lineWidth = 10;
    x.beginPath();
    x.moveTo(52, 206);
    x.bezierCurveTo(100, 180, 156, 232, 204, 206);
    x.stroke();
    return keep(tex(c, false));
  })();
  const logoM = mat(new THREE.MeshBasicMaterial({ map: logo, transparent: true, side: THREE.DoubleSide }));
  const nameSign = (text: string, color: string, x: number, y: number, z: number, ry: number, w = 10) => {
    const t = keep(signTexture([{ text, size: 110, color: "#ffffff" }], color, 1024, 192));
    const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, w * 0.1875)), mat(new THREE.MeshBasicMaterial({ map: t })));
    m.position.set(x, y, z);
    m.rotation.y = ry;
    group.add(m);
  };
  nameSign("PLAZA", "#3b2a7a", -12, Y0 + 3.6, PLAZA.z1 - 0.06, Math.PI);
  nameSign("PLAZA", "#3b2a7a", 12, Y0 + 3.6, PLAZA.z1 - 0.06, Math.PI);
  nameSign("PLAZA", "#3b2a7a", 0, Y0 + 3.2, -3.94, 0, 12);
  nameSign("PIER", "#0b4f4a", -142, Y0 + 3.2, -3.94, 0);
  nameSign("PIER", "#0b4f4a", -118, Y0 + 3.2, -3.94, 0);
  nameSign("THE ROCK", "#3a3a2a", -260, Y0 + 3.6, 9.06, 0, 12);
  for (const [x, z, ry] of [[-6, PLAZA.z1 - 0.07, Math.PI], [6, PLAZA.z1 - 0.07, Math.PI], [-130, PIER.z1 - 0.08, Math.PI]] as const) {
    const m = new THREE.Mesh(keep(new THREE.CircleGeometry(0.9, 32)), logoM);
    m.position.set(x, Y0 + 6.2, z);
    m.rotation.y = ry;
    group.add(m);
  }

  interface Board {
    ctx: CanvasRenderingContext2D;
    tex: THREE.CanvasTexture;
    lines: () => Array<[string, string, string]>;
    last: string;
    flicker: boolean;
  }
  const boards: Board[] = [];
  const board = (x: number, y: number, z: number, ry: number, lines: Board["lines"], flicker = false) => {
    const { c, x: ctx } = canvas(512, 128);
    const t = keep(tex(c, false));
    const bm = mat(new THREE.MeshBasicMaterial({ map: t }));
    const bg = keep(new THREE.PlaneGeometry(4, 1));
    for (const flip of [0, Math.PI]) {
      const m = new THREE.Mesh(bg, bm);
      m.position.set(x, y, z);
      m.rotation.y = ry + flip;
      group.add(m);
    }
    boards.push({ ctx, tex: t, lines, last: "", flicker });
  };

  // ---- Trains ---------------------------------------------------------------------------
  interface Train {
    group: THREE.Group;
    doors: Array<{ m: THREE.Mesh; home: number; dir: number }>;
    ghost: boolean;
    mats: THREE.Material[];
  }
  const makeTrain = (ghost: boolean): Train => {
    const g = new THREE.Group();
    const bodyM = ghost
      ? mat(new THREE.MeshBasicMaterial({ color: 0x3fd8c4, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }))
      : mat(new THREE.MeshStandardMaterial({ color: 0xeef1f6, roughness: 0.35, metalness: 0.4, side: THREE.DoubleSide }));
    const stripeM = ghost ? mat(new THREE.MeshBasicMaterial({ color: 0x9ffff0, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending })) : violetGlow;
    const winM = ghost
      ? mat(new THREE.MeshBasicMaterial({ color: 0x9ffff0, transparent: true, opacity: 0.06, side: THREE.DoubleSide, depthWrite: false }))
      : mat(new THREE.MeshStandardMaterial({ color: 0x16202e, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
    const innerM = ghost ? bodyM : mat(new THREE.MeshStandardMaterial({ color: 0xd7dbe3, roughness: 0.6, side: THREE.DoubleSide, emissive: 0x3a3d48 }));
    const seatM = ghost ? bodyM : mat(new THREE.MeshStandardMaterial({ color: 0x5b3fd1, roughness: 0.7 }));
    const doors: Train["doors"] = [];
    const doorG = keep(new THREE.PlaneGeometry(0.75, 2.1));
    const doorM = ghost ? winM : mat(new THREE.MeshStandardMaterial({ color: 0xc9ced8, roughness: 0.3, metalness: 0.5, side: THREE.DoubleSide }));
    for (let c = 0; c < 3; c++) {
      const cx = (c - 1) * (CAR_L + CAR_GAP);
      const parts: THREE.BufferGeometry[] = [];
      const wins: THREE.BufferGeometry[] = [];
      const inner: THREE.BufferGeometry[] = [];
      const stripes: THREE.BufferGeometry[] = [];
      const seats: THREE.BufferGeometry[] = [];
      // Floor and roof.
      parts.push(new THREE.BoxGeometry(CAR_L, 0.2, CAR_W).translate(cx, -0.1, 0));
      parts.push(new THREE.BoxGeometry(CAR_L, 0.15, CAR_W).translate(cx, CAR_H, 0));
      parts.push(new THREE.BoxGeometry(CAR_L - 0.4, 0.5, CAR_W - 0.3).translate(cx, -0.55, 0));
      // Sides: a lower panel, an upper band, and pillars between the windows and doors.
      for (const s of [-1, 1]) {
        const z = s * (CAR_W / 2);
        parts.push(new THREE.BoxGeometry(CAR_L, 0.95, 0.06).translate(cx, 0.48, z));
        parts.push(new THREE.BoxGeometry(CAR_L, 0.7, 0.06).translate(cx, CAR_H - 0.35, z));
        for (let k = -3; k <= 3; k++) parts.push(new THREE.BoxGeometry(0.22, CAR_H - 1.6, 0.07).translate(cx + k * 2.05, 1.75, z));
        wins.push(new THREE.PlaneGeometry(CAR_L, CAR_H - 1.6).translate(cx, 1.75, z * 0.99));
        stripes.push(new THREE.BoxGeometry(CAR_L, 0.12, 0.08).translate(cx, 0.98, z * 1.01));
        seats.push(new THREE.BoxGeometry(CAR_L - 5, 0.12, 0.6).translate(cx, 0.5, s * (CAR_W / 2 - 0.4)));
        seats.push(new THREE.BoxGeometry(CAR_L - 5, 0.6, 0.1).translate(cx, 0.85, s * (CAR_W / 2 - 0.12)));
        // Two doors per side.
        for (const dx of [-3.1, 3.1]) {
          for (const half of [-1, 1]) {
            const m = new THREE.Mesh(doorG, doorM);
            const home = cx + dx + half * 0.38;
            m.position.set(home, 1.1, z * 1.02);
            g.add(m);
            doors.push({ m, home, dir: half });
          }
        }
      }
      // Ends: noses on the outer cars, a gangway between.
      for (const e of [-1, 1]) {
        const ex = cx + e * (CAR_L / 2);
        const outer = (c === 0 && e === -1) || (c === 2 && e === 1);
        if (outer) {
          const nose = new THREE.BoxGeometry(1.2, CAR_H - 0.3, CAR_W - 0.2);
          const p = nose.attributes.position as THREE.BufferAttribute;
          for (let i = 0; i < p.count; i++) {
            const lx = p.getX(i) * e;
            if (lx > 0) p.setY(i, p.getY(i) * 0.75 - 0.15);
          }
          nose.computeVertexNormals();
          nose.translate(ex + e * 0.55, CAR_H / 2 - 0.1, 0);
          parts.push(nose);
          stripes.push(new THREE.BoxGeometry(0.1, 0.18, 1.6).translate(ex + e * 1.12, 0.9, 0));
        } else {
          inner.push(new THREE.BoxGeometry(0.08, CAR_H, CAR_W).translate(ex, CAR_H / 2, 0));
        }
      }
      // Ceiling light, and poles.
      const light = new THREE.BoxGeometry(CAR_L - 1, 0.05, 0.4).translate(cx, CAR_H - 0.1, 0);
      const poles: THREE.BufferGeometry[] = [];
      for (const px of [-4.5, 0, 4.5]) poles.push(new THREE.CylinderGeometry(0.03, 0.03, CAR_H, 6).translate(cx + px, CAR_H / 2, 0));
      g.add(new THREE.Mesh(keep(merge(parts)), bodyM));
      g.add(new THREE.Mesh(keep(merge(wins)), winM));
      g.add(new THREE.Mesh(keep(merge(stripes)), stripeM));
      g.add(new THREE.Mesh(keep(merge(seats)), seatM));
      if (inner.length) g.add(new THREE.Mesh(keep(merge(inner)), innerM));
      g.add(new THREE.Mesh(keep(light), ghost ? stripeM : lampM));
      g.add(new THREE.Mesh(keep(merge(poles)), ghost ? stripeM : steelM));
    }
    // Headlamps both ends.
    const heads: THREE.BufferGeometry[] = [];
    const endX = 1.5 * CAR_L + CAR_GAP + 1.1;
    for (const e of [-1, 1]) for (const s of [-0.9, 0.9]) heads.push(new THREE.SphereGeometry(0.14, 8, 6).translate(e * endX, 0.55, s));
    g.add(new THREE.Mesh(keep(merge(heads)), ghost ? stripeM : lampM));
    // The ghost line carries passengers nobody can quite see.
    if (ghost) {
      const figs: THREE.BufferGeometry[] = [];
      for (const [x, z] of [[-14, 0.8], [-9, -0.7], [-1, 0.6], [4, -0.8], [11, 0.4], [15, -0.6]] as const) {
        figs.push(new THREE.CapsuleGeometry(0.25, 0.9, 4, 8).translate(x, 1.0, z), new THREE.SphereGeometry(0.2, 10, 8).translate(x, 1.85, z));
      }
      g.add(new THREE.Mesh(keep(merge(figs)), stripeM));
    }
    group.add(g);
    return { group: g, doors, ghost, mats: [bodyM, stripeM, winM] };
  };
  const vibeTrain = makeTrain(false);
  const ghostTrain = makeTrain(true);
  vibeTrain.group.position.set(0, Y0 + 0.05, ZA);
  ghostTrain.group.position.set(-130, Y0 + 0.05, ZG);

  // ---- Surface: the kiosks and the hatch ---------------------------------------------------
  const kiosk = (k: { x: number; y: number; z: number }, label: string) => {
    const kg = new THREE.Group();
    kg.position.set(k.x, k.y, k.z);
    group.add(kg);
    const frame: THREE.BufferGeometry[] = [];
    // A glass pavilion, 4 x 5, open on its -z face, a canopy roof.
    frame.push(new THREE.BoxGeometry(4.6, 0.25, 5.6).translate(0, 3.2, 0));
    for (const [x, z] of [[-2.1, -2.6], [2.1, -2.6], [-2.1, 2.6], [2.1, 2.6]] as const) frame.push(new THREE.BoxGeometry(0.16, 3.2, 0.16).translate(x, 1.6, z));
    frame.push(new THREE.BoxGeometry(4.4, 0.2, 5.2).translate(0, 0.1, 0));
    const fm = new THREE.Mesh(keep(merge(frame)), darkSteelM);
    fm.castShadow = !low;
    kg.add(fm);
    const glass: THREE.BufferGeometry[] = [];
    glass.push(new THREE.PlaneGeometry(4.2, 2.9).translate(0, 1.65, 2.6));
    for (const s of [-1, 1]) glass.push(new THREE.PlaneGeometry(5.2, 2.9).rotateY(Math.PI / 2).translate(s * 2.1, 1.65, 0));
    kg.add(new THREE.Mesh(keep(merge(glass)), glassM));
    // Stairs going down into a lit well.
    const st: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) st.push(new THREE.BoxGeometry(2.6, 0.1, 0.55).translate(0, 0.22 - i * 0.0, -1.8 + i * 0.6));
    kg.add(new THREE.Mesh(keep(merge(st)), floorM));
    const well = new THREE.Mesh(keep(new THREE.PlaneGeometry(2.6, 3.4)), mat(new THREE.MeshBasicMaterial({ color: 0x241a4d })));
    well.rotation.x = -Math.PI / 2;
    well.position.set(0, 0.215, 0.6);
    kg.add(well);
    const glowStrip = new THREE.Mesh(keep(new THREE.BoxGeometry(4.62, 0.12, 5.62)), violetGlow);
    glowStrip.position.y = 3.05;
    kg.add(glowStrip);
    // The sign on a post: the logo and the name.
    const post = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.09, 0.09, 4.6, 8)), darkSteelM);
    post.position.set(-2.8, 2.3, -2.6);
    kg.add(post);
    const disc = new THREE.Mesh(keep(new THREE.CircleGeometry(0.7, 32)), logoM);
    disc.position.set(-2.8, 4.7, -2.6);
    kg.add(disc);
    const st2 = keep(signTexture([{ text: "VIBE METRO", size: 92, color: "#ffffff" }, { text: label, size: 54, color: "#d9ccff" }], "#2a1b66", 1024, 256));
    const signM = mat(new THREE.MeshBasicMaterial({ map: st2 }));
    const signG = keep(new THREE.PlaneGeometry(4.2, 1.05));
    for (const flip of [0, Math.PI]) {
      const sign = new THREE.Mesh(signG, signM);
      sign.position.set(0, 3.9, -2.75 + (flip ? -0.02 : 0));
      sign.rotation.y = flip;
      kg.add(sign);
    }
    // A plinth under it, so it stands on the sand wherever the beach sits.
    const plinth = new THREE.Mesh(keep(new THREE.BoxGeometry(4.6, 3, 5.6)), darkSteelM);
    plinth.position.y = -1.5;
    kg.add(plinth);
    // The canopy is solid, so you can land on it (Jack, Dec 4: you used to fall
    // straight through the roof and into the stairs).
    boxes.push({ minX: k.x - 2.3, maxX: k.x + 2.3, minZ: k.z - 2.8, maxZ: k.z + 2.8, base: k.y + 3.05, height: k.y + 3.35 });
    boxes.push({ minX: k.x - 2.3, maxX: k.x + 2.3, minZ: k.z + 2.5, maxZ: k.z + 2.8, base: k.y, height: k.y + 3.3 });
    boxes.push({ minX: k.x - 2.3, maxX: k.x - 2.0, minZ: k.z - 2.8, maxZ: k.z + 2.8, base: k.y, height: k.y + 3.3 });
    boxes.push({ minX: k.x + 2.0, maxX: k.x + 2.3, minZ: k.z - 2.8, maxZ: k.z + 2.8, base: k.y, height: k.y + 3.3 });
    return disc;
  };
  const discs = [kiosk(KIOSK_PLAZA, "PLAZA STATION"), kiosk(KIOSK_PIER, "PIER STATION")];
  // The hatch: rusty, round, with a wheel. It looks like it has not opened in years.
  const hatchWheel = new THREE.Group();
  {
    const rustM = mat(new THREE.MeshStandardMaterial({ color: 0x7a4a2a, roughness: 0.9, metalness: 0.4 }));
    const hatch = new THREE.Mesh(keep(new THREE.CylinderGeometry(1.0, 1.1, 0.25, 24)), rustM);
    hatch.position.set(HATCH.x, HATCH.y + 0.12, HATCH.z);
    group.add(hatch);
    hatchWheel.position.set(HATCH.x, HATCH.y + 0.4, HATCH.z);
    const tor = new THREE.Mesh(keep(new THREE.TorusGeometry(0.5, 0.05, 6, 20)), rustM);
    tor.rotation.x = Math.PI / 2;
    hatchWheel.add(tor);
    for (let i = 0; i < 3; i++) {
      const sp = new THREE.Mesh(keep(new THREE.BoxGeometry(1.0, 0.05, 0.06)), rustM);
      sp.rotation.y = (i / 3) * Math.PI;
      hatchWheel.add(sp);
    }
    group.add(hatchWheel);
  }

  // ---- State -------------------------------------------------------------------------------
  let offset = 0;
  const now = () => Date.now() / 1000 + offset;
  let hollowOpen = false;
  try {
    hollowOpen = localStorage.getItem(HOLLOW_KEY) === "1";
  } catch {
    /* private mode: the wall closes again next visit */
  }
  let wallLift = hollowOpen ? 1 : 0;
  let clockSpin = hollowOpen ? 1 : 0;
  const removeDoorBox = () => {
    const i = boxes.indexOf(doorBox);
    if (i >= 0) boxes.splice(i, 1);
  };
  if (hollowOpen) removeDoorBox();

  let riding: null | { line: MetroLine; train: Train; to: 0 | 1; started: number } = null;
  let watching: null | { index: number; since: number } = null;
  let cruiserBoost = 0;
  let coinSpin = 0;
  let toast = "";
  let toastT = 0;
  const queue: MetroEvent[] = [];
  const say = (s: string, secs = 4) => {
    toast = s;
    toastT = secs;
  };
  const lastAt = { vibe: null as 0 | 1 | null, ghost: null as 0 | 1 | null };
  let player = V(0, 0, 0);
  let time = 0;
  let night = false;

  const CAMS: Array<{ label: string; eye: THREE.Vector3; look: THREE.Vector3 }> = [
    { label: "CAM 01 · VIBE PLAZA", eye: V(26, 22, 30), look: V(0, 1, 0) },
    { label: "CAM 02 · VIBE GATE BRIDGE", eye: V(-300, 34, -104), look: V(-400, 14, -140) },
    { label: "CAM 03 · THE ROCK", eye: V(-292, 28, -262), look: V(-340, 6, -300) },
    { label: "CAM 04 · THE PIER", eye: V(-160, 14, -150), look: V(-200, 2, -176) },
    { label: "CAM 05 · VIBE ASHRAM", eye: V(100, 30, 200), look: V(140, 2, 252) },
    { label: "CAM 06 · DOWNTOWN", eye: V(80, 60, -90), look: V(0, 20, 0) },
  ];

  const station = (p: THREE.Vector3): "plaza" | "pier" | "rock" | "hollow" | "passage" | null => {
    if (p.y > Y0 + 30 || p.y < Y0 - 20) return null;
    const inR = (r: { x0: number; x1: number; z0: number; z1: number }) => p.x >= r.x0 && p.x <= r.x1 && p.z >= r.z0 && p.z <= r.z1;
    if (inR(PLAZA)) return "plaza";
    if (inR(PIER)) return "pier";
    if (inR(PASSAGE)) return "passage";
    if (inR(ROCK)) return "rock";
    if (inR(LAIR)) return "hollow";
    return null;
  };
  const below = (p: THREE.Vector3) => p.y < -100 && p.y > Y0 - 30 && p.x > -330 && p.x < 45 && p.z > -8 && p.z < 100;
  const near = (p: THREE.Vector3, x: number, y: number, z: number, r: number, hy = 3) => Math.hypot(p.x - x, p.z - z) < r && p.y > y - 1 && p.y < y + hy;
  /**
   * Standing at the top of a kiosk's stairs: on your feet inside the glass, or
   * in its open doorway, never on the canopy or flying past. It used to be a
   * 3.4 m circle at any height up to 3 m, so E pressed for something else
   * nearby (or a jetpack pass over the roof) dropped you into the station
   * without meaning to (Jack, Dec 4).
   */
  const atStairs = (p: THREE.Vector3, k: { x: number; y: number; z: number }, hy: number) =>
    Math.abs(p.x - k.x) < 2.0 && p.z > k.z - 3.4 && p.z < k.z + 2.5 && p.y > k.y - 1 && p.y < k.y + hy;

  const PLACES = {
    plazaBelow: { pos: V(0, Y0 + 0.2, 11), yaw: 0 },
    pierBelow: { pos: V(-94, Y0 + 0.2, 6), yaw: Math.PI / 2 },
    hollowBelow: { pos: V(LIFT.x + 3.5, Y0 + 0.2, LIFT.z + 3), yaw: -Math.PI * 0.8 },
    plazaUp: { pos: V(KIOSK_PLAZA.x, 0.4, KIOSK_PLAZA.z - 4.5), yaw: 0 },
    pierUp: { pos: V(KIOSK_PIER.x, 1.2, KIOSK_PIER.z - 4.5), yaw: 0 },
    rockUp: { pos: V(HATCH.x + 2, HATCH.y + 0.6, HATCH.z + 2), yaw: 0 },
  };
  // A chase-camera yaw looks along -(sin, cos); a place's yaw is the way the camera faces.

  type Act = { kind: MetroAction; emoji: string; label: string };
  const actionAt = (p: THREE.Vector3): Act | null => {
    // The First Drawing: on the Ghost Line, something is taped under a seat (src/mystery).
    if (riding) return riding.line.id === "ghost" && !hasPiece("ghost") ? { kind: "scrap", emoji: "🖍️", label: "Look under the seat" } : null;
    if (watching) return { kind: "watch", emoji: "📺", label: watching.index < CAMS.length - 1 ? "Next camera" : "Stand up" };
    if (atStairs(p, KIOSK_PLAZA, 2)) return { kind: "down-plaza", emoji: "🚇", label: "Take the stairs down to the Vibe Metro" };
    if (atStairs(p, KIOSK_PIER, 3)) return { kind: "down-pier", emoji: "🚇", label: "Take the stairs down to the Vibe Metro" };
    if (near(p, HATCH.x, HATCH.y, HATCH.z, 2.4)) return { kind: "down-hatch", emoji: "🕳️", label: hollowOpen ? "Climb down to The Hollow" : "Open the rusty hatch" };
    const st = station(p);
    if (!st) return null;
    const t = now();
    if (st === "plaza") {
      if (near(p, 0, Y0, 18, 3)) return { kind: "up-plaza", emoji: "⬆️", label: "Up to the Plaza" };
      const s = trainAt(VIBE_LINE, t);
      if (p.z < 12 && s.at === 0 && s.boarding) return { kind: "board", emoji: "🚇", label: "Board the Vibe Line to Pier" };
    }
    if (st === "passage") return { kind: "up-pier", emoji: "⬆️", label: "Up to the Pier" };
    if (st === "pier") {
      const a = trainAt(VIBE_LINE, t);
      const gh = trainAt(GHOST_LINE, t);
      if (p.z < 6 && a.at === 1 && a.boarding) return { kind: "board", emoji: "🚇", label: "Board the Vibe Line to Plaza" };
      if (p.z >= 6 && gh.at === 0 && gh.boarding) return { kind: "board", emoji: "👻", label: "Board the Ghost Line" };
    }
    if (st === "rock") {
      if (!hollowOpen && Math.hypot(p.x - CLOCK.x, p.z - (CLOCK.z - 1)) < 3) return { kind: "clock", emoji: "🕛", label: "Set the old clock to midnight" };
      const gh = trainAt(GHOST_LINE, t);
      if (gh.at === 1 && gh.boarding) return { kind: "board", emoji: "👻", label: "Board the Ghost Line back to Pier" };
    }
    if (st === "hollow") {
      if (near(p, LIFT.x, Y0, LIFT.z, 3.6)) return { kind: "up-rock", emoji: "🛗", label: "Ride the lift up to The Rock" };
      if (near(p, CHAIR.x, Y0 + DECK.top, CHAIR.z, 2.6)) return { kind: "watch", emoji: "📺", label: "Watch the city" };
      if (Math.hypot(p.x - TURNTABLE.x, p.z - TURNTABLE.z) < TURNTABLE.r + 1.5 && p.y < Y0 + 1) return { kind: "cruiser", emoji: "🏎️", label: "Spin up the Night Cruiser" };
      if (near(p, COIN.x, Y0, COIN.z, 4)) return { kind: "coin", emoji: "🪙", label: "Touch the giant Vibe Coin" };
    }
    return null;
  };

  const placeLabel = (p: THREE.Vector3): string | null => {
    const st = station(p);
    if (st === "plaza") return "Plaza station";
    if (st === "pier" || st === "passage") return "Pier station";
    if (st === "rock") return "The Rock · closed station";
    if (st === "hollow") return "The Hollow";
    if (near(p, KIOSK_PLAZA.x, KIOSK_PLAZA.y, KIOSK_PLAZA.z, 8) || near(p, KIOSK_PIER.x, KIOSK_PIER.y, KIOSK_PIER.z, 8, 6)) return "Vibe Metro";
    return null;
  };
  const boardsFor = (p: THREE.Vector3): string[] => {
    const st = station(p);
    const t = now();
    if (st === "plaza") return [`Vibe Line to Pier · ${boardLine(VIBE_LINE, 0, t)}`];
    if (st === "pier" || st === "passage") return [`Vibe Line to Plaza · ${boardLine(VIBE_LINE, 1, t)}`, `Ghost Line · not in service`];
    if (st === "rock") return [`Ghost Line to Pier · ${boardLine(GHOST_LINE, 1, t)}`];
    return [];
  };

  board(0, Y0 + 4.6, 12.6, Math.PI, () => [["VIBE LINE", "PIER", boardLine(VIBE_LINE, 0, now())]]);
  board(0, Y0 + 4.6, 12.4, 0, () => [["VIBE LINE", "PIER", boardLine(VIBE_LINE, 0, now())]]);
  board(-130, Y0 + 4.2, 4.0, 0, () => [["VIBE LINE", "PLAZA", boardLine(VIBE_LINE, 1, now())]]);
  board(-130, Y0 + 4.2, 8.0, Math.PI, () => [["GHOST LINE", "???", "NOT IN SERVICE"]], true);
  board(-260, Y0 + 4.0, 22, 0, () => [["GHOST LINE", "PIER", boardLine(GHOST_LINE, 1, now())]], true);
  // The station name boards double as signs on the monitor wall.

  const drawBoard = (b: Board) => {
    const rows = b.lines();
    const key = rows.map((r) => r.join("|")).join("/") + (b.flicker ? Math.floor(time * 3) % 7 : "");
    if (key === b.last) return;
    b.last = key;
    const x = b.ctx;
    x.fillStyle = "#08090c";
    x.fillRect(0, 0, 512, 128);
    const dim = b.flicker && Math.floor(time * 3) % 7 === 0;
    for (const [i, [line, dest, info]] of rows.entries()) {
      x.font = "700 30px monospace";
      x.fillStyle = dim ? "#4a3a10" : "#ffb347";
      x.textAlign = "left";
      x.fillText(line, 16, 44 + i * 40);
      x.textAlign = "right";
      x.fillText(dest, 496, 44 + i * 40);
      x.font = "700 26px monospace";
      x.fillStyle = dim ? "#20402a" : "#7dffa8";
      x.textAlign = "left";
      x.fillText(info.toUpperCase(), 16, 96 + i * 40);
    }
    b.tex.needsUpdate = true;
  };

  // The monitor wall's picture: six "camera" tiles and a city map strip.
  let monT = 0;
  const drawMonitors = () => {
    const x = mon.x;
    const w = MON_W / 7;
    const h = MON_H * 0.75;
    x.fillStyle = "#020408";
    x.fillRect(0, 0, MON_W, MON_H);
    for (let i = 0; i < 7; i++) {
      const ox = i * w;
      const g = x.createLinearGradient(ox, 0, ox, h);
      const hue = [210, 180, 260, 200, 150, 280, 190][i];
      g.addColorStop(0, `hsl(${hue},65%,${night ? 22 : 40}%)`);
      g.addColorStop(1, `hsl(${hue},55%,${night ? 10 : 20}%)`);
      x.fillStyle = g;
      x.fillRect(ox + 4, 4, w - 8, h - 8);
      // A skyline silhouette, different per screen.
      x.fillStyle = `hsla(${hue},40%,8%,0.85)`;
      let bx = ox + 6;
      let k = i * 13 + 1;
      while (bx < ox + w - 8) {
        k = (k * 9301 + 49297) % 233280;
        const bw = 6 + (k % 14);
        const bh = 20 + (k % 90);
        x.fillRect(bx, h - 8 - bh, bw, bh);
        bx += bw + 2;
      }
      // A moving dot: somebody out there.
      const dx = ox + 10 + ((Math.sin(time * 0.7 + i) + 1) / 2) * (w - 20);
      x.fillStyle = "#ff4a5a";
      x.beginPath();
      x.arc(dx, h * 0.7, 3, 0, Math.PI * 2);
      x.fill();
      // Scanlines and noise.
      x.fillStyle = "rgba(255,255,255,0.05)";
      for (let y = 4 + ((time * 40) % 4); y < h - 4; y += 4) x.fillRect(ox + 4, y, w - 8, 1);
      x.fillStyle = "#cfe8ff";
      x.font = "700 13px monospace";
      x.textAlign = "left";
      x.fillText(i < 6 ? CAMS[i].label.replace(" · ", " ") : "SIGNAL", ox + 10, 22);
      if (Math.floor(time * 2 + i) % 2 === 0) {
        x.fillStyle = "#ff4a5a";
        x.fillText("● REC", ox + w - 62, h - 14);
      }
    }
    // The map strip (the big screen samples the top quarter... of a 0.25 band at the top).
    const my = h;
    x.fillStyle = "#03121a";
    x.fillRect(0, my, MON_W, MON_H - my);
    x.strokeStyle = "#1de9b6";
    x.lineWidth = 2;
    for (let gx = 0; gx < MON_W; gx += 32) {
      x.globalAlpha = 0.25;
      x.beginPath();
      x.moveTo(gx, my);
      x.lineTo(gx, MON_H);
      x.stroke();
    }
    x.globalAlpha = 1;
    // The metro lines on the map, with the trains as dots.
    const lx = (wx: number) => MON_W * 0.9 + (wx / 300) * MON_W * 0.8;
    x.strokeStyle = "#9d7bff";
    x.lineWidth = 6;
    x.beginPath();
    x.moveTo(lx(-130), my + 40);
    x.lineTo(lx(0), my + 40);
    x.stroke();
    x.strokeStyle = "#3ff3d6";
    x.setLineDash([12, 10]);
    x.beginPath();
    x.moveTo(lx(-260), my + 64);
    x.lineTo(lx(-130), my + 64);
    x.stroke();
    x.setLineDash([]);
    const t = now();
    const a = trainAt(VIBE_LINE, t);
    const gh = trainAt(GHOST_LINE, t);
    x.fillStyle = "#ffffff";
    x.beginPath();
    x.arc(lx(a.x), my + 40, 8, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = "#b6fff3";
    x.beginPath();
    x.arc(lx(gh.x), my + 64, 8, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = "#cfe8ff";
    x.font = "700 16px monospace";
    x.textAlign = "center";
    x.fillText("PLAZA", lx(0), my + 22);
    x.fillText("PIER", lx(-130), my + 22);
    x.fillText("THE ROCK", lx(-260), my + 88);
    x.textAlign = "left";
    x.fillText("THE HOLLOW · CITY WATCH", 12, my + 22);
    monTex.needsUpdate = true;
  };

  const arrivePlace = (line: MetroLine, stop: 0 | 1): MetroPlace => {
    const st = line.stops[stop];
    if (st.id === "plaza") return { pos: V(st.x + 4, Y0 + 0.2, 5.5), yaw: 0 };
    if (st.id === "pier") return line.id === "vibe" ? { pos: V(st.x + 4, Y0 + 0.2, 4), yaw: 0 } : { pos: V(st.x + 4, Y0 + 0.2, 8), yaw: Math.PI };
    return { pos: V(st.x + 4, Y0 + 0.2, 19.5), yaw: Math.PI };
  };

  const lockV = V(0, 0, 0);
  const shotEye = V(0, 0, 0);
  const shotLook = V(0, 0, 0);

  const applyTrain = (tr: Train, line: MetroLine, s: TrainState, z: number) => {
    tr.group.position.x = s.x;
    for (const d of tr.doors) d.m.position.x = d.home + d.dir * s.doors * 0.72;
    if (tr.ghost) {
      // A ghost does not quite hold still.
      const f = 0.2 + Math.sin(time * 9.1) * 0.03 + (Math.sin(time * 1.7) > 0.93 ? -0.12 : 0);
      (tr.mats[0] as THREE.MeshBasicMaterial).opacity = Math.max(0.06, f);
      tr.group.position.y = Y0 + 0.05 + Math.sin(time * 1.3) * 0.05;
    }
    void line;
    void z;
  };

  /*
   * Everything 160 m down (the stations, the tunnels, both trains, The Hollow)
   * moves into one sub-group that is simply not drawn while you and the
   * camera are up in the city. Nobody can see it from there, but the frustum
   * test cannot know that: looking out over the plaza it was 200 to 400 draw
   * calls (158 of them transparent) of a subway nobody was in. The surface
   * kiosks and the hatch stay where they are. It stays drawn for the first
   * half minute, while the Glitch Guard compiles every material on the load
   * screen, so going down never compiles a shader mid-fade.
   */
  const deepGroup = new THREE.Group();
  deepGroup.name = "vibe-metro-deep";
  {
    const box = new THREE.Box3();
    for (const child of [...group.children]) {
      box.setFromObject(child);
      if (!box.isEmpty() && box.max.y < Y0 + 60) deepGroup.add(child);
    }
    group.add(deepGroup);
  }
  // Wall clock, not `time`: dt is clamped, so a slow machine's first half
  // minute would otherwise last several.
  const builtAt = performance.now();

  return {
    group,
    boxes,
    benches,
    entrance: V(KIOSK_PLAZA.x, 0.3, KIOSK_PLAZA.z - 5),
    spawn: PLACES.plazaBelow,
    hollowSpawn: PLACES.hollowBelow,
    below,
    indoors: (p) => {
      const st = station(p);
      return st === "plaza" || st === "pier" || st === "passage" || st === "rock";
    },
    inHollow: (p) => station(p) === "hollow",
    act(p) {
      const a = actionAt(p);
      if (!a) return null;
      const go = (pl: MetroPlace) => {
        queue.push({ type: "move" });
        return { pos: pl.pos.clone(), yaw: pl.yaw };
      };
      switch (a.kind) {
        case "down-plaza":
          say("Plaza station. Trains to Pier every minute.");
          return go(PLACES.plazaBelow);
        case "down-pier":
          say("Pier station. The far platform says not in service.");
          return go(PLACES.pierBelow);
        case "down-hatch":
          if (!hollowOpen) {
            hollowOpen = true;
            try {
              localStorage.setItem(HOLLOW_KEY, "1");
            } catch {
              /* fine */
            }
            removeDoorBox();
            queue.push({ type: "secret" });
          }
          queue.push({ type: "found", title: "🦇 The Hollow", body: "A secret base under The Rock. Watch the city from the chair, spin up the car, and catch the Ghost Line home." });
          return go(PLACES.hollowBelow);
        case "up-plaza":
          return go(PLACES.plazaUp);
        case "up-pier":
          return go(PLACES.pierUp);
        case "up-rock":
          say("Up the lift and out of a rusty hatch on The Rock.");
          return go(PLACES.rockUp);
        case "board": {
          const st = station(p);
          const t = now();
          let line: MetroLine = VIBE_LINE;
          if (st === "rock" || (st === "pier" && p.z >= 6)) line = GHOST_LINE;
          const s = trainAt(line, t);
          if (s.at === null || !s.boarding) return null;
          riding = { line, train: line.id === "ghost" ? ghostTrain : vibeTrain, to: s.at === 0 ? 1 : 0, started: t };
          say(line.id === "ghost" ? "The doors close by themselves. Nobody else gets on." : `Vibe Line to ${line.stops[s.at === 0 ? 1 : 0].name}. Stand clear of the doors.`);
          return null;
        }
        case "scrap":
          say("Somebody taped something under the seat. Nobody else would ever have found it.", 5);
          findPiece("ghost");
          return null;
        case "clock":
          hollowOpen = true;
          try {
            localStorage.setItem(HOLLOW_KEY, "1");
          } catch {
            /* fine */
          }
          removeDoorBox();
          queue.push({ type: "secret" });
          say("The clock strikes twelve. Something heavy moves behind the wall.", 5);
          return null;
        case "watch":
          if (!watching) {
            watching = { index: 0, since: time };
            return { pos: V(CHAIR.x, Y0 + DECK.top + 0.1, CHAIR.z + 0.6), yaw: 0 };
          }
          if (watching.index < CAMS.length - 1) {
            watching.index++;
            watching.since = time;
          } else watching = null;
          return null;
        case "cruiser":
          cruiserBoost = 10;
          say("The Night Cruiser wakes up. Nice.");
          return null;
        case "coin":
          queue.push({ type: "found", title: "🪙 The giant Vibe Coin", body: "It is very heavy, and it is staying here." });
          coinSpin = 6;
          return null;
      }
      return null;
    },
    update(dt, p, o) {
      time += dt;
      player = p;
      deepGroup.visible = performance.now() - builtAt < 30000 || p.y < Y0 + 100 || (o.cameraY ?? p.y) < Y0 + 100;
      night = o.night;
      if (toastT > 0) {
        toastT -= dt;
        if (toastT <= 0) toast = "";
      }
      const t = now();
      const sv = trainAt(VIBE_LINE, t);
      const sg = trainAt(GHOST_LINE, t);
      applyTrain(vibeTrain, VIBE_LINE, sv, ZA);
      applyTrain(ghostTrain, GHOST_LINE, sg, ZG);
      // Platform doors follow the train at that platform.
      for (const sd of [doorsPlaza, doorsPierA, doorsPierG]) {
        const s = sd.line.id === "vibe" ? sv : sg;
        const want = s.at === sd.stop ? s.doors : 0;
        sd.open = want;
        sd.panels.forEach((m, i) => (m.position.x = sd.homes[i] + (i % 2 ? 1 : -1) * want * 0.72));
      }
      // Arrivals: a chime for whoever is on that platform.
      const pst = station(p);
      for (const [key, s, line] of [["vibe", sv, VIBE_LINE], ["ghost", sg, GHOST_LINE]] as const) {
        if (s.at !== lastAt[key] && s.at !== null) {
          const stopId = line.stops[s.at].id;
          if (pst === stopId || (riding && riding.line === line)) queue.push({ type: "arrive", ghost: key === "ghost" });
        }
        lastAt[key] = s.at;
      }
      // The secret wall rises, the clock hands sweep round to twelve.
      if (hollowOpen && wallLift < 1) wallLift = Math.min(1, wallLift + dt / 2.5);
      if (hollowOpen && clockSpin < 1) clockSpin = Math.min(1, clockSpin + dt / 1.2);
      secretWall.position.y = Y0 + DOOR.h / 2 + wallLift * (DOOR.h + 0.2);
      secretWall.visible = wallLift < 0.999;
      hourHand.rotation.z = -2.1 + clockSpin * 2.1;
      minHand.rotation.z = -4.3 + clockSpin * 4.3;

      const deep = below(p);
      if (deep || near(p, HATCH.x, HATCH.y, HATCH.z, 40, 40)) hatchWheel.rotation.y += dt * 0.05;
      for (const d of discs) d.rotation.y += dt * 0.6;

      if (deep) {
        for (const b of boards) drawBoard(b);
        const inHollow = station(p) === "hollow" || station(p) === "rock";
        if (inHollow) {
          monT -= dt;
          if (monT <= 0) {
            monT = 0.4;
            drawMonitors();
          }
          fallTex.offset.y -= dt * 1.6;
          for (let i = 0; i < mistN; i++) {
            const sd = mistSeed[i];
            const k = (time * 0.15 + sd * 0.37) % 1;
            mistPos[i * 3] = LAIR.x0 + 3 + Math.abs(Math.sin(sd)) * 10 + k * 3;
            mistPos[i * 3 + 1] = Y0 + 0.4 + k * 5;
            mistPos[i * 3 + 2] = 45 + ((sd * 7.3) % 26);
          }
          mistGeo.attributes.position.needsUpdate = true;
          // The car: a slow turn, a fast one when somebody spins it up.
          if (cruiserBoost > 0) cruiserBoost -= dt;
          turntable.rotation.y += dt * (cruiserBoost > 0 ? 1.4 : 0.12);
          underglow.opacity = 0.45 + (cruiserBoost > 0 ? 0.4 * (0.5 + 0.5 * Math.sin(time * 10)) : 0.1 * Math.sin(time * 1.5));
          if (coinSpin > 0) coinSpin -= dt;
          coin.rotation.y += dt * (coinSpin > 0 ? 6 : 0.5);
          coin.position.y = Y0 + 4.6 + Math.sin(time * 1.2) * 0.15;
          for (const b of bats) {
            b.a += dt * b.s;
            b.m.position.set(b.cx + Math.cos(b.a) * b.r, Y0 + b.y + Math.sin(b.a * 3) * 0.6, b.cz + Math.sin(b.a) * b.r * 0.6);
            b.m.rotation.y = -b.a + (b.s > 0 ? Math.PI : 0);
            const f = Math.sin(time * 18 + b.r) * 0.9;
            b.wl.rotation.z = f;
            b.wr.rotation.z = -f;
          }
        }
      }

      // Watching the city: leave the chair and it stops; the cameras step on their own too.
      if (watching) {
        if (Math.hypot(p.x - CHAIR.x, p.z - CHAIR.z) > 3 || station(p) !== "hollow") watching = null;
        else if (time - watching.since > 7) {
          watching.index = (watching.index + 1) % CAMS.length;
          watching.since = time;
        }
      }

      if (riding) {
        const s = riding.line.id === "ghost" ? sg : sv;
        const z = riding.line.id === "ghost" ? ZG : ZA;
        if (s.at === riding.to && s.doors > 0.7) {
          const pl = arrivePlace(riding.line, riding.to);
          const name = riding.line.stops[riding.to].name;
          const ghost = riding.line.id === "ghost";
          riding = null;
          say(ghost && name === "The Rock" ? "The Rock. This station closed a long time ago. Look around." : `${name}. Mind the gap.`, 5);
          if (ghost && name === "The Rock") queue.push({ type: "found", title: "👻 The Rock station", body: "A station that is not on any map. That old clock looks like it wants setting." });
          lockV.copy(pl.pos);
          return lockV;
        }
        lockV.set(s.x, Y0 + 0.1, z + 0.4);
        return lockV;
      }
      if (watching) {
        lockV.set(CHAIR.x, Y0 + DECK.top + 0.1, CHAIR.z + 0.6);
        return lockV;
      }
      return null;
    },
    cameraShot() {
      if (riding) {
        const s = riding.line.id === "ghost" ? trainAt(GHOST_LINE, now()) : trainAt(VIBE_LINE, now());
        const z = riding.line.id === "ghost" ? ZG : ZA;
        const dir = Math.sign(riding.line.stops[riding.to].x - riding.line.stops[riding.to === 1 ? 0 : 1].x) || 1;
        shotEye.set(s.x - dir * 5.5, Y0 + 2.4, z - 0.9);
        shotLook.set(s.x + dir * 4, Y0 + 1.2, z + 0.3);
        return { eye: shotEye, look: shotLook, fov: 66, player: true };
      }
      if (watching) {
        const c = CAMS[watching.index];
        const k = (time - watching.since) * 0.6;
        shotEye.copy(c.eye).add(V(Math.sin(k) * 3, 0, Math.cos(k) * 3));
        return { eye: shotEye, look: c.look, fov: 55 };
      }
      return null;
    },
    ui() {
      const p = player;
      const a = actionAt(p);
      return {
        below: below(p),
        place: riding ? null : placeLabel(p),
        boards: riding ? [] : boardsFor(p),
        action: a,
        riding: riding
          ? {
              line: riding.line.name,
              to: riding.line.stops[riding.to].name,
              ghost: riding.line.id === "ghost",
              secs: (() => {
                const s = trainAt(riding.line, now());
                if (s.at !== null) return Math.ceil(s.leavesIn + riding.line.travel);
                return Math.max(0, Math.ceil((1 - s.progress) * riding.line.travel));
              })(),
            }
          : null,
        watching: watching ? { label: CAMS[watching.index].label, index: watching.index, count: CAMS.length } : null,
        toast,
      };
    },
    events() {
      return queue.splice(0, queue.length);
    },
    seek(s) {
      offset += s;
    },
    clock: now,
    trains: () => ({ vibe: trainAt(VIBE_LINE, now()), ghost: trainAt(GHOST_LINE, now()) }),
    hollowOpen: () => hollowOpen,
    dispose() {
      group.removeFromParent();
      for (const t of trash) t.dispose();
      trash.length = 0;
    },
  };
}
