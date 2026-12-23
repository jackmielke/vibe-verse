/**
 * Burj Vibe: a stepped glass needle on block (4, 2), the tallest thing in the
 * Vibe Verse at 242 m, with a fountain lake on block (5, 2). Ride the glass
 * Sky Elevator up the notch between two wings to the Sky Deck (158 m), walk
 * the ring, then step off the jump board: freefall, pull, and fly a canopy
 * down to the target in the lake. The lake puts on a fountain show every ten
 * minutes on the wall clock (or when you ask at the rim), and at night the
 * tower's glass plays a light show with it.
 *
 * Everything numeric is in `layout.ts` (pure, tested). No real lights: the
 * windows, the ring, the beacon and the jets are emissive or additive.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { WorldBox } from "@/components/city/cardboardIsland";
import {
  BOARD,
  BODY_TOP,
  BURJ,
  CAPSULE_DIR,
  CAPSULE_R,
  DECK,
  FLOOR_H,
  JETS,
  JUMP,
  LAKE,
  PANEL_W,
  RIDE,
  SHOW_LEN,
  SPIRE_TOP,
  TARGET,
  TIERS,
  WING_DIRS,
  capsuleAt,
  floorAt,
  jetHeight,
  judgeLanding,
  outline,
  rideHeight,
  scheduledShow,
  startJump,
  stepJump,
  type Jumper,
  type Landing,
} from "./layout";
import { createBurjAudio } from "./audio";

export type BurjSpawn = "burj" | "skydeck" | "lake";

export interface BurjHooks {
  earn(n: number, why: string): void;
  toast(title: string, description?: string): void;
  /** The city's floor under (x, z), looking down from y. */
  floorAt(x: number, z: number, y: number): number;
  /** Is (x, z) at height y inside something solid? */
  blocked(x: number, z: number, y: number): boolean;
}

export type BurjNear = "ride-up" | "ride-down" | "jump" | "show";

export interface BurjUi {
  near: BurjNear | null;
  riding: null | { up: boolean; floor: number; height: number; u: number };
  jump: null | {
    phase: Jumper["phase"];
    alt: number;
    speed: number;
    /** Metres to the target, and its bearing relative to your heading (radians, + is to your right). */
    dist: number;
    bearing: number;
    canPull: boolean;
    brake: boolean;
    stalled: boolean;
  };
  /** Seconds into a fountain show, or null. */
  show: number | null;
  paidToday: number;
}

export interface Burj {
  group: THREE.Group;
  boxes: WorldBox[];
  spawn(which: BurjSpawn): { pos: THREE.Vector3; yaw: number };
  /** E: start whatever is near. True if it did something. */
  act(p: THREE.Vector3): boolean;
  canAct(p: THREE.Vector3): boolean;
  /**
   * Every frame. Clamps you to the deck's rail (mutating `player`), and
   * returns where to put you while the elevator or the jump has you.
   */
  update(dt: number, player: THREE.Vector3, o: { night: boolean; muted: boolean }): THREE.Vector3 | null;
  /** In the elevator or on the jump. */
  busy(): boolean;
  airborne(): boolean;
  heading(): number;
  /** `first`: your own eyes, in the capsule (null, City has you there) and on the jump. */
  cameraShot(aspect: number, first?: boolean): { eye: THREE.Vector3; look: THREE.Vector3; fov: number; hideBody?: boolean } | null;
  steer(s: number): void;
  brake(on: boolean): void;
  pull(): void;
  ui(): BurjUi;
  /** Scripts: start a show now (local), jump from the board, or step the jump without frames. */
  startShow(): void;
  jumpNow(): void;
  sim(seconds: number, steer?: number, brake?: number): unknown;
  /** Scripts: hold the clock for a photo (seconds into a show, or null). */
  freezeShow(t: number | null): void;
  debug(): Record<string, unknown>;
  dispose(): void;
}

const LS_KEY = "city.burj";
const today = () => new Date().toISOString().slice(0, 10);

function loadPaid(): number {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) || "null") as { day?: string; paid?: number } | null;
    return raw && raw.day === today() ? Math.max(0, raw.paid ?? 0) : 0;
  } catch {
    return 0;
  }
}
function savePaid(paid: number) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify({ day: today(), paid }));
  } catch {
    // private mode
  }
}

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

/** The glass: 8 panels by 8 floors per tile, fins between panels, a spandrel band per floor. */
function glassTextures(lowDetail: boolean) {
  const S = lowDetail ? 256 : 512;
  const cell = S / 8;
  const map = document.createElement("canvas");
  map.width = map.height = S;
  const g = map.getContext("2d")!;
  const emi = document.createElement("canvas");
  emi.width = emi.height = S;
  const e = emi.getContext("2d")!;
  e.fillStyle = "#000";
  e.fillRect(0, 0, S, S);
  const r = rng(77);
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const x = col * cell;
      const y = row * cell;
      // Sky in the glass: lighter toward the top of each pane, a little variation pane to pane.
      const v = 0.88 + r() * 0.12;
      const grad = g.createLinearGradient(x, y, x + cell * 0.4, y + cell);
      grad.addColorStop(0, `rgb(${Math.round(196 * v)},${Math.round(214 * v)},${Math.round(232 * v)})`);
      grad.addColorStop(1, `rgb(${Math.round(120 * v)},${Math.round(146 * v)},${Math.round(176 * v)})`);
      g.fillStyle = grad;
      g.fillRect(x, y, cell, cell);
      // Spandrel: the slab edge, a brushed steel band at the bottom of each floor.
      g.fillStyle = "#8d98a3";
      g.fillRect(x, y + cell * 0.84, cell, cell * 0.16);
      g.fillStyle = "rgba(255,255,255,0.25)";
      g.fillRect(x, y + cell * 0.84, cell, 1);
      // Lit windows at night: warm, some cool, most dark.
      const lit = r();
      if (lit < 0.38) {
        const warm = r() < 0.78;
        e.fillStyle = warm ? `rgba(255,${Math.round(196 + r() * 40)},${Math.round(130 + r() * 50)},${0.55 + r() * 0.45})` : `rgba(170,210,255,${0.5 + r() * 0.4})`;
        e.fillRect(x + 2, y + 2, cell - 4, cell * 0.82 - 2);
      }
    }
  }
  // Fins: a bright vertical line at every panel joint.
  for (let col = 0; col <= 8; col++) {
    const x = col * cell;
    g.fillStyle = "#dfe6ec";
    g.fillRect(x - 1.5, 0, 3, S);
    g.fillStyle = "rgba(60,70,84,0.55)";
    g.fillRect(x + 1.5, 0, 1.5, S);
  }
  const mk = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: mk(map, true), emissive: mk(emi, true) };
}

/** A tier's walls: one quad per outline edge, u along the perimeter, v up. */
function tierWalls(pts: Array<[number, number]>, y0: number, y1: number) {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const n = pts.length;
  const edgeN: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[(i + 1) % n];
    let nx = bz - az;
    let nz = -(bx - ax);
    const l = Math.hypot(nx, nz) || 1;
    nx /= l;
    nz /= l;
    const mx = (ax + bx) / 2;
    const mz = (az + bz) / 2;
    if (nx * mx + nz * mz < 0) {
      nx = -nx;
      nz = -nz;
    }
    edgeN.push([nx, nz]);
  }
  const smooth = (i: number, j: number): [number, number] => {
    const [ax, az] = edgeN[i];
    const [bx, bz] = edgeN[j];
    if (ax * bx + az * bz < Math.cos(0.7)) return [ax, az];
    const x = ax + bx;
    const z = az + bz;
    const l = Math.hypot(x, z) || 1;
    return [x / l, z / l];
  };
  const U = PANEL_W * 8;
  const V = FLOOR_H * 8;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[(i + 1) % n];
    const len = Math.hypot(bx - ax, bz - az);
    const na = smooth(i, (i + n - 1) % n);
    const nb = smooth(i, (i + 1) % n);
    const base = pos.length / 3;
    pos.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az);
    nor.push(na[0], 0, na[1], nb[0], 0, nb[1], nb[0], 0, nb[1], na[0], 0, na[1]);
    uv.push(s / U, y0 / V, (s + len) / U, y0 / V, (s + len) / U, y1 / V, s / U, y1 / V);
    // Winding: front face toward the edge's outward normal. The triangle
    // (a0, b0, b1) faces (-ez, 0, ex) for an edge (ex, ez) going a to b.
    const ex = bx - ax;
    const ez = bz - az;
    const out = -ez * edgeN[i][0] + ex * edgeN[i][1] > 0;
    if (out) idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    else idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    s += len;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

/** A flat plan (the tier's outline) at height y, facing up. */
function planCap(pts: Array<[number, number]>, y: number, down = false, hole?: Array<[number, number]>) {
  const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
  // Only the setback shows: the next tier's plan is cut out, or a camera that
  // slips inside the glass sees a steel lid instead of the city.
  if (hole) shape.holes.push(new THREE.Path(hole.map(([x, z]) => new THREE.Vector2(x, -z))));
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  if (down) geo.rotateX(Math.PI);
  geo.translate(0, y, 0);
  // ShapeGeometry's uv is in metres; that is fine for plain materials.
  return geo;
}

function textSign(lines: Array<{ text: string; font: string; color: string; y: number }>, w: number, h: number, bg: string | null) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  if (bg) {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
  }
  g.textAlign = "center";
  g.textBaseline = "middle";
  for (const l of lines) {
    g.font = l.font;
    g.fillStyle = l.color;
    g.fillText(l.text, w / 2, l.y);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function bullseyeTexture() {
  const S = 256;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  const rings = ["#f5f1e6", "#d94848", "#f5f1e6", "#d94848", "#f5f1e6", "#f2c14e"];
  for (let i = 0; i < rings.length; i++) {
    g.fillStyle = rings[i];
    g.beginPath();
    g.arc(S / 2, S / 2, (S / 2) * (1 - i / rings.length), 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function canopyTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const g = c.getContext("2d")!;
  const cols = ["#f2c14e", "#1aa6a0", "#f5f1e6", "#1aa6a0", "#f2c14e", "#e2563f", "#f2c14e", "#1aa6a0", "#f5f1e6"];
  const w = 256 / cols.length;
  cols.forEach((col, i) => {
    g.fillStyle = col;
    g.fillRect(i * w, 0, w + 1, 64);
    g.fillStyle = "rgba(0,0,0,0.18)";
    g.fillRect(i * w, 0, 1.5, 64);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildBurj(hooks: BurjHooks, opts: { lowDetail?: boolean } = {}): Burj {
  const low = !!opts.lowDetail;
  const group = new THREE.Group();
  group.name = "burj";
  const boxes: WorldBox[] = [];
  const disposables: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(x: T) => {
    disposables.push(x);
    return x;
  };
  const OX = BURJ.x;
  const OZ = BURJ.z;
  const solid = (minX: number, maxX: number, minZ: number, maxZ: number, base: number, height: number) => {
    boxes.push({ minX: Math.min(minX, maxX), maxX: Math.max(minX, maxX), minZ: Math.min(minZ, maxZ), maxZ: Math.max(minZ, maxZ), base, height });
  };

  // ---- Materials ----------------------------------------------------------
  const tex = glassTextures(low);
  keep(tex.map);
  keep(tex.emissive);
  const ledUniforms = { uTime: { value: 0 }, uShow: { value: 0 }, uMode: { value: 0 } };
  const glass = keep(
    new THREE.MeshStandardMaterial({
      map: tex.map,
      emissiveMap: tex.emissive,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0,
      metalness: 0.45,
      roughness: 0.22,
      color: 0xe8eef4,
    }),
  );
  // The light show: a pattern in world space added to the emissive, driven by
  // uniforms only, so turning it on never recompiles anything.
  glass.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, ledUniforms);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vBurjW;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvBurjW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vBurjW;
uniform float uTime;
uniform float uShow;
uniform float uMode;
vec3 burjHue(float h) {
  vec3 k = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  return k * k * (3.0 - 2.0 * k);
}`,
      )
      .replace(
        "vec3 totalEmissiveRadiance = emissive;",
        `vec3 totalEmissiveRadiance = emissive;
{
  vec2 rel = vBurjW.xz - vec2(${OX.toFixed(1)}, ${OZ.toFixed(1)});
  float ang = atan(rel.y, rel.x) / 6.2831853;
  float y = vBurjW.y;
  vec3 led = vec3(0.0);
  if (uMode < 0.5) {
    // Rainbow bands rising.
    float b = fract(y / 36.0 - uTime * 0.22);
    led = burjHue(fract(y / 160.0 + uTime * 0.05)) * smoothstep(0.0, 0.25, b) * smoothstep(0.75, 0.45, b);
  } else if (uMode < 1.5) {
    // A spiral climbing the wings.
    float s = fract(ang * 3.0 + y / 50.0 - uTime * 0.35);
    led = mix(vec3(1.0, 0.78, 0.35), vec3(0.2, 0.85, 1.0), step(0.5, s)) * smoothstep(0.5, 0.3, abs(s - 0.5) * 2.0 - 0.2);
  } else {
    // Sparkle: the whole tower twinkles gold, brighter toward the top.
    float n = fract(sin(dot(floor(vec2(ang * 120.0, y / 1.8)), vec2(12.9898, 78.233)) + floor(uTime * 6.0)) * 43758.5453);
    led = vec3(1.0, 0.85, 0.5) * step(0.82, n) * (0.4 + y / 260.0);
  }
  totalEmissiveRadiance += led * uShow * 1.6;
}`,
      );
  };
  const steel = keep(new THREE.MeshStandardMaterial({ color: 0xc9d0d6, metalness: 0.7, roughness: 0.32 }));
  const darkSteel = keep(new THREE.MeshStandardMaterial({ color: 0x5d6670, metalness: 0.6, roughness: 0.45 }));
  const stone = keep(new THREE.MeshStandardMaterial({ color: 0xd9d2c3, roughness: 0.85 }));
  const paving = keep(new THREE.MeshStandardMaterial({ color: 0xbfb7a8, roughness: 0.9 }));
  const deckTex = (() => {
    // Stone tiles with a brass inlay ring every few metres.
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const g = c.getContext("2d")!;
    g.fillStyle = "#cfd3d6";
    g.fillRect(0, 0, 256, 256);
    const r = rng(9);
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        const v = 200 + Math.round(r() * 22);
        g.fillStyle = `rgb(${v},${v + 3},${v + 6})`;
        g.fillRect(x * 32 + 1, y * 32 + 1, 30, 30);
      }
    const t = keep(new THREE.CanvasTexture(c));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(6, 6);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const deckFloor = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, map: deckTex, metalness: 0.15, roughness: 0.6 }));
  const railGlass = keep(new THREE.MeshStandardMaterial({ color: 0xbfe2ff, transparent: true, opacity: 0.28, metalness: 0.2, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false }));
  const glow = keep(new THREE.MeshStandardMaterial({ color: 0x9fe8ff, emissive: new THREE.Color(0x66d8ff), emissiveIntensity: 0.2 }));

  // ---- The tower ----------------------------------------------------------
  const wallGeos: THREE.BufferGeometry[] = [];
  const capGeos: THREE.BufferGeometry[] = [];
  const finGeos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < TIERS.length; i++) {
    const t = TIERS[i];
    const pts = outline(t.wings, t.w, low ? 6 : 10);
    wallGeos.push(tierWalls(pts, t.y0, t.y1));
    const next = TIERS[i + 1];
    capGeos.push(planCap(pts, t.y1, false, next ? outline(next.wings, next.w - 0.02, low ? 6 : 10) : undefined));
    // A stainless fin down the nose of every wing.
    for (let k = 0; k < 3; k++) {
      const [dx, dz] = WING_DIRS[k];
      const fin = new THREE.BoxGeometry(0.34, t.y1 - t.y0, 0.9);
      fin.rotateY(Math.atan2(dx, dz));
      fin.translate(dx * (t.wings[k] + 0.2), (t.y0 + t.y1) / 2, dz * (t.wings[k] + 0.2));
      finGeos.push(fin);
    }
    // A steel band at every setback.
    const band = tierWalls(outline(t.wings, t.w + 0.08, low ? 6 : 10), t.y1 - 0.5, t.y1 + 0.05);
    finGeos.push(band);
  }
  const towerMesh = new THREE.Mesh(keep(mergeGeometries(wallGeos)!), glass);
  towerMesh.position.set(OX, 0, OZ);
  towerMesh.castShadow = true;
  towerMesh.userData.alwaysDraw = true;
  group.add(towerMesh);
  const capMesh = new THREE.Mesh(keep(mergeGeometries(capGeos)!), steel);
  capMesh.position.set(OX, 0, OZ);
  group.add(capMesh);
  const finMesh = new THREE.Mesh(keep(mergeGeometries(finGeos)!), steel);
  finMesh.position.set(OX, 0, OZ);
  finMesh.castShadow = true;
  group.add(finMesh);
  wallGeos.forEach((g) => g.dispose());
  capGeos.forEach((g) => g.dispose());
  finGeos.forEach((g) => g.dispose());

  // The crown: a cluster of shafts stepping into the spire.
  {
    const parts: THREE.BufferGeometry[] = [];
    const stack: Array<[number, number, number, number]> = [
      [BODY_TOP, BODY_TOP + 8, 2.7, 2.4],
      [BODY_TOP + 8, BODY_TOP + 15, 2.0, 1.75],
      [BODY_TOP + 15, BODY_TOP + 21, 1.4, 1.2],
      [BODY_TOP + 21, BODY_TOP + 27, 0.95, 0.8],
      [BODY_TOP + 27, SPIRE_TOP, 0.6, 0.06],
    ];
    for (const [y0, y1, r0, r1] of stack) {
      const c = new THREE.CylinderGeometry(r1, r0, y1 - y0, low ? 10 : 18, 1);
      c.translate(0, (y0 + y1) / 2, 0);
      parts.push(c);
      const ring = new THREE.TorusGeometry(r0 + 0.08, 0.1, 4, low ? 12 : 20);
      ring.rotateX(Math.PI / 2);
      ring.translate(0, y0 + 0.1, 0);
      parts.push(ring);
    }
    // Three slim pinnacles round the crown, one over each wing.
    for (let k = 0; k < 3; k++) {
      const [dx, dz] = WING_DIRS[k];
      const p = new THREE.CylinderGeometry(0.08, 0.32, 14, 6);
      p.translate(dx * 3.2, BODY_TOP + 7, dz * 3.2);
      parts.push(p);
    }
    const crown = new THREE.Mesh(keep(mergeGeometries(parts)!), steel);
    crown.position.set(OX, 0, OZ);
    crown.castShadow = true;
    group.add(crown);
    parts.forEach((g) => g.dispose());
  }
  // The beacon on the tip: a red halo that blinks at night.
  const haloTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.25, "rgba(255,255,255,0.6)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return keep(new THREE.CanvasTexture(c));
  })();
  const beaconMat = keep(new THREE.SpriteMaterial({ map: haloTex, color: 0xff3344, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  const beacon = new THREE.Sprite(beaconMat);
  beacon.position.set(OX, SPIRE_TOP + 0.6, OZ);
  beacon.scale.setScalar(7);
  group.add(beacon);

  // Collision: per three tiers, the wings as boxes along their axes (a little
  // inside the glass, so you meet the window rather than air in front of it).
  for (let i = 0; i < TIERS.length; i += 3) {
    const top = TIERS[Math.min(TIERS.length - 1, i + 2)];
    const y0 = TIERS[i].y0;
    const y1 = top.y1;
    const w = top.w * 0.86;
    solid(OX - w, OX + w, OZ - w, OZ + w, y0, y1);
    for (let k = 0; k < 3; k++) {
      const [dx, dz] = WING_DIRS[k];
      const L = top.wings[k] - 0.5;
      // The south wing lines up with the axes; the other two are boxed in short
      // pieces, each piece's box shrunk a little since a box round a slanted
      // slab is bigger than the slab.
      const n = Math.abs(dx) < 0.01 ? 1 : 4;
      const shrink = n === 1 ? 1 : 0.8;
      const hl = L / (2 * n);
      for (let j = 0; j < n; j++) {
        const cx = OX + dx * hl * (2 * j + 1);
        const cz = OZ + dz * hl * (2 * j + 1);
        const ex = (Math.abs(dx) * hl + Math.abs(dz) * w) * shrink;
        const ez = (Math.abs(dz) * hl + Math.abs(dx) * w) * shrink;
        solid(cx - ex, cx + ex, cz - ez, cz + ez, y0, y1);
      }
    }
  }
  solid(OX - 2.4, OX + 2.4, OZ - 2.4, OZ + 2.4, BODY_TOP, BODY_TOP + 15);

  // ---- The plaza and the lobby -------------------------------------------
  {
    const parts: THREE.BufferGeometry[] = [];
    const disc = new THREE.CylinderGeometry(15.5, 15.8, 0.12, low ? 24 : 48);
    disc.translate(0, 0.06, 0);
    parts.push(disc);
    // A podium ring of planters round the base.
    // (Not in the notch the Sky Elevator climbs, k = 0.)
    for (let k = 1; k < 3; k++) {
      const a = Math.atan2(WING_DIRS[k][0], WING_DIRS[k][1]) + Math.PI / 3;
      const p = new THREE.BoxGeometry(5.2, 0.7, 1.6);
      p.rotateY(a);
      p.translate(Math.sin(a) * 11, 0.35, Math.cos(a) * 11);
      parts.push(p);
    }
    const plaza = new THREE.Mesh(keep(mergeGeometries(parts)!), paving);
    plaza.position.set(OX, 0, OZ);
    plaza.receiveShadow = true;
    group.add(plaza);
    parts.forEach((g) => g.dispose());
    // The lobby canopy at the south wing's nose: a curved steel brow over glass doors.
    const lobby = new THREE.Group();
    lobby.position.set(OX, 0, OZ + TIERS[0].wings[0] - 0.4);
    const brow = new THREE.Mesh(keep(new THREE.CylinderGeometry(5.4, 5.4, 0.35, 24, 1, false, -0.9, 1.8)), steel);
    brow.position.set(0, 5.2, -3.6);
    lobby.add(brow);
    const doors = new THREE.Mesh(keep(new THREE.PlaneGeometry(4.2, 3.4)), keep(new THREE.MeshStandardMaterial({ color: 0x2a3644, metalness: 0.6, roughness: 0.15, emissive: new THREE.Color(0xffd9a0), emissiveIntensity: 0.15 })));
    doors.position.set(0, 1.7, 0.6);
    lobby.add(doors);
    const sign = new THREE.Mesh(
      keep(new THREE.PlaneGeometry(4.6, 0.7)),
      keep(
        new THREE.MeshBasicMaterial({
          map: keep(textSign([{ text: "BURJ VIBE", font: "600 54px Georgia, serif", color: "#f4e6c2", y: 40 }], 512, 80, null)),
          transparent: true,
        }),
      ),
    );
    sign.position.set(0, 4.5, 1.1);
    lobby.add(sign);
    group.add(lobby);
    for (const k of [1, 2]) {
      const p = WING_DIRS[k];
      const a = Math.atan2(p[0], p[1]) + Math.PI / 3;
      const px = OX + Math.sin(a) * 11;
      const pz = OZ + Math.cos(a) * 11;
      solid(px - 2.2, px + 2.2, pz - 2.2, pz + 2.2, 0, 0.7);
    }
  }

  // ---- The Sky Elevator ---------------------------------------------------
  // A rail up the notch, and a glass capsule that rides it.
  {
    const parts: THREE.BufferGeometry[] = [];
    const steps = 24;
    for (let i = 0; i < steps; i++) {
      const y0 = (DECK.y * i) / steps;
      const y1 = (DECK.y * (i + 1)) / steps;
      const [ax, az] = capsuleAt(y0);
      const [bx, bz] = capsuleAt(y1);
      for (const side of [-1, 1]) {
        const px = -CAPSULE_DIR[1] * side * 0.9;
        const pz = CAPSULE_DIR[0] * side * 0.9;
        const a = new THREE.Vector3(ax - CAPSULE_DIR[0] * (CAPSULE_R + 0.1) + px, y0, az - CAPSULE_DIR[1] * (CAPSULE_R + 0.1) + pz);
        const b = new THREE.Vector3(bx - CAPSULE_DIR[0] * (CAPSULE_R + 0.1) + px, y1, bz - CAPSULE_DIR[1] * (CAPSULE_R + 0.1) + pz);
        const len = a.distanceTo(b);
        const rail = new THREE.BoxGeometry(0.16, len, 0.22);
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
        rail.applyQuaternion(q);
        const m = a.clone().add(b).multiplyScalar(0.5);
        rail.translate(m.x, m.y, m.z);
        parts.push(rail);
      }
    }
    const rails = new THREE.Mesh(keep(mergeGeometries(parts)!), darkSteel);
    rails.position.set(OX, 0, OZ);
    group.add(rails);
    parts.forEach((g) => g.dispose());
  }
  const capsule = new THREE.Group();
  {
    const shell = new THREE.Mesh(keep(new THREE.CylinderGeometry(CAPSULE_R, CAPSULE_R, 2.9, low ? 14 : 24, 1, true)), railGlass);
    shell.position.y = 1.55;
    capsule.add(shell);
    const floor = new THREE.Mesh(keep(new THREE.CylinderGeometry(CAPSULE_R + 0.12, CAPSULE_R + 0.05, 0.22, low ? 14 : 24)), steel);
    floor.position.y = 0.0;
    capsule.add(floor);
    const roof = new THREE.Mesh(keep(new THREE.SphereGeometry(CAPSULE_R + 0.12, low ? 14 : 24, 6, 0, Math.PI * 2, 0, Math.PI / 2)), steel);
    roof.scale.y = 0.35;
    roof.position.y = 3.0;
    capsule.add(roof);
    const ringG = new THREE.Mesh(keep(new THREE.TorusGeometry(CAPSULE_R + 0.06, 0.06, 4, low ? 14 : 24)), glow);
    ringG.rotation.x = Math.PI / 2;
    ringG.position.y = 0.14;
    capsule.add(ringG);
  }
  group.add(capsule);
  let capY = 0;
  const placeCapsule = (y: number) => {
    capY = y;
    const [cx, cz] = capsuleAt(y);
    capsule.position.set(OX + cx, y, OZ + cz);
  };
  placeCapsule(0);
  const capsuleWorld = (y: number, out: THREE.Vector3) => {
    const [cx, cz] = capsuleAt(y);
    return out.set(OX + cx, y + 0.12, OZ + cz);
  };
  const exitAt = (top: boolean, out: THREE.Vector3) => {
    const y = top ? DECK.y : 0;
    const [cx, cz] = capsuleAt(y);
    const r = CAPSULE_R + 1.6;
    return out.set(OX + cx + CAPSULE_DIR[0] * r, y + 0.05, OZ + cz + CAPSULE_DIR[1] * r);
  };

  // ---- The Sky Deck -------------------------------------------------------
  {
    const seg = low ? 32 : 64;
    const floorG = new THREE.RingGeometry(DECK.rIn, DECK.rOut, seg, 1);
    floorG.rotateX(-Math.PI / 2);
    floorG.translate(0, DECK.y, 0);
    const under = new THREE.RingGeometry(DECK.rIn, DECK.rOut, seg, 1);
    under.rotateX(Math.PI / 2);
    under.translate(0, DECK.y - 0.45, 0);
    const edge = new THREE.CylinderGeometry(DECK.rOut, DECK.rOut, 0.45, seg, 1, true);
    edge.translate(0, DECK.y - 0.225, 0);
    const deckMesh = new THREE.Mesh(keep(mergeGeometries([floorG, under])!), deckFloor);
    deckMesh.position.set(OX, 0, OZ);
    deckMesh.receiveShadow = true;
    group.add(deckMesh);
    const edgeMesh = new THREE.Mesh(keep(edge), glow);
    edgeMesh.position.set(OX, 0, OZ);
    group.add(edgeMesh);
    floorG.dispose();
    under.dispose();
    // The glass rail, open at the jump board.
    const gap = Math.asin(BOARD.hw / DECK.rail) + 0.02;
    const railG = new THREE.CylinderGeometry(DECK.rail, DECK.rail, 1.15, seg, 1, true, Math.PI / 2 + gap, Math.PI * 2 - 2 * gap);
    railG.translate(0, DECK.y + 0.58, 0);
    const rail = new THREE.Mesh(keep(railG), railGlass);
    rail.position.set(OX, 0, OZ);
    group.add(rail);
    const topG = new THREE.TorusGeometry(DECK.rail, 0.05, 4, seg, Math.PI * 2 - 2 * gap);
    topG.rotateX(Math.PI / 2);
    // Torus arcs start at +x and run toward -z once flat (x, -y): turn it so the gap faces +x.
    topG.rotateY(-gap);
    topG.translate(0, DECK.y + 1.15, 0);
    const top = new THREE.Mesh(keep(topG), steel);
    top.position.set(OX, 0, OZ);
    group.add(top);
    // The jump board: a steel plank due east, chevrons on its nose.
    const board = new THREE.Mesh(keep(new THREE.BoxGeometry(BOARD.x1 - BOARD.x0, 0.24, BOARD.hw * 2)), darkSteel);
    board.position.set(OX + (BOARD.x0 + BOARD.x1) / 2, DECK.y - 0.12, OZ);
    group.add(board);
    const stripeMat = keep(new THREE.MeshStandardMaterial({ color: 0xf2c14e, emissive: new THREE.Color(0xf2c14e), emissiveIntensity: 0.35 }));
    const nose = new THREE.Mesh(keep(new THREE.BoxGeometry(0.5, 0.26, BOARD.hw * 2 + 0.02)), stripeMat);
    nose.position.set(OX + BOARD.x1 - 0.25, DECK.y - 0.11, OZ);
    group.add(nose);
    for (const side of [-1, 1]) {
      const r = new THREE.Mesh(keep(new THREE.BoxGeometry(BOARD.x1 - BOARD.x0 - 0.6, 0.06, 0.06)), steel);
      r.position.set(OX + (BOARD.x0 + BOARD.x1) / 2 - 0.3, DECK.y + 1.0, OZ + side * (BOARD.hw - 0.03));
      group.add(r);
      for (let i = 0; i < 3; i++) {
        const post = new THREE.Mesh(keep(new THREE.BoxGeometry(0.06, 1.0, 0.06)), steel);
        post.position.set(OX + BOARD.x0 + 0.4 + i * ((BOARD.x1 - BOARD.x0 - 1.2) / 2), DECK.y + 0.5, OZ + side * (BOARD.hw - 0.03));
        group.add(post);
      }
    }
    // A sign at the board: just the height.
    const deckSign = new THREE.Mesh(
      keep(new THREE.PlaneGeometry(1.6, 0.5)),
      keep(new THREE.MeshBasicMaterial({ map: keep(textSign([{ text: "SKY DECK · 158 m", font: "600 30px system-ui, sans-serif", color: "#f2c14e", y: 32 }], 320, 64, "rgba(10,16,24,0.85)")), transparent: true })),
    );
    deckSign.position.set(OX + BOARD.x0 - 0.2, DECK.y + 1.5, OZ - BOARD.hw - 0.4);
    deckSign.rotation.y = -Math.PI / 2;
    group.add(deckSign);
    // Coin telescopes round the ring.
    const scopeParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) {
      const a = Math.PI / 2 + 0.9 + i * 1.05;
      const x = Math.sin(a) * (DECK.rail - 0.8);
      const z = Math.cos(a) * (DECK.rail - 0.8);
      const post = new THREE.CylinderGeometry(0.08, 0.12, 1.1, 8);
      post.translate(x, DECK.y + 0.55, z);
      const head = new THREE.CylinderGeometry(0.16, 0.12, 0.6, 10);
      head.rotateX(Math.PI / 2 - 0.25);
      head.rotateY(a);
      head.translate(x, DECK.y + 1.25, z);
      scopeParts.push(post, head);
    }
    const scopes = new THREE.Mesh(keep(mergeGeometries(scopeParts)!), darkSteel);
    scopes.position.set(OX, 0, OZ);
    group.add(scopes);
    scopeParts.forEach((g) => g.dispose());
    // Standing on it: three boxes that make an octagon of the ring, plus the board.
    const y0 = DECK.y - 0.45;
    const R = DECK.rOut;
    const a = R * 0.41;
    solid(OX - R, OX + R, OZ - a, OZ + a, y0, DECK.y);
    solid(OX - a, OX + a, OZ - R, OZ + R, y0, DECK.y);
    solid(OX - R * 0.72, OX + R * 0.72, OZ - R * 0.72, OZ + R * 0.72, y0, DECK.y);
    solid(OX + BOARD.x0, OX + BOARD.x1, OZ - BOARD.hw, OZ + BOARD.hw, DECK.y - 0.24, DECK.y);
  }

  // ---- The lake -----------------------------------------------------------
  const LX = LAKE.x;
  const LZ = LAKE.z;
  const waterMat = keep(
    new THREE.MeshStandardMaterial({ color: 0x2a6f8f, metalness: 0.1, roughness: 0.08, transparent: true, opacity: 0.88, emissive: new THREE.Color(0x0b2a3a), emissiveIntensity: 0.3 }),
  );
  {
    const shape = new THREE.Shape();
    const hx = LAKE.hx;
    const hz = LAKE.hz;
    const r = LAKE.r;
    shape.moveTo(-hx + r, -hz);
    shape.lineTo(hx - r, -hz);
    shape.quadraticCurveTo(hx, -hz, hx, -hz + r);
    shape.lineTo(hx, hz - r);
    shape.quadraticCurveTo(hx, hz, hx - r, hz);
    shape.lineTo(-hx + r, hz);
    shape.quadraticCurveTo(-hx, hz, -hx, hz - r);
    shape.lineTo(-hx, -hz + r);
    shape.quadraticCurveTo(-hx, -hz, -hx + r, -hz);
    const wg = new THREE.ShapeGeometry(shape, 6);
    wg.rotateX(-Math.PI / 2);
    const water = new THREE.Mesh(keep(wg), waterMat);
    water.position.set(LX, LAKE.water, LZ);
    group.add(water);
    // The basin's rim: a stone kerb all round.
    const rimParts: THREE.BufferGeometry[] = [];
    const t = 0.7;
    const sides: Array<[number, number, number, number]> = [
      [0, -hz - t / 2, hx * 2 + t * 2, t],
      [0, hz + t / 2, hx * 2 + t * 2, t],
      [-hx - t / 2, 0, t, hz * 2],
      [hx + t / 2, 0, t, hz * 2],
    ];
    for (const [x, z, w, d] of sides) {
      const b = new THREE.BoxGeometry(w, LAKE.rim, d);
      b.translate(x, LAKE.rim / 2, z);
      rimParts.push(b);
      solid(LX + x - w / 2, LX + x + w / 2, LZ + z - d / 2, LZ + z + d / 2, 0, LAKE.rim);
    }
    const rim = new THREE.Mesh(keep(mergeGeometries(rimParts)!), stone);
    rim.position.set(LX, 0, LZ);
    rim.receiveShadow = true;
    group.add(rim);
    rimParts.forEach((g) => g.dispose());
    // The landing target.
    const pad = new THREE.Mesh(keep(new THREE.CylinderGeometry(TARGET.r, TARGET.r + 0.2, TARGET.top, low ? 24 : 40)), stone);
    pad.position.set(TARGET.x, TARGET.top / 2, TARGET.z);
    group.add(pad);
    const eye = new THREE.Mesh(keep(new THREE.CircleGeometry(TARGET.r - 0.15, low ? 24 : 40)), keep(new THREE.MeshStandardMaterial({ map: keep(bullseyeTexture()), roughness: 0.7 })));
    eye.rotation.x = -Math.PI / 2;
    eye.position.set(TARGET.x, TARGET.top + 0.01, TARGET.z);
    group.add(eye);
    const r2 = TARGET.r * 0.72;
    solid(TARGET.x - r2, TARGET.x + r2, TARGET.z - r2, TARGET.z + r2, 0, TARGET.top);
    solid(TARGET.x - TARGET.r, TARGET.x + TARGET.r, TARGET.z - r2 * 0.6, TARGET.z + r2 * 0.6, 0, TARGET.top);
    solid(TARGET.x - r2 * 0.6, TARGET.x + r2 * 0.6, TARGET.z - TARGET.r, TARGET.z + TARGET.r, 0, TARGET.top);
    // Promenade paving round the basin.
    const prom = new THREE.Mesh(keep(new THREE.BoxGeometry(27.6, 0.1, 27.6)), paving);
    prom.position.set(LX, 0.05, LZ);
    prom.receiveShadow = true;
    group.add(prom);
    // Lamp posts at the corners and the middles: globes that glow at night.
    const postParts: THREE.BufferGeometry[] = [];
    const globeParts: THREE.BufferGeometry[] = [];
    for (const [x, z] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
      [0, -1],
      [0, 1],
      [-1, 0],
      [1, 0],
    ]) {
      const px = x * (hx + 1.6);
      const pz = z * (hz + 1.6);
      const p = new THREE.CylinderGeometry(0.07, 0.1, 3.4, 6);
      p.translate(px, 1.7, pz);
      postParts.push(p);
      const g = new THREE.SphereGeometry(0.26, 10, 8);
      g.translate(px, 3.55, pz);
      globeParts.push(g);
    }
    const posts = new THREE.Mesh(keep(mergeGeometries(postParts)!), darkSteel);
    posts.position.set(LX, 0, LZ);
    group.add(posts);
    postParts.forEach((g) => g.dispose());
    const globes = new THREE.Mesh(keep(mergeGeometries(globeParts)!), lampMat());
    globes.position.set(LX, 0, LZ);
    group.add(globes);
    globeParts.forEach((g) => g.dispose());
  }
  function lampMat() {
    return keep(new THREE.MeshStandardMaterial({ color: 0xfff3d6, emissive: new THREE.Color(0xffe2a8), emissiveIntensity: 0.2 }));
  }
  const lampGlobes = group.children[group.children.length - 1] as THREE.Mesh;

  // The jets: one instanced column each, and a spray ball on top.
  const jetMat = keep(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, vertexColors: false }));
  const sprayMat = keep(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false }));
  const jetGeo = keep(new THREE.CylinderGeometry(0.1, 0.24, 1, 7, 1, true));
  jetGeo.translate(0, 0.5, 0);
  const sprayGeo = keep(new THREE.IcosahedronGeometry(1, 1));
  const jets = new THREE.InstancedMesh(jetGeo, jetMat, JETS.length);
  const sprays = new THREE.InstancedMesh(sprayGeo, sprayMat, JETS.length);
  jets.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(JETS.length * 3).fill(1), 3);
  sprays.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(JETS.length * 3).fill(1), 3);
  jets.frustumCulled = false;
  sprays.frustumCulled = false;
  group.add(jets, sprays);
  const jm = new THREE.Matrix4();
  const jq = new THREE.Quaternion();
  const js = new THREE.Vector3();
  const jp = new THREE.Vector3();
  const jc = new THREE.Color();

  // ---- The canopy -----------------------------------------------------------
  const canopy = new THREE.Group();
  {
    const cTex = keep(canopyTexture());
    const wing = new THREE.CylinderGeometry(3.4, 3.4, 2.1, 18, 1, true, -0.85, 1.7);
    // Axis along the flight (z), arc over the top.
    wing.rotateX(-Math.PI / 2);
    wing.translate(0, -3.4 + 5.6, 0);
    const wm = new THREE.Mesh(keep(wing), keep(new THREE.MeshStandardMaterial({ map: cTex, side: THREE.DoubleSide, roughness: 0.75 })));
    canopy.add(wm);
    // The lines: from the canopy's lower edge to the harness.
    const pts: number[] = [];
    for (let i = 0; i < 7; i++) {
      const a = -0.85 + (1.7 * i) / 6;
      const x = Math.sin(a) * 3.4;
      const y = Math.cos(a) * 3.4 - 3.4 + 5.6;
      for (const z of [-0.9, 0.9]) pts.push(x, y, z, Math.sign(x) * 0.25, 1.4, 0);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    const lines = new THREE.LineSegments(keep(lg), keep(new THREE.LineBasicMaterial({ color: 0x2a2a2a, transparent: true, opacity: 0.7 })));
    canopy.add(lines);
  }
  canopy.visible = false;
  group.add(canopy);

  // ---- State ----------------------------------------------------------------
  const audio = createBurjAudio();
  let night = false;
  let paid = loadPaid();
  let localShowAt: number | null = null;
  let frozenShow: number | null = null;
  let wallTime = 0;
  let ride: null | { up: boolean; t: number } = null;
  let jumper: Jumper | null = null;
  let steerIn = 0;
  let brakeIn = 0;
  let pullIn = false;
  const keys = { left: false, right: false, brake: false };
  let near: BurjNear | null = null;
  const carry = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  const camEye = new THREE.Vector3();
  let camInit = false;
  let rideYaw = 0;

  const onKey = (down: boolean) => (e: KeyboardEvent) => {
    if (!jumper) return;
    const c = e.code;
    if (c === "KeyA" || c === "ArrowLeft") keys.left = down;
    else if (c === "KeyD" || c === "ArrowRight") keys.right = down;
    else if (c === "KeyS" || c === "ArrowDown" || c === "ShiftLeft") keys.brake = down;
    else if (c === "Space") {
      if (down && jumper.phase === "fall") pullIn = true;
      else keys.brake = down;
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const kd = onKey(true);
  const ku = onKey(false);
  if (typeof window !== "undefined") {
    document.addEventListener("keydown", kd, true);
    document.addEventListener("keyup", ku, true);
  }

  const showTime = (): number | null => {
    if (frozenShow !== null) return frozenShow;
    if (localShowAt !== null) {
      const t = wallTime - localShowAt;
      if (t >= 0 && t <= SHOW_LEN) return t;
      localShowAt = null;
    }
    return scheduledShow(wallTime);
  };

  const local = (p: THREE.Vector3) => [p.x - OX, p.z - OZ] as const;

  const nearAt = (p: THREE.Vector3): BurjNear | null => {
    if (ride || jumper) return null;
    const [lx, lz] = local(p);
    // The capsule at the bottom or the top.
    const atTop = Math.abs(p.y - DECK.y) < 2.2;
    if (Math.abs(p.y) < 3 || atTop) {
      const [cx, cz] = capsuleAt(atTop ? DECK.y : 0);
      if (Math.hypot(lx - cx, lz - cz) < CAPSULE_R + 2.6) return atTop ? "ride-down" : "ride-up";
    }
    if (atTop && lx > BOARD.x0 - 0.5 && Math.abs(lz) < BOARD.hw + 0.4) return "jump";
    // At the lake's rim, between shows.
    if (p.y < 3 && showTime() === null) {
      const dx = Math.abs(p.x - LAKE.x) - LAKE.hx;
      const dz = Math.abs(p.z - LAKE.z) - LAKE.hz;
      const out = Math.max(dx, dz);
      if (out > -0.5 && out < 3.2) return "show";
    }
    return null;
  };

  const payFor = (land: Landing): number => {
    const want = land === "bull" ? JUMP.pay.bull : land === "pad" ? JUMP.pay.pad : land === "lake" ? JUMP.pay.lake : 0;
    const n = Math.max(0, Math.min(want, JUMP.cap - paid));
    if (n > 0) {
      paid += n;
      savePaid(paid);
    }
    return n;
  };

  const startRide = (up: boolean) => {
    audio.wake();
    ride = { up, t: 0 };
    rideYaw = Math.atan2(CAPSULE_DIR[0], CAPSULE_DIR[1]);
    camInit = false;
  };

  const beginJump = (p: THREE.Vector3, pushed: boolean) => {
    audio.wake();
    jumper = startJump(p.x, p.y, p.z, Math.PI / 2);
    if (!pushed) {
      jumper.vx = 1.2;
      jumper.vz = 0;
      jumper.vy = 0;
    }
    steerIn = 0;
    brakeIn = 0;
    pullIn = false;
    keys.left = keys.right = keys.brake = false;
    camInit = false;
  };

  let lastLanding: null | { where: Landing; dist: number; paid: number } = null;
  const reset = () => {
    if (ride) placeCapsule(ride.up ? DECK.y : 0);
    ride = null;
    jumper = null;
    canopy.visible = false;
  };
  const land = (j: Jumper, ground: number) => {
    const where = judgeLanding(j.x, j.z);
    const d = Math.hypot(j.x - TARGET.x, j.z - TARGET.z);
    const n = payFor(where);
    const coin = n > 0 ? ` +${n} ✦` : "";
    if (where === "bull") hooks.toast("🎯 Bullseye!", `Dead centre from 158 m, ${d.toFixed(1)} m off.${coin}`);
    else if (where === "pad") hooks.toast("🪂 On the target", `${d.toFixed(1)} m from the middle.${coin}`);
    else if (where === "lake") hooks.toast("💦 Splashdown", `In the lake, ${d.toFixed(0)} m from the target.${coin}`);
    else hooks.toast("🪂 Touchdown", `${d.toFixed(0)} m from the target. Aim for the lake next time.`);
    if (n > 0) hooks.earn(n, where === "bull" ? "Sky Jump bullseye" : "Sky Jump");
    if (where === "lake") audio.splash();
    lastLanding = { where, dist: d, paid: n };
    jumper = null;
    canopy.visible = false;
    carry.set(j.x, ground + 0.02, j.z);
    return carry;
  };

  const api: Burj = {
    group,
    boxes,
    spawn(which) {
      reset();
      if (which === "skydeck") return { pos: new THREE.Vector3(OX + 9.5, DECK.y + 0.3, OZ - 3), yaw: -Math.PI / 2 + 0.3 };
      if (which === "lake") return { pos: new THREE.Vector3(LAKE.x - 4, 0.4, LAKE.z + LAKE.hz + 3.2), yaw: 0.25 };
      return { pos: new THREE.Vector3(OX + 9, 0.4, OZ + 17.5), yaw: 0.45 };
    },
    act(p) {
      const n = nearAt(p);
      if (!n) return false;
      audio.wake();
      if (n === "ride-up") startRide(true);
      else if (n === "ride-down") startRide(false);
      else if (n === "jump") beginJump(tmp.set(OX + BOARD.x1 - 0.3, DECK.y + 0.05, OZ + Math.max(-0.5, Math.min(0.5, p.z - OZ))), true);
      else if (n === "show") {
        localShowAt = wallTime;
        hooks.toast("⛲ Fountain show", "Watch from the rim, or from the Sky Deck.");
      }
      return true;
    },
    canAct(p) {
      return nearAt(p) !== null;
    },
    update(dt, player, o) {
      wallTime = Date.now() / 1000;
      night = o.night;
      audio.setMuted(o.muted);
      const d = Math.min(dt, 0.1);
      // Lights.
      glass.emissiveIntensity = night ? 0.95 : 0;
      glow.emissiveIntensity = night ? 1.4 : 0.15;
      (lampGlobes.material as THREE.MeshStandardMaterial).emissiveIntensity = night ? 1.6 : 0.1;
      const blink = night ? (Math.sin(wallTime * 3.2) > 0.2 ? 1 : 0.25) : 0.35;
      beaconMat.opacity = blink;
      beacon.scale.setScalar(night ? 9 : 4);

      // Fountains.
      const st = showTime();
      const showOn = st !== null;
      ledUniforms.uTime.value = wallTime % 1000;
      const showW = st === null ? 0 : Math.min(1, st / 2, (SHOW_LEN - st) / 2);
      ledUniforms.uShow.value = night ? showW : 0;
      ledUniforms.uMode.value = st === null ? 0 : st < 28 ? 0 : st < 62 ? 1 : 2;
      for (let i = 0; i < JETS.length; i++) {
        const j = JETS[i];
        let h = showOn ? jetHeight(j, st!) : j.ring === 0 ? 0.6 + 0.25 * Math.sin(wallTime * 2 + i) : 0;
        h = Math.max(0, h);
        jp.set(j.x, LAKE.water, j.z);
        js.set(h > 0.05 ? 1 + h * 0.02 : 0, Math.max(0.001, h), h > 0.05 ? 1 + h * 0.02 : 0);
        jm.compose(jp, jq, js);
        jets.setMatrixAt(i, jm);
        const sb = h > 0.3 ? 0.5 + h * 0.07 : 0;
        js.setScalar(Math.max(0.001, sb));
        jp.y = LAKE.water + h;
        jm.compose(jp, jq, js);
        sprays.setMatrixAt(i, jm);
        if (night) {
          const hue = showOn ? (j.a + (st ?? 0) * 0.05 + j.ring * 0.3) % 1 : 0.55;
          jc.setHSL(hue, showOn ? 0.75 : 0.4, 0.62);
        } else jc.setRGB(1, 1, 1);
        jets.setColorAt(i, jc);
        sprays.setColorAt(i, jc);
      }
      jets.instanceMatrix.needsUpdate = true;
      sprays.instanceMatrix.needsUpdate = true;
      if (jets.instanceColor) jets.instanceColor.needsUpdate = true;
      if (sprays.instanceColor) sprays.instanceColor.needsUpdate = true;
      waterMat.emissiveIntensity = night ? (showOn ? 0.9 : 0.5) : 0.25;
      const lakeD = Math.hypot(player.x - LAKE.x, player.z - LAKE.z);
      const hiss = showOn ? Math.max(0, 1 - lakeD / 60) * Math.min(1, 0.3 + showW) : 0;

      // The elevator.
      let hum = 0;
      if (ride) {
        ride.t += d;
        const u = Math.min(1, ride.t / RIDE.secs);
        placeCapsule(rideHeight(u, ride.up));
        hum = u > 0.08 && u < 0.92 ? 1 : 0;
        if (u >= 1) {
          const top = ride.up;
          ride = null;
          audio.set(0, 0, hiss);
          if (top) hooks.toast("🏙️ Sky Deck, 158 m", "Walk the ring. The board on the east side is the Sky Jump.");
          return exitAt(top, carry);
        }
        audio.set(0, hum, hiss);
        return capsuleWorld(capY, carry);
      }

      // The jump.
      if (jumper) {
        const j = jumper;
        const steer = (keys.right ? 1 : 0) - (keys.left ? 1 : 0) + steerIn;
        const brake = keys.brake ? 1 : brakeIn;
        const wasFall = j.phase === "fall";
        // Small steps, so a slow frame does not tunnel into a roof.
        let left = d;
        while (left > 1e-4) {
          const h = Math.min(left, 1 / 60);
          left -= h;
          stepJump(j, h, Math.max(-1, Math.min(1, steer)), Math.max(0, Math.min(1, brake)), pullIn);
          // Into a wall: bounce off it and lose speed.
          if (hooks.blocked(j.x, j.z, j.y + 0.9)) {
            j.x -= j.vx * h * 2;
            j.z -= j.vz * h * 2;
            j.vx *= -0.3;
            j.vz *= -0.3;
            j.heading += Math.PI;
          }
          const ground = Math.max(hooks.floorAt(j.x, j.z, j.y + 0.6), inLake(j.x, j.z) ? LAKE.water - 0.15 : -Infinity);
          if (j.y <= ground) return land(j, ground);
        }
        pullIn = false;
        if (wasFall && j.phase !== "fall") audio.whump();
        const sp = Math.hypot(j.vx, j.vy, j.vz);
        audio.set(Math.min(1, sp / 45) * (j.phase === "fall" ? 1 : 0.45), 0, hiss);
        // The canopy rides over you, banked into the turn.
        if (j.phase !== "fall") {
          canopy.visible = true;
          const fill = j.phase === "fill" ? Math.min(1, j.t / JUMP.fill) : 1;
          const s = 0.15 + 0.85 * (fill < 1 ? 1 - Math.pow(1 - fill, 3) : 1);
          canopy.scale.set(s, 0.4 + 0.6 * s, s);
          canopy.position.set(j.x, j.y, j.z);
          canopy.rotation.set(0, j.heading, -Math.max(-1, Math.min(1, steer)) * 0.28, "YXZ");
        } else canopy.visible = false;
        return carry.set(j.x, j.y, j.z);
      }

      // On the deck: the glass rail holds you in, except at the board.
      const [lx, lz] = local(player);
      const r = Math.hypot(lx, lz);
      if (player.y > DECK.y - 0.6 && player.y < DECK.y + 3 && r < DECK.rOut + 0.8) {
        const onBoard = lx > BOARD.x0 - 0.4 && Math.abs(lz) < BOARD.hw;
        if (onBoard) {
          const lim = BOARD.hw - 0.3;
          if (Math.abs(lz) > lim) player.z = OZ + Math.sign(lz) * lim;
        } else if (r > DECK.rail - 0.35) {
          const k = (DECK.rail - 0.35) / r;
          player.x = OX + lx * k;
          player.z = OZ + lz * k;
        }
      }
      // Off the end of the board (or off its side): that is a jump too.
      if (player.y < DECK.y - 1.0 && player.y > DECK.y - 12 && lx > BOARD.x0 && lx < BOARD.x1 + 6 && Math.abs(lz) < 4) {
        beginJump(player, false);
        return carry.copy(player);
      }
      audio.set(0, 0, hiss);
      near = nearAt(player);
      return null;
    },
    busy() {
      return !!ride || !!jumper;
    },
    airborne() {
      return !!jumper;
    },
    heading() {
      return jumper ? jumper.heading : rideYaw;
    },
    cameraShot(aspect, first) {
      const wide = aspect < 0.9;
      if (first) {
        if (!jumper) return null;
        const j = jumper, hx = Math.sin(j.heading), hz = Math.cos(j.heading);
        camEye.set(j.x + hx * 0.3, j.y + 1.62, j.z + hz * 0.3);
        camLook.set(camEye.x + hx * 6, camEye.y - (j.phase === "fall" ? 6 : 3), camEye.z + hz * 6);
        camInit = false;
        return { eye: camEye, look: camLook, fov: wide ? 82 : 72, hideBody: true };
      }
      if (ride) {
        // Outside the glass, swinging round as the city drops away.
        const u = Math.min(1, ride.t / RIDE.secs);
        const y = capY;
        const base = Math.atan2(CAPSULE_DIR[0], CAPSULE_DIR[1]);
        const a = base + (ride.up ? -0.6 + u * 1.2 : 0.6 - u * 1.2);
        const dist = wide ? 22 : 16;
        const [cx, cz] = capsuleAt(y);
        camLook.set(OX + cx, y + 1.6, OZ + cz);
        camEye.set(OX + cx + Math.sin(a) * dist, y + 3 + Math.sin(u * Math.PI) * 4, OZ + cz + Math.cos(a) * dist);
        return { eye: camEye, look: camLook, fov: wide ? 70 : 58 };
      }
      if (jumper) {
        const j = jumper;
        const fall = j.phase === "fall";
        const back = fall ? 7 : 10;
        const up = fall ? 3.5 : 4.5;
        const hx = Math.sin(j.heading);
        const hz = Math.cos(j.heading);
        tmp.set(j.x - hx * back, j.y + up, j.z - hz * back);
        if (!camInit) {
          camEye.copy(tmp);
          camInit = true;
        } else camEye.lerp(tmp, 0.12);
        camLook.set(j.x + hx * 6, j.y - (fall ? 6 : 3), j.z + hz * 6);
        return { eye: camEye, look: camLook, fov: wide ? 78 : 66 };
      }
      return null;
    },
    steer(s) {
      steerIn = Math.max(-1, Math.min(1, s));
    },
    brake(on) {
      brakeIn = on ? 1 : 0;
    },
    pull() {
      pullIn = true;
    },
    ui() {
      const st = showTime();
      let jump: BurjUi["jump"] = null;
      if (jumper) {
        const j = jumper;
        const g = Math.max(0, hooks.floorAt(j.x, j.z, j.y + 0.6));
        const dx = TARGET.x - j.x;
        const dz = TARGET.z - j.z;
        const bearing = Math.atan2(dx, dz) - j.heading;
        jump = {
          phase: j.phase,
          alt: Math.max(0, j.y - g),
          speed: Math.hypot(j.vx, j.vy, j.vz),
          dist: Math.hypot(dx, dz),
          bearing: Math.atan2(Math.sin(bearing), Math.cos(bearing)),
          canPull: j.phase === "fall" && j.t > JUMP.minOpen,
          brake: keys.brake || brakeIn > 0.5,
          stalled: j.brakeT > JUMP.stall,
        };
      }
      return {
        near: ride || jumper ? null : near,
        riding: ride ? { up: ride.up, floor: floorAt(capY), height: capY, u: Math.min(1, ride.t / RIDE.secs) } : null,
        jump,
        show: st,
        paidToday: paid,
      };
    },
    startShow() {
      localShowAt = Date.now() / 1000;
    },
    jumpNow() {
      reset();
      beginJump(tmp.set(OX + BOARD.x1 - 0.3, DECK.y + 0.05, OZ), true);
    },
    sim(seconds, steer = 0, brake = 0) {
      if (!jumper) return null;
      camInit = false;
      const n = Math.ceil(seconds * 30);
      for (let i = 0; i < n && jumper; i++) {
        const j = jumper;
        stepJump(j, 1 / 30, steer, brake, false);
        const ground = Math.max(hooks.floorAt(j.x, j.z, j.y + 0.6), inLake(j.x, j.z) ? LAKE.water - 0.15 : -Infinity);
        if (j.y <= ground) {
          land(j, ground);
          return { landed: lastLanding, at: [Math.round(j.x), Math.round(j.z)] };
        }
      }
      return api.ui().jump;
    },
    freezeShow(t) {
      frozenShow = t;
    },
    debug() {
      return {
        boxes: boxes.length,
        capY,
        ride: ride ? { ...ride } : null,
        jumper: jumper ? { ...jumper } : null,
        show: showTime(),
        paid,
        near,
      };
    },
    dispose() {
      document.removeEventListener("keydown", kd, true);
      document.removeEventListener("keyup", ku, true);
      audio.dispose();
      for (const x of disposables) x.dispose();
      jets.dispose();
      sprays.dispose();
    },
  };
  return api;
}

function inLake(x: number, z: number) {
  return Math.abs(x - LAKE.x) < LAKE.hx && Math.abs(z - LAKE.z) < LAKE.hz;
}

export { BURJ_RESERVE } from "./layout";
