/**
 * The Great Un-Filing: a heist in Vibe City, set after Vibe Life Season One.
 *
 * At the end of the season the Bureau became the Building Department, and
 * the Grand Inspector signed everything he confiscated back to the colony.
 * The paperwork is still going through. Releasing anything from the old
 * Vault of Confiscated Things takes Form 27-B/Fun, the Department's only
 * APPROVED stamp, and the vault password, and the clerks (penguins, very
 * loyal to the process, have not read the memo) estimate nine to twelve
 * business centuries. Vibey would rather not wait. "We are not stealing. We
 * are un-filing."
 *
 * The building stands on cell (5,3), north of the Vibe Arcade, with its door
 * on the parade street. Nobody ever approved a roof, so it has none, which is
 * also why the camera can see in and how you leave.
 *
 *   1. Vibey, on the forecourt, hands you the Inspector look (a bowler and a
 *      big fake moustache). Penguin clerks salute the Inspector. Inspectors
 *      never run, though, and never fly indoors.
 *   2. The desk clerk at the gate asks who you are. Pick a good answer.
 *   3. In the records room three clerks patrol the aisles with their vision on
 *      the floor. Find Form 27-B/Fun (lobby rack), the APPROVED stamp (break
 *      the glass, east wall) and the password (on the Inspector's desk).
 *      Getting stamped DENIED sends you back to the lobby to take a number;
 *      you keep what you found.
 *   4. The vault hall is strung with red tape that bobs up and down. Walk
 *      under it when it is high, jump it when it is low. Tangled, you start
 *      the hall again.
 *   5. Password, stamp, open. Un-file everything: a cloud of confiscated
 *      drawings, kites, jokes and dance moves goes up out of the roofless
 *      vault, the alarm goes off, and the front door shutters. Grab Pug's
 *      kite, run it through a lot of belly-sliding penguins to the
 *      Inspector's desk fan in the lobby, and ride the gust out over the city
 *      to Vibey.
 *
 * Like every quest, it never touches physics: the walls are `HEIST_BOXES`
 * (held live, so the gate, the shutter and the vault door open by moving
 * their box out of the way) and the kite ride holds the player with `lock`.
 * No real lights: every glow is an additive quad.
 */
import * as THREE from "three";
import { createVibeyNpc } from "@/components/city/vibeyNpc";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { blankPose, createFlock, type PenguinPose } from "@/city/snow/penguins";
import { earnQuestHat, wornQuestHat } from "./hats";
import { dist2, load, save, today, wrap, type Dialog, type Prompt, type QuestCtx, type QuestHost, type QuestStep } from "./common";

/** Cell (5,3) of the 9x9 district: world (40, -40). */
export const HEIST_AT: [number, number] = [40, -40];
export const HEIST_RESERVE = { gx: 5, gz: 3, ground: "pave" as const, trees: false };

const CX = 40;
const X0 = 29;
const X1 = 51;
/** Front wall (the door, on the parade street) and back wall. */
const ZF = -31;
const ZB = -52;
const T = 0.4;
const OUTER_H = 6;
const INNER_H = 3.2;
/** Partitions: lobby | records | red tape hall | vault. */
const Z_GATE = -35.5;
const Z_HALL = -43;
const Z_VAULT = -47.5;
const ROWS = [-38.2, -40.6];
const ROW_SEGS: Array<[number, number]> = [
  [31, 38.5],
  [41.5, 49],
];
const BEAMS = [-44.1, -45.25, -46.4];

const VIBEY = new THREE.Vector3(34.5, 0, -28.4);
const FORM = new THREE.Vector3(50.0, 0, -33.2);
const STAMP = new THREE.Vector3(50.0, 0, -39.4);
const NOTE = new THREE.Vector3(30.4, 0, -41.9);
const TICKETS = new THREE.Vector3(36.6, 0, -31.8);
const FAN = new THREE.Vector3(30.4, 0, -33.2);
const DESK_CLERK = new THREE.Vector3(42.2, 0, -34.9);
const VAULT_DOOR = new THREE.Vector3(CX, 0, Z_VAULT + 0.9);
const VAULT_MID = new THREE.Vector3(CX, 0, -49.8);
const KITE = new THREE.Vector3(CX + 3.5, 0, -51.2);
/** Where a DENIED stamp sends you: the lobby queue. */
const QUEUE = new THREE.Vector3(CX - 2, 0, -32.6);
const HALL_START = new THREE.Vector3(CX, 0, Z_HALL + 0.9);
const VAULT_RESPAWN = new THREE.Vector3(CX, 0, -49.6);

/** For /city?spawn=heist and "take me there": the forecourt, facing the door. */
export const HEIST_SPAWN = new THREE.Vector3(CX - 1, 0.2, -26.8);
export const HEIST_SPAWN_YAW = 0;

const SEE = 6.5;
const SEE_HALF = 0.62;
const SAVE_KEY = "city.quest.heist";
const PAY_FIRST = 200;
const PAY_AGAIN = 60;
const HAT = "inspector";

/** The kite ride: off the desk fan, up out of the roofless lobby, a lap over the plaza, down to Vibey. */
const FLIGHT = new THREE.CatmullRomCurve3([
  new THREE.Vector3(31.4, 0.2, -33.2),
  new THREE.Vector3(33, 7, -34),
  new THREE.Vector3(38, 20, -38),
  new THREE.Vector3(26, 30, -30),
  new THREE.Vector3(6, 27, -12),
  new THREE.Vector3(2, 22, 8),
  new THREE.Vector3(14, 15, 6),
  new THREE.Vector3(28, 8, -8),
  new THREE.Vector3(34, 2.4, -19),
  new THREE.Vector3(35.6, 0.2, -25.6),
]);
const FLIGHT_SPEED = 9;

/** Walls and fixed furniture as [minX, minZ, maxX, maxZ, height]. */
const SOLID: Array<[number, number, number, number, number]> = [
  // Outside walls; the front has the door.
  [X0, ZF - T / 2, CX - 1.5, ZF + T / 2, OUTER_H],
  [CX + 1.5, ZF - T / 2, X1, ZF + T / 2, OUTER_H],
  [X0, ZB - T / 2, X1, ZB + T / 2, OUTER_H],
  [X0 - T / 2, ZB, X0 + T / 2, ZF, OUTER_H],
  [X1 - T / 2, ZB, X1 + T / 2, ZF, OUTER_H],
  // Lobby | records, with the gate.
  [X0, Z_GATE - T / 2, CX - 1.3, Z_GATE + T / 2, INNER_H],
  [CX + 1.3, Z_GATE - T / 2, X1, Z_GATE + T / 2, INNER_H],
  // Records | hall.
  [X0, Z_HALL - T / 2, CX - 1.3, Z_HALL + T / 2, INNER_H],
  [CX + 1.3, Z_HALL - T / 2, X1, Z_HALL + T / 2, INNER_H],
  // Hall | vault: thick steel.
  [X0, Z_VAULT - 0.4, CX - 1.6, Z_VAULT + 0.4, 4.2],
  [CX + 1.6, Z_VAULT - 0.4, X1, Z_VAULT + 0.4, 4.2],
  // Filing cabinets.
  ...ROWS.flatMap((z) => ROW_SEGS.map(([a, b]) => [a, z - 0.4, b, z + 0.4, 2.2] as [number, number, number, number, number])),
  // The Inspector's desk, the stamp case, the form rack, the ticket machine and the fan.
  [X0 + 0.2, -42.6, X0 + 1.2, -41.2, 0.8],
  [X1 - 0.8, -39.9, X1 - 0.2, -38.9, 1.5],
  [X1 - 0.8, -33.8, X1 - 0.2, -32.6, 1.6],
  [TICKETS.x - 0.3, TICKETS.z - 0.25, TICKETS.x + 0.3, TICKETS.z + 0.25, 1.4],
  [X0 + 0.2, -33.8, X0 + 1.2, -32.6, 1.3],
];
const box = ([minX, minZ, maxX, maxZ, height]: [number, number, number, number, number]): WorldBox => ({ minX, minZ, maxX, maxZ, base: 0, height });

/** Out of the way: a box with its base this high blocks nothing. */
const OPEN = 999;
const GATE_BOX: WorldBox = { minX: CX - 1.3, maxX: CX + 1.3, minZ: Z_GATE - 0.2, maxZ: Z_GATE + 0.2, base: 0, height: 1.1 };
const SHUTTER_BOX: WorldBox = { minX: CX - 1.5, maxX: CX + 1.5, minZ: ZF - 0.2, maxZ: ZF + 0.2, base: OPEN, height: OUTER_H };
const VAULT_BOX: WorldBox = { minX: CX - 1.6, maxX: CX + 1.6, minZ: Z_VAULT - 0.4, maxZ: Z_VAULT + 0.4, base: 0, height: 4.2 };

/** Every collider the building has, held live by the city. */
export const HEIST_BOXES: WorldBox[] = [...SOLID.map(box), GATE_BOX, SHUTTER_BOX, VAULT_BOX];
/** The cabinets: what a clerk cannot see through. */
const BLOCKERS = SOLID.slice(11, 15);

/** Inside the building's walls (for the camera, which must stay inside them). */
export function heistIndoors(p: THREE.Vector3): boolean {
  return p.x > X0 && p.x < X1 && p.z > ZB && p.z < ZF && p.y < OUTER_H;
}

/** Which room a point is in. */
type Room = "lobby" | "records" | "hall" | "vault";
const roomOf = (z: number): Room => (z > Z_GATE ? "lobby" : z > Z_HALL ? "records" : z > Z_VAULT ? "hall" : "vault");
/** Aisles of the records room (0..2), split by the cabinet rows. */
const aisleOf = (z: number) => (z > ROWS[0] ? 0 : z > ROWS[1] ? 1 : 2);
const AISLE_Z = [-36.7, -39.4, -41.9];

type Phase = "idle" | "job" | "escape" | "flight" | "done";

interface Clerk {
  pose: PenguinPose;
  props: THREE.Group;
  home: THREE.Vector3;
  /** Patrol: walk between these, along an aisle. */
  route: Array<[number, number]> | null;
  leg: number;
  cone: THREE.Mesh | null;
  saluted: number;
}

/** A canvas label on a plane, w by h metres. */
function label(K: <T extends { dispose(): void }>(x: T) => T, w: number, h: number, draw: (x: CanvasRenderingContext2D, W: number, H: number) => void, px = 160) {
  const c = document.createElement("canvas");
  c.width = Math.round(w * px);
  c.height = Math.round(h * px);
  const x = c.getContext("2d")!;
  draw(x, c.width, c.height);
  const tex = K(new THREE.CanvasTexture(c));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mesh = new THREE.Mesh(K(new THREE.PlaneGeometry(w, h)), K(new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide })));
  return mesh;
}

/** Centre one or more lines of text in a box. */
function lines(x: CanvasRenderingContext2D, W: number, H: number, rows: Array<{ text: string; size: number; color: string; font?: string; weight?: number }>) {
  x.textAlign = "center";
  x.textBaseline = "middle";
  const total = rows.reduce((t, r) => t + r.size * 1.2, 0);
  let y = H / 2 - total / 2;
  for (const r of rows) {
    y += (r.size * 1.2) / 2;
    x.font = `${r.weight ?? 800} ${r.size}px ${r.font ?? "system-ui, sans-serif"}`;
    x.fillStyle = r.color;
    let s = r.size;
    while (x.measureText(r.text).width > W * 0.92 && s > 8) {
      s -= 2;
      x.font = `${r.weight ?? 800} ${s}px ${r.font ?? "system-ui, sans-serif"}`;
    }
    x.fillText(r.text, W / 2, y);
    y += (r.size * 1.2) / 2;
  }
}

/** True if the segment a to b crosses any blocker (cabinets) on the floor plan. */
function blocked(ax: number, az: number, bx: number, bz: number) {
  for (const [x0, z0, x1, z1] of BLOCKERS) {
    // Slab test.
    let t0 = 0;
    let t1 = 1;
    const dx = bx - ax;
    const dz = bz - az;
    const clip = (p: number, q: number) => {
      if (Math.abs(p) < 1e-9) return q >= 0;
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
      return true;
    };
    if (clip(-dx, ax - x0) && clip(dx, x1 - ax) && clip(-dz, az - z0) && clip(dz, z1 - az) && t0 <= t1) return true;
  }
  return false;
}

/** The confiscated things in the vault, as their labels read. */
const CRATES: Array<{ x: number; z: number; what: string; why: string; color: string }> = [
  { x: 31.6, z: -49.6, what: "1 LAMP", why: "TOO GLOWY", color: "#ffd34d" },
  { x: 31.6, z: -51.2, what: "1 SANDCASTLE", why: "UNPERMITTED TURRETS", color: "#f4c27a" },
  { x: 34.2, z: -51.2, what: "4,000 CRAYONS", why: "EVERY COLOUR BUT GREY", color: "#ff6fd0" },
  { x: 46.6, z: -51.2, what: "1 JOKE", why: "TOO FUNNY", color: "#7ef0c4" },
  { x: 49.0, z: -51.2, what: "SOMEBODY'S DANCE MOVES", why: "UNSAFE AT ANY SPEED", color: "#8fb8ff" },
  { x: 49.0, z: -49.6, what: "1 CARDBOARD ROCKET", why: "TOO HIGH", color: "#ff9a3c" },
];

const DOODLES = 160;
const DOODLE_COLORS = [0xff4d6d, 0xffd34d, 0x2dd4a8, 0x8fb8ff, 0xff9a3c, 0xb36bff, 0x7ef0c4, 0xffffff];

export interface HeistQuest {
  group: THREE.Group;
  at: THREE.Vector3;
  update(ctx: QuestCtx): QuestStep | null;
  prompt(ctx: QuestCtx): Prompt | null;
  dialog(): Dialog | null;
  choose(id: string): void;
  closeDialog(): void;
  tracker(ctx: QuestCtx): { emoji: string; text: string; sub?: string; target?: THREE.Vector3 } | null;
  /** On the kite: not walking, not swimming. */
  aboard(): boolean;
  log(): { title: string; status: string };
  dev(op?: string, arg?: number): unknown;
  dispose(): void;
}

export function buildHeist(host: QuestHost, opts: { lowDetail?: boolean } = {}): HeistQuest {
  const group = new THREE.Group();
  group.name = "quest.heist";
  const trash: Array<{ dispose(): void }> = [];
  const K = <T extends { dispose(): void }>(x: T) => (trash.push(x), x);
  const rec = load(SAVE_KEY, { day: "", today: 0, total: 0 });
  // A remount of the page reuses these module-level boxes; start them shut.
  GATE_BOX.base = 0;
  SHUTTER_BOX.base = OPEN;
  VAULT_BOX.base = 0;

  // ---- The building --------------------------------------------------------------
  const concrete = K(new THREE.MeshStandardMaterial({ color: 0xa7abb2, roughness: 0.92 }));
  const inner = K(new THREE.MeshStandardMaterial({ color: 0xd9d4c3, roughness: 0.9 }));
  const steel = K(new THREE.MeshStandardMaterial({ color: 0x8a919b, metalness: 0.65, roughness: 0.35 }));
  const cabinet = K(new THREE.MeshStandardMaterial({ color: 0x7d8a7a, metalness: 0.35, roughness: 0.55 }));
  const wood = K(new THREE.MeshStandardMaterial({ color: 0x6b4428, roughness: 0.75 }));
  const brass = K(new THREE.MeshStandardMaterial({ color: 0xd8b25a, metalness: 0.7, roughness: 0.3 }));
  const dark = K(new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.6 }));
  for (const m of [concrete, inner, steel, cabinet, wood, brass, dark]) m.userData.noSnow = true;
  const unit = K(new THREE.BoxGeometry(1, 1, 1));
  const block = (mat: THREE.Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
    const m = new THREE.Mesh(unit, mat);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    m.scale.set(x1 - x0, y1 - y0, z1 - z0);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };
  SOLID.slice(0, 11).forEach(([x0, z0, x1, z1, h], i) => block(i < 5 ? concrete : i >= 9 ? steel : inner, x0, 0, z0, x1, h, z1));
  // A cornice on the outside walls, so it reads as a civic building.
  block(concrete, X0 - 0.5, OUTER_H, ZF - 0.5, X1 + 0.5, OUTER_H + 0.35, ZF + 0.5);
  block(concrete, X0 - 0.5, OUTER_H, ZB - 0.5, X1 + 0.5, OUTER_H + 0.35, ZB + 0.5);
  block(concrete, X0 - 0.5, OUTER_H, ZB, X0 + 0.5, OUTER_H + 0.35, ZF);
  block(concrete, X1 - 0.5, OUTER_H, ZB, X1 + 0.5, OUTER_H + 0.35, ZF);
  // Over the door: a lintel and four stubby columns.
  block(concrete, CX - 2.2, 3.4, ZF + 0.2, CX + 2.2, OUTER_H, ZF + 0.6);
  for (const x of [CX - 6, CX - 3, CX + 3, CX + 6]) {
    const col = new THREE.Mesh(K(new THREE.CylinderGeometry(0.32, 0.36, 5.6, 14)), concrete);
    col.position.set(x, 2.8, ZF + 0.75);
    col.castShadow = true;
    group.add(col);
  }
  // Steps up to the door.
  block(concrete, CX - 4, 0, ZF + 0.2, CX + 4, 0.12, ZF + 2.4);
  // The floor: lino squares.
  {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const x = c.getContext("2d")!;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      x.fillStyle = (i + j) % 2 ? "#cfc8b4" : "#e8e2d0";
      x.fillRect(i * 32, j * 32, 32, 32);
    }
    const tex = K(new THREE.CanvasTexture(c));
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set((X1 - X0) / 2.4, (ZF - ZB) / 2.4);
    tex.colorSpace = THREE.SRGBColorSpace;
    const floor = new THREE.Mesh(K(new THREE.PlaneGeometry(X1 - X0, ZF - ZB)), K(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 })));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(CX, 0.025, (ZF + ZB) / 2);
    floor.receiveShadow = true;
    group.add(floor);
  }
  // Filing cabinets: drawers drawn on.
  {
    const drawers = label(K, 1, 1, (x, W, H) => {
      x.fillStyle = "#7d8a7a";
      x.fillRect(0, 0, W, H);
      for (let r = 0; r < 4; r++) {
        x.strokeStyle = "#56604f";
        x.lineWidth = 4;
        x.strokeRect(8, 8 + (r * (H - 16)) / 4, W - 16, (H - 16) / 4 - 6);
        x.fillStyle = "#d8b25a";
        x.fillRect(W / 2 - 14, 8 + (r * (H - 16)) / 4 + (H - 16) / 8 - 8, 28, 8);
        x.fillStyle = "#f4f1e4";
        x.fillRect(W / 2 - 22, 8 + (r * (H - 16)) / 4 + 10, 44, 14);
      }
    }, 128);
    const geo = drawers.geometry;
    const mat = drawers.material as THREE.MeshBasicMaterial;
    const fronts: THREE.Matrix4[] = [];
    for (const z of ROWS) for (const [a, b] of ROW_SEGS) {
      block(cabinet, a, 0, z - 0.4, b, 2.2, z + 0.4);
      for (let x = a + 0.5; x < b; x += 1) {
        for (const s of [-1, 1]) fronts.push(new THREE.Matrix4().compose(new THREE.Vector3(x, 1.1, z + s * 0.41), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, s > 0 ? 0 : Math.PI, 0)), new THREE.Vector3(0.96, 2.1, 1)));
      }
    }
    const inst = new THREE.InstancedMesh(geo, mat, fronts.length);
    fronts.forEach((m, i) => inst.setMatrixAt(i, m));
    group.add(inst);
  }

  // ---- Signs ---------------------------------------------------------------------
  const sign = label(K, 9, 1.6, (x, W, H) => {
    x.fillStyle = "#e9e4d6";
    x.fillRect(0, 0, W, H);
    x.strokeStyle = "#3a3f47";
    x.lineWidth = 10;
    x.strokeRect(6, 6, W - 12, H - 12);
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.font = "700 120px Georgia, serif";
    x.fillStyle = "#3a3f47";
    x.fillText("BUREAU OF PERMITS", W / 2, H * 0.38);
    // "BUREAU" crossed out in crayon, and the new name scrawled under it.
    x.strokeStyle = "#ff3b6b";
    x.lineWidth = 16;
    x.lineCap = "round";
    const bw = x.measureText("BUREAU").width;
    const fw = x.measureText("BUREAU OF PERMITS").width;
    const l = W / 2 - fw / 2;
    x.beginPath();
    x.moveTo(l - 6, H * 0.36);
    x.quadraticCurveTo(l + bw / 2, H * 0.3, l + bw + 8, H * 0.42);
    x.stroke();
    x.font = "900 96px 'Comic Sans MS', 'Chalkboard SE', cursive";
    x.fillStyle = "#1f8f6a";
    x.save();
    x.translate(W / 2, H * 0.76);
    x.rotate(-0.025);
    x.fillText("BUILDING DEPARTMENT!", 0, 0);
    x.restore();
  });
  sign.position.set(CX, 4.6, ZF + 0.62);
  group.add(sign);
  const roof = label(K, 2.2, 1.5, (x, W, H) => {
    x.fillStyle = "#fff7d6";
    x.fillRect(0, 0, W, H);
    x.strokeStyle = "#d39b1c";
    x.lineWidth = 12;
    x.strokeRect(6, 6, W - 12, H - 12);
    lines(x, W, H, [
      { text: "NOTICE", size: 64, color: "#b3122a", weight: 900 },
      { text: "ROOF:", size: 50, color: "#222" },
      { text: "PERMIT PENDING", size: 46, color: "#222" },
      { text: "since 1987", size: 30, color: "#666", weight: 600 },
    ]);
  });
  roof.position.set(CX + 4.6, 1.15, ZF + 3.2);
  roof.rotation.y = -0.25;
  group.add(roof);
  {
    // Its sandwich-board legs.
    const leg = K(new THREE.BoxGeometry(0.06, 1.9, 0.06));
    for (const s of [-1, 1]) {
      const m = new THREE.Mesh(leg, wood);
      m.position.set(CX + 4.6 + s * 1.0 * Math.cos(0.25), 0.95, ZF + 3.2 + s * 1.0 * Math.sin(0.25) - 0.1);
      group.add(m);
    }
  }
  const nowServing = label(K, 2.4, 0.8, (x, W, H) => {
    x.fillStyle = "#101418";
    x.fillRect(0, 0, W, H);
    lines(x, W, H, [
      { text: "NOW SERVING", size: 34, color: "#ff5a5a" },
      { text: "No. 3", size: 60, color: "#ff3030", font: "ui-monospace, monospace", weight: 900 },
    ]);
  });
  nowServing.position.set(CX - 4, 2.6, Z_GATE + 0.22);
  group.add(nowServing);
  const take = label(K, 0.8, 0.5, (x, W, H) => {
    x.fillStyle = "#c81e3a";
    x.fillRect(0, 0, W, H);
    lines(x, W, H, [{ text: "TAKE A", size: 26, color: "#fff" }, { text: "NUMBER", size: 26, color: "#fff" }]);
  });
  take.position.set(TICKETS.x, 1.7, TICKETS.z + 0.27);
  group.add(take);
  block(dark, TICKETS.x - 0.3, 0, TICKETS.z - 0.25, TICKETS.x + 0.3, 1.4, TICKETS.z + 0.25);
  const gateSign = label(K, 3.2, 0.6, (x, W, H) => {
    x.fillStyle = "#3a3f47";
    x.fillRect(0, 0, W, H);
    lines(x, W, H, [{ text: "RECORDS · STAFF AND INSPECTORS ONLY", size: 34, color: "#f4f1e4" }]);
  });
  gateSign.position.set(CX, 2.7, Z_GATE + 0.22);
  group.add(gateSign);
  const hallSign = label(K, 3, 0.6, (x, W, H) => {
    x.fillStyle = "#b3122a";
    x.fillRect(0, 0, W, H);
    lines(x, W, H, [{ text: "VAULT OF CONFISCATED THINGS", size: 34, color: "#fff" }]);
  });
  hallSign.position.set(CX, 2.7, Z_HALL + 0.22);
  group.add(hallSign);
  // Employee of the month, over the Inspector's desk.
  const portrait = label(K, 1.6, 2, (x, W, H) => {
    x.fillStyle = "#c9a54a";
    x.fillRect(0, 0, W, H);
    x.fillStyle = "#1b2430";
    x.fillRect(16, 16, W - 32, H - 120);
    // A big grey penguin, unamused.
    x.fillStyle = "#8b93a1";
    x.beginPath();
    x.ellipse(W / 2, H * 0.48, W * 0.26, H * 0.3, 0, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = "#f7f7f2";
    x.beginPath();
    x.ellipse(W / 2, H * 0.53, W * 0.17, H * 0.21, 0, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = "#ff9a1f";
    x.beginPath();
    x.moveTo(W / 2 - 14, H * 0.3);
    x.lineTo(W / 2 + 14, H * 0.3);
    x.lineTo(W / 2, H * 0.35);
    x.fill();
    x.fillStyle = "#0b0d10";
    x.fillRect(W / 2 - 40, H * 0.25, 22, 6);
    x.fillRect(W / 2 + 18, H * 0.25, 22, 6);
    x.fillStyle = "#1b2430";
    lines(x, W, 120, []);
    x.textAlign = "center";
    x.font = "900 26px Georgia, serif";
    x.fillText("EMPLOYEE OF THE MONTH", W / 2, H - 82);
    x.font = "700 20px Georgia, serif";
    x.fillText("The Grand Inspector", W / 2, H - 54);
    x.font = "italic 600 16px Georgia, serif";
    x.fillText("(every month since records began)", W / 2, H - 28);
  }, 160);
  portrait.position.set(X0 + 0.22, 2.0, -41.9);
  portrait.rotation.y = Math.PI / 2;
  group.add(portrait);
  // The desk and its in-tray.
  block(wood, X0 + 0.2, 0, -42.6, X0 + 1.2, 0.8, -41.2);
  block(K(new THREE.MeshStandardMaterial({ color: 0xf4f1e4, roughness: 0.9 })), X0 + 0.35, 0.8, -42.4, X0 + 0.95, 1.05, -42.0);
  const note = label(K, 0.22, 0.22, (x, W, H) => {
    x.fillStyle = "#ffe86b";
    x.fillRect(0, 0, W, H);
    x.fillStyle = "#333";
    x.font = "700 7px system-ui";
    x.textAlign = "center";
    x.fillText("VAULT:", W / 2, H * 0.4);
    x.fillText("ilovestamps", W / 2, H * 0.62);
  }, 160);
  note.rotation.x = -Math.PI / 2;
  note.position.set(NOTE.x, 0.815, NOTE.z + 0.15);
  group.add(note);
  const noteGlow = glowRing(0xffe86b, 0.45);
  noteGlow.position.set(NOTE.x + 0.6, 0.04, NOTE.z);
  group.add(noteGlow);
  // The break-glass case: the APPROVED stamp, the only one there is.
  block(wood, X1 - 0.8, 0, -39.9, X1 - 0.2, 1.0, -38.9);
  const glass = new THREE.Mesh(unit, K(new THREE.MeshStandardMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.35, roughness: 0.05 })));
  glass.position.set(X1 - 0.5, 1.25, -39.4);
  glass.scale.set(0.6, 0.5, 1.0);
  group.add(glass);
  const stamp = new THREE.Group();
  {
    const handle = new THREE.Mesh(K(new THREE.SphereGeometry(0.07, 12, 8)), K(new THREE.MeshStandardMaterial({ color: 0x2dd4a8, roughness: 0.4 })));
    handle.position.y = 0.2;
    const neck = new THREE.Mesh(K(new THREE.CylinderGeometry(0.025, 0.03, 0.14, 8)), wood);
    neck.position.y = 0.12;
    const base = new THREE.Mesh(K(new THREE.BoxGeometry(0.18, 0.05, 0.12)), K(new THREE.MeshStandardMaterial({ color: 0x1f8f6a, roughness: 0.5 })));
    base.position.y = 0.03;
    stamp.add(handle, neck, base);
  }
  stamp.position.set(X1 - 0.5, 1.02, -39.4);
  group.add(stamp);
  const caseSign = label(K, 0.6, 0.3, (x, W, H) => {
    x.fillStyle = "#b3122a";
    x.fillRect(0, 0, W, H);
    lines(x, W, H, [{ text: "IN CASE OF FUN", size: 13, color: "#fff" }, { text: "BREAK GLASS", size: 13, color: "#fff" }]);
  }, 160);
  caseSign.position.set(X1 - 0.82, 1.25, -39.4);
  caseSign.rotation.y = -Math.PI / 2;
  group.add(caseSign);
  const stampGlow = glowRing(0x2dd4a8, 0.55);
  stampGlow.position.set(STAMP.x - 0.4, 0.04, STAMP.z);
  group.add(stampGlow);
  // The form rack.
  block(wood, X1 - 0.8, 0, -33.8, X1 - 0.2, 1.6, -32.6);
  const forms = label(K, 1.1, 1.4, (x, W, H) => {
    x.fillStyle = "#f4f1e4";
    x.fillRect(0, 0, W, H);
    x.fillStyle = "#3a3f47";
    x.textAlign = "center";
    x.font = "900 22px system-ui";
    x.fillText("FORMS", W / 2, 26);
    const names = ["12-C  Untangling", "88  Smiling (indoors)", "4-A  Whistling", "27-B/Fun  Release of", "      Confiscated Things", "9(b)  Flying indoors", "1  Requesting a form"];
    x.font = "600 13px system-ui";
    x.textAlign = "left";
    names.forEach((n, i) => x.fillText(n, 12, 58 + i * 26));
  }, 160);
  forms.position.set(X1 - 0.82, 1.0, -33.2);
  forms.rotation.y = -Math.PI / 2;
  group.add(forms);
  const formGlow = glowRing(0xffffff, 0.55);
  formGlow.position.set(FORM.x - 0.4, 0.04, FORM.z);
  group.add(formGlow);
  // The Inspector's desk fan, set to GALE.
  const fanBlades = new THREE.Group();
  {
    block(dark, X0 + 0.2, 0, -33.8, X0 + 1.2, 1.3, -32.6);
    const cage = new THREE.Mesh(K(new THREE.TorusGeometry(0.75, 0.04, 8, 32)), steel);
    cage.position.set(X0 + 1.3, 2.0, FAN.z);
    cage.rotation.y = Math.PI / 2;
    group.add(cage);
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(K(new THREE.BoxGeometry(0.06, 1.3, 0.28)), K(new THREE.MeshStandardMaterial({ color: 0xcfd6de, metalness: 0.4, roughness: 0.4 })));
      b.rotation.x = (i * Math.PI) / 2;
      fanBlades.add(b);
    }
    fanBlades.position.set(X0 + 1.32, 2.0, FAN.z);
    group.add(fanBlades);
    const tag = label(K, 0.9, 0.3, (x, W, H) => {
      x.fillStyle = "#101418";
      x.fillRect(0, 0, W, H);
      lines(x, W, H, [{ text: "SETTING: GALE", size: 26, color: "#7ef0c4" }]);
    }, 160);
    tag.position.set(X0 + 1.23, 0.9, FAN.z);
    tag.rotation.y = Math.PI / 2;
    group.add(tag);
  }

  // ---- The red tape --------------------------------------------------------------
  const tapeTex = (() => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 32;
    const x = c.getContext("2d")!;
    x.fillStyle = "#ff1f3d";
    x.fillRect(0, 0, 512, 32);
    x.fillStyle = "#ffe4e8";
    x.font = "900 22px system-ui";
    x.textBaseline = "middle";
    x.fillText("RED TAPE · DO NOT CROSS · RED TAPE · ", 4, 17);
    const t = K(new THREE.CanvasTexture(c));
    t.wrapS = THREE.RepeatWrapping;
    t.repeat.set(4, 1);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const tapeMat = K(new THREE.MeshBasicMaterial({ map: tapeTex, side: THREE.DoubleSide, toneMapped: false }));
  const tapeGlowMat = K(new THREE.MeshBasicMaterial({ color: 0xff2040, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  const beams = BEAMS.map((z, i) => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(K(new THREE.PlaneGeometry(X1 - X0 - 0.4, 0.16)), tapeMat);
    const halo = new THREE.Mesh(K(new THREE.PlaneGeometry(X1 - X0 - 0.4, 0.5)), tapeGlowMat);
    g.add(m, halo);
    g.position.set(CX, 1, z);
    group.add(g);
    return { g, z, phase: i * 2.1, y: 1 };
  });
  const tapeY = (b: (typeof beams)[number], t: number) => 1.45 + 1.25 * Math.sin(t * 2.05 + b.phase);

  // ---- The vault -------------------------------------------------------------------
  const door = new THREE.Group();
  {
    const disc = new THREE.Mesh(K(new THREE.CylinderGeometry(1.6, 1.6, 0.5, 40)), steel);
    disc.rotation.x = Math.PI / 2;
    disc.position.x = 1.6;
    const wheel = new THREE.Mesh(K(new THREE.TorusGeometry(0.5, 0.06, 8, 24)), brass);
    wheel.position.set(1.6, 0, 0.3);
    for (let i = 0; i < 3; i++) {
      const spoke = new THREE.Mesh(K(new THREE.BoxGeometry(1.0, 0.06, 0.06)), brass);
      spoke.position.set(1.6, 0, 0.3);
      spoke.rotation.z = (i * Math.PI) / 3;
      door.add(spoke);
    }
    const plate = label(K, 1.6, 0.36, (x, W, H) => {
      x.fillStyle = "#d8b25a";
      x.fillRect(0, 0, W, H);
      lines(x, W, H, [{ text: "VAULT No. 1 · KEEP OUT · KEEP IN", size: 22, color: "#3a2a10" }]);
    }, 160);
    plate.position.set(1.6, 1.15, 0.27);
    door.add(disc, wheel, plate);
  }
  door.position.set(CX - 1.6, 1.7, Z_VAULT + 0.2);
  group.add(door);
  for (const c of CRATES) {
    const crate = block(wood, c.x - 0.8, 0, c.z - 0.6, c.x + 0.8, 1.2, c.z + 0.6);
    void crate;
    const tag = label(K, 1.5, 0.9, (x, W, H) => {
      x.fillStyle = "#e9dcb8";
      x.fillRect(0, 0, W, H);
      lines(x, W, H, [
        { text: "CONFISCATED", size: 22, color: "#3a3f47", weight: 900 },
        { text: c.what, size: 26, color: c.color === "#ffffff" ? "#222" : "#222" },
        { text: `REASON: ${c.why}`, size: 16, color: "#444", weight: 700 },
      ]);
      // The stamp.
      x.save();
      x.translate(W * 0.68, H * 0.7);
      x.rotate(-0.25);
      x.strokeStyle = "#c81e3a";
      x.lineWidth = 5;
      x.strokeRect(-62, -20, 124, 40);
      x.fillStyle = "#c81e3a";
      x.font = "900 28px system-ui";
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.fillText("DENIED", 0, 2);
      x.restore();
    }, 160);
    tag.position.set(c.x, 0.65, c.z + 0.62);
    group.add(tag);
  }
  // Pug's kite, leaning on the back wall.
  const kite = buildKite(K);
  const kiteRest = new THREE.Vector3(KITE.x, 1.4, KITE.z);
  kite.position.copy(kiteRest);
  kite.rotation.set(-0.2, 0, 0.15);
  group.add(kite);

  // ---- Vibey on the forecourt -------------------------------------------------------
  const vibey = new THREE.Group();
  vibey.position.copy(VIBEY);
  group.add(vibey);
  const vibeyRing = glowRing(0x2dd4a8, 1.1);
  vibeyRing.position.set(VIBEY.x, 0.04, VIBEY.z);
  group.add(vibeyRing);
  // The same Vibey that drifts round the plaza (public/models/vibey.glb), parked here.
  const vibeyNpc = createVibeyNpc();
  vibey.add(vibeyNpc.group);
  // Its own glow ring is the plaza's; ours is above.
  vibeyNpc.group.children[0].visible = false;
  trash.push({ dispose: () => vibeyNpc.group.removeFromParent() });

  // ---- Penguin clerks ---------------------------------------------------------------
  const flock = createFlock(8);
  group.add(flock.group);
  const visorMat = K(new THREE.MeshStandardMaterial({ color: 0x2bbf6a, transparent: true, opacity: 0.8, roughness: 0.3 }));
  const visorGeo = K(new THREE.CylinderGeometry(0.2, 0.22, 0.05, 16, 1, true));
  const brimGeo = K(new THREE.CylinderGeometry(0.2, 0.2, 0.012, 16, 1, false, -Math.PI / 2, Math.PI));
  const stampGeo = K(new THREE.BoxGeometry(0.12, 0.05, 0.09));
  const stampHandleGeo = K(new THREE.CylinderGeometry(0.02, 0.025, 0.12, 6));
  const redInk = K(new THREE.MeshStandardMaterial({ color: 0xc81e3a, roughness: 0.5 }));
  const coneGeo = K(new THREE.CircleGeometry(SEE, 20, -SEE_HALF, SEE_HALF * 2).rotateX(-Math.PI / 2).rotateY(Math.PI / 2));
  const clerks: Clerk[] = [];
  const makeClerk = (home: THREE.Vector3, route: Array<[number, number]> | null, cone: boolean) => {
    const pose = blankPose();
    pose.color = 0x8b93a1;
    pose.scale = 1.05;
    pose.x = home.x;
    pose.z = home.z;
    pose.y = 0;
    const props = new THREE.Group();
    const visor = new THREE.Mesh(visorGeo, visorMat);
    visor.position.y = 1.2;
    const brim = new THREE.Mesh(brimGeo, visorMat);
    brim.position.set(0, 1.18, 0.05);
    const st = new THREE.Group();
    const sb = new THREE.Mesh(stampGeo, redInk);
    const sh = new THREE.Mesh(stampHandleGeo, wood);
    sh.position.y = 0.08;
    st.add(sb, sh);
    st.position.set(0.42, 0.5, 0.12);
    props.add(visor, brim, st);
    group.add(props);
    let coneMesh: THREE.Mesh | null = null;
    if (cone) {
      coneMesh = new THREE.Mesh(coneGeo, K(new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false })));
      coneMesh.position.y = 0.05;
      group.add(coneMesh);
    }
    const c: Clerk = { pose, props, home: home.clone(), route, leg: 0, cone: coneMesh, saluted: 0 };
    clerks.push(c);
    return c;
  };
  // The desk clerk, then three on patrol, then two in the break room who only come out for an alarm.
  const deskClerk = makeClerk(DESK_CLERK, null, false);
  makeClerk(new THREE.Vector3(31.5, 0, AISLE_Z[0]), [[30.2, AISLE_Z[0]], [49.8, AISLE_Z[0]]], true);
  makeClerk(new THREE.Vector3(49, 0, AISLE_Z[1]), [[49.4, AISLE_Z[1]], [30.4, AISLE_Z[1]]], true);
  makeClerk(new THREE.Vector3(40, 0, AISLE_Z[2]), [[48.8, AISLE_Z[2]], [32.2, AISLE_Z[2]]], true);
  const breakRoom = [makeClerk(new THREE.Vector3(48.5, 0, -34.2), null, false), makeClerk(new THREE.Vector3(47.2, 0, -34.0), null, false)];
  const poses = clerks.map((c) => c.pose);

  // ---- Doodles: everything that was confiscated, flying out -------------------------
  const doodleGeo = K(new THREE.PlaneGeometry(0.55, 0.42));
  const doodleMat = K(new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false }));
  const doodles = new THREE.InstancedMesh(doodleGeo, doodleMat, opts.lowDetail ? 90 : DOODLES);
  doodles.frustumCulled = false;
  doodles.count = 0;
  group.add(doodles);
  const DN = doodles.instanceMatrix.count;
  const dPos = new Float32Array(DN * 3);
  const dVel = new Float32Array(DN * 3);
  const dSpin = new Float32Array(DN * 3);
  const dLife = new Float32Array(DN);
  {
    const col = new THREE.Color();
    for (let i = 0; i < DN; i++) doodles.setColorAt(i, col.setHex(DOODLE_COLORS[i % DOODLE_COLORS.length]));
  }
  let doodlesLive = 0;
  const burst = (at: THREE.Vector3, n: number, up: number) => {
    let k = 0;
    for (let i = 0; i < DN && k < n; i++) {
      if (dLife[i] > 0) continue;
      k++;
      dPos[i * 3] = at.x + (Math.random() - 0.5) * 3;
      dPos[i * 3 + 1] = at.y + Math.random() * 1.5;
      dPos[i * 3 + 2] = at.z + (Math.random() - 0.5) * 2;
      const a = Math.random() * Math.PI * 2;
      const s = 1 + Math.random() * 3;
      dVel[i * 3] = Math.cos(a) * s;
      dVel[i * 3 + 1] = up * (0.6 + Math.random() * 0.8);
      dVel[i * 3 + 2] = Math.sin(a) * s;
      dSpin[i * 3] = Math.random() * 6;
      dSpin[i * 3 + 1] = Math.random() * 6;
      dSpin[i * 3 + 2] = Math.random() * 6;
      dLife[i] = 9 + Math.random() * 6;
    }
    doodlesLive = Math.max(doodlesLive, 16);
  };

  // ---- Tangle: red tape wound round the player ---------------------------------------
  const tangle = new THREE.Mesh(K(new THREE.TorusGeometry(0.42, 0.05, 6, 24)), tapeMat);
  const tangle2 = tangle.clone();
  const tangleG = new THREE.Group();
  tangleG.add(tangle, tangle2);
  tangle.rotation.x = Math.PI / 2;
  tangle2.rotation.x = Math.PI / 2;
  tangle2.position.y = 0.5;
  tangle.position.y = 1.0;
  tangleG.visible = false;
  group.add(tangleG);
  // The kite you carry: above and behind you.
  const carried = buildKite(K);
  carried.visible = false;
  group.add(carried);

  // ---- The DENIED stamp, on screen --------------------------------------------------
  const deniedEl = document.createElement("div");
  deniedEl.textContent = "DENIED";
  Object.assign(deniedEl.style, {
    position: "fixed",
    left: "50%",
    top: "42%",
    transform: "translate(-50%, -50%) rotate(-14deg) scale(2.2)",
    font: "900 72px system-ui, sans-serif",
    color: "#e0213e",
    border: "8px solid #e0213e",
    borderRadius: "10px",
    padding: "4px 26px",
    letterSpacing: "4px",
    opacity: "0",
    pointerEvents: "none",
    zIndex: "60",
    transition: "transform 0.18s ease-out, opacity 0.18s",
    mixBlendMode: "multiply",
    background: "rgba(255,255,255,0.15)",
  } as Partial<CSSStyleDeclaration>);
  let deniedTimer = 0;
  const showStamp = (text: string, color = "#e0213e") => {
    if (!deniedEl.isConnected) document.body.appendChild(deniedEl);
    deniedEl.textContent = text;
    deniedEl.style.color = color;
    deniedEl.style.borderColor = color;
    deniedEl.style.transition = "none";
    deniedEl.style.opacity = "0";
    deniedEl.style.transform = "translate(-50%, -50%) rotate(-14deg) scale(2.2)";
    void deniedEl.offsetWidth;
    deniedEl.style.transition = "transform 0.18s ease-out, opacity 0.18s";
    deniedEl.style.opacity = "0.92";
    deniedEl.style.transform = "translate(-50%, -50%) rotate(-14deg) scale(1)";
    window.clearTimeout(deniedTimer);
    deniedTimer = window.setTimeout(() => (deniedEl.style.opacity = "0"), 1500);
  };

  // ---- State -----------------------------------------------------------------------
  let phase: Phase = "idle";
  let dialogOpen: Dialog | null = null;
  let dialogKind = "";
  const have = { form: false, stamp: false, note: false };
  let gateOpen = false;
  let doorOpen = false;
  let doorSwing = 0;
  let unfiled = false;
  let holdingKite = false;
  let suspicion = 0;
  let caughtCount = 0;
  let tangled = 0;
  let tangleAt = new THREE.Vector3();
  let grace = 0;
  let pendingLock: THREE.Vector3 | null = null;
  let pendingFace: number | null = null;
  let u = 0;
  const flightLen = FLIGHT.getLength();
  let doneT = 0;
  let startT = 0;
  let lastT = 0;
  let speed = 0;
  const lastP = new THREE.Vector3(NaN, 0, 0);
  let hatBefore: string | null = null;
  let hintCool = 0;
  let tickets = 4_000_011;

  const resetClerks = () => {
    for (const c of clerks) {
      c.pose.x = c.home.x;
      c.pose.z = c.home.z;
      c.pose.y = 0;
      c.pose.down = 0;
      c.pose.walk = 0;
      c.pose.yaw = c === deskClerk ? 0 : c.route ? Math.atan2(c.route[0][0] - c.home.x, c.route[0][1] - c.home.z) : Math.PI;
      c.leg = 0;
    }
  };
  resetClerks();

  const sendTo = (p: THREE.Vector3, yaw: number) => {
    pendingLock = new THREE.Vector3(p.x, 0.05, p.z);
    pendingFace = yaw;
  };

  const begin = () => {
    phase = "job";
    have.form = have.stamp = have.note = false;
    gateOpen = false;
    GATE_BOX.base = 0;
    doorOpen = false;
    doorSwing = 0;
    VAULT_BOX.base = 0;
    SHUTTER_BOX.base = OPEN;
    unfiled = false;
    holdingKite = false;
    suspicion = 0;
    caughtCount = 0;
    tangled = 0;
    startT = lastT;
    kite.position.copy(kiteRest);
    kite.visible = true;
    resetClerks();
    hatBefore = wornQuestHat();
    host.wearHat(HAT);
    host.sound("chime", 4);
    host.toast("🥸 You are now the Grand Inspector", "Clerks salute the Inspector. Inspectors never run, and they never, ever fly indoors.");
  };

  const quit = (why: string) => {
    if (phase === "idle") return;
    phase = "idle";
    dialogOpen = null;
    gateOpen = false;
    GATE_BOX.base = 0;
    SHUTTER_BOX.base = OPEN;
    VAULT_BOX.base = 0;
    doorOpen = false;
    doorSwing = 0;
    holdingKite = false;
    carried.visible = false;
    kite.position.copy(kiteRest);
    kite.visible = true;
    tangled = 0;
    tangleG.visible = false;
    resetClerks();
    // Give back whatever hat was on before the disguise.
    host.wearHat(hatBefore);
    host.toast("📁 The Great Un-Filing is off", why);
  };

  const denied = (why: string) => {
    caughtCount++;
    suspicion = 0;
    grace = 3;
    tickets++;
    showStamp("DENIED");
    host.sound("thud", 0.9);
    host.toast("🟥 DENIED", `${why} Please take a number. You are number ${tickets.toLocaleString()}. Now serving: 3.`);
    sendTo(QUEUE, 0);
    resetClerks();
  };

  const stampedInEscape = () => {
    caughtCount++;
    grace = 3;
    showStamp("STAMPED");
    host.sound("thud", 0.9);
    host.toast("🟥 Stamped!", "Back to the vault with you. (You keep the kite. Nobody has a form for taking it off you.)");
    sendTo(VAULT_RESPAWN, 0);
    resetClerks();
    for (const c of breakRoom) {
      c.pose.x = CX + (c === breakRoom[0] ? 3 : -3);
      c.pose.z = -37;
    }
  };

  const openVault = () => {
    doorOpen = true;
    VAULT_BOX.base = OPEN;
    showStamp("APPROVED", "#16a34a");
    host.sound("fanfare");
    host.toast("🟩 Kachunk. APPROVED.", "The vault has never heard that word before. It opens out of sheer surprise.");
  };

  const unfile = () => {
    unfiled = true;
    phase = "escape";
    burst(new THREE.Vector3(CX, 1.2, -50), DN, 4.5);
    host.sound("fanfare");
    SHUTTER_BOX.base = 0;
    gateOpen = true;
    GATE_BOX.base = OPEN;
    grace = 2;
    // Everybody out of the break room.
    for (const c of breakRoom) {
      c.pose.x = CX + (c === breakRoom[0] ? 2 : -2);
      c.pose.z = -36.5;
    }
    host.toast(
      "🚨 PLEASE REMAIN CALM. THIS IS A FUN EMERGENCY.",
      "Vibey: \"They shuttered the front door! But the roof was never approved. Grab Pug's kite and catch the desk fan in the lobby!\"",
    );
  };

  const grabKite = () => {
    holdingKite = true;
    kite.visible = false;
    carried.visible = true;
    host.sound("chime", 6);
    host.toast("🪁 Pug's kite", "Confiscated for being TOO HIGH. Let's see how high. Run it to the desk fan in the lobby!");
  };

  const takeOff = () => {
    phase = "flight";
    u = 0;
    host.sound("go");
    host.toast("🌬️ SETTING: GALE", "Good thing nobody ever approved that roof.");
  };

  const finish = () => {
    phase = "done";
    doneT = 0;
    holdingKite = false;
    carried.visible = false;
    SHUTTER_BOX.base = OPEN;
    resetClerks();
    burst(new THREE.Vector3(VIBEY.x, 2, VIBEY.z), 60, 6);
    if (rec.day !== today()) {
      rec.day = today();
      rec.today = 0;
    }
    const first = rec.today === 0;
    rec.today++;
    rec.total++;
    save(SAVE_KEY, rec);
    earnQuestHat(HAT);
    host.wearHat(HAT);
    host.sound("fanfare");
    showStamp("UN-FILED", "#2dd4a8");
    host.earn(first ? PAY_FIRST : PAY_AGAIN, first ? "The Great Un-Filing! Everything's back where it belongs: everywhere." : "Un-filed again. The clerks are re-filing it as we speak.");
    host.toast(
      "🤖 Vibey: \"Every last crayon. I'd hug you if I had arms that reached.\"",
      "Keep the bowler and the moustache, they're yours. And Vibe Life, the whole first season, is playing upstairs at the Vibe Cinema.",
    );
  };

  const talkVibey = () => {
    dialogKind = "vibey";
    dialogOpen = {
      speaker: "Vibey",
      emoji: "🤖",
      text:
        "Remember the Big Chill? Everything the Inspector stamped is still in his old vault in there. He's the Building Department now, he signed it all back to us! But the clerks need Form 27-B/Fun, the APPROVED stamp and the vault password, and they say that takes nine to twelve business centuries. So. We are not stealing. We are un-filing. I brought you a disguise.",
      options: [
        { id: "go", label: "🥸 Put the moustache on" },
        { id: "what", label: "What's in the vault?" },
        { id: "later", label: "Maybe later" },
      ],
    };
  };

  const talkClerk = () => {
    dialogKind = "clerk";
    dialogOpen = {
      speaker: "Desk Clerk",
      emoji: "🐧",
      text: "Records is staff and Inspectors only. Name?",
      options: [
        { id: "grand", label: "I am the Grand Inspector." },
        { id: "medium", label: "The Medium Inspector. His brother." },
        { id: "honest", label: "I'm here to un-file everything." },
      ],
    };
  };

  const atDoor = () => {
    if (!have.form || !have.stamp || !have.note) {
      const need = [!have.form && "Form 27-B/Fun (lobby rack)", !have.stamp && "the APPROVED stamp (glass case, east wall)", !have.note && "the password (the Inspector's desk, west end)"].filter(Boolean);
      host.sound("thud", 0.4);
      host.toast("🔒 VAULT No. 1", `It wants ${need.join(", ")}.`);
      return;
    }
    dialogKind = "password";
    dialogOpen = {
      speaker: "Vault No. 1",
      emoji: "🔒",
      text: "ENTER PASSWORD.",
      options: [
        { id: "pw-password", label: "password" },
        { id: "pw-right", label: "ilovestamps" },
        { id: "pw-guess", label: "Password1" },
      ],
    };
  };

  // ---- Update ------------------------------------------------------------------------
  const out: QuestStep = {};
  const scratch = new THREE.Object3D();
  const col = new THREE.Color();
  return {
    group,
    at: HEIST_SPAWN,
    update(ctx) {
      const { t, dt } = ctx;
      lastT = t;
      const p = ctx.player;
      out.lock = null;
      out.face = null;
      out.cam = null;
      // How fast the player is moving (Inspectors never run).
      if (Number.isFinite(lastP.x) && dt > 0) {
        const v = Math.hypot(p.x - lastP.x, p.z - lastP.z) / dt;
        speed += (Math.min(v, 40) - speed) * Math.min(1, dt * 6);
      }
      lastP.copy(p);
      const inside = heistIndoors(p);
      const nearBuilding = dist2(p.x, p.z, CX, -40) < 70;

      // Vibey bobs about; faces you when you're close.
      vibeyNpc.update(dt, t * 1000);
      vibeyNpc.group.position.set(0, -1.6, 0);
      const vd = dist2(p.x, p.z, VIBEY.x, VIBEY.z);
      const want = vd < 12 ? Math.atan2(p.x - VIBEY.x, p.z - VIBEY.z) : Math.sin(t * 0.3) * 0.6;
      vibey.rotation.y += wrap(want - vibey.rotation.y) * Math.min(1, dt * 3);
      (vibeyRing.material as THREE.MeshBasicMaterial).opacity = phase === "idle" ? 0.5 + Math.sin(t * 3) * 0.15 : 0.25;
      fanBlades.rotation.x += dt * (phase === "flight" || holdingKite ? 30 : 4);

      const job = phase === "job";
      // Glows on what is still to find.
      noteGlow.visible = job && !have.note;
      stampGlow.visible = job && !have.stamp;
      formGlow.visible = job && !have.form;
      stamp.visible = !have.stamp;
      note.visible = !have.note;
      glass.visible = !have.stamp;
      for (const g of [noteGlow, stampGlow, formGlow]) (g.material as THREE.MeshBasicMaterial).opacity = 0.35 + Math.sin(t * 4) * 0.2;

      // The gate: the desk clerk lets you through.
      GATE_BOX.base = gateOpen ? OPEN : 0;

      // The vault door swings open about its hinge.
      doorSwing += ((doorOpen ? 1 : 0) - doorSwing) * Math.min(1, dt * 1.5);
      door.rotation.y = doorSwing * 1.75;

      // ---- Red tape ----
      const tapeOn = phase === "job";
      for (const b of beams) {
        b.y = tapeY(b, t);
        b.g.position.y = b.y;
        b.g.visible = tapeOn || phase === "idle";
        (b.g.children[0] as THREE.Mesh).material = tapeMat;
      }
      tapeTex.offset.x = (t * 0.2) % 1;
      if (tangled > 0) {
        tangled -= dt;
        tangleG.visible = true;
        tangleG.position.copy(tangleAt);
        tangleG.rotation.y = t * 6;
        out.lock = tangleAt;
        if (tangled <= 0) {
          tangleG.visible = false;
          sendTo(HALL_START, Math.PI);
        }
      } else if (tapeOn && roomOf(p.z) === "hall" && p.x > X0 && p.x < X1) {
        for (const b of beams) {
          if (Math.abs(p.z - b.z) < 0.32 && b.y > p.y + 0.15 && b.y < p.y + 1.75) {
            tangled = 1.8;
            tangleAt = new THREE.Vector3(p.x, p.y, p.z);
            host.sound("thud", 0.6);
            host.toast("🎀 Tangled in red tape", "Please fill out Form 12-C to be untangled. (Kidding. Walk under it when it's high, jump it when it's low.)");
            break;
          }
        }
      }

      // ---- Clerks ----
      grace = Math.max(0, grace - dt);
      hintCool -= dt;
      let watched = false;
      let saluteMe: Clerk | null = null;
      for (const c of clerks) {
        const P = c.pose;
        let moveSpeed = 0;
        if (phase === "escape") {
          // Everybody chases: along the x = 40 spine between rooms, belly-sliding once close.
          const myRoom = roomOf(P.z);
          const pr = roomOf(p.z);
          let tx = p.x;
          let tz = p.z;
          const sameBand = myRoom === pr && (myRoom !== "records" || aisleOf(P.z) === aisleOf(p.z));
          if (!sameBand) {
            if (Math.abs(P.x - CX) > 0.5) {
              tx = CX;
              tz = myRoom === "records" ? AISLE_Z[aisleOf(P.z)] : P.z;
            } else {
              tx = CX;
            }
          }
          const dx = tx - P.x;
          const dz = tz - P.z;
          const d = Math.hypot(dx, dz);
          const close = dist2(P.x, P.z, p.x, p.z);
          const sp = grace > 0 ? 0 : close < 7 && sameBand ? 7.5 : 3.6;
          if (d > 0.05) {
            const k = Math.min(d, sp * dt);
            P.x += (dx / d) * k;
            P.z += (dz / d) * k;
            P.yaw += wrap(Math.atan2(dx, dz) - P.yaw) * Math.min(1, dt * 10);
            moveSpeed = sp;
          }
          P.down += ((sp > 5 ? 1 : 0) - P.down) * Math.min(1, dt * 6);
          if (grace <= 0 && tangled <= 0 && close < 1.1 && Math.abs(p.y) < 1.5) stampedInEscape();
        } else if (c.route && (phase === "job" || phase === "idle" || phase === "done")) {
          const [tx, tz] = c.route[c.leg];
          const dx = tx - P.x;
          const dz = tz - P.z;
          const d = Math.hypot(dx, dz);
          if (d < 0.2) c.leg = (c.leg + 1) % c.route.length;
          else {
            const k = Math.min(d, 1.25 * dt);
            P.x += (dx / d) * k;
            P.z += (dz / d) * k;
            P.yaw += wrap(Math.atan2(dx, dz) - P.yaw) * Math.min(1, dt * 4);
            moveSpeed = 1.25;
          }
          P.down += (0 - P.down) * Math.min(1, dt * 6);
          // Vision: on the floor, and down the aisle unless a cabinet is in the way.
          if (phase === "job" && grace <= 0 && tangled <= 0 && inside && roomOf(p.z) === "records") {
            const dx2 = p.x - P.x;
            const dz2 = p.z - P.z;
            const d2 = Math.hypot(dx2, dz2);
            const ang = Math.abs(wrap(Math.atan2(dx2, dz2) - P.yaw));
            if (d2 < SEE && ang < SEE_HALF && !blocked(P.x, P.z, p.x, p.z)) {
              watched = true;
              const running = speed > 9.5;
              const flying = p.y > 1.6;
              if (running || flying) {
                suspicion += dt * 2.4;
                if (hintCool <= 0) {
                  hintCool = 3;
                  host.toast("🐧 \"Inspectors don't " + (flying ? "jump on the furniture" : "run") + "...\"", "Walk. Slowly. Like you own every form in the building.");
                }
              } else if (d2 < 2.4 && t - c.saluted > 10) saluteMe = c;
            }
          }
        } else {
          // The desk clerk and the break room stand about; the desk clerk watches the door.
          P.walk = 0;
          P.down += (0 - P.down) * Math.min(1, dt * 6);
          if (c === deskClerk) {
            const look = vd < 30 && dist2(p.x, p.z, P.x, P.z) < 9 ? Math.atan2(p.x - P.x, p.z - P.z) : 0;
            P.yaw += wrap(look - P.yaw) * Math.min(1, dt * 3);
          }
        }
        P.walk += ((moveSpeed > 0.1 ? 1 : 0) - P.walk) * Math.min(1, dt * 8);
        P.phase += moveSpeed * dt * 5;
        // Visor and stamp ride on the penguin; they come off for a belly slide.
        c.props.position.set(P.x, P.y, P.z);
        c.props.rotation.set(0, P.yaw, 0);
        c.props.scale.setScalar(P.scale);
        c.props.visible = P.down < 0.4;
        if (c.cone) {
          c.cone.visible = phase === "job" || phase === "idle";
          c.cone.position.set(P.x, 0.05, P.z);
          c.cone.rotation.y = P.yaw;
          const m = c.cone.material as THREE.MeshBasicMaterial;
          m.color.copy(col.setHex(watched && suspicion > 0.05 ? 0xff3040 : 0xffe066));
        }
      }
      if (saluteMe) {
        (saluteMe as Clerk).saluted = t;
        host.toast("🐧 \"Afternoon, Inspector.\"", ["The clerk salutes your moustache.", "\"Lovely weather for paperwork, sir.\"", "\"Sir! You look... shorter today, sir.\""][caughtCount % 3]);
      }
      flock.draw(poses);
      if (phase === "job") {
        if (!watched) suspicion = Math.max(0, suspicion - dt * 0.8);
        if (suspicion >= 1) denied("A clerk saw an Inspector " + (p.y > 1.6 ? "jumping on the furniture." : "running.") + " Inspectors never do that.");
        // Regulation 9(b): no flying indoors.
        if (inside && p.y > 3.2 && grace <= 0 && tangled <= 0) denied("Regulation 9(b): no flying indoors.");
        // Sneaking in over the wall, without going through the desk clerk.
        if (!gateOpen && inside && roomOf(p.z) !== "lobby" && grace <= 0 && tangled <= 0) denied("You haven't signed in.");
        if (!nearBuilding && dist2(p.x, p.z, CX, -40) > 110) quit("You wandered off. Vibey is keeping the moustache warm for you.");
      }

      // ---- Pick-ups ----
      if (phase === "job") {
        // The kite stays put until the vault is open.
        kite.visible = true;
      }
      if (phase === "escape") {
        if (holdingKite) {
          carried.visible = true;
          const back = new THREE.Vector3(-Math.sin(ctx.camYaw + Math.PI), 0, -Math.cos(ctx.camYaw + Math.PI));
          carried.position.set(p.x + back.x * 0.8, p.y + 2.6 + Math.sin(t * 5) * 0.1, p.z + back.z * 0.8);
          carried.rotation.set(-0.35, Math.atan2(back.x, back.z) + Math.PI, Math.sin(t * 3) * 0.15);
        }
        if (dist2(p.x, p.z, CX, -40) > 60) quit("You left without the kite ride. The clerks are already re-filing everything.");
      }

      // ---- The kite ride ----
      if (phase === "flight") {
        u = Math.min(1, u + (FLIGHT_SPEED * dt) / flightLen);
        const pos = FLIGHT.getPointAt(u);
        const tan = FLIGHT.getTangentAt(u);
        const yaw = Math.atan2(tan.x, tan.z);
        out.lock = pos;
        out.face = yaw;
        out.cam = yaw + Math.PI;
        carried.visible = true;
        carried.position.set(pos.x - tan.x * 0.6, pos.y + 2.5, pos.z - tan.z * 0.6);
        carried.rotation.set(-0.5, yaw, Math.sin(t * 2) * 0.2);
        if (Math.random() < dt * 8) burst(pos, 2, 1);
        if (u >= 1) finish();
      }
      if (phase === "done") {
        doneT += dt;
        if (doneT > 30) {
          phase = "idle";
          doorOpen = false;
          VAULT_BOX.base = 0;
          gateOpen = false;
          kite.position.copy(kiteRest);
          kite.visible = true;
        }
      }

      // ---- Doodles ----
      if (doodlesLive > 0) {
        let alive = 0;
        for (let i = 0; i < DN; i++) {
          if (dLife[i] <= 0) {
            scratch.position.set(0, -999, 0);
            scratch.scale.setScalar(0);
          } else {
            alive++;
            dLife[i] -= dt;
            const j = i * 3;
            // Flutter: drag, a little lift, and a swirl about the building.
            dVel[j] += (-(dPos[j + 2] + 40) * 0.08 - dVel[j] * 0.3) * dt;
            dVel[j + 2] += ((dPos[j] - CX) * 0.08 - dVel[j + 2] * 0.3) * dt;
            dVel[j + 1] += (0.5 - dVel[j + 1] * 0.35) * dt;
            dPos[j] += dVel[j] * dt;
            dPos[j + 1] += dVel[j + 1] * dt;
            dPos[j + 2] += dVel[j + 2] * dt;
            scratch.position.set(dPos[j], dPos[j + 1], dPos[j + 2]);
            scratch.rotation.set(t * dSpin[j], t * dSpin[j + 1], t * dSpin[j + 2]);
            scratch.scale.setScalar(Math.min(1, dLife[i] * 0.5));
          }
          scratch.updateMatrix();
          doodles.setMatrixAt(i, scratch.matrix);
        }
        doodles.count = DN;
        doodles.instanceMatrix.needsUpdate = true;
        if (doodles.instanceColor) doodles.instanceColor.needsUpdate = true;
        if (alive === 0) {
          doodlesLive = 0;
          doodles.count = 0;
        }
      }

      if (pendingLock) {
        out.lock = pendingLock;
        pendingLock = null;
      }
      if (pendingFace != null) {
        out.face = pendingFace;
        out.cam = pendingFace + Math.PI;
        pendingFace = null;
      }
      return out.lock || out.face != null ? out : null;
    },
    prompt(ctx) {
      const p = ctx.player;
      if (ctx.vehicle || ctx.busy || tangled > 0) return null;
      const d = (q: THREE.Vector3) => dist2(p.x, p.z, q.x, q.z) + Math.abs(p.y - q.y) * 0.5;
      const dv = d(VIBEY);
      if ((phase === "idle" || phase === "done") && dv < 3.2) return { emoji: "🤖", label: "Talk to Vibey", dist: dv, act: talkVibey };
      const dt2 = d(TICKETS);
      if (dt2 < 1.6 && phase !== "flight") {
        return {
          emoji: "🎟️",
          label: "Take a number",
          dist: dt2,
          act: () => {
            tickets++;
            host.sound("chime", 2);
            host.toast(`🎟️ You are number ${tickets.toLocaleString()}`, "Now serving: 3. Estimated wait: nine to twelve business centuries.");
          },
        };
      }
      if (phase === "job") {
        const dc = d(DESK_CLERK);
        if (!gateOpen && dc < 2.6) return { emoji: "🐧", label: "Talk to the desk clerk", dist: dc, act: talkClerk };
        const df = dist2(p.x, p.z, FORM.x, FORM.z);
        if (!have.form && df < 1.7)
          return {
            emoji: "📄",
            label: "Take Form 27-B/Fun",
            dist: df,
            act: () => {
              have.form = true;
              host.sound("coin");
              host.toast("📄 Form 27-B/Fun", "\"Application for the Release of Confiscated Things.\" Box 4: \"Reason for wanting fun back.\" You write: \"fun.\"");
            },
          };
        const ds = dist2(p.x, p.z, STAMP.x, STAMP.z);
        if (!have.stamp && ds < 1.6)
          return {
            emoji: "🟩",
            label: "Break the glass",
            dist: ds,
            act: () => {
              have.stamp = true;
              host.sound("thud", 0.7);
              host.toast("🟩 The APPROVED stamp", "The only one in the building. The other nine thousand say DENIED. It's barely been used; the ink pad is still in its wrapper.");
            },
          };
        const dn = dist2(p.x, p.z, NOTE.x + 0.6, NOTE.z);
        if (!have.note && dn < 1.6)
          return {
            emoji: "🗒️",
            label: "Read the sticky note",
            dist: dn,
            act: () => {
              have.note = true;
              host.sound("coin");
              host.toast("🗒️ A sticky note on the desk", "\"VAULT PASSWORD: ilovestamps. DO NOT WRITE THIS DOWN.\"");
            },
          };
        const dd = d(VAULT_DOOR);
        if (!doorOpen && dd < 2.2) return { emoji: "🔒", label: "Open Vault No. 1", dist: dd, act: atDoor };
        const dm = d(VAULT_MID);
        if (doorOpen && !unfiled && dm < 3.2 && roomOf(p.z) === "vault") return { emoji: "📂", label: "Un-file everything", dist: dm, act: unfile };
      }
      if (phase === "escape") {
        const dk = dist2(p.x, p.z, KITE.x, KITE.z);
        if (!holdingKite && dk < 2.2) return { emoji: "🪁", label: "Grab Pug's kite", dist: dk, act: grabKite };
        const dfan = dist2(p.x, p.z, FAN.x + 1, FAN.z);
        if (holdingKite && dfan < 2.2) return { emoji: "🌬️", label: "Catch the gust", dist: dfan, act: takeOff };
        if (!holdingKite && dfan < 2.2) {
          return { emoji: "🌬️", label: "You need a kite", dist: dfan, act: () => host.toast("🌬️ SETTING: GALE", "Lovely breeze. Now if only you had something to catch it with. Pug's kite is in the vault.") };
        }
      }
      return null;
    },
    aboard: () => phase === "flight",
    dialog: () => dialogOpen,
    choose(id) {
      dialogOpen = null;
      const kind = dialogKind;
      dialogKind = "";
      if (kind === "vibey") {
        if (id === "go") begin();
        else if (id === "what") {
          dialogKind = "vibey";
          dialogOpen = {
            speaker: "Vibey",
            emoji: "🤖",
            text: "My lamp, from the beach, the first thing I ever made. Somebody's sandcastle, for unpermitted turrets. Four thousand crayons, every colour but grey. A joke, confiscated for being too funny; nobody's heard it since. And Pug's kite. Pug misses that kite.",
            options: [
              { id: "go", label: "🥸 Give me that moustache" },
              { id: "later", label: "Maybe later" },
            ],
          };
        }
      } else if (kind === "clerk") {
        if (id === "grand") {
          gateOpen = true;
          host.sound("chime", 5);
          host.toast("🐧 \"Sir! You look... shorter, sir.\"", "\"Must be the new shoes, sir. Right through, sir.\" The gate swings open.");
        } else if (id === "medium") {
          gateOpen = true;
          host.sound("chime", 5);
          host.toast("🐧 \"Ah. The Medium Inspector.\"", "\"He talks about you all the time, sir. Not nicely. Right through.\" The gate swings open.");
        } else denied("Honesty is commendable. It is also not a valid reason on any form.");
      } else if (kind === "password") {
        if (id === "pw-right") {
          dialogKind = "stamp";
          dialogOpen = {
            speaker: "Vault No. 1",
            emoji: "🔒",
            text: "PASSWORD ACCEPTED. NOW PRESENT FORM 27-B/FUN, STAMPED APPROVED.",
            options: [{ id: "kachunk", label: "🟩 Kachunk!" }],
          };
        } else {
          host.sound("thud", 0.4);
          host.toast("🔒 INCORRECT", `You have ${id === "pw-password" ? "9,999" : "9,998"} attempts remaining. (Read the sticky note.)`);
        }
      } else if (kind === "stamp") {
        if (id === "kachunk") openVault();
      }
    },
    closeDialog() {
      dialogOpen = null;
      dialogKind = "";
    },
    tracker(ctx) {
      void ctx;
      if (phase === "job") {
        const bar = suspicion > 0.02 ? `🐧 Suspicion ${Math.round(suspicion * 100)}%` : "🥸 Disguised. Walk, don't run.";
        if (!gateOpen) return { emoji: "🐧", text: "Get past the desk clerk", sub: bar, target: DESK_CLERK };
        if (!have.form || !have.stamp || !have.note) {
          const n = +have.form + +have.stamp + +have.note;
          const target = !have.form ? FORM : !have.stamp ? STAMP : NOTE;
          const next = !have.form ? "Form 27-B/Fun is on the lobby rack" : !have.stamp ? "The APPROVED stamp, east wall" : "The password, on the Inspector's desk";
          return { emoji: "📁", text: `The Great Un-Filing: ${n} of 3. ${next}`, sub: bar, target };
        }
        if (!doorOpen) return { emoji: "🎀", text: "Through the red tape to the vault", sub: "Walk under it when it's high, jump it when it's low.", target: VAULT_DOOR };
        return { emoji: "📂", text: "Un-file everything", target: VAULT_MID };
      }
      if (phase === "escape") {
        if (!holdingKite) return { emoji: "🪁", text: "Grab Pug's kite (back of the vault)", sub: "🚨 Fun emergency", target: KITE };
        return { emoji: "🌬️", text: "Run the kite to the desk fan in the lobby", sub: "🚨 Mind the belly-sliding clerks", target: FAN };
      }
      if (phase === "flight") return { emoji: "🪁", text: "Wheee", sub: "The Building Department, from above. Still no roof." };
      return null;
    },
    log() {
      const status =
        phase === "idle" || phase === "done"
          ? rec.total
            ? `Un-filed the vault ${rec.total} time${rec.total === 1 ? "" : "s"}. The clerks keep re-filing it.`
            : "Vibey is waiting outside the Building Department, north of the Vibe Arcade, with a moustache for you."
          : phase === "job"
            ? `${+have.form + +have.stamp + +have.note} of 3 found${gateOpen ? "" : ". Get past the desk clerk first"}.`
            : phase === "escape"
              ? holdingKite ? "Run the kite to the desk fan!" : "Grab Pug's kite from the vault!"
              : "Flying.";
      return { title: "📁 The Great Un-Filing", status };
    },
    dev(op, arg) {
      if (op === "start") begin();
      else if (op === "gate") {
        if (phase === "idle") begin();
        gateOpen = true;
      } else if (op === "items") {
        if (phase === "idle") begin();
        gateOpen = true;
        have.form = have.stamp = have.note = true;
      } else if (op === "door") {
        if (phase === "idle") begin();
        gateOpen = true;
        have.form = have.stamp = have.note = true;
        openVault();
      } else if (op === "unfile") {
        if (phase === "idle") begin();
        gateOpen = true;
        have.form = have.stamp = have.note = true;
        if (!doorOpen) openVault();
        unfile();
      } else if (op === "kite") {
        if (phase !== "escape") {
          if (phase === "idle") begin();
          gateOpen = true;
          have.form = have.stamp = have.note = true;
          if (!doorOpen) openVault();
          unfile();
        }
        grabKite();
      } else if (op === "flight") {
        if (phase !== "escape") {
          if (phase === "idle") begin();
          gateOpen = true;
          have.form = have.stamp = have.note = true;
          if (!doorOpen) openVault();
          unfile();
        }
        if (!holdingKite) grabKite();
        takeOff();
      } else if (op === "seek" && phase === "flight") u = Math.max(0, Math.min(0.999, arg ?? 0.5));
      else if (op === "denied") denied("Testing.");
      else if (op === "quit") quit("Called off.");
      else if (op === "grace") grace = arg ?? 30;
      return {
        phase,
        have: { ...have },
        gateOpen,
        doorOpen,
        unfiled,
        holdingKite,
        suspicion,
        speed,
        tangled,
        caught: caughtCount,
        u,
        clerks: clerks.map((c) => [+c.pose.x.toFixed(2), +c.pose.z.toFixed(2), +c.pose.down.toFixed(2)]),
        beams: beams.map((b) => +b.y.toFixed(2)),
        spots: { vibey: VIBEY.toArray(), form: FORM.toArray(), stamp: STAMP.toArray(), note: NOTE.toArray(), clerk: DESK_CLERK.toArray(), door: VAULT_DOOR.toArray(), vault: VAULT_MID.toArray(), kite: KITE.toArray(), fan: FAN.toArray(), spawn: HEIST_SPAWN.toArray() },
      };
    },
    dispose() {
      window.clearTimeout(deniedTimer);
      deniedEl.remove();
      flock.dispose();
      trash.forEach((x) => x.dispose());
      GATE_BOX.base = 0;
      SHUTTER_BOX.base = OPEN;
      VAULT_BOX.base = 0;
    },
  };

  function glowRing(color: number, r: number) {
    const m = new THREE.Mesh(
      K(new THREE.RingGeometry(r * 0.72, r, 32).rotateX(-Math.PI / 2)),
      K(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })),
    );
    return m;
  }
}

/** Pug's kite: a red and yellow diamond with a bow-tied tail. Faces +z. */
function buildKite(K: <T extends { dispose(): void }>(x: T) => T) {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.9);
  shape.lineTo(0.55, 0.1);
  shape.lineTo(0, -0.9);
  shape.lineTo(-0.55, 0.1);
  shape.closePath();
  const geo = K(new THREE.ShapeGeometry(shape));
  // Colour the quarters by vertex height and side.
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const red = (x >= 0) === (y >= 0.1);
    cols.set(red ? [1, 0.25, 0.35] : [1, 0.83, 0.3], i * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  const sail = new THREE.Mesh(geo, K(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  g.add(sail);
  // The cross-spars and the tail.
  const spar = K(new THREE.MeshBasicMaterial({ color: 0x5b3a1e }));
  const v = new THREE.Mesh(K(new THREE.BoxGeometry(0.03, 1.8, 0.03)), spar);
  const h = new THREE.Mesh(K(new THREE.BoxGeometry(1.1, 0.03, 0.03)), spar);
  h.position.y = 0.1;
  g.add(v, h);
  const bowMat = K(new THREE.MeshBasicMaterial({ color: 0x2dd4a8, side: THREE.DoubleSide }));
  const bowGeo = K(new THREE.PlaneGeometry(0.22, 0.12));
  for (let i = 0; i < 5; i++) {
    const b = new THREE.Mesh(bowGeo, bowMat);
    b.position.set(Math.sin(i * 1.3) * 0.08, -1.05 - i * 0.32, 0);
    b.rotation.z = 0.6 * (i % 2 ? 1 : -1);
    g.add(b);
  }
  return g;
}
