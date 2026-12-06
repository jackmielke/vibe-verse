/**
 * The Vibe Circus: a big top on its own island off Vibe City's east shore,
 * at the end of the street at z = 100.
 *
 * A striped boardwalk crosses the beach to a marquee arch hung with bulbs.
 * Beyond it the midway: Balloon Blades (the knife booth) on the left, popcorn,
 * cotton candy and lemonade on the right, bunting and string lights overhead,
 * and the big top itself, red and white, four king poles and a cupola with a
 * flag. Inside: a sawdust ring with a red and white curb, two hoops (one of
 * them on fire), a drum pedestal, a ringmaster's podium, four tiers of
 * bleachers full of a cheering crowd, spotlights sweeping the ring and two
 * trapeze artists swinging overhead. The circus train is parked behind.
 *
 * Things to do, all on E (or the button):
 *  - Next to Sir Pounce (the lion) or Peanut (the elephant): climb on and
 *    ride. W/S or the stick, A/D to turn, Shift to gallop, Space to leap, E
 *    for a roar or a trunk fountain, F (or the button) to climb off. Run
 *    through a hoop and the lion leaps it; land on the drum for a trick.
 *  - On the ringmaster's podium: direct the show. Five tricks, each its own
 *    button (or 1 to 5): hoop of fire, roar, up on the drum, trunk fountain,
 *    take a bow. Four different tricks in a row is a standing ovation.
 *  - At Balloon Blades' counter: pick up a knife. The view drops into your
 *    own eyes, and every tap or click throws a knife at the spot you tapped:
 *    fifteen knives, sixty seconds, a wheel of balloons spinning in the
 *    middle and a row sliding along the bottom. One balloon is golden.
 *
 * Coins for tricks and pops come out of one daily allowance (`DAILY_CAP`),
 * kept in localStorage like the safari's.
 *
 * Budget, the same rules as the safari and the ashram: no real lights (every
 * glow is emissive or additive), the static island is merged into one mesh
 * per material, the crowd is two instanced meshes, and everything that moves
 * stops when nobody is within 160 m. The bleachers are an analytic floor
 * (`heightAt`) rather than two hundred collision boxes.
 */
import * as THREE from "three";
import { markLawn } from "@/city/lawns";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { buildProceduralPilot, type ProceduralPilot } from "@/components/city/proceduralPilot";
import { createDancePose, evalDance, findDance } from "@/components/city/dances";
import { softDot } from "@/city/softDot";
import { buildElephant, buildLion, restPose, type Animal, type AnimalKind, type AnimalPose } from "./animals";
import { createCircusAudio } from "./audio";
import {
  BALLOON_R,
  KNIFE_SPEED,
  BOOTH,
  CAUSE_HALF,
  CAUSE_X0,
  CAUSE_X1,
  CAUSE_Z,
  CIRCUS_AT,
  CIRCUS_R,
  DRUM,
  GATE_X,
  GY,
  HOOPS,
  KNIVES,
  LAP_R,
  OVATION_AT,
  OVATION_PAY,
  PODIUM,
  CANNON,
  NET,
  CANNON_ARC,
  CANNON_FLIGHT,
  RING,
  RINGMASTER_TRICKS,
  ROUND_SECONDS,
  SAVE_KEY,
  SEATS,
  STANDS,
  STREAK_WINDOW,
  TENT,
  THROW_EYE,
  TRICK_INFO,
  WAGONS,
  WHEEL,
  aimVelocity,
  balloonAt,
  capPay,
  crossedHoop,
  freshBoard,
  hoopAhead,
  hoopFrame,
  inTent,
  knifeAt,
  knifePrize,
  knifeRank,
  nearCircus,
  parseSave,
  popScore,
  rideable,
  ringDist,
  type Balloon,
  type Hoop,
  type Trick,
} from "./layout";

export { CIRCUS_AT, CIRCUS_R } from "./layout";
export type { Trick } from "./layout";

const CX = CIRCUS_AT[0];
const CZ = CIRCUS_AT[1];

export interface CircusHost {
  earn(n: number, why: string): void;
}

export type CircusMode = "walk" | "ride" | "ringmaster" | "knife";

export interface CircusUi {
  near: boolean;
  inTent: boolean;
  mode: CircusMode;
  /** What E does right now, if anything. */
  action: { emoji: string; label: string } | null;
  ride: null | { kind: AnimalKind; name: string; trick: { emoji: string; label: string } };
  ringmaster: null | { tricks: Array<{ id: Trick; emoji: string; label: string; ok: boolean }> };
  /** 0..1, how loud the crowd is. */
  applause: number;
  streak: number;
  knife: null | {
    left: number;
    score: number;
    popped: number;
    total: number;
    time: number;
    done: null | { score: number; popped: number; total: number; prize: number; rank: string; best: number; record: boolean };
  };
  toast: string;
  stats: string;
}

type KnifeDone = { score: number; popped: number; total: number; prize: number; rank: string; best: number; record: boolean };

export interface CircusSeat {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface Circus {
  group: THREE.Group;
  boxes: WorldBox[];
  /** At the city end of the causeway looking east, for "take me to the circus". */
  entrance: THREE.Vector3;
  /** On the midway inside the arch, looking at the big top, for /city?spawn=circus. */
  spawn: THREE.Vector3;
  spawnYaw: number;
  snowMaterials: THREE.Material[];
  /** The bleachers, as an analytic floor (world coordinates), or null off them. */
  heightAt(x: number, z: number): number | null;
  contains(p: THREE.Vector3): boolean;
  /** E. True when it did something. */
  act(p: THREE.Vector3): boolean;
  riding(): boolean;
  /** Drive the ridden animal one step; returns where the rider sits. */
  ride(dt: number, input: { throttle: number; steer: number; jump: boolean; run: boolean }): CircusSeat;
  /** F, or the button: off the animal. Returns where to stand. */
  hopOff(): THREE.Vector3 | null;
  /** The ringmaster's buttons. */
  command(t: Trick): void;
  knifeActive(): boolean;
  /** Where you stand at the counter, while the knife game is on. */
  knifeStand(): CircusSeat | null;
  /** Throw along a ray (a tap); with no ray, straight ahead (Space). */
  knifeThrow(origin?: THREE.Vector3, dir?: THREE.Vector3): void;
  knifeAgain(): void;
  /** Put the knife down. Returns where to stand. */
  knifeLeave(): THREE.Vector3 | null;
  cameraShot(yaw: number, pitch: number, aspect: number): { eye: THREE.Vector3; look: THREE.Vector3; fov: number } | null;
  ui(): CircusUi;
  update(dt: number, player: THREE.Vector3, o: { night: boolean; muted: boolean }): void;
  setMuted(m: boolean): void;
  dispose(): void;
}

// ---- Small helpers ------------------------------------------------------------------

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTex(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d");
  if (x) draw(x);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const approach = (v: number, to: number, rate: number) => (v < to ? Math.min(to, v + rate) : Math.max(to, v - rate));
const ease = (v: number, to: number, k: number, dt: number) => v + (to - v) * (1 - Math.exp(-k * dt));

const RED = 0xd8242f;
const WHITE = 0xfff6e8;
const GOLD = 0xf2c14e;
const BLUE = 0x2457c5;
const NAMES: Record<AnimalKind, string> = { lion: "Sir Pounce", elephant: "Peanut" };
const GRAV = 20;

/** Cheerful facts the crowd hears, a line per trick. */
const CALLS: Record<Trick, string[]> = {
  hoop: ["Through the ring of fire!", "Not a whisker singed!", "Sir Pounce flies!"],
  roar: ["What a roar!", "The front row felt that one.", "Kitty has a voice!"],
  drum: ["Up on the drum! Four tonnes on one little drum!", "Peanut takes the high ground!", "Balance! Grace! Peanut!"],
  spray: ["The front row is soaked!", "Splash zone! Splash zone!", "A fountain, by Peanut."],
  bow: ["Take a bow!", "What a pair!", "Bravo! Bravo!"],
  leap: ["Whoa!", "Airborne!", "Look at that hang time!"],
  rear: ["Up on the hind legs!", "Peanut salutes!"],
};

// ---- The animals' brains ------------------------------------------------------------

type Step =
  | { k: "go"; x: number; z: number; speed: number; hoops?: boolean }
  | { k: "hold"; dur: number; rear?: number; bow?: number; call?: number; face?: () => number; spray?: boolean; t?: number }
  | { k: "hop"; x: number; z: number; dur: number; h: number; y1: number; t?: number; x0?: number; z0?: number; y0?: number }
  | { k: "do"; f: () => void };

interface Beast {
  a: Animal;
  kind: AnimalKind;
  x: number;
  z: number;
  /** Feet, local y. */
  y: number;
  yaw: number;
  vy: number;
  speed: number;
  grounded: boolean;
  pose: AnimalPose;
  want: { rear: number; bow: number; call: number };
  queue: Step[];
  step: Step | null;
  ridden: boolean;
  hoopsOn: boolean;
  /** Seconds left of a ridden trick (roar, fountain): no driving meanwhile. */
  trickT: number;
  trick: Trick | null;
  spraying: boolean;
  /** Seconds the animal has idled with an empty queue. */
  idle: number;
  /** The queue is the beast's own idling (pacing, going home), not a trick. */
  idling: boolean;
  squash: number;
  maxSpeed: number;
  runSpeed: number;
  turn: number;
  jumpV: number;
  accel: number;
  /** Body radius for the walls. */
  rad: number;
}

// ---- The build ----------------------------------------------------------------------

export function buildCircus(host: CircusHost, opts: { lowDetail?: boolean } = {}): Circus {
  const low = !!opts.lowDetail;
  const group = new THREE.Group();
  group.name = "vibe-circus";
  group.position.set(CX, 0, CZ);
  const boxes: WorldBox[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const mat = <M extends THREE.Material>(m: M) => (mats.push(m), m);
  const geo = <G extends THREE.BufferGeometry>(g: G) => (geos.push(g), g);
  const tex = <T extends THREE.Texture>(t: T) => (texs.push(t), t);
  const rand = rng(1893);

  const collide = (x0: number, x1: number, z0: number, z1: number, base: number, top: number) => {
    boxes.push({ minX: CX + Math.min(x0, x1), maxX: CX + Math.max(x0, x1), minZ: CZ + Math.min(z0, z1), maxZ: CZ + Math.max(z0, z1), base, height: top });
  };

  // Static geometry is poured into one bucket per material and merged at the end.
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const put = (m: THREE.Material, g: THREE.BufferGeometry) => {
    const ng = g.index ? g.toNonIndexed() : g;
    if (ng !== g) g.dispose();
    for (const k of Object.keys(ng.attributes)) if (k !== "position" && k !== "normal" && k !== "uv" && k !== "color") ng.deleteAttribute(k);
    if (!ng.attributes.uv) ng.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(ng.attributes.position.count * 2), 2));
    if (!ng.attributes.normal) ng.computeVertexNormals();
    if (!ng.attributes.color) paintInto(ng, 0xffffff);
    let list = buckets.get(m);
    if (!list) buckets.set(m, (list = []));
    list.push(ng);
    return ng;
  };
  const paintInto = (g: THREE.BufferGeometry, c: number | THREE.Color) => {
    const col = c instanceof THREE.Color ? c : new THREE.Color(c);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) arr.set([col.r, col.g, col.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    return g;
  };
  const paint = (g: THREE.BufferGeometry, c: number | THREE.Color) => {
    const ng = g.index ? g.toNonIndexed() : g;
    if (ng !== g) g.dispose();
    return paintInto(ng, c);
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  /** A painted box; collidable unless `hit` is false. */
  const box = (m: THREE.Material, c: number, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, hit = true) => {
    put(m, paint(new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), c));
    if (hit) collide(x0, x1, z0, z1, y0, y1);
  };
  /** A rod from a to b. */
  const rod = (m: THREE.Material, c: number, a: THREE.Vector3, b: THREE.Vector3, r: number, seg = 7) => {
    const d = b.clone().sub(a);
    const g = new THREE.CylinderGeometry(r, r, d.length(), seg);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    const mid = a.clone().add(b).multiplyScalar(0.5);
    put(m, paint(g.translate(mid.x, mid.y, mid.z), c));
  };

  // ---- Materials ----------------------------------------------------------------------
  const paintMat = mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 }));
  const canvasMat = mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }));
  const metalMat = mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.55 }));
  const glowMat = mat(new THREE.MeshBasicMaterial({ vertexColors: true }));
  const cliffMat = mat(new THREE.MeshStandardMaterial({ color: 0x9c8466, roughness: 0.95 }));

  // ---- The island: a lawn with sandy paths, on a low sandstone cliff ------------------
  const GW = low ? 512 : 1024;
  const toPx = (v: number) => ((v / CIRCUS_R + 1) / 2) * GW;
  const lawnTex = tex(
    canvasTex(GW, GW, (x) => {
      const r = rng(7);
      x.fillStyle = "#5f9a45";
      x.fillRect(0, 0, GW, GW);
      for (let i = 0; i < 220; i++) {
        const cx = r() * GW;
        const cy = r() * GW;
        const rad = (20 + r() * 80) * (GW / 1024);
        const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad);
        const col = r() < 0.5 ? "88,150,60" : "120,170,70";
        g.addColorStop(0, `rgba(${col},0.5)`);
        g.addColorStop(1, `rgba(${col},0)`);
        x.fillStyle = g;
        x.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
      }
      for (let i = 0; i < GW * 10; i++) {
        x.fillStyle = `rgba(${60 + Math.floor(r() * 40)},${120 + Math.floor(r() * 50)},${40 + Math.floor(r() * 20)},0.35)`;
        x.fillRect(r() * GW, r() * GW, 1.2, 2 + r() * 3);
      }
      const m = GW / (2 * CIRCUS_R);
      // The midway: a broad sandy path from the arch to the tent door.
      x.fillStyle = "#d8bd86";
      x.beginPath();
      x.moveTo(toPx(CAUSE_X1 - 2), toPx(-5));
      x.lineTo(toPx(TENT.x - TENT.r + 1), toPx(-7.5));
      x.lineTo(toPx(TENT.x - TENT.r + 1), toPx(7.5));
      x.lineTo(toPx(CAUSE_X1 - 2), toPx(5));
      x.closePath();
      x.fill();
      // Round the booths and the stands.
      x.fillRect(toPx(BOOTH.x - BOOTH.hw - 1.5), toPx(BOOTH.boardZ - 1.5), (BOOTH.hw * 2 + 3) * m, (BOOTH.counterZ - BOOTH.boardZ + 6) * m);
      for (const s of STANDS) {
        x.beginPath();
        x.ellipse(toPx(s.x), toPx(s.z), 4 * m, 3.4 * m, 0, 0, Math.PI * 2);
        x.fill();
      }
      // A trodden ring round the tent.
      x.strokeStyle = "#c9ad78";
      x.lineWidth = 5 * m;
      x.beginPath();
      x.arc(toPx(TENT.x), toPx(TENT.z), (TENT.r + 2.5) * m, 0, Math.PI * 2);
      x.stroke();
      // Specks of popcorn and confetti on the midway.
      const conf = ["#ff3b5c", "#2fa7ff", "#ffd43b", "#3ddc84", "#fff6e8"];
      for (let i = 0; i < 1400; i++) {
        const px = toPx(CAUSE_X1 + r() * (TENT.x - TENT.r - CAUSE_X1));
        const pz = toPx((r() - 0.5) * 14);
        x.fillStyle = conf[i % conf.length];
        x.fillRect(px, pz, 1.6, 1.6);
      }
      // Grain.
      for (let i = 0; i < GW * 6; i++) {
        x.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.05)";
        x.fillRect(r() * GW, r() * GW, 1, 1);
      }
    }),
  );
  const lawnMat = mat(new THREE.MeshStandardMaterial({ map: lawnTex, roughness: 0.95 }));
  // Real grass (src/city/lawns.ts), only where the map is painted green, so
  // the sandy paths stay paths.
  markLawn(lawnMat, { mapGrow: true });
  {
    const g = new THREE.CircleGeometry(CIRCUS_R, low ? 48 : 96).rotateX(-Math.PI / 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) / CIRCUS_R + 1) / 2, 1 - (pos.getZ(i) / CIRCUS_R + 1) / 2);
    g.translate(0, GY, 0);
    const lawn = new THREE.Mesh(geo(g), lawnMat);
    lawn.receiveShadow = true;
    group.add(lawn);
    const cg = new THREE.CylinderGeometry(CIRCUS_R, CIRCUS_R + 10, GY + 14, low ? 40 : 72, 3, true);
    const cp = cg.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < cp.count; i++) {
      const x = cp.getX(i);
      const y = cp.getY(i);
      const z = cp.getZ(i);
      const a = Math.atan2(z, x);
      const top = y > (GY + 14) / 2 - 0.01;
      const n = top ? 0 : Math.sin(a * 9) * 1.1 + Math.sin(a * 23 + 1.1) * 0.5;
      const k = 1 + n / CIRCUS_R;
      cp.setXYZ(i, x * k, y, z * k);
    }
    cg.computeVertexNormals();
    cg.translate(0, (GY - 14) / 2, 0);
    group.add(new THREE.Mesh(geo(cg), cliffMat));
    // Collision: the disc in strips.
    for (let z = -CIRCUS_R; z < CIRCUS_R; z += 2) {
      const mid = z < 0 && z + 2 > 0 ? 0 : Math.min(Math.abs(z), Math.abs(z + 2));
      const hw = Math.sqrt(Math.max(0, CIRCUS_R * CIRCUS_R - mid * mid));
      if (hw > 0.5) collide(-hw, hw, z, z + 2, -3, GY);
    }
  }

  // ---- The causeway: a striped boardwalk with bulb lamps ------------------------------
  const bulbPts: number[] = [];
  const bulbCol: number[] = [];
  const BULB_COLORS = [0xfff1b8, 0xffc24a, 0xff6a5a, 0x9fe3ff];
  const bulb = (x: number, y: number, z: number, c?: number) => {
    bulbPts.push(x, y, z);
    const col = new THREE.Color(c ?? BULB_COLORS[bulbPts.length % BULB_COLORS.length]);
    bulbCol.push(col.r, col.g, col.b);
  };
  /** A sagging string of bulbs from a to b. */
  const bulbString = (a: THREE.Vector3, b: THREE.Vector3, n: number, sag: number, c?: number) => {
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      bulb(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - Math.sin(t * Math.PI) * sag, a.z + (b.z - a.z) * t, c);
    }
  };
  {
    const z0 = CAUSE_Z - CAUSE_HALF;
    const z1 = CAUSE_Z + CAUSE_HALF;
    const steps = 16;
    for (let i = 0; i < steps; i++) {
      const x0 = CAUSE_X0 + i;
      box(paintMat, 0x8a6a48, x0, x0 + 1, -1, (GY * (i + 1)) / steps, z0, z1);
    }
    const fx0 = CAUSE_X0 + steps;
    box(paintMat, 0x9a7650, fx0, CAUSE_X1 + 1, GY - 0.3, GY, z0, z1);
    // A red runner down the middle with gold edges.
    box(paintMat, 0xa8202a, fx0, CAUSE_X1 + 1, GY, GY + 0.012, -1.3, 1.3, false);
    box(metalMat, GOLD, fx0, CAUSE_X1 + 1, GY, GY + 0.016, -1.38, -1.3, false);
    box(metalMat, GOLD, fx0, CAUSE_X1 + 1, GY, GY + 0.016, 1.3, 1.38, false);
    for (let x = fx0 + 1; x < CAUSE_X1; x += 4) for (const z of [z0 + 0.3, z1 - 0.3]) rod(paintMat, 0x5a4330, V(x, -2.5, z), V(x, GY - 0.25, z), 0.2);
    // Candy-striped rails, a lamp post with a bulb cluster every eight metres.
    for (const z of [z0 + 0.12, z1 - 0.12]) {
      rod(paintMat, WHITE, V(fx0, GY + 1.0, z), V(CAUSE_X1, GY + 1.0, z), 0.05, 6);
      for (let x = fx0; x <= CAUSE_X1; x += 2) rod(paintMat, (Math.round(x) / 2) % 2 ? RED : WHITE, V(x, GY, z), V(x, GY + 1.0, z), 0.05, 6);
      for (let x = fx0 + 2; x < CAUSE_X1; x += 8) {
        rod(metalMat, 0x2b2b38, V(x, GY, z), V(x, GY + 3.6, z), 0.08, 8);
        put(glowMat, paint(new THREE.SphereGeometry(0.26, 12, 8).translate(x, GY + 3.8, z), 0xfff1c4));
        bulb(x, GY + 3.8, z, 0xfff1c4);
      }
    }
    // Bulb strings swagged over the boardwalk between the lamps.
    for (let x = fx0 + 2; x + 8 < CAUSE_X1; x += 8) {
      bulbString(V(x, GY + 3.7, z0 + 0.12), V(x + 8, GY + 3.7, z1 - 0.12), 10, 0.5);
      bulbString(V(x, GY + 3.7, z1 - 0.12), V(x + 8, GY + 3.7, z0 + 0.12), 10, 0.5);
    }
  }

  // ---- Signs (canvas, drawn once) ----------------------------------------------------
  const marqueeTex = tex(
    canvasTex(1024, 256, (x) => {
      const g = x.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, "#b3121f");
      g.addColorStop(1, "#7a0b16");
      x.fillStyle = g;
      x.fillRect(0, 0, 1024, 256);
      x.strokeStyle = "#f2c14e";
      x.lineWidth = 14;
      x.strokeRect(10, 10, 1004, 236);
      x.font = "900 128px Georgia, 'Times New Roman', serif";
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.fillStyle = "#3a0a0a";
      x.fillText("VIBE CIRCUS", 518, 136);
      const tg = x.createLinearGradient(0, 70, 0, 200);
      tg.addColorStop(0, "#fff3b0");
      tg.addColorStop(1, "#f2b02e");
      x.fillStyle = tg;
      x.fillText("VIBE CIRCUS", 512, 128);
      x.font = "700 30px Georgia, serif";
      x.fillStyle = "#fff6e8";
      x.fillText("★  THE GREATEST SHOW IN VIBE CITY  ★", 512, 222);
      x.fillText("★ LIONS ★ ELEPHANTS ★ BLADES ★", 512, 36);
    }),
  );
  const bladesTex = tex(
    canvasTex(1024, 192, (x) => {
      x.fillStyle = "#1d2a6b";
      x.fillRect(0, 0, 1024, 192);
      for (let i = 0; i < 1024; i += 64) {
        x.fillStyle = (i / 64) % 2 ? "#f2c14e" : "#e23b3b";
        x.fillRect(i, 0, 64, 16);
        x.fillRect(i, 176, 64, 16);
      }
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.font = "900 92px 'Arial Black', Impact, sans-serif";
      x.fillStyle = "#000";
      x.fillText("BALLOON BLADES", 516, 92);
      x.fillStyle = "#fff6e8";
      x.fillText("BALLOON BLADES", 512, 88);
      x.font = "700 24px Arial, sans-serif";
      x.fillStyle = "#f2c14e";
      x.fillText("15 KNIVES · 60 SECONDS · POP 'EM ALL · GOLDEN BALLOON PAYS 5", 512, 150);
    }),
  );
  const boardTex = tex(
    canvasTex(512, 256, (x) => {
      // A sunburst in red and cream, the board the balloons are pinned to.
      x.fillStyle = "#f5e7c8";
      x.fillRect(0, 0, 512, 256);
      const cx = 256;
      const cy = 150;
      for (let i = 0; i < 32; i++) {
        const a0 = (i / 32) * Math.PI * 2;
        const a1 = ((i + 0.5) / 32) * Math.PI * 2;
        x.fillStyle = "#d9332f";
        x.beginPath();
        x.moveTo(cx, cy);
        x.lineTo(cx + Math.cos(a0) * 600, cy + Math.sin(a0) * 600);
        x.lineTo(cx + Math.cos(a1) * 600, cy + Math.sin(a1) * 600);
        x.closePath();
        x.fill();
      }
      x.strokeStyle = "#5b3a1e";
      x.lineWidth = 10;
      x.strokeRect(5, 5, 502, 246);
      for (let i = 0; i < 260; i++) {
        x.fillStyle = "rgba(60,30,10,0.18)";
        x.fillRect(Math.random() * 512, Math.random() * 256, 3, 1);
      }
    }),
  );
  const bigTopTex = tex(
    canvasTex(512, 128, (x) => {
      x.fillStyle = "#1d2a6b";
      x.fillRect(0, 0, 512, 128);
      x.strokeStyle = "#f2c14e";
      x.lineWidth = 8;
      x.strokeRect(6, 6, 500, 116);
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.font = "900 64px Georgia, serif";
      x.fillStyle = "#f2c14e";
      x.fillText("THE BIG TOP", 256, 58);
      x.font = "700 20px Georgia, serif";
      x.fillStyle = "#fff6e8";
      x.fillText("SHOWS ALL DAY · RIDE THE STARS", 256, 104);
    }),
  );
  const standTex = tex(
    canvasTex(512, 192, (x) => {
      const rows = ["POPCORN", "COTTON CANDY", "LEMONADE"];
      const cols = ["#e23b3b", "#e86fb4", "#e8c12e"];
      for (let i = 0; i < 3; i++) {
        x.fillStyle = cols[i];
        x.fillRect(0, i * 64, 512, 64);
        x.fillStyle = "#fff";
        x.font = "900 40px 'Arial Black', Impact, sans-serif";
        x.textAlign = "center";
        x.textBaseline = "middle";
        x.fillText(rows[i], 256, i * 64 + 34);
      }
    }),
  );
  const signMat = (t: THREE.Texture) => mat(new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
  const sign = (t: THREE.Texture, w: number, h: number, x: number, y: number, z: number, yaw: number, u0 = 0, u1 = 1, v0 = 0, v1 = 1) => {
    const g = geo(new THREE.PlaneGeometry(w, h));
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i));
    const m = new THREE.Mesh(g, signMat(t));
    m.position.set(x, y, z);
    m.rotation.y = yaw;
    group.add(m);
    return m;
  };

  // ---- The marquee arch -----------------------------------------------------------------
  {
    const gx = GATE_X;
    const top = GY + 7.2;
    for (const s of [-1, 1]) {
      const z = s * (CAUSE_HALF + 1.1);
      // Candy-striped columns topped with gold balls.
      for (let k = 0; k < 9; k++) {
        const y0 = GY + (k * (top - GY)) / 9;
        put(paintMat, paint(new THREE.CylinderGeometry(0.42, 0.42, (top - GY) / 9, 14).translate(gx, y0 + (top - GY) / 18, z), k % 2 ? RED : WHITE));
      }
      put(metalMat, paint(new THREE.SphereGeometry(0.62, 16, 10).translate(gx, top + 0.55, z), GOLD));
      collide(gx - 0.45, gx + 0.45, z - 0.45, z + 0.45, GY, top);
    }
    // The marquee board between them, both faces.
    const w = CAUSE_HALF * 2 + 2.4;
    box(paintMat, 0x7a0b16, gx - 0.25, gx + 0.25, top - 2.3, top + 0.1, -w / 2, w / 2, false);
    sign(marqueeTex, w - 0.2, 2.2, gx - 0.27, top - 1.1, 0, -Math.PI / 2);
    sign(marqueeTex, w - 0.2, 2.2, gx + 0.27, top - 1.1, 0, Math.PI / 2);
    // Chaser bulbs round the board.
    for (let i = 0; i <= 24; i++) {
      const z = -w / 2 + (i / 24) * w;
      for (const sx of [-0.3, 0.3]) {
        bulb(gx + sx, top + 0.2, z, 0xfff1b8);
        bulb(gx + sx, top - 2.4, z, 0xfff1b8);
      }
    }
    // A scalloped crest on top: a fan of red and gold.
    for (let i = 0; i < 7; i++) {
      const a = -0.9 + (i / 6) * 1.8;
      const g = new THREE.ConeGeometry(0.5, 1.6, 4).translate(0, 0.8, 0).rotateX(a).translate(gx, top + 0.15, 0);
      put(i % 2 ? metalMat : paintMat, paint(g, i % 2 ? GOLD : RED));
    }
  }

  // ---- The big top -------------------------------------------------------------------
  const TX = TENT.x;
  const TZ = TENT.z;
  const doorAt = (a: number, r: number, extra = 0) => {
    // Angle from the tent centre: PI is west (the midway), 0 is east (backstage).
    const half = (TENT.doorHalf + extra) / r;
    return Math.abs(wrap(a - Math.PI)) < half || Math.abs(wrap(a)) < half;
  };
  /** Roof height at a radius and angle (local to the tent), above GY. */
  const roofH = (r: number, a: number) => {
    const bumps = Math.pow((Math.cos(4 * (a - Math.PI / 4)) + 1) / 2, 4);
    if (r >= TENT.poleR) {
      const t = (r - TENT.poleR) / (TENT.r - TENT.poleR);
      const top = 13.2 + bumps * 2.4;
      return TENT.wallH + (top - TENT.wallH) * Math.pow(1 - t, 1.55);
    }
    const t = r / TENT.poleR;
    const top = 13.2 + bumps * 2.4;
    return top + (16.8 - top) * Math.pow(1 - t, 1.2);
  };
  {
    // The canvas roof: wedges of red and white, each two columns wide.
    const SECT = low ? 32 : 48;
    const COLS = 2;
    const ROWS = low ? 12 : 18;
    const pos: number[] = [];
    const col: number[] = [];
    const cR = new THREE.Color(RED);
    const cW = new THREE.Color(WHITE);
    const rAt = (j: number) => 1.6 + (TENT.r + 0.35 - 1.6) * Math.pow(j / ROWS, 0.9);
    const P = (r: number, a: number): [number, number, number] => [TX + Math.cos(a) * r, GY + roofH(Math.min(r, TENT.r), a) + (r > TENT.r ? -0.25 : 0), TZ + Math.sin(a) * r];
    for (let s = 0; s < SECT; s++) {
      const c = s % 2 ? cR : cW;
      for (let k = 0; k < COLS; k++) {
        const a0 = ((s * COLS + k) / (SECT * COLS)) * Math.PI * 2;
        const a1 = ((s * COLS + k + 1) / (SECT * COLS)) * Math.PI * 2;
        for (let j = 0; j < ROWS; j++) {
          const r0 = rAt(j);
          const r1 = rAt(j + 1);
          const q = [P(r0, a0), P(r1, a0), P(r1, a1), P(r0, a1)];
          for (const i of [0, 1, 2, 0, 2, 3]) {
            pos.push(...q[i]);
            col.push(c.r, c.g, c.b);
          }
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    // Normals face up/out (the default winding faces down here), so flip them.
    const n = g.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
    const roof = new THREE.Mesh(geo(g), canvasMat);
    roof.castShadow = false;
    roof.receiveShadow = false;
    roof.userData.alwaysDraw = true;
    group.add(roof);
    // The cupola: a little drum and cone on top, and a flag.
    const cupY = GY + roofH(1.6, 0);
    put(canvasMat, paint(new THREE.CylinderGeometry(1.7, 1.7, 1.2, 24, 1, true).translate(TX, cupY + 0.4, TZ), WHITE));
    for (let s = 0; s < 12; s++) {
      const a = (s / 12) * Math.PI * 2;
      put(paintMat, paint(new THREE.BoxGeometry(0.12, 1.2, 0.12).translate(TX + Math.cos(a) * 1.72, cupY + 0.4, TZ + Math.sin(a) * 1.72), BLUE));
    }
    put(canvasMat, paint(new THREE.ConeGeometry(2.0, 2.0, 24).translate(TX, cupY + 2.0, TZ), RED));
    rod(metalMat, GOLD, V(TX, cupY + 2.8, TZ), V(TX, cupY + 6.2, TZ), 0.06);
    put(metalMat, paint(new THREE.SphereGeometry(0.2, 10, 8).translate(TX, cupY + 6.3, TZ), GOLD));
  }
  // The flag, a separate mesh so it can ripple.
  const flagGeo = geo(new THREE.PlaneGeometry(2.6, 1.4, 12, 4).translate(1.3, 0, 0));
  const flagBase = Float32Array.from(flagGeo.attributes.position.array as Float32Array);
  const flagMat = mat(new THREE.MeshStandardMaterial({ color: 0xffd23a, roughness: 0.7, side: THREE.DoubleSide, emissive: 0x2a1a00 }));
  const flag = new THREE.Mesh(flagGeo, flagMat);
  flag.position.set(TX + 0.05, GY + roofH(1.6, 0) + 5.6, TZ);
  group.add(flag);
  // Pennants on the king poles, poking through the roof.
  const poleA = [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4];
  for (const a of poleA) {
    const x = TX + Math.cos(a) * TENT.poleR;
    const z = TZ + Math.sin(a) * TENT.poleR;
    const top = GY + roofH(TENT.poleR, a);
    rod(paintMat, WHITE, V(x, GY, z), V(x, top + 2.2, z), 0.2, 10);
    // Gold bands up the pole.
    for (let y = GY + 1; y < top; y += 1.6) put(metalMat, paint(new THREE.CylinderGeometry(0.23, 0.23, 0.25, 10).translate(x, y, z), GOLD));
    const pg = new THREE.BufferGeometry();
    pg.setAttribute("position", new THREE.Float32BufferAttribute([x, top + 2.2, z, x, top + 1.5, z, x + Math.cos(a) * 1.4, top + 1.85, z + Math.sin(a) * 1.4], 3));
    pg.computeVertexNormals();
    put(canvasMat, paint(pg, a < Math.PI ? BLUE : GOLD));
    collide(x - 0.3, x + 0.3, z - 0.3, z + 0.3, GY, top);
  }
  {
    // The side wall: stripes, with the two doorways left open.
    const N = low ? 64 : 96;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2;
      const a1 = ((i + 1) / N) * Math.PI * 2;
      const am = (a0 + a1) / 2;
      if (doorAt(am, TENT.r)) continue;
      const g = new THREE.CylinderGeometry(TENT.r, TENT.r, TENT.wallH + 0.3, 2, 1, true, Math.PI / 2 - a1, a1 - a0);
      put(canvasMat, paint(g.translate(TX, GY + (TENT.wallH + 0.3) / 2, TZ), Math.floor(i / 2) % 2 ? RED : WHITE));
    }
    // Collision: short boxes round the wall.
    const M = 64;
    for (let i = 0; i < M; i++) {
      const am = ((i + 0.5) / M) * Math.PI * 2;
      if (doorAt(am, TENT.r, 0.4)) continue;
      const x = TX + Math.cos(am) * TENT.r;
      const z = TZ + Math.sin(am) * TENT.r;
      const h = (Math.PI * 2 * TENT.r) / M / 2;
      const hx = Math.abs(Math.sin(am)) * h + 0.2;
      const hz = Math.abs(Math.cos(am)) * h + 0.2;
      collide(x - hx, x + hx, z - hz, z + hz, GY, GY + TENT.wallH);
    }
    // The valance: a scalloped band in blue and gold round the eave.
    const V2 = low ? 48 : 72;
    for (let i = 0; i < V2; i++) {
      const a0 = (i / V2) * Math.PI * 2;
      const a1 = ((i + 1) / V2) * Math.PI * 2;
      const am = (a0 + a1) / 2;
      const r = TENT.r + 0.32;
      const y = GY + TENT.wallH + 0.05;
      const pg = new THREE.BufferGeometry();
      pg.setAttribute(
        "position",
        new THREE.Float32BufferAttribute([TX + Math.cos(a0) * r, y, TZ + Math.sin(a0) * r, TX + Math.cos(am) * r, y - 0.9, TZ + Math.sin(am) * r, TX + Math.cos(a1) * r, y, TZ + Math.sin(a1) * r], 3),
      );
      pg.computeVertexNormals();
      put(canvasMat, paint(pg, i % 2 ? BLUE : GOLD));
    }
    // The front door: an awning and the sign.
    const dx = TX - TENT.r - 0.4;
    for (const s of [-1, 1]) {
      rod(metalMat, GOLD, V(dx - 2.4, GY, s * (TENT.doorHalf + 0.2)), V(dx - 2.4, GY + 4.4, s * (TENT.doorHalf + 0.2)), 0.12);
      rod(paintMat, RED, V(dx + 0.4, GY, s * (TENT.doorHalf + 0.05)), V(dx + 0.4, GY + TENT.wallH, s * (TENT.doorHalf + 0.05)), 0.18);
    }
    {
      const g = new THREE.BoxGeometry(3.2, 0.12, TENT.doorHalf * 2 + 1.2);
      g.rotateZ(-0.32);
      put(canvasMat, paint(g.translate(dx - 1.0, GY + 4.85, 0), RED));
      for (let k = -3; k <= 3; k++) put(canvasMat, paint(new THREE.BoxGeometry(3.25, 0.13, 0.5).rotateZ(-0.32).translate(dx - 1.0, GY + 4.87, k * 1.05), WHITE));
    }
    sign(bigTopTex, 4.6, 1.15, dx - 2.55, GY + 5.6, 0, -Math.PI / 2);
    // Guy ropes out to stakes, as one set of lines.
    const lp: number[] = [];
    for (let i = 0; i < 32; i++) {
      const a = ((i + 0.5) / 32) * Math.PI * 2;
      if (doorAt(a, TENT.r, 1.5)) continue;
      const r1 = TENT.r + 4.2;
      lp.push(TX + Math.cos(a) * TENT.r, GY + TENT.wallH, TZ + Math.sin(a) * TENT.r, TX + Math.cos(a) * r1, GY + 0.15, TZ + Math.sin(a) * r1);
      put(paintMat, paint(new THREE.CylinderGeometry(0.06, 0.04, 0.5, 5).translate(TX + Math.cos(a) * r1, GY + 0.15, TZ + Math.sin(a) * r1), 0x6b4a2e));
    }
    const lg = geo(new THREE.BufferGeometry());
    lg.setAttribute("position", new THREE.Float32BufferAttribute(lp, 3));
    group.add(new THREE.LineSegments(lg, mat(new THREE.LineBasicMaterial({ color: 0xe8dcc0 }))));
    // Bulb strings from the cupola down over the roof to the eave.
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.13;
      const steps = 22;
      for (let k = 0; k <= steps; k++) {
        const r = 1.8 + (TENT.r + 0.3 - 1.8) * (k / steps);
        bulb(TX + Math.cos(a) * r, GY + roofH(Math.min(r, TENT.r), a) + 0.15, TZ + Math.sin(a) * r);
      }
    }
    // And round the eave.
    for (let i = 0; i < 120; i++) {
      const a = (i / 120) * Math.PI * 2;
      bulb(TX + Math.cos(a) * (TENT.r + 0.4), GY + TENT.wallH + 0.1, TZ + Math.sin(a) * (TENT.r + 0.4), i % 2 ? 0xffc24a : 0xfff1b8);
    }
  }

  // ---- Inside: the floor, the ring, the seats ------------------------------------------
  {
    // Dark boards under everything, a red carpet aisle, the sawdust ring.
    put(paintMat, paint(new THREE.CircleGeometry(TENT.r - 0.05, 64).rotateX(-Math.PI / 2).translate(TX, GY + 0.015, TZ), 0x4a3424));
    put(paintMat, paint(new THREE.RingGeometry(RING.r + 0.2, SEATS.r0 + 0.1, 64).rotateX(-Math.PI / 2).translate(TX, GY + 0.025, TZ), 0x8f1d24));
    put(metalMat, paint(new THREE.RingGeometry(SEATS.r0 - 0.05, SEATS.r0 + 0.1, 64).rotateX(-Math.PI / 2).translate(TX, GY + 0.03, TZ), GOLD));
    {
      const g = new THREE.CircleGeometry(RING.r, 64, 0, Math.PI * 2).rotateX(-Math.PI / 2);
      const pos = g.attributes.position as THREE.BufferAttribute;
      const c = new Float32Array(pos.count * 3);
      const a = new THREE.Color(0xe6c58a);
      const b = new THREE.Color(0xcaa266);
      for (let i = 0; i < pos.count; i++) {
        const r = Math.hypot(pos.getX(i), pos.getZ(i)) / RING.r;
        const k = 0.5 + 0.5 * Math.sin(r * 18) * 0.3 + (1 - r) * 0.2;
        const cc = a.clone().lerp(b, 1 - k);
        c.set([cc.r, cc.g, cc.b], i * 3);
      }
      g.setAttribute("color", new THREE.BufferAttribute(c, 3));
      put(paintMat, g.translate(TX, GY + 0.05, TZ));
      // A big gold star painted in the middle.
      const star = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const rr = i % 2 ? 1.0 : 2.4;
        const aa = (i / 10) * Math.PI * 2 - Math.PI / 2;
        if (i === 0) star.moveTo(Math.cos(aa) * rr, Math.sin(aa) * rr);
        else star.lineTo(Math.cos(aa) * rr, Math.sin(aa) * rr);
      }
      put(metalMat, paint(new THREE.ShapeGeometry(star).rotateX(-Math.PI / 2).translate(TX, GY + 0.06, TZ), GOLD));
    }
    // The curb: red and white blocks, a gold cap.
    const N = 32;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2;
      const th = Math.PI / 2 - a0 - (Math.PI * 2) / N;
      const col = i % 2 ? RED : WHITE;
      // Open ended: a capped wedge would lay a pie slice over the sawdust.
      const g = new THREE.CylinderGeometry(RING.r + 0.32, RING.r + 0.32, 0.5, 3, 1, true, th, (Math.PI * 2) / N);
      put(paintMat, paint(g.translate(TX, GY + 0.25, TZ), col));
      put(paintMat, paint(inward(new THREE.CylinderGeometry(RING.r + 0.02, RING.r + 0.02, 0.5, 3, 1, true, th, (Math.PI * 2) / N)).translate(TX, GY + 0.25, TZ), col));
      put(paintMat, paint(new THREE.RingGeometry(RING.r, RING.r + 0.34, 3, 1, -(a0 + (Math.PI * 2) / N), (Math.PI * 2) / N).rotateX(-Math.PI / 2).translate(TX, GY + 0.5, TZ), col));
    }
    put(metalMat, paint(new THREE.TorusGeometry(RING.r + 0.16, 0.12, 6, 64).rotateX(Math.PI / 2).translate(TX, GY + 0.52, TZ), GOLD));
    // Bleachers: tiers of blue and yellow benches, the risers dark.
    for (let k = 0; k < SEATS.tiers; k++) {
      const r0 = SEATS.r0 + k * SEATS.depth;
      const r1 = r0 + SEATS.depth;
      const y = GY + (k + 1) * SEATS.rise;
      const N2 = low ? 40 : 64;
      for (let i = 0; i < N2; i++) {
        const a0 = (i / N2) * Math.PI * 2;
        const a1 = ((i + 1) / N2) * Math.PI * 2;
        if (doorAt((a0 + a1) / 2, r0, 0.3)) continue;
        // After rotateX(-PI/2) a ring angle theta lands at atan2(z, x) = -theta,
        // so ask for [-a1, -a0] (mirroring instead would turn the face down).
        const top = new THREE.RingGeometry(r0, r1, 2, 1, -a1, a1 - a0).rotateX(-Math.PI / 2);
        put(paintMat, paint(top.translate(TX, y, TZ), Math.floor(i / 2) % 2 ? 0x2a5bd0 : 0xf2c14e));
        const riser = new THREE.CylinderGeometry(r0, r0, SEATS.rise, 2, 1, true, Math.PI / 2 - a1, a1 - a0);
        put(paintMat, paint(riser.translate(TX, y - SEATS.rise / 2, TZ), 0x3a2a20));
      }
    }
    // Walls of the door passages, so the seats end cleanly.
    for (const side of [-1, 1]) {
      for (const door of [0, Math.PI]) {
        const zz = TZ + side * (TENT.doorHalf + 0.3);
        const xs = door === 0 ? [TX + SEATS.r0 - 0.4, TX + TENT.r - 0.2] : [TX - TENT.r + 0.2, TX - SEATS.r0 + 0.4];
        box(paintMat, 0x8f1d24, xs[0], xs[1], GY, GY + SEATS.rise * SEATS.tiers + 0.4, zz - 0.15, zz + 0.15);
      }
    }
    // The rigging ring the spotlights and trapezes hang from.
    put(metalMat, paint(new THREE.TorusGeometry(TENT.poleR, 0.1, 6, 48).rotateX(Math.PI / 2).translate(TX, GY + 12.2, TZ), 0x8a8f9a));
    for (const a of poleA) {
      const x = TX + Math.cos(a) * TENT.poleR;
      const z = TZ + Math.sin(a) * TENT.poleR;
      // A spotlight can on each pole.
      put(metalMat, paint(new THREE.CylinderGeometry(0.35, 0.5, 0.9, 12).rotateX(Math.PI / 2).translate(x - Math.cos(a) * 0.5, GY + 12.0, z - Math.sin(a) * 0.5), 0x22242c));
    }
    // The podium: a striped drum with a brass rail.
    {
      const h = 0.38;
      put(paintMat, paint(new THREE.CylinderGeometry(1.0, 1.05, h, 20).translate(PODIUM.x, GY + h / 2, PODIUM.z), RED));
      put(metalMat, paint(new THREE.TorusGeometry(1.0, 0.05, 6, 24).rotateX(Math.PI / 2).translate(PODIUM.x, GY + h, PODIUM.z), GOLD));
      collide(PODIUM.x - 0.8, PODIUM.x + 0.8, PODIUM.z - 0.8, PODIUM.z + 0.8, GY, GY + h);
    }
    // The drum pedestal in the middle of the ring.
    {
      put(paintMat, paint(new THREE.CylinderGeometry(DRUM.r, DRUM.r, DRUM.h, 28).translate(DRUM.x, GY + DRUM.h / 2, DRUM.z), BLUE));
      put(metalMat, paint(new THREE.TorusGeometry(DRUM.r, 0.06, 6, 28).rotateX(Math.PI / 2).translate(DRUM.x, GY + DRUM.h, DRUM.z), GOLD));
      put(metalMat, paint(new THREE.TorusGeometry(DRUM.r, 0.06, 6, 28).rotateX(Math.PI / 2).translate(DRUM.x, GY + 0.06, DRUM.z), GOLD));
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        rod(metalMat, GOLD, V(DRUM.x + Math.cos(a) * DRUM.r, GY + 0.08, DRUM.z + Math.sin(a) * DRUM.r), V(DRUM.x + Math.cos(a + 0.31) * DRUM.r, GY + DRUM.h - 0.04, DRUM.z + Math.sin(a + 0.31) * DRUM.r), 0.025, 5);
      }
      put(paintMat, paint(new THREE.CircleGeometry(DRUM.r - 0.02, 28).rotateX(-Math.PI / 2).translate(DRUM.x, GY + DRUM.h + 0.005, DRUM.z), WHITE));
      const s = DRUM.r * 0.82;
      collide(DRUM.x - s, DRUM.x + s, DRUM.z - s, DRUM.z + s, GY, GY + DRUM.h);
    }
    // The hoops' stands (the hoops themselves are separate meshes, to wobble and burn).
    for (const h of HOOPS) {
      const f = hoopFrame(h);
      for (const s of [-1, 1]) {
        const px = f.x + -f.nz * s * (h.r + 0.18);
        const pz = f.z + f.nx * s * (h.r + 0.18);
        rod(metalMat, GOLD, V(px, GY, pz), V(px, GY + h.y, pz), 0.06);
        put(paintMat, paint(new THREE.CylinderGeometry(0.3, 0.36, 0.14, 12).translate(px, GY + 0.07, pz), RED));
      }
    }
  }
  /** The bleachers' floor, local, or null. */
  const seatHeight = (lx: number, lz: number): number | null => {
    const dx = lx - TX;
    const dz = lz - TZ;
    if (Math.abs(dx) > TENT.r || Math.abs(dz) > TENT.r) return null;
    const r = Math.hypot(dx, dz);
    if (r < SEATS.r0 || r >= TENT.r - 0.2) return null;
    if (doorAt(Math.atan2(dz, dx), r, 0.3)) return null;
    const k = Math.min(SEATS.tiers - 1, Math.floor((r - SEATS.r0) / SEATS.depth));
    return GY + (k + 1) * SEATS.rise;
  };

  // ---- Balloon Blades: the knife booth -------------------------------------------------
  {
    const x0 = BOOTH.x - BOOTH.hw;
    const x1 = BOOTH.x + BOOTH.hw;
    const zb = BOOTH.boardZ;
    const zf = BOOTH.counterZ;
    // Floor, back board, side walls.
    box(paintMat, 0x7a5a3c, x0, x1, GY, GY + 0.12, zb - 1, zf + 0.6, false);
    box(paintMat, 0x5b3a1e, x0, x1, GY, GY + 4.6, zb - 0.8, zb, true);
    for (const x of [x0, x1]) {
      box(paintMat, 0x1d2a6b, x - 0.15, x + 0.15, GY, GY + 4.6, zb - 0.8, zf + 0.4);
      for (let y = GY + 0.4; y < GY + 4.6; y += 0.8) box(metalMat, GOLD, x - 0.17, x + 0.17, y, y + 0.08, zb - 0.8, zf + 0.4, false);
    }
    // The sunburst face the balloons hang on.
    sign(boardTex, BOOTH.hw * 2 - 0.4, 4.1, BOOTH.x, GY + 2.35, zb + 0.02, 0);
    // The counter: wood top, red front with gold stars.
    box(paintMat, 0xa8202a, x0 + 0.15, x1 - 0.15, GY, GY + 1.0, zf - 0.5, zf, true);
    box(paintMat, 0xc29a6b, x0 + 0.1, x1 - 0.1, GY + 1.0, GY + 1.08, zf - 0.6, zf + 0.12, false);
    for (let i = 0; i < 7; i++) {
      const x = x0 + 1.2 + i * ((BOOTH.hw * 2 - 2.4) / 6);
      put(metalMat, paint(new THREE.CircleGeometry(0.18, 5).rotateZ(Math.PI / 2).translate(x, GY + 0.55, zf + 0.01), GOLD));
    }
    // A knife rack on the counter, for show.
    for (let i = 0; i < 5; i++) box(paintMat, 0x2b1a12, BOOTH.x + 3 + i * 0.22, BOOTH.x + 3.1 + i * 0.22, GY + 1.08, GY + 1.3, zf - 0.4, zf - 0.2, false);
    // Striped awning sloping over the front, and the sign.
    {
      const W = BOOTH.hw * 2 + 0.6;
      const N = 12;
      for (let i = 0; i < N; i++) {
        const xa = x0 - 0.3 + (i / N) * W;
        const g = new THREE.BoxGeometry(W / N, 0.08, zf - zb + 2.4).rotateX(-0.22).translate(xa + W / N / 2, GY + 5.0, (zb + zf) / 2 + 0.6);
        put(canvasMat, paint(g, i % 2 ? RED : WHITE));
      }
      // Scallops.
      for (let i = 0; i < 24; i++) {
        const xa = x0 - 0.3 + (i / 24) * W;
        const z = zf + 1.75;
        const y = GY + 4.47;
        const pg = new THREE.BufferGeometry();
        pg.setAttribute("position", new THREE.Float32BufferAttribute([xa, y, z, xa + W / 48, y - 0.4, z, xa + W / 24, y, z], 3));
        pg.computeVertexNormals();
        put(canvasMat, paint(pg, i % 2 ? GOLD : BLUE));
      }
      box(paintMat, 0x1d2a6b, BOOTH.x - 4.4, BOOTH.x + 4.4, GY + 5.25, GY + 6.65, zf + 0.6, zf + 0.75, false);
      sign(bladesTex, 8.6, 1.3, BOOTH.x, GY + 5.95, zf + 0.77, 0);
      for (let i = 0; i <= 20; i++) {
        bulb(BOOTH.x - 4.4 + i * 0.44, GY + 6.72, zf + 0.8, 0xfff1b8);
        bulb(BOOTH.x - 4.4 + i * 0.44, GY + 5.18, zf + 0.8, 0xfff1b8);
      }
      for (const x of [x0 + 0.2, x1 - 0.2]) rod(paintMat, WHITE, V(x, GY, zf + 1.6), V(x, GY + 4.6, zf + 1.6), 0.08);
    }
    // The bottom rail the sliding row runs along.
    box(metalMat, GOLD, x0 + 0.5, x1 - 0.5, GY + 0.78, GY + 0.86, zb + 0.05, zb + 0.2, false);
    // Prizes: giant plush on the side shelves (simple, cheerful shapes).
    const plush = [0xff9ec7, 0x9be7ff, 0xffe28a, 0xb7f5a6, 0xd7b2ff];
    for (let i = 0; i < 5; i++) {
      for (const side of [-1, 1]) {
        const x = BOOTH.x + side * (BOOTH.hw - 0.55);
        const z = zf - 1.2 - i * 1.6;
        const c = plush[(i + (side > 0 ? 2 : 0)) % plush.length];
        put(paintMat, paint(new THREE.SphereGeometry(0.32, 12, 8).scale(1, 1.1, 1).translate(x, GY + 3.65, z), c));
        put(paintMat, paint(new THREE.SphereGeometry(0.22, 12, 8).translate(x, GY + 4.15, z), c));
        for (const e of [-1, 1]) put(paintMat, paint(new THREE.SphereGeometry(0.08, 8, 6).translate(x + e * 0.14, GY + 4.33, z), c));
      }
      box(paintMat, 0x5b3a1e, x0 + 0.15, x0 + 1.0, GY + 3.25, GY + 3.33, zb, zf - 0.2, false);
      box(paintMat, 0x5b3a1e, x1 - 1.0, x1 - 0.15, GY + 3.25, GY + 3.33, zb, zf - 0.2, false);
    }
  }
  // The wheel, which spins.
  const wheel = new THREE.Group();
  wheel.position.set(WHEEL.x, WHEEL.y, BOOTH.boardZ + 0.12);
  group.add(wheel);
  {
    const ring = new THREE.Mesh(geo(new THREE.CylinderGeometry(WHEEL.r + 0.45, WHEEL.r + 0.45, 0.12, 40).rotateX(Math.PI / 2)), mat(new THREE.MeshStandardMaterial({ color: 0xfff6e8, roughness: 0.6 })));
    wheel.add(ring);
    const segs = new THREE.Mesh(
      geo(
        (() => {
          const parts: THREE.BufferGeometry[] = [];
          for (let i = 0; i < 16; i++) {
            const g = new THREE.CircleGeometry(WHEEL.r + 0.4, 4, (i / 16) * Math.PI * 2, Math.PI / 8).translate(0, 0, 0.065);
            parts.push(paint(g, i % 2 ? 0xe23b3b : 0x2457c5));
          }
          const m = mergeGeometries(parts)!;
          parts.forEach((p) => p.dispose());
          return m;
        })(),
      ),
      mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 })),
    );
    wheel.add(segs);
    const hub = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.22, 0.22, 0.3, 16).rotateX(Math.PI / 2)), mat(new THREE.MeshStandardMaterial({ color: GOLD, roughness: 0.3, metalness: 0.6 })));
    wheel.add(hub);
  }

  // ---- The snack stands ----------------------------------------------------------------
  for (const s of STANDS) {
    const c = s.kind === "popcorn" ? 0xe23b3b : s.kind === "candy" ? 0xe86fb4 : 0xe8c12e;
    box(paintMat, WHITE, s.x - 1.8, s.x + 1.8, GY, GY + 1.1, s.z - 1.2, s.z + 1.2);
    for (let i = 0; i < 6; i++) box(paintMat, c, s.x - 1.8 + i * 0.6, s.x - 1.5 + i * 0.6, GY + 0.05, GY + 1.05, s.z - 1.22, s.z - 1.21, false);
    for (const dx of [-1.7, 1.7]) for (const dz of [-1.1, 1.1]) rod(paintMat, WHITE, V(s.x + dx, GY + 1.1, s.z + dz), V(s.x + dx, GY + 3.0, s.z + dz), 0.05, 6);
    // A striped canopy.
    for (let i = 0; i < 8; i++) {
      const g = new THREE.ConeGeometry(2.9, 1.1, 8, 1, true, (i / 8) * Math.PI * 2, Math.PI / 4).translate(s.x, GY + 3.5, s.z);
      put(canvasMat, paint(g, i % 2 ? c : WHITE));
    }
    put(metalMat, paint(new THREE.SphereGeometry(0.16, 10, 8).translate(s.x, GY + 4.15, s.z), GOLD));
    const row = s.kind === "popcorn" ? 0 : s.kind === "candy" ? 1 : 2;
    const sm = sign(standTex, 3.0, 0.5, s.x, GY + 2.75, s.z - 1.25, Math.PI, 0, 1, 1 - (row + 1) / 3, 1 - row / 3);
    sm.rotation.y = Math.PI;
    // Wares on the counter.
    if (s.kind === "popcorn") {
      put(glowMat, paint(new THREE.BoxGeometry(0.9, 0.9, 0.7).translate(s.x, GY + 1.55, s.z), 0xfff3c4));
      for (let i = 0; i < 40; i++) put(paintMat, paint(new THREE.IcosahedronGeometry(0.07, 0).translate(s.x - 0.35 + rand() * 0.7, GY + 1.2 + rand() * 0.6, s.z - 0.25 + rand() * 0.5), 0xfff6d8));
    } else if (s.kind === "candy") {
      for (let i = 0; i < 5; i++) {
        const x = s.x - 1.0 + i * 0.5;
        rod(paintMat, WHITE, V(x, GY + 1.1, s.z), V(x, GY + 1.6, s.z), 0.02, 4);
        put(paintMat, paint(new THREE.SphereGeometry(0.22, 10, 8).translate(x, GY + 1.75, s.z), i % 2 ? 0xffb3d9 : 0xa8e0ff));
      }
    } else {
      put(paintMat, paint(new THREE.CylinderGeometry(0.35, 0.35, 0.8, 14).translate(s.x, GY + 1.5, s.z), 0xffe46b));
      for (let i = 0; i < 4; i++) put(paintMat, paint(new THREE.CylinderGeometry(0.08, 0.07, 0.2, 8).translate(s.x + 0.6 + i * 0.22, GY + 1.2, s.z - 0.4), 0xfff3a0));
    }
  }

  // ---- The circus train, parked behind the tent ------------------------------------------
  for (const w of WAGONS) {
    const g = new THREE.Group();
    g.position.set(w.x, GY, w.z);
    g.rotation.y = w.yaw;
    const parts: Array<[THREE.BufferGeometry, number]> = [
      [new THREE.BoxGeometry(2.6, 2.5, 6.2).translate(0, 2.0, 0), w.color],
      [new THREE.BoxGeometry(2.8, 0.2, 6.4).translate(0, 3.3, 0), GOLD],
      [new THREE.BoxGeometry(2.8, 0.2, 6.4).translate(0, 0.75, 0), GOLD],
      [new THREE.CylinderGeometry(1.4, 1.4, 6.3, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).translate(0, 3.35, 0).scale(1, 0.4, 1), w.color],
    ];
    for (let i = -1; i <= 1; i += 2) {
      for (let j = -1; j <= 1; j += 2) {
        parts.push([new THREE.TorusGeometry(0.55, 0.1, 6, 14).rotateY(Math.PI / 2).translate(i * 1.42, 0.6, j * 2.2), 0xf2c14e]);
        parts.push([new THREE.CylinderGeometry(0.06, 0.06, 1.0, 5).rotateZ(Math.PI / 2).translate(i * 1.42, 0.6, j * 2.2), 0x6a3a1a]);
      }
    }
    // Bars on one side, a painted star on the other.
    for (let k = 0; k < 9; k++) parts.push([new THREE.CylinderGeometry(0.04, 0.04, 2.2, 5).translate(1.32, 2.0, -2.6 + k * 0.65), GOLD]);
    for (const [pg, c] of parts) {
      pg.applyMatrix4(new THREE.Matrix4().makeRotationY(w.yaw));
      pg.translate(w.x, GY, w.z);
      put(c === GOLD ? metalMat : paintMat, paint(pg, c));
    }
    void g;
    collide(w.x - 3.2, w.x + 3.2, w.z - 3.2, w.z + 3.2, GY, GY + 3.4);
  }

  // ---- The human cannonball: a cannon and a net -------------------------------------------
  const cannonDir = new THREE.Vector3(NET.x - CANNON.x, 0, NET.z - CANNON.z).normalize();
  const cannonYaw = Math.atan2(cannonDir.x, cannonDir.z);
  const cannonMouth = new THREE.Vector3();
  {
    const elev = THREE.MathUtils.degToRad(42);
    const axis = new THREE.Vector3(cannonDir.x * Math.cos(elev), Math.sin(elev), cannonDir.z * Math.cos(elev));
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
    const pivot = new THREE.Vector3(CANNON.x, GY + 1.25, CANNON.z);
    const barrel = (g: THREE.BufferGeometry, along: number, c: number, m = paintMat) => {
      g.translate(0, along, 0).applyQuaternion(q).translate(pivot.x, pivot.y, pivot.z);
      put(m, paint(g, c));
    };
    barrel(new THREE.CylinderGeometry(0.62, 0.78, 4.2, 20), 1.2, RED);
    barrel(new THREE.TorusGeometry(0.66, 0.09, 8, 24).rotateX(Math.PI / 2), 3.25, GOLD, metalMat);
    barrel(new THREE.TorusGeometry(0.76, 0.08, 8, 24).rotateX(Math.PI / 2), 0.2, GOLD, metalMat);
    barrel(new THREE.CylinderGeometry(0.5, 0.5, 0.06, 18), 3.31, 0x1a1a1a);
    cannonMouth.copy(new THREE.Vector3(0, 3.3, 0).applyQuaternion(q)).add(pivot);
    // A carriage on two big spoked wheels, and stars on the barrel's carriage.
    const side = new THREE.Vector3(Math.cos(cannonYaw), 0, -Math.sin(cannonYaw));
    for (const sgn of [-1, 1]) {
      const c = pivot.clone().addScaledVector(side, sgn * 0.95);
      put(metalMat, paint(new THREE.TorusGeometry(0.9, 0.1, 8, 26).rotateY(cannonYaw + Math.PI / 2).translate(c.x, GY + 0.92, c.z), GOLD));
      for (let k = 0; k < 4; k++) {
        put(paintMat, paint(new THREE.BoxGeometry(0.07, 1.7, 0.07).rotateZ((k * Math.PI) / 4).rotateY(cannonYaw + Math.PI / 2).translate(c.x, GY + 0.92, c.z), 0x6a3a1a));
      }
    }
    box(paintMat, 0x2a62c9, CANNON.x - 0.8, CANNON.x + 0.8, GY, GY + 0.7, CANNON.z - 0.8, CANNON.z + 0.8);
  }
  {
    // The net: four posts, a red frame and a white mesh on top.
    const { x, z, hw, hd, h } = NET;
    for (const [px, pz] of [[x - hw, z - hd], [x + hw, z - hd], [x - hw, z + hd], [x + hw, z + hd]]) {
      put(metalMat, paint(new THREE.CylinderGeometry(0.1, 0.12, h, 8).translate(px, GY + h / 2, pz), 0x8a8f9a));
    }
    box(paintMat, RED, x - hw - 0.15, x + hw + 0.15, GY + h - 0.12, GY + h + 0.05, z - hd - 0.15, z - hd + 0.05, false);
    box(paintMat, RED, x - hw - 0.15, x + hw + 0.15, GY + h - 0.12, GY + h + 0.05, z + hd - 0.05, z + hd + 0.15, false);
    box(paintMat, RED, x - hw - 0.15, x - hw + 0.05, GY + h - 0.12, GY + h + 0.05, z - hd, z + hd, false);
    box(paintMat, RED, x + hw - 0.05, x + hw + 0.15, GY + h - 0.12, GY + h + 0.05, z - hd, z + hd, false);
    for (let i = -6; i <= 6; i++) {
      put(paintMat, paint(new THREE.BoxGeometry(0.03, 0.03, hd * 2).translate(x + (i / 6) * hw, GY + h - 0.08, z), 0xf4f4f4));
    }
    for (let j = -5; j <= 5; j++) {
      put(paintMat, paint(new THREE.BoxGeometry(hw * 2, 0.03, 0.03).translate(x, GY + h - 0.08, z + (j / 5) * hd), 0xf4f4f4));
    }
    collide(x - hw, x + hw, z - hd, z + hd, GY, GY + h - 0.1);
  }

  // ---- Bunting and lamp poles down the midway ----------------------------------------
  {
    const xs = [-44, -36, -28, -20, -12];
    const flagCols = [RED, GOLD, BLUE, 0x3ddc84, 0xe86fb4, WHITE];
    for (const x of xs) {
      for (const s of [-1, 1]) {
        const z = s * 7.5;
        rod(paintMat, WHITE, V(x, GY, z), V(x, GY + 5.2, z), 0.09);
        put(metalMat, paint(new THREE.SphereGeometry(0.16, 8, 6).translate(x, GY + 5.3, z), GOLD));
      }
      // A zig-zag of bunting across the path.
      const n = 14;
      for (let i = 0; i < n; i++) {
        const t0 = i / n;
        const t1 = (i + 1) / n;
        const zA = -7.5 + 15 * t0;
        const zB = -7.5 + 15 * t1;
        const yA = GY + 5.0 - Math.sin(t0 * Math.PI) * 0.9;
        const yB = GY + 5.0 - Math.sin(t1 * Math.PI) * 0.9;
        const pg = new THREE.BufferGeometry();
        pg.setAttribute("position", new THREE.Float32BufferAttribute([x, yA, zA, x, (yA + yB) / 2 - 0.55, (zA + zB) / 2, x, yB, zB], 3));
        pg.computeVertexNormals();
        put(canvasMat, paint(pg, flagCols[(i + xs.indexOf(x)) % flagCols.length]));
      }
      bulbString(V(x, GY + 5.1, -7.5), V(x, GY + 5.1, 7.5), 16, 1.0);
    }
    // Strings of bulbs along both sides of the midway, pole to pole.
    for (let i = 0; i + 1 < xs.length; i++) for (const s of [-1, 1]) bulbString(V(xs[i], GY + 5.15, s * 7.5), V(xs[i + 1], GY + 5.15, s * 7.5), 12, 0.6);
    // And from the last poles to the tent's eave.
    for (const s of [-1, 1]) bulbString(V(-12, GY + 5.15, s * 7.5), V(TX - TENT.r + 0.5, GY + TENT.wallH + 0.1, s * 6), 10, 0.5);
    // A ticket booth just inside the arch.
    const tbx = GATE_X + 5;
    const tbz = -6.2;
    box(paintMat, RED, tbx - 1.2, tbx + 1.2, GY, GY + 2.6, tbz - 1.2, tbz + 1.2);
    box(metalMat, GOLD, tbx - 1.3, tbx + 1.3, GY + 2.6, GY + 2.75, tbz - 1.3, tbz + 1.3, false);
    put(canvasMat, paint(new THREE.ConeGeometry(1.9, 1.3, 8).translate(tbx, GY + 3.4, tbz), WHITE));
    put(glowMat, paint(new THREE.PlaneGeometry(1.4, 0.8).translate(tbx, GY + 1.75, tbz + 1.22), 0xfff1c4));
  }

  // ---- Merge the buckets ---------------------------------------------------------------
  const snowMaterials: THREE.Material[] = [lawnMat, paintMat, canvasMat];
  for (const [m, list] of buckets) {
    const g = mergeGeometries(list);
    list.forEach((p) => p.dispose());
    if (!g) continue;
    geos.push(g);
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = m !== glowMat;
    mesh.receiveShadow = m !== glowMat;
    if (m === glowMat || m === metalMat) mesh.userData.noSnow = true;
    group.add(mesh);
  }

  // ---- Bulbs, as points ----------------------------------------------------------------
  const dot = softDot();
  if (dot) texs.push(dot);
  const bulbGeo = geo(new THREE.BufferGeometry());
  bulbGeo.setAttribute("position", new THREE.Float32BufferAttribute(bulbPts, 3));
  bulbGeo.setAttribute("color", new THREE.Float32BufferAttribute(bulbCol, 3));
  const bulbMat = mat(new THREE.PointsMaterial({ size: 0.42, map: dot ?? undefined, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  const bulbs = new THREE.Points(bulbGeo, bulbMat);
  bulbs.frustumCulled = false;
  group.add(bulbs);

  // ---- The hoops, which wobble, and the fire ---------------------------------------------
  const hoopMat = mat(new THREE.MeshStandardMaterial({ color: GOLD, roughness: 0.3, metalness: 0.6, emissive: 0x3a2400 }));
  const flameMat = mat(new THREE.MeshBasicMaterial({ color: 0xff8a1f, transparent: true, opacity: 0.9, toneMapped: false, depthWrite: false, blending: THREE.AdditiveBlending }));
  const hoopObjs = HOOPS.map((h) => {
    const f = hoopFrame(h);
    const g = new THREE.Group();
    g.position.set(f.x, GY + h.y, f.z);
    // The ring's axis is the way through it.
    g.rotation.y = Math.atan2(f.nx, f.nz);
    group.add(g);
    const ring = new THREE.Mesh(geo(new THREE.TorusGeometry(h.r, 0.07, 8, 40)), hoopMat);
    g.add(ring);
    let fire: THREE.Mesh | null = null;
    if (h.fire) {
      const parts: THREE.BufferGeometry[] = [];
      const n = low ? 18 : 30;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const len = 0.35 + (i % 3) * 0.12;
        const c = new THREE.ConeGeometry(0.12, len, 5).translate(0, len / 2, 0);
        c.rotateZ(a - Math.PI / 2);
        c.translate(Math.cos(a) * h.r, Math.sin(a) * h.r, 0);
        parts.push(c);
      }
      const mg = mergeGeometries(parts)!;
      parts.forEach((p) => p.dispose());
      fire = new THREE.Mesh(geo(mg), flameMat);
      fire.renderOrder = 3;
      g.add(fire);
    }
    return { h, g, fire, wobble: 0 };
  });

  // ---- Spotlights: additive cones from the rigging --------------------------------------
  const beamMat = mat(new THREE.MeshBasicMaterial({ color: 0xfff2c8, transparent: true, opacity: 0.075, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
  const poolMat = mat(new THREE.MeshBasicMaterial({ color: 0xfff0c0, map: dot ?? undefined, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  const beamGeo = geo(new THREE.CylinderGeometry(0.25, 1.9, 1, 24, 1, true).translate(0, -0.5, 0));
  const poolGeo = geo(new THREE.CircleGeometry(2.4, 24).rotateX(-Math.PI / 2));
  const spots = poleA.map((a, i) => {
    const src = V(TX + Math.cos(a) * (TENT.poleR - 0.6), GY + 11.9, TZ + Math.sin(a) * (TENT.poleR - 0.6));
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.copy(src);
    beam.renderOrder = 4;
    beam.userData.alwaysDraw = true;
    group.add(beam);
    const pool = new THREE.Mesh(poolGeo, poolMat);
    pool.renderOrder = 4;
    group.add(pool);
    return { src, beam, pool, target: V(TX, GY + 0.07, TZ), phase: i * 1.7 };
  });
  const tmpQ = new THREE.Quaternion();
  const DOWN = new THREE.Vector3(0, -1, 0);

  // ---- The crowd: two instanced meshes ---------------------------------------------------
  interface Fan {
    x: number;
    y: number;
    z: number;
    yaw: number;
    off: number;
    keen: number;
  }
  const fans: Fan[] = [];
  for (let k = 0; k < SEATS.tiers; k++) {
    const r = SEATS.r0 + (k + 0.55) * SEATS.depth;
    const y = GY + (k + 1) * SEATS.rise;
    const n = Math.floor((Math.PI * 2 * r) / (low ? 1.5 : 1.05));
    for (let i = 0; i < n; i++) {
      const a = ((i + (k % 2) * 0.5) / n) * Math.PI * 2;
      if (doorAt(a, r, 0.8)) continue;
      if (rand() < 0.22) continue;
      fans.push({ x: TX + Math.cos(a) * r, y, z: TZ + Math.sin(a) * r, yaw: Math.atan2(TX - (TX + Math.cos(a) * r), TZ - (TZ + Math.sin(a) * r)), off: rand() * 10, keen: 0.6 + rand() * 0.6 });
    }
  }
  const bodyGeo = geo(
    (() => {
      const a = new THREE.CylinderGeometry(0.2, 0.24, 0.62, 8).translate(0, 0.31, 0);
      const arms = new THREE.BoxGeometry(0.62, 0.12, 0.14).translate(0, 0.5, 0.05);
      const m = mergeGeometries([a.toNonIndexed(), arms.toNonIndexed()])!;
      a.dispose();
      arms.dispose();
      return m;
    })(),
  );
  const headGeo = geo(new THREE.SphereGeometry(0.16, 10, 8).translate(0, 0.82, 0));
  const fanMat = mat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }));
  const bodies = new THREE.InstancedMesh(bodyGeo, fanMat, fans.length);
  const heads = new THREE.InstancedMesh(headGeo, fanMat, fans.length);
  const shirt = [0xe23b3b, 0x2f7cf6, 0xf2c14e, 0x3ddc84, 0xb36bff, 0xff8a2a, 0xf5f5f5, 0x25303d, 0xe86fb4];
  const skin = [0xf1c8a6, 0xd9a277, 0xa86b45, 0x6e4228, 0xffdcc0];
  const fanM = new THREE.Matrix4();
  const fanQ = new THREE.Quaternion();
  const fanS = new THREE.Vector3(1, 1, 1);
  const fanP = new THREE.Vector3();
  const Y_AXIS = new THREE.Vector3(0, 1, 0);
  fans.forEach((f, i) => {
    fanQ.setFromAxisAngle(Y_AXIS, f.yaw);
    fanM.compose(fanP.set(f.x, f.y, f.z), fanQ, fanS);
    bodies.setMatrixAt(i, fanM);
    heads.setMatrixAt(i, fanM);
    bodies.setColorAt(i, new THREE.Color(shirt[i % shirt.length]));
    heads.setColorAt(i, new THREE.Color(skin[(i * 7) % skin.length]));
  });
  bodies.castShadow = false;
  heads.castShadow = false;
  bodies.frustumCulled = false;
  heads.frustumCulled = false;
  group.add(bodies, heads);

  // ---- People: a ringmaster and two trapeze artists --------------------------------------
  const dancePose = createDancePose();
  const ringmaster = buildProceduralPilot(undefined, "tuxedo");
  ringmaster.group.position.set(PODIUM.x + 1.7, GY, PODIUM.z - 0.2);
  ringmaster.group.rotation.y = Math.atan2(RING.x - (PODIUM.x + 1.7), RING.z - PODIUM.z);
  group.add(ringmaster.group);
  {
    // A top hat, on the head joint so it nods with him.
    const hat = new THREE.Group();
    const black = mat(new THREE.MeshStandardMaterial({ color: 0x15151a, roughness: 0.5 }));
    const band = mat(new THREE.MeshStandardMaterial({ color: 0xc9202c, roughness: 0.5 }));
    hat.add(new THREE.Mesh(geo(new THREE.CylinderGeometry(0.26, 0.26, 0.03, 18)), black));
    const crown = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.16, 0.17, 0.32, 18).translate(0, 0.17, 0)), black);
    hat.add(crown);
    hat.add(new THREE.Mesh(geo(new THREE.CylinderGeometry(0.172, 0.172, 0.06, 18).translate(0, 0.05, 0)), band));
    hat.position.set(0, 0.3, 0);
    hat.rotation.x = -0.12;
    ringmaster.head.add(hat);
  }
  interface Flyer {
    pilot: ProceduralPilot;
    pivot: THREE.Group;
    side: number;
  }
  const flyers: Flyer[] = [];
  const ropeMat = mat(new THREE.LineBasicMaterial({ color: 0xd8cfb8 }));
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(TX + side * 4.2, GY + 12.2, TZ);
    group.add(pivot);
    const L = 5.2;
    const rg = geo(new THREE.BufferGeometry());
    rg.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, -0.6, 0, -L, -0.6, 0, 0, 0.6, 0, -L, 0.6], 3));
    pivot.add(new THREE.LineSegments(rg, ropeMat));
    const bar = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.04, 0.04, 1.3, 6).rotateX(Math.PI / 2)), hoopMat);
    bar.position.y = -L;
    pivot.add(bar);
    const pilot = buildProceduralPilot(undefined, side < 0 ? "gilt" : "aurora");
    pilot.group.position.y = -L + 0.04;
    pilot.group.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    pivot.add(pilot.group);
    flyers.push({ pilot, pivot, side });
  }

  // ---- The stars --------------------------------------------------------------------------
  const mkBeast = (a: Animal, kind: AnimalKind, x: number, z: number, yaw: number): Beast => {
    group.add(a.root);
    const lion = kind === "lion";
    return {
      a,
      kind,
      x,
      z,
      y: GY + 0.05,
      yaw,
      vy: 0,
      speed: 0,
      grounded: true,
      pose: restPose(),
      want: { rear: 0, bow: 0, call: 0 },
      queue: [],
      step: null,
      ridden: false,
      hoopsOn: false,
      trickT: 0,
      trick: null,
      spraying: false,
      idle: 0,
      idling: true,
      squash: 0,
      maxSpeed: lion ? 5.5 : 3.2,
      runSpeed: lion ? 10 : 5.6,
      turn: lion ? 2.6 : 1.6,
      jumpV: lion ? 7.6 : 5.2,
      accel: lion ? 12 : 6,
      rad: lion ? 0.7 : 1.4,
    };
  };
  const lion = mkBeast(buildLion(), "lion", RING.x - 3, RING.z - 4, Math.PI / 2);
  const elephant = mkBeast(buildElephant(), "elephant", RING.x, RING.z + 8.8, -Math.PI / 2);
  const beasts = [lion, elephant];
  /** Peanut waits in the aisle on the ring's south side, out of the lion's way. */
  const ELE_HOME = { x: RING.x, z: RING.z + 8.8, yaw: -Math.PI / 2 };

  // ---- Particles: confetti (and balloon shreds), and water/sparks ----------------------
  const makeParticles = (n: number, size: number, additive: boolean, map: THREE.Texture | null) => {
    const g = geo(new THREE.BufferGeometry());
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) pos[i * 3 + 1] = -9999;
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const m = mat(
      new THREE.PointsMaterial({
        size,
        vertexColors: true,
        map: map ?? undefined,
        transparent: additive || !!map,
        depthWrite: !additive,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        toneMapped: !additive,
      }),
    );
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    group.add(pts);
    const vel = new Float32Array(n * 3);
    const life = new Float32Array(n);
    const grav = new Float32Array(n);
    let next = 0;
    let live = 0;
    return {
      emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, c: THREE.Color, t: number, g2: number) {
        const i = next;
        next = (next + 1) % n;
        pos.set([x, y, z], i * 3);
        vel.set([vx, vy, vz], i * 3);
        col.set([c.r, c.g, c.b], i * 3);
        life[i] = t;
        grav[i] = g2;
        live = Math.max(live, 1);
      },
      step(dt: number, drag: number) {
        if (!live) return;
        let any = 0;
        for (let i = 0; i < n; i++) {
          if (life[i] <= 0) continue;
          life[i] -= dt;
          if (life[i] <= 0) {
            pos[i * 3 + 1] = -9999;
            continue;
          }
          any++;
          vel[i * 3 + 1] -= grav[i] * dt;
          const k = Math.exp(-drag * dt);
          vel[i * 3] *= k;
          vel[i * 3 + 2] *= k;
          pos[i * 3] += vel[i * 3] * dt;
          pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
          pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
          if (pos[i * 3 + 1] < GY + 0.08) {
            pos[i * 3 + 1] = GY + 0.08;
            vel[i * 3] = vel[i * 3 + 1] = vel[i * 3 + 2] = 0;
          }
        }
        live = any;
        (g.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        (g.attributes.color as THREE.BufferAttribute).needsUpdate = true;
      },
    };
  };
  const confetti = makeParticles(low ? 260 : 520, 0.13, false, null);
  const sparks = makeParticles(low ? 220 : 420, 0.32, true, dot);
  const CONF = [0xff3b5c, 0x2fa7ff, 0xffd43b, 0x3ddc84, 0xb36bff, 0xfff6e8].map((c) => new THREE.Color(c));
  const WATER = new THREE.Color(0x9fdcff);
  const SPLASH = new THREE.Color(0xbfeaff);
  const FIRE = [new THREE.Color(0xffb347), new THREE.Color(0xff5a1f), new THREE.Color(0xffe08a)];
  const cTmp = new THREE.Color();
  const burstConfetti = (x: number, y: number, z: number, n: number, up = 6) => {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 1 + Math.random() * 4;
      confetti.emit(x, y, z, Math.cos(a) * s, up * (0.6 + Math.random() * 0.6), Math.sin(a) * s, CONF[i % CONF.length], 3 + Math.random() * 2, 3.2);
    }
  };

  // ---- Knives and balloons -----------------------------------------------------------------
  const knifeGeo = geo(
    (() => {
      // A chunky carnival knife: a broad steel blade and a red handle, pointing +z.
      const blade = paint(new THREE.BoxGeometry(0.075, 0.012, 0.32).translate(0, 0, 0.2), 0xd9dde6);
      const tip = paint(new THREE.ConeGeometry(0.0375, 0.1, 4).rotateX(Math.PI / 2).rotateZ(Math.PI / 4).scale(1, 0.32, 1).translate(0, 0, 0.41), 0xd9dde6);
      const guard = paint(new THREE.BoxGeometry(0.14, 0.03, 0.03).translate(0, 0, 0.03), GOLD);
      const handle = paint(new THREE.CylinderGeometry(0.026, 0.03, 0.2, 8).rotateX(Math.PI / 2).translate(0, 0, -0.08), 0xc9202c);
      const pommel = paint(new THREE.SphereGeometry(0.035, 8, 6).translate(0, 0, -0.19), GOLD);
      const m = mergeGeometries([blade, tip, guard, handle, pommel])!;
      [blade, tip, guard, handle, pommel].forEach((p) => p.dispose());
      return m;
    })(),
  );
  const knifeMat = mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.5 }));
  const KNIFE_POOL = KNIVES + 2;
  const knifeMesh = new THREE.InstancedMesh(knifeGeo, knifeMat, KNIFE_POOL);
  knifeMesh.frustumCulled = false;
  knifeMesh.count = 0;
  group.add(knifeMesh);
  const handKnife = new THREE.Mesh(knifeGeo, knifeMat);
  handKnife.visible = false;
  handKnife.renderOrder = 10;
  handKnife.scale.setScalar(0.8);
  group.add(handKnife);
  const balloonGeo = geo(
    (() => {
      const b = new THREE.SphereGeometry(BALLOON_R, 16, 12).scale(1, 1.18, 1);
      const knot = new THREE.ConeGeometry(0.05, 0.08, 6).translate(0, -BALLOON_R * 1.18 - 0.02, 0);
      const m = mergeGeometries([b.toNonIndexed(), knot.toNonIndexed()])!;
      b.dispose();
      knot.dispose();
      return m;
    })(),
  );
  const balloonMat = mat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.22, metalness: 0.05, emissive: 0x111111 }));
  let board: Balloon[] = freshBoard(Math.floor(Math.random() * 99));
  const balloonMesh = new THREE.InstancedMesh(balloonGeo, balloonMat, board.length);
  balloonMesh.frustumCulled = false;
  group.add(balloonMesh);
  const popped = new Set<number>();
  const paintBoard = () => {
    board.forEach((b, i) => balloonMesh.setColorAt(i, cTmp.set(b.golden ? 0xffd23a : b.color)));
    if (balloonMesh.instanceColor) balloonMesh.instanceColor.needsUpdate = true;
  };
  paintBoard();
  const BAL_Z = BOOTH.boardZ + 0.42;

  // ---- State -----------------------------------------------------------------------------
  const audio = createCircusAudio();
  let save = parseSave(safeGet(SAVE_KEY));
  const persist = () => safeSet(SAVE_KEY, JSON.stringify(save));
  const today = () => new Date().toISOString().slice(0, 10);
  const pay = (want: number, why: string) => {
    const n = capPay(save, want, today());
    persist();
    if (n > 0) host.earn(n, why);
    return n;
  };
  let mode: CircusMode = "walk";
  let ridden: Beast | null = null;
  let jumpHeld = true;
  let toast = "";
  let toastT = 0;
  const say = (s: string, t = 3.2) => {
    toast = s;
    toastT = t;
  };
  let applause = 0;
  let standT = 0;
  const streak = new Set<Trick>();
  let lastTrickAt = -999;
  const lastPaid = new Map<Trick, number>();
  let clock = 0;
  let autoT = 10;
  let lastPlayer = new THREE.Vector3(1e9, 0, 1e9);
  let near = false;
  let inside = false;
  let night = false;
  let muted = false;

  interface Flying {
    p0: [number, number, number];
    v0: [number, number, number];
    t: number;
    prev: [number, number, number];
    slot: number;
  }
  interface Stuck {
    x: number;
    y: number;
    z: number;
    /** Stuck in the wheel: its angle and radius there, and spin with it. */
    wheel: null | { a: number; r: number };
    tilt: number;
    yaw: number;
    slot: number;
  }
  const knife = {
    left: KNIVES,
    score: 0,
    t: 0,
    flying: [] as Flying[],
    stuck: [] as Stuck[],
    nextSlot: 0,
    done: null as KnifeDone | null,
    cool: 0,
    raise: 1,
  };
  const knifeReset = () => {
    knife.left = KNIVES;
    knife.score = 0;
    knife.t = 0;
    knife.flying = [];
    knife.stuck = [];
    knife.nextSlot = 0;
    knife.done = null;
    knife.cool = 0;
    knife.raise = 0;
    popped.clear();
    board = freshBoard(Math.floor(Math.random() * 99));
    paintBoard();
    knifeMesh.count = 0;
  };

  // ---- Animal motion ----------------------------------------------------------------------
  const SEA_Y = 0.25;
  const overSea = (x: number, z: number) =>
    Math.hypot(x, z) > CIRCUS_R - 1.5 && !(x > CAUSE_X0 && x < 0 && Math.abs(z - CAUSE_Z) < CAUSE_HALF);
  const groundAt = (b: Beast, x: number, z: number) => {
    if (overSea(x, z)) return SEA_Y;
    const onDrum = Math.hypot(x - DRUM.x, z - DRUM.z) < DRUM.r * 0.9;
    if (onDrum && b.y >= GY + DRUM.h - 0.25) return GY + DRUM.h;
    return ringDist(x, z) < RING.r + 0.3 ? GY + 0.05 : GY;
  };
  const drumBlocks = (b: Beast, x: number, z: number) => Math.hypot(x - DRUM.x, z - DRUM.z) < DRUM.r + b.rad * 0.6 && b.y < GY + DRUM.h - 0.25;

  const leap = (b: Beast, v = b.jumpV) => {
    if (!b.grounded) return;
    b.vy = v;
    b.grounded = false;
    if (inside || b.ridden) audio.whoosh();
  };

  /** Move a beast along its heading by `speed`, with walls when ridden. */
  const stepBeast = (b: Beast, dt: number, walls: boolean) => {
    const dx = Math.sin(b.yaw) * b.speed * dt;
    const dz = Math.cos(b.yaw) * b.speed * dt;
    let nx = b.x + dx;
    let nz = b.z + dz;
    const ok = (x: number, z: number) => rideable(x, z, b.rad * 0.5) && !drumBlocks(b, x, z);
    if (walls && ok(b.x, b.z)) {
      if (!ok(nx, nz)) {
        if (ok(nx, b.z)) nz = b.z;
        else if (ok(b.x, nz)) nx = b.x;
        else {
          nx = b.x;
          nz = b.z;
          b.speed *= 0.3;
        }
      }
    }
    // Hoops: leap a stride early when lined up and moving; score going through.
    for (const ho of hoopObjs) {
      const h = ho.h;
      if (b.grounded && b.speed > 3.2 && (b.hoopsOn || b.ridden) && b.kind === "lion" && hoopAhead(h, b.x, b.z, b.yaw, Math.min(3.2, b.speed * 0.36))) {
        const lift = h.y - 1.05;
        leap(b, Math.sqrt(2 * GRAV * Math.max(0.6, lift)));
      }
      if (crossedHoop(h, b.x, b.z, nx, nz)) {
        const air = b.y - groundAt(b, nx, nz);
        if (b.kind === "elephant") {
          // Peanut does not fit. Peanut goes through anyway.
          ho.wobble = 1;
          b.squash = 1;
          hoopDone(b, h);
        } else if (air > 0.45) {
          ho.wobble = 0.6;
          hoopDone(b, h);
        }
      }
    }
    b.x = nx;
    b.z = nz;
    // Up and down.
    const g = groundAt(b, b.x, b.z);
    if (!b.grounded) {
      b.vy -= GRAV * dt;
      b.y += b.vy * dt;
      if (b.y <= g) {
        b.y = g;
        b.vy = 0;
        b.grounded = true;
        if (g > GY + 0.5) performed("drum", b.ridden, b);
      }
    } else if (b.y > g + 0.05) {
      b.grounded = false;
      b.vy = 0;
    } else b.y = g;
    const stride = b.kind === "lion" ? 3.0 : 2.0;
    b.pose.phase += b.speed * dt * stride;
    const walk = b.kind === "lion" ? 1.6 : 1.2;
    const gal = b.kind === "lion" ? 4.5 : 3.6;
    b.pose.gait = Math.min(1, b.speed / walk) + Math.min(1, Math.max(0, (b.speed - gal) / 2.5));
    b.pose.pitch = b.grounded ? ease(b.pose.pitch, 0, 8, dt) : THREE.MathUtils.clamp(b.vy / 10, -0.6, 0.6);
    b.pose.tuck = ease(b.pose.tuck, b.grounded ? 0 : 1, 10, dt);
  };

  const hoopDone = (b: Beast, h: Hoop) => {
    const f = hoopFrame(h);
    if (h.fire) for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2;
      sparks.emit(f.x + -f.nz * Math.cos(a) * h.r, GY + h.y + Math.sin(a) * h.r, f.z + f.nx * Math.cos(a) * h.r, (Math.random() - 0.5) * 3, Math.random() * 3, (Math.random() - 0.5) * 3, FIRE[i % 3], 0.8 + Math.random() * 0.6, -1.5);
    }
    burstConfetti(f.x, GY + h.y + 1, f.z, 30, 4);
    if (b.ridden) {
      save.hoops++;
      persist();
    }
    performed("hoop", b.ridden, b, h.fire);
  };

  /** A trick happened: the crowd, the streak, and maybe some coins. */
  const performed = (t: Trick, paid: boolean, b: Beast | null, fire = true) => {
    if (clock - lastTrickAt > STREAK_WINDOW) streak.clear();
    lastTrickAt = clock;
    const fresh = !streak.has(t);
    streak.add(t);
    applause = Math.min(1, applause + 0.5 + (fresh ? 0.2 : 0));
    if (inside || b?.ridden) audio.cheer(false);
    const lines = CALLS[t];
    const who = b ? NAMES[b.kind] : "";
    let line = lines[Math.floor(Math.random() * lines.length)];
    if (b && t === "hoop" && b.kind === "elephant") line = "Peanut squeezed through the hoop! Somehow!";
    if (paid) {
      const base = t === "hoop" && !fire ? 3 : TRICK_INFO[t].pay;
      const last = lastPaid.get(t) ?? -999;
      if (clock - last > (t === "hoop" ? 2 : 6)) {
        lastPaid.set(t, clock);
        const n = pay(base, `🎪 ${TRICK_INFO[t].label}${who ? `, ${who}` : ""}`);
        if (n > 0) line += ` +${n} ✦`;
      }
      if (streak.size >= OVATION_AT) {
        streak.clear();
        ovation();
        return;
      }
    }
    say(line);
  };

  const ovation = () => {
    standT = 5;
    applause = 1;
    save.ovations++;
    persist();
    audio.cheer(true);
    audio.cymbal();
    for (const s of [-1, 1]) burstConfetti(TX + s * 5, GY + 11, TZ, 90, 2);
    burstConfetti(TX, GY + 12, TZ, 120, 1);
    const n = pay(OVATION_PAY, "🎪 Standing ovation at the Vibe Circus");
    say(`🌟 STANDING OVATION! The whole tent is on its feet!${n > 0 ? ` +${n} ✦` : ""}`, 5);
  };

  // ---- AI: scripted tricks and idling ------------------------------------------------------
  const facePodium = (b: Beast) => () => Math.atan2(PODIUM.x - b.x, PODIUM.z - b.z);
  const faceCrowdFrom = (b: Beast) => () => {
    // Out towards the nearest bleachers, away from the ring's middle.
    const a = Math.atan2(b.z - RING.z, b.x - RING.x);
    return Math.atan2(Math.cos(a), Math.sin(a));
  };
  const lapSteps = (b: Beast, speed: number, turns: number, r = LAP_R, hoops = true): Step[] => {
    const a0 = Math.atan2(b.z - RING.z, b.x - RING.x);
    const out: Step[] = [{ k: "go", x: RING.x + Math.cos(a0) * r, z: RING.z + Math.sin(a0) * r, speed: Math.min(speed, 3.5) }];
    const n = Math.ceil(12 * turns);
    for (let i = 1; i <= n; i++) {
      const a = a0 + (i / 12) * Math.PI * 2;
      out.push({ k: "go", x: RING.x + Math.cos(a) * r, z: RING.z + Math.sin(a) * r, speed, hoops });
    }
    return out;
  };
  /** Bring a beast that wandered off (after a ride) back to the ring by the west door. */
  const homeSteps = (b: Beast): Step[] => {
    const d = ringDist(b.x, b.z);
    if (d < RING.r + 2) return [];
    const out: Step[] = [];
    if (d > TENT.r - 1) out.push({ k: "go", x: TX - TENT.r - 3, z: TZ, speed: 3 });
    out.push({ k: "go", x: TX - SEATS.r0 + 1, z: TZ, speed: 3 });
    return out;
  };
  const busy = (b: Beast) => b.ridden || (!b.idling && (b.queue.length > 0 || b.step !== null));
  const trickSteps = (t: Trick, b: Beast, paid: boolean): Step[] | null => {
    const home = homeSteps(b);
    switch (t) {
      case "hoop":
        if (b.kind !== "lion") return null;
        return [
          ...home,
          { k: "do", f: () => audio.drumroll(1.6) },
          ...lapSteps(b, 7.6, 1.05),
          { k: "hold", dur: 0.9, bow: 1, face: facePodium(b) },
        ];
      case "roar":
        if (b.kind !== "lion") return null;
        return [
          ...home,
          { k: "hold", dur: 0.5, face: facePodium(b) },
          {
            k: "do",
            f: () => {
              if (inside) audio.roar();
              performed("roar", paid, b);
            },
          },
          { k: "hold", dur: 1.9, rear: 0.6, call: 1, face: facePodium(b) },
        ];
      case "drum": {
        if (b.kind !== "elephant") return null;
        const a = Math.atan2(b.z - DRUM.z, b.x - DRUM.x);
        const ax = DRUM.x + Math.cos(a) * 2.9;
        const az = DRUM.z + Math.sin(a) * 2.9;
        return [
          ...home,
          { k: "go", x: ax, z: az, speed: 2.4 },
          { k: "do", f: () => audio.drumroll(1.0) },
          { k: "hop", x: DRUM.x, z: DRUM.z, dur: 0.9, h: 1.3, y1: GY + DRUM.h },
          {
            k: "do",
            f: () => {
              audio.trumpet();
              performed("drum", paid, b);
            },
          },
          { k: "hold", dur: 2.6, rear: 0.75, call: 1, face: facePodium(b) },
          { k: "hop", x: ax, z: az, dur: 0.8, h: 0.9, y1: GY + 0.05 },
        ];
      }
      case "spray":
        if (b.kind !== "elephant") return null;
        return [
          ...home,
          { k: "hold", dur: 0.7, face: faceCrowdFrom(b) },
          {
            k: "do",
            f: () => {
              audio.trumpet();
              audio.splash();
              performed("spray", paid, b);
            },
          },
          { k: "hold", dur: 3.0, call: 1, rear: 0.25, spray: true, face: faceCrowdFrom(b) },
        ];
      case "bow":
        return [...home, { k: "hold", dur: 0.6, face: facePodium(b) }, { k: "hold", dur: 1.8, bow: 1, face: facePodium(b) }];
      default:
        return null;
    }
  };
  /** Ask the show for a trick. `paid` when the player asked (ringmaster or rider). */
  const request = (t: Trick, paid: boolean) => {
    const who = TRICK_INFO[t].who;
    const list = who === "both" ? beasts : beasts.filter((b) => b.kind === who);
    let any = false;
    for (const b of list) {
      if (b.ridden) {
        if (paid) say(`You're riding ${NAMES[b.kind]}! ${b.kind === "lion" ? "Gallop through a hoop yourself." : "Press E for the fountain."}`);
        continue;
      }
      const steps = trickSteps(t, b, paid && (who !== "both" || b === list[0]));
      if (!steps) continue;
      b.queue = steps;
      b.step = null;
      b.idle = 0;
      b.idling = false;
      b.hoopsOn = false;
      any = true;
    }
    if (t === "bow" && any) window.setTimeout(() => performed("bow", paid, null), 1100);
    return any;
  };

  const runAI = (b: Beast, dt: number) => {
    if (!b.step) b.step = b.queue.shift() ?? null;
    const s = b.step;
    if (!s) {
      b.idling = true;
      // Idle. The lion paces the curb; Peanut sways at home.
      b.idle += dt;
      b.want.rear = b.want.bow = b.want.call = 0;
      b.spraying = false;
      if (b.kind === "lion") {
        const home = homeSteps(b);
        b.queue = home.length ? home : lapSteps(b, 1.5, 0.5, 2.5, false);
      } else {
        const d = Math.hypot(b.x - ELE_HOME.x, b.z - ELE_HOME.z);
        if (d > 0.6) b.queue = [...homeSteps(b), { k: "go", x: ELE_HOME.x, z: ELE_HOME.z, speed: 1.6 }];
        else {
          b.speed = approach(b.speed, 0, 4 * dt);
          b.yaw += wrap(ELE_HOME.yaw - b.yaw) * Math.min(1, dt * 1.5);
          stepBeast(b, dt, false);
        }
      }
      return;
    }
    if (s.k === "go") {
      b.hoopsOn = !!s.hoops;
      const want = Math.atan2(s.x - b.x, s.z - b.z);
      const diff = wrap(want - b.yaw);
      const turn = (b.kind === "lion" ? 5 : 2.4) * dt;
      b.yaw += THREE.MathUtils.clamp(diff, -turn, turn);
      const align = Math.max(0.15, Math.cos(diff));
      b.speed = approach(b.speed, s.speed * align, b.accel * dt);
      stepBeast(b, dt, false);
      const d = Math.hypot(s.x - b.x, s.z - b.z);
      // Done on arrival, or once it is behind us (a leap can carry past it).
      if (d < Math.max(0.45, b.speed * dt * 2.5) || (d < 2.4 && Math.cos(diff) < 0.1)) b.step = null;
    } else if (s.k === "hold") {
      s.t = (s.t ?? 0) + dt;
      b.speed = approach(b.speed, 0, 10 * dt);
      if (s.face) b.yaw += wrap(s.face() - b.yaw) * Math.min(1, dt * 5);
      b.want.rear = s.rear ?? 0;
      b.want.bow = s.bow ?? 0;
      b.want.call = s.call ?? 0;
      b.spraying = !!s.spray && s.t > 0.4;
      stepBeast(b, dt, false);
      if (s.t >= s.dur) {
        b.step = null;
        b.want.rear = b.want.bow = b.want.call = 0;
        b.spraying = false;
      }
    } else if (s.k === "hop") {
      if (s.x0 === undefined) {
        s.x0 = b.x;
        s.z0 = b.z;
        s.y0 = b.y;
        s.t = 0;
      }
      s.t = (s.t ?? 0) + dt;
      const u = Math.min(1, s.t / s.dur);
      b.yaw += wrap(Math.atan2(s.x - s.x0, s.z - s.z0!) - b.yaw) * Math.min(1, dt * 8);
      b.x = s.x0 + (s.x - s.x0) * u;
      b.z = s.z0! + (s.z - s.z0!) * u;
      b.y = s.y0! + (s.y1 - s.y0!) * u + Math.sin(u * Math.PI) * s.h;
      b.grounded = u >= 1;
      b.pose.tuck = Math.sin(u * Math.PI);
      b.speed = 0;
      if (u >= 1) {
        b.step = null;
        b.vy = 0;
        if (inside) audio.thunk();
      }
    } else {
      s.f();
      b.step = null;
    }
  };

  const poseBeast = (b: Beast, dt: number) => {
    const p = b.pose;
    p.t += dt;
    p.rear = ease(p.rear, b.want.rear, 5, dt);
    p.bow = ease(p.bow, b.want.bow, 5, dt);
    p.call = ease(p.call, b.want.call, 7, dt);
    b.squash = Math.max(0, b.squash - dt * 1.6);
    b.a.root.position.set(b.x, 0, b.z);
    b.a.root.rotation.y = b.yaw;
    b.a.lift.position.y = b.y;
    // Squeezing through a hoop: thin and long for a moment.
    const sq = Math.sin(b.squash * Math.PI) * 0.35;
    b.a.root.scale.set(1 - sq, 1 - sq * 0.4, 1 + sq * 0.6);
    b.a.pose(p);
    if (b.spraying && (inside || b.ridden)) {
      const m = b.a.mouth(tmpV);
      const fx = Math.sin(b.yaw);
      const fz = Math.cos(b.yaw);
      for (let i = 0; i < (low ? 3 : 6); i++) {
        sparks.emit(m.x - CX, m.y, m.z - CZ, fx * (5 + Math.random() * 2) + (Math.random() - 0.5) * 1.2, 6.5 + Math.random() * 2, fz * (5 + Math.random() * 2) + (Math.random() - 0.5) * 1.2, WATER, 1.6, 9.8);
      }
    }
  };
  const tmpV = new THREE.Vector3();

  // ---- The knife game -----------------------------------------------------------------------
  const eye = new THREE.Vector3();
  const look = new THREE.Vector3();
  const fwd = new THREE.Vector3(0, 0, -1);
  const right = new THREE.Vector3(1, 0, 0);
  const up = new THREE.Vector3(0, 1, 0);
  let shotYaw = 0;
  let shotPitch = 0;
  const knifeStart = () => {
    mode = "knife";
    knifeReset();
    audio.drumroll(0.8);
    say("🔪 Tap or click a balloon to throw. Fifteen knives, sixty seconds.", 4);
  };
  const knifeFinish = () => {
    if (knife.done) return;
    const total = board.length;
    const p = popped.size;
    const prize = knifePrize(knife.score, p, total);
    const record = knife.score > save.best;
    if (record) save.best = knife.score;
    persist();
    const got = pay(prize, `🔪 Balloon Blades: ${p} of ${total} popped`);
    knife.done = { score: knife.score, popped: p, total, prize: got, rank: knifeRank(p, total), best: save.best, record };
    if (p >= total) {
      audio.cheer(true);
      audio.cymbal();
      burstConfetti(BOOTH.x, GY + 3, BOOTH.boardZ + 1.5, 120, 3);
    } else audio.cheer(false);
  };
  const throwKnife = (o: THREE.Vector3 | undefined, d: THREE.Vector3 | undefined) => {
    if (mode !== "knife" || knife.done || knife.left <= 0 || knife.cool > 0) return;
    // The hand, low and to the right of the eye.
    const hand = handPos(tmpV);
    const from: [number, number, number] = [hand.x, hand.y, hand.z];
    let ox: number, oy: number, oz: number, dx: number, dy: number, dz: number;
    if (o && d) {
      ox = o.x - CX;
      oy = o.y;
      oz = o.z - CZ;
      dx = d.x;
      dy = d.y;
      dz = d.z;
    } else {
      ox = eye.x;
      oy = eye.y;
      oz = eye.z;
      dx = fwd.x;
      dy = fwd.y;
      dz = fwd.z;
    }
    // Where the ray meets the balloons' plane; past it, somewhere far.
    let to: [number, number, number];
    if (dz < -0.05) {
      const t = (BAL_Z - oz) / dz;
      to = [ox + dx * t, oy + dy * t, BAL_Z];
    } else to = [ox + dx * 14, oy + dy * 14, oz + dz * 14];
    // A throw at a balloon goes where that balloon will be when the blade
    // arrives, so a tap on a spinning one still lands. Misses stay misses.
    if (to[2] === BAL_Z) {
      let best = -1;
      let bd = BALLOON_R * 1.5;
      for (let i = 0; i < board.length; i++) {
        if (popped.has(i)) continue;
        const bp = balloonAt(board[i], knife.t);
        const d = Math.hypot(to[0] - bp.x, (to[1] - bp.y) / 1.18);
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      if (best >= 0) {
        const ox2 = to[0] - balloonAt(board[best], knife.t).x;
        const oy2 = to[1] - balloonAt(board[best], knife.t).y;
        for (let k = 0; k < 3; k++) {
          const fly = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) / KNIFE_SPEED;
          const bp = balloonAt(board[best], knife.t + fly);
          to = [bp.x + ox2 * 0.5, bp.y + oy2 * 0.5, BAL_Z];
        }
      }
    }
    const v0 = aimVelocity(from, to);
    knife.flying.push({ p0: from, v0, t: 0, prev: [...from], slot: knife.nextSlot++ % KNIFE_POOL });
    knife.left--;
    knife.cool = 0.18;
    knife.raise = 0;
    audio.whoosh();
  };
  const handPos = (out: THREE.Vector3) =>
    out
      .copy(eye)
      .addScaledVector(fwd, 0.55)
      .addScaledVector(right, 0.28 * Math.min(1, knife.raise))
      .addScaledVector(up, -0.3 - (1 - Math.min(1, knife.raise)) * 0.35);
  const kM = new THREE.Matrix4();
  const kQ = new THREE.Quaternion();
  const kE = new THREE.Euler();
  const kS = new THREE.Vector3(1.25, 1.25, 1.25);
  const kP = new THREE.Vector3();
  const stepKnives = (dt: number) => {
    knife.cool = Math.max(0, knife.cool - dt);
    knife.raise = Math.min(1, knife.raise + dt * 3.5);
    if (!knife.done) knife.t += dt;
    const tb = knife.t;
    // Balloons.
    for (let i = 0; i < board.length; i++) {
      const b = board[i];
      if (popped.has(i)) {
        kM.makeScale(0, 0, 0);
        balloonMesh.setMatrixAt(i, kM);
        continue;
      }
      const p = balloonAt(b, tb);
      const bob = 1 + Math.sin(tb * 2 + i) * 0.02;
      kM.makeScale(bob, bob, bob).setPosition(p.x, p.y, BAL_Z);
      balloonMesh.setMatrixAt(i, kM);
    }
    balloonMesh.instanceMatrix.needsUpdate = true;
    // Flying knives.
    const keep: Flying[] = [];
    for (const f of knife.flying) {
      f.t += dt;
      const p = knifeAt(f.p0, f.v0, f.t);
      let gone = false;
      // Through the balloon plane this step? Check every balloon there.
      if (f.prev[2] > BAL_Z && p[2] <= BAL_Z) {
        const u = (f.prev[2] - BAL_Z) / (f.prev[2] - p[2]);
        const hx = f.prev[0] + (p[0] - f.prev[0]) * u;
        const hy = f.prev[1] + (p[1] - f.prev[1]) * u;
        for (let i = 0; i < board.length; i++) {
          if (popped.has(i)) continue;
          const bp = balloonAt(board[i], tb);
          if (Math.hypot(hx - bp.x, (hy - bp.y) / 1.18) < BALLOON_R + 0.07) {
            popped.add(i);
            const pts = popScore(board[i]);
            knife.score += pts;
            audio.pop();
            cTmp.set(board[i].golden ? 0xffd23a : board[i].color);
            for (let k = 0; k < 26; k++) {
              const a = Math.random() * Math.PI * 2;
              confetti.emit(bp.x, bp.y, BAL_Z + 0.05, Math.cos(a) * 2.5, Math.sin(a) * 2.5 + 1, 0.8 + Math.random() * 1.5, cTmp, 1.2, 6);
            }
            if (board[i].golden) {
              say("✨ The golden balloon! +5", 2.5);
              for (let k = 0; k < 40; k++) sparks.emit(bp.x, bp.y, BAL_Z + 0.1, (Math.random() - 0.5) * 4, (Math.random() - 0.3) * 4, Math.random() * 2, FIRE[2], 1, 2);
            }
            break;
          }
        }
      }
      // The board's face: stick in it if it's on the board.
      const face = BOOTH.boardZ + 0.06;
      if (f.prev[2] > face && p[2] <= face) {
        const u = (f.prev[2] - face) / (f.prev[2] - p[2]);
        const sx = f.prev[0] + (p[0] - f.prev[0]) * u;
        const sy = f.prev[1] + (p[1] - f.prev[1]) * u;
        if (Math.abs(sx - BOOTH.x) < BOOTH.hw - 0.3 && sy > GY + 0.2 && sy < GY + 4.4) {
          const wr = Math.hypot(sx - WHEEL.x, sy - WHEEL.y);
          const onWheel = wr < WHEEL.r + 0.45;
          const ang = Math.atan2(sy - WHEEL.y, sx - WHEEL.x) - tb * WHEEL.spin;
          const sk: Stuck = { x: sx, y: sy, z: face + (onWheel ? 0.16 : 0.0), wheel: onWheel ? { a: ang, r: wr } : null, tilt: -0.2 + Math.random() * 0.25, yaw: (Math.random() - 0.5) * 0.3, slot: f.slot };
          knife.stuck.push(sk);
          audio.thunk();
          gone = true;
        }
      }
      if (f.t > 2.5 || p[1] < GY - 1) gone = true;
      f.prev = p;
      if (!gone) keep.push(f);
    }
    knife.flying = keep;
    // Draw: stuck first, then flying, in the instanced pool.
    let n = 0;
    for (const s of knife.stuck) {
      let x = s.x;
      let y = s.y;
      let roll = 0;
      if (s.wheel) {
        const a = s.wheel.a + tb * WHEEL.spin;
        x = WHEEL.x + Math.cos(a) * s.wheel.r;
        y = WHEEL.y + Math.sin(a) * s.wheel.r;
        roll = tb * WHEEL.spin;
      }
      // Pointing into the board (-z), handle out.
      kE.set(s.tilt, Math.PI + s.yaw, roll);
      kQ.setFromEuler(kE);
      kM.compose(kP.set(x, y, s.z + 0.42), kQ, kS);
      knifeMesh.setMatrixAt(n++, kM);
      if (n >= KNIFE_POOL) break;
    }
    for (const f of knife.flying) {
      if (n >= KNIFE_POOL) break;
      const p = f.prev;
      // End over end, along the way it is going.
      const vx = f.v0[0];
      const vy = f.v0[1] - 7 * f.t;
      const vz = f.v0[2];
      const yaw = Math.atan2(vx, vz);
      const pitch = -Math.atan2(vy, Math.hypot(vx, vz));
      kE.set(pitch + f.t * 26, yaw, 0, "YXZ");
      kQ.setFromEuler(kE);
      kM.compose(kP.set(p[0], p[1], p[2]), kQ, kS);
      knifeMesh.setMatrixAt(n++, kM);
    }
    knifeMesh.count = n;
    knifeMesh.instanceMatrix.needsUpdate = true;
    // The knife in your hand.
    handKnife.visible = mode === "knife" && knife.left > 0 && !knife.done && knife.cool <= 0.05;
    if (handKnife.visible) {
      handPos(handKnife.position);
      kE.set(shotPitch - 0.5 - (1 - knife.raise) * 0.8, shotYaw + Math.PI + 0.12, -0.35, "YXZ");
      handKnife.quaternion.setFromEuler(kE);
    }
    if (!knife.done && ((knife.left <= 0 && knife.flying.length === 0) || knife.t >= ROUND_SECONDS || popped.size >= board.length)) knifeFinish();
  };

  // ---- What E does here ---------------------------------------------------------------------
  type Act = { kind: "ride"; b: Beast } | { kind: "ringmaster" } | { kind: "knife" } | { kind: "cannon" } | null;
  const whatHere = (l: THREE.Vector3): Act => {
    if (!near) return null;
    let best: Act = null;
    let bestD = Infinity;
    for (const b of beasts) {
      if (b.ridden) continue;
      const d = Math.hypot(l.x - b.x, l.z - b.z) - (b.kind === "elephant" ? 1.6 : 0.8);
      if (d < 2.6 && Math.abs(l.y - b.y) < 3 && d < bestD) {
        best = { kind: "ride", b };
        bestD = d;
      }
    }
    const dp = Math.hypot(l.x - PODIUM.x, l.z - PODIUM.z);
    if (dp < 1.9 && dp < bestD + 0.5) return { kind: "ringmaster" };
    if (best) return best;
    if (Math.hypot(l.x - CANNON.x, l.z - CANNON.z) < 3 && l.y < GY + 2) return { kind: "cannon" };
    if (Math.abs(l.x - BOOTH.x) < BOOTH.hw - 0.4 && l.z > BOOTH.counterZ - 0.2 && l.z < BOOTH.counterZ + 2.6 && l.y < GY + 1.5) return { kind: "knife" };
    return null;
  };
  const local = (p: THREE.Vector3) => tmpL.set(p.x - CX, p.y, p.z - CZ);
  const tmpL = new THREE.Vector3();

  const mount = (b: Beast) => {
    // Stop whatever it was doing.
    b.queue = [];
    b.step = null;
    b.want.rear = b.want.bow = b.want.call = 0;
    b.spraying = false;
    b.speed = 0;
    b.ridden = true;
    b.hoopsOn = false;
    ridden = b;
    mode = "ride";
    jumpHeld = true;
    if (b.kind === "lion") audio.roar();
    else audio.trumpet();
    say(b.kind === "lion" ? "🦁 You're riding Sir Pounce! Gallop through a hoop, Space to leap, E to roar." : "🐘 You're riding Peanut! Jump onto the drum, hold Space to fly, E for the trunk fountain.", 5);
  };
  const dismount = (): THREE.Vector3 | null => {
    const b = ridden;
    if (!b) return null;
    b.ridden = false;
    b.trickT = 0;
    b.trick = null;
    b.want.rear = b.want.bow = b.want.call = 0;
    b.spraying = false;
    ridden = null;
    mode = "walk";
    // Step off to the left, or the right if that is a wall.
    const side = b.kind === "elephant" ? 2.4 : 1.5;
    for (const s of [1, -1]) {
      const x = b.x + Math.cos(b.yaw) * side * s;
      const z = b.z - Math.sin(b.yaw) * side * s;
      if (rideable(x, z) || inTent(x, z)) return new THREE.Vector3(x + CX, Math.max(GY, groundAt(b, x, z)) + 0.05, z + CZ);
    }
    return new THREE.Vector3(b.x + CX, b.y + 0.1, b.z + CZ);
  };

  // ---- The human cannonball's flight --------------------------------------------------------
  let cannonT = -1;
  let peanutFlew = false;
  const cannonFrom = new THREE.Vector3();
  const netTop = new THREE.Vector3(NET.x, GY + NET.h + 0.05, NET.z);
  const LOAD = 1.4;
  const BOUNCE = 1.1;
  const cannonFly = (dt: number) => {
    cannonT += Math.min(dt, 0.1);
    let x: number, y: number, z: number;
    if (cannonT < LOAD) {
      // Climbing in: you sit at the mouth while the drum rolls.
      x = cannonFrom.x; y = cannonFrom.y - 0.6; z = cannonFrom.z;
    } else if (cannonT < LOAD + CANNON_FLIGHT) {
      const u = (cannonT - LOAD) / CANNON_FLIGHT;
      x = THREE.MathUtils.lerp(cannonFrom.x, netTop.x, u);
      z = THREE.MathUtils.lerp(cannonFrom.z, netTop.z, u);
      y = THREE.MathUtils.lerp(cannonFrom.y, netTop.y, u) + 4 * CANNON_ARC * u * (1 - u);
      if (Math.random() < 0.6) sparks.emit(x, y, z, (Math.random() - 0.5), (Math.random() - 0.5), (Math.random() - 0.5), CONF[(Math.random() * CONF.length) | 0], 0.9, 0.5);
    } else {
      const k = Math.min(1, (cannonT - LOAD - CANNON_FLIGHT) / BOUNCE);
      x = netTop.x; z = netTop.z;
      y = netTop.y + Math.abs(Math.sin(k * Math.PI * 2)) * 1.6 * (1 - k);
    }
    if (cannonT >= LOAD && cannonT - Math.min(dt, 0.1) < LOAD) {
      audio.thunk();
      audio.cymbal();
      for (let i = 0; i < 50; i++) {
        sparks.emit(cannonMouth.x, cannonMouth.y, cannonMouth.z, (Math.random() - 0.5) * 4, Math.random() * 4, (Math.random() - 0.5) * 4, FIRE[i % 3], 0.6 + Math.random() * 0.6, -1);
      }
    }
    const landT = LOAD + CANNON_FLIGHT;
    if (cannonT >= landT && cannonT - Math.min(dt, 0.1) < landT) {
      burstConfetti(netTop.x, netTop.y + 1, netTop.z, 60, 6);
      audio.cheer(true);
      performed("leap", true, null);
      say("💥 Human cannonball! Right in the net. The crowd goes wild.", 4);
    }
    if (cannonT >= LOAD + CANNON_FLIGHT + BOUNCE) cannonT = -1;
    return { x: x + CX, y, z: z + CZ, yaw: cannonYaw };
  };

  const ui0 = (): CircusUi => ({ near: false, inTent: false, mode: "walk", action: null, ride: null, ringmaster: null, applause: 0, streak: 0, knife: null, toast: "", stats: "" });

  const api: Circus = {
    group,
    boxes,
    entrance: new THREE.Vector3(CX + CAUSE_X0 - 4, 1, CZ + CAUSE_Z),
    spawn: new THREE.Vector3(CX + GATE_X + 4, GY + 0.3, CZ + 2.2),
    spawnYaw: Math.PI / 2,
    snowMaterials,
    heightAt(x, z) {
      return seatHeight(x - CX, z - CZ);
    },
    contains(p) {
      const l = local(p);
      return nearCircus(l.x, l.z) && p.y > -5 && p.y < 60;
    },
    act(p) {
      if (mode === "knife" || cannonT >= 0) {
        return true;
      }
      if (mode === "ride" && ridden) {
        const b = ridden;
        if (b.trickT > 0 || !b.grounded) return true;
        if (b.kind === "lion") {
          b.trickT = 1.6;
          b.trick = "roar";
          b.want.rear = 0.55;
          b.want.call = 1;
          audio.roar();
          performed("roar", true, b);
        } else {
          b.trickT = 2.8;
          b.trick = "spray";
          b.want.call = 1;
          b.want.rear = 0.35;
          audio.trumpet();
          audio.splash();
          performed("spray", true, b);
        }
        return true;
      }
      if (mode === "ringmaster") {
        mode = "walk";
        say("🎩 You stepped down. The show goes on!");
        return true;
      }
      const l = local(p);
      const a = whatHere(l);
      if (!a) return false;
      if (a.kind === "ride") mount(a.b);
      else if (a.kind === "cannon") {
        cannonT = 0;
        cannonFrom.copy(cannonMouth);
        audio.drumroll(LOAD);
        say("🎯 In you go. Three, two, one...", 2);
      } else if (a.kind === "ringmaster") {
        mode = "ringmaster";
        audio.cymbal();
        say("🎩 You're the ringmaster! Pick a trick. Four different ones in a row brings the house down.", 5);
      } else knifeStart();
      return true;
    },
    riding() {
      return (mode === "ride" && !!ridden) || cannonT >= 0;
    },
    ride(dt, input) {
      if (cannonT >= 0) return cannonFly(dt);
      const b = ridden;
      if (!b) return { x: lastPlayer.x, y: lastPlayer.y, z: lastPlayer.z, yaw: 0 };
      const d = Math.min(dt, 0.1);
      if (b.trickT > 0) {
        b.trickT -= d;
        b.spraying = b.trick === "spray" && b.trickT < 2.4;
        if (b.trickT <= 0) {
          b.trickT = 0;
          b.trick = null;
          b.want.rear = b.want.call = 0;
          b.spraying = false;
        }
      }
      const canDrive = b.trickT <= 0;
      const throttle = canDrive ? THREE.MathUtils.clamp(input.throttle, -0.5, 1) : 0;
      const steer = THREE.MathUtils.clamp(input.steer, -1, 1);
      const top = input.run ? b.runSpeed : b.maxSpeed;
      b.speed = approach(b.speed, throttle * top, b.accel * d);
      const turnK = b.grounded ? 1 : 0.4;
      b.yaw -= steer * b.turn * d * turnK * (0.6 + 0.4 * Math.min(1, Math.abs(b.speed) / 3) + (Math.abs(b.speed) < 0.3 ? 0.2 : 0));
      if (input.jump && !jumpHeld && b.grounded && canDrive) {
        leap(b);
        if (b.kind === "elephant") audio.trumpet();
      }
      // Peanut is magic (Kai, Dec 6 2026): hold the jump to fly, let go to
      // glide down on those ears. Out over the bay he lands with a kablush.
      const flier = b.kind === "elephant";
      if (flier && input.jump && !b.grounded && canDrive) {
        b.vy = Math.min(b.vy + (GRAV + 5) * d, 5);
        if (!peanutFlew) {
          peanutFlew = true;
          say("🐘✨ Peanut can fly! Keep holding to climb, let go to glide.", 4);
        }
      } else if (flier && !b.grounded && b.vy < -3.2) b.vy = -3.2;
      const ceil = inTent(b.x, b.z) ? GY + TENT.wallH + 7 : GY + 45;
      if (b.y > ceil) {
        b.y = ceil;
        b.vy = Math.min(0, b.vy);
      }
      const aloft = flier && !b.grounded && b.y > GY + 1.4 && !inTent(b.x, b.z);
      jumpHeld = input.jump;
      stepBeast(b, d, !aloft);
      const far = Math.hypot(b.x, b.z);
      if (far > 90) {
        b.x *= 90 / far;
        b.z *= 90 / far;
      }
      if (flier && b.grounded && overSea(b.x, b.z)) {
        // KABLUSH. You go in the water; Peanut paddles home to the ring.
        audio.splash();
        audio.trumpet();
        for (let i = 0; i < 90; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 1 + Math.random() * 5;
          sparks.emit(b.x, SEA_Y + 0.4, b.z, Math.cos(a) * sp, 4 + Math.random() * 7, Math.sin(a) * sp, SPLASH, 1.2 + Math.random() * 0.8, -9);
        }
        say("💦 KABLUSH! Peanut swam back to the ring.", 4);
        const seatOut = b.a.seat(tmpV);
        const out = { x: seatOut.x, y: SEA_Y + 0.6, z: seatOut.z, yaw: b.yaw };
        dismount();
        b.x = RING.x;
        b.z = RING.z + 8.8;
        b.y = GY + 0.05;
        b.vy = 0;
        b.speed = 0;
        b.grounded = true;
        return out;
      }
      poseBeast(b, d);
      const s = b.a.seat(tmpV);
      return { x: s.x, y: s.y - 0.42, z: s.z, yaw: b.yaw };
    },
    hopOff() {
      return dismount();
    },
    command(t) {
      if (mode !== "ringmaster") return;
      if (!request(t, true)) say("They're busy. One trick at a time!", 2);
      else {
        audio.cymbal();
        const info = TRICK_INFO[t];
        if (t !== "roar" && t !== "drum" && t !== "spray") say(`🎩 "Ladies and gentlemen... ${info.label}!"`, 2.4);
      }
    },
    knifeActive() {
      return mode === "knife";
    },
    knifeStand() {
      if (mode !== "knife") return null;
      return { x: CX + THROW_EYE.x, y: GY + 0.02, z: CZ + THROW_EYE.z, yaw: Math.PI };
    },
    knifeThrow(o, d) {
      throwKnife(o, d);
    },
    knifeAgain() {
      if (mode === "knife") knifeStart();
    },
    knifeLeave() {
      if (mode !== "knife") return null;
      mode = "walk";
      handKnife.visible = false;
      knife.flying = [];
      knife.done = null;
      popped.clear();
      return new THREE.Vector3(CX + THROW_EYE.x, GY + 0.05, CZ + THROW_EYE.z + 1.4);
    },
    cameraShot(yaw, pitch, aspect) {
      if (mode !== "knife") return null;
      shotYaw = THREE.MathUtils.clamp(yaw, -0.62, 0.62);
      shotPitch = THREE.MathUtils.clamp(pitch - 0.25, -0.45, 0.4);
      eye.set(THROW_EYE.x, THROW_EYE.y, THROW_EYE.z);
      fwd.set(-Math.sin(shotYaw) * Math.cos(shotPitch), -Math.sin(shotPitch), -Math.cos(shotYaw) * Math.cos(shotPitch));
      right.set(Math.cos(shotYaw), 0, -Math.sin(shotYaw));
      up.crossVectors(right, fwd).normalize();
      look.copy(eye).addScaledVector(fwd, 10);
      // Keep the whole board in view on a tall phone screen.
      const hfov = THREE.MathUtils.degToRad(58);
      const vfov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hfov / 2) / Math.max(0.3, aspect)));
      return {
        eye: new THREE.Vector3(eye.x + CX, eye.y, eye.z + CZ),
        look: new THREE.Vector3(look.x + CX, look.y, look.z + CZ),
        fov: THREE.MathUtils.clamp(vfov, 50, 95),
      };
    },
    ui() {
      if (!near && mode === "walk") return ui0();
      const l = lastPlayer;
      let action: CircusUi["action"] = null;
      if (mode === "walk") {
        const a = whatHere(l);
        if (a?.kind === "ride") action = a.b.kind === "lion" ? { emoji: "🦁", label: "Ride Sir Pounce" } : { emoji: "🐘", label: "Ride Peanut" };
        else if (a?.kind === "ringmaster") action = { emoji: "🎩", label: "Be the ringmaster" };
        else if (a?.kind === "knife") action = { emoji: "🔪", label: "Pick up a knife" };
        else if (a?.kind === "cannon") action = { emoji: "🎯", label: "Be the human cannonball" };
      }
      return {
        near: near || mode !== "walk",
        inTent: inside,
        mode,
        action,
        ride: ridden ? { kind: ridden.kind, name: NAMES[ridden.kind], trick: ridden.kind === "lion" ? { emoji: "🦁", label: "Roar" } : { emoji: "💦", label: "Trunk fountain" } } : null,
        ringmaster:
          mode === "ringmaster"
            ? {
                tricks: RINGMASTER_TRICKS.map((t) => {
                  const who = TRICK_INFO[t].who;
                  const list = who === "both" ? beasts : beasts.filter((b) => b.kind === who);
                  return { id: t, emoji: TRICK_INFO[t].emoji, label: TRICK_INFO[t].label, ok: list.some((b) => !busy(b)) };
                }),
              }
            : null,
        applause: Math.round(applause * 20) / 20,
        streak: streak.size,
        knife:
          mode === "knife"
            ? { left: knife.left, score: knife.score, popped: popped.size, total: board.length, time: Math.max(0, Math.ceil(ROUND_SECONDS - knife.t)), done: knife.done }
            : null,
        toast: toastT > 0 ? toast : "",
        stats: `Hoops ${save.hoops} · Ovations ${save.ovations} · Best blades ${save.best}`,
      };
    },
    update(dt, player, o) {
      const d = Math.min(dt, 0.1);
      clock += d;
      night = o.night;
      if (o.muted !== muted) api.setMuted(o.muted);
      const l = local(player);
      lastPlayer.copy(l);
      const dist = Math.hypot(l.x, l.z);
      near = nearCircus(l.x, l.z) && player.y > -5 && player.y < 60;
      inside = inTent(l.x, l.z) && player.y < GY + 16;
      if (toastT > 0) toastT -= d;
      // Leave the podium and you are not the ringmaster any more.
      if (mode === "ringmaster" && Math.hypot(l.x - PODIUM.x, l.z - PODIUM.z) > 3.2) {
        mode = "walk";
        say("🎩 You left the podium.");
      }
      // Music: loud in the tent, softer on the midway, gone past the causeway.
      const lv = inside ? 0.85 : mode === "ride" ? 0.7 : Math.max(0, 1 - Math.max(0, dist - 20) / 30) * 0.45;
      audio.setLevel(mode === "knife" ? 0.25 : lv);
      bulbMat.size = night ? 0.55 : 0.36;
      bulbMat.opacity = night ? 1 : 0.75;
      if (dist > 170) return;

      // The flag ripples; the fire burns; the hoops wobble.
      {
        const p = flagGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < p.count; i++) {
          const x = flagBase[i * 3];
          p.setZ(i, Math.sin(x * 2.2 - clock * 6) * 0.18 * (x / 2.6));
        }
        p.needsUpdate = true;
      }
      for (const ho of hoopObjs) {
        ho.wobble = Math.max(0, ho.wobble - d * 1.2);
        ho.g.rotation.z = Math.sin(clock * 22) * ho.wobble * 0.25;
        const f = hoopFrame(ho.h);
        ho.g.position.y = GY + ho.h.y + Math.sin(clock * 18) * ho.wobble * 0.08;
        if (ho.fire) {
          ho.fire.scale.set(1 + Math.sin(clock * 17) * 0.04, 1 + Math.sin(clock * 23) * 0.04, 1);
          flameMat.opacity = 0.75 + Math.sin(clock * 31) * 0.15;
          if (dist < 60 && Math.random() < (low ? 0.5 : 0.9)) {
            const a = Math.random() * Math.PI * 2;
            sparks.emit(f.x + -f.nz * Math.cos(a) * ho.h.r, GY + ho.h.y + Math.sin(a) * ho.h.r, f.z + f.nx * Math.cos(a) * ho.h.r, (Math.random() - 0.5) * 0.4, 0.8 + Math.random(), (Math.random() - 0.5) * 0.4, FIRE[Math.floor(Math.random() * 3)], 0.5 + Math.random() * 0.4, -1.2);
          }
        }
      }
      wheel.rotation.z = knife.t * WHEEL.spin + (mode === "knife" ? 0 : clock * WHEEL.spin);

      // The animals.
      for (const b of beasts) {
        if (b.ridden) continue;
        runAI(b, d);
        poseBeast(b, d);
      }
      // The auto show: with nobody directing, the stars do a trick now and then.
      if (inside && mode !== "ringmaster") {
        autoT -= d;
        if (autoT <= 0) {
          autoT = 14 + Math.random() * 10;
          const free = beasts.filter((b) => !b.ridden && !busy(b));
          if (free.length) {
            const b = free[Math.floor(Math.random() * free.length)];
            const pool: Trick[] = b.kind === "lion" ? ["hoop", "hoop", "roar"] : ["drum", "spray"];
            request(pool[Math.floor(Math.random() * pool.length)], false);
          }
        }
      }
      // The crowd.
      applause = Math.max(0, applause - d * 0.22);
      standT = Math.max(0, standT - d);
      if (dist < 60) {
        const cheer = applause;
        const stand = standT > 0 ? Math.min(1, standT) : 0;
        for (let i = 0; i < fans.length; i++) {
          const f = fans[i];
          const hop = Math.max(0, Math.sin(clock * (7 + f.keen * 3) + f.off)) * cheer * 0.22 * f.keen;
          const sway = Math.sin(clock * 1.3 + f.off) * 0.04;
          fanQ.setFromAxisAngle(Y_AXIS, f.yaw + sway);
          fanM.compose(fanP.set(f.x, f.y + hop + stand * 0.32, f.z), fanQ, fanS);
          bodies.setMatrixAt(i, fanM);
          heads.setMatrixAt(i, fanM);
        }
        bodies.instanceMatrix.needsUpdate = true;
        heads.instanceMatrix.needsUpdate = true;

        // Spotlights: on whoever is performing, otherwise sweeping the ring.
        const star = beasts.find((b) => b.ridden || (!b.idling && b.step !== null)) ?? null;
        spots.forEach((s, i) => {
          let tx: number, tz: number;
          if (star && i < 2) {
            tx = star.x;
            tz = star.z;
          } else {
            const a = clock * 0.4 + s.phase;
            tx = RING.x + Math.cos(a) * (3 + Math.sin(clock * 0.3 + i) * 2.5);
            tz = RING.z + Math.sin(a * 1.3) * (3 + Math.cos(clock * 0.27 + i) * 2.5);
          }
          s.target.x = ease(s.target.x, tx, 3, d);
          s.target.z = ease(s.target.z, tz, 3, d);
          const dirv = tmpV.set(s.target.x - s.src.x, s.target.y - s.src.y, s.target.z - s.src.z);
          const len = dirv.length();
          tmpQ.setFromUnitVectors(DOWN, dirv.normalize());
          s.beam.quaternion.copy(tmpQ);
          s.beam.scale.set(1, len, 1);
          s.pool.position.set(s.target.x, GY + 0.08 + i * 0.003, s.target.z);
        });
        beamMat.opacity = night ? 0.1 : 0.065;

        // The ringmaster waves the show on; the flyers swing.
        if (dist < 45) {
          const roof = findDance(applause > 0.3 ? "roof" : "sidestep");
          if (roof) evalDance(roof, dancePose, clock * 1000);
          ringmaster.update(d, { speed: 0, grounded: true, verticalVel: 0, yawRate: 0, thrusting: false, dance: { pose: dancePose, weight: applause > 0.3 ? 1 : 0.35, lag: roof?.lag } });
          for (const f of flyers) {
            const sw = Math.sin(clock * 1.25 + (f.side > 0 ? Math.PI : 0)) * 0.85;
            f.pivot.rotation.z = sw;
            f.pilot.update(d, { speed: 0, grounded: true, verticalVel: 0, yawRate: 0, thrusting: false });
          }
        }
      }
      confetti.step(d, 1.6);
      sparks.step(d, 0.6);
      if (mode === "knife") stepKnives(d);
      else if (knife.stuck.length || knifeMesh.count) {
        knifeMesh.count = 0;
        knife.stuck = [];
      }
      // Balloons sit on the board between rounds too.
      if (mode !== "knife" && dist < 60) {
        for (let i = 0; i < board.length; i++) {
          const p = balloonAt(board[i], clock);
          if (popped.has(i)) kM.makeScale(0, 0, 0);
          else kM.makeScale(1, 1, 1).setPosition(p.x, p.y, BAL_Z);
          balloonMesh.setMatrixAt(i, kM);
        }
        balloonMesh.instanceMatrix.needsUpdate = true;
      }
    },
    setMuted(m) {
      muted = m;
      audio.setMuted(m);
    },
    dispose() {
      audio.dispose();
      for (const b of beasts) b.a.dispose();
      ringmaster.dispose();
      for (const f of flyers) f.pilot.dispose();
      bodies.dispose();
      heads.dispose();
      knifeMesh.dispose();
      balloonMesh.dispose();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
      group.removeFromParent();
    },
  };

  // Dev hook for scripts: seek the show, poke the game.
  if (typeof window !== "undefined") {
    (window as unknown as Record<string, unknown>).__cityCircus = {
      ui: () => api.ui(),
      trick: (t: Trick) => request(t, false),
      beasts: () => beasts.map((b) => ({ kind: b.kind, x: b.x + CX, y: b.y, z: b.z + CZ, yaw: b.yaw, step: b.step?.k ?? null, q: b.queue.length })),
      at: (x: number, z: number) => [x + CX, z + CZ],
      mode: () => mode,
      knife: () => ({ ...knife, flying: knife.flying.length, stuck: knife.stuck.length, popped: popped.size }),
      ovation,
      /** Run the show `sec` seconds without drawing (SwiftShader crawls). */
      settle: (sec: number) => {
        const pw = new THREE.Vector3(lastPlayer.x + CX, lastPlayer.y, lastPlayer.z + CZ);
        for (let t = 0; t < sec; t += 1 / 30) api.update(1 / 30, pw, { night, muted });
      },
      /** Drive the ridden animal `sec` seconds with a fixed input. */
      rideSim: (sec: number, input: { throttle: number; steer: number; jump: boolean; run: boolean }) => {
        let s: CircusSeat | null = null;
        for (let t = 0; t < sec; t += 1 / 30) s = api.ride(1 / 30, input);
        return s;
      },
      /** Fire the human cannonball (as E at the cannon does). */
      cannon: () => {
        cannonT = 0;
        cannonFrom.copy(cannonMouth);
        return [cannonMouth.x + CX, cannonMouth.y, cannonMouth.z + CZ];
      },
      cannonT: () => cannonT,
      mount: (kind: AnimalKind) => {
        const b = beasts.find((x) => x.kind === kind);
        if (b && !ridden) mount(b);
      },
      place: (kind: AnimalKind, x: number, z: number, yaw: number) => {
        const b = beasts.find((q) => q.kind === kind);
        if (!b) return;
        b.x = x;
        b.z = z;
        b.yaw = yaw;
        b.queue = [];
        b.step = null;
      },
      balloons: () => board.map((b, i) => ({ i, popped: popped.has(i), golden: b.golden, ...balloonAt(b, knife.t), z: BAL_Z })).map((b) => ({ ...b, x: b.x + CX, z: b.z + CZ })),
      eye: () => [eye.x + CX, eye.y, eye.z + CZ],
      /** Throw along a world ray, as a tap does; nulls throw at the crosshair. */
      throwRay: (o: number[] | null, d: number[] | null) =>
        o && d ? throwKnife(new THREE.Vector3(o[0], o[1], o[2]), new THREE.Vector3(d[0], d[1], d[2])) : throwKnife(undefined, undefined),
    };
  }
  return api;
}

/** Turn a surface inside out: reverse the winding and the normals. */
function inward(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  if (ng !== g) g.dispose();
  const pos = ng.attributes.position as THREE.BufferAttribute;
  const nor = ng.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 3) {
    for (const a of [pos, nor]) {
      const x = a.getX(i + 1), y = a.getY(i + 1), z = a.getZ(i + 1);
      a.setXYZ(i + 1, a.getX(i + 2), a.getY(i + 2), a.getZ(i + 2));
      a.setXYZ(i + 2, x, y, z);
    }
  }
  for (let i = 0; i < nor.count; i++) nor.setXYZ(i, -nor.getX(i), -nor.getY(i), -nor.getZ(i));
  return ng;
}

function safeGet(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
function safeSet(k: string, v: string) {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* private window */
  }
}
