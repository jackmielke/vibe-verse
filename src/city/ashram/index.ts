/**
 * The Vibe Ashram: a garden island off Vibe City's south-east shore, at the
 * end of the avenue at x = 140, for doing nothing beautifully.
 *
 * A stone causeway walks out over the beach to a saffron gateway hung with
 * marigolds. Inside: a fountain plaza, a long reflecting pool of lotuses and
 * floating candles, lanterns along the paths, flower beds, palms and bamboo,
 * a raked sand garden on the west lawn and a great Bodhi tree on the east one
 * with cushions round its roots. At the far end, up three steps, is the Lotus
 * Hall: an open teak pavilion under a two-tier copper roof, gauze curtains
 * moving in the sea air, paper lanterns, and a class on the mats that runs on
 * the city clock (`yoga.ts`). Behind it a deck looks out over the open sea.
 *
 * Things to do, all on E (or the button):
 *  - On a free mat: join the class. Your character takes every pose with the
 *    teacher and the regulars (the poses are `YOGA_POSES` in `dances.ts`, so
 *    peers see you do them too), with a breathing circle to follow.
 *  - On a free cushion under the Bodhi tree or on the sea deck: meditate.
 *  - At the great bowl beside the steps: strike it.
 *  - At the pool's edge: float a candle.
 *
 * Like the arcade, the cinema and the opera: no real lights. Every glow is
 * emissive, so the city's materials never recompile.
 */
import * as THREE from "three";
import { markLawn } from "@/city/lawns";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { buildProceduralPilot, type ProceduralPilot } from "@/components/city/proceduralPilot";
import { createDancePose, evalDance, findDance } from "@/components/city/dances";
import { softDot } from "@/city/softDot";
import { createAshramMusic } from "./music";
import type { Bench } from "../seats";
import { CLASS, FlowTracker, breathCue, classAt, loadStats, meditationNote, saveStats, statsLine } from "./yoga";

export { CLASS, classAt, CLASS_LOOP, FlowTracker, meditationNote } from "./yoga";

/** Where the island's centre sits in the world. */
export const ASHRAM_AT: [number, number] = [140, 252];
const AX = ASHRAM_AT[0];
const AZ = ASHRAM_AT[1];

/** The garden's level, and the island's radius. */
const GY = 1.8;
const R = 36;
/** Where the causeway leaves the city plate (world z 176). */
const CAUSE_Z0 = 176 - AZ;
const CAUSE_HALF = 3.5;
const RAMP_STEPS = 12;
const RAMP_D = 0.9;
/** The Lotus Hall, on its plinth. */
const HALL = { x0: -13, x1: 13, z0: 7, z1: 27 };
const HY = GY + 0.9;
const COL_H = 4.4;
const POOL = { x0: -3.2, x1: 3.2, z0: -22, z1: 2 };
const WATER_Y = GY + 0.3;
const PLAZA = { x: 0, z: -26.5, r: 3.4 };
const BODHI = { x: 21, z: -4 };
const ZEN = { x: -21, z: -4, hw: 6.5, hd: 5 };
const DECK = { x0: -9, x1: 9, z0: 27, z1: 33.5 };
const GATE_Z = -33.5;
/** The great singing bowl, on its stand to the left of the hall's steps. */
const BOWL_AT = { x: -6.6, z: 3.5 };

const MAT_X = [-7.5, -2.5, 2.5, 7.5];
const MAT_Z = [12, 16, 20];
/** Mats the regulars always have. Everything else is free. */
const REGULAR_MATS = new Set([0, 3, 5, 6, 9, 10]);
const TEACHER = { x: 0, z: 24.3 };
const DAIS_TOP = HY + 0.35;

interface Cushion {
  x: number;
  z: number;
  y: number;
  /** Which way somebody sitting here faces. */
  yaw: number;
  taken: boolean;
}

export type AshramAction = "yoga" | "sit" | "bowl" | "candle";

export interface AshramUi {
  /** On the island or the causeway: show the ashram's card. */
  near: boolean;
  inHall: boolean;
  action: { kind: AshramAction; emoji: string; label: string } | null;
  session: null | {
    kind: "yoga" | "sit";
    /** Yoga: the pose. Sitting: "Meditation". */
    title: string;
    subtitle: string;
    cue: string;
    /** Yoga: 1-based pose number, 0 in the rest. */
    step: number;
    steps: number;
    /** Seconds left in this pose (yoga) or seconds sat (meditation). */
    secs: number;
    /** Poses properly held so far (yoga). */
    held: number;
    breath: number;
    breathWord: string;
  };
  /** A line that fades, e.g. "Flow complete. Namaste 🙏". */
  toast: string;
  stats: string;
  needsTap: boolean;
}

export interface AshramPlace {
  pos: THREE.Vector3;
  yaw: number;
}

export interface Ashram {
  group: THREE.Group;
  boxes: WorldBox[];
  /** At the city end of the causeway, looking at the gate, for "take me to the ashram". */
  entrance: THREE.Vector3;
  /** Inside the gate looking down the pool to the hall, for /city?spawn=ashram. */
  spawn: THREE.Vector3;
  spawnYaw: number;
  snowMaterials: THREE.Material[];
  contains(p: THREE.Vector3): boolean;
  inHall(p: THREE.Vector3): boolean;
  /**
   * E. Starts or ends a session, strikes the bowl or floats a candle. A
   * session start returns where to put the player and which way to face.
   */
  act(p: THREE.Vector3): { place?: AshramPlace; stopped?: boolean } | null;
  /** The pose the player should hold right now, or null. */
  pose(): string | null;
  /** End any session (the player walked off, danced, got in a car). */
  stop(): void;
  cameraShot(aspect?: number): { eye: THREE.Vector3; look: THREE.Vector3; fov: number } | null;
  ui(): AshramUi;
  update(dt: number, player: THREE.Vector3, o: { muted: boolean; night: boolean; christmas: boolean }): void;
  /** The stone bench by the zen garden, for sitting on (src/city/seats.ts). */
  benches: Bench[];
  setMuted(m: boolean): void;
  sound(): { level: number; meter: number; blocked: boolean };
  dispose(): void;
}

// ---- Canvas textures ----------------------------------------------------------------

function canvasTex(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A small seeded random, so the garden grows the same way for everybody. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function buildAshram(opts: { lowDetail?: boolean } = {}): Ashram {
  const low = !!opts.lowDetail;
  const group = new THREE.Group();
  group.name = "vibe-ashram";
  group.position.set(AX, 0, AZ);
  const boxes: WorldBox[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const mat = <M extends THREE.Material>(m: M) => (mats.push(m), m);
  const geo = <G extends THREE.BufferGeometry>(g: G) => (geos.push(g), g);
  const tex = <T extends THREE.Texture>(t: T) => (texs.push(t), t);
  const rand = rng(108);

  const collide = (x0: number, x1: number, z0: number, z1: number, base: number, top: number) => {
    boxes.push({ minX: AX + x0, maxX: AX + x1, minZ: AZ + z0, maxZ: AZ + z1, base, height: top });
  };

  /*
   * Almost everything here is static, so it is poured into one bucket per
   * material and merged at the end: a garden of a few thousand primitives
   * comes out as a couple of dozen draw calls.
   */
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const put = (m: THREE.Material, g: THREE.BufferGeometry) => {
    const ng = g.index ? g.toNonIndexed() : g;
    if (ng !== g) g.dispose();
    for (const k of Object.keys(ng.attributes)) if (k !== "position" && k !== "normal" && k !== "uv" && k !== "color") ng.deleteAttribute(k);
    if (!ng.attributes.uv) ng.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(ng.attributes.position.count * 2), 2));
    let list = buckets.get(m);
    if (!list) buckets.set(m, (list = []));
    list.push(ng);
    return ng;
  };
  /** Paint a geometry one colour, for the vertex-coloured buckets. */
  const paint = (g: THREE.BufferGeometry, c: number | THREE.Color) => {
    const ng = g.index ? g.toNonIndexed() : g;
    if (ng !== g) g.dispose();
    const col = c instanceof THREE.Color ? c : new THREE.Color(c);
    const n = ng.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) arr.set([col.r, col.g, col.b], i * 3);
    ng.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    return ng;
  };
  const box = (m: THREE.Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, hit = true) => {
    put(m, new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
    if (hit) collide(x0, x1, z0, z1, y0, y1);
  };
  /** A flat plane lying on the ground, for paths, pool floors and beds. */
  const flat = (m: THREE.Material, x0: number, x1: number, z0: number, z1: number, y: number, uvScale = 0) => {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, y, (z0 + z1) / 2);
    if (uvScale) {
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (x1 - x0) * uvScale, uv.getY(i) * (z1 - z0) * uvScale);
    }
    put(m, g);
  };

  // ---- Textures --------------------------------------------------------------------
  const grassTex = tex(canvasTex(256, 256, (x) => {
    x.fillStyle = "#86b85e";
    x.fillRect(0, 0, 256, 256);
    const r = rng(7);
    for (let i = 0; i < 2600; i++) {
      const g = 120 + Math.floor(r() * 70);
      x.fillStyle = `rgba(${60 + Math.floor(r() * 50)},${g},${50 + Math.floor(r() * 30)},0.5)`;
      x.fillRect(r() * 256, r() * 256, 1.5, 3 + r() * 3);
    }
  }));
  grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping;
  grassTex.repeat.set(16, 16);
  const paverTex = tex(canvasTex(256, 256, (x) => {
    x.fillStyle = "#efe4cd";
    x.fillRect(0, 0, 256, 256);
    const r = rng(11);
    for (let row = 0; row < 4; row++) {
      for (let c = 0; c < 4; c++) {
        const off = row % 2 ? 32 : 0;
        const l = 225 + Math.floor(r() * 22);
        x.fillStyle = `rgb(${l},${l - 12},${l - 34})`;
        x.fillRect(c * 64 + off + 2, row * 64 + 2, 60, 60);
        x.fillRect(c * 64 + off - 256 + 2, row * 64 + 2, 60, 60);
      }
    }
  }));
  paverTex.wrapS = paverTex.wrapT = THREE.RepeatWrapping;
  const plankTex = tex(canvasTex(256, 256, (x) => {
    x.fillStyle = "#b9824f";
    x.fillRect(0, 0, 256, 256);
    const r = rng(19);
    for (let i = 0; i < 8; i++) {
      const l = r() * 0.25;
      x.fillStyle = `rgba(${90 + l * 120},${55 + l * 80},${30 + l * 40},0.35)`;
      x.fillRect(0, i * 32, 256, 31);
      x.fillStyle = "rgba(60,35,20,0.5)";
      x.fillRect(0, i * 32 + 31, 256, 1);
      for (let k = 0; k < 30; k++) {
        x.fillStyle = "rgba(80,50,28,0.18)";
        x.fillRect(r() * 256, i * 32 + r() * 30, 30 + r() * 60, 1);
      }
    }
  }));
  plankTex.wrapS = plankTex.wrapT = THREE.RepeatWrapping;
  /** Raked sand: straight lines, and rings round the three stones. */
  const ZEN_ROCKS: Array<[number, number, number]> = [[-2.6, -1.2, 1.0], [2.4, 1.4, 0.7], [0.6, -2.4, 0.45]];
  const sandTex = tex(canvasTex(512, 400, (x) => {
    x.fillStyle = "#ece2cc";
    x.fillRect(0, 0, 512, 400);
    const sx = 512 / (ZEN.hw * 2);
    const sz = 400 / (ZEN.hd * 2);
    x.lineWidth = 3;
    const inRing = (px: number, py: number) => ZEN_ROCKS.some(([rx, rz, rr]) => Math.hypot(px - (rx + ZEN.hw) * sx, py - (rz + ZEN.hd) * sz) < (rr + 1.3) * sx);
    for (let y = 6; y < 400; y += 11) {
      x.strokeStyle = "rgba(160,140,105,0.55)";
      x.beginPath();
      let pen = false;
      for (let px = 0; px <= 512; px += 4) {
        if (inRing(px, y)) {
          pen = false;
          continue;
        }
        if (!pen) x.moveTo(px, y);
        else x.lineTo(px, y);
        pen = true;
      }
      x.stroke();
    }
    for (const [rx, rz, rr] of ZEN_ROCKS) {
      for (let k = 1; k <= 4; k++) {
        x.strokeStyle = "rgba(150,130,98,0.6)";
        x.beginPath();
        x.arc((rx + ZEN.hw) * sx, (rz + ZEN.hd) * sz, (rr * 0.8 + k * 0.28) * sx, 0, Math.PI * 2);
        x.stroke();
      }
    }
  }));
  const waterTex = tex(canvasTex(256, 256, (x) => {
    const g = x.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, "#1f7d86");
    g.addColorStop(1, "#2a9a96");
    x.fillStyle = g;
    x.fillRect(0, 0, 256, 256);
    const r = rng(23);
    x.strokeStyle = "rgba(220,255,250,0.22)";
    x.lineWidth = 1.5;
    for (let i = 0; i < 70; i++) {
      const cx = r() * 256;
      const cy = r() * 256;
      x.beginPath();
      x.ellipse(cx, cy, 6 + r() * 18, 2 + r() * 4, 0, 0, Math.PI * 2);
      x.stroke();
    }
  }));
  waterTex.wrapS = waterTex.wrapT = THREE.RepeatWrapping;
  const signTex = tex(canvasTex(1024, 128, (x) => {
    x.fillStyle = "#5b1d14";
    x.fillRect(0, 0, 1024, 128);
    x.strokeStyle = "#e6bf62";
    x.lineWidth = 6;
    x.strokeRect(8, 8, 1008, 112);
    x.fillStyle = "#f3d58a";
    x.font = "600 72px Georgia, 'Times New Roman', serif";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText("🪷  VIBE  ASHRAM  🪷", 512, 68);
  }));

  // ---- Materials ---------------------------------------------------------------------
  const grass = mat(new THREE.MeshStandardMaterial({ color: 0xffffff, map: grassTex, roughness: 0.95 }));
  markLawn(grass, { tint: "#7fb25a" });
  const paver = mat(new THREE.MeshStandardMaterial({ color: 0xffffff, map: paverTex, roughness: 0.85 }));
  const stone = mat(new THREE.MeshStandardMaterial({ color: 0xe8dcc2, roughness: 0.85 }));
  const stoneDark = mat(new THREE.MeshStandardMaterial({ color: 0xbfae8c, roughness: 0.9 }));
  const lanternStone = mat(new THREE.MeshStandardMaterial({ color: 0x9d968a, roughness: 0.95 }));
  const teak = mat(new THREE.MeshStandardMaterial({ color: 0xffffff, map: plankTex, roughness: 0.55, emissive: 0x3a200c, emissiveIntensity: 0.25 }));
  const wood = mat(new THREE.MeshStandardMaterial({ color: 0x8a5a34, roughness: 0.6 }));
  const ceilingMat = mat(new THREE.MeshStandardMaterial({ color: 0xa8713f, roughness: 0.7, emissive: 0x6a3d18, emissiveIntensity: 0.45, side: THREE.DoubleSide }));
  const ivory = mat(new THREE.MeshStandardMaterial({ color: 0xf6eedd, roughness: 0.5 }));
  const gold = mat(new THREE.MeshStandardMaterial({ color: 0xdcb45a, roughness: 0.28, metalness: 0.8, emissive: 0x7a5418, emissiveIntensity: 0.35 }));
  const roof = mat(new THREE.MeshStandardMaterial({ color: 0x4f8f7c, roughness: 0.55, metalness: 0.25, flatShading: true }));
  const saffron = mat(new THREE.MeshStandardMaterial({ color: 0xe0812a, roughness: 0.55, emissive: 0x6a2a00, emissiveIntensity: 0.2 }));
  const crimson = mat(new THREE.MeshStandardMaterial({ color: 0x9e2b22, roughness: 0.6 }));
  const whitewash = mat(new THREE.MeshStandardMaterial({ color: 0xf3ece0, roughness: 0.9 }));
  const thatch = mat(new THREE.MeshStandardMaterial({ color: 0xb8975a, roughness: 1, flatShading: true }));
  const sand = mat(new THREE.MeshStandardMaterial({ color: 0xffffff, map: sandTex, roughness: 1 }));
  const rock = mat(new THREE.MeshStandardMaterial({ color: 0x77716a, roughness: 0.95, flatShading: true }));
  const poolFloor = mat(new THREE.MeshStandardMaterial({ color: 0x1d5560, roughness: 0.6 }));
  const water = mat(new THREE.MeshStandardMaterial({
    color: 0xffffff, map: waterTex, roughness: 0.06, metalness: 0.35, transparent: true, opacity: 0.84,
    emissive: 0x0c3a40, emissiveIntensity: 0.4, depthWrite: false,
  }));
  const fallTex = tex(waterTex.clone());
  fallTex.needsUpdate = true;
  const fallMat = mat(new THREE.MeshStandardMaterial({
    color: 0xd8fbff, map: fallTex, transparent: true, opacity: 0.28, roughness: 0.1, emissive: 0x2a6a70, emissiveIntensity: 0.4,
    side: THREE.DoubleSide, depthWrite: false,
  }));
  const leaf = mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true }));
  const fronds = mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }));
  const bark = mat(new THREE.MeshStandardMaterial({ color: 0x7c5b3e, roughness: 0.95 }));
  const bamboo = mat(new THREE.MeshStandardMaterial({ color: 0x93b55a, roughness: 0.6 }));
  const bloom = mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, emissive: 0xffffff, emissiveIntensity: 0.08 }));
  const cloth = mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
  const glow = mat(new THREE.MeshStandardMaterial({ color: 0xffe2b0, emissive: 0xffb45c, emissiveIntensity: 0.5 }));
  const paper = mat(new THREE.MeshStandardMaterial({ color: 0xffd3a0, emissive: 0xff9a48, emissiveIntensity: 0.45, roughness: 0.9 }));
  const flameMat = mat(new THREE.MeshBasicMaterial({ color: 0xffd27a }));
  const gauze = mat(new THREE.MeshStandardMaterial({ color: 0xfffaf0, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false, roughness: 1 }));
  const signMat = mat(new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.6, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.15 }));
  const bronze = mat(new THREE.MeshStandardMaterial({ color: 0xb07a3a, roughness: 0.3, metalness: 0.85, emissive: 0x3a2008, emissiveIntensity: 0.3 }));

  // ---- The island -------------------------------------------------------------------
  // Collision: the disc, sliced into strips.
  for (let z = -R; z < R; z += 2) {
    // The widest point of this strip, so the lawn never has a notch in it.
    const mid = z < 0 && z + 2 > 0 ? 0 : Math.min(Math.abs(z), Math.abs(z + 2));
    const hw = Math.sqrt(Math.max(0, R * R - mid * mid));
    if (hw > 0.5) collide(-hw, hw, z, z + 2, -3, GY);
  }
  {
    // The sea wall: pale sandstone, a darker band where the water laps.
    const wall = new THREE.Mesh(geo(new THREE.CylinderGeometry(R, R + 0.8, GY + 3, low ? 48 : 96, 1, true)), stone);
    wall.position.y = (GY - 3) / 2;
    wall.receiveShadow = true;
    group.add(wall);
    const band = new THREE.Mesh(geo(new THREE.CylinderGeometry(R + 0.45, R + 0.85, 0.9, low ? 48 : 96, 1, true)), stoneDark);
    band.position.y = -0.05;
    group.add(band);
    const lawn = new THREE.Mesh(geo(new THREE.CircleGeometry(R, low ? 48 : 96).rotateX(-Math.PI / 2)), grass);
    lawn.position.y = GY + 0.005;
    lawn.receiveShadow = true;
    group.add(lawn);
    // Coping round the edge.
    const coping = new THREE.Mesh(geo(new THREE.TorusGeometry(R - 0.15, 0.32, 6, low ? 48 : 96).rotateX(Math.PI / 2)), stone);
    coping.position.y = GY + 0.08;
    coping.userData.noSnow = false;
    group.add(coping);
  }

  // ---- The causeway -----------------------------------------------------------------
  {
    for (let i = 0; i < RAMP_STEPS; i++) {
      const z0 = CAUSE_Z0 + i * RAMP_D;
      box(paver, -CAUSE_HALF, CAUSE_HALF, -2, (GY * (i + 1)) / RAMP_STEPS, z0, z0 + RAMP_D);
    }
    const flatZ0 = CAUSE_Z0 + RAMP_STEPS * RAMP_D;
    const flatZ1 = -R + 1.5;
    box(stoneDark, -CAUSE_HALF, CAUSE_HALF, -3, GY - 0.02, flatZ0, flatZ1);
    flat(paver, -CAUSE_HALF, CAUSE_HALF, flatZ0, flatZ1, GY, 0.25);
    collide(-CAUSE_HALF, CAUSE_HALF, flatZ0, flatZ1, -3, GY);
    // Balustrades, with a lantern on a post every few metres.
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? -CAUSE_HALF - 0.45 : CAUSE_HALF;
      box(stone, x0, x0 + 0.45, -1, GY + 0.65, flatZ0, flatZ1);
      for (let z = flatZ0 + 2; z < flatZ1 - 1; z += 6) lantern(s * (CAUSE_HALF + 0.22), z, GY + 0.65, 0.75);
    }
  }

  // ---- Stone lanterns -----------------------------------------------------------
  /** A toro: plinth, post, a glowing firebox, a little roof and a knob. */
  function lantern(x: number, z: number, y = GY, s = 1) {
    put(lanternStone, new THREE.BoxGeometry(0.62 * s, 0.18 * s, 0.62 * s).translate(x, y + 0.09 * s, z));
    put(lanternStone, new THREE.CylinderGeometry(0.13 * s, 0.17 * s, 0.8 * s, 8).translate(x, y + 0.58 * s, z));
    put(lanternStone, new THREE.BoxGeometry(0.5 * s, 0.08 * s, 0.5 * s).translate(x, y + 1.0 * s, z));
    put(glow, new THREE.BoxGeometry(0.34 * s, 0.32 * s, 0.34 * s).translate(x, y + 1.2 * s, z));
    put(lanternStone, new THREE.ConeGeometry(0.46 * s, 0.32 * s, 4).rotateY(Math.PI / 4).translate(x, y + 1.52 * s, z));
    put(lanternStone, new THREE.SphereGeometry(0.08 * s, 8, 6).translate(x, y + 1.72 * s, z));
    if (s >= 1) collide(x - 0.3, x + 0.3, z - 0.3, z + 0.3, y, y + 1.6);
  }

  // ---- The gateway --------------------------------------------------------------------
  {
    const top = GY + 5.4;
    for (const s of [-1, 1]) {
      const x = s * 4.4;
      box(stone, x - 0.75, x + 0.75, GY, GY + 0.6, GATE_Z - 0.75, GATE_Z + 0.75);
      box(saffron, x - 0.5, x + 0.5, GY + 0.6, top, GATE_Z - 0.5, GATE_Z + 0.5);
      put(gold, new THREE.BoxGeometry(1.1, 0.18, 1.1).translate(x, GY + 4.0, GATE_Z));
      put(gold, new THREE.BoxGeometry(1.1, 0.18, 1.1).translate(x, GY + 1.2, GATE_Z));
      // Kalash finials.
      put(gold, new THREE.SphereGeometry(0.36, 14, 10).translate(x, top + 1.25, GATE_Z));
      put(gold, new THREE.ConeGeometry(0.16, 0.6, 10).translate(x, top + 1.8, GATE_Z));
    }
    box(crimson, -5.7, 5.7, top, top + 0.7, GATE_Z - 0.6, GATE_Z + 0.6, false);
    box(crimson, -3.9, 3.9, GY + 4.1, GY + 4.5, GATE_Z - 0.35, GATE_Z + 0.35, false);
    put(gold, new THREE.BoxGeometry(11.6, 0.12, 1.3).translate(0, top + 0.06, GATE_Z));
    put(gold, new THREE.BoxGeometry(11.6, 0.12, 1.3).translate(0, top + 0.7, GATE_Z));
    // A gentle ridged cap over the lintel.
    put(roof, new THREE.ConeGeometry(1.1, 0.9, 4, 1).rotateY(Math.PI / 4).scale(5.8, 1, 0.85).translate(0, top + 1.15, GATE_Z));
    // The sign, both faces.
    for (const s of [-1, 1]) {
      const sign = new THREE.Mesh(geo(new THREE.PlaneGeometry(6.4, 0.8)), signMat);
      sign.position.set(0, GY + 4.92, GATE_Z + s * 0.37);
      if (s < 0) sign.rotation.y = Math.PI;
      group.add(sign);
    }
    // A bronze bell under the lintel.
    put(bronze, new THREE.CylinderGeometry(0.18, 0.42, 0.62, 16, 1, true).translate(0, GY + 3.65, GATE_Z));
    put(bronze, new THREE.SphereGeometry(0.19, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, GY + 3.95, GATE_Z));
    put(wood, new THREE.CylinderGeometry(0.02, 0.02, 0.15, 4).translate(0, GY + 4.05, GATE_Z));
    // Marigold garlands, swagged between the pillars.
    for (const [y, sag, n] of [[GY + 4.05, 0.7, 34], [GY + 5.35, 0.45, 40]] as const) {
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        const x = -3.85 + u * 7.7;
        const yy = y - sag * 4 * u * (1 - u);
        for (const dz of [-0.42, 0.42]) put(bloom, paint(new THREE.IcosahedronGeometry(0.11, 0).translate(x, yy, GATE_Z + dz), i % 3 === 0 ? 0xffc21a : 0xf07a12));
      }
    }
  }

  // ---- Paths ----------------------------------------------------------------------------
  flat(paver, -1.6, 1.6, GATE_Z + 0.8, PLAZA.z - PLAZA.r + 0.4, GY + 0.02, 0.3);
  {
    const disc = new THREE.CircleGeometry(PLAZA.r, 40).rotateX(-Math.PI / 2).translate(PLAZA.x, GY + 0.025, PLAZA.z);
    const uv = disc.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * 2);
    put(paver, disc);
  }
  for (const s of [-1, 1]) {
    // Along the pool, either side.
    flat(paver, s < 0 ? -6.7 : 4.3, s < 0 ? -4.3 : 6.7, -28.5, 4.4, GY + 0.02, 0.3);
    // Out to the Bodhi tree and the sand garden.
    flat(paver, s < 0 ? -14.6 : 6.7, s < 0 ? -6.7 : 14.6, BODHI.z - 1.1, BODHI.z + 1.1, GY + 0.022, 0.3);
    // Round the hall to the deck.
    flat(paver, s < 0 ? -16 : 13.8, s < 0 ? -13.8 : 16, 2.6, 30, GY + 0.02, 0.3);
  }
  // Across the foot of the hall's steps.
  flat(paver, -16, 16, 2.6, 4.4, GY + 0.024, 0.3);
  // Plaza to the side paths.
  flat(paver, -6.7, 6.7, PLAZA.z - 1, PLAZA.z + 1, GY + 0.021, 0.3);

  // ---- The fountain on the plaza -------------------------------------------------
  const fountainFalls: THREE.Mesh[] = [];
  {
    const fx = PLAZA.x;
    const fz = PLAZA.z;
    // Basin.
    const rim = geo(new THREE.TorusGeometry(2.1, 0.22, 8, 40).rotateX(Math.PI / 2));
    put(stone, rim.clone().translate(fx, GY + 0.42, fz));
    put(stone, new THREE.CylinderGeometry(2.25, 2.35, 0.42, 40, 1, true).translate(fx, GY + 0.21, fz));
    put(poolFloor, new THREE.CircleGeometry(2.1, 32).rotateX(-Math.PI / 2).translate(fx, GY + 0.06, fz));
    const basinWater = new THREE.Mesh(geo(new THREE.CircleGeometry(2.05, 32).rotateX(-Math.PI / 2)), water);
    basinWater.position.set(fx, GY + 0.34, fz);
    basinWater.renderOrder = 2;
    group.add(basinWater);
    collide(fx - 2.3, fx + 2.3, fz - 2.3, fz + 2.3, GY, GY + 0.5);
    // Pedestal, two bowls, and a gold lotus on top.
    put(stone, new THREE.CylinderGeometry(0.28, 0.42, 1.4, 16).translate(fx, GY + 0.75, fz));
    put(stone, new THREE.CylinderGeometry(1.1, 0.35, 0.35, 24).translate(fx, GY + 1.55, fz));
    put(stone, new THREE.CylinderGeometry(0.16, 0.22, 0.8, 12).translate(fx, GY + 2.1, fz));
    put(stone, new THREE.CylinderGeometry(0.6, 0.2, 0.22, 20).translate(fx, GY + 2.55, fz));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      put(gold, new THREE.SphereGeometry(0.18, 8, 6).scale(0.6, 0.3, 1.4).rotateX(-0.6).rotateY(a).translate(fx + Math.sin(a) * 0.14, GY + 2.78, fz + Math.cos(a) * 0.14));
    }
    put(gold, new THREE.SphereGeometry(0.12, 10, 8).translate(fx, GY + 2.84, fz));
    // Water sheets spilling from each bowl.
    for (const [r, y0, y1] of [[0.6, GY + 2.5, GY + 1.68], [1.1, GY + 1.62, GY + 0.36]] as const) {
      // A thin veil that flares out as it falls, not a glass tube.
      const m = new THREE.Mesh(geo(new THREE.CylinderGeometry(r * 0.99, r * 1.18, y0 - y1, 28, 1, true)), fallMat);
      m.position.set(fx, (y0 + y1) / 2, fz);
      m.renderOrder = 3;
      group.add(m);
      fountainFalls.push(m);
    }
  }

  // ---- The reflecting pool ------------------------------------------------------------
  {
    const t = 0.5;
    const top = GY + 0.45;
    box(stone, POOL.x0 - t, POOL.x0, GY, top, POOL.z0 - t, POOL.z1 + t);
    box(stone, POOL.x1, POOL.x1 + t, GY, top, POOL.z0 - t, POOL.z1 + t);
    box(stone, POOL.x0, POOL.x1, GY, top, POOL.z0 - t, POOL.z0);
    box(stone, POOL.x0, POOL.x1, GY, top, POOL.z1, POOL.z1 + t);
    flat(poolFloor, POOL.x0, POOL.x1, POOL.z0, POOL.z1, GY + 0.06);
  }
  const poolWater = new THREE.Mesh(geo(new THREE.PlaneGeometry(POOL.x1 - POOL.x0, POOL.z1 - POOL.z0).rotateX(-Math.PI / 2)), water);
  poolWater.position.set((POOL.x0 + POOL.x1) / 2, WATER_Y, (POOL.z0 + POOL.z1) / 2);
  poolWater.renderOrder = 2;
  {
    const uv = poolWater.geometry.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.2, uv.getY(i) * 4.5);
  }
  group.add(poolWater);
  // Lily pads and lotuses.
  {
    for (let i = 0; i < 30; i++) {
      const x = POOL.x0 + 0.5 + rand() * (POOL.x1 - POOL.x0 - 1);
      const z = POOL.z0 + 0.6 + rand() * (POOL.z1 - POOL.z0 - 1.2);
      const r = 0.28 + rand() * 0.32;
      const a = rand() * Math.PI * 2;
      put(fronds, paint(new THREE.CircleGeometry(r, 14, 0.35, Math.PI * 2 - 0.7).rotateX(-Math.PI / 2).rotateY(a).translate(x, WATER_Y + 0.012, z), new THREE.Color().setHSL(0.27 + rand() * 0.06, 0.5, 0.3 + rand() * 0.08)));
      if (i % 3 === 0) {
        // A lotus: two rings of petals round a gold heart.
        const pink = new THREE.Color().setHSL(0.94 + rand() * 0.04, 0.65, 0.78);
        for (let ring = 0; ring < 2; ring++) {
          const n = ring ? 6 : 8;
          for (let k = 0; k < n; k++) {
            const pa = (k / n) * Math.PI * 2 + ring * 0.4;
            const tilt = ring ? 0.45 : 0.95;
            put(bloom, paint(new THREE.SphereGeometry(0.1, 6, 4).scale(0.55, 0.25, 1.2).translate(0, 0, 0.1).rotateX(-tilt).rotateY(pa).translate(x, WATER_Y + 0.06 + ring * 0.04, z), ring ? pink.clone().offsetHSL(0, 0, 0.08) : pink));
          }
        }
        put(bloom, paint(new THREE.SphereGeometry(0.05, 8, 6).translate(x, WATER_Y + 0.12, z), 0xffd23a));
      }
    }
  }
  // Floating candles: the pool's own, drifting, plus any the player floats.
  interface Candle { g: THREE.Group; flame: THREE.Mesh; x: number; z: number; vx: number; vz: number; ph: number }
  const candles: Candle[] = [];
  const candleGeo = geo(new THREE.CylinderGeometry(0.07, 0.08, 0.1, 10));
  const candleCup = geo(new THREE.CircleGeometry(0.16, 8).rotateX(-Math.PI / 2));
  const flameGeo = geo(new THREE.ConeGeometry(0.03, 0.09, 6));
  const candleWax = mat(new THREE.MeshStandardMaterial({ color: 0xfff4e0, emissive: 0xffc480, emissiveIntensity: 0.35 }));
  const candleLeaf = mat(new THREE.MeshStandardMaterial({ color: 0x3f7f3a, roughness: 0.8, side: THREE.DoubleSide }));
  const addCandle = (x: number, z: number, mine: boolean) => {
    const g = new THREE.Group();
    const cup = new THREE.Mesh(candleCup, candleLeaf);
    const wax = new THREE.Mesh(candleGeo, candleWax);
    wax.position.y = 0.05;
    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.y = 0.15;
    flame.userData.noSnow = true;
    g.add(cup, wax, flame);
    g.position.set(x, WATER_Y + 0.01, z);
    group.add(g);
    const a = rand() * Math.PI * 2;
    const sp = mine ? 0.12 : 0.04 + rand() * 0.04;
    candles.push({ g, flame, x, z, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, ph: rand() * 10 });
  };
  for (let i = 0; i < (low ? 8 : 14); i++) addCandle(POOL.x0 + 0.6 + rand() * 5.2, POOL.z0 + 1 + rand() * 22, false);
  const poolCandles = candles.length;
  let myCandles = 0;

  // ---- Lanterns along the paths -----------------------------------------------------
  for (const s of [-1, 1]) {
    for (let z = -22; z <= 2; z += 6) lantern(s * 7.9, z);
    lantern(s * 4.6, PLAZA.z - 2.6);
  }
  lantern(-15.1, 5.6);
  lantern(15.1, 5.6);

  // ---- Flower beds, hedges and the garden's trees ----------------------------------
  {
    const COLORS = [0xf07a12, 0xffc21a, 0xff9a2a, 0xf6f1e4, 0xe8558a, 0xc2307a, 0xffd9e6];
    const bush = (x: number, z: number, r: number, c: THREE.Color) => put(leaf, paint(new THREE.IcosahedronGeometry(r, 0).scale(1, 0.7, 1).translate(x, GY + r * 0.55, z), c));
    const flower = (x: number, z: number, y: number, c: number) => put(bloom, paint(new THREE.IcosahedronGeometry(0.09, 0).translate(x, y, z), c));
    // Beds either side of the pool walk, between the hedges and the lawn.
    for (const s of [-1, 1]) {
      // Hedges: a clipped line along the outside of the pool walk, open at the
      // Bodhi/sand garden path.
      for (const [z0, z1] of [[-25.5, BODHI.z - 1.4], [BODHI.z + 1.4, 1.8]] as const) {
        const x0 = s < 0 ? -7.4 : 6.9;
        put(leaf, paint(new THREE.BoxGeometry(0.5, 0.75, z1 - z0).translate(x0 + 0.25, GY + 0.375, (z0 + z1) / 2), 0x3f7a34));
        collide(x0, x0 + 0.5, z0, z1, GY, GY + 0.75);
      }
      // Marigolds and bougainvillea out on the lawn side.
      const bx0 = s < 0 ? -12.5 : 8.6;
      for (let z = -24; z < 1; z += 0.9) {
        if (Math.abs(z - BODHI.z) < 2.6) continue;
        for (let k = 0; k < 4; k++) {
          const x = bx0 + k * 1.0 + (rand() - 0.5) * 0.5;
          const zz = z + (rand() - 0.5) * 0.4;
          const r = 0.32 + rand() * 0.18;
          bush(x, zz, r, new THREE.Color().setHSL(0.28 + rand() * 0.05, 0.45, 0.24 + rand() * 0.08));
          const c = COLORS[Math.floor(rand() * COLORS.length)];
          for (let f = 0; f < (low ? 3 : 6); f++) {
            const a = rand() * Math.PI * 2;
            const rr = rand() * r * 0.8;
            flower(x + Math.cos(a) * rr, zz + Math.sin(a) * rr, GY + r * 0.95 + rand() * 0.12, c);
          }
        }
      }
    }
    // Beds round the hall's plinth.
    for (let x = -12.5; x <= 12.5; x += 1.1) {
      if (Math.abs(x) < 6.6) continue;
      bush(x, 6.4, 0.35, new THREE.Color().setHSL(0.3, 0.45, 0.27));
      for (let f = 0; f < 4; f++) flower(x + (rand() - 0.5) * 0.4, 6.4 + (rand() - 0.5) * 0.4, GY + 0.36 + rand() * 0.08, COLORS[(Math.floor(x * 3) + f + 7) % COLORS.length]);
    }
  }
  /** A frangipani: a crooked trunk, a few branches, a crown of leaf and white flowers. */
  const frangipani = (x: number, z: number, h: number) => {
    put(bark, new THREE.CylinderGeometry(0.12, 0.2, h * 0.55, 7).translate(x, GY + h * 0.27, z));
    for (let b = 0; b < 4; b++) {
      const a = (b / 4) * Math.PI * 2 + rand();
      const len = h * 0.45;
      const g = new THREE.CylinderGeometry(0.06, 0.1, len, 6).translate(0, len / 2, 0).rotateZ(0.7).rotateY(a).translate(x, GY + h * 0.5, z);
      put(bark, g);
    }
    for (let k = 0; k < 7; k++) {
      const a = rand() * Math.PI * 2;
      const rr = h * 0.18 + rand() * h * 0.22;
      const cx = x + Math.cos(a) * rr;
      const cz = z + Math.sin(a) * rr;
      const cy = GY + h * 0.85 + rand() * h * 0.2;
      put(leaf, paint(new THREE.IcosahedronGeometry(0.55 + rand() * 0.3, 0).scale(1, 0.55, 1).translate(cx, cy, cz), new THREE.Color().setHSL(0.27, 0.5, 0.3 + rand() * 0.08)));
      for (let f = 0; f < 4; f++) put(bloom, paint(new THREE.IcosahedronGeometry(0.1, 0).translate(cx + (rand() - 0.5) * 0.8, cy + 0.25 + rand() * 0.1, cz + (rand() - 0.5) * 0.8), f % 2 ? 0xfff6e0 : 0xffe08a));
    }
    collide(x - 0.25, x + 0.25, z - 0.25, z + 0.25, GY, GY + h * 0.6);
  };
  for (const [x, z] of [[-10.5, -27], [10.5, -27], [-10.5, 2.2], [10.5, 2.2], [-27, 4], [27, 4]] as const) frangipani(x, z, 3.2 + rand() * 0.8);

  /** A palm leaning out over the sea wall. */
  const palm = (x: number, z: number, h: number, lean: number, dir: number) => {
    const segs = 7;
    let px = x;
    let pz = z;
    let py = GY;
    for (let i = 0; i < segs; i++) {
      const u = i / segs;
      const step = h / segs;
      const off = lean * (u * u) * 0.9;
      const nx = x + Math.cos(dir) * off;
      const nz = z + Math.sin(dir) * off;
      const ny = GY + (i + 1) * step;
      const len = Math.hypot(nx - px, ny - py, nz - pz);
      const g = new THREE.CylinderGeometry(0.17 - u * 0.05, 0.2 - u * 0.05, len, 7);
      const m = new THREE.Matrix4().lookAt(new THREE.Vector3(px, py, pz), new THREE.Vector3(nx, ny, nz), new THREE.Vector3(0, 1, 0));
      g.rotateX(Math.PI / 2).applyMatrix4(new THREE.Matrix4().extractRotation(m)).translate((px + nx) / 2, (py + ny) / 2, (pz + nz) / 2);
      put(bark, g);
      px = nx;
      py = ny;
      pz = nz;
    }
    const nF = low ? 7 : 10;
    for (let f = 0; f < nF; f++) {
      const a = (f / nF) * Math.PI * 2 + rand() * 0.3;
      const len = 2.6 + rand() * 0.8;
      const shape = new THREE.Shape();
      shape.moveTo(0, 0);
      shape.quadraticCurveTo(0.42, len * 0.4, 0, len);
      shape.quadraticCurveTo(-0.42, len * 0.4, 0, 0);
      const g = new THREE.ShapeGeometry(shape, 6);
      // Droop: bend the leaf down along its length.
      const pos = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const yy = pos.getY(i);
        pos.setXYZ(i, pos.getX(i), yy * 0.9, -0.25 * yy * yy + 0.3 * yy);
      }
      g.rotateX(-Math.PI / 2 + 0.25).rotateY(a).translate(px, py, pz);
      put(fronds, paint(g, new THREE.Color().setHSL(0.26 + rand() * 0.04, 0.55, 0.28 + rand() * 0.06)));
    }
    for (let c = 0; c < 3; c++) put(bark, new THREE.SphereGeometry(0.13, 8, 6).translate(px + (rand() - 0.5) * 0.35, py - 0.25, pz + (rand() - 0.5) * 0.35));
    collide(x - 0.25, x + 0.25, z - 0.25, z + 0.25, GY, GY + h * 0.7);
  };
  {
    const n = low ? 10 : 16;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.12;
      const x = Math.cos(a) * (R - 2.6);
      const z = Math.sin(a) * (R - 2.6);
      // Not on the causeway's line or the deck's.
      if (Math.abs(x) < 9 && (z < -20 || z > 20)) continue;
      palm(x, z, 6 + rand() * 2.5, 1.6 + rand() * 1.2, a + (rand() - 0.5) * 0.6);
    }
  }
  /** A clump of bamboo. */
  const grove = (x: number, z: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2;
      const rr = rand() * 1.4;
      const bx = x + Math.cos(a) * rr;
      const bz = z + Math.sin(a) * rr;
      const h = 4.5 + rand() * 3;
      const tilt = (rand() - 0.5) * 0.12;
      put(bamboo, new THREE.CylinderGeometry(0.06, 0.075, h, 6).translate(0, h / 2, 0).rotateZ(tilt).translate(bx, GY, bz));
      for (let k = 1; k < 5; k++) put(bamboo, new THREE.TorusGeometry(0.075, 0.018, 4, 8).rotateX(Math.PI / 2).translate(bx - Math.sin(tilt) * h * (k / 5), GY + (h * k) / 5, bz));
      for (let k = 0; k < 3; k++) {
        put(leaf, paint(new THREE.IcosahedronGeometry(0.45 + rand() * 0.25, 0).scale(0.7, 1.1, 0.7).translate(bx - Math.sin(tilt) * h + (rand() - 0.5) * 0.8, GY + h - 0.4 - k * 0.7, bz + (rand() - 0.5) * 0.8), new THREE.Color().setHSL(0.24 + rand() * 0.04, 0.5, 0.36 + rand() * 0.08)));
      }
    }
    collide(x - 1.3, x + 1.3, z - 1.3, z + 1.3, GY, GY + 4);
  };
  for (const [x, z] of [[-29, -12], [29, -12], [-17, -27], [17, -27], [-24, 18], [24, 18]] as const) grove(x, z, low ? 9 : 15);

  // ---- The Bodhi tree ------------------------------------------------------------------
  const cushions: { bodhi: Cushion[]; deck: Cushion[] } = { bodhi: [], deck: [] };
  const benches: Bench[] = [];
  {
    const { x, z } = BODHI;
    // Its platform: a low round terrace with a stone edge.
    put(stone, new THREE.CylinderGeometry(6.6, 6.8, 0.28, 48).translate(x, GY + 0.14, z));
    put(stoneDark, new THREE.TorusGeometry(6.6, 0.12, 6, 48).rotateX(Math.PI / 2).translate(x, GY + 0.29, z));
    for (let zz = -6.6; zz < 6.6; zz += 1.65) {
      const m = Math.min(Math.abs(zz), Math.abs(zz + 1.65));
      const hw = Math.sqrt(Math.max(0, 6.6 * 6.6 - m * m));
      collide(x - hw, x + hw, z + zz, z + zz + 1.65, GY, GY + 0.28);
    }
    const PY = GY + 0.28;
    // A great fluted trunk with roots flaring into the terrace.
    put(bark, new THREE.CylinderGeometry(0.85, 1.35, 5.2, 14).translate(x, PY + 2.6, z));
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2 + 0.3;
      put(bark, new THREE.ConeGeometry(0.5, 1.6, 6).rotateZ(-0.9).translate(0.9, 0.4, 0).rotateY(a).translate(x, PY, z));
      // Roots creep out low along the terrace rather than sticking out like pegs.
      put(bark, new THREE.CylinderGeometry(0.1, 0.32, 2.8, 6).translate(0, 1.4, 0).rotateZ(1.42).rotateY(a).translate(x, PY - 0.12, z));
    }
    collide(x - 1.2, x + 1.2, z - 1.2, z + 1.2, PY, PY + 6);
    // Boughs.
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.5;
      const len = 4 + rand() * 1.5;
      put(bark, new THREE.CylinderGeometry(0.22, 0.42, len, 7).translate(0, len / 2, 0).rotateZ(0.95 + rand() * 0.25).rotateY(a).translate(x, PY + 4.6, z));
    }
    // The canopy: wide and layered, heart-leaf green.
    const n = low ? 26 : 44;
    for (let k = 0; k < n; k++) {
      const a = rand() * Math.PI * 2;
      const rr = Math.sqrt(rand()) * 7.5;
      const cy = PY + 7 + rand() * 3.6 - rr * 0.18;
      put(leaf, paint(new THREE.IcosahedronGeometry(1.6 + rand() * 1.2, 1).scale(1.1, 0.6, 1.1).translate(x + Math.cos(a) * rr, cy, z + Math.sin(a) * rr), new THREE.Color().setHSL(0.27 + rand() * 0.05, 0.5, 0.23 + rand() * 0.1)));
    }
    // Prayer ribbons tied to the low boughs.
    const RIB = [0xe0812a, 0xd8342a, 0xf3d24a, 0xf3eee4, 0x3a8acb];
    for (let k = 0; k < 18; k++) {
      const a = rand() * Math.PI * 2;
      const rr = 2.4 + rand() * 2.6;
      const len = 0.8 + rand() * 0.9;
      put(fronds, paint(new THREE.PlaneGeometry(0.12, len).translate(0, -len / 2, 0).rotateY(a).translate(x + Math.cos(a) * rr, PY + 5.6 - rr * 0.25, z + Math.sin(a) * rr), RIB[k % RIB.length]));
    }
    // Six cushions round the roots, facing the trunk.
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
      const cx = x + Math.cos(a) * 4.4;
      const cz = z + Math.sin(a) * 4.4;
      cushions.bodhi.push({ x: cx, z: cz, y: PY, yaw: Math.atan2(x - cx, z - cz), taken: k % 2 === 0 });
    }
  }

  // ---- The sand garden ------------------------------------------------------------------
  {
    const { x, z, hw, hd } = ZEN;
    flat(sand, x - hw, x + hw, z - hd, z + hd, GY + 0.03);
    // A low teak border.
    box(wood, x - hw - 0.2, x + hw + 0.2, GY, GY + 0.22, z - hd - 0.2, z - hd, false);
    box(wood, x - hw - 0.2, x + hw + 0.2, GY, GY + 0.22, z + hd, z + hd + 0.2, false);
    box(wood, x - hw - 0.2, x - hw, GY, GY + 0.22, z - hd, z + hd, false);
    box(wood, x + hw, x + hw + 0.2, GY, GY + 0.22, z - hd, z + hd, false);
    for (const [rx, rz, rr] of ZEN_ROCKS) {
      put(rock, new THREE.DodecahedronGeometry(rr, 0).scale(1.2, 0.75, 1).rotateY(rx).translate(x + rx, GY + rr * 0.4, z + rz));
      put(leaf, paint(new THREE.SphereGeometry(rr * 1.05, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.25, 0.18, 1.05).translate(x + rx, GY + 0.03, z + rz), 0x5d8a3a));
      collide(x + rx - rr, x + rx + rr, z + rz - rr, z + rz + rr, GY, GY + rr * 0.9);
    }
    // A stone bench to look at it from.
    box(stone, x - 2, x + 2, GY, GY + 0.45, z + hd + 1.4, z + hd + 2.0);
    benches.push({ x: AX + x, z: AZ + z + hd + 1.7, top: GY + 0.45, yaw: Math.PI, half: 2, depth: 0.3, backless: true });
    // A bamboo fence along the sea side.
    for (let k = -hw; k <= hw; k += 0.22) put(bamboo, new THREE.CylinderGeometry(0.05, 0.05, 1.3, 5).translate(x + k, GY + 0.65, z - hd - 1.3));
    put(bamboo, new THREE.CylinderGeometry(0.04, 0.04, hw * 2, 5).rotateZ(Math.PI / 2).translate(x, GY + 1.0, z - hd - 1.22));
  }

  // ---- Kutir huts ---------------------------------------------------------------------
  for (const [x, z] of [[-23, -21], [23, -21]] as const) {
    put(whitewash, new THREE.CylinderGeometry(2.3, 2.4, 2.4, 20).translate(x, GY + 1.2, z));
    put(thatch, new THREE.ConeGeometry(3.3, 2.6, 16, 2).translate(x, GY + 3.6, z));
    put(gold, new THREE.SphereGeometry(0.16, 8, 6).translate(x, GY + 5.0, z));
    // A door facing the pool, with a lamp.
    const a = Math.atan2(-x, -z + 0.001);
    put(wood, new THREE.BoxGeometry(1.0, 1.8, 0.1).translate(0, GY + 0.9, 2.38).rotateY(a).translate(x, 0, z));
    put(glow, new THREE.BoxGeometry(0.22, 0.28, 0.22).translate(0.8, GY + 2.0, 2.5).rotateY(a).translate(x, 0, z));
    collide(x - 2.2, x + 2.2, z - 2.2, z + 2.2, GY, GY + 2.6);
  }

  // ---- The Lotus Hall -----------------------------------------------------------------
  {
    // Plinth, with sandstone faces and a teak floor.
    box(stone, HALL.x0, HALL.x1, GY - 0.5, HY, HALL.z0, HALL.z1);
    put(gold, new THREE.BoxGeometry(HALL.x1 - HALL.x0 + 0.06, 0.06, HALL.z1 - HALL.z0 + 0.06).translate(0, HY - 0.12, (HALL.z0 + HALL.z1) / 2));
    flat(teak, HALL.x0 + 0.4, HALL.x1 - 0.4, HALL.z0 + 0.4, HALL.z1 - 0.4, HY + 0.006, 0.18);
    // Three steps up from the garden.
    for (let i = 0; i < 3; i++) {
      const z0 = HALL.z0 - (3 - i) * 0.9;
      box(i % 2 ? stoneDark : stone, -6, 6, GY, GY + 0.3 * (i + 1), z0, z0 + 0.9);
    }
    // Columns: ivory shafts, gold collars.
    const cols: Array<[number, number]> = [];
    for (const x of [-12.4, -7.6, 7.6, 12.4]) cols.push([x, HALL.z0 + 0.4], [x, HALL.z1 - 0.4]);
    for (const z of [12, 16.9, 21.8]) cols.push([-12.4, z], [12.4, z]);
    for (const [x, z] of cols) {
      put(stone, new THREE.BoxGeometry(0.8, 0.3, 0.8).translate(x, HY + 0.15, z));
      put(ivory, new THREE.CylinderGeometry(0.26, 0.31, COL_H - 0.6, 16).translate(x, HY + 0.3 + (COL_H - 0.6) / 2, z));
      put(gold, new THREE.TorusGeometry(0.3, 0.06, 6, 16).rotateX(Math.PI / 2).translate(x, HY + 0.42, z));
      put(gold, new THREE.CylinderGeometry(0.45, 0.3, 0.3, 16).translate(x, HY + COL_H - 0.15, z));
      collide(x - 0.35, x + 0.35, z - 0.35, z + 0.35, HY, HY + COL_H);
    }
    // The beam ring and the ceiling.
    const by0 = HY + COL_H;
    const by1 = by0 + 0.45;
    box(wood, HALL.x0 - 0.2, HALL.x1 + 0.2, by0, by1, HALL.z0 - 0.2, HALL.z0 + 0.4, false);
    box(wood, HALL.x0 - 0.2, HALL.x1 + 0.2, by0, by1, HALL.z1 - 0.4, HALL.z1 + 0.2, false);
    box(wood, HALL.x0 - 0.2, HALL.x0 + 0.4, by0, by1, HALL.z0, HALL.z1, false);
    box(wood, HALL.x1 - 0.4, HALL.x1 + 0.2, by0, by1, HALL.z0, HALL.z1, false);
    put(gold, new THREE.BoxGeometry(HALL.x1 - HALL.x0 + 0.5, 0.08, 0.1).translate(0, by0 + 0.1, HALL.z0 - 0.22));
    flat(ceilingMat, HALL.x0, HALL.x1, HALL.z0, HALL.z1, by0 + 0.02, 0.25);
    collide(HALL.x0 - 0.2, HALL.x1 + 0.2, HALL.z0 - 0.2, HALL.z1 + 0.2, by0, by1 + 0.2);
    // Two tiers of copper roof, square pyramids stretched over the hall.
    const cz = (HALL.z0 + HALL.z1) / 2;
    const sz = (HALL.z1 - HALL.z0 + 4) / (HALL.x1 - HALL.x0 + 4);
    const tier = (rBottom: number, rTop: number, h: number, y: number) =>
      put(roof, new THREE.CylinderGeometry(rTop * Math.SQRT2, rBottom * Math.SQRT2, h, 4, 1).rotateY(Math.PI / 4).scale(1, 1, sz).translate(0, y + h / 2, cz));
    tier(15, 8.2, 2.3, by1);
    put(wood, new THREE.BoxGeometry(14.4, 1.0, 14.4 * sz).translate(0, by1 + 2.3 + 0.5, cz));
    put(gold, new THREE.BoxGeometry(14.6, 0.1, 14.6 * sz + 0.2).translate(0, by1 + 2.3 + 0.95, cz));
    tier(9.6, 0.4, 3.6, by1 + 3.3);
    // Upturned gold tips at the eaves' corners.
    for (const [ex, ez] of [[-15, -15 * sz], [15, -15 * sz], [-15, 15 * sz], [15, 15 * sz], [-9.6, -9.6 * sz], [9.6, -9.6 * sz], [-9.6, 9.6 * sz], [9.6, 9.6 * sz]] as const) {
      const out = Math.atan2(ex, ez);
      const big = Math.abs(ex) > 10;
      put(gold, new THREE.ConeGeometry(big ? 0.22 : 0.16, big ? 1.3 : 0.9, 6).rotateX(0.9).rotateY(out).translate(ex, (big ? by1 : by1 + 3.3) + 0.35, cz + ez));
    }
    // Finial: stacked gold, a lotus bud on a spire.
    const fy = by1 + 3.3 + 3.6;
    put(gold, new THREE.SphereGeometry(0.55, 14, 10).scale(1, 0.6, 1).translate(0, fy + 0.15, cz));
    put(gold, new THREE.SphereGeometry(0.38, 14, 10).translate(0, fy + 0.75, cz));
    put(gold, new THREE.SphereGeometry(0.26, 14, 10).scale(1, 1.5, 1).translate(0, fy + 1.35, cz));
    put(gold, new THREE.ConeGeometry(0.08, 1.2, 8).translate(0, fy + 2.2, cz));
    // Roofs to land on: the lower tier as a stepped frustum, the top as a cap.
    for (let k = 0; k < 4; k++) {
      const u = (k + 0.5) / 4;
      const hw = 15 - (15 - 8.2) * u;
      collide(-hw, hw, cz - hw * sz, cz + hw * sz, by1, by1 + 2.3 * ((k + 1) / 4));
    }
    collide(-7.2, 7.2, cz - 7.2 * sz, cz + 7.2 * sz, by1, by1 + 3.3);
    for (let k = 0; k < 4; k++) {
      const u = (k + 0.5) / 4;
      const hw = 9.6 * (1 - u);
      collide(-hw, hw, cz - hw * sz, cz + hw * sz, by1 + 3.3, by1 + 3.3 + 3.6 * ((k + 1) / 4));
    }

    // The teacher's dais and the altar behind it.
    box(teak, TEACHER.x - 2.4, TEACHER.x + 2.4, HY, DAIS_TOP, TEACHER.z - 1.3, TEACHER.z + 1.3);
    put(gold, new THREE.BoxGeometry(4.86, 0.05, 2.66).translate(TEACHER.x, DAIS_TOP - 0.06, TEACHER.z));
    box(wood, -3.4, 3.4, HY, HY + 0.85, HALL.z1 - 1.0, HALL.z1 - 0.45);
    put(cloth, paint(new THREE.BoxGeometry(6.9, 0.04, 0.6).translate(0, HY + 0.87, HALL.z1 - 0.72), 0xc23a2a));
    // On it: a gold lotus, flowers in brass pots, a row of candles.
    {
      const ax = 0;
      const ay = HY + 0.9;
      const az = HALL.z1 - 0.72;
      put(gold, new THREE.CylinderGeometry(0.22, 0.3, 0.3, 12).translate(ax, ay + 0.15, az));
      for (let ring = 0; ring < 3; ring++) {
        const n = 8;
        for (let k = 0; k < n; k++) {
          const pa = (k / n) * Math.PI * 2 + ring * 0.35;
          put(gold, new THREE.SphereGeometry(0.16, 8, 6).scale(0.5, 0.22, 1.25).translate(0, 0, 0.16 - ring * 0.03).rotateX(-0.25 - ring * 0.42).rotateY(pa).translate(ax, ay + 0.38 + ring * 0.07, az));
        }
      }
      put(gold, new THREE.SphereGeometry(0.1, 10, 8).translate(ax, ay + 0.56, az));
      for (const s of [-1, 1]) {
        put(bronze, new THREE.CylinderGeometry(0.16, 0.12, 0.3, 12).translate(ax + s * 1.6, ay + 0.15, az));
        for (let f = 0; f < 9; f++) put(bloom, paint(new THREE.IcosahedronGeometry(0.09, 0).translate(ax + s * 1.6 + (rand() - 0.5) * 0.3, ay + 0.4 + rand() * 0.2, az + (rand() - 0.5) * 0.25), f % 2 ? 0xf07a12 : 0xffc21a));
        for (let k = 0; k < 4; k++) {
          const cx = ax + s * (0.55 + k * 0.28);
          put(candleWax, new THREE.CylinderGeometry(0.045, 0.045, 0.16 + (k % 2) * 0.08, 8).translate(cx, ay + 0.08 + (k % 2) * 0.04, az));
          put(flameMat, new THREE.ConeGeometry(0.025, 0.07, 6).translate(cx, ay + 0.22 + (k % 2) * 0.08, az));
        }
      }
    }
    // Mats: twelve, four across, three deep, all facing the teacher.
    const MAT_COLS = [0x8fb59a, 0xb7a0d8, 0xd78a6a, 0xe6d3a8, 0x7fb3d1, 0xe8a0b4];
    for (let r = 0; r < MAT_Z.length; r++) {
      for (let c = 0; c < MAT_X.length; c++) {
        const i = r * MAT_X.length + c;
        put(cloth, paint(new THREE.BoxGeometry(0.85, 0.025, 2.0).translate(MAT_X[c], HY + 0.02, MAT_Z[r]), MAT_COLS[(i * 5) % MAT_COLS.length]));
        // A rolled blanket and a block at the head of each.
        put(cloth, paint(new THREE.CylinderGeometry(0.12, 0.12, 0.7, 10).rotateZ(Math.PI / 2).translate(MAT_X[c], HY + 0.14, MAT_Z[r] - 1.12), 0xf2ead8));
      }
    }
    // Paper lanterns hung from the ceiling on cords.
    for (const x of [-6.5, 0, 6.5]) {
      for (const z of [11, 16.5, 22]) {
        const y = HY + COL_H - 1.2;
        put(paper, new THREE.SphereGeometry(0.34, 14, 10).scale(1, 1.3, 1).translate(x, y, z));
        put(gold, new THREE.CylinderGeometry(0.16, 0.16, 0.06, 12).translate(x, y + 0.45, z));
        put(gold, new THREE.CylinderGeometry(0.16, 0.16, 0.06, 12).translate(x, y - 0.45, z));
        put(wood, new THREE.CylinderGeometry(0.008, 0.008, 0.75, 4).translate(x, y + 0.85, z));
      }
    }
    // Hanging plants at the front corners.
    for (const x of [-10, 10]) {
      for (let k = 0; k < 6; k++) put(leaf, paint(new THREE.IcosahedronGeometry(0.25, 0).translate(x + (rand() - 0.5) * 0.5, HY + COL_H - 0.7 - rand() * 0.6, HALL.z0 + 0.9 + (rand() - 0.5) * 0.5), 0x4f9a3a));
      put(bronze, new THREE.CylinderGeometry(0.25, 0.18, 0.3, 12).translate(x, HY + COL_H - 0.55, HALL.z0 + 0.9));
    }
  }
  // Gauze curtains in the side bays, moving in the sea air.
  const curtains: THREE.Mesh[] = [];
  {
    const bays = [HALL.z0 + 0.4, 12, 16.9, 21.8, HALL.z1 - 0.4];
    for (const s of [-1, 1]) {
      for (let b = 0; b < bays.length - 1; b++) {
        const w = bays[b + 1] - bays[b] - 0.8;
        const h = COL_H - 0.4;
        const g = geo(new THREE.PlaneGeometry(w, h, 6, 4).translate(0, -h / 2, 0));
        // A gentle fold.
        const pos = g.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin((pos.getX(i) / w) * Math.PI * 5) * 0.06);
        g.computeVertexNormals();
        const m = new THREE.Mesh(g, gauze);
        m.position.set(s * 12.3, HY + COL_H, (bays[b] + bays[b + 1]) / 2);
        m.rotation.y = Math.PI / 2;
        m.renderOrder = 4;
        m.userData.phase = b * 1.3 + (s > 0 ? 0.6 : 0);
        m.userData.noSnow = true;
        group.add(m);
        curtains.push(m);
      }
    }
  }

  // ---- The great singing bowl, and incense across the steps ----------------------
  {
    const { x, z } = BOWL_AT;
    box(stone, x - 0.55, x + 0.55, GY, GY + 0.75, z - 0.55, z + 0.55);
    put(crimson, new THREE.CylinderGeometry(0.42, 0.42, 0.1, 16).translate(x, GY + 0.8, z));
    put(bronze, new THREE.SphereGeometry(0.55, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, 0.75, 1).translate(x, GY + 1.27, z));
    put(bronze, new THREE.TorusGeometry(0.54, 0.035, 6, 24).rotateX(Math.PI / 2).translate(x, GY + 1.27, z));
    put(wood, new THREE.CylinderGeometry(0.035, 0.035, 0.6, 6).rotateZ(1.2).translate(x + 0.35, GY + 0.88, z + 0.3));
    const ix = -x;
    box(stone, ix - 0.4, ix + 0.4, GY, GY + 0.75, z - 0.4, z + 0.4);
    put(bronze, new THREE.CylinderGeometry(0.28, 0.2, 0.25, 14).translate(ix, GY + 0.87, z));
    for (let k = 0; k < 5; k++) put(wood, new THREE.CylinderGeometry(0.008, 0.008, 0.55, 3).rotateZ((k - 2) * 0.12).translate(ix + (k - 2) * 0.03, GY + 1.2, z));
  }

  // ---- The sea deck ---------------------------------------------------------------------
  {
    box(teak, DECK.x0, DECK.x1, GY - 0.3, HY, DECK.z0, DECK.z1);
    // Posts and a rail along the sea edge.
    for (let x = DECK.x0 + 0.2; x <= DECK.x1; x += 2.2) put(wood, new THREE.BoxGeometry(0.14, 1.0, 0.14).translate(x, HY + 0.5, DECK.z1 - 0.1));
    put(wood, new THREE.BoxGeometry(DECK.x1 - DECK.x0, 0.1, 0.14).translate(0, HY + 0.95, DECK.z1 - 0.1));
    put(wood, new THREE.BoxGeometry(DECK.x1 - DECK.x0, 0.06, 0.08).translate(0, HY + 0.5, DECK.z1 - 0.1));
    collide(DECK.x0, DECK.x1, DECK.z1 - 0.25, DECK.z1 + 0.1, HY, HY + 1.0);
    for (let k = 0; k < 4; k++) cushions.deck.push({ x: -6 + k * 4, z: 31.2, y: HY, yaw: 0, taken: k === 0 || k === 3 });
    // Lanterns on the corners.
    lantern(DECK.x0 + 0.5, DECK.z1 - 0.6, HY, 0.8);
    lantern(DECK.x1 - 0.5, DECK.z1 - 0.6, HY, 0.8);
  }

  // Cushions, everywhere somebody can sit.
  for (const c of [...cushions.bodhi, ...cushions.deck]) {
    put(cloth, paint(new THREE.CylinderGeometry(0.42, 0.45, 0.16, 16).translate(c.x, c.y + 0.08, c.z), c.taken ? 0x7a2a2a : 0xd9792a));
    put(cloth, paint(new THREE.CylinderGeometry(0.3, 0.32, 0.1, 14).translate(c.x, c.y + 0.21, c.z), 0xe9c46a));
  }

  // ---- Merge the buckets -----------------------------------------------------------------
  for (const [m, list] of buckets) {
    if (!list.length) continue;
    const hasColor = list.some((g) => g.attributes.color);
    if (hasColor) for (const g of list) if (!g.attributes.color) paint(g, 0xffffff);
    const merged = mergeGeometries(list);
    list.forEach((g) => g.dispose());
    if (!merged) continue;
    const mesh = new THREE.Mesh(geo(merged), m);
    mesh.castShadow = !low && m !== glow && m !== flameMat && m !== bloom;
    mesh.receiveShadow = true;
    if (m === glow || m === flameMat || m === paper) mesh.userData.noSnow = true;
    group.add(mesh);
  }

  // ---- The people ----------------------------------------------------------------------
  interface Yogi { pilot: ProceduralPilot; offset: number; sit: boolean }
  const yogis: Yogi[] = [];
  const pose = createDancePose();
  {
    const designs = ["pixel", "bumble", "marshmallow", "gilt", "medic", "emerald"];
    let d = 0;
    const add = (design: string, x: number, y: number, z: number, yaw: number, sit: boolean) => {
      const pilot = buildProceduralPilot(undefined, design);
      pilot.group.position.set(x, y, z);
      pilot.group.rotation.y = yaw;
      group.add(pilot.group);
      // Each breathes a little out of step with the next: a room, not a drill.
      yogis.push({ pilot, offset: sit ? (yogis.length * 1370) % 6000 : (yogis.length * 370) % 1100, sit });
    };
    for (let r = 0; r < MAT_Z.length; r++) {
      for (let c = 0; c < MAT_X.length; c++) {
        if (REGULAR_MATS.has(r * MAT_X.length + c)) add(designs[d++ % designs.length], MAT_X[c], HY + 0.03, MAT_Z[r], 0, false);
      }
    }
    // The teacher faces the class.
    add("aurora", TEACHER.x, DAIS_TOP, TEACHER.z, Math.PI, false);
    const sitters = ["origami", "frostbite", "sable", "chrome", "flux"];
    let s = 0;
    for (const c of [...cushions.bodhi, ...cushions.deck]) if (c.taken) add(sitters[s++ % sitters.length], c.x, c.y + 0.2, c.z, c.yaw, true);
  }

  // ---- Night: fireflies and sky lanterns -----------------------------------------
  const dot = softDot();
  const flyCount = low ? 50 : 110;
  const flyBase = new Float32Array(flyCount * 3);
  const flyPos = new Float32Array(flyCount * 3);
  for (let i = 0; i < flyCount; i++) {
    const a = rand() * Math.PI * 2;
    const rr = 6 + Math.sqrt(rand()) * (R - 8);
    flyBase.set([Math.cos(a) * rr, GY + 0.5 + rand() * 2.2, Math.sin(a) * rr], i * 3);
  }
  flyPos.set(flyBase);
  const flyGeo = geo(new THREE.BufferGeometry());
  flyGeo.setAttribute("position", new THREE.BufferAttribute(flyPos, 3));
  const flyMat = mat(new THREE.PointsMaterial({ color: 0xfff1a0, size: 0.22, map: dot ?? undefined, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  const flies = new THREE.Points(flyGeo, flyMat);
  flies.frustumCulled = false;
  flies.userData.noSnow = true;
  group.add(flies);
  const skyLanterns: Array<{ s: THREE.Sprite; t: number; x: number; z: number; sp: number }> = [];
  const skyMat = mat(new THREE.SpriteMaterial({ map: dot ?? undefined, color: 0xffb25a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  for (let i = 0; i < (low ? 5 : 10); i++) {
    const s = new THREE.Sprite(skyMat);
    s.scale.setScalar(0.9);
    group.add(s);
    skyLanterns.push({ s, t: rand() * 70, x: (rand() - 0.5) * 16, z: 30 + rand() * 4, sp: 0.9 + rand() * 0.5 });
  }

  // ---- State -------------------------------------------------------------------------
  const music = createAshramMusic();
  const stats = loadStats();
  const flow = new FlowTracker();
  let mutedNow = false;
  let clock = 0;
  let glowLevel = 0;
  let levelNow = 0;
  let nearNow = false;
  let inHallNow = false;
  let actionNow: AshramUi["action"] = null;
  let toast = "";
  let toastT = 0;
  let lastClassIndex = -2;
  type Session = { kind: "yoga" | "sit"; at: THREE.Vector3; yaw: number; t: number; seat: Cushion | null; mat: number };
  let session: Session | null = null;
  const takenMats = new Set(REGULAR_MATS);

  const local = (p: THREE.Vector3) => ({ x: p.x - AX, z: p.z - AZ });
  const onIsland = (p: THREE.Vector3) => {
    const l = local(p);
    return (Math.hypot(l.x, l.z) < R + 1 && p.y > GY - 2 && p.y < GY + 30) || (Math.abs(l.x) < CAUSE_HALF + 1 && l.z > CAUSE_Z0 - 2 && l.z < -R + 2 && p.y < GY + 10);
  };
  const hallP = (p: THREE.Vector3) => {
    const l = local(p);
    return l.x > HALL.x0 && l.x < HALL.x1 && l.z > HALL.z0 && l.z < HALL.z1 && p.y > HY - 0.6 && p.y < HY + COL_H;
  };
  const nearestMat = (p: THREE.Vector3) => {
    const l = local(p);
    let best = -1;
    let bd = 1.4;
    for (let r = 0; r < MAT_Z.length; r++) {
      for (let c = 0; c < MAT_X.length; c++) {
        const i = r * MAT_X.length + c;
        if (takenMats.has(i)) continue;
        const d = Math.hypot(l.x - MAT_X[c], (l.z - MAT_Z[r]) * 0.6);
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
    }
    return best;
  };
  const nearestCushion = (p: THREE.Vector3) => {
    const l = local(p);
    let best: Cushion | null = null;
    let bd = 1.5;
    for (const c of [...cushions.bodhi, ...cushions.deck]) {
      if (c.taken) continue;
      const d = Math.hypot(l.x - c.x, l.z - c.z);
      if (d < bd && Math.abs(p.y - c.y) < 1.2) {
        bd = d;
        best = c;
      }
    }
    return best;
  };
  const nearBowl = (p: THREE.Vector3) => {
    const l = local(p);
    return Math.hypot(l.x - BOWL_AT.x, l.z - BOWL_AT.z) < 1.9 && Math.abs(p.y - GY) < 1.5;
  };
  const poolEdge = (p: THREE.Vector3) => {
    const l = local(p);
    const dx = Math.max(POOL.x0 - l.x, 0, l.x - POOL.x1);
    const dz = Math.max(POOL.z0 - l.z, 0, l.z - POOL.z1);
    return Math.hypot(dx, dz) < 1.6 && Math.abs(p.y - GY) < 1.2;
  };
  const say = (s: string) => {
    toast = s;
    toastT = 5;
  };

  const stop = () => {
    if (!session) return;
    if (session.kind === "sit") {
      stats.stillness += session.t;
      saveStats(stats);
      if (session.t > 20) say(`${Math.floor(session.t / 60) ? `${Math.floor(session.t / 60)} min ` : ""}${Math.floor(session.t % 60)} s of stillness 🪷`);
    }
    session = null;
  };

  const entrance = new THREE.Vector3(AX, 0.2, AZ + CAUSE_Z0 - 6);
  const spawn = new THREE.Vector3(AX, GY + 0.6, AZ + GATE_Z + 3);

  const snowMaterials = [grass, paver, stone, stoneDark, roof, thatch, lanternStone, whitewash];

  return {
    group,
    boxes,
    benches,
    entrance,
    spawn,
    spawnYaw: Math.PI, // camera behind, looking south down the pool
    snowMaterials,
    contains: onIsland,
    inHall: hallP,
    act(p) {
      if (session) {
        stop();
        return { stopped: true };
      }
      const m = nearestMat(p);
      if (m >= 0 && hallP(p)) {
        const r = Math.floor(m / MAT_X.length);
        const c = m % MAT_X.length;
        const at = new THREE.Vector3(AX + MAT_X[c], HY + 0.05, AZ + MAT_Z[r]);
        session = { kind: "yoga", at, yaw: 0, t: 0, seat: null, mat: m };
        flow.reset();
        lastClassIndex = -2;
        music.chime();
        return { place: { pos: at.clone(), yaw: 0 } };
      }
      const c = nearestCushion(p);
      if (c) {
        const at = new THREE.Vector3(AX + c.x, c.y + 0.22, AZ + c.z);
        session = { kind: "sit", at, yaw: c.yaw, t: 0, seat: c, mat: -1 };
        music.chime();
        return { place: { pos: at.clone(), yaw: c.yaw } };
      }
      if (nearBowl(p)) {
        music.strike();
        say("The bowl hums for a long time 🔔");
        return {};
      }
      if (poolEdge(p)) {
        const l = local(p);
        const x = Math.max(POOL.x0 + 0.4, Math.min(POOL.x1 - 0.4, l.x));
        const z = Math.max(POOL.z0 + 0.4, Math.min(POOL.z1 - 0.4, l.z));
        addCandle(x, z, true);
        myCandles++;
        // Keep the pool from filling up: the oldest of yours goes out.
        if (myCandles > 16) {
          const old = candles.splice(poolCandles, 1)[0];
          if (old) group.remove(old.g);
          myCandles--;
        }
        stats.candles++;
        saveStats(stats);
        music.chime();
        say("Your candle drifts out across the water 🕯️");
        return {};
      }
      return null;
    },
    pose() {
      if (!session) return null;
      if (session.kind === "sit") return "yoga-lotus";
      return classAt(Date.now() / 1000).pose.id;
    },
    stop,
    cameraShot(aspect = 16 / 9) {
      if (!session) return null;
      const s = session;
      // A slow drift round you: in front for yoga so the pose reads, all the
      // way round for a sitting.
      const sit = s.kind === "sit";
      const a = sit ? s.yaw + Math.PI + 0.5 + s.t * 0.035 : s.yaw + 0.55 + Math.sin(s.t * 0.06) * 0.35;
      const r = sit ? 3.4 : 4.4;
      const ease = Math.min(1, s.t / 2.5);
      const eye = new THREE.Vector3(s.at.x + Math.sin(a) * r, s.at.y + (sit ? 1.1 : 1.6) + (1 - ease) * 1.5, s.at.z + Math.cos(a) * r);
      const look = new THREE.Vector3(s.at.x, s.at.y + (sit ? 0.45 : 0.95), s.at.z);
      return { eye, look, fov: aspect < 1 ? 62 : 46 };
    },
    ui() {
      let sess: AshramUi["session"] = null;
      if (session) {
        const br = breathCue();
        if (session.kind === "yoga") {
          const st = classAt(Date.now() / 1000);
          sess = {
            kind: "yoga",
            title: st.pose.name,
            subtitle: st.pose.sanskrit,
            cue: st.pose.cue,
            step: st.index + 1,
            steps: CLASS.length,
            secs: st.left,
            held: flow.count(),
            breath: br.v,
            breathWord: br.word,
          };
        } else {
          sess = {
            kind: "sit",
            title: "Meditation",
            subtitle: session.seat && cushions.deck.includes(session.seat) ? "On the sea deck" : "Under the Bodhi tree",
            cue: meditationNote(session.t),
            step: 0,
            steps: 0,
            secs: session.t,
            held: 0,
            breath: br.v,
            breathWord: br.word,
          };
        }
      }
      return {
        near: nearNow,
        inHall: inHallNow,
        action: session ? null : actionNow,
        session: sess,
        toast: toastT > 0 ? toast : "",
        stats: statsLine(stats),
        needsTap: levelNow > 0.15 && music.blocked() && !mutedNow,
      };
    },
    sound: () => ({ level: levelNow, meter: music.meter(), blocked: music.blocked() }),
    setMuted(m) {
      mutedNow = m;
      music.setMuted(m);
    },
    update(dt, player, o) {
      clock += dt;
      mutedNow = o.muted;
      music.setMuted(o.muted);
      if (toastT > 0) toastT -= dt;
      const l = local(player);
      const dc = Math.hypot(l.x, l.z);
      nearNow = onIsland(player);
      inHallNow = hallP(player);

      // Sound: full on the island, carrying a little way over the water.
      levelNow = dc < R ? 1 : Math.max(0, 1 - (dc - R) / 45) * 0.7;
      if (session) levelNow = 1;
      music.setLevel(levelNow);

      // A session ends if you are moved off your spot.
      if (session) {
        session.t += dt;
        if (Math.hypot(player.x - session.at.x, player.z - session.at.z) > 0.9 || Math.abs(player.y - session.at.y) > 1.5) stop();
      }
      if (session?.kind === "yoga") {
        const st = classAt(Date.now() / 1000);
        if (st.index !== lastClassIndex) {
          if (lastClassIndex !== -2) music.chime();
          lastClassIndex = st.index;
        }
        if (flow.step(st.index, dt)) {
          stats.flows++;
          saveStats(stats);
          say("Flow complete. Namaste 🙏");
        }
      }

      // What E would do here.
      actionNow = null;
      if (nearNow && !session) {
        if (inHallNow && nearestMat(player) >= 0) actionNow = { kind: "yoga", emoji: "🧘", label: "Join the yoga class" };
        else if (nearestCushion(player)) actionNow = { kind: "sit", emoji: "🪷", label: "Sit and meditate" };
        else if (nearBowl(player)) actionNow = { kind: "bowl", emoji: "🔔", label: "Strike the singing bowl" };
        else if (poolEdge(player)) actionNow = { kind: "candle", emoji: "🕯️", label: "Float a candle" };
      }

      // Night: lanterns up, fireflies out, lanterns rising off the deck.
      glowLevel += ((o.night ? 1 : 0) - glowLevel) * Math.min(1, dt * 0.8);
      glow.emissiveIntensity = 0.5 + glowLevel * 2.0;
      paper.emissiveIntensity = 0.45 + glowLevel * 1.6;
      candleWax.emissiveIntensity = 0.35 + glowLevel * 0.8;
      ceilingMat.emissiveIntensity = 0.45 + glowLevel * 0.35;
      signMat.emissiveIntensity = 0.15 + glowLevel * 0.6;
      flyMat.opacity = glowLevel * 0.95;
      skyMat.opacity = glowLevel * 0.9;

      if (dc > 160) return;
      // The water moves.
      waterTex.offset.set(Math.sin(clock * 0.05) * 0.05, clock * 0.01);
      if (fountainFalls.length) fallTex.offset.y = clock * 0.6;
      for (const c of candles) {
        c.x += c.vx * dt;
        c.z += c.vz * dt;
        if (c.x < POOL.x0 + 0.25 || c.x > POOL.x1 - 0.25) c.vx = -c.vx;
        if (c.z < POOL.z0 + 0.25 || c.z > POOL.z1 - 0.25) c.vz = -c.vz;
        c.x = Math.max(POOL.x0 + 0.25, Math.min(POOL.x1 - 0.25, c.x));
        c.z = Math.max(POOL.z0 + 0.25, Math.min(POOL.z1 - 0.25, c.z));
        c.g.position.set(c.x, WATER_Y + 0.01 + Math.sin(clock * 1.3 + c.ph) * 0.008, c.z);
        const fl = 0.85 + Math.sin(clock * 11 + c.ph * 3) * 0.1 + Math.sin(clock * 23 + c.ph) * 0.05;
        c.flame.scale.set(1, fl, 1);
      }
      for (const cu of curtains) {
        const ph = cu.userData.phase as number;
        cu.rotation.z = Math.sin(clock * 0.7 + ph) * 0.06 + Math.sin(clock * 1.9 + ph * 2) * 0.02;
      }
      if (glowLevel > 0.02) {
        for (let i = 0; i < flyCount; i++) {
          const k = i * 3;
          flyPos[k] = flyBase[k] + Math.sin(clock * 0.4 + i) * 0.8;
          flyPos[k + 1] = flyBase[k + 1] + Math.sin(clock * 0.9 + i * 1.7) * 0.35;
          flyPos[k + 2] = flyBase[k + 2] + Math.cos(clock * 0.33 + i * 0.6) * 0.8;
        }
        flyGeo.attributes.position.needsUpdate = true;
        for (const s of skyLanterns) {
          s.t += dt * s.sp;
          if (s.t > 75) s.t = 0;
          s.s.position.set(s.x + Math.sin(s.t * 0.15) * 2, HY + 1 + s.t * 0.9, s.z + s.t * 0.25);
          s.s.scale.setScalar(0.9 * Math.min(1, s.t / 3) * Math.max(0, 1 - (s.t - 60) / 15));
        }
      }

      // The class and the sitters, only worth animating close up.
      if (dc > 110) return;
      const now = Date.now();
      const classDef = findDance(classAt(now / 1000).pose.id);
      const lotus = findDance("yoga-lotus");
      for (const y of yogis) {
        const def = y.sit ? lotus : classDef;
        if (!def) continue;
        evalDance(def, pose, now + y.offset);
        y.pilot.update(dt, { speed: 0, grounded: true, verticalVel: 0, yawRate: 0, thrusting: false, dance: { pose, weight: 1, lag: def.lag } });
      }
    },
    dispose() {
      music.dispose();
      for (const y of yogis) y.pilot.dispose();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}
