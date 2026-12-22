/**
 * Vibe '64: a World's Fair of Tomorrow on The Wilds, south of the trailhead.
 *
 * Every number is in `layout.ts`. What is here:
 *  - The gate (facing the trailhead), a terrazzo plaza, googie lamps and flags.
 *  - The Orbitron: a steel atom over a reflecting pool, three orbits, three
 *    glowing electrons, fountain jets round the rim.
 *  - The Skyline Monorail: one loop on pylons round the grounds, a pure
 *    function of the wall clock (`trainS`), so everybody sees the same train.
 *    E at the station kiosk boards the next one; one lap, or E to hop off.
 *  - The Hall of Space (an open dome with a capsule), the Rocket Garden, the
 *    Home of Tomorrow, and the Saucer Spire (E rides the lift to the deck).
 *  - The Felt Frontier: a puppet show on the wall clock (`showAt`), every
 *    three minutes. Buttons, Lunetta, Fuzz and, for a bit, Inspector Stamp.
 *  - Builders' Row: six halls, one per builder, name over the door. What is
 *    inside each is a file in `pavilions/`, filled through `PavilionKit`.
 *
 * Budget, the city's rules: no real lights (bulbs are Points, lamps and
 * electrons are emissive), the static fair is one vertex-coloured mesh plus
 * glass and the plaza, and nothing but the clocks moves while nobody is
 * within `FAIR_WAKE_R`.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { softDot } from "@/city/softDot";
import {
  AUDIENCE,
  BOOTH_KIOSK,
  FAIR,
  FAIR_WAKE_R,
  GATE,
  GATE_THETA,
  HALL,
  HOME,
  ORBITRON,
  ORBITS,
  PUPPETS,
  RAIL,
  RAIL_PATH,
  ROCKETS,
  ROCKET_LIST,
  SPACE,
  SPAWN,
  SPIRE,
  SPIRE_LIFT,
  SPOTS,
  STATION,
  THEATRE,
  carS,
  electronAt,
  fromHall,
  hallAt,
  inStation,
  nextTrainIn,
  onFair,
  pickLine,
  polar,
  puppetUp,
  railAt,
  showAt,
  toHall,
  trainS,
  type Puppet,
} from "./layout";
import { PAVILIONS, type PavilionKit } from "./pavilions";

export type FairRide = "monorail" | "lift";
export type FairSpawn = "fair" | "monorail" | "puppets" | "spire" | "pavilions" | "orbitron";

export interface FairUi {
  night: boolean;
  onFair: boolean;
  near: { id: string; name: string; emoji: string; verb: string } | null;
  riding: FairRide | null;
  /** Waiting at the kiosk for the next train: seconds to go. */
  waiting: number | null;
  /** Near the theatre: the line on stage, or when the next show starts. */
  show: { who: string; line: string } | null;
  showIn: number | null;
}

export interface FairHost {
  say(text: string, emoji: string): void;
  sound?(k: "chime" | "ding" | "whoosh"): void;
}

export interface FairRideState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pose: "rest-bench" | null;
  done: boolean;
}

export interface Fair {
  group: THREE.Group;
  boxes: WorldBox[];
  snowMaterials: THREE.Material[];
  spawn: THREE.Vector3;
  spawnYaw: number;
  entrance: THREE.Vector3;
  places: Array<{ id: string; name: string; at: THREE.Vector3; words: string[] }>;
  spot(which: FairSpawn): { pos: THREE.Vector3; yaw: number };
  act(p: THREE.Vector3): boolean;
  canAct(p: THREE.Vector3): boolean;
  riding(): FairRide | null;
  ride(dt: number): FairRideState | null;
  hopOff(): THREE.Vector3 | null;
  ui(): FairUi;
  update(dt: number, player: THREE.Vector3, o: { night: boolean }): void;
  /** Dev: shift the fair's clock (seconds), or pin it (null releases). */
  seek(seconds: number): void;
  freeze(t: number | null): void;
  board(kind: FairRide): void;
  debug(): { clock: number; train: number; inStation: boolean; show: ReturnType<typeof showAt>; riding: FairRide | null; waiting: boolean; night: boolean };
  dispose(): void;
}

// ---------------------------------------------------------------------------

const Y = FAIR.y;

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

function signTex(text: string, sub: string, fg: string, bg: string, w = 1024, h = 256) {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = fg;
    g.lineWidth = Math.max(4, h * 0.035);
    g.strokeRect(h * 0.06, h * 0.06, w - h * 0.12, h - h * 0.12);
    g.fillStyle = fg;
    g.textAlign = "center";
    g.textBaseline = "middle";
    let size = Math.round(h * (sub ? 0.4 : 0.52));
    g.font = `900 ${size}px "Futura", "Trebuchet MS", system-ui, sans-serif`;
    while (g.measureText(text).width > w * 0.88 && size > 10) {
      size -= 2;
      g.font = `900 ${size}px "Futura", "Trebuchet MS", system-ui, sans-serif`;
    }
    g.fillText(text, w / 2, sub ? h * 0.42 : h / 2);
    if (sub) {
      g.font = `700 ${Math.round(h * 0.16)}px "Futura", "Trebuchet MS", system-ui, sans-serif`;
      g.fillText(sub, w / 2, h * 0.76);
    }
  });
}

/** Terrazzo with brass inlay stars: the plaza. */
function terrazzoTex() {
  const t = canvasTex(512, 512, (g) => {
    g.fillStyle = "#ece6da";
    g.fillRect(0, 0, 512, 512);
    let s = 17;
    const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const chips = ["#c9c1b2", "#b7aea0", "#d9a87a", "#8fa3b8", "#a6b89a", "#f6f2ea"];
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = chips[i % chips.length];
      const x = r() * 512;
      const y = r() * 512;
      const sz = 1 + r() * 3.2;
      g.fillRect(x, y, sz, sz * (0.6 + r()));
    }
    // Brass strips on a 4-tile grid.
    g.fillStyle = "rgba(176,138,64,0.85)";
    g.fillRect(0, 0, 512, 3);
    g.fillRect(0, 0, 3, 512);
    // A boomerang inlay.
    g.strokeStyle = "rgba(209,73,91,0.55)";
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(140, 330);
    g.quadraticCurveTo(250, 230, 380, 300);
    g.stroke();
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Felt: a soft fibrous noise, tinted by the material colour. */
function feltTex() {
  return canvasTex(128, 128, (g) => {
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, 128, 128);
    let s = 5;
    const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 1800; i++) {
      const v = 200 + Math.floor(r() * 55);
      g.strokeStyle = `rgba(${v},${v},${v},0.6)`;
      g.lineWidth = 0.6;
      const x = r() * 128;
      const y = r() * 128;
      const a = r() * Math.PI * 2;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * 4, y + Math.sin(a) * 4);
      g.stroke();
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
function rod(ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, seg = 8) {
  const a = new THREE.Vector3(ax, ay, az);
  const b = new THREE.Vector3(bx, by, bz);
  const g = new THREE.CylinderGeometry(r, r, a.distanceTo(b), seg, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize()));
  g.translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
  return g;
}
function box(w: number, h: number, d: number, x: number, y: number, z: number, rotY = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  return g;
}
function norm(g: THREE.BufferGeometry) {
  const out = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(out.attributes)) if (k !== "position" && k !== "normal" && k !== "uv" && k !== "color") out.deleteAttribute(k);
  if (!out.attributes.uv) out.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(out.attributes.position.count * 2), 2));
  if (!out.attributes.color) paint(out, 0xffffff);
  return out;
}
function merge(parts: THREE.BufferGeometry[]) {
  const m = mergeGeometries(parts.map(norm), false)!;
  for (const p of parts) p.dispose();
  m.computeBoundingSphere();
  return m;
}

// ---------------------------------------------------------------------------

export function buildFair(host: FairHost, opts: { lowDetail?: boolean; heightAt?: (x: number, z: number) => number | null } = {}): Fair {
  const low = !!opts.lowDetail;
  const group = new THREE.Group();
  group.name = "vibe-64-fair";
  const boxes: WorldBox[] = [];
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);

  const painted = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.12 }));
  const steel = keep(new THREE.MeshStandardMaterial({ color: 0xd9dee4, roughness: 0.22, metalness: 0.85 }));
  const glass = keep(new THREE.MeshStandardMaterial({ color: 0xa8d8ff, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.32, depthWrite: false }));
  const glowMat = keep(new THREE.MeshStandardMaterial({ color: 0xfff1c9, emissive: 0xffd98a, emissiveIntensity: 0.4, roughness: 0.4 }));
  const dot = softDot();
  if (dot) keep(dot);
  const bulbMat = keep(
    new THREE.PointsMaterial({ size: low ? 0.7 : 0.55, map: dot ?? undefined, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }),
  );

  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, hex: number | string) => parts.push(paint(g, hex));
  const steelParts: THREE.BufferGeometry[] = [];
  const glassParts: THREE.BufferGeometry[] = [];
  const glowParts: THREE.BufferGeometry[] = [];
  const bulbs: number[] = [];
  const bulbCols: number[] = [];
  const bulb = (x: number, y: number, z: number, hex: number) => {
    tmpColor.set(hex);
    bulbs.push(x, y, z);
    bulbCols.push(tmpColor.r, tmpColor.g, tmpColor.b);
  };
  const BULB = [0xffd36e, 0xff6fb5, 0x7af0ff, 0xb98bff, 0x9dff8a];

  /** A solid axis-aligned block in the world's collision. */
  const solid = (minX: number, maxX: number, minZ: number, maxZ: number, base: number, top: number) => boxes.push({ minX, maxX, minZ, maxZ, base, height: top });
  /** A wall between two points, as a run of small blocks (WorldBox is axis-aligned). */
  const wallRun = (ax: number, az: number, bx: number, bz: number, thick: number, base: number, top: number) => {
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.ceil(len / 0.9));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const x = ax + (bx - ax) * t;
      const z = az + (bz - az) * t;
      const h = Math.max(thick, len / n) / 2 + 0.05;
      solid(x - h, x + h, z - h, z + h, base, top);
    }
  };

  // ---- The plaza ---------------------------------------------------------
  const terrazzo = keep(terrazzoTex());
  const plazaMat = keep(new THREE.MeshStandardMaterial({ map: terrazzo, roughness: 0.55, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  {
    const g = new THREE.CircleGeometry(FAIR.r - 1, low ? 64 : 112);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 6, pos.getZ(i) / 6);
    g.translate(FAIR.x, Y + 0.05, FAIR.z);
    const m = new THREE.Mesh(g, plazaMat);
    m.receiveShadow = true;
    m.name = "fair-plaza";
    group.add(m);
    trash.push(g);
  }
  // A kerb of planters round the rim, broken at the gate.
  {
    const n = low ? 48 : 72;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const da = Math.abs(Math.atan2(Math.sin(a - GATE_THETA), Math.cos(a - GATE_THETA)));
      if (da < 0.12) continue;
      const p = polar(a, FAIR.r - 1.6);
      add(box(2.6, 0.55, 1.1, p.x, Y + 0.28, p.z, -a + Math.PI / 2), 0xf4f1ea);
      add(box(2.4, 0.2, 0.9, p.x, Y + 0.6, p.z, -a + Math.PI / 2), i % 3 ? 0x6f9a4a : 0xd1495b);
    }
  }

  // ---- The gate ----------------------------------------------------------
  {
    const tx = -Math.sin(GATE_THETA); // tangent across the gate
    const tz = Math.cos(GATE_THETA);
    for (const side of [-1, 1]) {
      const x = GATE.x + tx * GATE.half * side;
      const z = GATE.z + tz * GATE.half * side;
      // A tapered pylon with three fins.
      steelParts.push(new THREE.CylinderGeometry(0.35, 0.9, GATE.h + 4, 10).translate(x, Y + (GATE.h + 4) / 2, z));
      for (let f = 0; f < 3; f++) {
        const fa = (f / 3) * Math.PI * 2;
        add(box(0.12, GATE.h, 1.6, x + Math.cos(fa) * 0.8, Y + GATE.h / 2, z + Math.sin(fa) * 0.8, -fa), 0xd1495b);
      }
      glowParts.push(new THREE.SphereGeometry(0.7, 14, 10).translate(x, Y + GATE.h + 4.4, z));
      solid(x - 1, x + 1, z - 1, z + 1, Y, Y + GATE.h + 4);
    }
    // The arch: a swept boomerang beam across the top.
    const yaw = Math.atan2(tx, tz);
    add(box(0.8, 0.9, GATE.half * 2 + 2.6, GATE.x, Y + GATE.h, GATE.z, yaw), 0xf4f1ea);
    add(box(0.5, 0.3, GATE.half * 2 + 3.4, GATE.x, Y + GATE.h + 0.6, GATE.z, yaw), 0x1f6f8b);
    const sign = keep(signTex("VIBE '64", "WORLD'S FAIR OF TOMORROW", "#fff6d8", "#1f6f8b", 1024, 300));
    const sm = keep(new THREE.MeshStandardMaterial({ map: sign, emissive: 0xffffff, emissiveMap: sign, emissiveIntensity: 0.25 }));
    const sp = new THREE.Mesh(keep(new THREE.PlaneGeometry(GATE.half * 1.7, 3.4)), sm);
    sp.position.set(GATE.x, Y + GATE.h - 2.3, GATE.z);
    // Faces outward, toward the trailhead.
    sp.rotation.y = Math.atan2(Math.cos(GATE_THETA), Math.sin(GATE_THETA));
    group.add(sp);
    for (let i = 0; i <= 14; i++) {
      const t = i / 14 - 0.5;
      bulb(GATE.x + tx * t * (GATE.half * 2 + 2), Y + GATE.h + 1.0, GATE.z + tz * t * (GATE.half * 2 + 2), BULB[i % BULB.length]);
    }
  }

  // ---- Googie lamps and flags round the avenues --------------------------
  {
    const lamp = (x: number, z: number, h = 5.2) => {
      steelParts.push(new THREE.CylinderGeometry(0.08, 0.14, h, 6).translate(x, Y + h / 2, z));
      // A starburst: three crossed rods and a glowing ball.
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI;
        steelParts.push(rod(x - Math.cos(a) * 0.9, Y + h - 0.4 * Math.sin(a * 2), z - Math.sin(a) * 0.9, x + Math.cos(a) * 0.9, Y + h + 0.4 * Math.sin(a * 2), z + Math.sin(a) * 0.9, 0.03, 4));
      }
      glowParts.push(new THREE.SphereGeometry(0.28, 10, 8).translate(x, Y + h, z));
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        bulb(x + Math.cos(a) * 0.9, Y + h + Math.sin(a * 3) * 0.3, z + Math.sin(a) * 0.9, BULB[k % BULB.length]);
      }
    };
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.13;
      const p = polar(a, 24);
      lamp(p.x, p.z);
    }
    const flagCols = [0xd1495b, 0xf2a541, 0x1f6f8b, 0x6fb98f, 0xb98bff, 0xf4f1ea];
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + 0.09;
      if (Math.abs(Math.atan2(Math.sin(a - GATE_THETA), Math.cos(a - GATE_THETA))) < 0.18) continue;
      const p = polar(a, FAIR.r - 4.5);
      steelParts.push(new THREE.CylinderGeometry(0.06, 0.08, 9, 5).translate(p.x, Y + 4.5, p.z));
      add(box(0.04, 1.2, 2.0, p.x + Math.cos(a + Math.PI / 2) * 1.0, Y + 8.2, p.z + Math.sin(a + Math.PI / 2) * 1.0, -a), flagCols[i % flagCols.length]);
    }
  }

  // ---- The Orbitron and its pool ------------------------------------------
  const water = keep(new THREE.MeshStandardMaterial({ color: 0x2f73c9, roughness: 0.08, metalness: 0.55, transparent: true, opacity: 0.88 }));
  {
    const rim = new THREE.CylinderGeometry(ORBITRON.pool + 0.6, ORBITRON.pool + 0.8, ORBITRON.rim, 64, 1, true);
    add(rim.translate(FAIR.x, Y + ORBITRON.rim / 2, FAIR.z), 0xf4f1ea);
    add(new THREE.RingGeometry(ORBITRON.pool, ORBITRON.pool + 0.7, 64).rotateX(-Math.PI / 2).translate(FAIR.x, Y + ORBITRON.rim, FAIR.z), 0xe2d9c6);
    const wg = keep(new THREE.CircleGeometry(ORBITRON.pool + 0.05, 64).rotateX(-Math.PI / 2).translate(FAIR.x, Y + 0.32, FAIR.z));
    const wm = new THREE.Mesh(wg, water);
    wm.name = "orbitron-pool";
    group.add(wm);
    // The pylon, flared at the foot.
    steelParts.push(new THREE.CylinderGeometry(ORBITRON.pylonR * 0.6, ORBITRON.pylonR * 1.8, ORBITRON.nucleusY - ORBITRON.nucleusR, 16).translate(FAIR.x, Y + (ORBITRON.nucleusY - ORBITRON.nucleusR) / 2, FAIR.z));
    steelParts.push(new THREE.CylinderGeometry(3.2, 3.6, 0.8, 24).translate(FAIR.x, Y + 0.4, FAIR.z));
    solid(FAIR.x - 1.8, FAIR.x + 1.8, FAIR.z - 1.8, FAIR.z + 1.8, Y, Y + ORBITRON.nucleusY);
  }
  const orbitron = new THREE.Group();
  orbitron.position.set(FAIR.x, Y + ORBITRON.nucleusY, FAIR.z);
  group.add(orbitron);
  {
    const nucleus = new THREE.Mesh(keep(new THREE.IcosahedronGeometry(ORBITRON.nucleusR, 2)), steel);
    nucleus.castShadow = true;
    orbitron.add(nucleus);
    // A cluster of little balls on the nucleus: protons and neutrons.
    const pg = keep(new THREE.SphereGeometry(0.9, 12, 10));
    const pm = keep(new THREE.MeshStandardMaterial({ color: 0xd1495b, roughness: 0.35, metalness: 0.4 }));
    const nm = keep(new THREE.MeshStandardMaterial({ color: 0xf2a541, roughness: 0.35, metalness: 0.4 }));
    for (let i = 0; i < 10; i++) {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / 10);
      const th = Math.PI * (1 + Math.sqrt(5)) * i;
      const b = new THREE.Mesh(pg, i % 2 ? pm : nm);
      b.position.set(Math.sin(phi) * Math.cos(th) * 2.6, Math.cos(phi) * 2.6, Math.sin(phi) * Math.sin(th) * 2.6);
      orbitron.add(b);
    }
    const tg = keep(new THREE.TorusGeometry(ORBITRON.orbitR, 0.2, 8, 96));
    for (const o of ORBITS) {
      const ring = new THREE.Mesh(tg, steel);
      // The torus lies in x-y; lay it in x-z, then tilt and turn like electronAt.
      const holder = new THREE.Group();
      holder.rotation.y = o.turn;
      ring.rotation.x = Math.PI / 2 + o.tilt;
      holder.add(ring);
      orbitron.add(holder);
    }
  }
  const electronMat = keep(new THREE.MeshStandardMaterial({ color: 0x9ef0ff, emissive: 0x58e1ff, emissiveIntensity: 1.6, roughness: 0.3 }));
  const electrons = ORBITS.map(() => {
    const m = new THREE.Mesh(keep(new THREE.SphereGeometry(0.85, 16, 12)), electronMat);
    orbitron.add(m);
    return m;
  });
  const electronHalo = (() => {
    const g = keep(new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9), 3));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array([0.5, 0.95, 1, 0.5, 0.95, 1, 0.5, 0.95, 1]), 3));
    const m = keep(new THREE.PointsMaterial({ size: 5, map: dot ?? undefined, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    orbitron.add(p);
    return { g, m };
  })();
  // Fountain jets round the rim: instanced, they rise and fall in a wave.
  const JETS = low ? 16 : 28;
  const jetGeo = keep(new THREE.CylinderGeometry(0.05, 0.16, 1, 6).translate(0, 0.5, 0));
  const jetMat = keep(new THREE.MeshStandardMaterial({ color: 0xdff4ff, emissive: 0x9fd8ff, emissiveIntensity: 0.25, transparent: true, opacity: 0.62, depthWrite: false }));
  const jets = new THREE.InstancedMesh(jetGeo, jetMat, JETS);
  jets.frustumCulled = false;
  group.add(jets);
  const jm = new THREE.Matrix4();
  const jq = new THREE.Quaternion();
  const js = new THREE.Vector3();
  const jp = new THREE.Vector3();
  const placeJets = (t: number) => {
    for (let i = 0; i < JETS; i++) {
      const a = (i / JETS) * Math.PI * 2;
      const h = 2.2 + 1.8 * Math.max(0, Math.sin(t * 1.4 - a * 3));
      jp.set(FAIR.x + Math.cos(a) * (ORBITRON.pool - 1.2), Y + 0.3, FAIR.z + Math.sin(a) * (ORBITRON.pool - 1.2));
      // Lean inward, toward the atom.
      jq.setFromAxisAngle(new THREE.Vector3(Math.sin(a), 0, -Math.cos(a)), -0.35);
      js.set(1, h, 1);
      jm.compose(jp, jq, js);
      jets.setMatrixAt(i, jm);
    }
    jets.instanceMatrix.needsUpdate = true;
  };

  // ---- The Hall of Space and the Rocket Garden -----------------------------
  {
    const { x, z, r, h } = SPACE;
    // Eight columns hold up a dome, open on every side.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const cx = x + Math.cos(a) * r * 0.86;
      const cz = z + Math.sin(a) * r * 0.86;
      steelParts.push(new THREE.CylinderGeometry(0.28, 0.42, h - 3, 8).translate(cx, Y + (h - 3) / 2, cz));
      solid(cx - 0.45, cx + 0.45, cz - 0.45, cz + 0.45, Y, Y + h - 3);
    }
    const dome = new THREE.SphereGeometry(r, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2);
    dome.scale(1, 0.5, 1);
    add(dome.translate(x, Y + h - 3, z), 0xf4f1ea);
    // The ring round the dome, like a planet's.
    add(new THREE.TorusGeometry(r + 2.2, 0.35, 8, 64).rotateX(Math.PI / 2 - 0.12).translate(x, Y + h - 2.4, z), 0x1f6f8b);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      bulb(x + Math.cos(a) * (r + 2.2), Y + h - 2.4 + Math.sin(a) * 0.12 * (r + 2.2) * 0.2, z + Math.sin(a) * (r + 2.2), BULB[i % BULB.length]);
    }
    // A starfield floor and the capsule.
    add(new THREE.CylinderGeometry(r * 0.8, r * 0.8, 0.12, 40).translate(x, Y + 0.08, z), 0x1b2140);
    for (let i = 0; i < 40; i++) {
      const a = i * 2.4;
      const d = Math.sqrt((i + 0.5) / 40) * r * 0.75;
      bulb(x + Math.cos(a) * d, Y + 0.2, z + Math.sin(a) * d, 0xffffff);
    }
    const cap = SPOTS.find((s) => s.id === "capsule")!;
    const cx = (x + cap.x) / 2;
    const cz = (z + cap.z) / 2;
    add(new THREE.ConeGeometry(1.5, 2.4, 20).translate(cx, Y + 1.4, cz), 0xc9ced6);
    add(new THREE.CylinderGeometry(0.6, 0.9, 0.9, 16).translate(cx, Y + 3.05, cz), 0xc9ced6);
    glassParts.push(new THREE.SphereGeometry(0.4, 12, 8).translate(cx + 0.9, Y + 1.5, cz));
    solid(cx - 1.3, cx + 1.3, cz - 1.3, cz + 1.3, Y, Y + 2.4);
    // A satellite hanging under the dome, turned in update.
    const sign = keep(signTex("HALL OF SPACE", "TO THE MOON AND BACK", "#0e1a2b", "#f4f1ea", 1024, 240));
    const sm = keep(new THREE.MeshStandardMaterial({ map: sign, roughness: 0.7 }));
    const sp = new THREE.Mesh(keep(new THREE.PlaneGeometry(9, 2.1)), sm);
    const ang = Math.atan2(z - FAIR.z, x - FAIR.x);
    const ip = polar(ang, Math.hypot(x - FAIR.x, z - FAIR.z) - r - 0.6);
    sp.position.set(ip.x, Y + h - 4.6, ip.z);
    sp.rotation.y = Math.atan2(-Math.cos(ang), -Math.sin(ang));
    group.add(sp);
  }
  const satellite = new THREE.Group();
  satellite.position.set(SPACE.x, Y + SPACE.h - 5.2, SPACE.z);
  group.add(satellite);
  {
    satellite.add(new THREE.Mesh(keep(new THREE.SphereGeometry(0.7, 16, 12)), steel));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const ant = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.03, 0.03, 3.4, 4)), steel);
      ant.position.set(Math.cos(a) * 1.5, -0.6, Math.sin(a) * 1.5);
      ant.rotation.z = Math.cos(a) * 0.9;
      ant.rotation.x = -Math.sin(a) * 0.9;
      satellite.add(ant);
    }
  }
  for (const rk of ROCKET_LIST) {
    const x = ROCKETS.x + rk.dx;
    const z = ROCKETS.z + rk.dz;
    add(new THREE.CylinderGeometry(rk.r * 2.2, rk.r * 2.4, 0.6, 16).translate(x, Y + 0.3, z), 0x8a8f99);
    const body = rk.h * 0.72;
    add(new THREE.CylinderGeometry(rk.r, rk.r * 1.05, body, 20).translate(x, Y + 0.6 + body / 2, z), rk.hex);
    add(new THREE.CylinderGeometry(rk.r * 1.02, rk.r * 1.02, rk.h * 0.06, 20).translate(x, Y + 0.6 + body * 0.62, z), rk.band);
    add(new THREE.ConeGeometry(rk.r, rk.h * 0.28, 20).translate(x, Y + 0.6 + body + rk.h * 0.14, z), rk.band);
    for (let f = 0; f < 4; f++) {
      const a = (f / 4) * Math.PI * 2;
      add(box(0.12, rk.h * 0.16, rk.r * 1.4, x + Math.cos(a) * rk.r * 1.3, Y + 0.6 + rk.h * 0.08, z + Math.sin(a) * rk.r * 1.3, -a + Math.PI / 2), rk.band);
    }
    solid(x - rk.r * 1.6, x + rk.r * 1.6, z - rk.r * 1.6, z + rk.r * 1.6, Y, Y + rk.h);
  }
  {
    const t = keep(signTex("ROCKET GARDEN", "", "#fff6d8", "#d1495b", 768, 160));
    const m = keep(new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 }));
    const p = new THREE.Mesh(keep(new THREE.PlaneGeometry(4.2, 0.9)), m);
    const ang = Math.atan2(ROCKETS.z - FAIR.z, ROCKETS.x - FAIR.x);
    const at = polar(ang, Math.hypot(ROCKETS.x - FAIR.x, ROCKETS.z - FAIR.z) - 8);
    p.position.set(at.x, Y + 1.2, at.z);
    p.rotation.y = Math.atan2(-Math.cos(ang), -Math.sin(ang));
    group.add(p);
    steelParts.push(new THREE.CylinderGeometry(0.05, 0.05, 0.8, 4).translate(at.x, Y + 0.4, at.z));
  }

  // ---- The Home of Tomorrow ------------------------------------------------
  {
    const { x, z, r, h } = HOME;
    // A round house on one core, its roof a wide upturned saucer, open-sided.
    add(new THREE.CylinderGeometry(r, r + 0.3, 0.5, 40).translate(x, Y + 0.25, z), 0xe2d9c6);
    steelParts.push(new THREE.CylinderGeometry(0.8, 1.0, h, 16).translate(x, Y + h / 2, z));
    solid(x - 1, x + 1, z - 1, z + 1, Y, Y + h);
    const roof = new THREE.CylinderGeometry(r + 2.5, r - 1, 0.9, 40, 1);
    add(roof.translate(x, Y + h, z), 0xf4f1ea);
    add(new THREE.CylinderGeometry(r + 2.55, r + 2.55, 0.25, 40, 1, true).translate(x, Y + h + 0.3, z), 0x6fb98f);
    // Glass panes between slim mullions, with the doorway facing the pool.
    const doorA = Math.atan2(FAIR.z - z, FAIR.x - x);
    const N = 16;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2;
      const a1 = ((i + 1) / N) * Math.PI * 2;
      const mid = (a0 + a1) / 2;
      const open = Math.abs(Math.atan2(Math.sin(mid - doorA), Math.cos(mid - doorA))) < 0.45;
      steelParts.push(new THREE.CylinderGeometry(0.06, 0.06, h - 0.9, 4).translate(x + Math.cos(a0) * r * 0.96, Y + 0.5 + (h - 0.9) / 2, z + Math.sin(a0) * r * 0.96));
      if (open) continue;
      const ax = x + Math.cos(a0) * r * 0.96;
      const az = z + Math.sin(a0) * r * 0.96;
      const bx = x + Math.cos(a1) * r * 0.96;
      const bz = z + Math.sin(a1) * r * 0.96;
      const len = Math.hypot(bx - ax, bz - az);
      glassParts.push(box(len, h - 1.0, 0.05, (ax + bx) / 2, Y + 0.5 + (h - 1.0) / 2, (az + bz) / 2, -mid + Math.PI / 2));
      wallRun(ax, az, bx, bz, 0.2, Y, Y + h - 0.5);
    }
    // Inside: a boomerang sofa, a kitchen island with a robot arm, a TV of tomorrow.
    const kit = SPOTS.find((s) => s.id === "kitchen")!;
    const kx = x + (kit.x - x) * 0.25;
    const kz = z + (kit.z - z) * 0.25;
    add(box(2.6, 0.95, 1.0, kx + 2.4, Y + 0.98, kz, doorA), 0xf4f1ea);
    add(box(2.7, 0.08, 1.1, kx + 2.4, Y + 1.49, kz, doorA), 0xf2a541);
    add(box(2.8, 0.55, 0.9, x - 3.6, Y + 0.78, z + 2.2, 0.7), 0xd1495b);
    add(box(2.8, 0.6, 0.25, x - 3.9, Y + 1.25, z + 2.6, 0.7), 0xd1495b);
    add(new THREE.SphereGeometry(0.9, 18, 12).scale(1, 0.85, 0.6).translate(x + 1.5, Y + 2.2, z - 4.6), 0x2a2f3a);
    glowParts.push(new THREE.CircleGeometry(0.6, 18).translate(x + 1.5, Y + 2.2, z - 4.05));
    const t = keep(signTex("HOME OF TOMORROW", "", "#1f6f8b", "#fff6d8", 1024, 180));
    const m = keep(new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 }));
    const p = new THREE.Mesh(keep(new THREE.PlaneGeometry(7, 1.2)), m);
    const ang = Math.atan2(z - FAIR.z, x - FAIR.x);
    const at = polar(ang, Math.hypot(x - FAIR.x, z - FAIR.z) - r - 2.6);
    p.position.set(at.x, Y + h + 1.2, at.z);
    p.rotation.y = Math.atan2(-Math.cos(ang), -Math.sin(ang));
    group.add(p);
  }
  // The robot arm in the kitchen, posed in update.
  const arm = new THREE.Group();
  {
    const kit = SPOTS.find((s) => s.id === "kitchen")!;
    const doorA = Math.atan2(FAIR.z - HOME.z, FAIR.x - HOME.x);
    const kx = HOME.x + (kit.x - HOME.x) * 0.25 + 2.4;
    const kz = HOME.z + (kit.z - HOME.z) * 0.25;
    arm.position.set(kx, Y + 1.53, kz);
    arm.rotation.y = doorA;
    const seg = keep(new THREE.CylinderGeometry(0.09, 0.11, 0.9, 8).translate(0, 0.45, 0));
    const a1 = new THREE.Mesh(seg, steel);
    const a2 = new THREE.Mesh(seg, steel);
    a2.position.y = 0.9;
    a1.add(a2);
    const claw = new THREE.Mesh(keep(new THREE.SphereGeometry(0.16, 10, 8)), glowMat);
    claw.position.y = 0.9;
    a2.add(claw);
    arm.add(a1);
    group.add(arm);
  }

  // ---- The Saucer Spire ------------------------------------------------------
  {
    const { x, z, deckY, deckR, coreR } = SPIRE;
    steelParts.push(new THREE.CylinderGeometry(coreR * 0.8, coreR * 1.4, deckY - Y + 5.2, 16).translate(x, Y + (deckY - Y + 5.2) / 2, z));
    // Three flying buttresses.
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4;
      steelParts.push(rod(x + Math.cos(a) * 7, Y, z + Math.sin(a) * 7, x + Math.cos(a) * 1.4, Y + 20, z + Math.sin(a) * 1.4, 0.32, 8));
      solid(x + Math.cos(a) * 7 - 0.7, x + Math.cos(a) * 7 + 0.7, z + Math.sin(a) * 7 - 0.7, z + Math.sin(a) * 7 + 0.7, Y, Y + 3);
    }
    solid(x - coreR, x + coreR, z - coreR, z + coreR, Y, deckY + 6);
    // The saucer: a lens under the deck, a rim, glass windbreak, a cap.
    add(new THREE.CylinderGeometry(deckR, 2, 3.2, 40).translate(x, deckY - 1.7, z), 0xf4f1ea);
    add(new THREE.CylinderGeometry(deckR + 0.6, deckR + 0.6, 0.4, 40).translate(x, deckY - 0.25, z), 0xd1495b);
    add(new THREE.CylinderGeometry(deckR, deckR, 0.12, 40).translate(x, deckY + 0.06, z), 0xe2d9c6);
    glassParts.push(new THREE.CylinderGeometry(deckR + 0.3, deckR + 0.3, 1.3, 40, 1, true).translate(x, deckY + 0.7, z));
    add(new THREE.CylinderGeometry(3, deckR * 0.6, 1.0, 30).translate(x, deckY + 5.6, z), 0xf4f1ea);
    steelParts.push(new THREE.CylinderGeometry(0.06, 0.12, 7, 6).translate(x, deckY + 9.5, z));
    glowParts.push(new THREE.SphereGeometry(0.35, 12, 8).translate(x, deckY + 13.1, z));
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      bulb(x + Math.cos(a) * (deckR + 0.7), deckY - 0.3, z + Math.sin(a) * (deckR + 0.7), BULB[i % BULB.length]);
    }
    // The deck: a square inside the disc, and a waist-high windbreak.
    const s = deckR * 0.7;
    solid(x - s, x + s, z - s, z + s, deckY - 0.5, deckY + 0.1);
    for (let i = 0; i < 24; i++) {
      const a0 = (i / 24) * Math.PI * 2;
      const a1 = ((i + 1) / 24) * Math.PI * 2;
      wallRun(x + Math.cos(a0) * s * 1.05, z + Math.sin(a0) * s * 1.05, x + Math.cos(a1) * s * 1.05, z + Math.sin(a1) * s * 1.05, 0.3, deckY, deckY + 1.3);
    }
    add(new THREE.CylinderGeometry(1.4, 1.4, 0.3, 20).translate(x + 2.8, Y + 0.15, z), 0x1f6f8b);
    const t = keep(signTex("SAUCER SPIRE", "LIFT TO THE DECK", "#fff6d8", "#d1495b", 768, 220));
    const m = keep(new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 }));
    const p = new THREE.Mesh(keep(new THREE.PlaneGeometry(3.4, 1.0)), m);
    p.position.set(x + coreR * 1.45, Y + 3.2, z);
    p.rotation.y = Math.PI / 2;
    group.add(p);
  }

  // ---- The Felt Frontier (puppet theatre) ------------------------------------
  const felt = keep(feltTex());
  felt.wrapS = felt.wrapT = THREE.RepeatWrapping;
  const feltMat = (hex: number) => keep(new THREE.MeshStandardMaterial({ color: hex, map: felt, roughness: 1, metalness: 0 }));
  const curtain = keep(new THREE.MeshStandardMaterial({ color: 0xa3192e, roughness: 0.95, map: felt }));
  const puppets: Record<Puppet, { root: THREE.Group; jaw: THREE.Object3D; up: number; baseX: number }> = {} as never;
  {
    const { x, z, w, d, h, stageY } = THEATRE;
    // The stage faces north, toward the pool (-z).
    add(box(w, stageY, d, x, Y + stageY / 2, z), 0x6b4f3a);
    solid(x - w / 2, x + w / 2, z - d / 2, z + d / 2, Y, Y + stageY);
    // A bandshell behind: a quarter-sphere shell.
    const shell = new THREE.SphereGeometry(w * 0.62, 32, 12, 0, Math.PI, 0, Math.PI / 2);
    shell.scale(1, 1.25, 0.7);
    add(shell.translate(x, Y + stageY, z + d / 2), 0xf4f1ea);
    // The puppet booth: a counter you see the puppets over, and a proscenium.
    add(box(w * 0.72, 1.6, 0.5, x, Y + stageY + 0.8, z - 1.2), 0x1f6f8b);
    add(box(w * 0.74, 0.18, 0.6, x, Y + stageY + 1.68, z - 1.2), 0xf2a541);
    for (const sx of [-1, 1]) add(box(0.5, 5.4, 0.5, x + sx * w * 0.38, Y + stageY + 2.7, z - 1.2), 0xf2a541);
    add(box(w * 0.82, 0.9, 0.5, x, Y + stageY + 5.6, z - 1.2), 0xf2a541);
    const back = new THREE.Mesh(keep(new THREE.PlaneGeometry(w * 0.72, 4.6)), curtain);
    back.position.set(x, Y + stageY + 2.6, z + 0.6);
    back.rotation.y = Math.PI;
    group.add(back);
    // Scalloped side curtains: folds as thin boxes.
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const m = new THREE.Mesh(keep(new THREE.BoxGeometry(0.3, 4.2, 0.3)), curtain);
        m.position.set(x + sx * (w * 0.34 - i * 0.22), Y + stageY + 3.3, z - 1.0 + (i % 2) * 0.12);
        group.add(m);
      }
    }
    const t = keep(signTex("THE FELT FRONTIER", "A PUPPET SHOW OF TOMORROW", "#fff6d8", "#a3192e", 1024, 240));
    const m = keep(new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.2, roughness: 0.7 }));
    const p = new THREE.Mesh(keep(new THREE.PlaneGeometry(w * 0.7, 1.6)), m);
    p.position.set(x, Y + stageY + 5.6, z - 1.48);
    p.rotation.y = Math.PI;
    group.add(p);
    for (let i = 0; i <= 16; i++) bulb(x - w * 0.4 + (i / 16) * w * 0.8, Y + stageY + 6.15, z - 1.5, BULB[i % BULB.length]);
    // Benches on the lawn.
    for (let row = 0; row < 3; row++) {
      for (const sx of [-1, 1]) {
        const bx = AUDIENCE.x + sx * 3.6;
        const bz = AUDIENCE.z - row * 2.6 + 2;
        add(box(5.2, 0.45, 0.7, bx, Y + 0.45, bz), 0xd1495b);
        add(box(5.2, 0.1, 0.9, bx, Y + 0.72, bz), 0xf4f1ea);
      }
    }
    // The puppets themselves.
    const boardY = Y + stageY + 1.6;
    const mk = (id: Puppet, build: (g: THREE.Group) => THREE.Object3D) => {
      const root = new THREE.Group();
      const jaw = build(root);
      root.position.set(x + PUPPETS[id].x, boardY - 3.4, z - 0.3);
      root.rotation.y = Math.PI;
      group.add(root);
      puppets[id] = { root, jaw, up: 0, baseX: x + PUPPETS[id].x };
    };
    const eye = (r: number) => keep(new THREE.CylinderGeometry(r, r, 0.08, 14)).rotateX(Math.PI / 2);
    const white = feltMat(0xfafafa);
    const black = feltMat(0x16161a);
    // Buttons: a teal box robot with button eyes and a spring antenna.
    mk("buttons", (g) => {
      const head = new THREE.Mesh(keep(new THREE.BoxGeometry(1.3, 1.0, 1.0)), feltMat(0x2bb3a6));
      head.position.y = 1.4;
      g.add(head);
      for (const sx of [-1, 1]) {
        const e = new THREE.Mesh(eye(0.2), feltMat(0xf2a541));
        e.position.set(sx * 0.32, 1.55, 0.52);
        g.add(e);
        const pupil = new THREE.Mesh(eye(0.07), black);
        pupil.position.set(sx * 0.32, 1.55, 0.57);
        g.add(pupil);
      }
      const ant = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.03, 0.03, 0.6, 5)), black);
      ant.position.y = 2.2;
      g.add(ant);
      const tip = new THREE.Mesh(keep(new THREE.SphereGeometry(0.14, 10, 8)), feltMat(0xd1495b));
      tip.position.y = 2.55;
      g.add(tip);
      const body = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.5, 0.6, 1.3, 14)), feltMat(0x1f6f8b));
      body.position.y = 0.4;
      g.add(body);
      const jaw = new THREE.Mesh(keep(new THREE.BoxGeometry(1.2, 0.26, 0.95)), feltMat(0x1f8f85));
      jaw.position.y = 0.78;
      g.add(jaw);
      return jaw;
    });
    // Lunetta: a crescent moon in a nightcap.
    mk("lunetta", (g) => {
      const moon = new THREE.Mesh(keep(new THREE.TorusGeometry(0.75, 0.38, 12, 24, Math.PI * 1.15)), feltMat(0xf6d55c));
      moon.position.y = 1.4;
      moon.rotation.z = -Math.PI * 0.08 + Math.PI / 2;
      g.add(moon);
      const cap = new THREE.Mesh(keep(new THREE.ConeGeometry(0.42, 1.1, 14)), feltMat(0x3f51b5));
      cap.position.set(0.15, 2.45, 0);
      cap.rotation.z = -0.5;
      g.add(cap);
      const pom = new THREE.Mesh(keep(new THREE.SphereGeometry(0.16, 10, 8)), white);
      pom.position.set(0.48, 2.9, 0);
      g.add(pom);
      const e = new THREE.Mesh(eye(0.13), white);
      e.position.set(-0.55, 1.6, 0.28);
      g.add(e);
      const p = new THREE.Mesh(eye(0.06), black);
      p.position.set(-0.57, 1.6, 0.33);
      g.add(p);
      const stick = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.05, 0.05, 1.4, 5)), feltMat(0x6b4f3a));
      stick.position.y = 0.3;
      g.add(stick);
      const jaw = new THREE.Mesh(keep(new THREE.SphereGeometry(0.16, 10, 8)), feltMat(0xe0b94a));
      jaw.position.set(-0.75, 1.15, 0.2);
      g.add(jaw);
      return jaw;
    });
    // Fuzz: an orange pom-pom comet with a streaming ribbon tail.
    mk("fuzz", (g) => {
      const geo = keep(new THREE.IcosahedronGeometry(0.7, 2));
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const k = 1 + 0.12 * Math.sin(i * 12.9898) * Math.sin(i * 78.233);
        pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k, pos.getZ(i) * k);
      }
      geo.computeVertexNormals();
      const ball = new THREE.Mesh(geo, feltMat(0xff8a3d));
      ball.position.y = 1.5;
      g.add(ball);
      const cols = [0xffd36e, 0xff6fb5, 0x7af0ff];
      for (let i = 0; i < 3; i++) {
        const tail = new THREE.Mesh(keep(new THREE.ConeGeometry(0.22, 1.6, 8)), feltMat(cols[i]));
        tail.position.set(0.9 + i * 0.1, 1.4 + (i - 1) * 0.28, -0.1);
        tail.rotation.z = Math.PI / 2 + (i - 1) * 0.2;
        g.add(tail);
      }
      for (const sx of [-1, 1]) {
        const e = new THREE.Mesh(eye(0.14), white);
        e.position.set(sx * 0.24 - 0.1, 1.65, 0.66);
        g.add(e);
        const p = new THREE.Mesh(eye(0.06), black);
        p.position.set(sx * 0.24 - 0.1, 1.65, 0.71);
        g.add(p);
      }
      const jaw = new THREE.Mesh(keep(new THREE.BoxGeometry(0.4, 0.08, 0.08)), black);
      jaw.position.set(-0.1, 1.3, 0.68);
      g.add(jaw);
      return jaw;
    });
    // Inspector Stamp: a felt penguin in a bowler hat with an enormous stamp.
    mk("stamp", (g) => {
      const body = new THREE.Mesh(keep(new THREE.SphereGeometry(0.7, 16, 12)).scale(1, 1.35, 0.9), black);
      body.position.y = 1.2;
      g.add(body);
      const belly = new THREE.Mesh(keep(new THREE.SphereGeometry(0.5, 14, 10)).scale(1, 1.3, 0.6), white);
      belly.position.set(0, 1.1, 0.4);
      g.add(belly);
      const beak = new THREE.Mesh(keep(new THREE.ConeGeometry(0.14, 0.4, 8)).rotateX(Math.PI / 2), feltMat(0xf2a541));
      beak.position.set(0, 1.85, 0.66);
      g.add(beak);
      const hat = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.34, 0.36, 0.34, 16)), black);
      hat.position.y = 2.25;
      g.add(hat);
      const brim = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.55, 0.55, 0.05, 18)), black);
      brim.position.y = 2.08;
      g.add(brim);
      for (const sx of [-1, 1]) {
        const e = new THREE.Mesh(eye(0.1), white);
        e.position.set(sx * 0.2, 2.0, 0.58);
        g.add(e);
      }
      const stamp = new THREE.Group();
      const handle = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.1, 0.1, 0.6, 8)), feltMat(0x6b4f3a));
      handle.position.y = 0.3;
      stamp.add(handle);
      const pad = new THREE.Mesh(keep(new THREE.BoxGeometry(0.7, 0.22, 0.5)), feltMat(0xd1495b));
      stamp.add(pad);
      stamp.position.set(0.85, 1.4, 0.3);
      g.add(stamp);
      return stamp;
    });
  }

  // ---- Builders' Row ----------------------------------------------------------
  const ticks: Array<(t: number, dt: number) => void> = [];
  let night = false;
  const halls: THREE.Group[] = [];
  const kitMats = new Map<string, THREE.MeshStandardMaterial>();
  const kitMat = (color: number, glow = 0) => {
    const k = `${color}:${glow}`;
    let m = kitMats.get(k);
    if (!m) {
      m = keep(new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.1, emissive: glow ? color : 0x000000, emissiveIntensity: glow }));
      kitMats.set(k, m);
    }
    return m;
  };
  PAVILIONS.forEach((def, i) => {
    const h = hallAt(i);
    const hall = new THREE.Group();
    hall.name = `pavilion-${def.id}`;
    hall.position.set(h.x, Y, h.z);
    hall.rotation.y = h.yaw;
    group.add(hall);
    halls.push(hall);
    const { w, d, h: H, door, wall } = HALL;
    const W = (lx: number, lz: number) => fromHall(i, lx, lz);
    // Shell: walls in world space (merged), the door in the +z wall.
    const wallPart = (lx0: number, lz0: number, lx1: number, lz1: number, hex: number) => {
      const a = W(lx0, lz0);
      const b = W(lx1, lz1);
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);
      add(box(wall, H, len, (a.x + b.x) / 2, Y + H / 2, (a.z + b.z) / 2, yaw), hex);
      wallRun(a.x, a.z, b.x, b.z, wall + 0.2, Y, Y + H);
    };
    wallPart(-w / 2, -d / 2, w / 2, -d / 2, 0xf4f1ea);
    wallPart(-w / 2, -d / 2, -w / 2, d / 2, 0xe9e2d4);
    wallPart(w / 2, -d / 2, w / 2, d / 2, 0xe9e2d4);
    wallPart(-w / 2, d / 2, -door / 2, d / 2, 0xf4f1ea);
    wallPart(door / 2, d / 2, w / 2, d / 2, 0xf4f1ea);
    // Over the door, the lintel; then a swooping roof that kicks up at the front.
    const lint = W(0, d / 2);
    add(box(door + 0.4, H - 3.4, wall, lint.x, Y + 3.4 + (H - 3.4) / 2, lint.z, h.yaw), 0xf4f1ea);
    const roofG = new THREE.BoxGeometry(w + 1.6, 0.35, d + 2.4);
    // Upswept: lift the front edge.
    const rp = roofG.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < rp.count; k++) if (rp.getZ(k) > 0) rp.setY(k, rp.getY(k) + 1.4);
    roofG.computeVertexNormals();
    roofG.rotateY(h.yaw);
    const rc = W(0, 0.4);
    roofG.translate(rc.x, Y + H + 0.2, rc.z);
    add(roofG, 0x1f2a44);
    solid(h.x - 6, h.x + 6, h.z - 6, h.z + 6, Y + H + 0.05, Y + H + 0.5);
    // The floor inside: a coloured disc in the owner's accent.
    const floor = new THREE.Mesh(keep(new THREE.PlaneGeometry(w - 0.6, d - 0.6).rotateX(-Math.PI / 2)), kitMat(0x2a2f3a));
    floor.position.y = 0.07;
    hall.add(floor);
    // The door frame glows in the owner's colour.
    const frameMat = kitMat(def.accent, 0.9);
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(keep(new THREE.BoxGeometry(0.22, 3.4, 0.4)), frameMat);
      post.position.set((sx * door) / 2, 1.7, d / 2 + 0.02);
      hall.add(post);
    }
    const top = new THREE.Mesh(keep(new THREE.BoxGeometry(door + 0.22, 0.22, 0.4)), frameMat);
    top.position.set(0, 3.4, d / 2 + 0.02);
    hall.add(top);
    // The name over the door.
    const tex = keep(signTex(def.title, def.tagline.toUpperCase(), "#" + def.accent.toString(16).padStart(6, "0"), "#11131c", 1024, 256));
    const sm = keep(new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35, roughness: 0.6 }));
    const sign = new THREE.Mesh(keep(new THREE.PlaneGeometry(6.4, 1.6)), sm);
    sign.position.set(0, H - 0.75, d / 2 + 0.18);
    hall.add(sign);
    // The guestbook plinth by the door, inside.
    const gb = new THREE.Mesh(keep(new THREE.BoxGeometry(0.7, 1.0, 0.5)), kitMat(0xf4f1ea));
    gb.position.set(-3.4, 0.5, 3.6);
    hall.add(gb);
    const book = new THREE.Mesh(keep(new THREE.BoxGeometry(0.6, 0.06, 0.42)), kitMat(def.accent, 0.4));
    book.position.set(-3.4, 1.03, 3.6);
    hall.add(book);
    // The builder's own things.
    const k: PavilionKit = {
      THREE,
      box(bw, bh, bd, x, y, z, color, o) {
        const m = new THREE.Mesh(keep(new THREE.BoxGeometry(bw, bh, bd)), kitMat(color, o?.glow ?? 0));
        m.position.set(x, y, z);
        if (o?.yaw) m.rotation.y = o.yaw;
        hall.add(m);
        return m;
      },
      ball(r, x, y, z, color, o) {
        const m = new THREE.Mesh(keep(new THREE.SphereGeometry(r, 18, 12)), kitMat(color, o?.glow ?? 0));
        m.position.set(x, y, z);
        hall.add(m);
        return m;
      },
      cylinder(rt, rb, ch, x, y, z, color, o) {
        // A cone or cylinder's own material, so a fill can fade it alone.
        const m = new THREE.Mesh(keep(new THREE.CylinderGeometry(rt, rb, ch, 20)), keep(kitMat(color, o?.glow ?? 0).clone()));
        m.position.set(x, y + ch / 2, z);
        hall.add(m);
        return m;
      },
      label(text, x, y, z, o) {
        const lw = o?.w ?? 2;
        const lh = o?.h ?? 0.5;
        const t = keep(signTex(text, o?.sub ?? "", o?.color ?? "#11131c", o?.bg ?? "#f4f1ea", 1024, Math.round((1024 * lh) / lw)));
        const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(lw, lh)), keep(new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.2, roughness: 0.7 })));
        m.position.set(x, y, z);
        hall.add(m);
        return m;
      },
      add(o) {
        hall.add(o);
        return o;
      },
      tick(fn) {
        ticks.push(fn);
      },
      night: () => night,
    };
    try {
      def.fill(k);
    } catch (e) {
      // One builder's broken hall never takes the fair (or the city) down.
      console.warn(`[fair] pavilion ${def.id} failed to fill`, e);
    }
    // A strip of bulbs along the upswept roof edge.
    for (let b = 0; b <= 10; b++) {
      const p = W(-w / 2 - 0.6 + (b / 10) * (w + 1.2), d / 2 + 1.2);
      bulb(p.x, Y + H + 1.7, p.z, def.accent);
    }
  });
  {
    // A sign for the row itself, on a pylon in front of the middle halls.
    const a = (hallAt(2).theta + hallAt(3).theta) / 2;
    const p = polar(a, 30);
    steelParts.push(new THREE.CylinderGeometry(0.15, 0.2, 6, 8).translate(p.x, Y + 3, p.z));
    const t = keep(signTex("BUILDERS' ROW", "EVERY HALL BELONGS TO A BUILDER", "#fff6d8", "#1f2a44", 1024, 240));
    const m = keep(new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.25 }));
    const s = new THREE.Mesh(keep(new THREE.PlaneGeometry(5.2, 1.25)), m);
    s.position.set(p.x, Y + 6.4, p.z);
    s.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a));
    group.add(s);
  }

  // ---- The monorail ------------------------------------------------------------
  {
    const { pts } = RAIL_PATH;
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1];
      const [bx, bz] = pts[i];
      const len = Math.hypot(bx - ax, bz - az);
      const yaw = Math.atan2(bx - ax, bz - az);
      add(box(0.9, 1.1, len + 0.05, (ax + bx) / 2, RAIL.y - 0.75, (az + bz) / 2, yaw), 0xe9e2d4);
      add(box(0.5, 0.18, len + 0.05, (ax + bx) / 2, RAIL.y - 0.12, (az + bz) / 2, yaw), 0x8a8f99);
    }
    // Pylons every 15 m, a T on a tapered column.
    const L = RAIL_PATH.len;
    const n = Math.floor(L / 15);
    for (let i = 0; i < n; i++) {
      const s = (i / n) * L + 4;
      const p = railAt(s);
      add(new THREE.CylinderGeometry(0.4, 0.65, RAIL.y - 1.3 - Y, 10).translate(p.x, Y + (RAIL.y - 1.3 - Y) / 2, p.z), 0xf4f1ea);
      add(box(2.4, 0.5, 0.9, p.x, RAIL.y - 1.4, p.z, p.yaw + Math.PI / 2), 0xd1495b);
      solid(p.x - 0.65, p.x + 0.65, p.z - 0.65, p.z + 0.65, Y, RAIL.y - 1.3);
    }
    // The station: a platform beside the track, a canopy, a stair tower.
    const st = STATION;
    const tx = Math.sin(st.yaw);
    const tz = Math.cos(st.yaw);
    add(box(4.4, 0.5, 18, st.x, RAIL.y - 0.45, st.z, st.yaw), 0xe2d9c6);
    const half = 4.4 / 2;
    const ex = Math.abs(tz) * half + Math.abs(tx) * 9;
    const ez = Math.abs(tx) * half + Math.abs(tz) * 9;
    solid(st.x - ex, st.x + ex, st.z - ez, st.z + ez, RAIL.y - 0.7, RAIL.y - 0.2);
    for (const k of [-1, 1]) {
      const px = st.x + tx * k * 7.5;
      const pz = st.z + tz * k * 7.5;
      add(new THREE.CylinderGeometry(0.4, 0.5, RAIL.y - Y - 0.7, 8).translate(px, Y + (RAIL.y - Y - 0.7) / 2, pz), 0xf4f1ea);
      steelParts.push(new THREE.CylinderGeometry(0.08, 0.08, 3.6, 6).translate(px, RAIL.y + 1.6, pz));
    }
    const canopy = new THREE.BoxGeometry(6.4, 0.25, 19);
    const cp = canopy.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < cp.count; k++) if (Math.abs(cp.getZ(k)) > 8) cp.setY(k, cp.getY(k) + 0.8);
    canopy.computeVertexNormals();
    add(canopy.rotateY(st.yaw).translate(st.x, RAIL.y + 3.5, st.z), 0x1f6f8b);
    const kz = st.kiosk;
    add(box(3.2, RAIL.y - Y, 3.2, kz.x, Y + (RAIL.y - Y) / 2, kz.z, st.yaw), 0xf4f1ea);
    add(box(3.3, 0.6, 3.3, kz.x, Y + 3.0, kz.z, st.yaw), 0xd1495b);
    solid(kz.x - 1.7, kz.x + 1.7, kz.z - 1.7, kz.z + 1.7, Y, RAIL.y - 0.2);
    const t = keep(signTex("SKYLINE MONORAIL", "PRESS E FOR THE NEXT TRAIN", "#fff6d8", "#d1495b", 1024, 240));
    const m = keep(new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.25 }));
    const sp = new THREE.Mesh(keep(new THREE.PlaneGeometry(3.3, 0.8)), m);
    const ang = Math.atan2(FAIR.z - kz.z, FAIR.x - kz.x);
    sp.position.set(kz.x + Math.cos(ang) * 1.66, Y + 2.0, kz.z + Math.sin(ang) * 1.66);
    sp.rotation.y = Math.atan2(Math.cos(ang), Math.sin(ang));
    group.add(sp);
  }
  // The train: three cars, a white body, a red stripe, a glass band.
  const trainBody = keep(new THREE.MeshStandardMaterial({ color: 0xf7f5f0, roughness: 0.28, metalness: 0.35 }));
  const trainStripe = keep(new THREE.MeshStandardMaterial({ color: 0xd1495b, roughness: 0.4, emissive: 0xd1495b, emissiveIntensity: 0.1 }));
  const cars: THREE.Group[] = [];
  for (let k = 0; k < RAIL.cars; k++) {
    const car = new THREE.Group();
    const L = RAIL.carLen;
    const body = new THREE.Mesh(keep(new THREE.CapsuleGeometry(1.25, L - 2.5, 6, 16).rotateX(Math.PI / 2).scale(1, 0.95, 1)), trainBody);
    body.position.y = 1.15;
    body.castShadow = true;
    car.add(body);
    const stripe = new THREE.Mesh(keep(new THREE.BoxGeometry(2.56, 0.22, L - 1.2)), trainStripe);
    stripe.position.y = 0.7;
    car.add(stripe);
    const band = new THREE.Mesh(keep(new THREE.CylinderGeometry(1.27, 1.27, L - 2.2, 18, 1, true, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2)), glass);
    band.position.y = 1.4;
    band.scale.set(1, 0.7, 1);
    car.add(band);
    // A fin on the lead car's nose.
    if (k === 0) {
      const fin = new THREE.Mesh(keep(new THREE.BoxGeometry(0.12, 0.9, 1.6)), trainStripe);
      fin.position.set(0, 2.5, L / 2 - 1.6);
      car.add(fin);
    }
    group.add(car);
    cars.push(car);
  }

  // ---- Finish the static meshes ------------------------------------------------
  const staticMesh = new THREE.Mesh(merge(parts), painted);
  staticMesh.castShadow = true;
  staticMesh.receiveShadow = true;
  staticMesh.name = "fair-static";
  group.add(staticMesh);
  const steelMesh = new THREE.Mesh(merge(steelParts), steel);
  steelMesh.castShadow = true;
  group.add(steelMesh);
  const glassMesh = new THREE.Mesh(merge(glassParts), glass);
  group.add(glassMesh);
  const glowMesh = new THREE.Mesh(merge(glowParts), glowMat);
  group.add(glowMesh);
  const bulbGeo = new THREE.BufferGeometry();
  bulbGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(bulbs), 3));
  bulbGeo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(bulbCols), 3));
  bulbGeo.computeBoundingSphere();
  const bulbPts = new THREE.Points(bulbGeo, bulbMat);
  group.add(bulbPts);
  trash.push(bulbGeo);

  // ---- State -----------------------------------------------------------------------
  let skew = 0;
  let frozen: number | null = null;
  const t0 = performance.now() / 1000;
  const now = () => (frozen !== null ? frozen : Date.now() / 1000 + skew);
  let ride: { kind: FairRide; t0: number; period?: number; dir?: 1 | -1 } | null = null;
  let waiting = false;
  let near: FairUi["near"] = null;
  let insideFair = false;
  let nearTheatre = false;
  let awake = true;
  let lineIdx = 0;
  let lastShowIdx = -2;

  const placeTrain = (t: number) => {
    const s = trainS(t);
    for (let k = 0; k < cars.length; k++) {
      const p = railAt(carS(s, k));
      cars[k].position.set(p.x, RAIL.y, p.z);
      cars[k].rotation.y = p.yaw;
    }
    return s;
  };
  const seat = (t: number): FairRideState => {
    const s = trainS(t);
    const p = railAt(carS(s, 1) + 1.2);
    return { x: p.x, y: RAIL.y + 0.55, z: p.z, yaw: p.yaw, pose: "rest-bench", done: false };
  };
  const kioskDrop = () => {
    const k = STATION.kiosk;
    const ang = Math.atan2(FAIR.z - k.z, FAIR.x - k.x);
    return new THREE.Vector3(k.x + Math.cos(ang) * 3, Y + 0.3, k.z + Math.sin(ang) * 3);
  };
  const liftBase = () => new THREE.Vector3(SPIRE.x + 2.8, Y + 0.4, SPIRE.z);
  const liftTop = () => new THREE.Vector3(SPIRE.x + 3.4, SPIRE.deckY + 0.3, SPIRE.z);

  const findNear = (p: THREE.Vector3): FairUi["near"] => {
    if (!onFair(p.x, p.z) && Math.hypot(p.x - SPIRE.x, p.z - SPIRE.z) > 12) return null;
    // On the Spire's deck.
    if (p.y > SPIRE.deckY - 1 && Math.hypot(p.x - SPIRE.x, p.z - SPIRE.z) < SPIRE.deckR) return { id: "lift-down", name: "Saucer Spire", emoji: "🛸", verb: "Ride the lift down" };
    if (p.y > Y + 4) return null;
    const k = STATION.kiosk;
    if (Math.hypot(p.x - k.x, p.z - k.z) < 4.6) return { id: "monorail", name: "Skyline Monorail", emoji: "🚝", verb: waiting ? "Waiting for the train" : "Ride the monorail" };
    if (Math.hypot(p.x - (SPIRE.x + 2.8), p.z - SPIRE.z) < 3.2) return { id: "lift-up", name: "Saucer Spire", emoji: "🛸", verb: "Ride the lift to the deck" };
    for (const s of SPOTS) if (Math.hypot(p.x - s.x, p.z - s.z) < s.r) return { id: s.id, name: s.name, emoji: s.emoji, verb: s.verb };
    if (Math.hypot(p.x - BOOTH_KIOSK.x, p.z - BOOTH_KIOSK.z) < BOOTH_KIOSK.r + 3) return { id: "puppets", name: "The Felt Frontier", emoji: "🧦", verb: "When is the show?" };
    for (let i = 0; i < PAVILIONS.length; i++) {
      const l = toHall(i, p.x, p.z);
      if (Math.hypot(l.x + 3.4, l.z - 3.6) < 1.6) return { id: `hall:${i}`, name: PAVILIONS[i].owner ? `${PAVILIONS[i].owner}'s Pavilion` : "Open Pavilion", emoji: "📖", verb: "Read the guestbook" };
    }
    return null;
  };

  const board = (kind: FairRide) => {
    const t = now();
    if (kind === "monorail") {
      waiting = false;
      ride = { kind, t0: t };
      host.sound?.("ding");
      host.say("All aboard the Skyline Monorail! One loop of the Fair. E hops off.", "🚝");
    } else {
      ride = { kind, t0: t, dir: 1 };
      host.sound?.("whoosh");
    }
  };

  const step = (dt: number, player: THREE.Vector3 | null) => {
    const t = now();
    const el = performance.now() / 1000 - t0;
    // Orbitron and fountains.
    for (let i = 0; i < electrons.length; i++) {
      const e = electronAt(i, t);
      electrons[i].position.set(e.x, e.y, e.z);
      const a = electronHalo.g.attributes.position as THREE.BufferAttribute;
      a.setXYZ(i, e.x, e.y, e.z);
    }
    (electronHalo.g.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    orbitron.rotation.y = t * 0.05;
    placeJets(t);
    satellite.rotation.y = t * 0.4;
    // The robot arm makes sandwiches forever.
    const a1 = arm.children[0];
    a1.rotation.z = Math.sin(t * 1.3) * 0.7;
    (a1.children[0] as THREE.Object3D).rotation.z = Math.sin(t * 2.1 + 1) * 0.9;
    placeTrain(t);
    // The puppets.
    const sh = showAt(t);
    for (const id of Object.keys(puppets) as Puppet[]) {
      const pp = puppets[id];
      const want = sh.on && puppetUp(id, sh.t) ? 1 : 0;
      pp.up += (want - pp.up) * (1 - Math.exp(-dt * 4));
      const talking = sh.line?.who === id;
      const bob = talking ? Math.abs(Math.sin(el * 9)) * 0.18 : Math.sin(el * 1.7 + pp.baseX) * 0.05;
      pp.root.position.y = Y + THEATRE.stageY + 1.6 - 3.4 + pp.up * 3.1 + bob;
      pp.root.rotation.z = talking ? Math.sin(el * 5) * 0.08 : 0;
      if (id === "stamp") {
        // Stamp! On "HALT" and on "Approved".
        const s = sh.t;
        const hit = (s > 48 && s < 50) || (s > 78 && s < 80);
        pp.jaw.position.y = 1.4 + (hit ? -Math.abs(Math.sin(el * 10)) * 0.6 : 0.2);
        // Inspector Stamp shuffles in from the right.
        pp.root.position.x = pp.baseX + (1 - pp.up) * 2;
      } else {
        pp.jaw.position.y = (id === "buttons" ? 0.78 : id === "lunetta" ? 1.15 : 1.3) - (talking ? Math.abs(Math.sin(el * 14)) * 0.12 : 0);
      }
    }
    if (sh.on && sh.idx !== lastShowIdx && sh.idx >= 0 && nearTheatre) host.sound?.("chime");
    lastShowIdx = sh.idx;
    // A train that was waited for: board as the doors open.
    if (waiting && inStation(t) && player) {
      const k = STATION.kiosk;
      if (Math.hypot(player.x - k.x, player.z - k.z) < 14) board("monorail");
      else waiting = false;
    }
    for (const fn of ticks) {
      try {
        fn(el, dt);
      } catch {
        /* a pavilion's tick never stops the fair */
      }
    }
  };

  // ---- Spots ------------------------------------------------------------------------
  const spots: Record<FairSpawn, { pos: THREE.Vector3; yaw: number }> = (() => {
    const at = (x: number, z: number, faceX: number, faceZ: number) => ({ pos: new THREE.Vector3(x, Y + 0.4, z), yaw: Math.atan2(-(faceX - x), -(faceZ - z)) });
    const k = STATION.kiosk;
    const ang = Math.atan2(FAIR.z - k.z, FAIR.x - k.x);
    const h2 = hallAt(2);
    const hf = fromHall(2, 0, HALL.d / 2 + 7);
    return {
      fair: at(SPAWN.x, SPAWN.z, FAIR.x, FAIR.z),
      monorail: at(k.x + Math.cos(ang) * 3.5, k.z + Math.sin(ang) * 3.5, FAIR.x, FAIR.z),
      puppets: at(AUDIENCE.x, AUDIENCE.z - 4, THEATRE.x, THEATRE.z),
      spire: at(SPIRE.x + 6, SPIRE.z + 2, SPIRE.x, SPIRE.z),
      pavilions: at(hf.x, hf.z, h2.x, h2.z),
      orbitron: at(FAIR.x + ORBITRON.pool + 4, FAIR.z + 6, FAIR.x, FAIR.z),
    };
  })();

  step(0, null);

  const place = (id: string, name: string, x: number, z: number, words: string[]) => ({ id, name, at: new THREE.Vector3(x, Y + 0.4, z), words });

  return {
    group,
    boxes,
    snowMaterials: [painted, plazaMat],
    spawn: spots.fair.pos.clone(),
    spawnYaw: spots.fair.yaw,
    entrance: new THREE.Vector3(GATE.x, Y + 0.4, GATE.z),
    places: [
      place("vibe-64", "Vibe '64 (World's Fair)", SPAWN.x, SPAWN.z, ["vibe 64", "vibe '64", "worlds fair", "world's fair", "the fair", "fair", "1964", "fair of tomorrow", "expo", "the future", "retro future", "atomic age"]),
      place("vibe-64-monorail", "Skyline Monorail", spots.monorail.pos.x, spots.monorail.pos.z, ["monorail", "skyline monorail", "the monorail", "train ride"]),
      place("vibe-64-puppets", "The Felt Frontier (puppet show)", spots.puppets.pos.x, spots.puppets.pos.z, ["puppet show", "puppets", "felt frontier", "the felt frontier", "buttons", "lunetta", "fuzz", "inspector stamp"]),
      place("vibe-64-pavilions", "Builders' Row (pavilions)", spots.pavilions.pos.x, spots.pavilions.pos.z, ["builders row", "builders' row", "pavilion", "pavilions", "my pavilion", "kai's pavilion", "jack's pavilion"]),
      place("vibe-64-spire", "Saucer Spire", spots.spire.pos.x, spots.spire.pos.z, ["saucer spire", "observation tower", "observation deck", "flying saucer tower"]),
      place("vibe-64-orbitron", "The Orbitron", spots.orbitron.pos.x, spots.orbitron.pos.z, ["orbitron", "the orbitron", "atom", "giant atom", "atom statue"]),
    ],
    spot: (which) => ({ pos: spots[which].pos.clone(), yaw: spots[which].yaw }),
    act(p) {
      if (ride) {
        const d = this.hopOff();
        return !!d;
      }
      const n = findNear(p);
      if (!n) return false;
      const t = now();
      if (n.id === "monorail") {
        if (inStation(t)) board("monorail");
        else {
          waiting = !waiting;
          if (waiting) host.say(`Next train in ${Math.ceil(nextTrainIn(t))} s. Stay by the kiosk and you'll be aboard.`, "🚝");
        }
      } else if (n.id === "lift-up") board("lift");
      else if (n.id === "lift-down") {
        ride = { kind: "lift", t0: t, dir: -1 };
        host.sound?.("whoosh");
      } else if (n.id === "puppets") {
        const sh = showAt(t);
        host.say(sh.on ? "The show is on now! Find a bench." : `Next show in ${Math.ceil(sh.startsIn)} s. Buttons is fixing his antenna.`, "🧦");
      } else if (n.id.startsWith("hall:")) {
        const def = PAVILIONS[Number(n.id.slice(5))];
        host.say(def.lines[lineIdx++ % def.lines.length], "📖");
      } else {
        const s = SPOTS.find((x) => x.id === n.id);
        if (s) host.say(pickLine(s.lines, lineIdx++), s.emoji);
      }
      host.sound?.("chime");
      return true;
    },
    canAct(p) {
      return !!ride || !!findNear(p);
    },
    riding: () => ride?.kind ?? null,
    ride(dt) {
      void dt;
      if (!ride) return null;
      const t = now();
      if (ride.kind === "monorail") {
        // Done when the train is back in the station after a full lap.
        if (t - ride.t0 > 12 && inStation(t)) {
          ride = null;
          const d = kioskDrop();
          host.say("Thank you for riding the Skyline Monorail. Mind the gap, it is seven metres.", "🚝");
          return { x: d.x, y: d.y, z: d.z, yaw: 0, pose: null, done: true };
        }
        return seat(t);
      }
      // The lift: a glass pod up (or down) the column.
      const u = Math.min(1, (t - ride.t0) / SPIRE_LIFT.period);
      const e = u * u * (3 - 2 * u);
      const a = ride.dir === 1 ? liftBase() : liftTop();
      const b = ride.dir === 1 ? liftTop() : liftBase();
      const x = SPIRE.x + SPIRE.coreR + 0.6;
      const y = a.y + (b.y - a.y) * e;
      if (u >= 1) {
        ride = null;
        return { x: b.x, y: b.y, z: b.z, yaw: Math.PI / 2, pose: null, done: true };
      }
      return { x, y, z: SPIRE.z, yaw: Math.PI / 2, pose: null, done: false };
    },
    hopOff() {
      if (!ride) return null;
      const kind = ride.kind;
      const t = now();
      ride = null;
      if (kind === "lift") return liftBase();
      if (inStation(t)) return kioskDrop();
      // Off the train between stations: you step off onto the plaza below.
      const s = seat(t);
      return new THREE.Vector3(s.x, (opts.heightAt?.(s.x, s.z) ?? Y) + 0.3, s.z);
    },
    ui() {
      const t = now();
      let show: FairUi["show"] = null;
      let showIn: number | null = null;
      if (nearTheatre) {
        const sh = showAt(t);
        if (sh.on && sh.line) show = { who: PUPPETS[sh.line.who].name, line: sh.line.line };
        else if (!sh.on) showIn = Math.ceil(sh.startsIn);
      }
      return { night, onFair: insideFair, near, riding: ride?.kind ?? null, waiting: waiting ? Math.ceil(nextTrainIn(t)) : null, show, showIn };
    },
    update(dt, player, o) {
      const d = Math.hypot(player.x - FAIR.x, player.z - FAIR.z);
      const wake = d < FAIR_WAKE_R || !!ride;
      if (o.night !== night) {
        night = o.night;
        bulbMat.opacity = night ? 1 : 0.45;
        glowMat.emissiveIntensity = night ? 2.4 : 0.4;
        electronMat.emissiveIntensity = night ? 3 : 1.6;
        electronHalo.m.opacity = night ? 1 : 0.5;
        jetMat.emissiveIntensity = night ? 0.9 : 0.25;
        trainStripe.emissiveIntensity = night ? 0.8 : 0.1;
      }
      if (!wake) {
        if (awake) {
          awake = false;
          waiting = false;
          near = null;
          insideFair = false;
          nearTheatre = false;
        }
        // Asleep: only the train keeps its place, so it is right from afar.
        placeTrain(now());
        return;
      }
      awake = true;
      step(dt, player);
      insideFair = onFair(player.x, player.z);
      nearTheatre = Math.hypot(player.x - AUDIENCE.x, player.z - AUDIENCE.z) < 26 && player.y < Y + 12;
      near = ride ? null : findNear(player);
      if (waiting && !near) {
        const k = STATION.kiosk;
        if (Math.hypot(player.x - k.x, player.z - k.z) > 14) waiting = false;
      }
    },
    seek(seconds) {
      skew += seconds;
    },
    freeze(t) {
      frozen = t;
    },
    board,
    debug: () => {
      const t = now();
      return { clock: t, train: trainS(t), inStation: inStation(t), show: showAt(t), riding: ride?.kind ?? null, waiting, night };
    },
    dispose() {
      staticMesh.geometry.dispose();
      steelMesh.geometry.dispose();
      glassMesh.geometry.dispose();
      glowMesh.geometry.dispose();
      for (const t of trash) t.dispose();
      for (const h of halls) h.clear();
      group.removeFromParent();
    },
  };
}

export { FAIR } from "./layout";
