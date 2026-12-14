/**
 * Vibe Biz Row: own a business in Vibe City.
 *
 * Block (4, 3), across the parade street from the plaza. Four storefronts,
 * shutters down and a For Sale board out front: a Lemonade Stand, a Taco
 * Window, a Boba Bar and a Dog Spa. Buy one (E, or the button) and the
 * shutter rolls up, your name goes on the sign, the lights come on and
 * customers start to queue on the sidewalk.
 *
 *  - The till fills on the wall clock while you are anywhere (or offline),
 *    up to four hours of takings. Collect it at the shop.
 *  - Step behind the counter (the gap at its east end) and serve the queue
 *    yourself for tips.
 *  - Upgrade: hire a helper (who serves the line when you are not there, and
 *    doubles the takings), then go famous (neon, a faster line, 3.5x).
 *
 * All the rules and numbers are pure in `layout.ts`. Ownership is this
 * device's (localStorage `city.biz`); coins go through `host.earn` and
 * `host.spend`, which City points at the shared wallet's mirror.
 *
 * Budget: no real lights. The four buildings are one vertex-coloured mesh,
 * each shop's goods one more, glows are emissive; customers come from a small
 * pool and nothing moves when nobody is within `WAKE_R`.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { buildCivilian, buildPet, type Pet, type Walker } from "@/city/quests/npc";
import {
  ACT_R,
  BACK_Z,
  BIZ,
  BIZ_CENTRE,
  COUNTER_H,
  COUNTER_IN,
  FLAP_W,
  FRONT_Z,
  LEVELS,
  QUEUE_MAX,
  ROOM_D,
  SHOP_W,
  SPAWN,
  WAKE_R,
  behindCounter,
  buy,
  cleanName,
  collect,
  defaultName,
  fullIn,
  queueSpot,
  ratePerHour,
  roomToday,
  sanitize,
  serveTip,
  shopAt,
  shopX,
  till,
  tillCap,
  upgrade,
  upgradeCost,
  type BizDef,
  type BizId,
  type BizSave,
} from "./layout";

export { BIZ_RESERVE } from "./layout";

const STORE = "city.biz";

export interface BizUi {
  id: BizId;
  kind: string;
  emoji: string;
  owned: boolean;
  name: string;
  price: number;
  level: string;
  lvl: number;
  /** Whole coins in the till now. */
  till: number;
  tillCap: number;
  fullIn: number;
  rate: number;
  queue: number;
  behind: boolean;
  canServe: boolean;
  upgrade: { verb: string; cost: number } | null;
  roomToday: number;
  balance: number;
  served: number;
  earned: number;
  /** The last thing that happened, for a beat on the card. */
  flash: string;
}

export interface BizHost {
  balance(): number;
  /** Take coins from the wallet. False if there are not enough. */
  spend(n: number): boolean;
  earn(n: number, why: string): void;
  say(title: string, description?: string): void;
  /** The player's name, for the sign. */
  playerName(): string;
  sound?(k: "coin" | "buy" | "pop"): void;
}

export interface Biz {
  group: THREE.Group;
  boxes: WorldBox[];
  textures: THREE.Texture[];
  spawn: THREE.Vector3;
  spawnYaw: number;
  entrance: THREE.Vector3;
  /** E at a shop: buy, collect, or serve, whichever fits. False if not at a shop. */
  act(p: THREE.Vector3): boolean;
  buy(id: BizId): boolean;
  collect(id: BizId): number;
  serve(id: BizId): number;
  upgrade(id: BizId): boolean;
  rename(id: BizId, name: string): void;
  ui(): BizUi | null;
  /** What you own, for a summary. */
  owned(): Array<{ id: BizId; name: string; till: number }>;
  update(dt: number, player: THREE.Vector3, o: { night: boolean }): void;
  debug(): { save: BizSave; queues: number[]; customers: number; helpers: boolean[] };
  /** Dev: wind the clock forward on every shop you own (hours). */
  age(hours: number): void;
  /** Dev: forget everything you own. */
  reset(): void;
  dispose(): void;
}

// ---------------------------------------------------------------------------

const col = new THREE.Color();

/** A bucket of boxes painted by vertex colour, merged into one mesh at the end. */
function bucket() {
  const geos: THREE.BufferGeometry[] = [];
  const add = (w: number, h: number, d: number, x: number, y: number, z: number, color: string, ry = 0, rx = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    paint(g, color);
    geos.push(g);
  };
  const addGeo = (g: THREE.BufferGeometry, color: string) => {
    paint(g, color);
    geos.push(g.index ? g.toNonIndexed() : g);
  };
  const build = (m: THREE.Material) => {
    if (!geos.length) return null;
    const flat = geos.map((g) => (g.index ? g.toNonIndexed() : g));
    for (const g of flat) {
      for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal" && k !== "color") g.deleteAttribute(k);
    }
    const merged = mergeGeometries(flat, false);
    for (const g of geos) g.dispose();
    for (const g of flat) g.dispose();
    if (!merged) return null;
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, m);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };
  return { add, addGeo, build };
}

function paint(g: THREE.BufferGeometry, color: string) {
  col.set(color);
  const n = g.getAttribute("position").count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    a[i * 3] = col.r;
    a[i * 3 + 1] = col.g;
    a[i * 3 + 2] = col.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return { c, g: c.getContext("2d") };
}

function fitText(g: CanvasRenderingContext2D, text: string, max: number, size: number, weight = "900", family = "system-ui, sans-serif") {
  let s = size;
  for (; s > 14; s -= 2) {
    g.font = `${weight} ${s}px ${family}`;
    if (g.measureText(text).width <= max) break;
  }
  return s;
}

function paintSign(g: CanvasRenderingContext2D, w: number, h: number, def: BizDef, name: string | null, famous: boolean) {
  g.clearRect(0, 0, w, h);
  if (!name) {
    g.fillStyle = "#3a3d44";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#ffffff";
    g.lineWidth = 6;
    g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = "#ffffff";
    g.textAlign = "center";
    g.textBaseline = "middle";
    fitText(g, "FOR SALE", w - 60, 70);
    g.fillText("FOR SALE", w / 2, h / 2 + 4);
    return;
  }
  g.fillStyle = def.sign.bg;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = famous ? "#ffe066" : def.sign.ink;
  g.lineWidth = famous ? 10 : 5;
  g.strokeRect(6, 6, w - 12, h - 12);
  g.fillStyle = def.sign.ink;
  g.textAlign = "center";
  g.textBaseline = "middle";
  fitText(g, name, w - 150, 64, "900", "Georgia, 'Times New Roman', serif");
  g.fillText(name, w / 2 + 34, h / 2 + 4);
  g.font = "64px system-ui, sans-serif";
  g.fillText(def.emoji, 62, h / 2 + 6);
  if (famous) {
    g.font = "900 22px system-ui, sans-serif";
    g.fillStyle = "#ff3f8e";
    g.fillText("★ ★ ★ ★ ★", w - 90, h - 22);
  }
}

function paintBoard(g: CanvasRenderingContext2D, w: number, h: number, def: BizDef) {
  g.fillStyle = "#16181d";
  g.fillRect(0, 0, w, h);
  g.strokeStyle = "#f4f4f4";
  g.lineWidth = 6;
  g.strokeRect(10, 10, w - 20, h - 20);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#ff4d5e";
  g.font = "900 46px system-ui, sans-serif";
  g.fillText("FOR SALE", w / 2, 52);
  g.fillStyle = "#ffffff";
  fitText(g, def.kind, w - 50, 38, "800");
  g.fillText(def.kind, w / 2, 112);
  g.font = "80px system-ui, sans-serif";
  g.fillText(def.emoji, w / 2, 196);
  g.fillStyle = "#ffd84a";
  g.font = "900 48px system-ui, sans-serif";
  g.fillText(`${def.price} ✦`, w / 2, 282);
  g.fillStyle = "#cfd3da";
  g.font = "700 22px system-ui, sans-serif";
  g.fillText(`earns ${def.rate} ✦ an hour`, w / 2, 330);
}

function paintMenu(g: CanvasRenderingContext2D, w: number, h: number, def: BizDef) {
  g.fillStyle = "#1c1f24";
  g.fillRect(0, 0, w, h);
  g.fillStyle = def.awning[0];
  g.fillRect(0, 0, w, 18);
  g.textAlign = "left";
  g.textBaseline = "middle";
  const items: Record<BizId, string[]> = {
    lemonade: ["Classic", "Pink", "Mint fizz", "Sour bomb"],
    tacos: ["Al pastor", "Carnitas", "Veggie", "Churro"],
    boba: ["Milk tea", "Taro", "Mango", "Brown sugar"],
    dogspa: ["Bubble bath", "Blow dry", "Pawdicure", "Bow tie"],
  };
  g.font = "700 30px system-ui, sans-serif";
  items[def.id].forEach((t, i) => {
    g.fillStyle = "#f4f1e8";
    g.fillText(t, 22, 60 + i * 44);
    g.fillStyle = def.awning[0];
    g.fillText("✦", w - 52, 60 + i * 44);
  });
}

// ---- Shop goods (vertex-coloured, one mesh per shop) ------------------------

function goods(def: BizDef, b: ReturnType<typeof bucket>, cx: number) {
  const cz = FRONT_Z - COUNTER_IN; // counter line
  const top = COUNTER_H + 0.02;
  const backZ = FRONT_Z - ROOM_D + 0.45;
  // A back shelf every shop has.
  b.add(SHOP_W - 1.2, 0.08, 0.5, cx, 1.5, backZ, "#8a6440");
  b.add(SHOP_W - 1.2, 0.08, 0.5, cx, 2.2, backZ, "#8a6440");
  const sph = (r: number, x: number, y: number, z: number, c: string) => b.addGeo(new THREE.SphereGeometry(r, 10, 8).translate(x, y, z), c);
  const cyl = (rt: number, rb: number, h: number, x: number, y: number, z: number, c: string) => b.addGeo(new THREE.CylinderGeometry(rt, rb, h, 12).translate(x, y, z), c);
  if (def.id === "lemonade") {
    // A lemon pyramid, two pitchers, cups on the shelves.
    let k = 0;
    for (let row = 0; row < 3; row++) for (let i = 0; i < 3 - row; i++) for (let j = 0; j < 3 - row; j++) {
      sph(0.09, cx - 1.6 + i * 0.17 + row * 0.085, top + 0.09 + row * 0.15, cz - 0.1 + j * 0.15 - 0.15 + row * 0.07, k++ % 5 ? "#ffe23a" : "#b6e04a");
    }
    for (const x of [0.2, 0.9]) {
      cyl(0.13, 0.15, 0.36, cx + x, top + 0.18, cz - 0.05, "#e9f6ff");
      cyl(0.12, 0.14, 0.26, cx + x, top + 0.14, cz - 0.05, "#fff07a");
    }
    for (let i = 0; i < 7; i++) for (const y of [1.6, 2.3]) cyl(0.06, 0.05, 0.16, cx - 2.2 + i * 0.7, y, backZ, i % 2 ? "#ffd84a" : "#ffffff");
  } else if (def.id === "tacos") {
    // A flat-top grill, a salsa bar and a string of chillies.
    b.add(1.4, 0.12, 0.6, cx - 1.1, top + 0.06, cz - 0.05, "#2b2d31");
    for (let i = 0; i < 5; i++) b.addGeo(new THREE.CylinderGeometry(0.1, 0.1, 0.04, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).translate(cx - 1.6 + i * 0.25, top + 0.17, cz - 0.05), i % 2 ? "#f2c66d" : "#e8b552");
    for (let i = 0; i < 4; i++) cyl(0.08, 0.07, 0.1, cx + 0.4 + i * 0.25, top + 0.05, cz - 0.05, ["#d8242f", "#2e9e5b", "#f7f2d8", "#ff9f1a"][i]);
    for (let i = 0; i < 9; i++) b.addGeo(new THREE.ConeGeometry(0.05, 0.22, 6).rotateX(Math.PI).translate(cx - 2.4 + i * 0.6, 3.15 - Math.sin((i / 8) * Math.PI) * 0.25, FRONT_Z - 0.35), i % 3 ? "#d8242f" : "#2e9e5b");
    for (let i = 0; i < 6; i++) b.add(0.5, 0.35, 0.3, cx - 2 + i * 0.8, 1.72, backZ, i % 2 ? "#ff9f1a" : "#c9b48a");
  } else if (def.id === "boba") {
    // Cups with pearls on the counter, a big cup on the shelf, tea urns.
    for (let i = 0; i < 6; i++) {
      const x = cx - 1.9 + i * 0.32;
      cyl(0.075, 0.06, 0.26, x, top + 0.13, cz - 0.05, ["#f3d9b1", "#c9a7ff", "#ffb54a", "#a8673b", "#9ff0d4", "#ff8fc7"][i]);
      for (let p = 0; p < 3; p++) sph(0.022, x - 0.03 + p * 0.03, top + 0.04, cz - 0.05, "#2a1a14");
      b.add(0.015, 0.16, 0.015, x + 0.02, top + 0.33, cz - 0.05, "#ff3f8e");
    }
    for (let i = 0; i < 3; i++) cyl(0.18, 0.18, 0.5, cx + 0.8 + i * 0.45, 1.79, backZ, "#c9ced6");
    cyl(0.32, 0.25, 0.8, cx - 1.6, 2.65, backZ, "#ffe1f0");
  } else {
    // A big tub with bubbles, a dryer, towels and a dog statue on the counter.
    cyl(0.55, 0.5, 0.6, cx - 1.2, 0.3, backZ + 0.9, "#ffffff");
    for (let i = 0; i < 9; i++) sph(0.12 + (i % 3) * 0.04, cx - 1.6 + (i % 4) * 0.25, 0.65 + Math.floor(i / 4) * 0.12, backZ + 0.7 + (i % 3) * 0.2, "#eaf6ff");
    b.add(0.25, 1.4, 0.25, cx + 1.6, 0.7, backZ + 0.4, "#9aa3ad");
    b.addGeo(new THREE.CylinderGeometry(0.25, 0.32, 0.4, 12).rotateX(Math.PI / 2.5).translate(cx + 1.6, 1.5, backZ + 0.65), "#4aa8ff");
    for (let i = 0; i < 5; i++) b.add(0.55, 0.12, 0.35, cx - 2 + i * 0.9, 1.6, backZ, i % 2 ? "#ffffff" : "#ffb3d1");
    // The statue: a golden poodle-ish dog.
    sph(0.16, cx + 0.6, top + 0.22, cz - 0.05, "#ffcf3a");
    sph(0.12, cx + 0.6, top + 0.44, cz + 0.05, "#ffcf3a");
    sph(0.07, cx + 0.6, top + 0.56, cz + 0.02, "#ffcf3a");
  }
}

// ---- Customers ---------------------------------------------------------------

const SKINS = ["#f1c9a5", "#d9a679", "#a86b42", "#7a4a2a", "#ffd9c0", "#c68b5c"];
const HAIRS = ["#1c1410", "#5a3a22", "#d9b25a", "#a33a1a", "#2b2b2b", "#e8e1d4"];
const SHIRTS = ["#3b6fd8", "#e2485a", "#2fb38a", "#f5b52e", "#8b5cf6", "#ff8fc7", "#f4f4f4", "#ff7a1a"];
const LEGS = ["#2a3550", "#3b3b3b", "#6b5a43", "#1f2a24", "#5a6b8a"];

interface Customer {
  w: Walker;
  pet: Pet | null;
  shop: number;
  /** "in": walking to the line; "wait"; "happy": just served; "out": leaving. */
  st: "in" | "wait" | "happy" | "out" | "idle";
  x: number;
  z: number;
  tx: number;
  tz: number;
  slot: number;
  t: number;
  /** Which way they walk off along the sidewalk. */
  dir: number;
}

// ---------------------------------------------------------------------------

export function buildBiz(host: BizHost, opts: { lowDetail?: boolean } = {}): Biz {
  const group = new THREE.Group();
  group.name = "vibe-biz-row";
  const boxes: WorldBox[] = [];
  const textures: THREE.Texture[] = [];
  const trash: Array<{ dispose(): void }> = [];
  const K = <T extends { dispose(): void }>(x: T) => (trash.push(x), x);

  let save: BizSave = (() => {
    try {
      return sanitize(JSON.parse(localStorage.getItem(STORE) || "null"), Date.now());
    } catch {
      return sanitize(null, Date.now());
    }
  })();
  const persist = () => {
    try {
      localStorage.setItem(STORE, JSON.stringify(save));
    } catch {
      /* private mode: this visit only */
    }
  };

  // ---- The buildings ------------------------------------------------------
  const shell = bucket();
  const HEIGHTS = [9.5, 12.5, 10.5, 13.5];
  const FACADES = ["#e8d9c0", "#b8574a", "#d9e2e6", "#6f8fa8"];
  const TRIM = ["#ffffff", "#f1e3c8", "#4a5a6a", "#f4f4f4"];
  const OPEN_H = 3.4;
  const roomBack = FRONT_Z - ROOM_D;
  for (let i = 0; i < BIZ.length; i++) {
    const cx = shopX(i);
    const H = HEIGHTS[i];
    const half = SHOP_W / 2;
    // The solid building behind the shop.
    shell.add(SHOP_W, H, roomBack - BACK_Z, cx, H / 2, (roomBack + BACK_Z) / 2, FACADES[i]);
    boxes.push({ minX: cx - half, maxX: cx + half, minZ: BACK_Z, maxZ: roomBack, base: 0, height: H });
    // Side walls of the open room, and the floors above it.
    for (const s of [-1, 1]) {
      shell.add(0.3, OPEN_H, ROOM_D, cx + s * (half - 0.15), OPEN_H / 2, FRONT_Z - ROOM_D / 2, FACADES[i]);
      boxes.push({ minX: cx + s * (half - 0.15) - 0.15, maxX: cx + s * (half - 0.15) + 0.15, minZ: roomBack, maxZ: FRONT_Z, base: 0, height: OPEN_H });
    }
    shell.add(SHOP_W, H - OPEN_H, ROOM_D, cx, OPEN_H + (H - OPEN_H) / 2, FRONT_Z - ROOM_D / 2, FACADES[i]);
    boxes.push({ minX: cx - half, maxX: cx + half, minZ: roomBack, maxZ: FRONT_Z, base: OPEN_H, height: H - OPEN_H });
    // Room: floor, ceiling, back wall.
    shell.add(SHOP_W - 0.6, 0.04, ROOM_D, cx, 0.03, FRONT_Z - ROOM_D / 2, "#d8cbb4");
    shell.add(SHOP_W - 0.6, 0.06, ROOM_D, cx, OPEN_H - 0.03, FRONT_Z - ROOM_D / 2, "#f4efe6");
    // Cornice, the band over the opening, and pilasters.
    shell.add(SHOP_W + 0.2, 0.35, 0.5, cx, H - 0.1, FRONT_Z - 0.1, TRIM[i]);
    shell.add(SHOP_W, 0.25, 0.2, cx, OPEN_H + 0.12, FRONT_Z + 0.05, TRIM[i]);
    for (const s of [-1, 1]) shell.add(0.35, OPEN_H, 0.2, cx + s * (half - 0.17), OPEN_H / 2, FRONT_Z + 0.05, TRIM[i]);
    // Windows on the floors above, front and (end shops) the side street.
    const floors = Math.floor((H - OPEN_H - 1.4) / 2.6);
    for (let f = 0; f < floors; f++) {
      const y = OPEN_H + 1.9 + f * 2.6;
      for (const wx of [-1.8, 0, 1.8]) {
        shell.add(1.05, 1.5, 0.08, cx + wx, y, FRONT_Z + 0.02, "#2c3e52");
        shell.add(1.25, 0.12, 0.2, cx + wx, y - 0.8, FRONT_Z + 0.06, TRIM[i]);
      }
      if (i === 0 || i === BIZ.length - 1) {
        const sx = cx + (i === 0 ? -half - 0.02 : half + 0.02);
        for (let zz = FRONT_Z - 3; zz > BACK_Z + 1.5; zz -= 3.2) shell.add(0.08, 1.5, 1.05, sx, y, zz, "#2c3e52");
      }
    }
    // Counter, with the gap at its east end.
    const cl = cx - half + 0.3;
    const cr = cx + half - 0.3 - FLAP_W;
    const cz = FRONT_Z - COUNTER_IN;
    shell.add(cr - cl, COUNTER_H, 0.55, (cl + cr) / 2, COUNTER_H / 2, cz, "#f4f1ea");
    shell.add(cr - cl + 0.1, 0.06, 0.65, (cl + cr) / 2, COUNTER_H + 0.03, cz, "#3a3d44");
    boxes.push({ minX: cl, maxX: cr, minZ: cz - 0.3, maxZ: cz + 0.3, base: 0, height: COUNTER_H });
    // A stool behind it.
    shell.addGeo(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 12).translate(cx - 0.5, 0.75, cz - 0.9), "#d8242f");
    shell.add(0.06, 0.72, 0.06, cx - 0.5, 0.37, cz - 0.9, "#9aa3ad");
  }
  // The roofline behind, so the block reads as one terrace from the plaza.
  const shellMat = K(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }));
  const shellMesh = shell.build(shellMat);
  if (shellMesh) {
    K(shellMesh.geometry);
    group.add(shellMesh);
  }

  // ---- Per shop: awning, sign, shutter, board, goods, glow ----------------
  interface ShopVis {
    def: BizDef;
    i: number;
    sign: { c: HTMLCanvasElement; g: CanvasRenderingContext2D | null; tex: THREE.CanvasTexture; mat: THREE.MeshStandardMaterial };
    shutter: THREE.Mesh;
    shutterBox: WorldBox;
    board: THREE.Group;
    goods: THREE.Mesh | null;
    menu: THREE.MeshStandardMaterial;
    glow: THREE.MeshStandardMaterial;
    wash: THREE.Mesh;
    neon: THREE.Mesh;
    neonMat: THREE.MeshStandardMaterial;
    helper: Walker | null;
    open: number; // 0 shut .. 1 rolled up (eases)
    queue: Customer[];
    nextAt: number;
    helperT: number;
    painted: string;
  }
  const shops: ShopVis[] = [];
  const shutterGeo = K(new THREE.BoxGeometry(SHOP_W - 0.7, OPEN_H, 0.08));
  {
    // Corrugation, by vertex colour bands.
    const pos = shutterGeo.getAttribute("position");
    const a = new Float32Array(pos.count * 3);
    for (let k = 0; k < pos.count; k++) {
      const band = Math.floor((pos.getY(k) + OPEN_H / 2) / 0.12) % 2;
      const v = band ? 0.62 : 0.55;
      a[k * 3] = v;
      a[k * 3 + 1] = v;
      a[k * 3 + 2] = v * 1.04;
    }
    shutterGeo.setAttribute("color", new THREE.BufferAttribute(a, 3));
  }
  const shutterMat = K(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.5 }));
  const glowGeo = K(new THREE.PlaneGeometry(SHOP_W - 0.8, 0.14));
  const menuGeo = K(new THREE.PlaneGeometry(1.5, 1.0));
  const signGeo = K(new THREE.PlaneGeometry(SHOP_W - 0.6, 1.25));
  const boardGeo = K(new THREE.PlaneGeometry(0.85, 1.2));
  const washGeo = K(new THREE.PlaneGeometry(SHOP_W - 0.7, OPEN_H));

  for (let i = 0; i < BIZ.length; i++) {
    const def = BIZ[i];
    const cx = shopX(i);
    // Awning: stripes, tilted out over the sidewalk.
    const aw = bucket();
    const stripes = 10;
    const sw = (SHOP_W - 0.4) / stripes;
    for (let s = 0; s < stripes; s++) aw.add(sw, 0.04, 1.6, cx - (SHOP_W - 0.4) / 2 + sw * (s + 0.5), 0, 0, def.awning[s % 2]);
    for (let s = 0; s < stripes; s++) aw.addGeo(new THREE.CylinderGeometry(sw / 2, sw / 2, 0.04, 8, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).rotateX(Math.PI / 2).translate(cx - (SHOP_W - 0.4) / 2 + sw * (s + 0.5), -0.02, 0.8), def.awning[s % 2]);
    const awMesh = aw.build(K(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide })));
    if (awMesh) {
      K(awMesh.geometry);
      awMesh.position.set(0, OPEN_H + 0.35, FRONT_Z + 0.75);
      awMesh.rotation.x = 0.32;
      awMesh.position.x = 0;
      group.add(awMesh);
    }
    // Sign above the awning.
    const { c, g } = canvas(768, 160);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    textures.push(tex);
    K(tex);
    const signMat = K(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0 }));
    const sign = new THREE.Mesh(signGeo, signMat);
    sign.position.set(cx, OPEN_H + 1.25, FRONT_Z + 0.17);
    group.add(sign);
    // Shutter.
    const shutter = new THREE.Mesh(shutterGeo, shutterMat);
    shutter.position.set(cx, OPEN_H / 2, FRONT_Z - 0.1);
    shutter.castShadow = true;
    group.add(shutter);
    const shutterBox: WorldBox = { minX: cx - SHOP_W / 2, maxX: cx + SHOP_W / 2, minZ: FRONT_Z - 0.25, maxZ: FRONT_Z + 0.05, base: 0, height: OPEN_H };
    boxes.push(shutterBox);
    // For Sale A-frame on the sidewalk.
    const board = new THREE.Group();
    const bc = canvas(256, 360);
    if (bc.g) paintBoard(bc.g, 256, 360, def);
    const btex = K(new THREE.CanvasTexture(bc.c));
    btex.colorSpace = THREE.SRGBColorSpace;
    textures.push(btex);
    const bmat = K(new THREE.MeshStandardMaterial({ map: btex, roughness: 0.7, side: THREE.DoubleSide }));
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(boardGeo, bmat);
      p.position.set(0, 0.6, s * 0.18);
      p.rotation.set(s * -0.28, s > 0 ? 0 : Math.PI, 0);
      board.add(p);
    }
    board.position.set(cx + 1.6, 0, FRONT_Z + 1.5);
    board.rotation.y = -0.25;
    group.add(board);
    // Goods, shown once it is open.
    const gb = bucket();
    goods(def, gb, cx);
    const goodsMesh = gb.build(K(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })));
    if (goodsMesh) {
      K(goodsMesh.geometry);
      group.add(goodsMesh);
    }
    // Menu board on the back wall, and a strip light under the ceiling.
    const mc = canvas(256, 256);
    if (mc.g) paintMenu(mc.g, 256, 256, def);
    const mtex = K(new THREE.CanvasTexture(mc.c));
    mtex.colorSpace = THREE.SRGBColorSpace;
    textures.push(mtex);
    const menu = K(new THREE.MeshStandardMaterial({ map: mtex, emissive: 0xffffff, emissiveMap: mtex, emissiveIntensity: 0.15, roughness: 0.6 }));
    const menuMesh = new THREE.Mesh(menuGeo, menu);
    menuMesh.position.set(cx + 1.3, 2.55, roomBack + 0.06);
    group.add(menuMesh);
    const glow = K(new THREE.MeshStandardMaterial({ color: 0xfff1d0, emissive: 0xfff1d0, emissiveIntensity: 0 }));
    const glowMesh = new THREE.Mesh(glowGeo, glow);
    glowMesh.rotation.x = Math.PI / 2;
    glowMesh.position.set(cx, OPEN_H - 0.08, FRONT_Z - 0.6);
    group.add(glowMesh);
    // At night an open shop's room reads as lit: a warm additive wash over it.
    const wash = new THREE.Mesh(washGeo, K(new THREE.MeshBasicMaterial({ color: 0xffc27a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })));
    wash.position.set(cx, OPEN_H / 2, FRONT_Z - 0.3);
    wash.renderOrder = 2;
    group.add(wash);
    // Neon frame round the opening (famous).
    const nb = bucket();
    nb.add(SHOP_W - 0.5, 0.08, 0.08, cx, OPEN_H + 0.28, FRONT_Z + 0.2, "#ffffff");
    for (const s of [-1, 1]) nb.add(0.08, OPEN_H, 0.08, cx + s * (SHOP_W / 2 - 0.4), OPEN_H / 2, FRONT_Z + 0.2, "#ffffff");
    const neonMat = K(new THREE.MeshStandardMaterial({ color: def.awning[0], emissive: def.awning[0], emissiveIntensity: 2.2, toneMapped: false }));
    const neon = nb.build(neonMat)!;
    K(neon.geometry);
    neon.castShadow = false;
    group.add(neon);
    shops.push({ def, i, sign: { c, g, tex, mat: signMat }, shutter, shutterBox, board, goods: goodsMesh, menu, glow, wash, neon, neonMat, helper: null, open: 0, queue: [], nextAt: 0, helperT: 0, painted: "" });
  }

  // A plaque on the corner: what this row is.
  {
    const { c, g } = canvas(512, 256);
    if (g) {
      g.fillStyle = "#14161b";
      g.fillRect(0, 0, 512, 256);
      g.strokeStyle = "#ffd84a";
      g.lineWidth = 8;
      g.strokeRect(10, 10, 492, 236);
      g.fillStyle = "#ffd84a";
      g.textAlign = "center";
      g.font = "900 54px system-ui, sans-serif";
      g.fillText("VIBE BIZ ROW", 256, 88);
      g.fillStyle = "#ffffff";
      g.font = "700 30px system-ui, sans-serif";
      g.fillText("Own a shop. Run the till.", 256, 146);
      g.fillText("Serve the line for tips.", 256, 190);
    }
    const t = K(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    textures.push(t);
    const m = K(new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.25, roughness: 0.6 }));
    const post = new THREE.Mesh(K(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 8)), K(new THREE.MeshStandardMaterial({ color: 0x2b2d31, metalness: 0.6, roughness: 0.4 })));
    const px = shopX(0) - SHOP_W / 2 - 0.2;
    post.position.set(px, 1.3, FRONT_Z + 2.1);
    const plate = new THREE.Mesh(K(new THREE.PlaneGeometry(1.6, 0.8)), m);
    plate.position.set(px, 2.25, FRONT_Z + 2.16);
    group.add(post, plate);
  }

  // ---- Customers -------------------------------------------------------------
  const POOL = opts.lowDetail ? 7 : 12;
  const pool: Customer[] = [];
  let rngS = 1234567;
  const rnd = () => ((rngS = (rngS * 16807) % 2147483647) / 2147483647);
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const getCustomer = (): Customer | null => {
    let c = pool.find((p) => p.st === "idle");
    if (!c) {
      if (pool.length >= POOL) return null;
      const w = buildCivilian({
        skin: pick(SKINS), hair: pick(HAIRS), shirt: pick(SHIRTS), legs: pick(LEGS),
        hat: rnd() < 0.25 ? "beanie" : rnd() < 0.08 ? "cowboy" : undefined, hatColor: pick(SHIRTS),
        height: 1.55 + rnd() * 0.3, build: 0.9 + rnd() * 0.25,
      });
      group.add(w.group);
      c = { w, pet: null, shop: 0, st: "idle", x: 0, z: 0, tx: 0, tz: 0, slot: 0, t: rnd() * 10, dir: 1 };
      pool.push(c);
    }
    return c;
  };
  const petFor = (c: Customer, want: boolean) => {
    if (want && !c.pet) {
      c.pet = buildPet("pug");
      group.add(c.pet.group);
    }
    if (c.pet) c.pet.group.visible = want;
  };
  const enqueue = (s: ShopVis, already = false) => {
    if (s.queue.length >= QUEUE_MAX) return;
    const c = getCustomer();
    if (!c) return;
    c.shop = s.i;
    c.st = "in";
    c.dir = rnd() < 0.5 ? -1 : 1;
    c.x = shopX(s.i) + c.dir * (5 + rnd() * 4);
    c.z = FRONT_Z + 2.2 + rnd() * 0.6;
    c.slot = s.queue.length;
    if (already) {
      const q = queueSpot(s.i, c.slot);
      c.x = q.x;
      c.z = q.z;
    }
    s.queue.push(c);
    c.w.group.visible = true;
    petFor(c, s.def.id === "dogspa");
  };
  const placeQueue = (s: ShopVis) => {
    s.queue.forEach((c, k) => {
      c.slot = k;
      const q = queueSpot(s.i, k);
      c.tx = q.x;
      c.tz = q.z;
    });
  };
  /** The front customer is served: they cheer, then leave. */
  const serveFront = (s: ShopVis): Customer | null => {
    const c = s.queue.find((q) => q.st === "wait" && q.slot === 0) ?? null;
    if (!c) return null;
    s.queue.splice(s.queue.indexOf(c), 1);
    c.st = "happy";
    c.t = 0;
    placeQueue(s);
    return c;
  };

  // ---- State -> look ---------------------------------------------------------
  let flash = "";
  let flashT = 0;
  const setFlash = (t: string) => {
    flash = t;
    flashT = 3.2;
  };
  const refresh = (s: ShopVis) => {
    const own = save.shops[s.def.id];
    const key = own ? `${own.name}|${own.lvl}` : "-";
    if (key !== s.painted) {
      s.painted = key;
      if (s.sign.g) paintSign(s.sign.g, s.sign.c.width, s.sign.c.height, s.def, own ? own.name : null, (own?.lvl ?? 0) >= 2);
      s.sign.tex.needsUpdate = true;
    }
    s.board.visible = !own;
    if (s.goods) s.goods.visible = !!own;
    s.neon.visible = (own?.lvl ?? 0) >= 2;
    s.shutterBox.base = own ? -1 : 0;
    s.shutterBox.height = own ? 0.02 : OPEN_H;
    const wantHelper = (own?.lvl ?? 0) >= 1;
    if (wantHelper && !s.helper) {
      const h = buildCivilian({ skin: SKINS[(s.i * 2 + 1) % SKINS.length], hair: HAIRS[(s.i + 2) % HAIRS.length], shirt: s.def.awning[0], legs: "#2a2a2a", hat: s.def.id === "tacos" ? "chef" : undefined, height: 1.68 });
      h.group.position.set(shopX(s.i) - 1, 0, FRONT_Z - COUNTER_IN - 0.7);
      h.group.rotation.y = 0;
      group.add(h.group);
      s.helper = h;
    }
    if (s.helper) s.helper.group.visible = wantHelper;
  };
  for (const s of shops) {
    refresh(s);
    s.open = save.shops[s.def.id] ? 1 : 0;
  }

  // ---- Actions -----------------------------------------------------------------
  const shopOf = (id: BizId) => shops.find((s) => s.def.id === id)!;
  const doBuy = (id: BizId): boolean => {
    const s = shopOf(id);
    if (!s || save.shops[id]) return false;
    if (!host.spend(s.def.price)) {
      host.say(`Not enough coins`, `The ${s.def.kind} is ${s.def.price} ✦. You have ${Math.floor(host.balance())}.`);
      setFlash(`Need ${s.def.price} ✦`);
      return false;
    }
    const name = defaultName(host.playerName(), s.def);
    buy(save, id, name, Date.now());
    persist();
    refresh(s);
    host.sound?.("buy");
    host.say(`${s.def.emoji} You own ${name}!`, "Customers are lining up. Step behind the counter to serve them, or let the till fill while you're away.");
    setFlash("SOLD! It's yours.");
    // Grand opening: a line straight away.
    s.nextAt = 0;
    for (let k = 0; k < QUEUE_MAX; k++) enqueue(s, k < 2);
    return true;
  };
  const doCollect = (id: BizId): number => {
    const s = shopOf(id);
    const own = save.shops[id];
    if (!s || !own) return 0;
    const now = Date.now();
    if (roomToday(save, now) <= 0) {
      setFlash("Business is capped for today");
      host.say("That's today's takings", "Your shops have paid all they can today. The till keeps filling for tomorrow.");
      return 0;
    }
    const n = collect(save, id, now);
    if (n <= 0) {
      setFlash("Till's empty, come back later");
      return 0;
    }
    persist();
    host.earn(n, `${own.name}: the till`);
    host.sound?.("coin");
    setFlash(`+${n} ✦ from the till`);
    return n;
  };
  const doServe = (id: BizId): number => {
    const s = shopOf(id);
    if (!s || !save.shops[id]) return 0;
    const c = serveFront(s);
    if (!c) return 0;
    const n = serveTip(save, id, Date.now());
    persist();
    if (n > 0) {
      host.earn(n, `Tip at ${save.shops[id]!.name}`);
      host.sound?.("coin");
    } else host.sound?.("pop");
    setFlash(`"${s.def.thanks[Math.floor(rnd() * s.def.thanks.length)]}"${n > 0 ? `  +${n} ✦` : ""}`);
    return n;
  };
  const doUpgrade = (id: BizId): boolean => {
    const s = shopOf(id);
    const own = save.shops[id];
    if (!s || !own) return false;
    const cost = upgradeCost(s.def, own.lvl);
    if (cost == null) return false;
    if (!host.spend(cost)) {
      host.say("Not enough coins", `${LEVELS[own.lvl + 1].verb} costs ${cost} ✦.`);
      setFlash(`Need ${cost} ✦`);
      return false;
    }
    const paid = upgrade(save, id, Date.now());
    persist();
    if (paid > 0) host.earn(paid, `${own.name}: the till`);
    refresh(s);
    host.sound?.("buy");
    const lv = LEVELS[own.lvl];
    host.say(`${s.def.emoji} ${own.name}: ${lv.name}`, own.lvl === 1 ? "Your helper serves the line when you're not behind the counter. Takings doubled." : "Neon on, five stars on the sign, and the line moves faster.");
    setFlash(lv.name + "!");
    return true;
  };

  let playerAt = new THREE.Vector3(1e6, 0, 1e6);
  const ui = (): BizUi | null => {
    const i = shopAt(playerAt.x, playerAt.z);
    if (i < 0) return null;
    const s = shops[i];
    const own = save.shops[s.def.id];
    const now = Date.now();
    const lvl = own?.lvl ?? 0;
    const up = own ? upgradeCost(s.def, lvl) : null;
    const behind = behindCounter(i, playerAt.x, playerAt.z);
    const front = s.queue.some((c) => c.st === "wait" && c.slot === 0);
    return {
      id: s.def.id,
      kind: s.def.kind,
      emoji: s.def.emoji,
      owned: !!own,
      name: own?.name ?? s.def.kind,
      price: s.def.price,
      level: LEVELS[lvl].name,
      lvl,
      till: own ? Math.floor(till(s.def, own, now)) : 0,
      tillCap: tillCap(s.def, lvl),
      fullIn: own ? fullIn(s.def, own, now) : 0,
      rate: ratePerHour(s.def, lvl),
      queue: s.queue.filter((c) => c.st === "wait").length,
      behind,
      canServe: !!own && behind && front,
      upgrade: up != null ? { verb: LEVELS[lvl + 1].verb, cost: up } : null,
      roomToday: roomToday(save, now),
      balance: Math.floor(host.balance()),
      served: own?.served ?? 0,
      earned: own?.earned ?? 0,
      flash: flashT > 0 ? flash : "",
    };
  };

  const act = (p: THREE.Vector3): boolean => {
    const i = shopAt(p.x, p.z);
    if (i < 0) return false;
    const id = shops[i].def.id;
    const own = save.shops[id];
    if (!own) return doBuy(id), true;
    if (behindCounter(i, p.x, p.z) && shops[i].queue.some((c) => c.st === "wait" && c.slot === 0)) return doServe(id), true;
    doCollect(id);
    return true;
  };

  // ---- Frame -----------------------------------------------------------------
  let night = false;
  let clock = 0;
  const update = (dt: number, player: THREE.Vector3, o: { night: boolean }) => {
    playerAt = player;
    if (flashT > 0) flashT -= dt;
    const dx = player.x - BIZ_CENTRE.x;
    const dz = player.z - BIZ_CENTRE.z;
    if (dx * dx + dz * dz > WAKE_R * WAKE_R) return;
    clock += dt;
    if (o.night !== night) night = o.night;
    for (const s of shops) {
      const own = save.shops[s.def.id];
      // Shutter rolls up into the band over the opening.
      const want = own ? 1 : 0;
      s.open += (want - s.open) * Math.min(1, dt * 1.6);
      if (Math.abs(want - s.open) < 0.002) s.open = want;
      const k = 1 - s.open * 0.94;
      s.shutter.scale.y = k;
      s.shutter.position.y = OPEN_H - (OPEN_H * k) / 2;
      s.shutter.visible = k > 0.07;
      // Glows.
      const lit = own ? (night ? 1 : 0.35) : 0;
      s.glow.emissiveIntensity = lit * 2.2;
      (s.wash.material as THREE.MeshBasicMaterial).opacity = own && night ? 0.14 : 0;
      s.wash.visible = !!own && night;
      s.menu.emissiveIntensity = own ? (night ? 0.9 : 0.25) : 0.05;
      s.sign.mat.emissiveIntensity = own ? (night ? 0.55 : 0.08) : 0;
      if (s.neon.visible) s.neonMat.emissiveIntensity = 1.8 + Math.sin(clock * 3 + s.i) * 0.5;
      // The line.
      if (own) {
        if (clock >= s.nextAt && s.queue.length < QUEUE_MAX) {
          enqueue(s);
          s.nextAt = clock + LEVELS[own.lvl].every * (0.7 + rnd() * 0.6);
        }
        // The helper serves when you are not behind this counter.
        if (s.helper) {
          const youServe = behindCounter(s.i, player.x, player.z);
          s.helperT += dt;
          if (!youServe && s.helperT > 6 - own.lvl) {
            s.helperT = 0;
            serveFront(s);
          }
          const h = s.helper;
          const sway = youServe ? 1.5 : Math.sin(clock * 0.4 + s.i) * 1.2 - 0.3;
          h.group.position.x = shopX(s.i) + sway;
          h.walk(clock, 0, false);
        }
      }
      placeQueue(s);
    }
    // Move customers.
    for (const c of pool) {
      if (c.st === "idle") continue;
      c.t += dt;
      let speed = 0;
      if (c.st === "in" || c.st === "wait") {
        const ex = c.tx - c.x;
        const ez = c.tz - c.z;
        const d = Math.hypot(ex, ez);
        if (d > 0.05) {
          const v = Math.min(d, 1.4 * dt);
          c.x += (ex / d) * v;
          c.z += (ez / d) * v;
          speed = 1.4;
          c.w.group.rotation.y = Math.atan2(ex, ez);
        } else {
          c.st = "wait";
          c.w.group.rotation.y = Math.PI; // face the counter
        }
        c.w.walk(c.t, speed, false);
      } else if (c.st === "happy") {
        c.w.walk(c.t, 0, true);
        if (c.t > 1.4) {
          c.st = "out";
          c.t = 0;
        }
      } else if (c.st === "out") {
        c.z += (FRONT_Z + 2.4 - c.z) * Math.min(1, dt * 2);
        c.x += c.dir * 1.5 * dt;
        c.w.group.rotation.y = c.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        c.w.walk(c.t, 1.5, false);
        speed = 1.5;
        if (Math.abs(c.x - shopX(c.shop)) > 18) {
          c.st = "idle";
          c.w.group.visible = false;
          if (c.pet) c.pet.group.visible = false;
        }
      }
      c.w.group.position.set(c.x, 0, c.z);
      if (c.pet && c.pet.group.visible) {
        const yaw = c.w.group.rotation.y;
        c.pet.group.position.set(c.x + Math.cos(yaw) * 0.55, 0, c.z - Math.sin(yaw) * 0.55);
        c.pet.group.rotation.y = yaw;
        c.pet.animate(c.t, speed);
      }
    }
  };

  const spawn = new THREE.Vector3(SPAWN.x, 0.5, SPAWN.z);
  return {
    group,
    boxes,
    textures,
    spawn,
    spawnYaw: SPAWN.yaw,
    entrance: new THREE.Vector3(BIZ_CENTRE.x, 0, FRONT_Z + 2),
    act,
    buy: doBuy,
    collect: doCollect,
    serve: doServe,
    upgrade: doUpgrade,
    rename(id, name) {
      const own = save.shops[id];
      if (!own) return;
      own.name = cleanName(name, own.name);
      persist();
      refresh(shopOf(id));
    },
    ui,
    owned: () => {
      const now = Date.now();
      return BIZ.filter((d) => save.shops[d.id]).map((d) => ({ id: d.id, name: save.shops[d.id]!.name, till: Math.floor(till(d, save.shops[d.id]!, now)) }));
    },
    update,
    debug: () => ({ save: JSON.parse(JSON.stringify(save)), queues: shops.map((s) => s.queue.length), customers: pool.filter((c) => c.st !== "idle").length, helpers: shops.map((s) => !!s.helper?.group.visible) }),
    age(hours) {
      for (const d of BIZ) {
        const s = save.shops[d.id];
        if (s) s.t -= hours * 3_600_000;
      }
      persist();
    },
    reset() {
      save = sanitize(null, Date.now());
      persist();
      for (const s of shops) {
        for (const c of s.queue) {
          c.st = "idle";
          c.w.group.visible = false;
          if (c.pet) c.pet.group.visible = false;
        }
        s.queue.length = 0;
        refresh(s);
      }
    },
    dispose() {
      for (const c of pool) {
        c.w.dispose();
        c.pet?.dispose();
      }
      for (const s of shops) s.helper?.dispose();
      for (const t of trash) t.dispose();
      group.removeFromParent();
    },
  };
}
