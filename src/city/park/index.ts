/**
 * Vibe Park: a theme park on its own island south-east of Vibe City, over a
 * boardwalk from the Wilds Bridge. Hypernova (a 54 m steel coaster with a
 * vertical loop, a zero-g roll, a camelback and a helix), Sky Drop (a 70 m
 * drop tower) and Star Swing (a swing ride), round a plaza with a fountain,
 * snack stands and balloons.
 *
 * `layout.ts` is every number and every ride's clock, `track.ts` the coaster's
 * maths, `coaster.ts` and `rides.ts` the steel, this file the island and the
 * riding. Every ride runs on the wall clock, so everybody sees the same train
 * and the same drop, and E at a ride's gate while it is loading puts you on.
 *
 * Budget: no real lights (bulbs are Points, lamps and neon are colour alone),
 * the island's dressing is a few merged meshes, trees are instanced.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { markLawn } from "@/city/lawns";
import { createParkAudio } from "./audio";
import { boxAt, buildHypernova, paint } from "./coaster";
import {
  DROP,
  DROP_T,
  DWELL,
  FOUNTAIN,
  GATE,
  GY,
  ISLE,
  PARK_AT,
  PATHS,
  PLAZA,
  STANDS,
  STATION,
  SWING,
  SWING_T,
  WALK,
  WALK_Z1,
  dropBoarding,
  dropFalling,
  onIsland,
  parkClock,
  swingState,
  toLocal,
} from "./layout";
import { buildDropTower, buildStarSwing } from "./rides";
import { lapClock } from "./track";

export type RideKind = "coaster" | "drop" | "swing";
export type ParkView = "pov" | "watch";

export interface ParkUi {
  near: RideKind | null;
  riding: RideKind | null;
  boarding: boolean;
  wait: number;
  view: ParkView;
}

export interface ParkRideState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  done: boolean;
}

export interface ParkHost {
  say(text: string, emoji: string): void;
  sound?(k: "chime"): void;
}

export interface Park {
  group: THREE.Group;
  boxes: WorldBox[];
  snowMaterials: THREE.Material[];
  /** The gate, looking into the park. */
  spawn: THREE.Vector3;
  spawnYaw: number;
  /** Where each ride's gate is, and which way to face it. */
  spots: Record<RideKind, { pos: THREE.Vector3; yaw: number }>;
  /** The boardwalk's start on the bridge. */
  entrance: THREE.Vector3;
  act(p: THREE.Vector3): boolean;
  canAct(p: THREE.Vector3): boolean;
  riding(): RideKind | null;
  ride(dt: number): ParkRideState | null;
  hopOff(force?: boolean): THREE.Vector3 | null;
  cameraShot(aspect: number): { eye: THREE.Vector3; look: THREE.Vector3; fov: number; up?: THREE.Vector3 } | null;
  toggleView(): void;
  ui(): ParkUi;
  update(dt: number, player: THREE.Vector3, o: { night: boolean; muted: boolean }): void;
  board(k: RideKind): void;
  /** What a rider adds to their position broadcast (`coaster:<seat>`, `drop`, `swing`). */
  rideTag(): string | null;
  /** Where a friend with that tag sits right now. */
  rideAt(tag: string): { x: number; y: number; z: number } | null;
  /** Friends' ride tags, so you get a free seat next to them and their seat's dummy steps aside. */
  setPeerRides(tags: string[]): void;
  /** For scripts: pin the park's clock so Hypernova is `tau` seconds into its lap (null lets it run). */
  freeze(tau: number | null, kind?: RideKind): void;
  debug(): Record<string, unknown>;
  dispose(): void;
}

const wall = () => parkClock.now();
const [OX, OZ] = PARK_AT;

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

/** The island's outline, local, counter-clockwise from the east, `per` points per corner. */
function outline(per: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const corners: Array<[number, number, number]> = [
    [ISLE.hx, ISLE.hz, 0],
    [-ISLE.hx, ISLE.hz, Math.PI / 2],
    [-ISLE.hx, -ISLE.hz, Math.PI],
    [ISLE.hx, -ISLE.hz, Math.PI * 1.5],
  ];
  for (const [cx, cz, a0] of corners) {
    for (let i = 0; i <= per; i++) {
      const a = a0 + (i / per) * (Math.PI / 2);
      out.push([cx + Math.cos(a) * ISLE.r, cz + Math.sin(a) * ISLE.r]);
    }
  }
  return out;
}

/** Distance from a point to a polyline segment. */
function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax;
  const dz = bz - az;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}
function pathDist(lx: number, lz: number) {
  let d = Math.hypot(lx - PLAZA.x, lz - PLAZA.z) - PLAZA.r;
  for (const p of PATHS) {
    for (let i = 0; i + 1 < p.pts.length; i++) d = Math.min(d, segDist(lx, lz, p.pts[i][0], p.pts[i][1], p.pts[i + 1][0], p.pts[i + 1][1]) - p.half);
  }
  return d;
}

export function buildPark(host: ParkHost, opts: { lowDetail?: boolean } = {}): Park {
  const low = !!opts.lowDetail;
  const group = new THREE.Group();
  group.name = "vibe-park";
  const boxes: WorldBox[] = [];
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);
  const solid = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number) =>
    boxes.push({ minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1), base: y0, height: y1 });

  const paintMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }));
  const glowMat = keep(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  const lampMat = keep(new THREE.MeshBasicMaterial({ color: 0xfff1c9, toneMapped: false }));
  const cliffMat = keep(new THREE.MeshStandardMaterial({ color: 0xa48d6c, roughness: 0.95 }));
  const deco: THREE.BufferGeometry[] = [];
  const glow: THREE.BufferGeometry[] = [];

  // ---- The lawn, painted with its paths ----------------------------------------
  const W = ISLE.hx + ISLE.r;
  const D = ISLE.hz + ISLE.r;
  const GW = low ? 512 : 1024;
  const GH = Math.round((GW * D) / W);
  const px = (x: number) => ((x + W) / (2 * W)) * GW;
  const pz = (z: number) => ((z + D) / (2 * D)) * GH;
  const ppm = GW / (2 * W);
  let lawnTex: THREE.CanvasTexture | null = null;
  if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = GW;
    c.height = GH;
    const x = c.getContext("2d");
    if (x) {
      const r = rng(31);
      x.fillStyle = "#5c9a43";
      x.fillRect(0, 0, GW, GH);
      for (let i = 0; i < 260; i++) {
        const cx = r() * GW;
        const cy = r() * GH;
        const rad = (14 + r() * 60) * (GW / 1024);
        const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad);
        const col = r() < 0.5 ? "82,146,58" : "118,170,72";
        g.addColorStop(0, `rgba(${col},0.5)`);
        g.addColorStop(1, `rgba(${col},0)`);
        x.fillStyle = g;
        x.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
      }
      // Paths: a warm pavement with a darker kerb.
      const stroke = (pts: Array<[number, number]>, half: number, col: string) => {
        x.strokeStyle = col;
        x.lineWidth = half * 2 * ppm;
        x.lineCap = "round";
        x.lineJoin = "round";
        x.beginPath();
        pts.forEach(([a, b], i) => (i ? x.lineTo(px(a), pz(b)) : x.moveTo(px(a), pz(b))));
        x.stroke();
      };
      const disc = (cx: number, cz: number, rad: number, col: string) => {
        x.fillStyle = col;
        x.beginPath();
        x.arc(px(cx), pz(cz), rad * ppm, 0, Math.PI * 2);
        x.fill();
      };
      for (const [col, extra] of [["#a99476", 0.5], ["#e3cfa6", 0]] as const) {
        for (const p of PATHS) stroke(p.pts, p.half + extra, col);
        disc(PLAZA.x, PLAZA.z, PLAZA.r + extra, col);
        disc(DROP.x, DROP.z, DROP.r + 5 + extra, col);
        disc(SWING.x, SWING.z, SWING.crownR + SWING.chain + 4 + extra, col);
        // The station's forecourt and the plaza's spokes to the swing.
        stroke([[-80, -12], [SWING.x, SWING.z]], 2.6 + extra, col);
        stroke([[PLAZA.x, PLAZA.z], [-58, 14], [-58, -15]], 2.2 + extra, col);
      }
      // Pavement pattern: a red-brick ring round the fountain and the drop tower.
      x.strokeStyle = "#c77d5a";
      x.lineWidth = 1.4 * ppm;
      x.beginPath();
      x.arc(px(PLAZA.x), pz(PLAZA.z), (PLAZA.r - 2) * ppm, 0, Math.PI * 2);
      x.stroke();
      x.beginPath();
      x.arc(px(DROP.x), pz(DROP.z), (DROP.r + 3.6) * ppm, 0, Math.PI * 2);
      x.stroke();
      // Confetti and popcorn on the busy bits.
      const conf = ["#ff3b5c", "#2fa7ff", "#ffd43b", "#3ddc84", "#fff6e8", "#b56bff"];
      for (let i = 0; i < 2600; i++) {
        const a = r() * Math.PI * 2;
        const rr = Math.sqrt(r()) * (PLAZA.r + 2);
        x.fillStyle = conf[i % conf.length];
        x.fillRect(px(PLAZA.x + Math.cos(a) * rr), pz(PLAZA.z + Math.sin(a) * rr), 1.4, 1.4);
      }
      for (let i = 0; i < GW * 8; i++) {
        x.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.05)";
        x.fillRect(r() * GW, r() * GH, 1, 1);
      }
    }
    lawnTex = keep(new THREE.CanvasTexture(c));
    lawnTex.colorSpace = THREE.SRGBColorSpace;
    lawnTex.anisotropy = 4;
  }
  const lawnMat = keep(new THREE.MeshStandardMaterial({ map: lawnTex ?? undefined, color: lawnTex ? 0xffffff : 0x5c9a43, roughness: 0.95 }));
  markLawn(lawnMat, { mapGrow: true });
  const ring = outline(low ? 8 : 16);
  {
    const shape = new THREE.Shape(ring.map(([a, b]) => new THREE.Vector2(a, -b)));
    const g = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uv[i * 2] = (pos.getX(i) + W) / (2 * W);
      uv[i * 2 + 1] = 1 - (pos.getZ(i) + D) / (2 * D);
    }
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.translate(OX, GY, OZ);
    const lawn = new THREE.Mesh(keep(g), lawnMat);
    lawn.receiveShadow = true;
    group.add(lawn);
    // A sandstone cliff and a skirt of beach down into the sea.
    const n = ring.length;
    const cp: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < n; i++) {
      const [a, b] = ring[i];
      const len = Math.hypot(a, b) || 1;
      const nx = a / len;
      const nz = b / len;
      const wob = Math.sin(i * 1.7) * 1.2 + Math.sin(i * 0.43) * 2;
      cp.push(OX + a, GY, OZ + b);
      cp.push(OX + a + nx * (2.5 + wob * 0.3), GY - 3.2, OZ + b + nz * (2.5 + wob * 0.3));
      cp.push(OX + a + nx * (11 + wob), -9, OZ + b + nz * (11 + wob));
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      for (let k = 0; k < 2; k++) {
        const a0 = i * 3 + k;
        const b0 = j * 3 + k;
        idx.push(a0, a0 + 1, b0, b0, a0 + 1, b0 + 1);
      }
    }
    const cg = new THREE.BufferGeometry();
    cg.setAttribute("position", new THREE.Float32BufferAttribute(cp, 3));
    cg.setIndex(idx);
    cg.computeVertexNormals();
    const cliff = new THREE.Mesh(keep(cg), cliffMat);
    cliff.material.side = THREE.DoubleSide;
    group.add(cliff);
    // Collision: the lawn in 2 m strips.
    for (let z = -D; z < D; z += 2) {
      const mid = z < 0 && z + 2 > 0 ? 0 : Math.min(Math.abs(z), Math.abs(z + 2));
      const over = Math.max(0, mid - ISLE.hz);
      if (over >= ISLE.r) continue;
      const hw = ISLE.hx + Math.sqrt(ISLE.r * ISLE.r - over * over);
      solid(OX - hw, OX + hw, OZ + z, OZ + z + 2, -4, GY);
    }
  }

  // ---- The boardwalk from the bridge --------------------------------------------
  {
    const x0 = WALK.x - WALK.half;
    const x1 = WALK.x + WALK.half;
    const z0 = WALK.z0;
    const z1 = WALK_Z1;
    deco.push(boxAt(x1 - x0, 0.35, z1 - z0, WALK.x, GY - 0.175, (z0 + z1) / 2, 0xb08d63));
    solid(x0, x1, z0, z1, GY - 1.2, GY);
    for (let z = z0 + 0.6; z < z1; z += 1.1) deco.push(boxAt(x1 - x0 + 0.02, 0.02, 0.08, WALK.x, GY + 0.005, z, 0x8a6a46));
    for (const s of [-1, 1]) {
      const rx = WALK.x + s * (WALK.half - 0.1);
      deco.push(boxAt(0.12, 0.1, z1 - z0 - 1, rx, GY + 1.05, (z0 + z1) / 2 + 0.5, 0xf6f1e7));
      for (let z = z0 + 1.2; z < z1; z += 2.4) deco.push(boxAt(0.1, 1.05, 0.1, rx, GY + 0.52, z, 0xf6f1e7));
      solid(rx - 0.1, rx + 0.1, z0 + 1, z1 - 1.5, GY, GY + 1.1);
      for (let z = z0 + 4; z < z1; z += 10) {
        deco.push(boxAt(0.12, 3.6, 0.12, rx + s * 0.25, GY + 1.8, z, 0x2b2f3a));
        glow.push(paint(new THREE.SphereGeometry(0.28, 8, 6).translate(rx + s * 0.25, GY + 3.75, z), 0xfff1c9));
      }
      for (let z = z0 + 5; z < z1; z += 8) deco.push(paint(new THREE.CylinderGeometry(0.22, 0.26, GY + 9, 6).translate(rx, (GY - 9) / 2 - 0.4, z), 0x5a4430));
    }
  }

  // ---- The gate ----------------------------------------------------------------
  const gx = OX + GATE.x;
  const gz = OZ + GATE.z;
  {
    for (const s of [-1, 1]) {
      const x = gx + s * 5;
      deco.push(boxAt(1.8, 10, 1.8, x, GY + 5, gz, 0x6b2bd6));
      deco.push(boxAt(2.2, 0.6, 2.2, x, GY + 10.3, gz, 0xffd23f));
      deco.push(paint(new THREE.ConeGeometry(1.2, 2.4, 4).rotateY(Math.PI / 4).translate(x, GY + 11.8, gz), 0xff2fb4));
      deco.push(boxAt(0.06, 3, 0.06, x, GY + 14, gz, 0xdddddd));
      deco.push(boxAt(0.05, 0.9, 1.4, x, GY + 15, gz + 0.7, s < 0 ? 0x7df9ff : 0xff4fd8));
      solid(x - 0.9, x + 0.9, gz - 0.9, gz + 0.9, GY, GY + 10.6);
      // Turnstiles.
      deco.push(boxAt(0.5, 1.1, 0.5, gx + s * 2.2, GY + 0.55, gz, 0xc9ced8));
    }
    deco.push(boxAt(12, 1.6, 1.2, gx, GY + 8.6, gz, 0x1d1830));
  }
  const signTex = (() => {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 160;
    const x = c.getContext("2d");
    if (!x) return null;
    x.fillStyle = "#1d1830";
    x.fillRect(0, 0, 1024, 160);
    x.shadowColor = "#ff4fd8";
    x.shadowBlur = 24;
    x.fillStyle = "#fff2fb";
    x.font = "italic 900 118px sans-serif";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText("VIBE PARK", 512, 84);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  if (signTex) keep(signTex);
  const signMat = keep(new THREE.MeshBasicMaterial({ map: signTex ?? undefined, color: signTex ? 0xffffff : 0xff4fd8, toneMapped: false }));
  const signGeo = keep(new THREE.PlaneGeometry(11.6, 1.8));
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(signGeo, signMat);
    m.position.set(gx, GY + 8.6, gz + s * 0.62);
    m.rotation.y = s < 0 ? Math.PI : 0;
    group.add(m);
  }

  // ---- Stands, the fountain, balloons, benches, lamps and trees --------------------
  const standTex = (() => {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 64 * STANDS.length;
    const x = c.getContext("2d");
    if (!x) return null;
    STANDS.forEach((s, i) => {
      x.fillStyle = "#" + s.c.toString(16).padStart(6, "0");
      x.fillRect(0, i * 64, 512, 64);
      x.fillStyle = "#ffffff";
      x.font = "900 40px sans-serif";
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.fillText(s.name, 256, i * 64 + 34);
    });
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  if (standTex) keep(standTex);
  const standSignMat = keep(new THREE.MeshBasicMaterial({ map: standTex ?? undefined, toneMapped: false }));
  const standSigns: THREE.BufferGeometry[] = [];
  STANDS.forEach((s, i) => {
    const sx = OX + s.x;
    const sz = OZ + s.z;
    const m = new THREE.Matrix4().makeTranslation(sx, GY, sz).multiply(new THREE.Matrix4().makeRotationY(s.yaw));
    const put = (g: THREE.BufferGeometry, hex: number) => deco.push(paint(g.applyMatrix4(m), hex));
    put(new THREE.BoxGeometry(3.2, 2.2, 2.4).translate(0, 1.1, 0), 0xfaf6ee);
    put(new THREE.BoxGeometry(3.4, 0.12, 0.7).translate(0, 1.15, -1.45), 0xd9c39a);
    // A striped awning.
    for (let k = 0; k < 6; k++) put(new THREE.BoxGeometry(0.58, 0.08, 1.4).rotateX(-0.35).translate(-1.45 + k * 0.58, 2.55, -1.3), k % 2 ? s.c : s.c2);
    put(new THREE.BoxGeometry(3.4, 0.25, 2.6).translate(0, 2.33, 0), s.c);
    const sg = new THREE.PlaneGeometry(3.0, 0.45);
    const uv = sg.attributes.uv as THREE.BufferAttribute;
    for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - (i + 1 - uv.getY(k)) / STANDS.length);
    sg.translate(0, 2.85, -1.32).applyMatrix4(m);
    standSigns.push(sg);
    const r = 2;
    solid(sx - r, sx + r, sz - r, sz + r, GY, GY + 2.6);
  });
  const standSignMesh = standSigns.length ? new THREE.Mesh(mergeGeometries(standSigns, false)!, standSignMat) : null;
  for (const g of standSigns) g.dispose();
  if (standSignMesh) group.add(standSignMesh);

  // The fountain.
  const fx = OX + FOUNTAIN.x;
  const fz = OZ + FOUNTAIN.z;
  deco.push(paint(new THREE.CylinderGeometry(FOUNTAIN.r + 0.4, FOUNTAIN.r + 0.6, 0.7, low ? 20 : 36).translate(fx, GY + 0.35, fz), 0xe8e2d6));
  deco.push(paint(new THREE.CylinderGeometry(0.5, 0.8, 2.4, 12).translate(fx, GY + 1.2, fz), 0xe8e2d6));
  deco.push(paint(new THREE.CylinderGeometry(1.6, 1.2, 0.3, 18).translate(fx, GY + 2.4, fz), 0xe8e2d6));
  solid(fx - FOUNTAIN.r, fx + FOUNTAIN.r, fz - FOUNTAIN.r, fz + FOUNTAIN.r, GY, GY + 0.7);
  const waterMat = keep(new THREE.MeshBasicMaterial({ color: 0x6fd6ff, transparent: true, opacity: 0.75 }));
  const water = new THREE.Mesh(keep(new THREE.CircleGeometry(FOUNTAIN.r + 0.1, 28).rotateX(-Math.PI / 2)), waterMat);
  water.position.set(fx, GY + 0.6, fz);
  group.add(water);
  const JETS = low ? 60 : 140;
  const jetPos = new Float32Array(JETS * 3);
  const jetGeo = keep(new THREE.BufferGeometry());
  jetGeo.setAttribute("position", new THREE.BufferAttribute(jetPos, 3));
  const jetMat = keep(new THREE.PointsMaterial({ color: 0xdff6ff, size: 0.22, transparent: true, opacity: 0.85, depthWrite: false }));
  const jets = new THREE.Points(jetGeo, jetMat);
  jets.frustumCulled = false;
  group.add(jets);

  // Balloons.
  {
    const r = rng(3);
    const bx = OX - 63;
    const bz = OZ + 6;
    deco.push(boxAt(0.5, 1.6, 0.4, bx, GY + 0.8, bz, 0x3a86ff));
    deco.push(paint(new THREE.SphereGeometry(0.22, 8, 6).translate(bx, GY + 1.8, bz), 0xe0ac69));
    const cols = [0xff006e, 0xffbe0b, 0x3a86ff, 0x8338ec, 0x06d6a0, 0xfb5607];
    for (let k = 0; k < 9; k++) {
      const a = r() * Math.PI * 2;
      const rr = 0.3 + r() * 0.8;
      const hx = bx + 0.4 + Math.cos(a) * rr;
      const hz = bz + Math.sin(a) * rr;
      const hy = GY + 3.6 + r() * 1.4;
      deco.push(paint(new THREE.SphereGeometry(0.38, 10, 8).scale(1, 1.18, 1).translate(hx, hy, hz), cols[k % cols.length]));
      const d = new THREE.Vector3(hx - bx - 0.3, hy - GY - 1.6, hz - bz);
      const L = d.length();
      const g = new THREE.CylinderGeometry(0.01, 0.01, L, 3);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
      deco.push(paint(g.translate((hx + bx + 0.3) / 2, (hy + GY + 1.6) / 2, (hz + bz) / 2), 0xffffff));
    }
  }

  // Benches round the plaza, facing the fountain.
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.3;
    const bx = fx + Math.cos(a) * (PLAZA.r - 1.2);
    const bz = fz + Math.sin(a) * (PLAZA.r - 1.2);
    const m = new THREE.Matrix4().makeTranslation(bx, GY, bz).multiply(new THREE.Matrix4().makeRotationY(-a + Math.PI / 2));
    deco.push(paint(new THREE.BoxGeometry(2, 0.12, 0.55).translate(0, 0.5, 0).applyMatrix4(m), 0x9b6a3c));
    deco.push(paint(new THREE.BoxGeometry(2, 0.5, 0.1).translate(0, 0.85, 0.3).applyMatrix4(m), 0x9b6a3c));
    deco.push(paint(new THREE.BoxGeometry(2.1, 0.45, 0.5).translate(0, 0.22, 0).applyMatrix4(m), 0x2b2f3a));
  }

  // Lamps along every path.
  for (const p of PATHS) {
    for (let i = 0; i + 1 < p.pts.length; i++) {
      const [ax, az] = p.pts[i];
      const [bx, bz] = p.pts[i + 1];
      const L = Math.hypot(bx - ax, bz - az);
      const nx = -(bz - az) / L;
      const nz = (bx - ax) / L;
      for (let d = 4; d < L; d += 13) {
        const lx = ax + ((bx - ax) * d) / L + nx * (p.half + 0.8);
        const lz = az + ((bz - az) * d) / L + nz * (p.half + 0.8);
        if (!onIsland(lx, lz, 1)) continue;
        deco.push(boxAt(0.14, 3.8, 0.14, OX + lx, GY + 1.9, OZ + lz, 0x23262f));
        glow.push(paint(new THREE.SphereGeometry(0.3, 8, 6).translate(OX + lx, GY + 3.95, OZ + lz), 0xfff1c9));
      }
    }
  }

  // ---- The rides -------------------------------------------------------------------
  const coaster = buildHypernova({ low });
  group.add(coaster.group);
  boxes.push(...coaster.boxes);
  const drop = buildDropTower({ low });
  group.add(drop.group);
  boxes.push(...drop.boxes);
  const swing = buildStarSwing({ low });
  group.add(swing.group);
  boxes.push(...swing.boxes);

  // Trees, kept off paths, rides and the low parts of the track.
  {
    const tr = coaster.track;
    const low2: Array<[number, number]> = [];
    for (let i = 0; i < tr.n; i += 6) {
      if (tr.heart[i * 3 + 1] - GY < 14) low2.push(toLocal(tr.heart[i * 3], tr.heart[i * 3 + 2]));
    }
    const r = rng(17);
    const spots: Array<[number, number, number]> = [];
    for (let tries = 0; tries < 900 && spots.length < (low ? 34 : 60); tries++) {
      const lx = (r() * 2 - 1) * (W - 6);
      const lz = (r() * 2 - 1) * (D - 6);
      if (!onIsland(lx, lz, 4)) continue;
      if (pathDist(lx, lz) < 3.5) continue;
      if (Math.hypot(lx - DROP.x, lz - DROP.z) < DROP.r + 8) continue;
      if (Math.hypot(lx - SWING.x, lz - SWING.z) < SWING.crownR + SWING.chain + 5) continue;
      if (lz < -50 && lx > -30 && lx < 20) continue;
      if (Math.hypot(lx - GATE.x, lz - GATE.z) < 9) continue;
      if (STANDS.some((s) => Math.hypot(lx - s.x, lz - s.z) < 5)) continue;
      if (low2.some(([a, b]) => Math.hypot(lx - a, lz - b) < 5)) continue;
      if (spots.some(([a, b]) => Math.hypot(lx - a, lz - b) < 6)) continue;
      spots.push([lx, lz, 0.8 + r() * 0.6]);
    }
    const trunk = paint(new THREE.CylinderGeometry(0.18, 0.26, 2.2, 6).translate(0, 1.1, 0), 0x6b4a2f);
    const crownA = paint(new THREE.IcosahedronGeometry(1.7, 0).translate(0, 3.2, 0), 0x3f8f3a);
    const crownB = paint(new THREE.IcosahedronGeometry(1.25, 0).translate(0.4, 4.2, 0.2), 0x52a545);
    const treeGeo = keep(mergeGeometries([trunk, crownA, crownB], false)!);
    for (const g of [trunk, crownA, crownB]) g.dispose();
    const trees = new THREE.InstancedMesh(treeGeo, paintMat, Math.max(1, spots.length));
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    spots.forEach(([lx, lz, s], i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), lx * 13.1);
      m.compose(new THREE.Vector3(OX + lx, GY, OZ + lz), q, new THREE.Vector3(s, s, s));
      trees.setMatrixAt(i, m);
      solid(OX + lx - 0.3, OX + lx + 0.3, OZ + lz - 0.3, OZ + lz + 0.3, GY, GY + 2.4);
    });
    trees.count = spots.length;
    trees.castShadow = true;
    group.add(trees);
  }

  const decoMesh = new THREE.Mesh(mergeGeometries(deco, false)!, paintMat);
  decoMesh.castShadow = true;
  decoMesh.receiveShadow = true;
  group.add(decoMesh);
  const glowGeo = mergeGeometries(glow, false)!;
  const glowMesh = new THREE.Mesh(glowGeo, lampMat);
  group.add(glowMesh);
  for (const g of [...deco, ...glow]) g.dispose();
  void glowMat;

  // ---- Riding -------------------------------------------------------------------------
  const audio = createParkAudio();
  let riding: { kind: RideKind; end: number; said: boolean } | null = null;
  let view: ParkView = "pov";
  let ui: ParkUi = { near: null, riding: null, boarding: false, wait: 0, view };
  let night = 0;
  let awake = false;
  let lastHead = 0;
  const seatOut = { eye: new THREE.Vector3(), fwd: new THREE.Vector3(), up: new THREE.Vector3(), hip: new THREE.Vector3() };
  const boardPt = new THREE.Vector3(OX + STATION.board.x, GY, OZ + STATION.board.z);
  const dropPt = new THREE.Vector3(OX + DROP.x, GY, OZ + DROP.z);
  const swingPt = new THREE.Vector3(OX + SWING.x, GY, OZ + SWING.z);

  const nearRide = (p: THREE.Vector3): RideKind | null => {
    if (Math.abs(p.y - GY) > 3) return null;
    if (Math.hypot(p.x - boardPt.x, p.z - boardPt.z) < STATION.reach) return "coaster";
    if (Math.hypot(p.x - dropPt.x, p.z - dropPt.z) < DROP.reach) return "drop";
    if (Math.hypot(p.x - swingPt.x, p.z - swingPt.z) < SWING.reach) return "swing";
    return null;
  };
  const cycleOf = (k: RideKind) => {
    const t = wall();
    if (k === "coaster") return lapClock(coaster.track, t).lap;
    if (k === "drop") return Math.floor(t / DROP_T.cycle);
    return Math.floor(t / SWING_T.cycle);
  };
  const status = (k: RideKind) => {
    const t = wall();
    if (k === "coaster") {
      const tau = coaster.tau();
      const boarding = tau < DWELL - 1;
      return { boarding, wait: boarding ? 0 : Math.ceil(coaster.track.lapTime - tau) };
    }
    if (k === "drop") {
      const c = ((t % DROP_T.cycle) + DROP_T.cycle) % DROP_T.cycle;
      const boarding = dropBoarding(t);
      return { boarding, wait: boarding ? 0 : Math.ceil(DROP_T.cycle - c) };
    }
    const c = ((t % SWING_T.cycle) + SWING_T.cycle) % SWING_T.cycle;
    const boarding = swingState(t).boarding;
    return { boarding, wait: boarding ? 0 : Math.ceil(SWING_T.cycle - c) };
  };
  const NAMES: Record<RideKind, string> = { coaster: "Hypernova", drop: "Sky Drop", swing: "Star Swing" };
  const EMOJI: Record<RideKind, string> = { coaster: "🎢", drop: "🗼", swing: "🎠" };

  const exitPoint = (k: RideKind) => {
    if (k === "coaster") return new THREE.Vector3(OX + STATION.board.x + 3, GY + 0.95, OZ + STATION.platZ0 + 1.6);
    if (k === "drop") {
      const s = drop.seat(0);
      const a = Math.atan2(s.z - dropPt.z, s.x - dropPt.x);
      return new THREE.Vector3(dropPt.x + Math.cos(a) * (DROP.r + 3.4), GY + 0.6, dropPt.z + Math.sin(a) * (DROP.r + 3.4));
    }
    return new THREE.Vector3(swingPt.x + SWING.crownR + SWING.chain + 2.5, GY + 0.4, swingPt.z);
  };

  // Friends on the coaster sit in the front car with you (Kai, Dec 20: "what if
  // you actually sit next to someone"). Seats 0 and 1 are the front row.
  let slot = 0;
  let peerTags: string[] = [];
  const takenSlots = () => {
    const t = new Set<number>();
    for (const tag of peerTags) if (tag.startsWith("coaster:")) t.add(Number(tag.slice(8)));
    return t;
  };
  const doBoard = (k: RideKind) => {
    const s = status(k);
    if (!s.boarding) {
      host.say(`${NAMES[k]}: next ride in ${s.wait} s`, EMOJI[k]);
      return;
    }
    riding = { kind: k, end: cycleOf(k) + 1, said: false };
    host.sound?.("chime");
    if (k === "coaster") {
      const taken = takenSlots();
      slot = [0, 1, 2, 3].find((i) => !taken.has(i)) ?? 0;
    }
    const friend = k === "coaster" && slot > 0 && takenSlots().size > 0;
    host.say(k === "coaster" ? (friend ? "Sat next to your friend. Hands up for the drop!" : "Front row! Hands up for the drop.") : k === "drop" ? "Strapped in. Enjoy the view on the way up." : "Hold the chain, here we go.", EMOJI[k]);
  };

  const hipFromSeat = (y: number) => y - 0.05;

  const api: Park = {
    group,
    boxes,
    snowMaterials: [lawnMat, paintMat],
    spawn: new THREE.Vector3(gx, GY + 0.5, gz + 4),
    spawnYaw: Math.PI * 0.82,
    spots: {
      coaster: { pos: new THREE.Vector3(boardPt.x + 2, GY + 1.4, boardPt.z - 0.2), yaw: Math.PI },
      drop: { pos: new THREE.Vector3(dropPt.x + 4.3, GY + 0.6, dropPt.z - 4.3), yaw: Math.atan2(4.3, -4.3) },
      swing: { pos: new THREE.Vector3(swingPt.x - 9.6, GY + 0.5, swingPt.z - 2), yaw: Math.atan2(9.6, 2) },
    },
    entrance: new THREE.Vector3(WALK.x, 3.2, WALK.z0 - 3),
    act(p) {
      if (riding) return !!api.hopOff();
      const k = nearRide(p);
      if (!k) return false;
      doBoard(k);
      return true;
    },
    canAct: (p) => !!riding || !!nearRide(p),
    riding: () => riding?.kind ?? null,
    ride() {
      if (!riding) return null;
      const k = riding.kind;
      if (cycleOf(k) >= riding.end) {
        riding = null;
        coaster.showSeatDummy(true);
        audio.ride(0, false, 0);
        host.say(k === "coaster" ? "What a ride! Go again?" : `${NAMES[k]}: that's the ride!`, EMOJI[k]);
        const d = exitPoint(k);
        return { x: d.x, y: d.y, z: d.z, yaw: k === "coaster" ? Math.PI : 0, done: true };
      }
      if (k === "coaster") {
        coaster.seat(lastHead, seatOut, slot);
        const f = seatOut.fwd;
        if (!riding.said && coaster.tau() > coaster.track.tau[coaster.track.iCrest] - 1.2) {
          riding.said = true;
          host.say("Here it comes...", "😱");
        }
        const yaw = Math.hypot(f.x, f.z) > 0.3 ? Math.atan2(-f.x, -f.z) : ui.view === "pov" ? 0 : 0;
        return { x: seatOut.hip.x, y: hipFromSeat(seatOut.hip.y) - 0.55, z: seatOut.hip.z, yaw, done: false };
      }
      if (k === "drop") {
        const s = drop.seat(0);
        return { x: s.x, y: s.y, z: s.z, yaw: s.yaw, done: false };
      }
      const s = swing.seat(0);
      return { x: s.x, y: s.y, z: s.z, yaw: s.yaw, done: false };
    },
    hopOff(force) {
      if (!riding) return null;
      const k = riding.kind;
      if (!force && !status(k).boarding) {
        host.say("Stay seated until the ride stops.", EMOJI[k]);
        return null;
      }
      riding = null;
      coaster.showSeatDummy(true);
      audio.ride(0, false, 0);
      return exitPoint(k);
    },
    cameraShot(aspect) {
      if (!riding || riding.kind !== "coaster") return null;
      coaster.seat(lastHead, seatOut, slot);
      if (view === "pov") {
        const fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(100) / 2) / Math.max(0.4, aspect))), 72, 100);
        // A little rattle that grows with speed, on top of the track's own
        // motion (Kai: "the camera should be shaking a little bit"). Smooth
        // noise, a few centimetres, so it reads as the train and not as lag.
        const sp = Math.min(1, coaster.speed(lastHead) / 30);
        const t = performance.now() / 1000;
        const amp = 0.012 + 0.05 * sp * sp;
        const shake = new THREE.Vector3(
          Math.sin(t * 23.1) * 0.6 + Math.sin(t * 37.7 + 1.3) * 0.4,
          Math.sin(t * 29.3 + 0.7) * 0.6 + Math.sin(t * 41.9 + 2.1) * 0.4,
          0,
        ).multiplyScalar(amp);
        return {
          eye: seatOut.eye.clone().add(shake),
          look: seatOut.eye.clone().addScaledVector(seatOut.fwd, 12).addScaledVector(seatOut.up, -1.2),
          up: seatOut.up.clone(),
          fov,
        };
      }
      // Watch: a chase camera trailing the train, upright.
      const tr = coaster.track;
      const behind = lastHead - (4 * 2.9 + 10) / tr.ds;
      const n = tr.n;
      const i = Math.floor(((behind % n) + n) % n);
      const eye = new THREE.Vector3(tr.heart[i * 3], tr.heart[i * 3 + 1] + 5.5, tr.heart[i * 3 + 2]);
      const look = seatOut.hip.clone();
      return { eye, look, fov: 62 };
    },
    rideTag() {
      if (!riding) return null;
      return riding.kind === "coaster" ? `coaster:${slot}` : riding.kind;
    },
    rideAt(tag) {
      if (tag.startsWith("coaster:")) {
        const n = Number(tag.slice(8));
        if (!(n >= 0 && n < 4)) return null;
        const o = { eye: new THREE.Vector3(), fwd: new THREE.Vector3(), up: new THREE.Vector3(), hip: new THREE.Vector3() };
        coaster.seat(lastHead, o, n);
        return { x: o.hip.x, y: hipFromSeat(o.hip.y) - 0.55, z: o.hip.z };
      }
      if (tag === "drop") return drop.seat(1);
      if (tag === "swing") return swing.seat(1);
      return null;
    },
    setPeerRides(tags) {
      peerTags = tags;
    },
    toggleView() {
      view = view === "pov" ? "watch" : "pov";
      ui = { ...ui, view };
    },
    ui: () => ui,
    update(dt, player, o) {
      const d = Math.hypot(player.x - OX, player.z - OZ);
      // The coaster is seen from the city, so it runs out to the horizon fog.
      const wake = d < 900 || !!riding;
      night += ((o.night ? 1 : 0) - night) * Math.min(1, dt * 0.8);
      if (!wake) {
        if (awake) {
          awake = false;
          ui = { near: null, riding: null, boarding: false, wait: 0, view };
          audio.ride(0, false, 0);
        }
        return;
      }
      awake = true;
      lastHead = coaster.place();
      if (d < 500 || riding) {
        drop.update();
        swing.update();
      }
      coaster.setNight(night);
      drop.setNight(night);
      swing.setNight(night);
      lampMat.color.setRGB(0.75 + 0.25 * night, 0.72 + 0.22 * night, 0.62 + 0.18 * night);
      // The fountain's jets.
      if (d < 220) {
        const t = wall();
        for (let k = 0; k < JETS; k++) {
          const ph = ((t * 0.55 + k / JETS) % 1 + 1) % 1;
          const a = (k * 2.39996) % (Math.PI * 2);
          const out = ph * 3.2;
          jetPos[k * 3] = fx + Math.cos(a) * (0.4 + out);
          jetPos[k * 3 + 1] = GY + 2.6 + ph * 3.4 - ph * ph * 5.6;
          jetPos[k * 3 + 2] = fz + Math.sin(a) * (0.4 + out);
        }
        jetGeo.attributes.position.needsUpdate = true;
      }
      // Sound while riding.
      audio.setMuted(o.muted);
      if (riding?.kind === "coaster") {
        const tr = coaster.track;
        const n = tr.n;
        const i = Math.floor(((lastHead % n) + n) % n);
        audio.ride(coaster.speed(lastHead), !!(tr.kind[i] & 1) && coaster.tau() > DWELL, 1);
      } else if (riding?.kind === "drop") {
        const f = dropFalling(wall());
        const was = drop.height();
        void was;
        audio.ride(f >= 0 ? Math.min(32, 9.8 * f) : 2, false, 1);
        if (f >= 0 && f < dt * 1.5) audio.clunk();
      } else if (riding?.kind === "swing") {
        audio.ride(swing.spin() * 12, false, 0.6);
      } else audio.ride(0, false, 0);
      // Seat dummies: yours steps aside in the front-seat view, a friend's
      // whenever they are in it.
      {
        const taken = takenSlots();
        for (let i = 0; i < 4; i++) {
          const mine = riding?.kind === "coaster" && i === slot;
          coaster.showSeatDummy(mine ? view !== "pov" : !taken.has(i), i);
        }
      }

      const near = riding ? null : nearRide(player);
      const k = riding?.kind ?? near;
      const s = k ? status(k) : { boarding: false, wait: 0 };
      const next: ParkUi = { near, riding: riding?.kind ?? null, boarding: s.boarding, wait: s.wait, view };
      if (next.near !== ui.near || next.riding !== ui.riding || next.boarding !== ui.boarding || next.wait !== ui.wait || next.view !== ui.view) ui = next;
    },
    board(k) {
      doBoard(k);
    },
    freeze(tau, kind = "coaster") {
      if (tau === null) {
        parkClock.frozen = null;
        return;
      }
      const now = Date.now() / 1000;
      const C = kind === "coaster" ? coaster.track.lapTime : kind === "drop" ? DROP_T.cycle : SWING_T.cycle;
      parkClock.frozen = Math.floor((parkClock.frozen ?? now) / C) * C + tau;
    },
    debug() {
      const tr = coaster.track;
      return { tau: coaster.tau(), lapTime: tr.lapTime, length: tr.length, crest: tr.hMax - GY, head: lastHead, riding: riding?.kind ?? null, view, drop: drop.height(), swing: swing.spin() };
    },
    dispose() {
      audio.dispose();
      coaster.dispose();
      drop.dispose();
      swing.dispose();
      decoMesh.geometry.dispose();
      glowGeo.dispose();
      standSignMesh?.geometry.dispose();
      for (const t of trash) t.dispose();
      group.removeFromParent();
    },
  };
  return api;
}
