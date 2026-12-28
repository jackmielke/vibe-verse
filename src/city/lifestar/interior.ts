/**
 * The inside of the Life Star, room by room.
 *
 * Every room is its own group so only the one you are in and its neighbours
 * are ever drawn (`NEIGHBOURS`). Static things go through a `Kit`, which
 * bakes the room's lamps into them; the handful of things that move are
 * returned in `Interior` for `index.ts` to run.
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  BEAM_DESK,
  BRIDGE_DOOR,
  BRIDGE_Y,
  BUTTON,
  HARD_BUTTON,
  CHAIR,
  CRATES,
  DECK,
  DESKS,
  doorBase,
  STAR_DESK,
  UNKNOWN_DOOR_Z,
  UNKNOWN_SKY,
  DOCK_SPOT,
  DOOR,
  DOORS,
  DRUM,
  FIRSTS,
  FLOWERS,
  GIGGLES,
  HOLO,
  LIFTS,
  MEMORY,
  MOUTH,
  PODS,
  POD_YAW,
  ROOMS,
  SCOPE,
  SPARKS,
  SEALED,
  STACKS,
  firstAt,
  DRAWING_FRAME,
  memoryPad,
  type RoomId,
} from "./layout";
import { SEED_PAINT, seedshipParts } from "@/city/jets/seedship";
import { Kit, SignAtlas, rng, signText, type Amb, type Lamp, type Mats } from "./kit";

const PI = Math.PI;
const HULL = 0xb9cfe0;
const DARK = 0x33485e;
const DEEP = 0x1b2c42;
const CYAN = 0x6fe8ff;
const GOLD = 0xffc766;
const MINT = 0x7dffc8;
const PINK = 0xff9ee0;

/** Which rooms can be seen from which. */
export const NEIGHBOURS: Record<RoomId, RoomId[]> = {
  dock: ["dock", "canteen", "vent", "hall"],
  canteen: ["canteen", "dock", "vent"],
  vent: ["vent", "dock", "canteen"],
  hall: ["hall", "dock", "cradle"],
  cradle: ["cradle", "hall", "grove", "archive", "zero"],
  grove: ["grove", "cradle", "archive"],
  archive: ["archive", "cradle", "grove"],
  zero: ["zero", "cradle", "hall", "unknown"],
  unknown: ["unknown", "zero"],
  bridge: ["bridge"],
};

export interface Interior {
  rooms: Record<RoomId, THREE.Group>;
  /** The seedships in the dock, each about its own spot on the floor. */
  pods: THREE.Group[];
  /** The two sealed doors: 0 shut, 1 wide open. */
  setSealed(k: number): void;
  atlas: SignAtlas;
  /** The archive's four pads: brightness 0..1 each. */
  setPad(i: number, k: number): void;
  /** The three droopy flowers: 0 wilted, 1 happy. */
  setFlower(i: number, k: number): void;
  giggles: THREE.InstancedMesh;
  floaters: THREE.Object3D[];
  /** The gyroscope round the mind. */
  gyro: THREE.Object3D[];
  /** Six sockets round the dais. */
  setSocket(i: number, k: number): void;
  chairY: number;
  holoAt: THREE.Vector3;
  button: THREE.Mesh;
  /** The black one beside it: hard mode. */
  hardButton: THREE.Mesh;
  scope: THREE.Object3D;
  tubes: THREE.Mesh[];
  dispose(): void;
}

export function buildInterior(mats: Mats, low: boolean): Interior {
  const rand = rng(4242);
  const trash: Array<{ dispose(): void }> = [];
  const atlas = new SignAtlas(low ? 1024 : 2048);
  const signMat = new THREE.MeshBasicMaterial({ map: atlas.texture, fog: false });
  trash.push(signMat, atlas.texture);
  const rooms = {} as Record<RoomId, THREE.Group>;
  const pods: THREE.Group[] = [];
  const sealed: THREE.Group[][] = [];
  const kit = (id: RoomId, lamps: Lamp[], amb: Amb) => {
    const g = new THREE.Group();
    g.name = `life-star-${id}`;
    rooms[id] = g;
    return new Kit(g, mats, lamps, amb, signMat);
  };

  /** Floor, ceiling and four walls facing in, with the doors cut out. */
  const shell = (k: Kit, id: RoomId, c: { floor: number; wall: number; ceil: number }, skip: string[] = []) => {
    const r = ROOMS[id];
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    const seg = (v: number) => Math.max(1, Math.min(28, Math.round(v / 3)));
    const plane = (w: number, h: number, x: number, y: number, z: number, rot: [number, number, number], color: number) =>
      k.put(new THREE.PlaneGeometry(w, h, seg(w), seg(h)), x, y, z, color, { mat: "panel" }, rot);
    if (!skip.includes("floor")) plane(r.x1 - r.x0, r.z1 - r.z0, cx, r.y0, cz, [-PI / 2, 0, 0], c.floor);
    if (!skip.includes("ceil")) plane(r.x1 - r.x0, r.z1 - r.z0, cx, r.y1, cz, [PI / 2, 0, 0], c.ceil);
    for (const side of ["x0", "x1", "z0", "z1"] as const) {
      if (skip.includes(side)) continue;
      const alongX = side === "z0" || side === "z1";
      const a0 = alongX ? r.x0 : r.z0, a1 = alongX ? r.x1 : r.z1;
      const yaw = side === "z0" ? 0 : side === "z1" ? PI : side === "x0" ? PI / 2 : -PI / 2;
      const wall = (u0: number, u1: number, y0: number, y1: number) => {
        if (u1 - u0 < 0.05 || y1 - y0 < 0.05) return;
        const u = (u0 + u1) / 2;
        plane(u1 - u0, y1 - y0, alongX ? u : r[side], (y0 + y1) / 2, alongX ? r[side] : u, [0, yaw, 0], c.wall);
      };
      let u = a0;
      for (const d of DOORS.filter((q) => q.room === id && q.side === side)) {
        const base = doorBase(id);
        wall(u, d.at - d.half, r.y0, r.y1);
        wall(d.at - d.half, d.at + d.half, base + d.h, r.y1);
        if (base > r.y0) wall(d.at - d.half, d.at + d.half, r.y0, base);
        u = d.at + d.half;
      }
      wall(u, a1, r.y0, r.y1);
    }
  };
  /** A chunky door frame with a line of light in it, across x or z. */
  const frame = (k: Kit, x: number, z: number, alongX: boolean, half: number, h: number, deep: number, glow: number) => {
    const b = (w: number, hh: number, d: number, u: number, y: number, c: number, o = {}) =>
      alongX ? k.box(w, hh, d, x + u, y, z, c, o) : k.box(d, hh, w, x, y, z + u, c, o);
    for (const s of [-1, 1]) {
      b(1.1, h + 0.8, deep, s * (half + 0.45), DECK + h / 2 + 0.2, HULL);
      b(0.14, h - 0.6, deep + 0.06, s * (half - 0.02), DECK + h / 2, glow, { mat: "glow", gain: 1.5 });
      b(0.5, 2, deep + 0.3, s * (half + 0.5), DECK + 1, DARK);
    }
    b(half * 2 + 2, 1.1, deep, 0, DECK + h + 0.4, HULL);
    b(half * 2, 0.14, deep + 0.06, 0, DECK + h - 0.02, glow, { mat: "glow", gain: 1.5 });
    b(half * 2, 0.05, 0.5, 0, DECK + 0.03, glow, { mat: "glow", gain: 0.8 });
  };
  const pipe = (k: Kit, pts: Array<[number, number, number]>, r: number, color: number, o = {}) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, "catmullrom", 0.1);
    k.add(new THREE.TubeGeometry(curve, pts.length * 6, r, 8), color, o);
  };

  // ==== The Bloom Dock =======================================================================
  {
    const r = ROOMS.dock;
    const dockLamps: Lamp[] = [
      { at: [0, 24, -132], color: 0x9fdcff, i: 1.7, r: 30 },
      { at: [0, 20, -100], color: 0xffe2b8, i: 1.3, r: 26 },
      { at: [-34, -6, -112], color: 0x4fc3ff, i: 1.0, r: 16 },
      { at: [34, -6, -112], color: 0xffa861, i: 0.9, r: 16 },
      { at: [0, -8, -88], color: 0x7dffc8, i: 1.1, r: 13 },
    ];
    const dockAmb: Amb = { up: 0x9ab8d6, down: 0x27405c, i: 0.42 };
    const k = kit("dock", dockLamps, dockAmb);
    shell(k, "dock", { floor: 0x6f8aa3, wall: 0x9db7cc, ceil: 0x57718a }, ["z0"]);
    // The front wall, with the mouth in it.
    {
      const s = new THREE.Shape([new THREE.Vector2(r.x0, r.y0 - 0.2), new THREE.Vector2(r.x1, r.y0 - 0.2), new THREE.Vector2(r.x1, r.y1), new THREE.Vector2(r.x0, r.y1)]);
      s.holes.push(new THREE.Path().absarc(0, MOUTH.y, MOUTH.r, 0, PI * 2, true));
      k.put(new THREE.ShapeGeometry(s, 48), 0, 0, r.z0, 0x9db7cc, { mat: "panel" });
      k.put(new THREE.TorusGeometry(MOUTH.r + 0.3, 0.9, 8, 72), 0, MOUTH.y, r.z0 + 0.3, HULL);
      k.put(new THREE.TorusGeometry(MOUTH.r + 1.6, 0.16, 6, 72), 0, MOUTH.y, r.z0 + 0.5, CYAN, { mat: "glow", gain: 1.8 });
      const tun = new THREE.CylinderGeometry(MOUTH.r, MOUTH.r, 14, 64, 3, true);
      const idx = tun.index!;
      for (let i = 0; i < idx.count; i += 3) {
        const a = idx.getX(i);
        idx.setX(i, idx.getX(i + 2));
        idx.setX(i + 2, a);
      }
      const nn = tun.getAttribute("normal");
      for (let i = 0; i < nn.count; i++) nn.setXYZ(i, -nn.getX(i), -nn.getY(i), -nn.getZ(i));
      k.put(tun, 0, MOUTH.y, r.z0 - 6.5, 0x86a6bf, { mat: "panel" }, [PI / 2, 0, 0]);
      for (const z of [-142, -146, -150]) k.put(new THREE.TorusGeometry(MOUTH.r - 0.1, 0.13, 6, 64), 0, MOUTH.y, z, z === -146 ? GOLD : CYAN, { mat: "glow", gain: 1.5 });
      k.box(26, 0.3, 13, 0, DECK - 0.14, -146, 0x6f8aa3, { mat: "panel" });
      for (let i = 0; i < 9; i++) for (const s2 of [-1, 1]) k.box(0.5, 0.06, 1.6, s2 * 12.4, DECK + 0.04, -151 + i * 1.5 * 1.1, i % 2 ? GOLD : CYAN, { mat: "glow", gain: 1.3 });
    }
    // Ribs: great arches down the room, each with its own line of light.
    for (const z of [-133, -122, -111, -100, -89]) {
      for (const s of [-1, 1]) {
        k.box(1.8, 44, 1.6, s * 39.1, 6, z, 0x86a1b8, { mat: "panel" });
        k.box(0.16, 34, 0.22, s * 38.1, 5, z, CYAN, { mat: "glow", gain: 1.4 });
        k.box(12, 1.8, 1.5, s * 33.6, 24.6, z, 0x86a1b8, {}, 0);
        k.put(new THREE.BoxGeometry(10, 1.6, 1.5), s * 34, 20.4, z, 0x7690a8, {}, [0, 0, s * 0.8]);
      }
      k.box(80, 1.6, 1.8, 0, 27.2, z, 0x86a1b8);
      k.box(46, 0.12, 0.4, 0, 26.3, z, 0xffeccc, { mat: "glow", gain: 1.7 });
    }
    // Where the Life Lift sets you down, and picks you up.
    k.put(new THREE.CylinderGeometry(3, 3.2, 0.08, 48), DOCK_SPOT[0], DECK + 0.02, DOCK_SPOT[2], HULL);
    k.put(new THREE.TorusGeometry(2.8, 0.1, 6, 56), DOCK_SPOT[0], DECK + 0.08, DOCK_SPOT[2], 0x9dff7a, { mat: "glow", gain: 1.7 }, [PI / 2, 0, 0]);
    // Runway lines to the hall.
    for (const s of [-1, 1]) k.box(0.22, 0.05, 50, s * 5.6, DECK + 0.03, -112, CYAN, { mat: "glow", gain: 1.4 });
    for (let i = 0; i < 9; i++) {
      const g = new THREE.CircleGeometry(0.9, 3);
      k.put(g, 0, DECK + 0.05, -134 + i * 5.4, MINT, { mat: "glow", gain: 1.0 }, [-PI / 2, 0, -PI / 2]);
    }
    // Landing circles and the seedships on them.
    PODS.forEach(([x, z], i) => {
      const yaw = POD_YAW[i];
      k.put(new THREE.RingGeometry(6.2, 6.7, 48), x, DECK + 0.04, z, [CYAN, PINK, GOLD][i], { mat: "glow", gain: 1.2 }, [-PI / 2, 0, 0]);
      k.put(new THREE.RingGeometry(5.1, 5.2, 48), x, DECK + 0.04, z, 0xffffff, { mat: "glow", gain: 0.7 }, [-PI / 2, 0, 0]);
      // Each on its own, so the one you take can leave.
      const g = new THREE.Group();
      g.name = `life-star-pod-${i}`;
      const own = new Kit(g, mats, dockLamps, dockAmb);
      const turn = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, DECK, z);
      for (const q of seedshipParts(SEED_PAINT[i].hull, SEED_PAINT[i].trim)) own.add(q.g.applyMatrix4(turn), q.color, q.glow ? { mat: "glow", gain: q.glow } : {});
      for (const m of own.finish(g.name)) m.geometry.translate(-x, -DECK, -z);
      g.position.set(x, DECK, z);
      rooms.dock.add(g);
      pods.push(g);
    });
    // Crates, a loader arm, hoses.
    CRATES.forEach(([x, z, w, d, h], i) => {
      k.put(new RoundedBoxGeometry(w, h, d, 2, 0.16), x, DECK + h / 2, z, [0x3f7fb0, 0xd8893f, 0x5a6f86][i % 3]);
      k.box(w * 0.7, 0.12, d + 0.04, x, DECK + h * 0.72, z, i % 2 ? GOLD : CYAN, { mat: "glow", gain: 1.1 });
      k.box(w + 0.06, 0.18, d + 0.06, x, DECK + 0.3, z, DEEP);
    });
    pipe(k, [[39, 10, -96], [34, 14, -100], [31, 9, -106], [31, -9, -110]], 0.35, 0xd8893f);
    pipe(k, [[-39, 12, -118], [-33, 15, -114], [-30, 4, -110], [-29, -11, -109]], 0.3, 0x3f7fb0);
    // Side galleries, high up, with rails.
    for (const s of [-1, 1]) {
      k.box(6, 0.5, 52, s * 36.5, 3, -112, 0x5f7890, { mat: "panel" });
      k.box(0.12, 0.12, 52, s * 33.6, 4.4, -112, GOLD, { mat: "glow", gain: 0.9 });
      for (let i = 0; i <= 13; i++) k.box(0.12, 1.4, 0.12, s * 33.6, 3.9, -138 + i * 4, HULL);
      for (let i = 0; i < 6; i++) k.screen(4.4, 2.4, s * 39.0, 8.4, -136 + i * 9.2 + (i > 2 ? 3 : 1), s > 0 ? -PI / 2 : PI / 2, rand(), 0.5 + rand() * 0.2);
    }
    // Back wall: the sign, the clock wall, the doors.
    k.sign(signText(atlas, 1100, 200, "LIFE STAR", "a very small planet for very big ideas", "#8fe8ff"), 27, 4.9, 0, 6.5, r.z1 - 0.3, PI);
    k.sign(signText(atlas, 700, 110, "HALL OF FIRSTS", "and past it, the Cradle", "#ffd166"), 11, 1.75, 0, DECK + 10.6, r.z1 - 0.9, PI);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 5; i++) k.screen(3.4, 2.2, s * (15 + (i % 3) * 3.8), -1 + Math.floor(i / 3) * 2.6, r.z1 - 0.25, PI, rand(), 0.42 + rand() * 0.2);
    }
    frame(k, 0, r.z1, true, DOOR.half, DOOR.h, 2.2, MINT);
    frame(k, r.x1, -103, false, 4, 6, 1.6, GOLD);
    frame(k, r.x0, -103, false, 4, 6, 1.6, CYAN);
    k.sign(signText(atlas, 520, 110, "SECOND BREAKFAST", "canteen", "#ffc766"), 7.5, 1.6, r.x1 - 1.2, DECK + 8.2, -103, -PI / 2);
    k.sign(signText(atlas, 520, 110, "VENT 7", "lid on, thank you", "#8fe8ff"), 7.5, 1.6, r.x0 + 1.2, DECK + 8.2, -103, PI / 2);
    // The two doors nobody is let through. What is behind them is a bright fog
    // and none of your business; the leaves slide when a raid comes.
    for (const q of SEALED) {
      const face = q.x - q.side * -0.12;
      const yaw = (q.side * PI) / 2;
      k.box(0.1, 5.4, 5.4, face, DECK + 2.7, q.z, 0xc8ffd8, { mat: "glow", gain: 1.5 });
      for (const s of [-1, 1]) {
        k.box(1.3, 6.2, 0.7, face, DECK + 3.1, q.z + s * 3.0, HULL);
        k.box(1.36, 5, 0.12, face, DECK + 2.6, q.z + s * 2.62, 0x7dff8a, { mat: "glow", gain: 1.2 });
      }
      k.box(1.3, 0.9, 6.7, face, DECK + 5.85, q.z, HULL);
      k.sign(signText(atlas, 460, 90, "GREEN HATS ONLY", "no peeking", "#7dff8a"), 5.2, 1.05, q.x + q.side * 1.0, DECK + 7.1, q.z, yaw);
      const leaves: THREE.Group[] = [];
      for (const s of [-1, 1]) {
        const g = new THREE.Group();
        const own = new Kit(g, mats, dockLamps, dockAmb);
        own.box(0.34, 5.4, 2.7, q.x + q.side * 0.42, DECK + 2.7, q.z + s * 1.35, 0x5f8a6c);
        own.box(0.1, 0.5, 2.7, q.x + q.side * 0.6, DECK + 1.2, q.z + s * 1.35, 0x3c5c48);
        own.box(0.1, 0.5, 2.7, q.x + q.side * 0.6, DECK + 4.4, q.z + s * 1.35, 0x3c5c48);
        own.put(new THREE.TorusGeometry(0.75, 0.12, 6, 20, PI), q.x + q.side * 0.62, DECK + 2.8, q.z + s * 0.02, 0x7dff8a, { mat: "glow", gain: 1.1 }, [s * (PI / 2) + (q.side > 0 ? 0 : PI), q.side > 0 ? PI / 2 : -PI / 2, 0]);
        own.finish("life-star-sealed");
        rooms.dock.add(g);
        leaves.push(g);
      }
      sealed.push(leaves);
    }
    // The light tubes to the bridge.
    for (const l of LIFTS) {
      k.put(new THREE.CylinderGeometry(2.6, 2.9, 0.4, 32), l.x, DECK + 0.2, l.z, HULL);
      k.put(new THREE.TorusGeometry(2.3, 0.12, 6, 40), l.x, DECK + 0.44, l.z, MINT, { mat: "glow", gain: 1.8 }, [PI / 2, 0, 0]);
      k.put(new THREE.CylinderGeometry(3, 2.6, 1.2, 32), l.x, 27.2, l.z, HULL);
      k.put(new THREE.TorusGeometry(2.5, 0.14, 6, 40), l.x, 26.5, l.z, MINT, { mat: "glow", gain: 1.8 }, [PI / 2, 0, 0]);
      k.sign(signText(atlas, 420, 90, "COMMAND CENTER", "light tube, going up", "#7dffc8"), 5.4, 1.15, l.x, DECK + 5, l.z - 2.9, PI);
    }
    k.finish("dock");
  }

  // ==== The canteen ============================================================================
  {
    const r = ROOMS.canteen;
    const k = kit("canteen", [
      { at: [52, -6.4, -109], color: 0xffcf8f, i: 1.4, r: 8 },
      { at: [52, -6.4, -97], color: 0xffcf8f, i: 1.4, r: 8 },
      { at: [64, -8, -103], color: 0xff9a6a, i: 1.2, r: 8 },
    ], { up: 0xc79a72, down: 0x5a3a2c, i: 0.4 });
    shell(k, "canteen", { floor: 0x9a6f55, wall: 0xd9b48e, ceil: 0x6d4f42 });
    k.put(new RoundedBoxGeometry(1.4, 1.1, 14, 2, 0.12), 57.7, DECK + 0.55, -103, 0xe8d3b8);
    k.box(1.8, 0.14, 14.4, 57.7, DECK + 1.14, -103, 0x4a8fb0);
    k.box(0.06, 0.1, 13.4, 56.95, DECK + 0.3, -103, GOLD, { mat: "glow", gain: 1.6 });
    for (let i = 0; i < 6; i++) {
      const z = -109 + i * 2.4;
      k.put(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 18), 55.6, DECK + 0.8, z, 0xd8574a);
      k.put(new THREE.CylinderGeometry(0.07, 0.24, 0.8, 10), 55.6, DECK + 0.4, z, HULL);
    }
    for (const [x, z] of [[46.5, -111], [46.5, -95.5], [51, -93]]) {
      k.put(new THREE.CylinderGeometry(1.25, 1.25, 0.1, 28), x, DECK + 0.95, z, 0x4a8fb0);
      k.put(new THREE.CylinderGeometry(0.12, 0.5, 0.95, 12), x, DECK + 0.48, z, HULL);
      for (let i = 0; i < 4; i++) {
        const a = i * (PI / 2) + 0.6;
        k.put(new THREE.CylinderGeometry(0.4, 0.34, 0.5, 14), x + Math.cos(a) * 1.9, DECK + 0.28, z + Math.sin(a) * 1.9, 0xd8574a);
      }
      k.put(new THREE.CylinderGeometry(0.14, 0.1, 0.32, 12), x + 0.4, DECK + 1.15, z, 0x3f9fe8);
      k.put(new THREE.SphereGeometry(0.22, 12, 6, 0, PI * 2, PI / 2, PI / 2), x - 0.35, DECK + 1.2, z + 0.3, 0xf4f0e4);
    }
    // Kitchen wall: shelves of jars, the soup, the specials.
    k.box(2, 3, 20, 66.8, DECK + 1.5, -103, 0x8a6a58);
    for (let i = 0; i < 26; i++) {
      const y = DECK + 4.2 + Math.floor(i / 13) * 1.5;
      k.put(new THREE.CylinderGeometry(0.3, 0.3, 0.8, 12), 66.9, y, -112 + (i % 13) * 1.5, [0xff8a5c, 0x7dc95f, 0x3f9fe8, 0xffd166, 0xc78bff][i % 5], { gain: 1.2 });
    }
    for (const y of [3.7, 5.2]) k.box(1.4, 0.12, 20, 66.8, DECK + y, -103, 0xe8d3b8);
    k.put(new THREE.CylinderGeometry(0.9, 0.7, 1.1, 22), 66.4, DECK + 3.4, -98, 0x9aa9b8);
    k.put(new THREE.CylinderGeometry(0.82, 0.82, 0.05, 22), 66.4, DECK + 3.92, -98, 0xffa24a, { mat: "glow", gain: 0.9 });
    const menu = atlas.paint(520, 360, (g, w, h) => {
      g.fillStyle = "#1c120e";
      g.fillRect(0, 0, w, h);
      g.fillStyle = "#ffc766";
      g.font = "800 40px system-ui, sans-serif";
      g.fillText("TODAY", 30, 58);
      g.font = "600 28px system-ui, sans-serif";
      ["Yesterday's soup, improved", "Moon toast (no dust)", "One (1) perfect pancake", "Blueberry, the blue drink", "Second breakfast, again"].forEach((l, i) => {
        g.fillStyle = i % 2 ? "#ffe9cf" : "#ffffff";
        g.fillText(l, 30, 118 + i * 46);
        g.fillStyle = "#7dffc8";
        g.fillText("free", w - 90, 118 + i * 46);
      });
    });
    k.sign(menu, 6.5, 4.5, 54, DECK + 6.2, r.z1 - 0.15, PI);
    for (const z of [-109, -97]) {
      k.put(new THREE.SphereGeometry(0.8, 18, 12), 52, -7, z, 0xffe2ad, { mat: "glow", gain: 1.8 });
      k.box(0.06, 1.6, 0.06, 52, -5.8, z, DARK);
    }
    k.finish("canteen");
  }

  // ==== Vent 7 =================================================================================
  {
    const k = kit("vent", [
      { at: [-60.5, -13, -103], color: 0x59f0ff, i: 1.7, r: 9 },
      { at: [-46, -7, -103], color: 0xffb36b, i: 1.0, r: 9 },
    ], { up: 0x6f8aa3, down: 0x1b2c42, i: 0.42 });
    shell(k, "vent", { floor: 0x4d6478, wall: 0x6f8aa3, ceil: 0x3a4d60 });
    k.put(new THREE.CylinderGeometry(3.4, 3.8, 0.8, 40), -60.5, DECK + 0.4, -103, HULL);
    // The lid, and the light that would very much like to come out.
    for (let i = 0; i < 9; i++) k.box(0.34, 0.16, Math.sqrt(9 - (i - 4) * (i - 4) * 0.5) * 2, -60.5 + (i - 4) * 0.66, DECK + 0.95, -103, 0xffd9b0);
    k.put(new THREE.CircleGeometry(3, 40), -60.5, DECK + 0.84, -103, 0x9ffcff, { mat: "glow", gain: 1.8 }, [-PI / 2, 0, 0]);
    k.put(new THREE.TorusGeometry(3.2, 0.16, 8, 44), -60.5, DECK + 0.95, -103, 0xd8a13f, {}, [PI / 2, 0, 0]);
    k.sign(signText(atlas, 640, 130, "VENT 7: LID STAYS ON", "Lid by Bolt. Cost: eleven cents. Value: everything.", "#ffd166"), 9, 1.85, -67.7, DECK + 5.8, -103, PI / 2);
    k.sign(signText(atlas, 420, 110, "2 METERS WIDE", "and nobody gets in", "#8fe8ff"), 4.6, 1.2, -60, DECK + 3.6, -115.8, 0);
    for (const i of [0, 1, 4, 5]) {
      const z = -113.5 + i * 4.2;
      pipe(k, [[-67.3, -5, z], [-66.4, -9, z + 0.5], [-66.6, DECK, z]], 0.42, i % 2 ? 0x8aa6bc : 0xc27a45);
      k.put(new THREE.TorusGeometry(0.5, 0.12, 6, 16), -66.5, -10.5, z + 0.4, GOLD, { mat: "glow", gain: 1.2 }, [PI / 2, 0, 0]);
    }
    for (const z of [-114, -92]) for (let i = 0; i < 4; i++) k.screen(2.6, 1.8, -64 + i * 5, DECK + 6.2, z < -100 ? z - 1.8 : z + 1.8, z < -100 ? 0 : PI, rand(), 0.5);
    k.put(new RoundedBoxGeometry(2.2, 1.4, 1.2, 2, 0.1), -45, DECK + 0.7, -112.5, 0xd8574a);
    k.finish("vent");
  }

  // ==== The Hall of Firsts =========================================================================
  {
    const r = ROOMS.hall;
    const lamps: Lamp[] = [
      { at: [0, -5, -76], color: 0xffd9a0, i: 0.9, r: 9 },
      { at: [0, -5, -62], color: 0xffd9a0, i: 0.9, r: 9 },
      { at: [0, -5, -48], color: 0x9fdcff, i: 1.0, r: 9 },
    ];
    FIRSTS.forEach((_, i) => {
      const f = firstAt(i);
      if (i % 2 === 0) lamps.push({ at: [f.side * 8, -7, f.z], color: 0xffe0b0, i: 2.1, r: 5 });
      else lamps.push({ at: [f.side * 8, -7, f.z], color: 0xbfe6ff, i: 2.0, r: 5 });
    });
    const k = kit("hall", lamps, { up: 0x7f8fb0, down: 0x3a3f5c, i: 0.42 });
    shell(k, "hall", { floor: 0x55617f, wall: 0x717fa3, ceil: 0x3a4362 });
    k.box(3.4, 0.05, 43, 0, DECK + 0.03, -62.5, 0x7a2f4a);
    for (const s of [-1, 1]) {
      k.box(0.12, 0.06, 43, s * 1.8, DECK + 0.05, -62.5, GOLD, { mat: "glow", gain: 1.2 });
      k.box(0.2, 0.2, 43, s * 10.7, -3.6, -62.5, 0xffeccc, { mat: "glow", gain: 1.5 });
    }
    for (let i = 0; i <= 6; i++) {
      const z = r.z0 + 1.8 + i * 6.6;
      for (const s of [-1, 1]) k.box(0.9, 13, 0.9, s * 10.6, -9.5, z, 0x8a98bc);
      k.box(22, 0.8, 0.9, 0, -3.5, z, 0x8a98bc);
    }
    FIRSTS.forEach((f, i) => {
      const p = firstAt(i);
      const yaw = p.side > 0 ? -PI / 2 : PI / 2;
      k.put(new THREE.CylinderGeometry(0.85, 1.1, 1.1, 8), p.x, DECK + 0.55, p.z, 0x9fb0d6);
      k.put(new THREE.CylinderGeometry(0.95, 0.95, 0.08, 8), p.x, DECK + 1.14, p.z, i % 2 ? CYAN : GOLD, { mat: "glow", gain: 1.2 });
      relic(k, f.id, p.x, DECK + 1.2, p.z, yaw);
      const uv = signText(atlas, 300, 120, f.year, f.title, i % 2 ? "#8fe8ff" : "#ffd166");
      k.sign(uv, 3.6, 1.44, p.side * 10.75, -8.2, p.z, yaw);
    });
    k.sign(signText(atlas, 700, 110, "THE CRADLE", "please bring sparks", "#7dffc8"), 9, 1.4, 0, DECK + 10.3, r.z1 - 0.7, PI);
    // The one exhibit that is not about machines: an empty frame by the dock door (src/mystery, the First Drawing).
    {
      const [fx, fy, fz] = DRAWING_FRAME;
      k.box(2.3, 1.75, 0.06, fx, fy, fz + 0.03, 0x14161f);
      for (const [w, h, dx, dy] of [[2.6, 0.16, 0, 0.95], [2.6, 0.16, 0, -0.95], [0.16, 2.06, 1.22, 0], [0.16, 2.06, -1.22, 0]] as const) k.box(w, h, 0.12, fx + dx, fy + dy, fz + 0.06, GOLD, { mat: "glow", gain: 0.9 });
      k.sign(signText(atlas, 420, 110, "THE FIRST DRAWING", "on loan. never returned", "#ffd166"), 2.7, 0.7, fx, fy - 1.55, fz + 0.04, 0);
    }
    k.finish("hall");
  }

  // ==== The Cradle ================================================================================
  const gyro: THREE.Object3D[] = [];
  const sockets: THREE.Mesh[] = [];
  {
    const k = kit("cradle", [
      { at: [0, 3, 0], color: 0x8fe0ff, i: 3.0, r: 26 },
      { at: [0, -44, 0], color: 0x3affc0, i: 2.4, r: 20 },
      { at: [38, -9, 0], color: 0x8dffb0, i: 1.0, r: 11 },
      { at: [-38, -9, 0], color: 0xb79bff, i: 1.1, r: 11 },
      { at: [0, -9, 38], color: 0xff9ee0, i: 1.0, r: 11 },
      { at: [0, -9, -38], color: 0xffd9a0, i: 1.0, r: 11 },
    ], { up: 0x5a7ab0, down: 0x1c3a5c, i: 0.34 });
    const inward = (g: THREE.BufferGeometry) => {
      const idx = g.index!;
      for (let i = 0; i < idx.count; i += 3) {
        const a = idx.getX(i);
        idx.setX(i, idx.getX(i + 2));
        idx.setX(i + 2, a);
      }
      const nn = g.getAttribute("normal");
      for (let i = 0; i < nn.count; i++) nn.setXYZ(i, -nn.getX(i), -nn.getY(i), -nn.getZ(i));
      return g;
    };
    const segs = 96;
    // The drum: panel by panel, so the four doors can be left out.
    for (let i = 0; i < segs; i++) {
      const a = ((i + 0.5) / segs) * PI * 2;
      const x = Math.cos(a) * DRUM.r, z = Math.sin(a) * DRUM.r;
      const door = Math.min(Math.abs(x), Math.abs(z)) < DOOR.half + 0.6;
      const w = (2 * PI * DRUM.r) / segs + 0.05;
      const y0 = door ? DECK + DOOR.h : DECK;
      const h = DRUM.wallTop - y0;
      k.put(new THREE.PlaneGeometry(w, h, 1, Math.ceil(h / 3)), x, y0 + h / 2, z, i % 8 < 1 ? 0x5f86b0 : 0x7f9cc0, { mat: "panel" }, [0, -a - PI / 2, 0]);
    }
    // The dome, squashed to fit, and the bowl below.
    {
      const g = inward(new THREE.SphereGeometry(1, segs, 22, 0, PI * 2, 0, PI / 2));
      g.scale(DRUM.r, 33, DRUM.r);
      k.put(g, 0, DRUM.wallTop, 0, 0x6d8cb6, { mat: "panel" });
      const prof: Array<[number, number]> = [[26, DECK - 1], [25.5, -22], [24, -30], [20, -40], [13, -49], [6, -54], [0, -55]];
      k.put(inward(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)).reverse(), 72)), 0, 0, 0, 0x4a78a0, { mat: "panel" });
    }
    for (let i = 0; i < 9; i++) k.put(new THREE.TorusGeometry(25.6 - i * i * 0.27, 0.13, 6, 72), 0, -19 - i * 3.7, 0, i % 3 ? 0x3affc0 : CYAN, { mat: "glow", gain: 1.1 }, [PI / 2, 0, 0]);
    k.put(new THREE.CircleGeometry(9, 40), 0, -51.5, 0, 0x9fffdf, { mat: "glow", gain: 1.5 }, [-PI / 2, 0, 0]);
    // Deck ring, bridges, dais.
    k.put(new THREE.RingGeometry(DRUM.inner, DRUM.r + 1, 96, 5), 0, DECK, 0, 0x7189ad, { mat: "panel" }, [-PI / 2, 0, 0]);
    k.put(new THREE.CylinderGeometry(DRUM.inner, DRUM.inner, 1.4, 96, 1, true), 0, DECK - 0.7, 0, 0x7f9cc0);
    k.put(inward(new THREE.CylinderGeometry(DRUM.inner, DRUM.inner, 1.4, 96, 1, true)), 0, DECK - 0.7, 0, 0xa8c4e0);
    k.put(new THREE.TorusGeometry(DRUM.inner + 0.15, 0.09, 6, 120), 0, DECK + 0.05, 0, GOLD, { mat: "glow", gain: 1.7 }, [PI / 2, 0, 0]);
    k.put(new THREE.TorusGeometry(34, 0.07, 6, 120), 0, DECK + 0.02, 0, CYAN, { mat: "glow", gain: 1.0 }, [PI / 2, 0, 0]);
    for (const rot of [0, PI / 2]) {
      for (const s of [-1, 1]) {
        const L = DRUM.inner - DRUM.dais + 1.4;
        const mid = s * (DRUM.dais + L / 2 - 0.7);
        const [x, z] = rot ? [mid, 0] : [0, mid];
        k.box(rot ? L : 6, 0.6, rot ? 6 : L, x, DECK - 0.3, z, 0x9fb8d6, { mat: "panel" });
        for (const e of [-1, 1]) k.box(rot ? L : 0.12, 0.08, rot ? 0.12 : L, rot ? x : e * 2.9, DECK + 0.03, rot ? e * 2.9 : z, CYAN, { mat: "glow", gain: 1.5 });
      }
    }
    k.put(new THREE.CylinderGeometry(DRUM.dais, DRUM.dais - 2, 1.6, 64), 0, DECK - 0.8, 0, 0xaec6e2, { mat: "panel" });
    for (const rr of [9.6, 6.4]) k.put(new THREE.TorusGeometry(rr, 0.08, 6, 80), 0, DECK + 0.03, 0, rr > 7 ? GOLD : CYAN, { mat: "glow", gain: 1.7 }, [PI / 2, 0, 0]);
    k.put(new THREE.CylinderGeometry(0.8, 4.5, 26, 24, 4), 0, DECK - 14, 0, 0x6d8cb6);
    // Ribs up the wall and over the dome, with a line of light on each.
    for (let i = 0; i < 16; i++) {
      const a = ((i + 0.5) / 16) * PI * 2;
      const pts: Array<[number, number, number]> = [];
      for (let j = 0; j <= 9; j++) {
        const t = (j / 9) * (PI / 2) * 0.94;
        const rr = Math.cos(t) * (DRUM.r - 0.6);
        pts.push([Math.cos(a) * rr, DRUM.wallTop + Math.sin(t) * 32.4, Math.sin(a) * rr]);
      }
      pts.unshift([Math.cos(a) * (DRUM.r - 0.6), DECK, Math.sin(a) * (DRUM.r - 0.6)]);
      pipe(k, pts, 0.75, 0x9fb8d6);
      pipe(k, pts.map(([x, y, z]) => [x * 0.978, y - 0.1, z * 0.978] as [number, number, number]), 0.1, i % 2 ? CYAN : 0xb79bff, { mat: "glow", gain: 1.6 });
    }
    // Two balconies nobody is allowed on, full of machinery and screens.
    for (const y of [0, 9]) {
      k.put(new THREE.RingGeometry(DRUM.r - 4, DRUM.r, 96, 1), 0, y, 0, 0x6d8cb6, { mat: "panel" }, [PI / 2, 0, 0]);
      k.put(new THREE.RingGeometry(DRUM.r - 4, DRUM.r, 96, 1), 0, y + 0.4, 0, 0x6d8cb6, { mat: "panel" }, [-PI / 2, 0, 0]);
      k.put(inward(new THREE.CylinderGeometry(DRUM.r - 4, DRUM.r - 4, 0.4, 96, 1, true)), 0, y + 0.2, 0, GOLD, { mat: "glow", gain: 0.9 });
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * PI * 2;
        if (i % 3 === 0) k.screen(3.2, 2.2, Math.cos(a) * (DRUM.r - 0.5), y + 3, Math.sin(a) * (DRUM.r - 0.5), -a - PI / 2, rand(), y ? 0.72 : 0.5);
        else k.put(new THREE.BoxGeometry(1.4, 1 + rand() * 2.4, 1.2), Math.cos(a) * (DRUM.r - 1), y + 1.2, Math.sin(a) * (DRUM.r - 1), rand() > 0.5 ? DARK : 0x5f86b0, {}, [0, -a, 0]);
      }
    }
    // Door frames and their names.
    frame(k, 0, -41.4, true, DOOR.half, DOOR.h, 2.6, GOLD);
    frame(k, 0, 41.4, true, DOOR.half, DOOR.h, 2.6, PINK);
    frame(k, 41.4, 0, false, DOOR.half, DOOR.h, 2.6, 0x7dffa0);
    frame(k, -41.4, 0, false, DOOR.half, DOOR.h, 2.6, 0xb79bff);
    const name = (t: string, s: string, css: string, x: number, z: number, yaw: number) => k.sign(signText(atlas, 420, 100, t, s, css), 7.4, 1.76, x, DECK + 10.9, z, yaw);
    name("THE GROVE", "kindness grows here", "#7dffa0", 39.6, 0, -PI / 2);
    name("THE ARCHIVE", "remember this", "#b79bff", -39.6, 0, PI / 2);
    name("THE PLAYROOM", "no gravity, no shoes", "#ff9ee0", 0, 39.6, PI);
    name("HALL OF FIRSTS", "back to the dock", "#ffd166", 0, -39.6, 0);
    k.sign(signText(atlas, 420, 90, "LEAP OF FAITH", "it is fine, we checked", "#ff9a7c"), 3.6, 0.78, 21.5, DECK + 1.2, 21.5, -PI * 0.75);
    k.box(0.12, 1.2, 0.12, 21.6, DECK + 0.5, 21.6, HULL);
    k.put(new THREE.RingGeometry(26.2, 27.6, 12, 1, PI / 4 - 0.09 + PI, 0.18), 0, DECK + 0.04, 0, 0xff7a5c, { mat: "glow", gain: 1.5 }, [-PI / 2, 0, 0]);
    // Sockets for the six sparks.
    SPARKS.forEach((s, i) => {
      const a = (i / 6) * PI * 2 + PI / 6;
      const x = Math.cos(a) * 8, z = Math.sin(a) * 8;
      k.put(new THREE.CylinderGeometry(0.42, 0.6, 1.5, 12), x, DECK + 0.75, z, 0xb6cbe6);
      k.put(new THREE.TorusGeometry(0.46, 0.08, 6, 20), x, DECK + 1.5, z, s.color, { mat: "glow", gain: 1.2 }, [PI / 2, 0, 0]);
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), new THREE.MeshBasicMaterial({ color: s.color, fog: false }));
      trash.push(m.geometry, m.material as THREE.Material);
      m.position.set(x, DECK + 2.1, z);
      m.visible = false;
      rooms.cradle.add(m);
      sockets.push(m);
    });
    k.finish("cradle");
    // The gyroscope: three great rings, turning. Baked on their own.
    [19.5, 17.4, 15.4].forEach((rr, i) => {
      const g = new THREE.Group();
      g.position.set(0, 5, 0);
      const kk = new Kit(g, mats, [{ at: [0, 0, 0], color: 0x9fe0ff, i: 2.4, r: 26 }], { up: 0x7f9cc0, down: 0x33557a, i: 0.5 });
      kk.add(new THREE.TorusGeometry(rr, 0.42, 8, 96), [0xd6b36a, 0xb9cfe0, 0xc99bd0][i]);
      kk.add(new THREE.TorusGeometry(rr - 0.44, 0.07, 5, 96), [GOLD, CYAN, PINK][i], { mat: "glow", gain: 1.8 });
      for (let j = 0; j < 12; j++) {
        const a = (j / 12) * PI * 2;
        kk.put(new THREE.BoxGeometry(1.5, 0.9, 1.3), Math.cos(a) * rr, Math.sin(a) * rr, 0, 0x8aa6c4, {}, [0, 0, a]);
      }
      kk.finish(`gyro${i}`);
      rooms.cradle.add(g);
      gyro.push(g);
    });
  }

  // ==== The Grove ===================================================================================
  const flowers: Array<{ head: THREE.Group; leaf: THREE.Group }> = [];
  {
    const r = ROOMS.grove;
    const k = kit("grove", [
      { at: [84, 21, 0], color: 0xfff2c8, i: 2.4, r: 30 },
      { at: [58, 14, -20], color: 0xbfe9ff, i: 1.1, r: 20 },
      { at: [108, 14, 20], color: 0xffd9b0, i: 1.1, r: 20 },
      { at: [84, -4, 0], color: 0xffc7e4, i: 1.0, r: 10 },
      { at: [60, -13, 20], color: 0x59f0ff, i: 1.0, r: 8 },
    ], { up: 0xa8d8ff, down: 0x3c6b3a, i: 0.5 });
    shell(k, "grove", { floor: 0x4f9a45, wall: 0x8fc0d8, ceil: 0xcfeaff }, ["floor"]);
    {
      // Ground: lawn, with a path from the door and round the tree.
      const g = new THREE.PlaneGeometry(r.x1 - r.x0, r.z1 - r.z0, 52, 46);
      g.rotateX(-PI / 2);
      g.translate((r.x0 + r.x1) / 2, DECK, 0);
      k.add(g, 0xffffff);
      const p = g.getAttribute("position"), c = g.getAttribute("color");
      const grass = [new THREE.Color(0x57a548), new THREE.Color(0x79bf52), new THREE.Color(0x3f8f4a)];
      const sand = new THREE.Color(0xd8c39a), col = new THREE.Color();
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i);
        const d = Math.hypot(x - 84, z);
        const path = (Math.abs(z) < 2.4 && x < 74) || Math.abs(d - 10) < 1.7;
        col.copy(path ? sand : grass[Math.floor(rand() * 3)]);
        c.setXYZ(i, c.getX(i) * col.r, c.getY(i) * col.g, c.getZ(i) * col.b);
      }
    }
    // A sky, of sorts: panels of daylight in the ceiling.
    for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) k.box(9, 0.2, 9.4, 50.5 + i * 11.8, 23.7, -26 + j * 13, (i + j) % 3 ? 0xdff3ff : 0xfff3cf, { mat: "glow", gain: 1.05 });
    const blob = (x: number, y: number, z: number, s: number, c: number, sy = 0.85) => {
      const g = new THREE.IcosahedronGeometry(s, 2);
      const p = g.getAttribute("position");
      for (let i = 0; i < p.count; i++) {
        const f = 1 + 0.13 * Math.sin(p.getX(i) * 3.1 / s + x) * Math.sin(p.getY(i) * 4.3 / s + z) + 0.05 * Math.sin(p.getZ(i) * 9 / s);
        p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * sy, p.getZ(i) * f);
      }
      g.computeVertexNormals();
      k.put(g, x, y, z, c);
    };
    // The First Tree.
    pipe(k, [[84, DECK - 1, 0], [83.4, -10, 0.4], [84.4, -3, -0.5], [84, 5, 0]], 1.7, 0x8a6244);
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9;
      pipe(k, [[84, -6 + i * 1.1, 0], [84 + Math.cos(a) * 4, -1 + i, Math.sin(a) * 4], [84 + Math.cos(a) * 9, 3 + i * 0.9, Math.sin(a) * 9]], 0.5, 0x8a6244);
      pipe(k, [[84, DECK + 1.4, 0], [84 + Math.cos(a) * 2.6, DECK + 0.4, Math.sin(a) * 2.6], [84 + Math.cos(a) * 5, DECK - 0.2, Math.sin(a) * 5]], 0.4, 0x7a5539);
    }
    for (let i = 0; i < 20; i++) {
      const a = i * 2.4, d = 1.5 + (i % 5) * 2.1;
      blob(84 + Math.cos(a) * d, 5 + (i % 4) * 2.4 - d * 0.25, Math.sin(a) * d, 3.2 + rand() * 1.4, [0x63b552, 0x86c75e, 0xffb3d4, 0x4fa04e][i % 4]);
    }
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4, d = 3 + (i % 6) * 1.5;
      const y = -1 - (i % 4) * 1.2;
      k.box(0.03, 4 + y * -0.4, 0.03, 84 + Math.cos(a) * d, 1.5 + y * 0.4, Math.sin(a) * d, 0x6f8f5a);
      k.put(new THREE.SphereGeometry(0.2, 8, 6), 84 + Math.cos(a) * d, y - 0.6, Math.sin(a) * d, [0xffe08a, 0xff9ee0, 0x9ff3ff][i % 3], { mat: "glow", gain: 1.8 });
    }
    // Smaller trees, ferns, glowing mushrooms, stones, all out of the path.
    const free = (x: number, z: number) => Math.hypot(x - 84, z) > 13.5 && Math.abs(z) > 4 && Math.hypot(x - 60, z - 20) > 7.5 && FLOWERS.every(([a, b]) => Math.hypot(x - a, z - b) > 3.5);
    let placed = 0;
    for (let i = 0; i < 400 && placed < (low ? 60 : 130); i++) {
      const x = r.x0 + 3 + rand() * 70, z = -31.5 + rand() * 63;
      if (!free(x, z)) continue;
      const kind = placed % 10;
      placed++;
      if (kind === 0 && Math.abs(z) > 18) {
        const h = 6 + rand() * 6;
        pipe(k, [[x, DECK, z], [x + 0.4, DECK + h * 0.5, z], [x, DECK + h, z]], 0.32, 0x8a6244);
        blob(x, DECK + h + 1, z, 2.4 + rand(), [0x4fa04e, 0xff9ecb, 0x7cc45a][placed % 3], 1.1);
        blob(x + 1, DECK + h - 0.6, z + 0.8, 1.7, 0x5bb055);
      } else if (kind < 5) {
        for (let j = 0; j < 7; j++) {
          const a = j * 0.9 + rand();
          k.put(new THREE.ConeGeometry(0.16, 1.5, 4), x + Math.cos(a) * 0.45, DECK + 0.55, z + Math.sin(a) * 0.45, j % 2 ? 0x3f9a4f : 0x7cc45a, {}, [Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7]);
        }
      } else if (kind < 8) {
        const s = 0.4 + rand() * 0.7;
        const c = [0x59f0ff, 0xff9ee0, 0xffd166][placed % 3];
        k.put(new THREE.CylinderGeometry(0.1 * s, 0.16 * s, s, 8), x, DECK + s / 2, z, 0xf4f0e4);
        k.put(new THREE.SphereGeometry(0.55 * s, 14, 7, 0, PI * 2, 0, PI / 2), x, DECK + s * 0.95, z, c, { mat: "glow", gain: 1.1 });
      } else blob(x, DECK + 0.1, z, 0.7 + rand() * 0.6, 0x9aa7a8, 0.6);
    }
    // Ivy down the walls from planters at three heights.
    for (let i = 0; i < (low ? 26 : 46); i++) {
      const wall = i % 3;
      const u = rand();
      const y = [-2, 7, 16][Math.floor(rand() * 3)];
      const x = wall === 2 ? r.x1 - 0.7 : r.x0 + 4 + u * 70;
      const z = wall === 2 ? -31 + u * 62 : wall ? r.z1 - 0.7 : r.z0 + 0.7;
      k.box(wall === 2 ? 1.2 : 4.4, 0.7, wall === 2 ? 4.4 : 1.2, x, y, z, 0xe8d3b8);
      for (let j = 0; j < 4; j++) {
        const o = (rand() - 0.5) * 3.4;
        const s = 0.9 + rand() * 0.6;
        blob(x + (wall === 2 ? 0 : o), y + 0.6 - j * 0.9, z + (wall === 2 ? o : 0), s, [0x57a548, 0x3f9a4f, 0x86c75e, 0xffa8cf][(i + j) % 4], 1.2);
      }
    }
    // The spring.
    k.put(new THREE.CircleGeometry(5.4, 40), 60, DECK + 0.06, 20, 0x3fd0e8, { mat: "glow", gain: 0.75 }, [-PI / 2, 0, 0]);
    for (let i = 0; i < 20; i++) blob(60 + Math.cos(i * 0.314) * 5.8, DECK + 0.1, 20 + Math.sin(i * 0.314) * 5.8, 0.7 + rand() * 0.4, 0xa9b5b6, 0.65);
    pipe(k, [[60, -2, 33.6], [60, -4, 30.5], [60, -9, 26], [60, DECK, 24.5]], 0.9, 0xa8f2ff, { mat: "glow", gain: 0.8 });
    for (const [x, z, a] of [[74, 7.5, 0.7], [94, -7.5, 0.7]]) k.box(3, 0.16, 0.8, x, DECK + 0.55, z, 0xb98a5c, {}, a);
    frame(k, r.x0 + 0.2, 0, false, DOOR.half, DOOR.h, 1, 0x7dffa0);
    k.finish("grove");
    // The three that need a drink.
    FLOWERS.forEach(([x, z], i) => {
      const c = [0xffd166, 0xff7ab0, 0x9f8bff][i];
      const g = new THREE.Group();
      g.position.set(x, DECK, z);
      const lampsF: Lamp[] = [{ at: [0, 9, 2], color: 0xfff2c8, i: 1.3, r: 14 }];
      const amb = { up: 0xa8d8ff, down: 0x3c6b3a, i: 0.55 };
      const pot = new Kit(g, mats, lampsF, amb);
      pot.put(new THREE.CylinderGeometry(0.9, 0.65, 0.8, 18), 0, 0.4, 0, 0xc9714f);
      pot.put(new THREE.CylinderGeometry(0.8, 0.8, 0.06, 18), 0, 0.8, 0, 0x5a3f2c);
      pot.finish("pot");
      const leaf = new THREE.Group();
      leaf.position.y = 0.8;
      const lk = new Kit(leaf, mats, lampsF, amb);
      lk.put(new THREE.CylinderGeometry(0.1, 0.14, 2.2, 8), 0, 1.1, 0, 0x4fa04e);
      for (const s of [-1, 1]) lk.put(new THREE.SphereGeometry(0.5, 10, 8).scale(1, 0.14, 0.45) as THREE.BufferGeometry, s * 0.5, 0.8 + s * 0.15, 0, 0x63b552, {}, [0, 0, s * 0.5]);
      lk.finish("stem");
      const head = new THREE.Group();
      head.position.y = 2.2;
      const hk = new Kit(head, mats, lampsF, amb);
      for (let j = 0; j < 9; j++) {
        const a = (j / 9) * PI * 2;
        hk.put(new THREE.SphereGeometry(0.5, 10, 8).scale(1, 0.4, 0.2) as THREE.BufferGeometry, Math.cos(a) * 0.72, 0.2 + Math.sin(a) * 0.72, 0.1, c, {}, [0, 0, a]);
      }
      hk.put(new THREE.SphereGeometry(0.42, 16, 12), 0, 0.2, 0.18, 0xfff0b0);
      for (const s of [-1, 1]) hk.put(new THREE.SphereGeometry(0.06, 8, 6), s * 0.14, 0.27, 0.58, 0x1a1420);
      hk.finish("bloom");
      leaf.add(head);
      g.add(leaf);
      rooms.grove.add(g);
      flowers.push({ head, leaf });
    });
  }

  // ==== The Archive ==================================================================================
  const pads: THREE.Mesh[] = [];
  const PAD_COLORS = [0xff7a8c, 0xffd166, 0x59f0c8, 0x7da2ff];
  {
    const r = ROOMS.archive;
    const k = kit("archive", [
      { at: [-76, 6, 0], color: 0xc7b0ff, i: 1.7, r: 20 },
      { at: [-52, -8, 0], color: 0x9fc4ff, i: 0.9, r: 12 },
      { at: [-104, -8, 0], color: 0xffb0e0, i: 0.9, r: 12 },
      { at: [-76, -12, 0], color: 0xffffff, i: 0.7, r: 7 },
    ], { up: 0x6f66a8, down: 0x2a2450, i: 0.42 });
    shell(k, "archive", { floor: 0x4b4678, wall: 0x6a62a0, ceil: 0x37315f });
    // Towers of small lit volumes.
    STACKS.forEach(([x, z, w, d, h], si) => {
      k.box(w, h, d, x, DECK + h / 2, z, 0x3f3a6c);
      k.box(w + 0.6, 0.5, d + 0.6, x, DECK + 0.25, z, 0x8f88c8);
      k.box(w + 0.6, 0.5, d + 0.6, x, DECK + h, z, 0x8f88c8);
      const faces: Array<[number, number, number, boolean]> = [[w / 2 + 0.02, 0, d, false], [-w / 2 - 0.02, 0, d, false], [0, d / 2 + 0.02, w, true], [0, -d / 2 - 0.02, w, true]];
      for (const [ox, oz, len, alongX] of faces) {
        const cols = Math.floor(len / 0.4), rows = Math.floor(h / 1.35);
        for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
          if (rand() < (low ? 0.65 : 0.36)) continue;
          const u = -len / 2 + 0.3 + i * 0.4;
          const c = [0x8f7dff, 0x59c8ff, 0xff9ee0, 0xffd9a0, 0x7dffd0][Math.floor(rand() * 5)];
          const hh = 0.7 + rand() * 0.45;
          k.put(new THREE.PlaneGeometry(0.22, hh), x + ox + (alongX ? u : 0), DECK + 1 + j * 1.35 + hh / 2, z + oz + (alongX ? 0 : u), c, { mat: "glow", gain: 0.35 + rand() * 0.9 }, [0, alongX ? (oz > 0 ? 0 : PI) : ox > 0 ? PI / 2 : -PI / 2, 0]);
        }
      }
      if (si % 2) k.box(0.2, h, 0.2, x + w / 2 + 0.4, DECK + h / 2, z, GOLD);
    });
    // The song's circle.
    k.put(new THREE.CylinderGeometry(9.2, 9.6, 0.1, 64), MEMORY.x, DECK + 0.03, MEMORY.z, 0x5a5490);
    k.put(new THREE.TorusGeometry(9.2, 0.09, 6, 80), MEMORY.x, DECK + 0.1, MEMORY.z, 0xb79bff, { mat: "glow", gain: 1.6 }, [PI / 2, 0, 0]);
    k.put(new THREE.CylinderGeometry(0.5, 0.8, 1.1, 16), MEMORY.x, DECK + 0.6, MEMORY.z, 0xa8a0e0);
    k.put(new THREE.SphereGeometry(0.42, 18, 12), MEMORY.x, DECK + 1.35, MEMORY.z, 0xd9c8ff, { mat: "glow", gain: 1.5 });
    // A ring of pages overhead.
    for (let i = 0; i < 44; i++) {
      const a = (i / 44) * PI * 2;
      const rr = 13 + Math.sin(i * 2.1) * 1.5;
      k.put(new THREE.PlaneGeometry(1.1, 1.5), MEMORY.x + Math.cos(a) * rr, 5 + Math.sin(a * 3) * 1.6, MEMORY.z + Math.sin(a) * rr, i % 3 ? 0xcdbcff : 0xffe2b0, { mat: "glow", gain: 0.8 }, [0.3 * Math.sin(i), -a + 0.4, 0.3 * Math.cos(i * 1.7)]);
    }
    k.sign(signText(atlas, 700, 120, "THE SONG OF LIGHTS", "watch, then walk the same steps", "#b79bff"), 11, 1.9, -75.9, DECK + 12, r.z0 + 0.2, 0);
    for (let i = 0; i < 6; i++) k.screen(5, 3.4, -98 + i * 8.8, 11, r.z1 - 0.2, PI, rand(), 0.7 + rand() * 0.15);
    frame(k, r.x1 - 0.2, 0, false, DOOR.half, DOOR.h, 1, 0xb79bff);
    k.finish("archive");
    for (let i = 0; i < 4; i++) {
      const [x, z] = memoryPad(i);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(MEMORY.pad, MEMORY.pad + 0.15, 0.18, 32), new THREE.MeshBasicMaterial({ color: PAD_COLORS[i], fog: false }));
      m.position.set(x, DECK + 0.14, z);
      trash.push(m.geometry, m.material as THREE.Material);
      rooms.archive.add(m);
      pads.push(m);
    }
  }

  // ==== The Playroom ====================================================================================
  const floaters: THREE.Object3D[] = [];
  let giggles: THREE.InstancedMesh;
  {
    const r = ROOMS.zero;
    const k = kit("zero", [
      { at: [0, 26, 82], color: 0xffd0ea, i: 1.9, r: 34 },
      { at: [-20, -20, 70], color: 0x7fd8ff, i: 1.3, r: 24 },
      { at: [20, -20, 100], color: 0xffd08a, i: 1.3, r: 24 },
      { at: [0, 0, 118], color: 0xb9a0ff, i: 1.4, r: 26 },
    ], { up: 0xb8a0d8, down: 0x5a5a98, i: 0.45 });
    shell(k, "zero", { floor: 0x9a86c8, wall: 0xb8a6dc, ceil: 0x8f9ed8 });
    k.box(24, 0.8, 8, 0, DECK - 0.4, 46, 0xe6d8f4, { mat: "panel" });
    k.box(24, 0.1, 0.3, 0, DECK + 0.04, 49.8, PINK, { mat: "glow", gain: 1.6 });
    // Padding: big soft buttons on every wall.
    const button = (x: number, y: number, z: number, rot: [number, number, number], i: number) => {
      const g = new THREE.SphereGeometry(2.3, 16, 8, 0, PI * 2, 0, PI / 2);
      g.scale(1, 0.28, 1);
      k.put(g, x, y, z, [0xffa8d4, 0x9fd8ff, 0xffdf9a, 0xb8f0c8][i % 4], {}, rot);
    };
    for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) {
      const y = r.y0 + 5 + j * 7.4, z = r.z0 + 6 + i * 8.6;
      button(r.x0, y, z, [0, 0, -PI / 2], i + j);
      if (!(Math.abs(z - UNKNOWN_DOOR_Z) < DOOR.half + 2.6 && y > DECK - 3 && y < DECK + DOOR.h + 3)) button(r.x1, y, z, [0, 0, PI / 2], i + j + 2);
      if (i < 7) button(-25.5 + i * 8.5, y, r.z1, [-PI / 2, 0, 0], i + j + 1);
      if (i < 7) {
        button(-25.5 + i * 8.5, r.y0, r.z0 + 6 + j * 8.6, [0, 0, 0], i + j);
        button(-25.5 + i * 8.5, r.y1, r.z0 + 6 + j * 8.6, [PI, 0, 0], i + j + 3);
      }
    }
    // Hoops to swim through.
    ([[-9, -20, 66, 0.4], [11, -6, 78, 1.1], [-12, 8, 92, -0.5], [8, 20, 104, 0.2], [0, -24, 104, 1.5]] as const).forEach(([x, y, z, a], i) => {
      const c = [CYAN, GOLD, PINK, MINT, 0xb79bff][i];
      k.put(new THREE.TorusGeometry(4.2, 0.42, 10, 48), x, y, z, 0xf4ecff, {}, [0, a, 0]);
      k.put(new THREE.TorusGeometry(3.74, 0.1, 6, 48), x, y, z, c, { mat: "glow", gain: 1.8 }, [0, a, 0]);
    });
    frame(k, 0, r.z0 + 0.3, true, DOOR.half, DOOR.h, 1, PINK);
    // The side door to the Unknown, and a step to stand on in front of it.
    frame(k, r.x1 - 0.3, UNKNOWN_DOOR_Z, false, DOOR.half, DOOR.h, 1, 0xb79bff);
    k.box(6, 0.6, DOOR.half * 2 + 2, r.x1 - 3, DECK - 0.3, UNKNOWN_DOOR_Z, 0xe6d8f4, { mat: "panel" });
    k.sign(signText(atlas, 520, 110, "THE UNKNOWN", "leave an idea as a star", "#c9b6ff"), 6.4, 1.36, r.x1 - 0.5, DECK + DOOR.h + 2.1, UNKNOWN_DOOR_Z, -PI / 2);
    k.finish("zero");
    // Somebody's tea party, still going.
    const amb = { up: 0xd8c8f0, down: 0x7a78b0, i: 0.7 };
    const fl = (x: number, y: number, z: number, build: (k: Kit) => void) => {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      const kk = new Kit(g, mats, [{ at: [8, 20, -8], color: 0xffe6f4, i: 1.3, r: 26 }], amb);
      build(kk);
      kk.finish("floater");
      g.userData.home = g.position.clone();
      rooms.zero.add(g);
      floaters.push(g);
    };
    fl(-4, -4, 62, (q) => {
      q.add(new THREE.SphereGeometry(1, 20, 14).scale(1, 0.8, 1) as THREE.BufferGeometry, 0xf4f0e4);
      q.put(new THREE.TorusGeometry(0.55, 0.12, 8, 18), -1.05, 0.05, 0, 0x4a8fd0);
      q.put(new THREE.ConeGeometry(0.28, 1.1, 10), 1.15, 0.2, 0, 0xf4f0e4, {}, [0, 0, -0.9]);
      q.put(new THREE.SphereGeometry(0.2, 10, 8), 0, 0.92, 0, 0x4a8fd0);
    });
    fl(5, -11, 58, (q) => {
      q.put(new RoundedBoxGeometry(1.4, 0.2, 1.4, 2, 0.08), 0, 0, 0, 0xd8574a);
      q.put(new RoundedBoxGeometry(1.4, 1.6, 0.2, 2, 0.08), 0, 0.8, -0.62, 0xd8574a);
      for (const [a, b] of [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]]) q.put(new THREE.CylinderGeometry(0.06, 0.06, 1, 6), a, -0.55, b, 0xc9a06a);
    });
    fl(13, 4, 66, (q) => {
      q.put(new THREE.CylinderGeometry(0.4, 0.28, 0.6, 16), 0, 0, 0, 0x9fd8ff);
      for (let i = 0; i < 5; i++) q.put(new THREE.SphereGeometry(0.2 + 0.05 * (i % 3), 10, 8), Math.cos(i) * 0.6, 0.7 + i * 0.35, Math.sin(i * 2) * 0.5, 0xb8743f);
    });
    fl(-14, 16, 74, (q) => {
      q.add(new THREE.SphereGeometry(1.9, 24, 16), 0xffdf9a);
      for (let i = 0; i < 3; i++) q.put(new THREE.TorusGeometry(1.92, 0.12, 6, 40), 0, 0, 0, [0xff7a8c, 0x59c8ff, 0x7dffa0][i], {}, [i * 1.05, i * 0.7, 0]);
    });
    fl(16, -16, 88, (q) => {
      q.add(new RoundedBoxGeometry(2, 2.6, 0.5, 2, 0.1), 0x3f6fb0);
      q.box(1.8, 2.4, 0.4, 0.12, 0, 0, 0xf4f0e4);
    });
    fl(-18, -26, 98, (q) => {
      // A rubber duck. There is always a rubber duck.
      q.add(new THREE.SphereGeometry(1.3, 20, 14).scale(1, 0.75, 1.25) as THREE.BufferGeometry, 0xffd23f);
      q.put(new THREE.SphereGeometry(0.75, 18, 12), 0, 1.15, 0.8, 0xffd23f);
      q.put(new THREE.ConeGeometry(0.28, 0.6, 10), 0, 1.05, 1.65, 0xff8a3f, {}, [PI / 2, 0, 0]);
      for (const s of [-1, 1]) q.put(new THREE.SphereGeometry(0.1, 8, 6), s * 0.3, 1.4, 1.4, 0x1a1420);
    });
    const gm = new THREE.MeshBasicMaterial({ color: 0xff8ad8, fog: false });
    const gg = new THREE.IcosahedronGeometry(0.75, 2);
    trash.push(gm, gg);
    giggles = new THREE.InstancedMesh(gg, gm, GIGGLES);
    giggles.frustumCulled = false;
    rooms.zero.add(giggles);
  }

  // ==== The Unknown ======================================================================================
  // The end of the museum: a dark room with no floor to speak of, where every
  // visitor's idea hangs as a star (index.ts draws the stars).
  {
    const r = ROOMS.unknown;
    const S = UNKNOWN_SKY;
    const k = kit("unknown", [
      { at: [STAR_DESK[0] + 2, DECK + 4, STAR_DESK[2]], color: 0xffe2b0, i: 1.4, r: 10 },
      { at: [S.x, S.y, S.z], color: 0x7a6cff, i: 1.0, r: 30 },
      { at: [S.x + 20, -20, S.z + 24], color: 0x3fb8ff, i: 0.7, r: 22 },
    ], { up: 0x2a2a5c, down: 0x0c0c22, i: 0.3 });
    shell(k, "unknown", { floor: 0x0b0a22, wall: 0x0e0d28, ceil: 0x09081c });
    frame(k, r.x0 + 0.3, UNKNOWN_DOOR_Z, false, DOOR.half, DOOR.h, 1, 0xb79bff);
    // A landing inside the door, so the desk has somewhere to float over.
    k.box(7, 0.6, DOOR.half * 2 + 2, r.x0 + 3.5, DECK - 0.3, UNKNOWN_DOOR_Z, 0x2a2650, { mat: "panel" });
    k.box(0.12, 0.08, DOOR.half * 2 + 2, r.x0 + 7, DECK + 0.03, UNKNOWN_DOOR_Z, 0xb79bff, { mat: "glow", gain: 1.4 });
    // The Star Desk: a lectern of dark glass with a lit top.
    const [dx, , dz] = STAR_DESK;
    k.put(new THREE.CylinderGeometry(0.35, 0.6, 1.1, 10), dx, DECK + 0.55, dz, 0x2f2a5a);
    k.put(new RoundedBoxGeometry(1.6, 0.14, 1.1, 2, 0.05), dx, DECK + 1.18, dz, 0xffe9a8, { mat: "glow", gain: 1.3 }, [0, 0, 0.25]);
    k.sign(signText(atlas, 520, 120, "THE STAR DESK", "make an idea, let it go", "#ffe9a8"), 3.2, 0.74, dx + 0.6, DECK + 2.4, dz + 2.2, -PI / 2);
    // Faint rings round the middle of the sky, like the orbits of things not yet found.
    ([[S.r + 3, 0.3, 0.2], [S.r + 7, -0.5, 1.1], [S.r - 6, 1.2, -0.4]] as const).forEach(([rr, ax, ay], i) => {
      k.put(new THREE.TorusGeometry(rr, 0.07, 6, 120), S.x, S.y, S.z, [0xb79bff, 0x5ce1ff, 0xffd166][i], { mat: "glow", gain: 0.8 }, [ax, ay, 0]);
    });
    k.sign(signText(atlas, 760, 140, "THE UNKNOWN", "Everything in the Hall began as an idea nobody had yet", "#c9b6ff"), 14, 2.6, r.x1 - 0.6, 14, S.z, -PI / 2);
    k.finish("unknown");
    // Far dust, so the dark has depth.
    const dust = new Float32Array(1400 * 3);
    for (let i = 0; i < 1400; i++) {
      dust[i * 3] = r.x0 + 1 + rand() * (r.x1 - r.x0 - 2);
      dust[i * 3 + 1] = r.y0 + 1 + rand() * (r.y1 - r.y0 - 2);
      dust[i * 3 + 2] = r.z0 + 1 + rand() * (r.z1 - r.z0 - 2);
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute("position", new THREE.BufferAttribute(dust, 3));
    const dm = new THREE.PointsMaterial({ size: 0.12, color: 0x9fa8ff, transparent: true, opacity: 0.7, depthWrite: false, fog: false });
    trash.push(dg, dm);
    rooms.unknown.add(new THREE.Points(dg, dm));
  }

  // ==== The Command Center ================================================================================
  let button: THREE.Mesh;
  let hardButton: THREE.Mesh;
  let scope: THREE.Object3D;
  {
    const r = ROOMS.bridge;
    const Y = BRIDGE_Y;
    const k = kit("bridge", [
      { at: [0, 55, -84], color: 0xbfe2ff, i: 1.5, r: 26 },
      { at: [HOLO.x, Y + 3, HOLO.z], color: 0x59e0ff, i: 2.0, r: 9 },
      { at: [-28, 48, -96], color: 0xffc98a, i: 1.0, r: 14 },
      { at: [28, 48, -96], color: 0xffc98a, i: 1.0, r: 14 },
      { at: [0, Y + 4, -64], color: 0x7dffc8, i: 1.0, r: 10 },
    ], { up: 0x7f9cc0, down: 0x223a58, i: 0.4 });
    shell(k, "bridge", { floor: 0x5f7896, wall: 0x7c96b4, ceil: 0x3f546e }, ["z0", "floor"]);
    // The front third of the floor is glass, with the real city under it.
    const GLASS_Z = -106;
    k.put(new THREE.PlaneGeometry(68, r.z1 - GLASS_Z, 22, 15), 0, Y, (GLASS_Z + r.z1) / 2, 0x5f7896, { mat: "panel" }, [-PI / 2, 0, 0]);
    k.put(new THREE.PlaneGeometry(68, GLASS_Z - r.z0, 1, 1), 0, Y, (GLASS_Z + r.z0) / 2, 0x0a1c2c, { mat: "glass" }, [-PI / 2, 0, 0]);
    k.box(68, 0.7, 0.8, 0, Y - 0.34, GLASS_Z, HULL);
    k.box(68, 0.04, 0.16, 0, Y + 0.02, GLASS_Z, CYAN, { mat: "glow", gain: 1.6 });
    for (let i = -5; i <= 5; i++) k.box(0.34, 0.6, GLASS_Z - r.z0, i * 6.2, Y - 0.3, (GLASS_Z + r.z0) / 2, 0x8aa6c4);
    for (const z of [-116]) k.box(68, 0.6, 0.34, 0, Y - 0.3, z, 0x8aa6c4);
    // The window: a fan of mullions like the veins of a leaf, floor to ceiling.
    const zf = r.z0;
    const bar = (x0: number, y0: number, x1: number, y1: number, w: number, c = HULL, o = {}) => {
      const L = Math.hypot(x1 - x0, y1 - y0);
      k.put(new THREE.BoxGeometry(w, L, w * 1.3, 1, Math.ceil(L / 4), 1), (x0 + x1) / 2, (y0 + y1) / 2, zf, c, o, [0, 0, -Math.atan2(x1 - x0, y1 - y0)]);
    };
    for (let i = 0; i <= 10; i++) {
      const a = PI * (0.04 + 0.92 * (i / 10));
      const dx = Math.cos(a), dy = Math.sin(a);
      const L = Math.min(Math.abs(34 / (dx || 1e-6)), Math.abs(24 / (dy || 1e-6)));
      bar(dx * 9, Y + dy * 9, dx * L, Y + dy * L, 0.34);
    }
    for (const rr of [9, 19]) {
      const g = new THREE.TorusGeometry(rr, 0.2, 6, 60, PI);
      k.put(g, 0, Y, zf, HULL);
    }
    k.put(new THREE.TorusGeometry(9.3, 0.07, 5, 60, PI), 0, Y, zf + 0.25, CYAN, { mat: "glow", gain: 1.8 });
    k.put(new THREE.PlaneGeometry(68, 24, 1, 1), 0, 46, zf, 0x0d2438, { mat: "glass" });
    k.box(68, 0.5, 0.9, 0, Y + 0.1, zf + 0.2, HULL);
    k.box(68, 1.2, 1.2, 0, 57.6, zf + 0.3, HULL);
    // Ceiling: rings of light over the table, beams to the walls.
    for (const rr of [6, 10, 14]) k.put(new THREE.TorusGeometry(rr, rr === 10 ? 0.45 : 0.16, 8, 72), 0, 57.2, HOLO.z, rr === 10 ? HULL : rr === 6 ? CYAN : 0xffeccc, rr === 10 ? {} : { mat: "glow", gain: 1.7 }, [PI / 2, 0, 0]);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * PI * 2;
      k.put(new THREE.BoxGeometry(18, 0.7, 0.6), Math.cos(a) * 19, 57.4, HOLO.z + Math.sin(a) * 15, 0x6a839e, {}, [0, -a, 0]);
    }
    // The table the city floats over.
    k.put(new THREE.CylinderGeometry(HOLO.r - 1.6, HOLO.r - 2.6, 0.9, 64), HOLO.x, Y + 0.45, HOLO.z, 0x8aa6c4, { mat: "panel" });
    k.put(new THREE.CylinderGeometry(HOLO.r - 1.5, HOLO.r - 1.5, 0.12, 64), HOLO.x, Y + 0.95, HOLO.z, 0x16283c);
    k.put(new THREE.TorusGeometry(HOLO.r - 1.5, 0.12, 6, 90), HOLO.x, Y + 1.02, HOLO.z, CYAN, { mat: "glow", gain: 1.9 }, [PI / 2, 0, 0]);
    k.put(new THREE.TorusGeometry(HOLO.r + 1, 0.06, 6, 90), HOLO.x, Y + 0.03, HOLO.z, GOLD, { mat: "glow", gain: 1.4 }, [PI / 2, 0, 0]);
    // Desks down both sides, each with a hood of screens, and the wall behind them.
    DESKS.forEach(([x, z, w, d]) => {
      const s = Math.sign(x);
      k.put(new RoundedBoxGeometry(w, 1.1, d, 2, 0.12), x, Y + 0.55, z, 0x8aa6c4);
      k.box(0.08, 0.12, d - 0.4, x - s * (w / 2 + 0.02), Y + 0.25, z, CYAN, { mat: "glow", gain: 1.5 });
      for (let i = -1; i <= 1; i++) {
        k.screen(1.75, 1.15, x + s * 0.55, Y + 1.85, z + i * 1.9, s > 0 ? -PI / 2 : PI / 2, rand(), 0.42 + rand() * 0.2, 0.25);
        k.screen(1.7, 0.9, x - s * 0.45, Y + 1.16, z + i * 1.9, s > 0 ? -PI / 2 : PI / 2, rand(), 0.05 + rand() * 0.12, 1.35);
        k.put(new THREE.CylinderGeometry(0.42, 0.36, 0.55, 16), x - s * 2.4, Y + 0.4, z + i * 1.9, 0x3f6fb0);
      }
    });
    for (const s of [-1, 1]) {
      for (let i = 0; i < 7; i++) for (let j = 0; j < 3; j++) {
        const z = -121 + i * 9.2 + (j % 2) * 1.4;
        k.screen(5.2 - j * 0.7, 3, s * 33.8, Y + 4.6 + j * 3.7, z, s > 0 ? -PI / 2 : PI / 2, rand(), j === 1 ? 0.08 + rand() * 0.06 : 0.45 + rand() * 0.2);
      }
      for (let i = 0; i < 8; i++) k.box(0.9, 24, 0.9, s * 33.4, 46, -125 + i * 9.2, 0x8aa6c4);
      k.box(0.14, 0.14, 64, s * 33.2, Y + 2.6, -93, GOLD, { mat: "glow", gain: 1.3 });
      // A raised walk along the desks.
      for (const z of [-124, -62]) k.box(1.2, 1.8, 1.2, s * 30, Y + 0.9, z, 0x5f7896);
    }
    // Back wall: the biggest screen on the station and its motto.
    k.screen(26, 11, 0, Y + 12.5, r.z1 - 0.3, PI, 0.93, 0.5);
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) k.screen(6, 4.6, s * (18 + (i % 2) * 7), Y + 9.4 + Math.floor(i / 2) * 5.6, r.z1 - 0.3, PI, rand(), 0.3 + rand() * 0.35);
    k.sign(signText(atlas, 1100, 130, "COMMAND CENTER", "we grow things here", "#8fe8ff"), 20, 2.36, 0, Y + 4.7, r.z1 - 0.35, PI);
    // The door to the bridge (src/bridge): a warm wooden door in the cool wall, lit round its edge.
    {
      const [dx, , dz] = BRIDGE_DOOR;
      k.box(3.4, 4.6, 0.5, dx, Y + 2.3, dz - 0.05, HULL);
      k.box(2.6, 4.0, 0.2, dx, Y + 2.0, dz - 0.32, 0x9a5c38);
      for (let i = 0; i < 7; i++) k.box(2.6, 0.02, 0.04, dx, Y + 0.35 + i * 0.58, dz - 0.44, 0x6d3f25);
      k.box(2.9, 0.07, 0.08, dx, Y + 4.08, dz - 0.4, 0xffd9a0, { mat: "glow", gain: 1.6 });
      for (const sx of [-1, 1]) k.box(0.07, 4.05, 0.08, dx + sx * 1.42, Y + 2.03, dz - 0.4, 0xffd9a0, { mat: "glow", gain: 1.6 });
      k.sign(signText(atlas, 420, 110, "THE BRIDGE", "where we steer from", "#ffd9a0"), 3.2, 0.84, dx, Y + 5.2, dz - 0.36, PI);
    }
    // The captain's chair, on its step.
    k.put(new THREE.CylinderGeometry(2.6, 3, 0.5, 40), 0, Y + 0.25, CHAIR.z, 0x8aa6c4);
    k.put(new THREE.TorusGeometry(2.62, 0.07, 6, 48), 0, Y + 0.5, CHAIR.z, GOLD, { mat: "glow", gain: 1.6 }, [PI / 2, 0, 0]);
    k.put(new RoundedBoxGeometry(1.7, 0.3, 1.5, 3, 0.12), 0, Y + 1.05, CHAIR.z, 0x2c4a72);
    k.put(new RoundedBoxGeometry(1.8, 2.7, 0.35, 3, 0.16), 0, Y + 2.3, CHAIR.z + 0.85, 0x2c4a72, {}, [0.12, 0, 0]);
    k.put(new RoundedBoxGeometry(1, 0.6, 0.4, 3, 0.16), 0, Y + 3.9, CHAIR.z + 1.0, 0xd6b36a, {}, [0.12, 0, 0]);
    for (const s of [-1, 1]) {
      k.put(new RoundedBoxGeometry(0.36, 0.22, 1.5, 2, 0.08), s * 1.05, Y + 1.7, CHAIR.z, 0xd6b36a);
      k.box(0.26, 0.05, 0.7, s * 1.05, Y + 1.83, CHAIR.z - 0.3, s > 0 ? MINT : CYAN, { mat: "glow", gain: 1.4 });
      for (let i = 0; i < 5; i++) k.put(new THREE.SphereGeometry(0.4, 10, 6).scale(0.4, 1.7, 0.16) as THREE.BufferGeometry, s * (0.9 + i * 0.16), Y + 3.1 + i * 0.36, CHAIR.z + 1.15, 0x9fd8ff, {}, [0.1, 0, -s * (0.5 + i * 0.14)]);
    }
    k.put(new THREE.CylinderGeometry(0.35, 0.7, 0.6, 18), 0, Y + 0.7, CHAIR.z, HULL);
    // The Life Beam's desk, dead centre at the window.
    {
      const [x, , z] = BEAM_DESK;
      k.put(new THREE.CylinderGeometry(1.5, 1.9, 1.1, 32), x, Y + 0.55, z, 0x9fb8d6);
      k.put(new THREE.TorusGeometry(1.5, 0.1, 6, 40), x, Y + 1.12, z, 0x9dff7a, { mat: "glow", gain: 1.8 }, [PI / 2, 0, 0]);
      k.put(new THREE.ConeGeometry(0.35, 0.9, 20), x, Y + 1.6, z, 0xc8ff9a, { mat: "glow", gain: 1.5 });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * PI * 2;
        k.put(new THREE.SphereGeometry(0.5, 10, 8).scale(1, 0.16, 0.42) as THREE.BufferGeometry, x + Math.cos(a) * 0.82, Y + 1.32, z + Math.sin(a) * 0.82, 0xffd9ea, {}, [0, -a, 0.45]);
      }
      k.sign(signText(atlas, 340, 90, "LIFE BEAM", "aim at something dusty", "#a8ff8a"), 2.7, 0.72, x, Y + 0.66, z + 1.98, 0, 0.2);
    }
    // The other two stations at the glass.
    {
      const [x, , z] = BUTTON;
      k.put(new THREE.CylinderGeometry(0.9, 1.2, 1.2, 24), x, Y + 0.6, z, 0x9fb8d6);
      k.put(new THREE.CylinderGeometry(0.8, 0.9, 0.12, 24), x, Y + 1.24, z, 0xffd23f);
      k.sign(signText(atlas, 340, 90, "DO NOT PRESS", "(we mean it a medium amount)", "#ff9a7c"), 2.7, 0.72, x, Y + 0.7, z + 1.28, 0, 0.2);
      button = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.4, 28), new THREE.MeshBasicMaterial({ color: 0xff3b30, fog: false }));
      button.position.set(x, Y + 1.46, z);
      trash.push(button.geometry, button.material as THREE.Material);
      // Hard mode: smaller, black, a skull-purple ring, and a sign that means it more.
      {
        const [hx, , hz] = HARD_BUTTON;
        k.put(new THREE.CylinderGeometry(0.6, 0.85, 1.2, 20), hx, Y + 0.6, hz, 0x3a3f52);
        k.put(new THREE.TorusGeometry(0.5, 0.07, 6, 28), hx, Y + 1.24, hz, 0xb37cff, { mat: "glow", gain: 1.6 }, [PI / 2, 0, 0]);
        k.sign(signText(atlas, 340, 90, "REALLY DO NOT PRESS", "(they learned to aim)", "#c9a2ff"), 2.4, 0.64, hx, Y + 0.7, hz + 0.98, 0, 0.2);
        hardButton = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.3, 24), new THREE.MeshBasicMaterial({ color: 0x15151c, fog: false }));
        hardButton.position.set(hx, Y + 1.38, hz);
        trash.push(hardButton.geometry, hardButton.material as THREE.Material);
      }
      const [sx, , sz] = SCOPE;
      k.put(new THREE.CylinderGeometry(0.5, 1.1, 1.1, 20), sx, Y + 0.55, sz, 0x9fb8d6);
      k.sign(signText(atlas, 340, 90, "THE FAR EYE", "have a look, go on", "#8fe8ff"), 2.7, 0.72, sx, Y + 2.9, sz + 0.6, 0);
      const g = new THREE.Group();
      g.position.set(sx, Y + 1.6, sz);
      const sk = new Kit(g, mats, [{ at: [0, 8, 6], color: 0xbfe2ff, i: 1.4, r: 16 }], { up: 0x9fb8d6, down: 0x33557a, i: 0.6 });
      sk.put(new THREE.CylinderGeometry(0.34, 0.5, 2.6, 24), 0, 0, -0.5, 0xd6b36a, {}, [PI / 2 - 0.35, 0, 0]);
      sk.put(new THREE.TorusGeometry(0.36, 0.08, 8, 24), 0, 0.42, 0.72, HULL, {}, [-0.35, 0, 0]);
      sk.put(new THREE.CircleGeometry(0.46, 24), 0, -0.47, -1.74, 0x6fe8ff, { mat: "glow", gain: 1.4 }, [0.35, PI, 0]);
      sk.finish("scope");
      scope = g;
    }
    for (const l of LIFTS) {
      k.put(new THREE.CylinderGeometry(2.7, 2.9, 0.3, 32), l.x, Y + 0.1, l.z, HULL);
      k.put(new THREE.TorusGeometry(2.3, 0.12, 6, 40), l.x, Y + 0.3, l.z, MINT, { mat: "glow", gain: 1.8 }, [PI / 2, 0, 0]);
      k.put(new THREE.TorusGeometry(2.5, 0.16, 6, 40), l.x, 57, l.z, MINT, { mat: "glow", gain: 1.6 }, [PI / 2, 0, 0]);
    }
    k.finish("bridge");
    rooms.bridge.add(button, hardButton, scope);
  }

  // The light tubes themselves, seen from both ends.
  const tubes: THREE.Mesh[] = [];
  for (const [id, y0, y1] of [["dock", DECK, 26.6], ["bridge", BRIDGE_Y, 57]] as const) {
    const k = new Kit(rooms[id], mats, [], { up: 0, down: 0, i: 0 });
    for (const l of LIFTS) k.put(new THREE.CylinderGeometry(2.25, 2.25, y1 - y0, 32, 1, true), l.x, (y0 + y1) / 2, l.z, 0x0f4a40, { mat: "glass" });
    tubes.push(...k.finish(`${id}-tubes`));
  }

  const padC = PAD_COLORS.map((c) => new THREE.Color(c));
  return {
    rooms,
    pods,
    setSealed(k) {
      for (const [a, b] of sealed) {
        a.position.z = -2.55 * k;
        b.position.z = 2.55 * k;
      }
    },
    atlas,
    setPad(i, k) {
      (pads[i].material as THREE.MeshBasicMaterial).color.copy(padC[i]).multiplyScalar(0.28 + k * 1.5);
      pads[i].position.y = DECK + 0.14 - k * 0.05;
    },
    setFlower(i, k) {
      const f = flowers[i];
      f.leaf.rotation.z = (1 - k) * 0.35;
      f.leaf.scale.setScalar(0.82 + 0.3 * k);
      f.head.rotation.z = (1 - k) * 1.7;
      f.head.rotation.x = (1 - k) * 0.6;
    },
    giggles,
    floaters,
    gyro,
    setSocket(i, k) {
      sockets[i].visible = k > 0.01;
      sockets[i].scale.setScalar(Math.max(0.01, k));
    },
    chairY: BRIDGE_Y,
    holoAt: new THREE.Vector3(HOLO.x, BRIDGE_Y + 1.1, HOLO.z),
    button,
    hardButton,
    scope,
    tubes,
    dispose() {
      for (const id of Object.keys(rooms) as RoomId[]) {
        rooms[id].traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) m.geometry.dispose();
        });
        rooms[id].removeFromParent();
      }
      giggles.dispose();
      trash.forEach((t) => t.dispose());
    },
  };
}

/** What stands on each plinth in the Hall of Firsts. */
function relic(k: Kit, id: string, x: number, y: number, z: number, yaw: number) {
  const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
  const put = (g: THREE.BufferGeometry, c: number, o = {}) => k.add(g.applyMatrix4(m), c, o);
  const box = (w: number, h: number, d: number, a: number, b: number, c: number, col: number, o = {}) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(a, b, c);
    put(g, col, o);
  };
  const ball = (r: number, a: number, b: number, c: number, col: number, o = {}) => {
    const g = new THREE.SphereGeometry(r, 14, 10);
    g.translate(a, b, c);
    put(g, col, o);
  };
  switch (id) {
    case "ada": // brass gears in a frame
      for (let i = 0; i < 4; i++) {
        const g = new THREE.CylinderGeometry(0.34 - i * 0.03, 0.34 - i * 0.03, 0.12, 14);
        g.translate(((i % 2) - 0.5) * 0.56, 0.3 + i * 0.26, 0);
        put(g, i % 2 ? 0xd6a24a : 0xb9803a);
      }
      for (const s of [-1, 1]) box(0.08, 1.4, 0.08, s * 0.7, 0.7, 0, 0x8a6244);
      break;
    case "turing": // two doors and a question
      for (const s of [-1, 1]) {
        box(0.6, 1.2, 0.1, s * 0.42, 0.6, 0, s > 0 ? 0x3f6fb0 : 0x9c4a5a);
        ball(0.05, s * 0.22, 0.6, 0.08, 0xffd166);
      }
      ball(0.16, 0, 1.45, 0, 0xffffff, { mat: "glow", gain: 1.5 });
      break;
    case "dartmouth": // a round table of chairs
      put(new THREE.CylinderGeometry(0.4, 0.4, 0.06, 20).translate(0, 0.45, 0) as THREE.BufferGeometry, 0x8a6244);
      for (let i = 0; i < 6; i++) box(0.16, 0.4, 0.16, Math.cos(i * 1.047) * 0.65, 0.2, Math.sin(i * 1.047) * 0.65, 0x3f7f5a);
      ball(0.13, 0, 0.75, 0, 0xffe08a, { mat: "glow", gain: 1.6 });
      break;
    case "perceptron": // rows of lamps, one lit
      box(1.2, 1.1, 0.24, 0, 0.6, 0, 0x4a5a70);
      for (let i = 0; i < 20; i++) ball(0.07, -0.44 + (i % 5) * 0.22, 0.28 + Math.floor(i / 5) * 0.22, 0.14, i === 7 ? 0xffd166 : 0x7a8ba0, i === 7 ? { mat: "glow", gain: 2 } : {});
      break;
    case "eliza": // a teletype
      box(1, 0.36, 0.8, 0, 0.18, 0, 0xc9bfa6);
      box(0.9, 0.5, 0.4, 0, 0.6, -0.2, 0xb0a68c);
      box(0.6, 0.6, 0.02, 0, 1.1, -0.2, 0xffffff, { mat: "glow", gain: 0.9 });
      break;
    case "backprop": // layers
      for (let a = 0; a < 3; a++) for (let b = 0; b < 4 - (a === 2 ? 1 : 0); b++) ball(0.11, (a - 1) * 0.5, 0.3 + b * 0.32, 0, [0x59c8ff, 0xffffff, 0xff9ee0][a], { mat: "glow", gain: 1.3 });
      for (let b = 0; b < 4; b++) box(1, 0.02, 0.02, 0, 0.3 + b * 0.32, 0, 0x8fe8ff, { mat: "glow", gain: 0.7 });
      break;
    case "deepblue": // a chess king
      put(new THREE.LatheGeometry([[0, 0], [0.42, 0], [0.42, 0.14], [0.24, 0.28], [0.17, 0.8], [0.3, 0.92], [0.2, 1], [0.27, 1.25], [0, 1.32]].map(([a, b]) => new THREE.Vector2(a, b)), 20) as THREE.BufferGeometry, 0x2c62b8);
      box(0.07, 0.3, 0.07, 0, 1.45, 0, 0xd6b36a);
      box(0.2, 0.07, 0.07, 0, 1.47, 0, 0xd6b36a);
      break;
    case "alexnet": // two graphics cards and a cat it recognised
      for (const s of [-1, 1]) {
        box(1.1, 0.42, 0.12, 0, 0.4, s * 0.22, 0x2f8f5a);
        for (const t of [-1, 1]) put(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 18).rotateX(PI / 2).translate(t * 0.27, 0.4, s * 0.22 + 0.08) as THREE.BufferGeometry, 0x1a2430);
      }
      ball(0.22, 0, 0.92, 0, 0xffa24a);
      for (const s of [-1, 1]) put(new THREE.ConeGeometry(0.08, 0.18, 4).translate(s * 0.13, 1.14, 0) as THREE.BufferGeometry, 0xffa24a);
      break;
    case "alphago": // a board, and the stone nobody expected
      box(1.3, 0.16, 1.3, 0, 0.3, 0, 0xd8a860);
      for (let i = 0; i < 15; i++) {
        const g = new THREE.SphereGeometry(0.075, 10, 6);
        g.scale(1, 0.45, 1);
        g.translate(-0.45 + ((i * 7) % 9) * 0.11, 0.41, -0.45 + ((i * 5) % 9) * 0.11);
        put(g, i % 2 ? 0xf4f0e4 : 0x1a1a22);
      }
      ball(0.1, 0.25, 0.46, 0.1, 0x8fe8ff, { mat: "glow", gain: 2 });
      break;
    case "attention": // eight beams to one point
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * PI * 2;
        const g = new THREE.CylinderGeometry(0.02, 0.02, 0.95, 6);
        g.translate(0, 0.47, 0);
        g.rotateZ(0.62);
        g.rotateY(a);
        g.translate(0, 0.35, 0);
        put(g, i % 2 ? 0xffd166 : 0x8fe8ff, { mat: "glow", gain: 1.4 });
      }
      ball(0.16, 0, 0.35, 0, 0xffffff, { mat: "glow", gain: 1.8 });
      break;
    case "chat": // two speech bubbles
      for (const s of [-1, 1]) {
        const g = new THREE.SphereGeometry(0.42, 18, 12);
        g.scale(1, 0.7, 0.4);
        g.translate(s * 0.26, 0.6 + (s > 0 ? 0.5 : 0), 0);
        put(g, s > 0 ? 0x59c8a8 : 0xf4f0e4);
        put(new THREE.ConeGeometry(0.1, 0.26, 8).rotateZ(PI + s * 0.4).translate(s * 0.5, 0.28 + (s > 0 ? 0.5 : 0), 0) as THREE.BufferGeometry, s > 0 ? 0x59c8a8 : 0xf4f0e4);
      }
      break;
    default: // an empty plinth, with a ring of light where something will be
      put(new THREE.TorusGeometry(0.42, 0.04, 8, 32).rotateX(PI / 2).translate(0, 0.3, 0) as THREE.BufferGeometry, 0x7dffc8, { mat: "glow", gain: 2 });
      put(new THREE.TorusGeometry(0.42, 0.02, 8, 32).rotateX(PI / 2).translate(0, 0.9, 0) as THREE.BufferGeometry, 0x7dffc8, { mat: "glow", gain: 1.4 });
  }
}
