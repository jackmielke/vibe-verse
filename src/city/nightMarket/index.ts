/**
 * The Night Market: one block of Vibe City that keeps two sets of hours.
 *
 * Block (1, 3), just west of Chinatown, open to the parade street. By day it
 * is the Vibe Farmers Market: striped awnings, fruit, bread, honey, a coffee
 * bike, a flower stall, a balloon cart, Grandma Vee handing out advice nobody
 * asked for and a stall of Big Foam Hands. When San Francisco's real sun goes
 * down (`!isDayLook(citySky.get())`, the clock in `src/city/sfClock.ts`) the
 * same eight stalls turn over: neon awnings, paper lanterns strung over the
 * aisle, dumplings, takoyaki, boba, glow candy and noodles, a Fortune Cat, sky
 * lanterns, and the Glow Gloves.
 *
 * Things to do (E, or the button):
 *  - Gloves stall: by day, giant foam fan hands; by night, neon Glow Gloves
 *    that leave light trails wherever your hands go. Worn until you take them
 *    off, anywhere in the city. Clap (the button, or G while wearing them) for
 *    confetti or sparks.
 *  - Lantern stall: let a balloon go by day, float a sky lantern by night. At
 *    night other shoppers let lanterns go too, so the sky over the market is
 *    never empty.
 *  - Fortune stall: Grandma Vee's advice by day, the Fortune Cat by night.
 *  - Five food stalls, a different menu by day and by night, each with a line.
 *
 * Everything is scripted: no model, no voice, no coins (the economy is being
 * rethought separately; `host.say` is the only way out).
 *
 * Budget, the same rules as the circus and the ashram: no real lights (every
 * glow is emissive or additive), the static stalls are one vertex-coloured
 * mesh, each mode's props one or two more, the lanterns are instanced, and
 * everything that moves stops when nobody is within `MARKET_WAKE_R`.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { buildProceduralPilot } from "@/components/city/proceduralPilot";
import { softDot } from "@/city/softDot";
import {
  ADVICE_LINES,
  AMBIENT_EVERY,
  COUNTER_H,
  FLOAT_LIFE,
  FLOAT_MAX,
  FOOD_LINES,
  FORTUNE_LINES,
  GLOVE_LINES,
  GY,
  MARKET,
  MARKET_HALF,
  MARKET_WAKE_R,
  SPAWN,
  STALLS,
  STALL_D,
  STALL_W,
  floatAt,
  inMarket,
  nearestStall,
  pickLine,
  type Stall,
  type StallId,
} from "./layout";

export { MARKET, SPAWN as MARKET_SPAWN } from "./layout";

export type GloveKind = "none" | "foam" | "glow";

export interface NightMarketUi {
  night: boolean;
  inside: boolean;
  gloves: GloveKind;
  near: { id: StallId; name: string; emoji: string; verb: string } | null;
}

export interface NightMarketHost {
  /** Show one line to the player (a toast). */
  say(text: string, emoji: string): void;
  /** A small sound cue. */
  sound?(k: "pop" | "clap" | "chime"): void;
}

export interface NightMarket {
  group: THREE.Group;
  boxes: WorldBox[];
  snowMaterials: THREE.Material[];
  spawn: THREE.Vector3;
  spawnYaw: number;
  entrance: THREE.Vector3;
  /** Use the stall you are standing at. False if there is none. */
  act(p: THREE.Vector3): boolean;
  clap(): void;
  takeOffGloves(): void;
  gloves(): GloveKind;
  ui(): NightMarketUi;
  update(
    dt: number,
    player: THREE.Vector3,
    o: { night: boolean; hands: THREE.Object3D | null; handsVisible: boolean; yaw: number },
  ): void;
  /** Dev: how many lanterns/balloons are up, and the mode. */
  debug(): { night: boolean; floats: number; gloves: GloveKind; handBones: number; handsVisible: boolean; bones: string[] };
  /** Dev: release n floats now, from the lantern stall. */
  release(n?: number): void;
  dispose(): void;
}

// ---------------------------------------------------------------------------

const ATLAS_ROWS = 8;
const ROW_OF: Record<StallId, number> = { gloves: 0, lanterns: 1, fortune: 2, food1: 3, food2: 4, food3: 5, food4: 6, food5: 7 };

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return { c, g: c.getContext("2d") };
}

/** Striped awning atlas, one row per stall. */
function awningAtlas(night: boolean): THREE.CanvasTexture {
  const { c, g } = canvas(256, 64 * ATLAS_ROWS);
  if (g) {
    for (const s of STALLS) {
      const side = night ? s.night : s.day;
      const y0 = ROW_OF[s.id] * 64;
      const stripes = 8;
      for (let i = 0; i < stripes; i++) {
        g.fillStyle = side.awning[i % 2];
        g.fillRect((i * 256) / stripes, y0, 256 / stripes + 1, 64);
      }
      if (night) {
        // Darken the cloth so the neon edge reads, then the edge itself.
        g.fillStyle = "rgba(10,6,20,0.45)";
        g.fillRect(0, y0, 256, 64);
        g.fillStyle = side.awning[0];
        g.fillRect(0, y0 + 56, 256, 8);
      } else {
        g.fillStyle = "rgba(255,255,255,0.18)";
        g.fillRect(0, y0, 256, 6);
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Stall name boards, one row per stall. */
function signAtlas(night: boolean): THREE.CanvasTexture {
  const { c, g } = canvas(512, 96 * ATLAS_ROWS);
  if (g) {
    for (const s of STALLS) {
      const side = night ? s.night : s.day;
      const y0 = ROW_OF[s.id] * 96;
      g.fillStyle = night ? "#0b0714" : "#fbf4e2";
      g.fillRect(0, y0, 512, 96);
      g.strokeStyle = night ? side.awning[0] : "#6b4a2a";
      g.lineWidth = 6;
      g.strokeRect(5, y0 + 5, 502, 86);
      g.font = "bold 50px system-ui, -apple-system, 'Segoe UI', sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      if (night) {
        g.shadowColor = side.awning[0];
        g.shadowBlur = 16;
        g.fillStyle = "#ffffff";
      } else {
        g.shadowBlur = 0;
        g.fillStyle = "#3b2614";
      }
      g.fillText(`${side.emoji} ${side.name}`, 256, y0 + 50, 480);
      g.shadowBlur = 0;
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function archSign(night: boolean): THREE.CanvasTexture {
  const { c, g } = canvas(1024, 192);
  if (g) {
    g.fillStyle = night ? "#120818" : "#2f5d34";
    g.fillRect(0, 0, 1024, 192);
    g.textAlign = "center";
    g.textBaseline = "middle";
    if (night) {
      g.strokeStyle = "#ff3fd1";
      g.lineWidth = 8;
      g.shadowColor = "#ff3fd1";
      g.shadowBlur = 24;
      g.strokeRect(14, 14, 996, 164);
      g.font = "900 96px system-ui, -apple-system, 'Segoe UI', sans-serif";
      g.shadowColor = "#21e6ff";
      g.fillStyle = "#e9fdff";
      g.fillText("🏮 NIGHT MARKET 🏮", 512, 92, 960);
    } else {
      g.strokeStyle = "#f6e7b0";
      g.lineWidth = 6;
      g.strokeRect(14, 14, 996, 164);
      g.font = "800 74px Georgia, 'Times New Roman', serif";
      g.fillStyle = "#fff6d8";
      g.fillText("Vibe Farmers Market", 512, 78, 960);
      g.font = "600 34px system-ui, sans-serif";
      g.fillStyle = "#f6e7b0";
      g.fillText("fresh every morning · night market after dark", 512, 146, 960);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function groundGlowTex(): THREE.CanvasTexture {
  const { c, g } = canvas(128, 128);
  if (g) {
    const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    grad.addColorStop(0, "rgba(255,160,80,0.32)");
    grad.addColorStop(0.6, "rgba(255,80,120,0.12)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A bucket of geometry that is baked into one vertex-coloured mesh. */
class Bucket {
  geos: THREE.BufferGeometry[] = [];
  private col = new THREE.Color();
  add(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, m: THREE.Matrix4) {
    const g = geo.index ? geo : geo;
    g.applyMatrix4(m);
    this.col.set(color);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = this.col.r;
      arr[i * 3 + 1] = this.col.g;
      arr[i * 3 + 2] = this.col.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    this.geos.push(g);
  }
  mesh(mat: THREE.Material): THREE.Mesh | null {
    if (!this.geos.length) return null;
    const merged = mergeGeometries(this.geos, false);
    this.geos.forEach((g) => g.dispose());
    this.geos = [];
    if (!merged) return null;
    return new THREE.Mesh(merged, mat);
  }
}

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const S = new THREE.Vector3(1, 1, 1);
const P = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** A stall's local frame: x across its front, z out toward the aisle, origin at the front centre on the ground. */
function frame(s: Stall) {
  const base = new THREE.Matrix4().compose(new THREE.Vector3(s.x, GY, s.z), new THREE.Quaternion().setFromAxisAngle(UP, s.face), new THREE.Vector3(1, 1, 1));
  return (x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1) => {
    Q.setFromAxisAngle(UP, ry);
    S.set(sx, sy, sz);
    M.compose(P.set(x, y, z), Q, S);
    return new THREE.Matrix4().multiplyMatrices(base, M);
  };
}

function remapRow(geo: THREE.BufferGeometry, row: number) {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    // Canvas row 0 is the top, which is v = 1 in a flipY texture.
    uv.setY(i, 1 - (row + 1 - uv.getY(i)) / ATLAS_ROWS);
  }
  uv.needsUpdate = true;
}

// ---- Gloves ------------------------------------------------------------------

function buildGlove(kind: "foam" | "glow", right: boolean): THREE.Group {
  const g = new THREE.Group();
  const side = right ? 1 : -1;
  if (kind === "foam") {
    // A stadium foam hand: big palm, one finger up, "number one".
    const foam = new THREE.MeshStandardMaterial({ color: right ? 0xffd23f : 0x2f6fdb, roughness: 0.95 });
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.36, 0.14), foam);
    palm.position.y = 0.12;
    const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.42, 4, 10), foam);
    finger.position.set(0.09 * side, 0.55, 0);
    const curled = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.16, 4, 10), foam);
    curled.rotation.z = Math.PI / 2;
    curled.position.set(-0.03 * side, 0.32, 0.06);
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.12, 4, 8), foam);
    thumb.rotation.z = side * 0.9;
    thumb.position.set(-0.2 * side, 0.18, 0.03);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.16, 0.14, 14), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }));
    cuff.position.y = -0.1;
    g.add(palm, finger, curled, thumb, cuff);
  } else {
    // Neon gloves, every finger spread, unlit so they glow in the dark.
    const color = right ? 0x21e6ff : 0xff3fd1;
    const glow = new THREE.MeshBasicMaterial({ color, toneMapped: false });
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.1), glow);
    palm.position.y = 0.1;
    g.add(palm);
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.16, 3, 8), glow);
      const a = (i - 1.5) * 0.22;
      f.position.set(Math.sin(a) * 0.2 - 0.0, 0.26 + Math.cos(a) * 0.06, 0);
      f.rotation.z = -a;
      g.add(f);
    }
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.12, 3, 8), glow);
    thumb.rotation.z = side * 1.1;
    thumb.position.set(-0.16 * side, 0.1, 0.02);
    g.add(thumb);
    const halo = softDot();
    if (halo) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.85 }));
      sp.scale.setScalar(1.1);
      sp.position.y = 0.15;
      g.add(sp);
    }
  }
  g.scale.setScalar(kind === "foam" ? 1.15 : 1.25);
  return g;
}

/** Find a rig's two hand bones (or hand-ish joints). Names vary across the cast. */
export function findHands(root: THREE.Object3D): { left: THREE.Object3D | null; right: THREE.Object3D | null } {
  let left: THREE.Object3D | null = null;
  let right: THREE.Object3D | null = null;
  root.traverse((o) => {
    if (left && right) return;
    const raw = o.name.replace(/mixamorig:?/i, "");
    const n = raw.toLowerCase();
    // Mixamo says RightHand, Quaternius FistR, Blender rigs hand.R or Wrist_L.
    if (!n || !/(hand|wrist|fist|palm)/.test(n)) return;
    if (/(thumb|index|middle|ring|pinky|finger|end|top|ik|target|pole|\d)/.test(n)) return;
    const isLeft = /left/.test(n) || /(^|[._\s-])l($|[._\s-])/.test(n) || /[a-z]L$/.test(raw);
    const isRight = /right/.test(n) || /(^|[._\s-])r($|[._\s-])/.test(n) || /[a-z]R$/.test(raw);
    if (isLeft && !left) left = o;
    else if (isRight && !right) right = o;
  });
  return { left, right };
}

const TRAIL = 56;

interface Trail {
  points: THREE.Points;
  pos: Float32Array;
  col: Float32Array;
  age: Float32Array;
  head: number;
  last: THREE.Vector3;
  color: THREE.Color;
}

function makeTrail(color: number, dot: THREE.Texture | null): Trail {
  const pos = new Float32Array(TRAIL * 3).fill(0);
  const col = new Float32Array(TRAIL * 3).fill(0);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.32,
    map: dot ?? undefined,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return { points, pos, col, age: new Float32Array(TRAIL).fill(99), head: 0, last: new THREE.Vector3(1e9, 0, 0), color: new THREE.Color(color) };
}

// ---------------------------------------------------------------------------

export function buildNightMarket(host: NightMarketHost, opts: { lowDetail?: boolean } = {}): NightMarket {
  const low = !!opts.lowDetail;
  const group = new THREE.Group();
  group.name = "night-market";
  const boxes: WorldBox[] = [];
  const disposables: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(x: T) => {
    disposables.push(x);
    return x;
  };

  const struct = new Bucket();
  const dayProps = new Bucket();
  const nightProps = new Bucket();
  const nightGlow = new Bucket();

  // ---- Stalls ----------------------------------------------------------------
  const awningGeos: THREE.BufferGeometry[] = [];
  const signGeos: THREE.BufferGeometry[] = [];
  const W = STALL_W;
  const D = STALL_D;
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
  const sph = (r: number, ws = 10, hs = 8) => new THREE.SphereGeometry(r, ws, hs);
  const cyl = (rt: number, rb: number, h: number, seg = 12) => new THREE.CylinderGeometry(rt, rb, h, seg);
  const vendorSpots: Array<{ s: Stall; x: number; z: number; face: number }> = [];

  for (const s of STALLS) {
    const at = frame(s);
    // Counter and its top, the back shelf, four posts.
    struct.add(box(W, COUNTER_H, 0.8), "#8a5a34", at(0, COUNTER_H / 2, -0.4));
    struct.add(box(W + 0.12, 0.06, 0.9), "#e2d2ad", at(0, COUNTER_H + 0.03, -0.42));
    struct.add(box(W, 1.5, 0.12), "#6e4627", at(0, 0.75, -D));
    struct.add(box(W, 0.05, 0.4), "#d7c39a", at(0, 1.25, -D + 0.25));
    for (const px of [-W / 2 + 0.05, W / 2 - 0.05]) {
      struct.add(box(0.09, 2.6, 0.09), "#2b2b31", at(px, 1.3, 0.05));
      struct.add(box(0.09, 3.0, 0.09), "#2b2b31", at(px, 1.5, -D));
    }
    boxes.push(stallBox(s));

    // Awning: a sloped sheet from the back (3.0 m) to past the front (2.5 m), and a front flap.
    const row = ROW_OF[s.id];
    const len = Math.hypot(D + 0.55, 0.5);
    const tilt = Math.atan2(0.5, D + 0.55);
    const sheet = new THREE.PlaneGeometry(W + 0.4, len);
    remapRow(sheet, row);
    sheet.rotateX(-Math.PI / 2 + tilt);
    sheet.applyMatrix4(at(0, 2.75, -D / 2 + 0.27));
    awningGeos.push(sheet);
    const flap = new THREE.PlaneGeometry(W + 0.4, 0.34);
    remapRow(flap, row);
    flap.applyMatrix4(at(0, 2.33, 0.55));
    awningGeos.push(flap);

    // Name board on the back ridge, facing the aisle.
    const board = new THREE.PlaneGeometry(3.2, 0.6);
    const uv = board.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (row + 1 - uv.getY(i)) / ATLAS_ROWS);
    board.applyMatrix4(at(0, 3.42, -D + 0.08));
    signGeos.push(board);
    struct.add(box(3.3, 0.7, 0.06), "#2b2b31", at(0, 3.42, -D + 0.03));

    // What is on the counter, by day and by night.
    const top = COUNTER_H + 0.06;
    const props = (fn: (i: number, x: number) => void) => {
      for (let i = 0; i < 5; i++) fn(i, -W / 2 + 0.5 + i * ((W - 1) / 4));
    };
    switch (s.id) {
      case "gloves":
        // Day: foam hands standing in a row. Night: glowing gloves on the back board.
        props((i, x) => {
          const c = i % 2 ? "#2f6fdb" : "#ffd23f";
          dayProps.add(box(0.22, 0.24, 0.08), c, at(x, top + 0.12, -0.45));
          dayProps.add(new THREE.CapsuleGeometry(0.045, 0.26, 3, 8), c, at(x + 0.05, top + 0.42, -0.45));
          const g = i % 2 ? "#21e6ff" : "#ff3fd1";
          nightGlow.add(box(0.2, 0.2, 0.05), g, at(x, 1.05, -D + 0.1));
          for (let f = 0; f < 4; f++) nightGlow.add(box(0.035, 0.14, 0.04), g, at(x - 0.075 + f * 0.05, 1.22, -D + 0.1));
        });
        vendorSpots.push({ s, x: 0, z: -1.5, face: 0 });
        break;
      case "lanterns":
        props((i, x) => {
          // Day: a bunch of balloons tied to the counter.
          const colors = ["#ff4d6d", "#ffd23f", "#4dabff", "#7cf06b", "#c77dff"];
          dayProps.add(sph(0.22), colors[i], at(x, 2.0 + (i % 2) * 0.25, -0.5, 0, 0.9, 1.1, 0.9));
          dayProps.add(cyl(0.006, 0.006, 0.9, 4), "#eeeeee", at(x, 1.45 + (i % 2) * 0.12, -0.5));
          // Night: lanterns stacked, glowing.
          nightGlow.add(cyl(0.16, 0.16, 0.34, 10), "#ff7a2a", at(x, top + 0.17, -0.45));
          nightGlow.add(cyl(0.14, 0.14, 0.3, 10), "#ffb24a", at(x, 1.42, -D + 0.25));
        });
        vendorSpots.push({ s, x: 0, z: -1.5, face: 0 });
        break;
      case "fortune":
        // Day: a stool, a hand-painted sign. Night: a big Fortune Cat on the counter.
        dayProps.add(cyl(0.22, 0.22, 0.05, 12), "#b07a4a", at(0, 0.6, -1.4));
        dayProps.add(box(0.7, 0.45, 0.04), "#fff3d6", at(-1.3, top + 0.24, -0.3, 0.2));
        dayProps.add(cyl(0.12, 0.1, 0.12, 10), "#ffffff", at(1.1, top + 0.06, -0.45));
        dayProps.add(cyl(0.11, 0.11, 0.01, 10), "#c46a2b", at(1.1, top + 0.115, -0.45));
        nightProps.add(sph(0.42, 16, 12), "#fbfbf6", at(0, top + 0.42, -0.5, 0, 1, 1.1, 0.9));
        nightProps.add(sph(0.34, 16, 12), "#fbfbf6", at(0, top + 1.05, -0.5));
        nightProps.add(new THREE.ConeGeometry(0.1, 0.18, 4), "#fbfbf6", at(-0.2, top + 1.37, -0.5, 0.78));
        nightProps.add(new THREE.ConeGeometry(0.1, 0.18, 4), "#fbfbf6", at(0.2, top + 1.37, -0.5, 0.78));
        nightProps.add(box(0.3, 0.06, 0.05), "#c8102e", at(0, top + 0.78, -0.12));
        nightProps.add(sph(0.06, 8, 6), "#ffcf3f", at(0, top + 0.71, -0.09));
        nightProps.add(sph(0.035, 8, 6), "#111111", at(-0.12, top + 1.1, -0.2));
        nightProps.add(sph(0.035, 8, 6), "#111111", at(0.12, top + 1.1, -0.2));
        nightGlow.add(box(0.5, 0.18, 0.05), "#ffcf3f", at(0, top + 0.25, -0.06));
        vendorSpots.push({ s, x: 0, z: -1.5, face: 0 });
        break;
      case "food1":
        props((i, x) => {
          const c = ["#ff9a5a", "#ff4d6d", "#ffd23f", "#7cc85a", "#c77dff"][i];
          for (let k = 0; k < 4; k++) dayProps.add(sph(0.09, 8, 6), c, at(x - 0.12 + (k % 2) * 0.22, top + 0.09 + Math.floor(k / 2) * 0.12, -0.45 + (k % 2) * 0.05));
          dayProps.add(box(0.5, 0.08, 0.4), "#b07a4a", at(x, top + 0.02, -0.45));
          nightProps.add(cyl(0.2, 0.2, 0.12, 14), "#d4b06a", at(x, top + 0.06, -0.45));
          nightProps.add(cyl(0.2, 0.2, 0.12, 14), "#c9a35c", at(x, top + 0.18, -0.45));
          nightProps.add(cyl(0.21, 0.21, 0.04, 14), "#a8833f", at(x, top + 0.26, -0.45));
        });
        break;
      case "food2":
        props((i, x) => {
          dayProps.add(new THREE.CapsuleGeometry(0.07, 0.36, 3, 8), "#d9a066", at(x, top + 0.08, -0.45, 0.3 * (i - 2)).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2)));
          dayProps.add(sph(0.14, 10, 8), "#c88a4a", at(x, top + 0.1, -0.15, 0, 1, 0.6, 1));
          nightProps.add(box(0.46, 0.05, 0.3), "#2a2a2a", at(x, top + 0.03, -0.45));
          for (let k = 0; k < 6; k++) nightProps.add(sph(0.045, 8, 6), "#c47a3a", at(x - 0.14 + (k % 3) * 0.14, top + 0.08, -0.52 + Math.floor(k / 3) * 0.14));
        });
        break;
      case "food3":
        props((i, x) => {
          dayProps.add(cyl(0.08, 0.08, 0.16, 10), i % 2 ? "#ffb700" : "#c8102e", at(x, top + 0.08, -0.45));
          dayProps.add(cyl(0.085, 0.085, 0.03, 10), "#f2e6c8", at(x, top + 0.175, -0.45));
          nightProps.add(cyl(0.07, 0.055, 0.24, 10), ["#d9b3ff", "#ffcf8a", "#ffb3c7", "#c7f0ff", "#e0ffb3"][i], at(x, top + 0.12, -0.45));
          nightProps.add(cyl(0.012, 0.012, 0.2, 4), "#ff2d55", at(x + 0.02, top + 0.32, -0.45));
        });
        break;
      case "food4":
        props((i, x) => {
          dayProps.add(cyl(0.05, 0.04, 0.12, 10), "#f5e6cc", at(x, top + 0.06, -0.45));
          if (i === 2) dayProps.add(box(0.4, 0.5, 0.35), "#3a3a3a", at(x, top + 0.25, -0.6));
          const c = ["#39ff88", "#ff3fd1", "#21e6ff", "#ffd23f", "#b46cff"][i];
          nightGlow.add(sph(0.09, 10, 8), c, at(x, top + 0.32, -0.45));
          nightProps.add(cyl(0.008, 0.008, 0.24, 4), "#ffffff", at(x, top + 0.12, -0.45));
        });
        break;
      case "food5":
        props((i, x) => {
          const c = ["#ff9ad5", "#ffd23f", "#ff4d6d", "#ffffff", "#c77dff"][i];
          dayProps.add(cyl(0.11, 0.09, 0.22, 10), "#4d7a3a", at(x, top + 0.11, -0.45));
          for (let k = 0; k < 3; k++) dayProps.add(sph(0.08, 8, 6), c, at(x - 0.07 + k * 0.07, top + 0.32 + (k % 2) * 0.05, -0.45));
          nightProps.add(cyl(0.16, 0.1, 0.12, 14), "#1b1b22", at(x, top + 0.06, -0.45));
          nightGlow.add(cyl(0.15, 0.15, 0.01, 14), "#ff9f40", at(x, top + 0.115, -0.45));
        });
        break;
    }
  }

  // ---- Entrance arch, on the parade-street side ------------------------------
  const archZ = MARKET.z + MARKET_HALF - 0.6;
  const archAt = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z);
  for (const ax of [-6.2, 6.2]) {
    struct.add(box(0.36, 5.2, 0.36), "#7a1418", archAt(MARKET.x + ax, GY + 2.6, archZ));
    struct.add(box(0.6, 0.3, 0.6), "#d4a640", archAt(MARKET.x + ax, GY + 0.15, archZ));
  }
  struct.add(box(13.4, 0.36, 0.5), "#7a1418", archAt(MARKET.x, GY + 5.3, archZ));
  struct.add(box(14.2, 0.18, 0.7), "#d4a640", archAt(MARKET.x, GY + 5.55, archZ));
  boxes.push({ minX: MARKET.x - 6.4, maxX: MARKET.x - 6.0, minZ: archZ - 0.2, maxZ: archZ + 0.2, base: 0, height: 5.2 });
  boxes.push({ minX: MARKET.x + 6.0, maxX: MARKET.x + 6.4, minZ: archZ - 0.2, maxZ: archZ + 0.2, base: 0, height: 5.2 });

  // ---- Materials and meshes --------------------------------------------------
  const structMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  const structMesh = struct.mesh(structMat);
  if (structMesh) {
    structMesh.castShadow = !low;
    structMesh.receiveShadow = true;
    group.add(structMesh);
    disposables.push(structMesh.geometry);
  }

  const awnDay = keep(awningAtlas(false));
  const awnNight = keep(awningAtlas(true));
  const awningMat = keep(new THREE.MeshStandardMaterial({ map: awnDay, roughness: 0.8, side: THREE.DoubleSide }));
  const awnGeo = mergeGeometries(awningGeos, false);
  awningGeos.forEach((g) => g.dispose());
  if (awnGeo) {
    keep(awnGeo);
    const m = new THREE.Mesh(awnGeo, awningMat);
    m.castShadow = !low;
    m.receiveShadow = true;
    group.add(m);
  }

  const signDay = keep(signAtlas(false));
  const signNight = keep(signAtlas(true));
  const signMat = keep(new THREE.MeshStandardMaterial({ map: signDay, emissiveMap: signDay, emissive: 0xffffff, emissiveIntensity: 0.25, roughness: 0.7 }));
  const signGeo = mergeGeometries(signGeos, false);
  signGeos.forEach((g) => g.dispose());
  if (signGeo) {
    keep(signGeo);
    group.add(new THREE.Mesh(signGeo, signMat));
  }

  const archDay = keep(archSign(false));
  const archNight = keep(archSign(true));
  const archMat = keep(new THREE.MeshStandardMaterial({ map: archDay, emissiveMap: archDay, emissive: 0xffffff, emissiveIntensity: 0.2, side: THREE.DoubleSide }));
  const archBoard = new THREE.Mesh(keep(new THREE.PlaneGeometry(10, 1.875)), archMat);
  archBoard.position.set(MARKET.x, GY + 4.25, archZ + 0.02);
  group.add(archBoard);
  // The same board on the inside, so it reads the right way round on the way out.
  const archBack = archBoard.clone();
  archBack.rotation.y = Math.PI;
  archBack.position.z -= 0.04;
  archMat.side = THREE.FrontSide;
  group.add(archBack);

  const propMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
  const glowMat = keep(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  const dayGroup = new THREE.Group();
  const nightGroup = new THREE.Group();
  for (const [b, mat, g] of [
    [dayProps, propMat, dayGroup],
    [nightProps, propMat, nightGroup],
    [nightGlow, glowMat, nightGroup],
  ] as const) {
    const m = b.mesh(mat);
    if (m) {
      disposables.push(m.geometry);
      g.add(m);
    }
  }
  group.add(dayGroup, nightGroup);

  // ---- Paper lanterns over the aisle, and string bulbs -------------------------
  const lanternRows = low ? 4 : 6;
  const perRow = 7;
  const lanternGeo = keep(new THREE.SphereGeometry(0.2, 12, 9));
  const lanternMat = keep(new THREE.MeshStandardMaterial({ color: 0xd8262e, emissive: 0xff2a0a, emissiveIntensity: 0.1, roughness: 0.7 }));
  const lanterns = new THREE.InstancedMesh(lanternGeo, lanternMat, lanternRows * perRow);
  const wirePts: number[] = [];
  const bulbPts: number[] = [];
  {
    const x0 = MARKET.x - 6.6;
    const x1 = MARKET.x + 6.6;
    let k = 0;
    for (let r = 0; r < lanternRows; r++) {
      const z = MARKET.z + 9 - (r * 20) / (lanternRows - 1);
      const sag = (t: number) => 4.6 - Math.sin(t * Math.PI) * 0.7;
      for (let i = 0; i < perRow; i++) {
        const t = (i + 0.5) / perRow;
        M.compose(P.set(x0 + (x1 - x0) * t, GY + sag(t) - 0.35, z), Q.identity(), S.set(1, 1.25, 1));
        lanterns.setMatrixAt(k++, M);
      }
      for (let i = 0; i < 16; i++) {
        const a = i / 16;
        const b = (i + 1) / 16;
        wirePts.push(x0 + (x1 - x0) * a, GY + sag(a), z, x0 + (x1 - x0) * b, GY + sag(b), z);
      }
      // Bulbs on the wires running along the aisle's sides, between the rows.
      if (r < lanternRows - 1) {
        const z2 = MARKET.z + 9 - ((r + 0.5) * 20) / (lanternRows - 1);
        for (let i = 0; i < 18; i++) {
          const t = i / 17;
          bulbPts.push(x0 + (x1 - x0) * t, GY + 4.9 - Math.sin(t * Math.PI) * 0.5, z2);
        }
      }
    }
    lanterns.instanceMatrix.needsUpdate = true;
    // The instances are 120 m from the origin; the default bound is the one sphere at it.
    lanterns.computeBoundingSphere();
  }
  group.add(lanterns);
  // By day the same wires carry bunting instead of lanterns.
  const flagGeo = keep(new THREE.BufferGeometry());
  flagGeo.setAttribute("position", new THREE.Float32BufferAttribute([-0.22, 0, 0, 0.22, 0, 0, 0, -0.42, 0], 3));
  flagGeo.setAttribute("normal", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  const flagsPerRow = 16;
  const bunting = new THREE.InstancedMesh(flagGeo, keep(new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide })), lanternRows * flagsPerRow);
  {
    const x0 = MARKET.x - 6.6;
    const x1 = MARKET.x + 6.6;
    const pastel = ["#ff6b8b", "#ffd23f", "#4dabff", "#7cf06b", "#ffffff", "#ff9a5a"].map((c) => new THREE.Color(c));
    let k = 0;
    for (let r = 0; r < lanternRows; r++) {
      const z = MARKET.z + 9 - (r * 20) / (lanternRows - 1);
      for (let i = 0; i < flagsPerRow; i++) {
        const t = (i + 0.5) / flagsPerRow;
        M.compose(P.set(x0 + (x1 - x0) * t, GY + 4.6 - Math.sin(t * Math.PI) * 0.7, z), Q.identity(), S.set(1, 1, 1));
        bunting.setMatrixAt(k, M);
        bunting.setColorAt(k, pastel[(k + r) % pastel.length]);
        k++;
      }
    }
    bunting.instanceMatrix.needsUpdate = true;
    bunting.computeBoundingSphere();
  }
  group.add(bunting);
  const wireGeo = keep(new THREE.BufferGeometry());
  wireGeo.setAttribute("position", new THREE.Float32BufferAttribute(wirePts, 3));
  const wires = new THREE.LineSegments(wireGeo, keep(new THREE.LineBasicMaterial({ color: 0x222222 })));
  group.add(wires);
  // Posts the wires hang from.
  for (const px of [-6.8, 6.8]) {
    for (let r = 0; r < lanternRows; r++) {
      const z = MARKET.z + 9 - (r * 20) / (lanternRows - 1);
      struct.add(box(0.1, 4.8, 0.1), "#2b2b31", archAt(MARKET.x + px, GY + 2.4, z));
    }
  }
  const postMesh = struct.mesh(structMat);
  if (postMesh) {
    disposables.push(postMesh.geometry);
    group.add(postMesh);
  }

  const dot = softDot();
  if (dot) keep(dot);
  const bulbGeo = keep(new THREE.BufferGeometry());
  bulbGeo.setAttribute("position", new THREE.Float32BufferAttribute(bulbPts, 3));
  const bulbs = new THREE.Points(
    bulbGeo,
    keep(new THREE.PointsMaterial({ color: 0xffd9a0, size: 0.45, map: dot ?? undefined, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })),
  );
  bulbs.visible = false;
  group.add(bulbs);

  const glowTex = keep(groundGlowTex());
  const groundGlow = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(26, 26)),
    keep(new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })),
  );
  groundGlow.rotation.x = -Math.PI / 2;
  groundGlow.position.set(MARKET.x, GY + 0.04, MARKET.z);
  groundGlow.visible = false;
  group.add(groundGlow);

  // ---- Vendors ---------------------------------------------------------------
  const vendorDesigns = ["harvest", "flux", "tabby"];
  const vendors = vendorSpots.map((v, i) => {
    const p = buildProceduralPilot(undefined, vendorDesigns[i % vendorDesigns.length]);
    const at = frame(v.s);
    const m = at(v.x, 0, v.z, v.face);
    p.group.applyMatrix4(m);
    group.add(p.group);
    return { p, s: v.s, phase: i * 1.7 };
  });
  // The Fortune Cat's waving paw: its own little mesh so it can wave.
  const fortune = STALLS.find((s) => s.id === "fortune")!;
  const paw = new THREE.Group();
  {
    const at = frame(fortune);
    paw.applyMatrix4(at(0.36, COUNTER_H + 0.06 + 1.0, -0.42));
    const arm = new THREE.Mesh(keep(new THREE.CapsuleGeometry(0.08, 0.26, 3, 8)), keep(new THREE.MeshStandardMaterial({ color: 0xfbfbf6, roughness: 0.6 })));
    arm.position.y = 0.16;
    paw.add(arm);
    nightGroup.add(paw);
  }

  // ---- Lanterns and balloons in the air ---------------------------------------
  const floatLantern = new THREE.InstancedMesh(
    keep(new THREE.CylinderGeometry(0.26, 0.2, 0.5, 10)),
    keep(new THREE.MeshBasicMaterial({ color: 0xffa040, toneMapped: false })),
    FLOAT_MAX,
  );
  const floatBalloon = new THREE.InstancedMesh(keep(new THREE.SphereGeometry(0.3, 12, 10)), keep(new THREE.MeshStandardMaterial({ roughness: 0.35 })), FLOAT_MAX);
  floatLantern.frustumCulled = false;
  floatBalloon.frustumCulled = false;
  floatLantern.count = 0;
  floatBalloon.count = 0;
  const balloonColors = ["#ff4d6d", "#ffd23f", "#4dabff", "#7cf06b", "#c77dff", "#ff8a3d"].map((c) => new THREE.Color(c));
  for (let i = 0; i < FLOAT_MAX; i++) floatBalloon.setColorAt(i, balloonColors[i % balloonColors.length]);
  const haloPos = new Float32Array(FLOAT_MAX * 3);
  const haloGeo = keep(new THREE.BufferGeometry());
  haloGeo.setAttribute("position", new THREE.BufferAttribute(haloPos, 3));
  haloGeo.setDrawRange(0, 0);
  const halos = new THREE.Points(
    haloGeo,
    keep(new THREE.PointsMaterial({ color: 0xff9a3a, size: 1.6, map: dot ?? undefined, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })),
  );
  halos.frustumCulled = false;
  group.add(floatLantern, floatBalloon, halos);

  interface Float {
    x: number;
    y: number;
    z: number;
    born: number;
    seed: number;
    balloon: boolean;
  }
  const floats: Float[] = [];
  let clock = 0;
  let seedN = 1;
  const launch = (x: number, y: number, z: number, balloon: boolean) => {
    if (floats.length >= FLOAT_MAX) floats.shift();
    floats.push({ x, y, z, born: clock, seed: seedN++, balloon });
  };

  // ---- Gloves (on the player) --------------------------------------------------
  const gloveRoot = new THREE.Group();
  gloveRoot.name = "market-gloves";
  group.add(gloveRoot);
  const gloveSets = {
    foam: [buildGlove("foam", false), buildGlove("foam", true)],
    glow: [buildGlove("glow", false), buildGlove("glow", true)],
  };
  for (const set of Object.values(gloveSets)) for (const g of set) {
    g.visible = false;
    gloveRoot.add(g);
  }
  const trails = [makeTrail(0xff3fd1, dot), makeTrail(0x21e6ff, dot)];
  for (const t of trails) {
    t.points.visible = false;
    gloveRoot.add(t.points);
  }
  // Clap bursts: a small pool of points that fly out and fall.
  const BURST = 60;
  const burstPos = new Float32Array(BURST * 3);
  const burstCol = new Float32Array(BURST * 3);
  const burstVel = new Float32Array(BURST * 3);
  let burstLife = 0;
  const burstGeo = keep(new THREE.BufferGeometry());
  burstGeo.setAttribute("position", new THREE.BufferAttribute(burstPos, 3));
  burstGeo.setAttribute("color", new THREE.BufferAttribute(burstCol, 3));
  const burst = new THREE.Points(
    burstGeo,
    keep(new THREE.PointsMaterial({ size: 0.22, vertexColors: true, map: dot ?? undefined, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })),
  );
  burst.frustumCulled = false;
  burst.visible = false;
  gloveRoot.add(burst);

  let gloves: GloveKind = "none";
  let hands: { left: THREE.Object3D | null; right: THREE.Object3D | null } = { left: null, right: null };
  let handsRoot: THREE.Object3D | null = null;
  let handScan = 0;
  const handPos = [new THREE.Vector3(), new THREE.Vector3()];
  const tmp = new THREE.Vector3();
  let walkPhase = 0;
  const lastPlayer = new THREE.Vector3();

  const clap = () => {
    if (gloves === "none") return;
    const mid = tmp.copy(handPos[0]).add(handPos[1]).multiplyScalar(0.5);
    const glow = gloves === "glow";
    const palette = glow ? [new THREE.Color(0x21e6ff), new THREE.Color(0xff3fd1), new THREE.Color(0xffffff)] : [new THREE.Color(0xffd23f), new THREE.Color(0x2f6fdb), new THREE.Color(0xff4d6d), new THREE.Color(0x7cf06b)];
    for (let i = 0; i < BURST; i++) {
      burstPos[i * 3] = mid.x;
      burstPos[i * 3 + 1] = mid.y;
      burstPos[i * 3 + 2] = mid.z;
      const a = Math.random() * Math.PI * 2;
      const u = Math.random() * 2 - 1;
      const sp = 2 + Math.random() * 3;
      const r = Math.sqrt(1 - u * u);
      burstVel[i * 3] = Math.cos(a) * r * sp;
      burstVel[i * 3 + 1] = Math.abs(u) * sp + 1.5;
      burstVel[i * 3 + 2] = Math.sin(a) * r * sp;
      const c = palette[i % palette.length];
      burstCol[i * 3] = c.r;
      burstCol[i * 3 + 1] = c.g;
      burstCol[i * 3 + 2] = c.b;
    }
    (burstGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (burstGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    burstLife = 1.4;
    burst.visible = true;
    (burst.material as THREE.PointsMaterial).size = glow ? 0.26 : 0.18;
    host.sound?.("clap");
  };

  const setGloves = (k: GloveKind) => {
    gloves = k;
    for (const [kind, set] of Object.entries(gloveSets)) for (const g of set) g.visible = kind === k;
    for (const t of trails) {
      t.points.visible = k === "glow";
      t.age.fill(99);
      t.col.fill(0);
      t.last.set(1e9, 0, 0);
    }
  };

  // ---- Talking -----------------------------------------------------------------
  let night = false;
  let said = 0;
  let near: Stall | null = null;
  const nearScratch = new THREE.Vector3();

  const act = (p: THREE.Vector3): boolean => {
    const s = nearestStall(p.x, p.z);
    if (!s) return false;
    const side = night ? s.night : s.day;
    said++;
    switch (s.id) {
      case "gloves": {
        const want: GloveKind = night ? "glow" : "foam";
        if (gloves === want) {
          setGloves("none");
          host.say(GLOVE_LINES.off, side.emoji);
        } else {
          setGloves(want);
          host.say(want === "glow" ? GLOVE_LINES.glowOn : GLOVE_LINES.foamOn, side.emoji);
          host.sound?.("chime");
        }
        break;
      }
      case "lanterns": {
        const at = frame(s);
        nearScratch.set(0, 0, 0).applyMatrix4(at(0, 1.6, 1.2));
        launch(nearScratch.x, nearScratch.y, nearScratch.z, !night);
        host.say(night ? "Your lantern drifts up over the city. Make a wish." : "You let a balloon go. It is free now. It has a whole life ahead of it.", side.emoji);
        host.sound?.("pop");
        break;
      }
      case "fortune":
        host.say(pickLine(night ? FORTUNE_LINES : ADVICE_LINES, said * 7 + Math.floor(clock)), side.emoji);
        host.sound?.("chime");
        break;
      default: {
        const lines = FOOD_LINES[s.id as keyof typeof FOOD_LINES];
        host.say(pickLine(night ? lines.night : lines.day, said + Math.floor(clock / 3)), side.emoji);
        host.sound?.("pop");
      }
    }
    return true;
  };

  const applyNight = (n: boolean) => {
    night = n;
    dayGroup.visible = !n;
    nightGroup.visible = n;
    bulbs.visible = n;
    groundGlow.visible = n;
    awningMat.map = n ? awnNight : awnDay;
    awningMat.needsUpdate = true;
    signMat.map = n ? signNight : signDay;
    signMat.emissiveMap = signMat.map;
    signMat.emissiveIntensity = n ? 1.1 : 0.25;
    signMat.needsUpdate = true;
    archMat.map = n ? archNight : archDay;
    archMat.emissiveMap = archMat.map;
    archMat.emissiveIntensity = n ? 1.2 : 0.2;
    archMat.needsUpdate = true;
    lanternMat.emissiveIntensity = n ? 1.1 : 0.1;
    lanterns.visible = n;
    bunting.visible = !n;
  };
  applyNight(false);

  const spawn = new THREE.Vector3(SPAWN.x, GY, SPAWN.z);
  const entrance = new THREE.Vector3(MARKET.x, GY, MARKET.z + MARKET_HALF + 2);
  let ambientT = 2;

  let lastVisible = false;
  const update: NightMarket["update"] = (dt, player, o) => {
    lastVisible = o.handsVisible;
    if (o.night !== night) applyNight(o.night);
    clock += dt;
    const awake = Math.hypot(player.x - MARKET.x, player.z - MARKET.z) < MARKET_WAKE_R;

    near = awake ? nearestStall(player.x, player.z) : null;

    // Gloves follow the hands wherever you are.
    if (gloves !== "none") {
      handScan -= dt;
      if (o.hands !== handsRoot || handScan <= 0) {
        handsRoot = o.hands;
        hands = o.hands ? findHands(o.hands) : { left: null, right: null };
        handScan = 2;
      }
      const moved = player.distanceTo(lastPlayer);
      walkPhase += Math.min(moved, 1) * 3.2;
      const fx = Math.sin(o.yaw);
      const fz = Math.cos(o.yaw);
      for (let i = 0; i < 2; i++) {
        const bone = i === 0 ? hands.left : hands.right;
        if (bone) bone.getWorldPosition(handPos[i]);
        else {
          // No hand bones (a procedural body): hang them at the sides with a swing.
          const side = i === 0 ? 1 : -1;
          const swing = Math.sin(walkPhase + i * Math.PI) * 0.25;
          handPos[i].set(player.x + fz * side * 0.42 + fx * swing, player.y + 0.95, player.z - fx * side * 0.42 + fz * swing);
        }
        const g = gloveSets[gloves][i];
        g.visible = o.handsVisible;
        g.position.copy(handPos[i]);
        g.rotation.set(0, o.yaw, 0);
      }
      if (gloves === "glow") {
        for (let i = 0; i < 2; i++) {
          const t = trails[i];
          t.points.visible = o.handsVisible;
          for (let k = 0; k < TRAIL; k++) t.age[k] += dt;
          if (t.last.distanceToSquared(handPos[i]) > 0.012) {
            t.head = (t.head + 1) % TRAIL;
            t.pos[t.head * 3] = handPos[i].x;
            t.pos[t.head * 3 + 1] = handPos[i].y + 0.15;
            t.pos[t.head * 3 + 2] = handPos[i].z;
            t.age[t.head] = 0;
            t.last.copy(handPos[i]);
          }
          for (let k = 0; k < TRAIL; k++) {
            const f = Math.max(0, 1 - t.age[k] / 0.9);
            t.col[k * 3] = t.color.r * f;
            t.col[k * 3 + 1] = t.color.g * f;
            t.col[k * 3 + 2] = t.color.b * f;
          }
          (t.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
          (t.points.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
        }
      }
    }
    lastPlayer.copy(player);
    if (burstLife > 0) {
      burstLife -= dt;
      for (let i = 0; i < BURST; i++) {
        burstVel[i * 3 + 1] -= 9 * dt;
        burstPos[i * 3] += burstVel[i * 3] * dt;
        burstPos[i * 3 + 1] += burstVel[i * 3 + 1] * dt;
        burstPos[i * 3 + 2] += burstVel[i * 3 + 2] * dt;
      }
      (burstGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      if (burstLife <= 0) burst.visible = false;
    }

    if (!awake && !floats.length) return;

    // Vendors sway; the Fortune Cat waves.
    if (awake) {
      for (const v of vendors) v.p.group.rotation.z = Math.sin(clock * 1.3 + v.phase) * 0.03;
      paw.rotation.x = Math.sin(clock * 4) * 0.5 - 0.3;
      // Other shoppers' lanterns, at night.
      if (night) {
        ambientT -= dt;
        if (ambientT <= 0) {
          ambientT = AMBIENT_EVERY * (0.6 + Math.random() * 0.8);
          launch(MARKET.x + (Math.random() - 0.5) * 10, GY + 2, MARKET.z + (Math.random() - 0.5) * 18, false);
        }
      }
    }

    // Floats.
    while (floats.length && clock - floats[0].born > FLOAT_LIFE) floats.shift();
    let nl = 0;
    let nb = 0;
    for (const f of floats) {
      const q = floatAt(f.x, f.y, f.z, clock - f.born, f.seed, f.balloon);
      const sc = Math.max(0.001, q.fade);
      if (f.balloon) {
        M.compose(P.set(q.x, q.y, q.z), Q.identity(), S.set(sc * 0.9, sc * 1.1, sc * 0.9));
        floatBalloon.setMatrixAt(nb, M);
        floatBalloon.setColorAt(nb, balloonColors[f.seed % balloonColors.length]);
        nb++;
      } else {
        M.compose(P.set(q.x, q.y, q.z), Q.identity(), S.set(sc, sc, sc));
        floatLantern.setMatrixAt(nl, M);
        haloPos[nl * 3] = q.x;
        haloPos[nl * 3 + 1] = q.y;
        haloPos[nl * 3 + 2] = q.z;
        nl++;
      }
    }
    floatLantern.count = nl;
    floatBalloon.count = nb;
    floatLantern.instanceMatrix.needsUpdate = true;
    floatBalloon.instanceMatrix.needsUpdate = true;
    if (floatBalloon.instanceColor) floatBalloon.instanceColor.needsUpdate = true;
    haloGeo.setDrawRange(0, nl);
    (haloGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  };

  return {
    group,
    boxes,
    snowMaterials: [structMat, awningMat],
    spawn,
    spawnYaw: SPAWN.yaw,
    entrance,
    act,
    clap() {
      if (gloves === "none") return;
      clap();
      host.say(gloves === "glow" ? GLOVE_LINES.clapGlow : GLOVE_LINES.clapFoam, gloves === "glow" ? "🧤" : "🖐️");
    },
    takeOffGloves() {
      if (gloves === "none") return;
      setGloves("none");
      host.say(GLOVE_LINES.off, "🧤");
    },
    gloves: () => gloves,
    ui: () => {
      const side = near ? (night ? near.night : near.day) : null;
      return {
        night,
        inside: inMarket(lastPlayer.x, lastPlayer.z, 2),
        gloves,
        near: near && side ? { id: near.id, name: side.name, emoji: side.emoji, verb: near.id === "gloves" && gloves === (night ? "glow" : "foam") ? "Take the gloves off" : side.verb } : null,
      };
    },
    update,
    debug: () => {
      const bones: string[] = [];
      handsRoot?.traverse((o) => {
        if ((o as THREE.Bone).isBone && bones.length < 80) bones.push(o.name);
      });
      return { night, floats: floats.length, gloves, handBones: (hands.left ? 1 : 0) + (hands.right ? 1 : 0), handsVisible: lastVisible, bones };
    },
    release(n = 6) {
      const s = STALLS.find((x) => x.id === "lanterns")!;
      for (let i = 0; i < n; i++) launch(s.x - 2 + Math.random() * 4, GY + 2 + Math.random(), s.z - 4 + Math.random() * 8, !night);
      // Spread them out in time so a still shows a column, not a clump.
      floats.slice(-n).forEach((f, i) => (f.born -= i * 3));
    },
    dispose() {
      group.removeFromParent();
      for (const d of disposables) d.dispose();
      for (const v of vendors) v.p.group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.geometry.dispose();
      });
      for (const set of Object.values(gloveSets)) for (const g of set) g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.geometry.dispose();
          (m.material as THREE.Material).dispose();
        }
      });
      for (const t of trails) {
        t.points.geometry.dispose();
        (t.points.material as THREE.Material).dispose();
      }
      floatLantern.dispose();
      floatBalloon.dispose();
      lanterns.dispose();
      bunting.dispose();
    },
  };
}

/** One collision box per stall: counter, back and roof. */
function stallBox(s: Stall): WorldBox {
  const fx = Math.sin(s.face);
  const fz = Math.cos(s.face);
  // Corners of the stall footprint in world space.
  const pts: Array<[number, number]> = [];
  for (const [lx, lz] of [
    [-STALL_W / 2, 0],
    [STALL_W / 2, 0],
    [-STALL_W / 2, -STALL_D - 0.1],
    [STALL_W / 2, -STALL_D - 0.1],
  ]) {
    // Local x is along (fz, -fx) rotated: x axis of frame = (cos face, -sin face).
    pts.push([s.x + lx * Math.cos(s.face) + lz * fx, s.z - lx * Math.sin(s.face) + lz * fz]);
  }
  const xs = pts.map((p) => p[0]);
  const zs = pts.map((p) => p[1]);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs), base: 0, height: 3.0 };
}
