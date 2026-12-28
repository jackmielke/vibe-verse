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
  ALL_IDS,
  DAY_CAP,
  tipFor,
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
  KIOSKS,
  ALL,
  behindCounter,
  buy,
  canInsure,
  defOf,
  insure,
  insureCost,
  insuredAt,
  marketPrice,
  marketTrend,
  rateNow,
  sell,
  shiftNews,
  shopEffects,
  shopValue,
  starsAt,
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
import { WHERE_NAME, shiftOf, type BizWhere } from "./news";
import { localLink, serverLink, takeLocalWinnings, type PublicShop, type TownAct, type TownLink } from "./shared";
import { MAX_OWNED } from "../../../supabase/functions/vibe-biz/town.ts";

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
  /** A cart out in the city rather than a shop on the row. */
  kiosk: boolean;
  where: string;
  /** Stars now (1 to 5, with the slip from neglect). */
  stars: number;
  /** This shift's news for this business: what happened and what it does. */
  news: Array<{ emoji: string; headline: string; blurb: string; mult: number; note: string; good: boolean }>;
  /** Today's market: the asking price (for sale) and the move since yesterday. */
  market: number;
  trend: number;
  /** What you would get selling it today (owned). */
  value: number;
  /** Hours of insurance left (0 none), and three more days' cost (null when already as long as it goes). */
  insuredH: number;
  insureCost: number | null;
  /** The sell button was pressed once and is waiting for a second press. */
  confirmSell: boolean;
  /** One city for everybody (the server answers), or this device only. */
  shared: boolean;
  signedIn: boolean;
  /** Somebody else owns it: their name, what it costs to buy them out, and hours until you may. */
  ownerName: string | null;
  buyout: number;
  protectedH: number;
  /** The buy button was pressed once on somebody else's business and waits for a second press. */
  confirmBuyout: boolean;
  /** Waiting on the server. */
  busy: boolean;
  /** You own as many as anybody may. */
  atMax: boolean;
}

export interface BizPortfolio {
  rows: Array<{ id: BizId; emoji: string; name: string; kind: string; where: string; stars: number; till: number; tillCap: number; rate: number; value: number; insured: boolean; news: string[] }>;
  /** Business value plus what sits in the tills. */
  worth: number;
  earned: number;
  sold: number;
  roomToday: number;
  /** Everything in the paper this shift, and the next shift's weather. */
  news: Array<{ emoji: string; headline: string; blurb: string; good: boolean }>;
  forecast: { emoji: string; headline: string };
  /** Minutes until the next shift's paper. */
  nextIn: number;
  /** Every business in town, owned or not, for the market list. */
  market: Array<{ id: BizId; emoji: string; kind: string; where: string; price: number; trend: number; owned: boolean; owner: string | null }>;
  shared: boolean;
}

/** Where a cart stands in the world. City supplies them, since it knows the places. */
export interface KioskSite {
  x: number;
  y: number;
  z: number;
  /** The cart's front faces this way (0 is +z). */
  yaw: number;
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
  /** The walkable floor under a point (null until the world's collision exists). Carts settle onto it. */
  floor?(x: number, z: number, y: number): number | null;
  /** The wallet moved on the server (shared city): fold it into the mirror. */
  refresh?(): void;
}

export const KIOSK_R = 3.4;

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
  /** First press arms it, second press within a few seconds sells. Returns coins paid (0 when only armed). */
  sell(id: BizId, now?: boolean): number;
  insure(id: BizId): boolean;
  rename(id: BizId, name: string): void;
  ui(): BizUi | null;
  portfolio(): BizPortfolio;
  /** Where each cart stands, for the map and `?spawn=`. */
  kioskSpots(): Array<{ id: BizId; kind: string; pos: THREE.Vector3; yaw: number }>;
  /** What you own, for a summary. */
  owned(): Array<{ id: BizId; name: string; till: number }>;
  update(dt: number, player: THREE.Vector3, o: { night: boolean }): void;
  debug(): { save: BizSave; queues: number[]; customers: number; helpers: boolean[] };
  /** Dev: wind the clock forward on every shop you own (hours). */
  age(hours: number): void;
  /** Dev: forget everything you own. */
  reset(): void;
  /** Ask the shared city again now. */
  sync(): Promise<void>;
  /** "shared" once the server (or ?biz=local) answers, else "device". */
  mode(): "shared" | "device";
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

function paintBoard(g: CanvasRenderingContext2D, w: number, h: number, def: BizDef, price = def.price) {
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
  g.fillText(`${price} ✦`, w / 2, 282);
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
  const items: Partial<Record<BizId, string[]>> = {
    lemonade: ["Classic", "Pink", "Mint fizz", "Sour bomb"],
    tacos: ["Al pastor", "Carnitas", "Veggie", "Churro"],
    boba: ["Milk tea", "Taro", "Mango", "Brown sugar"],
    dogspa: ["Bubble bath", "Blow dry", "Pawdicure", "Bow tie"],
  };
  g.font = "700 30px system-ui, sans-serif";
  (items[def.id] ?? []).forEach((t, i) => {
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

export function buildBiz(host: BizHost, opts: { lowDetail?: boolean; sites?: Partial<Record<BizId, KioskSite>> } = {}): Biz {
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
  // ---- One city for everybody ---------------------------------------------------
  // Until the server answers, the row is the per-device game it always was. Once
  // it answers, `save.shops` holds only what is yours (as the server has it),
  // `others` what somebody else owns, and every action asks the server.
  const params = new URLSearchParams(typeof location !== "undefined" ? location.search : "");
  const localAs = params.get("bizas");
  const link: TownLink | null =
    params.get("biz") === "device"
      ? null
      : params.get("biz") === "local"
        ? localLink(
            { ref: `local:${localAs || "me"}`, name: localAs || host.playerName() || "You" },
            { get: () => host.balance(), add: (n) => (n >= 0 ? host.earn(n, "Vibe Biz") : host.spend(-n)) },
          )
        : serverLink();
  let shared = false;
  let signedIn = false;
  let busy = false;
  let others: Partial<Record<BizId, PublicShop>> = {};
  let town: Partial<Record<BizId, PublicShop>> = {};
  const SEEN_KEY = "city.biz.lostSeen";

  const persist = () => {
    if (shared) return;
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
    boardPaint: { c: HTMLCanvasElement; g: CanvasRenderingContext2D | null; tex: THREE.CanvasTexture; price: number };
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
    const boardPaint = { c: bc.c, g: bc.g, tex: btex, price: def.price };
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
    shops.push({ def, i, sign: { c, g, tex, mat: signMat }, shutter, shutterBox, board, boardPaint, goods: goodsMesh, menu, glow, wash, neon, neonMat, helper: null, open: 0, queue: [], nextAt: 0, helperT: 0, painted: "" });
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

  // ---- Carts out in the city -------------------------------------------------
  // A cart with a striped canopy, a sign and a For Sale board, wherever City
  // says (`opts.sites`). Built in its own frame (front is +z) and turned.
  interface KioskVis {
    def: BizDef;
    site: KioskSite;
    root: THREE.Group;
    sign: { c: HTMLCanvasElement; g: CanvasRenderingContext2D | null; tex: THREE.CanvasTexture; mat: THREE.MeshStandardMaterial };
    board: THREE.Group;
    boardPaint: ShopVis["boardPaint"];
    glow: THREE.MeshStandardMaterial;
    vendor: Walker | null;
    painted: string;
    box: WorldBox;
    grounded: boolean;
  }
  const kiosks: KioskVis[] = [];
  const cartMat = K(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }));
  const canopyMat = K(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }));
  const kSignGeo = K(new THREE.PlaneGeometry(2.3, 0.5));
  const kBoardGeo = K(new THREE.PlaneGeometry(0.7, 1.0));
  for (const def of KIOSKS) {
    const site = opts.sites?.[def.id];
    if (!site) continue;
    const root = new THREE.Group();
    root.name = `biz-cart-${def.id}`;
    root.position.set(site.x, site.y, site.z);
    root.rotation.y = site.yaw;
    const b = bucket();
    // Body on two wheels, a counter, a handle and four canopy poles.
    b.add(2.2, 0.95, 1.1, 0, 0.85, 0, def.sign.bg);
    b.add(2.35, 0.08, 1.25, 0, 1.36, 0, "#f4f1ea");
    b.add(2.25, 0.12, 1.15, 0, 0.38, 0, "#2b2d31");
    for (const sx of [-0.7, 0.7]) b.addGeo(new THREE.CylinderGeometry(0.34, 0.34, 0.12, 14).rotateX(Math.PI / 2).rotateY(Math.PI / 2).rotateZ(Math.PI / 2).translate(sx, 0.34, 0.6), "#1c1d20");
    for (const sx of [-0.7, 0.7]) b.addGeo(new THREE.CylinderGeometry(0.34, 0.34, 0.12, 14).rotateX(Math.PI / 2).translate(sx, 0.34, -0.6), "#1c1d20");
    b.add(0.06, 0.06, 0.9, 1.35, 1.05, -0.2, "#9aa3ad", 0, 0);
    for (const [px, pz] of [[-1.05, -0.5], [1.05, -0.5], [-1.05, 0.5], [1.05, 0.5]]) b.add(0.05, 1.2, 0.05, px, 1.95, pz, "#d8dde3");
    // Whatever it sells, on the counter.
    for (let k = 0; k < 5; k++) b.add(0.22, 0.22, 0.22, -0.8 + k * 0.4, 1.52, -0.1, def.awning[k % 2]);
    // A stool and a little crate beside it.
    b.addGeo(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 12).translate(0.2, 0.72, -1.0), "#d8242f");
    b.add(0.06, 0.7, 0.06, 0.2, 0.35, -1.0, "#9aa3ad");
    b.add(0.6, 0.45, 0.45, -1.5, 0.23, -0.3, "#b08350");
    const cart = b.build(cartMat);
    if (cart) {
      K(cart.geometry);
      root.add(cart);
    }
    // Striped canopy.
    const cb = bucket();
    const n = 8;
    for (let k = 0; k < n; k++) cb.add(2.7 / n, 0.04, 1.6, -1.35 + (2.7 / n) * (k + 0.5), 0, 0, def.awning[k % 2]);
    const canopy = cb.build(canopyMat);
    if (canopy) {
      K(canopy.geometry);
      canopy.position.set(0, 2.6, 0);
      canopy.rotation.x = 0.12;
      root.add(canopy);
    }
    // Sign along the front under the canopy.
    const sc = canvas(512, 112);
    const tex = K(new THREE.CanvasTexture(sc.c));
    tex.colorSpace = THREE.SRGBColorSpace;
    textures.push(tex);
    const mat = K(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0, side: THREE.DoubleSide }));
    const sign = new THREE.Mesh(kSignGeo, mat);
    sign.position.set(0, 2.28, 0.82);
    root.add(sign);
    // Glow strip on the counter's front, lit when it is open.
    const glow = K(new THREE.MeshStandardMaterial({ color: 0xfff1d0, emissive: def.awning[0], emissiveIntensity: 0 }));
    const strip = new THREE.Mesh(K(new THREE.PlaneGeometry(2.1, 0.08)), glow);
    strip.position.set(0, 1.25, 0.556);
    root.add(strip);
    // For Sale board.
    const board = new THREE.Group();
    const bc = canvas(256, 360);
    if (bc.g) paintBoard(bc.g, 256, 360, def);
    const btex = K(new THREE.CanvasTexture(bc.c));
    btex.colorSpace = THREE.SRGBColorSpace;
    textures.push(btex);
    const bmat = K(new THREE.MeshStandardMaterial({ map: btex, roughness: 0.7, side: THREE.DoubleSide }));
    for (const sd of [-1, 1]) {
      const pl = new THREE.Mesh(kBoardGeo, bmat);
      pl.position.set(0, 0.5, sd * 0.15);
      pl.rotation.set(sd * -0.28, sd > 0 ? 0 : Math.PI, 0);
      board.add(pl);
    }
    board.position.set(1.9, 0, 1.2);
    board.rotation.y = -0.3;
    root.add(board);
    group.add(root);
    // Collision: the cart's footprint, as an axis-aligned box round its turned rectangle.
    const c = Math.abs(Math.cos(site.yaw));
    const sn = Math.abs(Math.sin(site.yaw));
    const hx = 1.15 * c + 0.65 * sn;
    const hz = 1.15 * sn + 0.65 * c;
    const box: WorldBox = { minX: site.x - hx, maxX: site.x + hx, minZ: site.z - hz, maxZ: site.z + hz, base: site.y, height: 1.45 };
    boxes.push(box);
    kiosks.push({ def, site, root, sign: { c: sc.c, g: sc.g, tex, mat }, board, boardPaint: { c: bc.c, g: bc.g, tex: btex, price: def.price }, glow, vendor: null, painted: "", box, grounded: false });
  }
  /** The cart you are standing at, or null. */
  const kioskAt = (x: number, z: number): KioskVis | null => {
    let best: KioskVis | null = null;
    let bd = KIOSK_R * KIOSK_R;
    for (const k of kiosks) {
      const d = (x - k.site.x) ** 2 + (z - k.site.z) ** 2;
      if (d < bd) {
        bd = d;
        best = k;
      }
    }
    return best;
  };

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
  const repaintBoard = (def: BizDef, b: ShopVis["boardPaint"]) => {
    const price = marketPrice(def, Date.now());
    if (price === b.price || !b.g) return;
    b.price = price;
    paintBoard(b.g, b.c.width, b.c.height, def, price);
    b.tex.needsUpdate = true;
  };
  /** Whoever has it, you or somebody else: what the building shows. */
  const occ = (id: BizId): { name: string; lvl: number } | null => {
    const m = save.shops[id];
    if (m) return m;
    const o = others[id];
    return o ? { name: o.name ?? defOf(id).kind, lvl: o.lvl } : null;
  };
  const refresh = (s: ShopVis) => {
    const own = occ(s.def.id);
    const key = own ? `${own.name}|${own.lvl}` : "-";
    if (key !== s.painted) {
      s.painted = key;
      if (s.sign.g) paintSign(s.sign.g, s.sign.c.width, s.sign.c.height, s.def, own ? own.name : null, (own?.lvl ?? 0) >= 2);
      s.sign.tex.needsUpdate = true;
    }
    s.board.visible = !own;
    repaintBoard(s.def, s.boardPaint);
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
  const refreshKiosk = (k: KioskVis) => {
    const own = occ(k.def.id);
    const key = own ? `${own.name}|${own.lvl}` : "-";
    if (key !== k.painted) {
      k.painted = key;
      if (k.sign.g) paintSign(k.sign.g, k.sign.c.width, k.sign.c.height, k.def, own ? own.name : null, (own?.lvl ?? 0) >= 2);
      k.sign.tex.needsUpdate = true;
    }
    k.board.visible = !own;
    repaintBoard(k.def, k.boardPaint);
    const wantVendor = (own?.lvl ?? 0) >= 1;
    if (wantVendor && !k.vendor) {
      const v = buildCivilian({ skin: SKINS[(kiosks.indexOf(k) * 3 + 2) % SKINS.length], hair: HAIRS[(kiosks.indexOf(k) + 1) % HAIRS.length], shirt: k.def.awning[0], legs: "#2a2a2a", height: 1.66 });
      v.group.position.set(-0.3, 0, -1.0);
      v.group.rotation.y = 0;
      k.root.add(v.group);
      k.vendor = v;
    }
    if (k.vendor) k.vendor.group.visible = wantVendor;
  };
  const refreshId = (id: BizId) => {
    const s = shops.find((v) => v.def.id === id);
    if (s) refresh(s);
    const k = kiosks.find((v) => v.def.id === id);
    if (k) refreshKiosk(k);
  };
  for (const s of shops) {
    refresh(s);
    s.open = save.shops[s.def.id] ? 1 : 0;
  }
  for (const k of kiosks) refreshKiosk(k);

  // ---- Actions -----------------------------------------------------------------
  const rowOf = (id: BizId) => shops.find((s) => s.def.id === id);
  const doBuy = (id: BizId): boolean => {
    if (shared) return sharedBuy(id);
    const def = defOf(id);
    if (!def || save.shops[id]) return false;
    const now = Date.now();
    const price = marketPrice(def, now);
    if (!host.spend(price)) {
      host.say(`Not enough coins`, `The ${def.kind} is ${price} ✦ today. You have ${Math.floor(host.balance())}.`);
      setFlash(`Need ${price} ✦`);
      return false;
    }
    const name = defaultName(host.playerName(), def);
    buy(save, id, name, now, price);
    persist();
    refreshId(id);
    host.sound?.("buy");
    const row = rowOf(id);
    host.say(
      `${def.emoji} You own ${name}!`,
      row
        ? "Customers are lining up. Serve them from behind the counter, or let the till fill while you're away. Keep the stars up: a shop under three stars fails a Bureau inspection."
        : "It earns on the clock while you're away. Come back to empty the till and keep the stars up.",
    );
    setFlash("SOLD! It's yours.");
    if (row) {
      // Grand opening: a line straight away.
      row.nextAt = 0;
      for (let k = 0; k < QUEUE_MAX; k++) enqueue(row, k < 2);
    }
    return true;
  };
  const doCollect = (id: BizId): number => {
    const own = save.shops[id];
    if (!own) return 0;
    if (shared) {
      const guess = Math.min(Math.floor(till(defOf(id), own, Date.now())), roomToday(save, Date.now()));
      sharedSimple(id, { kind: "collect" }, (r, name) => {
        host.sound?.("coin");
        setFlash(`+${r.pay} ✦ from the till`);
        void name;
      });
      return guess;
    }
    const now = Date.now();
    if (roomToday(save, now) <= 0) {
      setFlash("Business is capped for today");
      host.say("That's today's takings", "Your businesses have paid all they can today. The tills keep filling for tomorrow.");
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
    const s = rowOf(id);
    if (!s || !save.shops[id]) return 0;
    const c = serveFront(s);
    if (!c) return 0;
    if (shared) {
      const line = `"${s.def.thanks[Math.floor(rnd() * s.def.thanks.length)]}"`;
      setFlash(line);
      sharedSimple(id, { kind: "serve" }, (r) => {
        if (r.pay > 0) host.sound?.("coin");
        setFlash(`${line}${r.pay > 0 ? `  +${r.pay} ✦` : ""}`);
      });
      return tipFor(s.def, save.shops[id]!.lvl);
    }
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
    const def = defOf(id);
    const own = save.shops[id];
    if (!def || !own) return false;
    const cost = upgradeCost(def, own.lvl);
    if (cost == null) return false;
    if (shared) {
      return sharedSimple(id, { kind: "upgrade" }, (_r, name) => {
        const lv = LEVELS[save.shops[id]?.lvl ?? 0];
        host.sound?.("buy");
        host.say(`${def.emoji} ${name}: ${lv.name}`, (save.shops[id]?.lvl ?? 0) === 1 ? "Somebody helps out now. Takings doubled." : "Neon on, five stars on the sign, and the line moves faster.");
        setFlash(lv.name + "!");
      });
    }
    if (!host.spend(cost)) {
      host.say("Not enough coins", `${LEVELS[own.lvl + 1].verb} costs ${cost} ✦.`);
      setFlash(`Need ${cost} ✦`);
      return false;
    }
    const paid = upgrade(save, id, Date.now());
    persist();
    if (paid > 0) host.earn(paid, `${own.name}: the till`);
    refreshId(id);
    host.sound?.("buy");
    const lv = LEVELS[own.lvl];
    const row = !!rowOf(id);
    host.say(
      `${def.emoji} ${own.name}: ${lv.name}`,
      own.lvl === 1 ? (row ? "Your helper serves the line when you're not behind the counter. Takings doubled." : "Somebody minds the cart for you now. Takings doubled.") : "Neon on, five stars on the sign, and the line moves faster.",
    );
    setFlash(lv.name + "!");
    return true;
  };
  let sellArm: { id: BizId; until: number } | null = null;
  const doSell = (id: BizId, now0 = false): number => {
    const def = defOf(id);
    const own = save.shops[id];
    if (!def || !own) return 0;
    const t = performance.now();
    if (!now0 && (!sellArm || sellArm.id !== id || sellArm.until < t)) {
      sellArm = { id, until: t + 4000 };
      setFlash(`Press Sell again to sell for ${shopValue(def, own, Date.now())} ✦`);
      return 0;
    }
    sellArm = null;
    const name = own.name;
    if (shared) {
      const row0 = rowOf(id);
      return sharedSimple(id, { kind: "sell" }, (r) => {
        if (row0) {
          for (const c of row0.queue) c.st = "out";
          row0.queue.length = 0;
        }
        host.sound?.("buy");
        host.say(`${def.emoji} Sold ${name} for ${r.pay} ✦`, "It's back on the market for anybody to buy.");
        setFlash(`Sold for ${r.pay} ✦`);
      })
        ? 1
        : 0;
    }
    const r = sell(save, id, Date.now());
    persist();
    refreshId(id);
    const row = rowOf(id);
    if (row) {
      for (const c of row.queue) c.st = "out";
      row.queue.length = 0;
    }
    if (r.till > 0) host.earn(r.till, `${name}: the till`);
    host.earn(r.price, `Sold ${name}`);
    host.sound?.("buy");
    host.say(`${def.emoji} Sold ${name} for ${r.price} ✦`, r.till > 0 ? `Plus ${r.till} ✦ from the till. It's back on the market.` : "It's back on the market.");
    setFlash(`Sold for ${r.price} ✦`);
    return r.price + r.till;
  };
  const doInsure = (id: BizId): boolean => {
    const def = defOf(id);
    const own = save.shops[id];
    if (!def || !own) return false;
    const now = Date.now();
    if (!canInsure(own, now)) {
      setFlash("Already insured as long as it goes");
      return false;
    }
    const cost = insureCost(def);
    if (shared) {
      return sharedSimple(id, { kind: "insure" }, () => {
        host.sound?.("pop");
        setFlash("🛡️ Insured for 3 more days");
      });
    }
    if (!host.spend(cost)) {
      host.say("Not enough coins", `Three days of cover costs ${cost} ✦.`);
      setFlash(`Need ${cost} ✦`);
      return false;
    }
    insure(save, id, now);
    persist();
    host.sound?.("pop");
    setFlash("🛡️ Insured for 3 more days");
    return true;
  };

  // ---- The shared city's actions -----------------------------------------------
  /** Fold the server's view of the town in. */
  const absorb = (list: PublicShop[]) => {
    const before = new Set(ALL_IDS.filter((id) => !!occ(id)).map((id) => `${id}:${occ(id)!.name}:${occ(id)!.lvl}`));
    const mine: BizSave["shops"] = {};
    const theirs: typeof others = {};
    const all: typeof town = {};
    for (const p of list) {
      if (!ALL_IDS.includes(p.id)) continue;
      all[p.id] = p;
      if (p.mine && p.s) mine[p.id] = p.s;
      else if (p.ownerName) theirs[p.id] = p;
    }
    save.shops = mine;
    others = theirs;
    town = all;
    for (const id of ALL_IDS) {
      const o = occ(id);
      if (!before.has(o ? `${id}:${o.name}:${o.lvl}` : "") || !o) refreshId(id);
    }
  };
  const setRoom = (room: number) => {
    save.day = new Date().toISOString().slice(0, 10);
    save.paid = Math.max(0, DAY_CAP - room);
  };
  const lostSeen = () => Number(localStorage.getItem(SEEN_KEY) || 0) || Date.now() - 86_400_000;
  let syncing = false;
  const sync = async () => {
    if (!link || syncing) return;
    syncing = true;
    try {
      const v = await link.list(lostSeen());
      const first = !shared;
      shared = true;
      signedIn = v.signedIn;
      absorb(v.shops);
      setRoom(v.room);
      if (first) bringLocalShopsAcross();
      if (v.lost.length) {
        localStorage.setItem(SEEN_KEY, String(Date.now()));
        const total = v.lost.reduce((a, l) => a + l.amount, 0);
        host.say(`💼 ${v.lost[0].memo}`, v.lost.length > 1 ? `${v.lost.length} buyouts while you were away. You were paid ${total} ✦ in all.` : `You were paid ${total} ✦ for it.`);
        if (link.kind === "local") {
          const n = takeLocalWinnings(`local:${localAs || "me"}`);
          if (n > 0) host.earn(n, "Bought out");
        } else host.refresh?.();
      } else if (!localStorage.getItem(SEEN_KEY)) localStorage.setItem(SEEN_KEY, String(Date.now()));
    } catch {
      /* not reachable: stay as we are (the device game until it answers) */
    } finally {
      syncing = false;
    }
  };
  /**
   * Shops bought on this device before the city was shared are bought back at
   * what they cost (through the city's usual jar), once, so nobody is out of
   * pocket. The businesses themselves are back on the shared market.
   */
  const bringLocalShopsAcross = () => {
    let old: BizSave;
    try {
      old = sanitize(JSON.parse(localStorage.getItem(STORE) || "null"), Date.now());
    } catch {
      return;
    }
    const ids = ALL_IDS.filter((id) => old.shops[id]);
    if (!ids.length) return;
    const back = ids.reduce((a, id) => a + (old.shops[id]!.paid + old.shops[id]!.up), 0);
    try {
      localStorage.setItem(STORE, JSON.stringify({ ...old, shops: {} }));
      localStorage.setItem(`${STORE}.moved`, String(Date.now()));
    } catch {
      return;
    }
    if (back > 0) host.earn(back, "Vibe Biz bought back");
    host.say("📈 Vibe Biz is one city for everybody now", `Your ${ids.length === 1 ? defOf(ids[0]).kind : `${ids.length} businesses`} went back on the market and you got the ${back} ✦ you paid. Every business has one owner now, and you can buy somebody out.`);
  };
  /** One action on the server. Resolves to the result, or null after telling the player why not. */
  const remote = async (id: BizId, a: TownAct): Promise<{ pay: number; charge: number; msg: string } | null> => {
    if (!link) return null;
    if (!signedIn && a.kind === "buy") {
      host.say("Sign in to own a business", "Vibe Biz is one city for everybody now, so every business belongs to an account. Sign in from the profile menu, then come back.");
      setFlash("Sign in to buy");
      return null;
    }
    busy = true;
    try {
      const r = await link.act(id, a);
      town[id] = r.shop;
      if (r.shop.mine && r.shop.s) {
        save.shops[id] = r.shop.s;
        delete others[id];
      } else {
        delete save.shops[id];
        if (r.shop.ownerName) others[id] = r.shop;
        else delete others[id];
      }
      setRoom(r.room);
      refreshId(id);
      if (link.kind === "server") host.refresh?.();
      return r;
    } catch (e) {
      const why = (e as Error).message || "try again";
      setFlash(why.charAt(0).toUpperCase() + why.slice(1));
      host.sound?.("pop");
      void sync();
      return null;
    } finally {
      busy = false;
    }
  };
  let buyArm: { id: BizId; until: number } | null = null;
  const sharedBuy = (id: BizId): boolean => {
    const def = defOf(id);
    const theirs = others[id];
    if (theirs) {
      const now = Date.now();
      if (theirs.protectedUntil > now) {
        setFlash(`${theirs.ownerName} only just bought it. Buyouts open in ${Math.ceil((theirs.protectedUntil - now) / 3_600_000)}h`);
        return false;
      }
      const t = performance.now();
      if (!buyArm || buyArm.id !== id || buyArm.until < t) {
        buyArm = { id, until: t + 4000 };
        setFlash(`Press again to buy ${theirs.ownerName} out for ${theirs.buyout} ✦`);
        return false;
      }
      buyArm = null;
    }
    setFlash(theirs ? "Making them an offer..." : "Signing the papers...");
    void remote(id, { kind: "buy" }).then((r) => {
      if (!r) return;
      const own = save.shops[id];
      host.sound?.("buy");
      host.say(
        `${def.emoji} ${theirs ? `You bought out ${theirs.ownerName}!` : `You own ${own?.name ?? def.kind}!`}`,
        theirs
          ? `It's yours for ${r.charge} ✦, level, stars and all. ${theirs.ownerName} was paid for it. Nobody can buy you out for 24 hours.`
          : "Everybody in Vibe City sees your name on it now. Keep the stars up, and watch out: after a day, anybody can buy you out for one and a half times what it's worth.",
      );
      setFlash(theirs ? "It's yours now." : "SOLD! It's yours.");
      const row = rowOf(id);
      if (row && !theirs) {
        row.nextAt = 0;
        for (let k = 0; k < QUEUE_MAX; k++) enqueue(row, k < 2);
      }
    });
    return true;
  };
  const sharedSimple = (id: BizId, a: TownAct, done: (r: { pay: number; charge: number; msg: string }, name: string) => void): boolean => {
    const name = save.shops[id]?.name ?? defOf(id).kind;
    void remote(id, a).then((r) => r && done(r, name));
    return true;
  };

  let playerAt = new THREE.Vector3(1e6, 0, 1e6);
  const newsRows = (def: BizDef, own: BizSave["shops"][BizId], now: number) =>
    shopEffects(def, own, now).map((e) => ({ emoji: e.event.emoji, headline: e.event.headline, blurb: e.event.blurb, mult: e.mult, note: e.note, good: e.mult >= 1 }));
  /** The business you are at: a row shop, or a cart. */
  const here = (): { def: BizDef; row: ShopVis | null; i: number } | null => {
    const i = shopAt(playerAt.x, playerAt.z);
    if (i >= 0) return { def: shops[i].def, row: shops[i], i };
    const k = kioskAt(playerAt.x, playerAt.z);
    return k ? { def: k.def, row: null, i: -1 } : null;
  };
  const ui = (): BizUi | null => {
    const h = here();
    if (!h) return null;
    const { def, row, i } = h;
    const own = save.shops[def.id];
    const now = Date.now();
    const lvl = own?.lvl ?? 0;
    const up = own ? upgradeCost(def, lvl) : null;
    const behind = !!row && behindCounter(i, playerAt.x, playerAt.z);
    const front = !!row && row.queue.some((c) => c.st === "wait" && c.slot === 0);
    return {
      id: def.id,
      kind: def.kind,
      emoji: def.emoji,
      owned: !!own,
      name: own?.name ?? others[def.id]?.name ?? def.kind,
      price: marketPrice(def, now),
      level: LEVELS[lvl].name,
      lvl,
      till: own ? Math.floor(till(def, own, now)) : 0,
      tillCap: tillCap(def, lvl),
      fullIn: own ? fullIn(def, own, now) : 0,
      rate: own ? Math.round(rateNow(def, own, now)) : ratePerHour(def, 0),
      queue: row ? row.queue.filter((c) => c.st === "wait").length : 0,
      behind,
      canServe: !!own && behind && front,
      upgrade: up != null ? { verb: LEVELS[lvl + 1].verb, cost: up } : null,
      roomToday: roomToday(save, now),
      balance: Math.floor(host.balance()),
      served: own?.served ?? 0,
      earned: own?.earned ?? 0,
      flash: flashT > 0 ? flash : "",
      kiosk: !row,
      where: WHERE_NAME[def.where as BizWhere],
      stars: own ? Math.round(starsAt(own, now) * 10) / 10 : 3,
      news: newsRows(def, own, now),
      market: marketPrice(def, now),
      trend: Math.round(marketTrend(def, now) * 1000) / 1000,
      value: own ? shopValue(def, own, now) : 0,
      insuredH: own && insuredAt(own, now) ? Math.ceil((own.ins - now) / 3_600_000) : 0,
      insureCost: own && canInsure(own, now) ? insureCost(def) : null,
      confirmSell: !!sellArm && sellArm.id === def.id && sellArm.until > performance.now(),
      shared,
      signedIn: shared ? signedIn : true,
      ownerName: others[def.id]?.ownerName ?? null,
      buyout: others[def.id]?.buyout ?? 0,
      protectedH: others[def.id] && others[def.id]!.protectedUntil > now ? Math.ceil((others[def.id]!.protectedUntil - now) / 3_600_000) : 0,
      confirmBuyout: !!buyArm && buyArm.id === def.id && buyArm.until > performance.now(),
      busy,
      atMax: shared && Object.keys(save.shops).length >= MAX_OWNED,
    };
  };

  const portfolio = (): BizPortfolio => {
    const now = Date.now();
    const sh = shiftOf(now);
    const rows = ALL.filter((d) => save.shops[d.id]).map((d) => {
      const s = save.shops[d.id]!;
      return {
        id: d.id,
        emoji: d.emoji,
        name: s.name,
        kind: d.kind,
        where: WHERE_NAME[d.where as BizWhere],
        stars: Math.round(starsAt(s, now) * 10) / 10,
        till: Math.floor(till(d, s, now)),
        tillCap: tillCap(d, s.lvl),
        rate: Math.round(rateNow(d, s, now)),
        value: shopValue(d, s, now),
        insured: insuredAt(s, now),
        news: shopEffects(d, s, now).map((e) => `${e.event.emoji} ${e.mult === 1 ? e.note || "no effect" : `${e.mult < 1 ? "" : "+"}${Math.round((e.mult - 1) * 100)}%`}${e.note && e.mult !== 1 ? ` (${e.note})` : ""}`),
      };
    });
    const next = shiftNews(sh + 1)[0];
    return {
      rows,
      worth: rows.reduce((a, r) => a + r.value + r.till, 0),
      earned: ALL.reduce((a, d) => a + (save.shops[d.id]?.earned ?? 0), 0),
      sold: save.sold,
      roomToday: roomToday(save, now),
      news: shiftNews(sh).map((e) => ({ emoji: e.emoji, headline: e.headline, blurb: e.blurb, good: e.good })),
      forecast: { emoji: next.emoji, headline: next.headline },
      nextIn: Math.ceil(((sh + 1) * (6 * 3_600_000) - now) / 60_000),
      market: ALL.map((d) => ({ id: d.id, emoji: d.emoji, kind: d.kind, where: WHERE_NAME[d.where as BizWhere], price: marketPrice(d, now), trend: Math.round(marketTrend(d, now) * 1000) / 1000, owned: !!save.shops[d.id], owner: others[d.id]?.ownerName ?? null })),
      shared,
    };
  };

  const act = (p: THREE.Vector3): boolean => {
    const i = shopAt(p.x, p.z);
    const k = i < 0 ? kioskAt(p.x, p.z) : null;
    if (i < 0 && !k) return false;
    const id = i >= 0 ? shops[i].def.id : k!.def.id;
    const own = save.shops[id];
    if (!own) return doBuy(id), true;
    if (busy) return true;
    if (i >= 0 && behindCounter(i, p.x, p.z) && shops[i].queue.some((c) => c.st === "wait" && c.slot === 0)) return doServe(id), true;
    doCollect(id);
    return true;
  };

  // ---- The paper: tell an owner when a new shift's news touches them ----------
  let lastShift = shiftOf(Date.now());
  let lastDay = Math.floor(Date.now() / 86_400_000);
  const headlines = () => {
    const now = Date.now();
    let best: { def: BizDef; mult: number; head: string; blurb: string; name: string } | null = null;
    for (const d of ALL) {
      const own = save.shops[d.id];
      if (!own) continue;
      for (const e of shopEffects(d, own, now)) {
        if (e.mult === 1 && !e.note) continue;
        const weight = Math.abs(Math.log(Math.max(0.05, e.mult))) + (e.note === "insured" ? 0.4 : 0);
        if (!best || weight > Math.abs(Math.log(Math.max(0.05, best.mult)))) {
          const say = e.note === "ON HOLD" ? "ON HOLD this shift: it's under three stars." : e.note === "insured" ? "Your insurance covers it." : e.mult > 1 ? `Selling ${e.mult.toFixed(1)}x this shift.` : e.mult === 0 ? "Nothing sells this shift." : `Down to ${Math.round(e.mult * 100)}% this shift.`;
          best = { def: d, mult: e.mult, head: `${e.event.emoji} ${e.event.headline}`, blurb: say, name: own.name };
        }
      }
    }
    if (best) host.say(`📰 ${best.head}`, `${best.name}: ${best.blurb}`);
  };

  // ---- Frame -----------------------------------------------------------------
  let night = false;
  let clock = 0;
  let pollT = 0;
  const update = (dt: number, player: THREE.Vector3, o: { night: boolean }) => {
    playerAt = player;
    if (flashT > 0) flashT -= dt;
    // The shared city: look again often while near a business, now and then otherwise.
    pollT -= dt;
    if (pollT <= 0) {
      const nearRow = (player.x - BIZ_CENTRE.x) ** 2 + (player.z - BIZ_CENTRE.z) ** 2 < 60 * 60;
      const nearCart = kiosks.some((k) => (player.x - k.site.x) ** 2 + (player.z - k.site.z) ** 2 < 40 * 40);
      pollT = !shared ? 60 : nearRow || nearCart ? 20 : 120;
      void sync();
    }
    // A new shift's paper, and a new day's prices on the boards.
    const nowMs = Date.now();
    const sh = shiftOf(nowMs);
    if (sh !== lastShift) {
      lastShift = sh;
      headlines();
    }
    const day = Math.floor(nowMs / 86_400_000);
    if (day !== lastDay) {
      lastDay = day;
      for (const s of shops) refresh(s);
      for (const k of kiosks) refreshKiosk(k);
    }
    // Carts: lit when open, the vendor shuffles. Only near enough to see.
    for (const k of kiosks) {
      const kx = player.x - k.site.x;
      const kz = player.z - k.site.z;
      if (kx * kx + kz * kz > 120 * 120) continue;
      if (!k.grounded && host.floor) {
        // Settle onto the real floor, read just in front of the cart (not on its own box).
        const fx = k.site.x + Math.sin(k.site.yaw) * 2;
        const fz = k.site.z + Math.cos(k.site.yaw) * 2;
        const h = host.floor(fx, fz, k.site.y + 2.5);
        if (h != null && Number.isFinite(h)) {
          k.grounded = true;
          k.site.y = h;
          k.root.position.y = h;
          k.box.base = h;
        }
      }
      const own = occ(k.def.id);
      k.glow.emissiveIntensity = own ? (o.night ? 2.2 : 0.6) : 0;
      k.sign.mat.emissiveIntensity = own ? (o.night ? 0.6 : 0.1) : 0;
      if (k.vendor?.group.visible) {
        k.vendor.group.position.x = -0.3 + Math.sin(clock * 0.5 + k.site.x) * 0.5;
        k.vendor.walk(clock, 0, false);
      }
    }
    const dx = player.x - BIZ_CENTRE.x;
    const dz = player.z - BIZ_CENTRE.z;
    if (dx * dx + dz * dz > WAKE_R * WAKE_R) return;
    clock += dt;
    if (o.night !== night) night = o.night;
    for (const s of shops) {
      const own = occ(s.def.id);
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
    sell: doSell,
    insure: doInsure,
    rename(id, name) {
      const own = save.shops[id];
      if (!own) return;
      own.name = cleanName(name, own.name);
      persist();
      refreshId(id);
      if (shared) sharedSimple(id, { kind: "rename", name: own.name }, () => setFlash("Renamed"));
    },
    ui,
    portfolio,
    kioskSpots: () => kiosks.map((k) => ({ id: k.def.id, kind: k.def.kind, pos: new THREE.Vector3(k.site.x, k.site.y, k.site.z), yaw: k.site.yaw })),
    owned: () => {
      const now = Date.now();
      return ALL.filter((d) => save.shops[d.id]).map((d) => ({ id: d.id, name: save.shops[d.id]!.name, till: Math.floor(till(d, save.shops[d.id]!, now)) }));
    },
    update,
    sync: () => sync(),
    mode: () => (shared ? "shared" : "device"),
    debug: () => ({ save: JSON.parse(JSON.stringify(save)), queues: shops.map((s) => s.queue.length), customers: pool.filter((c) => c.st !== "idle").length, helpers: shops.map((s) => !!s.helper?.group.visible) }),
    age(hours) {
      for (const d of ALL) {
        const s = save.shops[d.id];
        if (s) {
          s.t -= hours * 3_600_000;
          s.seen -= hours * 3_600_000;
        }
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
      for (const k of kiosks) refreshKiosk(k);
    },
    dispose() {
      for (const c of pool) {
        c.w.dispose();
        c.pet?.dispose();
      }
      for (const s of shops) s.helper?.dispose();
      for (const k of kiosks) k.vendor?.dispose();
      for (const t of trash) t.dispose();
      group.removeFromParent();
    },
  };
}
