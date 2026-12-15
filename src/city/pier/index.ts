/**
 * Vibe Pier: a seaside amusement pier off the west beach of /city.
 *
 * Every number is in `layout.ts`. What is here:
 *  - A 118 m boardwalk from the end of the z = 140 street, an arch over the
 *    land end, lamps, benches and a taffy cart, and three carnival booths on
 *    the south rail: Ring Toss and Bottle Smash (three throws on a power
 *    meter, two hits takes a prize) and Lucky Ducks (pick one, read the
 *    number underneath). Prizes pay a few coins through the city jar, capped
 *    at `PAY.dailyCap` a day on this device.
 *  - On the end platform, the Sunset Wheel: a Ferris wheel face-on to the
 *    beach, so from the shore it stands against the low sun, and its riders
 *    look straight out to sea. One ride is one turn (`WHEEL.period`).
 *  - The Seaside Carousel, twelve horses that go round and bob.
 *
 * Budget, the same rules as the circus and the night market: no real lights
 * (bulbs are Points, lamp globes are emissive), the static pier is one
 * vertex-coloured mesh plus the planks, the gondolas and horses are
 * instanced, and nothing but the clocks moves while nobody is within
 * `PIER_WAKE_R`.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { softDot } from "@/city/softDot";
import {
  BARKER_LINES,
  BOOTHS,
  BOOTH_D,
  BOOTH_W,
  CAROUSEL,
  CAROUSEL_GATE,
  CAROUSEL_LINES,
  COUNTER_H,
  DECK,
  ENTRANCE,
  GATE_REACH,
  HEAD,
  HITS_TO_WIN,
  PAY,
  PIER_WAKE_R,
  PIER_Z,
  RAIL_H,
  RAMP_HALF,
  RAMP_X0,
  RAMP_X1,
  SPAWN,
  TAFFY_LINES,
  THROWS,
  WALK,
  WHEEL,
  WHEEL_GATE,
  WHEEL_LINES,
  ZONES,
  bottomGondola,
  duckPrize,
  gamePrize,
  gondolaAngle,
  gondolaPos,
  horsePos,
  isHit,
  meterAt,
  nearestBooth,
  onPier,
  payout,
  pickLine,
  type Booth,
  type BoothId,
} from "./layout";

export { PIER_Z } from "./layout";

export type PierRide = "wheel" | "carousel";

export interface PierUi {
  night: boolean;
  onPier: boolean;
  near: { id: BoothId | "wheel" | "carousel" | "taffy"; name: string; emoji: string; verb: string } | null;
  game: {
    id: BoothId;
    name: string;
    emoji: string;
    throwIdx: number;
    throws: number;
    hits: number;
    /** performance.now() the meter started swinging; the HUD draws it from this. */
    t0: number;
    zone: number;
    /** A throw is in the air. */
    busy: boolean;
    over: boolean;
  } | null;
  riding: PierRide | null;
}

export interface PierHost {
  say(text: string, emoji: string): void;
  earn(n: number, why: string): void;
  sound?(k: "throw" | "hit" | "miss" | "win" | "chime"): void;
}

export interface PierRideState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pose: "rest-bench" | "rest-ride";
  /** The ride just ended: x, y, z is where to stand. */
  done: boolean;
}

export interface Pier {
  group: THREE.Group;
  boxes: WorldBox[];
  snowMaterials: THREE.Material[];
  spawn: THREE.Vector3;
  spawnYaw: number;
  entrance: THREE.Vector3;
  /** E: board a ride, start or play a game, talk to the cart. False if nothing here. */
  act(p: THREE.Vector3): boolean;
  /** Whether E means something here right now. */
  canAct(p: THREE.Vector3): boolean;
  riding(): PierRide | null;
  ride(dt: number): PierRideState | null;
  hopOff(): THREE.Vector3 | null;
  contains(p: THREE.Vector3): boolean;
  ui(): PierUi;
  update(dt: number, player: THREE.Vector3, o: { night: boolean }): void;
  /** Dev: board a ride, run the clock, read state. */
  debug(): { clock: number; game: PierUi["game"]; riding: PierRide | null; paidToday: number; night: boolean };
  board(kind: PierRide): void;
  settle(seconds: number): void;
  dispose(): void;
}

// ---------------------------------------------------------------------------

const PAY_KEY = "city.pier";
const dayKey = () => new Date().toISOString().slice(0, 10);
function readPaid(): number {
  try {
    const j = JSON.parse(localStorage.getItem(PAY_KEY) || "{}");
    return j.day === dayKey() ? Number(j.paid) || 0 : 0;
  } catch {
    return 0;
  }
}
function writePaid(paid: number) {
  try {
    localStorage.setItem(PAY_KEY, JSON.stringify({ day: dayKey(), paid }));
  } catch {
    /* private mode */
  }
}

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (g) draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function plankTexture() {
  const t = canvasTex(256, 256, (g) => {
    g.fillStyle = "#b8916a";
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 8; i++) {
      const y = i * 32;
      const l = 0.86 + ((i * 37) % 11) / 60;
      g.fillStyle = `rgb(${Math.round(196 * l)},${Math.round(160 * l)},${Math.round(118 * l)})`;
      g.fillRect(0, y + 1, 256, 30);
      g.fillStyle = "rgba(60,38,20,0.55)";
      g.fillRect(0, y, 256, 2);
      g.fillStyle = "rgba(90,60,30,0.18)";
      for (let k = 0; k < 6; k++) g.fillRect(((i * 53 + k * 41) % 256), y + 6 + ((k * 7) % 20), 30 + ((k * 13) % 40), 1);
      g.fillStyle = "rgba(40,30,20,0.6)";
      g.fillRect(((i * 97) % 200) + 20, y + 8, 3, 3);
      g.fillRect(((i * 97) % 200) + 20, y + 22, 3, 3);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function signTex(text: string, sub: string, fg: string, bg: string, w = 512, h = 128) {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = fg;
    g.lineWidth = 6;
    g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = fg;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = `900 ${Math.round(h * (sub ? 0.42 : 0.55))}px "Trebuchet MS", system-ui, sans-serif`;
    g.fillText(text, w / 2, sub ? h * 0.42 : h / 2);
    if (sub) {
      g.font = `700 ${Math.round(h * 0.17)}px "Trebuchet MS", system-ui, sans-serif`;
      g.fillText(sub, w / 2, h * 0.78);
    }
  });
}

function stripeTex(a: string, b: string, n: number, scallop: boolean) {
  return canvasTex(512, 128, (g) => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = i % 2 ? b : a;
      g.fillRect((i * 512) / n, 0, 512 / n + 1, 128);
    }
    if (scallop) {
      g.globalCompositeOperation = "destination-out";
      for (let i = 0; i < n; i++) {
        g.beginPath();
        g.arc(((i + 0.5) * 512) / n, 128, 512 / n / 2, 0, Math.PI * 2);
        g.fill();
      }
    }
  });
}

const tmpColor = new THREE.Color();
function paint(g: THREE.BufferGeometry, hex: number | string) {
  tmpColor.set(hex as THREE.ColorRepresentation);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = tmpColor.r;
    arr[i * 3 + 1] = tmpColor.g;
    arr[i * 3 + 2] = tmpColor.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  return g;
}

const UP = new THREE.Vector3(0, 1, 0);
/** A cylinder from a to b. */
function rod(ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, seg = 6) {
  const a = new THREE.Vector3(ax, ay, az);
  const b = new THREE.Vector3(bx, by, bz);
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1);
  const q = new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize());
  g.applyQuaternion(q);
  g.translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
  return g;
}
function box(w: number, h: number, d: number, x: number, y: number, z: number, rotY = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  return g;
}

/** Strip to the attributes every merged part shares. */
function norm(g: THREE.BufferGeometry) {
  const out = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(out.attributes)) if (k !== "position" && k !== "normal" && k !== "uv" && k !== "color") out.deleteAttribute(k);
  if (!out.attributes.uv) out.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(out.attributes.position.count * 2), 2));
  return out;
}
function merge(parts: THREE.BufferGeometry[]) {
  const m = mergeGeometries(parts.map(norm), false)!;
  for (const p of parts) p.dispose();
  m.computeBoundingSphere();
  return m;
}

// ---------------------------------------------------------------------------

export function buildPier(host: PierHost, opts: { lowDetail?: boolean } = {}): Pier {
  const low = !!opts.lowDetail;
  const group = new THREE.Group();
  group.name = "vibe-pier";
  const boxes: WorldBox[] = [];
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);

  const planks = keep(plankTexture());
  const wood = keep(new THREE.MeshStandardMaterial({ map: planks, roughness: 0.9, color: 0xe8d2b0 }));
  const painted = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.05 }));
  const dot = softDot();
  if (dot) keep(dot);
  const bulbMat = keep(
    new THREE.PointsMaterial({ size: low ? 0.55 : 0.45, map: dot ?? undefined, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }),
  );
  // The wheel is seen from the whole west side of the city: bigger bulbs.
  const wheelBulbMat = keep(bulbMat.clone());
  wheelBulbMat.size = low ? 1.3 : 1.1;
  const globeMat = keep(new THREE.MeshStandardMaterial({ color: 0xfff4d6, emissive: 0xffd58a, emissiveIntensity: 0.25, roughness: 0.4 }));

  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, hex: number | string) => parts.push(paint(g, hex));
  const globes: THREE.BufferGeometry[] = [];

  // Static bulbs (arch, booths, lamps): positions and two colours to chase between.
  const sBulbs: number[] = [];
  const sCols: number[] = [];
  const bulb = (x: number, y: number, z: number, hex: number) => {
    tmpColor.set(hex);
    sBulbs.push(x, y, z);
    sCols.push(tmpColor.r, tmpColor.g, tmpColor.b);
  };
  const BULB_A = [0xffd36e, 0xff6fb5, 0x7af0ff, 0xb98bff, 0x9dff8a];

  // ---- Decks -------------------------------------------------------------
  const deckParts: THREE.BufferGeometry[] = [];
  const slab = (x0: number, x1: number, z0: number, z1: number) => {
    boxes.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, base: DECK - 0.4, height: DECK });
    const w = x1 - x0;
    const d = z1 - z0;
    const g = new THREE.BoxGeometry(w, 0.32, d);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    const pos = g.attributes.position as THREE.BufferAttribute;
    // Planks run across the walk: one 2 m tile is eight planks.
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getZ(i) + z0) / 4, (pos.getX(i) + x0) / 2);
    g.translate((x0 + x1) / 2, DECK - 0.16, (z0 + z1) / 2);
    deckParts.push(g);
  };
  slab(WALK.x0 - 0.5, WALK.x1, WALK.z0, WALK.z1);
  slab(HEAD.x0, HEAD.x1, HEAD.z0, HEAD.z1);
  // The ramp from the road: a slope drawn over thin collision steps, the
  // marina's recipe (each step 0.15 m, overlapping the deck, no slot).
  {
    const N = 10;
    const run = RAMP_X1 - RAMP_X0;
    for (let i = 0; i < N; i++) {
      const top = DECK * ((i + 1) / N);
      const xHi = RAMP_X1 - (i * run) / N;
      boxes.push({ minX: RAMP_X0 - 0.5, maxX: xHi, minZ: PIER_Z - RAMP_HALF, maxZ: PIER_Z + RAMP_HALF, base: -1, height: top });
    }
    const len = Math.hypot(run, DECK);
    const s = new THREE.BoxGeometry(len, 0.3, RAMP_HALF * 2);
    const uv = s.attributes.uv as THREE.BufferAttribute;
    const pos = s.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getZ(i) / 4, pos.getX(i) / 2);
    s.rotateZ(Math.atan2(DECK, run));
    s.translate((RAMP_X0 + RAMP_X1) / 2, DECK / 2 - 0.12, PIER_Z);
    deckParts.push(s);
    for (const sd of [-1, 1]) add(box(run, 1.0, 0.25, (RAMP_X0 + RAMP_X1) / 2, DECK / 2 - 0.5, PIER_Z + sd * (RAMP_HALF + 0.12)), 0x8a6a4a);
  }
  const deckMesh = new THREE.Mesh(merge(deckParts), wood);
  deckMesh.receiveShadow = true;
  deckMesh.name = "pier-deck";
  group.add(deckMesh);

  // ---- Pilings ------------------------------------------------------------
  const PILE = 0x5a4430;
  const piles: Array<[number, number]> = [];
  for (let x = WALK.x1 - 2; x > WALK.x0; x -= 6) piles.push([x, WALK.z0 + 0.3], [x, WALK.z1 - 0.3], [x, PIER_Z]);
  for (let x = HEAD.x1; x >= HEAD.x0; x -= 6.5) for (let z = HEAD.z0 + 0.3; z <= HEAD.z1; z += 7) piles.push([x, z]);
  for (const [x, z] of piles) add(new THREE.CylinderGeometry(0.26, 0.3, DECK + 7, low ? 5 : 7).translate(x, (DECK - 7) / 2 - 0.3, z), PILE);
  // Cross-bracing under the boardwalk, which is what makes a pier read as a pier from the beach.
  for (let x = WALK.x1 - 2; x > WALK.x0 + 6; x -= 6) {
    add(rod(x, DECK - 0.5, WALK.z0 + 0.3, x - 6, -1.6, WALK.z0 + 0.3, 0.09, 4), PILE);
    add(rod(x, DECK - 0.5, WALK.z1 - 0.3, x - 6, -1.6, WALK.z1 - 0.3, 0.09, 4), PILE);
  }

  // ---- Railings -----------------------------------------------------------
  const RAIL = 0xf5f1e8;
  const rail = (x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.round(len / 2.4));
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      add(box(0.14, RAIL_H, 0.14, x0 + (x1 - x0) * t, DECK + RAIL_H / 2, z0 + (z1 - z0) * t), RAIL);
    }
    add(rod(x0, DECK + RAIL_H, z0, x1, DECK + RAIL_H, z1, 0.06, 5), RAIL);
    add(rod(x0, DECK + RAIL_H * 0.5, z0, x1, DECK + RAIL_H * 0.5, z1, 0.035, 4), RAIL);
    boxes.push({ minX: Math.min(x0, x1) - 0.12, maxX: Math.max(x0, x1) + 0.12, minZ: Math.min(z0, z1) - 0.12, maxZ: Math.max(z0, z1) + 0.12, base: DECK, height: DECK + RAIL_H });
  };
  // Boardwalk sides (the booths stand against the south rail).
  rail(WALK.x1, WALK.z0, WALK.x0, WALK.z0);
  rail(WALK.x1, WALK.z1, WALK.x0, WALK.z1);
  // The land end, either side of the ramp.
  rail(WALK.x1, WALK.z0, WALK.x1, PIER_Z - RAMP_HALF);
  rail(WALK.x1, PIER_Z + RAMP_HALF, WALK.x1, WALK.z1);
  // The head: open where the boardwalk joins it.
  rail(HEAD.x1, HEAD.z0, HEAD.x1, WALK.z0);
  rail(HEAD.x1, WALK.z1, HEAD.x1, HEAD.z1);
  // A gap at x -318 to -330 leads north to the Vibe Coaster's deck.
  rail(HEAD.x1, HEAD.z0, -318, HEAD.z0);
  rail(-330, HEAD.z0, HEAD.x0, HEAD.z0);
  rail(HEAD.x1, HEAD.z1, HEAD.x0, HEAD.z1);
  rail(HEAD.x0, HEAD.z0, HEAD.x0, HEAD.z1);

  // ---- Lamps --------------------------------------------------------------
  const lamp = (x: number, z: number) => {
    add(new THREE.CylinderGeometry(0.07, 0.1, 4.2, 6).translate(x, DECK + 2.1, z), 0x23313a);
    add(new THREE.CylinderGeometry(0.18, 0.18, 0.12, 8).translate(x, DECK + 4.22, z), 0x23313a);
    globes.push(new THREE.SphereGeometry(0.28, 10, 8).translate(x, DECK + 4.5, z));
  };
  for (let x = WALK.x1 - 6; x > WALK.x0; x -= 18) {
    lamp(x, WALK.z1 - 0.5);
    lamp(x, WALK.z0 + 0.5);
  }
  for (const [x, z] of [
    [HEAD.x0 + 1, HEAD.z0 + 1],
    [HEAD.x0 + 1, HEAD.z1 - 1],
    [HEAD.x1 - 1, HEAD.z0 + 1],
    [HEAD.x1 - 1, HEAD.z1 - 1],
    [HEAD.x0 + 1, PIER_Z],
  ])
    lamp(x, z);

  // ---- Entrance arch ------------------------------------------------------
  const ARCH_X = WALK.x1 - 1.2;
  const signs: THREE.Mesh[] = [];
  const signPlane = (t: THREE.Texture, w: number, h: number, x: number, y: number, z: number, yaw: number) => {
    keep(t);
    const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, h)), keep(new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide, toneMapped: false })));
    m.position.set(x, y, z);
    m.rotation.y = yaw;
    group.add(m);
    signs.push(m);
    return m;
  };
  for (const s of [-1, 1]) {
    const z = PIER_Z + s * (RAMP_HALF + 0.6);
    add(box(0.9, 7.2, 0.9, ARCH_X, DECK + 3.6, z), 0x1f6f8b);
    add(box(1.2, 0.5, 1.2, ARCH_X, DECK + 7.4, z), 0xf4d35e);
    boxes.push({ minX: ARCH_X - 0.45, maxX: ARCH_X + 0.45, minZ: z - 0.45, maxZ: z + 0.45, base: DECK, height: DECK + 7.2 });
  }
  add(box(0.4, 0.4, RAMP_HALF * 2 + 2.2, ARCH_X, DECK + 7.0, PIER_Z), 0x1f6f8b);
  signPlane(signTex("VIBE PIER", "RIDES · GAMES · SUNSETS", "#fff6d8", "#d1495b", 640, 180), 10.4, 2.9, ARCH_X + 0.25, DECK + 5.4, PIER_Z, Math.PI / 2);
  for (let k = 0; k <= 26; k++) {
    const z = PIER_Z - 5.4 + (10.8 * k) / 26;
    bulb(ARCH_X + 0.35, DECK + 6.95, z, BULB_A[k % 2]);
    bulb(ARCH_X + 0.35, DECK + 3.85, z, BULB_A[k % 2]);
  }

  // ---- Benches and the taffy cart (north rail) -----------------------------
  const bench = (x: number, z: number) => {
    add(box(2.2, 0.08, 0.5, x, DECK + 0.48, z), 0x8b5a2b);
    add(box(2.2, 0.5, 0.08, x, DECK + 0.78, z + 0.26), 0x8b5a2b);
    for (const s of [-1, 1]) add(box(0.08, 0.48, 0.5, x + s * 0.95, DECK + 0.24, z), 0x2b2b2b);
    boxes.push({ minX: x - 1.1, maxX: x + 1.1, minZ: z - 0.25, maxZ: z + 0.3, base: DECK, height: DECK + 0.52 });
  };
  for (const x of [-208, -232, -262, -286]) bench(x, WALK.z1 - 0.9);
  const TAFFY = { x: -248, z: WALK.z1 - 2.2 };
  add(box(2.6, 1.0, 1.3, TAFFY.x, DECK + 0.75, TAFFY.z), 0xff8fab);
  add(box(2.7, 0.08, 1.4, TAFFY.x, DECK + 1.28, TAFFY.z), 0xffffff);
  for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.3, 0.3, 0.12, 10).rotateX(Math.PI / 2).translate(TAFFY.x + s * 0.8, DECK + 0.3, TAFFY.z - 0.7), 0x333333);
  add(new THREE.CylinderGeometry(0.035, 0.035, 2.2, 5).translate(TAFFY.x, DECK + 2.3, TAFFY.z), 0xdddddd);
  add(new THREE.ConeGeometry(1.7, 0.7, 12).translate(TAFFY.x, DECK + 3.5, TAFFY.z), 0xfff1a8);
  for (let k = 0; k < 6; k++) add(new THREE.SphereGeometry(0.11, 6, 5).translate(TAFFY.x - 1 + k * 0.4, DECK + 1.42, TAFFY.z), ["#ff5d8f", "#ffd166", "#06d6a0", "#118ab2", "#ef476f", "#f78c6b"][k]);
  boxes.push({ minX: TAFFY.x - 1.3, maxX: TAFFY.x + 1.3, minZ: TAFFY.z - 0.65, maxZ: TAFFY.z + 0.65, base: DECK, height: DECK + 1.3 });

  // ---- Booths -------------------------------------------------------------
  interface BoothRig {
    b: Booth;
    back: number;
  }
  const rigs: BoothRig[] = [];
  const awningMats: THREE.Material[] = [];
  for (const b of BOOTHS) {
    const back = b.z - BOOTH_D;
    rigs.push({ b, back });
    const WOOD = 0x6b4a2f;
    add(box(BOOTH_W, 2.8, 0.16, b.x, DECK + 1.4, back + 0.08), 0xfdf0d5);
    for (const s of [-1, 1]) add(box(0.16, 2.8, BOOTH_D, b.x + s * (BOOTH_W / 2 - 0.08), DECK + 1.4, back + BOOTH_D / 2), 0xfdf0d5);
    add(box(BOOTH_W, COUNTER_H, 0.55, b.x, DECK + COUNTER_H / 2, b.z - 0.27), b.awning[0]);
    add(box(BOOTH_W + 0.1, 0.07, 0.7, b.x, DECK + COUNTER_H + 0.03, b.z - 0.27), WOOD);
    for (const s of [-1, 1]) add(box(0.14, 3.0, 0.14, b.x + s * (BOOTH_W / 2 - 0.07), DECK + 1.5, b.z - 0.07), WOOD);
    add(box(BOOTH_W, 0.12, BOOTH_D + 0.2, b.x, DECK + 3.0, back + BOOTH_D / 2), WOOD);
    // The awning: a striped, scalloped sheet sloping out over the counter.
    {
      const t = keep(stripeTex(b.awning[0], b.awning[1], 14, true));
      const m = keep(new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8 }));
      awningMats.push(m);
      const g = keep(new THREE.PlaneGeometry(BOOTH_W + 0.4, 1.5));
      const aw = new THREE.Mesh(g, m);
      aw.position.set(b.x, DECK + 2.72, b.z + 0.62);
      aw.rotation.x = -Math.PI / 2 + 0.55;
      group.add(aw);
    }
    signPlane(signTex(b.name.toUpperCase(), "3 THROWS · 2 HITS WINS", "#2b2d42", "#fff7e0", 512, 128), 4.2, 1.05, b.x, DECK + 3.6, b.z - 0.05, 0);
    // Prizes hanging on the side walls: big plush in the booth's colours.
    const plush = ["#ff8fab", "#9bf6ff", "#fdffb6", "#caffbf", "#bdb2ff", "#ffc6ff"];
    for (const s of [-1, 1])
      for (let k = 0; k < 3; k++) {
        const px = b.x + s * (BOOTH_W / 2 - 0.45);
        const pz = back + 0.9 + k * 1.15;
        add(new THREE.SphereGeometry(0.34, 10, 8).scale(1, 1.15, 0.9).translate(px, DECK + 2.0, pz), plush[(k + (s > 0 ? 3 : 0)) % 6]);
        add(new THREE.SphereGeometry(0.22, 8, 6).translate(px, DECK + 2.55, pz), plush[(k + (s > 0 ? 3 : 0)) % 6]);
      }
    for (let k = 0; k <= 14; k++) bulb(b.x - BOOTH_W / 2 + (BOOTH_W * k) / 14, DECK + 3.12, b.z + 0.05, BULB_A[(k + BOOTHS.indexOf(b)) % BULB_A.length]);
    // The game's furniture.
    if (b.id === "rings") {
      for (let r = 0; r < 3; r++) {
        add(box(BOOTH_W - 2.2, 0.35 + r * 0.35, 0.8, b.x, DECK + 0.6 + r * 0.17, back + 0.7 + r * 0.8), 0xc9a227);
        for (let c = 0; c < 3; c++) {
          const bx = b.x - 1.4 + c * 1.4;
          const by = DECK + 0.78 + r * 0.35 + 0.2;
          const bz = back + 2.3 - r * 0.8;
          add(new THREE.CylinderGeometry(0.11, 0.11, 0.32, 8).translate(bx, by, bz), 0x2d6a4f);
          add(new THREE.CylinderGeometry(0.04, 0.07, 0.2, 6).translate(bx, by + 0.26, bz), 0x2d6a4f);
        }
      }
    } else if (b.id === "bottles") {
      add(box(1.6, 0.12, 0.7, b.x, DECK + 1.2, back + 1.4), 0x8b5a2b);
      add(box(0.25, 1.2, 0.25, b.x, DECK + 0.6, back + 1.4), 0x8b5a2b);
      // Canvas backdrop so a ball that misses has something to thud into.
      add(box(BOOTH_W - 0.4, 2.2, 0.06, b.x, DECK + 1.5, back + 0.25), 0x14213d);
    } else {
      add(box(BOOTH_W - 1.2, 0.6, 2.6, b.x, DECK + 0.3, back + 2.2), 0x1d70b8);
      add(box(BOOTH_W - 1.6, 0.04, 2.2, b.x, DECK + 0.6, back + 2.2), 0x6fd3ff);
    }
    boxes.push({ minX: b.x - BOOTH_W / 2, maxX: b.x + BOOTH_W / 2, minZ: back, maxZ: b.z, base: DECK, height: DECK + 3.06 });
  }

  // ---- Sunset Wheel: the fixed parts ---------------------------------------
  const AXLE_Y = DECK + WHEEL.axle;
  const LEG_X = WHEEL.half + 1.0;
  const STEEL = 0xf3f6f8;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const fx = WHEEL.x + sx * (LEG_X + 0.8);
      const fz = WHEEL.z + sz * 9.5;
      add(rod(WHEEL.x + sx * LEG_X, AXLE_Y, WHEEL.z, fx, DECK, fz, 0.32, 8), STEEL);
      add(box(1.4, 0.5, 1.4, fx, DECK + 0.25, fz), 0x9aa5ad);
      boxes.push({ minX: fx - 0.7, maxX: fx + 0.7, minZ: fz - 0.7, maxZ: fz + 0.7, base: DECK, height: DECK + 2.5 });
    }
  for (const sx of [-1, 1]) {
    add(rod(WHEEL.x + sx * LEG_X, DECK + 6, WHEEL.z - 7.6, WHEEL.x + sx * LEG_X, DECK + 6, WHEEL.z + 7.6, 0.13, 6), STEEL);
  }
  add(rod(WHEEL.x - LEG_X - 0.3, AXLE_Y, WHEEL.z, WHEEL.x + LEG_X + 0.3, AXLE_Y, WHEEL.z, 0.45, 12), 0xd1495b);
  // Boarding platform under the bottom gondola, with steps up from the east.
  add(box(3.4, 0.5, 3.4, WHEEL.x, DECK + 0.25, WHEEL.z), 0x2b4c7e);
  add(box(1.2, 0.25, 3.0, WHEEL.x + 2.3, DECK + 0.125, WHEEL.z), 0x2b4c7e);
  // Ticket kiosk.
  {
    const kx = WHEEL_GATE.x + 2.5;
    const kz = WHEEL.z - 4.2;
    add(box(2.0, 2.4, 2.0, kx, DECK + 1.2, kz), 0xd1495b);
    add(box(2.4, 0.2, 2.4, kx, DECK + 2.5, kz), 0xfdf0d5);
    boxes.push({ minX: kx - 1, maxX: kx + 1, minZ: kz - 1, maxZ: kz + 1, base: DECK, height: DECK + 2.6 });
    signPlane(signTex("SUNSET WHEEL", "ONE FULL TURN", "#fff6d8", "#2b4c7e", 512, 128), 2.6, 0.65, kx + 1.05, DECK + 3.0, kz, Math.PI / 2);
  }

  // ---- Seaside Carousel: the fixed drum -----------------------------------
  add(new THREE.CylinderGeometry(CAROUSEL.r + 0.35, CAROUSEL.r + 0.5, 0.55, 40).translate(CAROUSEL.x, DECK + 0.275, CAROUSEL.z), 0x7b2d26);
  boxes.push({ minX: CAROUSEL.x - 1.6, maxX: CAROUSEL.x + 1.6, minZ: CAROUSEL.z - 1.6, maxZ: CAROUSEL.z + 1.6, base: DECK, height: DECK + 6 });
  // The drum is a step you can stand on, a square inside the circle.
  {
    const h = (CAROUSEL.r + 0.3) * 0.7;
    boxes.push({ minX: CAROUSEL.x - h, maxX: CAROUSEL.x + h, minZ: CAROUSEL.z - h, maxZ: CAROUSEL.z + h, base: DECK, height: DECK + 0.55 });
  }

  const staticMesh = new THREE.Mesh(merge(parts), painted);
  staticMesh.castShadow = !low;
  staticMesh.receiveShadow = true;
  staticMesh.name = "pier-static";
  group.add(staticMesh);
  const globeMesh = new THREE.Mesh(merge(globes.map((g) => paint(g, 0xffffff))), globeMat);
  group.add(globeMesh);

  const sBulbGeo = keep(new THREE.BufferGeometry());
  sBulbGeo.setAttribute("position", new THREE.Float32BufferAttribute(sBulbs, 3));
  const sBulbBase = new Float32Array(sCols);
  sBulbGeo.setAttribute("color", new THREE.Float32BufferAttribute(sCols.slice(), 3));
  sBulbGeo.computeBoundingSphere();
  const sBulbPts = new THREE.Points(sBulbGeo, bulbMat);
  group.add(sBulbPts);

  // ---- Sunset Wheel: the turning parts -------------------------------------
  const wheel = new THREE.Group();
  wheel.position.set(WHEEL.x, AXLE_Y, WHEEL.z);
  group.add(wheel);
  const wBulbs: number[] = [];
  const wCols: number[] = [];
  {
    const wp: THREE.BufferGeometry[] = [];
    const R = WHEEL.r;
    for (const sx of [-1, 1]) {
      const x = sx * WHEEL.half;
      wp.push(paint(new THREE.TorusGeometry(R, 0.26, 6, low ? 48 : 72).rotateY(Math.PI / 2).translate(x, 0, 0), STEEL));
      wp.push(paint(new THREE.TorusGeometry(R * 0.62, 0.14, 5, 48).rotateY(Math.PI / 2).translate(x, 0, 0), STEEL));
      const n = WHEEL.gondolas * 2;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        wp.push(paint(rod(x, 0, 0, x, -Math.cos(a) * R, Math.sin(a) * R, 0.1, 5), 0xe9edf0));
        for (let j = 1; j <= 5; j++) {
          const rr = (R * j) / 5.4;
          wBulbs.push(x * 1.12, -Math.cos(a) * rr, Math.sin(a) * rr);
        }
      }
      const m = low ? 48 : 72;
      for (let k = 0; k < m; k++) {
        const a = (k / m) * Math.PI * 2;
        wBulbs.push(x * 1.12, -Math.cos(a) * (R + 0.05), Math.sin(a) * (R + 0.05));
      }
    }
    for (let i = 0; i < WHEEL.gondolas; i++) {
      const a = (i / WHEEL.gondolas) * Math.PI * 2;
      wp.push(paint(rod(-WHEEL.half, -Math.cos(a) * WHEEL.r, Math.sin(a) * WHEEL.r, WHEEL.half, -Math.cos(a) * WHEEL.r, Math.sin(a) * WHEEL.r, 0.09, 5), 0xd1495b));
    }
    wp.push(paint(new THREE.CylinderGeometry(1.4, 1.4, WHEEL.half * 2 + 0.3, 16).rotateZ(Math.PI / 2), 0xd1495b));
    const wm = new THREE.Mesh(merge(wp), painted);
    wm.castShadow = !low;
    wheel.add(wm);
    const n = wBulbs.length / 3;
    for (let k = 0; k < n; k++) {
      tmpColor.set(BULB_A[k % BULB_A.length]);
      wCols.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
  }
  const wBulbGeo = keep(new THREE.BufferGeometry());
  wBulbGeo.setAttribute("position", new THREE.Float32BufferAttribute(wBulbs, 3));
  wBulbGeo.setAttribute("color", new THREE.Float32BufferAttribute(wCols.slice(), 3));
  wBulbGeo.computeBoundingSphere();
  const wBulbBase = new Float32Array(wCols);
  wheel.add(new THREE.Points(wBulbGeo, wheelBulbMat));

  // Gondolas: an instanced tub-and-canopy (tinted) and an instanced frame (white).
  const GONDOLA_COLS = ["#ef476f", "#ffd166", "#06d6a0", "#118ab2", "#f78c6b", "#9b5de5"];
  const gBodyGeo = keep(
    merge([
      paint(new THREE.CylinderGeometry(1.05, 0.95, 0.85, 14).translate(0, 0.425, 0), 0xffffff),
      paint(new THREE.ConeGeometry(1.3, 0.55, 14).translate(0, 2.3, 0), 0xffffff),
    ]),
  );
  const gFrameGeo = keep(
    merge([
      paint(new THREE.CylinderGeometry(1.08, 1.08, 0.12, 14).translate(0, 0.86, 0), 0xffffff),
      ...[0, 1, 2, 3].map((k) => {
        const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
        return paint(new THREE.CylinderGeometry(0.04, 0.04, 1.2, 5).translate(Math.cos(a) * 0.95, 1.45, Math.sin(a) * 0.95), 0xffffff);
      }),
      paint(new THREE.CylinderGeometry(0.06, 0.06, 0.4, 5).translate(0, WHEEL.hang - 0.2, 0), 0xffffff),
    ]),
  );
  const gMatBody = keep(new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.1 }));
  const gMatFrame = keep(new THREE.MeshStandardMaterial({ color: 0xf6f6f6, roughness: 0.4, metalness: 0.3 }));
  const gBody = new THREE.InstancedMesh(gBodyGeo, gMatBody, WHEEL.gondolas);
  const gFrame = new THREE.InstancedMesh(gFrameGeo, gMatFrame, WHEEL.gondolas);
  gBody.castShadow = !low;
  for (let i = 0; i < WHEEL.gondolas; i++) gBody.setColorAt(i, tmpColor.set(GONDOLA_COLS[i % GONDOLA_COLS.length]));
  gBody.frustumCulled = gFrame.frustumCulled = false;
  group.add(gBody, gFrame);

  // ---- Seaside Carousel: the turning parts ----------------------------------
  const carousel = new THREE.Group();
  carousel.position.set(CAROUSEL.x, DECK, CAROUSEL.z);
  group.add(carousel);
  const cBulbs: number[] = [];
  const cCols: number[] = [];
  {
    const cp: THREE.BufferGeometry[] = [];
    cp.push(paint(new THREE.CylinderGeometry(CAROUSEL.r, CAROUSEL.r, 0.12, 40).translate(0, 0.61, 0), 0xf2e3c6));
    cp.push(paint(new THREE.CylinderGeometry(1.4, 1.4, 4.0, 12).translate(0, 2.6, 0), 0xf4d35e));
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      cp.push(paint(box(0.7, 3.2, 0.08, Math.cos(a) * 1.43, 2.6, Math.sin(a) * 1.43, -a + Math.PI / 2), k % 2 ? 0xd1495b : 0x8ecae6));
    }
    cp.push(paint(new THREE.CylinderGeometry(CAROUSEL.r + 0.6, CAROUSEL.r + 0.6, 0.6, 40, 1).translate(0, 4.9, 0), 0xd1495b));
    for (let i = 0; i < CAROUSEL.horses; i++) {
      const a = (i / CAROUSEL.horses) * Math.PI * 2;
      const rr = i % 2 ? CAROUSEL.r - 2.2 : CAROUSEL.r - 4.4;
      cp.push(paint(new THREE.CylinderGeometry(0.05, 0.05, 4.2, 6).translate(Math.cos(a) * rr, 2.7, -Math.sin(a) * rr), 0xe9c46a));
    }
    const cm = new THREE.Mesh(merge(cp), painted);
    cm.castShadow = !low;
    carousel.add(cm);
    const t = keep(stripeTex("#d1495b", "#fdf0d5", 24, false));
    const canopy = new THREE.Mesh(keep(new THREE.ConeGeometry(CAROUSEL.r + 0.8, 2.6, 24, 1)), keep(new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 })));
    canopy.position.y = 6.5;
    carousel.add(canopy);
    const top = new THREE.Mesh(keep(new THREE.SphereGeometry(0.35, 10, 8)), globeMat);
    top.position.y = 7.95;
    carousel.add(top);
    for (let k = 0; k < 56; k++) {
      const a = (k / 56) * Math.PI * 2;
      cBulbs.push(Math.cos(a) * (CAROUSEL.r + 0.65), 4.9, Math.sin(a) * (CAROUSEL.r + 0.65));
      tmpColor.set(k % 2 ? 0xffd36e : 0xfff4e0);
      cCols.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
  }
  const cBulbGeo = keep(new THREE.BufferGeometry());
  cBulbGeo.setAttribute("position", new THREE.Float32BufferAttribute(cBulbs, 3));
  cBulbGeo.setAttribute("color", new THREE.Float32BufferAttribute(cCols.slice(), 3));
  cBulbGeo.computeBoundingSphere();
  const cBulbBase = new Float32Array(cCols);
  carousel.add(new THREE.Points(cBulbGeo, bulbMat));

  // Horses face +z, the saddle's top at y = 0.
  const horseGeo = keep(
    merge([
      paint(new THREE.SphereGeometry(0.5, 12, 8).scale(0.7, 0.72, 1.55).translate(0, -0.3, 0), 0xffffff),
      paint(box(0.3, 0.8, 0.34, 0, 0.12, 0.62).rotateX(0), 0xffffff),
      paint(box(0.28, 0.32, 0.62, 0, 0.5, 0.92), 0xffffff),
      paint(box(0.12, 0.16, 0.2, 0, 0.46, 1.25), 0x333333),
      paint(box(0.06, 0.62, 0.42, 0, 0.36, 0.42), 0x3a2a1a),
      paint(rod(0.2, -0.45, 0.45, 0.2, -1.1, 0.85, 0.06, 5), 0xffffff),
      paint(rod(-0.2, -0.45, 0.45, -0.2, -1.0, 0.95, 0.06, 5), 0xffffff),
      paint(rod(0.2, -0.45, -0.45, 0.2, -1.05, -0.7, 0.06, 5), 0xffffff),
      paint(rod(-0.2, -0.45, -0.45, -0.2, -1.1, -0.6, 0.06, 5), 0xffffff),
      paint(rod(0, -0.15, -0.75, 0, -0.75, -1.1, 0.08, 5), 0x3a2a1a),
      paint(box(0.5, 0.08, 0.55, 0, 0.0, -0.02), 0xd1495b),
    ]),
  );
  const horseMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.15 }));
  const horses = new THREE.InstancedMesh(horseGeo, horseMat, CAROUSEL.horses);
  const HORSE_COLS = ["#ffffff", "#f6e7cb", "#ffd6e0", "#d8f3dc", "#cde7ff", "#2b2b2b"];
  for (let i = 0; i < CAROUSEL.horses; i++) horses.setColorAt(i, tmpColor.set(HORSE_COLS[i % HORSE_COLS.length]));
  horses.castShadow = !low;
  horses.frustumCulled = false;
  group.add(horses);

  // ---- Game pieces --------------------------------------------------------
  const ringGeo = keep(new THREE.TorusGeometry(0.17, 0.035, 6, 16).rotateX(Math.PI / 2));
  const ballGeo = keep(new THREE.SphereGeometry(0.1, 10, 8));
  const ringMat = keep(new THREE.MeshStandardMaterial({ color: 0xff3d7f, roughness: 0.4, emissive: 0x401020 }));
  const ballMat = keep(new THREE.MeshStandardMaterial({ color: 0xf1faee, roughness: 0.5 }));
  const rigOf = (id: BoothId) => rigs.find((r) => r.b.id === id)!;

  // Milk bottles: six, stacked 3-2-1, knocked over by hits.
  const bottleGeo = keep(
    merge([
      paint(new THREE.CylinderGeometry(0.11, 0.12, 0.3, 10).translate(0, 0.15, 0), 0xffffff),
      paint(new THREE.CylinderGeometry(0.06, 0.1, 0.12, 10).translate(0, 0.36, 0), 0xffffff),
      paint(new THREE.CylinderGeometry(0.122, 0.122, 0.06, 10).translate(0, 0.14, 0), 0xe63946),
    ]),
  );
  const bottleMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3 }));
  const bottles = new THREE.InstancedMesh(bottleGeo, bottleMat, 6);
  bottles.frustumCulled = false;
  group.add(bottles);
  const bottleHome = (k: number) => {
    const r = rigOf("bottles");
    const row = k < 3 ? 0 : k < 5 ? 1 : 2;
    const col = k < 3 ? k : k < 5 ? k - 3 : 0;
    const n = 3 - row;
    return new THREE.Vector3(r.b.x + (col - (n - 1) / 2) * 0.26, DECK + 1.26 + row * 0.42, r.back + 1.4);
  };
  const bottleState = Array.from({ length: 6 }, () => ({ down: false, t: 0, dir: 1 }));

  // Ducks paddling round the trough.
  const duckGeo = keep(
    merge([
      paint(new THREE.SphereGeometry(0.16, 10, 8).scale(1, 0.8, 1.3), 0xffd60a),
      paint(new THREE.SphereGeometry(0.1, 8, 6).translate(0, 0.16, 0.13), 0xffd60a),
      paint(box(0.08, 0.04, 0.1, 0, 0.14, 0.26), 0xf77f00),
    ]),
  );
  const duckMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }));
  const DUCKS = 10;
  const ducks = new THREE.InstancedMesh(duckGeo, duckMat, DUCKS);
  ducks.frustumCulled = false;
  group.add(ducks);
  let duckPick: { k: number; t: number; prize: ReturnType<typeof duckPrize> } | null = null;

  interface Shot {
    mesh: THREE.Mesh;
    from: THREE.Vector3;
    to: THREE.Vector3;
    t: number;
    dur: number;
    hit: boolean;
    landed: boolean;
    stay: number;
  }
  const shots: Shot[] = [];
  const stuckRings: THREE.Mesh[] = [];

  // ---- State --------------------------------------------------------------
  let clock = 0;
  let night = false;
  let near: PierUi["near"] = null;
  let insidePier = false;
  let awake = false;
  let paidToday = readPaid();
  let game: (NonNullable<PierUi["game"]> & { booth: Booth; results: boolean[] }) | null = null;
  let ride: { kind: "wheel"; g: number; t0: number; topSaid: boolean } | { kind: "carousel"; h: number; t0: number } | null = null;
  let barkerAt = 0;
  let bulbTick = 0;

  const resetBottles = () => {
    for (const s of bottleState) {
      s.down = false;
      s.t = 0;
    }
  };
  const clearRings = () => {
    for (const m of stuckRings) group.remove(m);
    stuckRings.length = 0;
  };

  const startGame = (b: Booth, p: THREE.Vector3) => {
    if (b.id === "ducks") {
      if (duckPick) return;
      // The duck nearest the front of the trough comes up.
      let best = 0;
      let bestZ = -Infinity;
      const m = new THREE.Matrix4();
      const v = new THREE.Vector3();
      for (let k = 0; k < DUCKS; k++) {
        ducks.getMatrixAt(k, m);
        v.setFromMatrixPosition(m);
        if (v.z > bestZ) {
          bestZ = v.z;
          best = k;
        }
      }
      duckPick = { k: best, t: 0, prize: duckPrize(Math.random()) };
      host.sound?.("chime");
      return;
    }
    if (p) {
      /* stands where they are */
    }
    if (b.id === "bottles") resetBottles();
    else clearRings();
    game = {
      id: b.id,
      name: b.name,
      emoji: b.emoji,
      throwIdx: 0,
      throws: THROWS,
      hits: 0,
      t0: performance.now(),
      zone: ZONES[0],
      busy: false,
      over: false,
      booth: b,
      results: [],
    };
    if (clock - barkerAt > 25) {
      barkerAt = clock;
      host.say(pickLine(BARKER_LINES, clock), "🎪");
    }
  };

  const award = (prize: { name: string; emoji: string; big: boolean }, where: string) => {
    const n = payout(prize.big, paidToday);
    if (n > 0) {
      paidToday += n;
      writePaid(paidToday);
      host.earn(n, `${prize.emoji} You won ${prize.name} at ${where}!`);
    } else host.say(`You won ${prize.name}! (The prize coins are done for today.)`, prize.emoji);
    host.sound?.("win");
  };

  const throwNow = (p: THREE.Vector3) => {
    if (!game || game.busy || game.over) return;
    const meter = meterAt((performance.now() - game.t0) / 1000);
    const hit = isHit(meter, game.throwIdx);
    const b = game.booth;
    const r = rigOf(b.id);
    const from = new THREE.Vector3(p.x, p.y + 1.45, Math.min(p.z, b.z + 1.2));
    let to: THREE.Vector3;
    if (b.id === "rings") {
      const c = Math.floor(Math.random() * 3);
      const row = Math.floor(Math.random() * 3);
      const peg = new THREE.Vector3(b.x - 1.4 + c * 1.4, DECK + 0.78 + row * 0.35 + 0.46, r.back + 2.3 - row * 0.8);
      to = hit ? peg : peg.clone().add(new THREE.Vector3((Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 0.25), -0.25, 0.15));
    } else {
      const h = bottleHome(1).add(new THREE.Vector3(0, 0.45, 0));
      to = hit ? h : h.clone().add(new THREE.Vector3((Math.random() < 0.5 ? -1 : 1) * (0.7 + Math.random() * 0.6), 0.3 + Math.random() * 0.4, -1.0));
    }
    const mesh = new THREE.Mesh(b.id === "rings" ? ringGeo : ballGeo, b.id === "rings" ? ringMat : ballMat);
    mesh.position.copy(from);
    group.add(mesh);
    shots.push({ mesh, from, to, t: 0, dur: 0.75, hit, landed: false, stay: 0 });
    game.busy = true;
    host.sound?.("throw");
  };

  const land = (s: Shot) => {
    if (!game) return;
    const b = game.booth;
    game.results.push(s.hit);
    if (s.hit) game.hits++;
    host.sound?.(s.hit ? "hit" : "miss");
    if (b.id === "rings") {
      group.remove(s.mesh);
      const m = new THREE.Mesh(ringGeo, ringMat);
      m.position.copy(s.to);
      if (s.hit) m.position.y -= 0.32;
      else {
        m.position.y = DECK + 0.8;
        m.rotation.z = 0.3;
      }
      group.add(m);
      stuckRings.push(m);
    } else if (s.hit) {
      // Knock over the bottles the ball met: the top always, then a few.
      const order = [5, 3, 4, 1, 0, 2];
      const n = game.hits >= THROWS ? 6 : game.hits === 2 ? 5 : 3;
      for (let k = 0; k < n; k++) {
        const st = bottleState[order[k]];
        if (!st.down) {
          st.down = true;
          st.t = 0;
          st.dir = Math.random() < 0.5 ? -1 : 1;
        }
      }
    }
    game.throwIdx++;
    game.busy = false;
    if (game.throwIdx >= THROWS) {
      game.over = true;
      if (game.hits >= HITS_TO_WIN) award(gamePrize(game.hits, Math.random()), b.name);
      else host.say(`${game.hits} of ${THROWS}. So close! Press E to go again.`, b.emoji);
    } else {
      game.zone = ZONES[game.throwIdx];
      game.t0 = performance.now();
    }
  };

  const nearGate = (p: THREE.Vector3, g: { x: number; z: number }) => Math.hypot(p.x - g.x, p.z - g.z) < GATE_REACH && Math.abs(p.y - DECK) < 2.5;

  const findNear = (p: THREE.Vector3): PierUi["near"] => {
    if (ride || Math.abs(p.y - DECK) > 2.5 || !onPier(p.x, p.z)) return null;
    if (nearGate(p, WHEEL_GATE)) return { id: "wheel", name: "Sunset Wheel", emoji: "🎡", verb: "Ride the wheel" };
    if (nearGate(p, CAROUSEL_GATE)) return { id: "carousel", name: "Seaside Carousel", emoji: "🎠", verb: "Ride the carousel" };
    if (Math.hypot(p.x - TAFFY.x, p.z - (TAFFY.z - 1.5)) < 2.6) return { id: "taffy", name: "Taffy Cart", emoji: "🍬", verb: "Get a treat" };
    const b = nearestBooth(p.x, p.z);
    if (b) {
      if (game && game.booth === b && !game.over) return { id: b.id, name: b.name, emoji: b.emoji, verb: "Throw" };
      return { id: b.id, name: b.name, emoji: b.emoji, verb: game && game.booth === b ? "Play again" : b.verb };
    }
    return null;
  };

  const board = (kind: PierRide) => {
    game = null;
    if (kind === "wheel") {
      ride = { kind, g: bottomGondola(clock), t0: clock, topSaid: false };
      host.say(WHEEL_LINES.board, "🎡");
    } else {
      // The horse nearest the gate.
      let best = 0;
      let bestD = Infinity;
      for (let i = 0; i < CAROUSEL.horses; i++) {
        const h = horsePos(i, clock);
        const d = Math.hypot(h.x - CAROUSEL_GATE.x, h.z - CAROUSEL_GATE.z);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      ride = { kind, h: best, t0: clock };
      host.say(CAROUSEL_LINES.board, "🎠");
    }
    host.sound?.("chime");
  };

  const dropAt = (kind: PierRide) => (kind === "wheel" ? new THREE.Vector3(WHEEL_GATE.x + 0.5, DECK + 0.1, WHEEL_GATE.z + 1.5) : new THREE.Vector3(CAROUSEL_GATE.x + 0.8, DECK + 0.1, CAROUSEL_GATE.z));

  const seatOf = (): PierRideState | null => {
    if (!ride) return null;
    if (ride.kind === "wheel") {
      const g = gondolaPos(ride.g, clock);
      // Facing west, out to sea and the sun.
      return { x: g.x, y: g.y + 0.25, z: g.z, yaw: -Math.PI / 2, pose: "rest-bench", done: false };
    }
    const h = horsePos(ride.h, clock);
    return { x: h.x, y: h.y - 0.55, z: h.z, yaw: h.yaw, pose: "rest-ride", done: false };
  };

  const updateGondolas = () => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const s = new THREE.Vector3(1, 1, 1);
    const v = new THREE.Vector3();
    for (let i = 0; i < WHEEL.gondolas; i++) {
      const g = gondolaPos(i, clock);
      // A gentle swing, more on the way over the top.
      const a = gondolaAngle(i, clock);
      e.set(Math.sin(clock * 0.9 + i) * 0.03 + Math.sin(a) * 0.04, 0, 0);
      q.setFromEuler(e);
      v.set(g.x, g.y, g.z);
      m.compose(v, q, s);
      gBody.setMatrixAt(i, m);
      gFrame.setMatrixAt(i, m);
    }
    gBody.instanceMatrix.needsUpdate = true;
    gFrame.instanceMatrix.needsUpdate = true;
  };
  const updateHorses = () => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3(1, 1, 1);
    const v = new THREE.Vector3();
    for (let i = 0; i < CAROUSEL.horses; i++) {
      const h = horsePos(i, clock);
      q.setFromAxisAngle(UP, h.yaw);
      v.set(h.x, h.y, h.z);
      m.compose(v, q, s);
      horses.setMatrixAt(i, m);
    }
    horses.instanceMatrix.needsUpdate = true;
  };
  const updateBottles = (dt: number) => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const s = new THREE.Vector3(1, 1, 1);
    for (let k = 0; k < 6; k++) {
      const st = bottleState[k];
      const p = bottleHome(k);
      if (st.down) {
        st.t = Math.min(1, st.t + dt * 2.2);
        const f = st.t;
        e.set(-f * 1.5, 0, st.dir * f * 0.6);
        p.z -= f * 0.45;
        p.x += st.dir * f * 0.3;
        p.y = Math.max(DECK + 0.05, p.y - f * f * (p.y - DECK - 0.05));
      } else e.set(0, 0, 0);
      q.setFromEuler(e);
      m.compose(p, q, s);
      bottles.setMatrixAt(k, m);
    }
    bottles.instanceMatrix.needsUpdate = true;
  };
  const updateDucks = (dt: number) => {
    const r = rigOf("ducks");
    const cx = r.b.x;
    const cz = r.back + 2.2;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3(1, 1, 1);
    const v = new THREE.Vector3();
    if (duckPick) {
      duckPick.t += dt;
      if (duckPick.t > 1.4 && duckPick.t - dt <= 1.4) award(duckPick.prize, "Lucky Ducks");
      if (duckPick.t > 3.2) duckPick = null;
    }
    for (let k = 0; k < DUCKS; k++) {
      const a = (k / DUCKS) * Math.PI * 2 + clock * 0.35;
      v.set(cx + Math.cos(a) * 2.2, DECK + 0.66 + Math.sin(clock * 3 + k) * 0.015, cz + Math.sin(a) * 0.75);
      let yaw = a + Math.PI;
      let roll = 0;
      if (duckPick && duckPick.k === k) {
        const f = Math.min(1, duckPick.t / 0.8);
        v.y += f * 0.9;
        v.z += f * 0.6;
        roll = Math.min(1, Math.max(0, (duckPick.t - 0.7) / 0.5)) * Math.PI;
        yaw = 0;
      }
      q.setFromEuler(new THREE.Euler(roll, yaw, 0, "YXZ"));
      m.compose(v, q, s);
      ducks.setMatrixAt(k, m);
    }
    ducks.instanceMatrix.needsUpdate = true;
  };
  const chase = (attr: THREE.BufferAttribute, base: Float32Array, phase: number, on: boolean) => {
    const a = attr.array as Float32Array;
    const n = a.length / 3;
    for (let k = 0; k < n; k++) {
      const lit = !on ? 0.55 : (k + phase) % 4 === 0 ? 1.0 : 0.62;
      a[k * 3] = base[k * 3] * lit;
      a[k * 3 + 1] = base[k * 3 + 1] * lit;
      a[k * 3 + 2] = base[k * 3 + 2] * lit;
    }
    attr.needsUpdate = true;
  };

  const step = (dt: number, player: THREE.Vector3 | null) => {
    clock += dt;
    wheel.rotation.x = (clock / WHEEL.period) * Math.PI * 2;
    carousel.rotation.y = (clock / CAROUSEL.period) * Math.PI * 2;
    updateGondolas();
    updateHorses();
    updateBottles(dt);
    updateDucks(dt);
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i];
      s.t += dt / s.dur;
      const f = Math.min(1, s.t);
      s.mesh.position.lerpVectors(s.from, s.to, f);
      s.mesh.position.y += Math.sin(f * Math.PI) * 0.9;
      s.mesh.rotation.y += dt * 9;
      if (f >= 1 && !s.landed) {
        s.landed = true;
        land(s);
      }
      if (s.landed) {
        s.stay += dt;
        if (s.mesh.parent === group && game?.booth.id !== "rings") {
          // The ball drops away.
          s.mesh.position.y -= s.stay * 2;
        }
        if (s.stay > 0.6) {
          if (game?.booth.id !== "rings" || !stuckRings.includes(s.mesh)) group.remove(s.mesh);
          shots.splice(i, 1);
        }
      }
    }
    if (player && game) {
      const b = game.booth;
      if (Math.hypot(player.x - b.x, player.z - (b.z + 1.2)) > 5.5) game = null;
    }
  };

  // ---- Initial pose -------------------------------------------------------
  step(0, null);
  chase(sBulbGeo.attributes.color as THREE.BufferAttribute, sBulbBase, 0, false);
  chase(wBulbGeo.attributes.color as THREE.BufferAttribute, wBulbBase, 0, false);
  chase(cBulbGeo.attributes.color as THREE.BufferAttribute, cBulbBase, 0, false);

  return {
    group,
    boxes,
    snowMaterials: [wood],
    spawn: new THREE.Vector3(SPAWN.x, DECK + 0.5, SPAWN.z),
    spawnYaw: SPAWN.yaw,
    entrance: new THREE.Vector3(ENTRANCE.x, 0.5, ENTRANCE.z),
    act(p) {
      if (ride) {
        this.hopOff();
        return true;
      }
      const n = findNear(p);
      if (!n) return false;
      if (n.id === "wheel" || n.id === "carousel") board(n.id);
      else if (n.id === "taffy") host.say(pickLine(TAFFY_LINES, clock * 3), "🍬");
      else {
        const b = BOOTHS.find((x) => x.id === n.id)!;
        if (game && game.booth === b && !game.over) throwNow(p);
        else startGame(b, p);
      }
      return true;
    },
    canAct(p) {
      return !!ride || !!findNear(p);
    },
    riding: () => ride?.kind ?? null,
    ride(dt) {
      if (!ride) return null;
      void dt;
      const kind = ride.kind;
      const len = kind === "wheel" ? WHEEL.period : CAROUSEL.ride;
      if (ride.kind === "wheel" && !ride.topSaid && clock - ride.t0 > WHEEL.period / 2) {
        ride.topSaid = true;
        host.say(WHEEL_LINES.top, "🌅");
      }
      if (clock - ride.t0 >= len) {
        ride = null;
        host.say(kind === "wheel" ? WHEEL_LINES.off : CAROUSEL_LINES.off, kind === "wheel" ? "🎡" : "🎠");
        const d = dropAt(kind);
        return { x: d.x, y: d.y, z: d.z, yaw: kind === "wheel" ? Math.PI / 2 : -Math.PI / 2, pose: "rest-bench", done: true };
      }
      return seatOf();
    },
    hopOff() {
      if (!ride) return null;
      const d = dropAt(ride.kind);
      ride = null;
      return d;
    },
    contains(p) {
      return onPier(p.x, p.z) && p.y > DECK - 1 && p.y < DECK + 6;
    },
    ui() {
      return {
        night,
        onPier: insidePier,
        near,
        game: game
          ? { id: game.id, name: game.name, emoji: game.emoji, throwIdx: game.throwIdx, throws: game.throws, hits: game.hits, t0: game.t0, zone: game.zone, busy: game.busy, over: game.over }
          : null,
        riding: ride?.kind ?? null,
      };
    },
    update(dt, player, o) {
      const d = Math.hypot(player.x - (WALK.x0 + HEAD.x0) / 2, player.z - PIER_Z);
      const wake = d < PIER_WAKE_R || !!ride;
      if (o.night !== night || !awake) {
        night = o.night;
        bulbMat.opacity = night ? 1 : 0.5;
        wheelBulbMat.opacity = night ? 1 : 0.3;
        globeMat.emissiveIntensity = night ? 2.2 : 0.25;
      }
      if (!wake) {
        // Asleep: only the clock runs, so a ride seen from the city is where it should be.
        clock += dt;
        if (awake) {
          awake = false;
          game = null;
        }
        wheel.rotation.x = (clock / WHEEL.period) * Math.PI * 2;
        carousel.rotation.y = (clock / CAROUSEL.period) * Math.PI * 2;
        near = null;
        insidePier = false;
        return;
      }
      awake = true;
      step(dt, player);
      insidePier = onPier(player.x, player.z) && Math.abs(player.y - DECK) < 6;
      near = findNear(player);
      bulbTick += dt;
      if (bulbTick > 0.14) {
        const ph = Math.floor(clock / 0.14);
        bulbTick = 0;
        chase(sBulbGeo.attributes.color as THREE.BufferAttribute, sBulbBase, ph, night);
        chase(wBulbGeo.attributes.color as THREE.BufferAttribute, wBulbBase, ph, night);
        chase(cBulbGeo.attributes.color as THREE.BufferAttribute, cBulbBase, ph, night);
      }
    },
    debug: () => ({ clock, game: game ? { ...game, booth: undefined, results: undefined } as unknown as PierUi["game"] : null, riding: ride?.kind ?? null, paidToday, night }),
    board,
    settle(seconds) {
      const n = Math.ceil(seconds * 30);
      for (let i = 0; i < n; i++) step(1 / 30, null);
    },
    dispose() {
      for (const s of shots) group.remove(s.mesh);
      clearRings();
      staticMesh.geometry.dispose();
      globeMesh.geometry.dispose();
      deckMesh.geometry.dispose();
      for (const c of [wheel, carousel]) c.traverse((o) => {
        if ((o as THREE.Mesh).geometry && o !== wheel) (o as THREE.Mesh).geometry.dispose();
      });
      gBody.dispose();
      gFrame.dispose();
      horses.dispose();
      bottles.dispose();
      ducks.dispose();
      for (const m of awningMats) m.dispose();
      for (const t of trash) t.dispose();
      group.removeFromParent();
    },
  };
}
