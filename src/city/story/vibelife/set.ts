/**
 * Vibe Life's set: every prop the season needs after Episode 1, dressed per
 * frame from the cut's clock.
 *
 * A cut's `tick` calls `dress(a, t, { ...what this shot needs })`. Anything
 * the spec leaves out is hidden, so a cut never inherits a prop from the one
 * before it, and a seek lands every prop exactly where the clock says. That
 * is the whole contract, and it is why none of these props keep state.
 *
 * Most of the season plays on Colony Beach, the north beach where Episode 1
 * happened (Vibey woke at 0, -198 with the open sea to the north, -z). The
 * colony's buildings stand where they were built in Episode 2 and are frozen
 * where the Grand Inspector stamped them in Episode 3.
 *
 * No PointLights anywhere (a light changes every shader's key and recompiles
 * the city): glows are additive sprites, and small meshes opt out of Glitch
 * Guard's culling with `userData.alwaysDraw`.
 */
import * as THREE from "three";
import { beachHeightAt } from "@/city/ocean";
import { softDot } from "@/city/softDot";
import type { CueApi, Vec3 } from "../script";

// ---- Where things stand on Colony Beach ---------------------------------------

export const gy = (x: number, z: number) => (beachHeightAt(x, z) ?? 0) + 0.02;
/** A spot on the ground (world x, z), `up` metres above it. */
export const g = (x: number, z: number, up = 0): Vec3 => [x, gy(x, z) + up, z];

export const SPOT = {
  vibey: g(0, -198),
  lamp: g(2.6, -199.6),
  house: g(-5.2, -202.6),
  toad: g(-12.5, -195.5),
  barn: g(13.5, -199),
  bone: g(-18, -200.5),
  shop: g(8.5, -192.5),
  spire: g(21, -191),
  notice: g(-3.4, -200.2),
} as const;

export type Building = "toad" | "barn" | "bone" | "shop" | "spire";

// ---- Small helpers -------------------------------------------------------------

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const ease = (v: number) => {
  const k = clamp01(v);
  return k * k * (3 - 2 * k);
};
/** A grow with a little overshoot, like something popping into being. */
export const pop = (v: number) => {
  const k = clamp01(v);
  return k < 1 ? ease(k) * (1 + Math.sin(k * Math.PI) * 0.22) : 1;
};
/** 0 before `a`, 1 after `a + d`, eased between. */
export const ramp = (t: number, a: number, d = 1) => ease((t - a) / d);

const std = (color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra });

function mesh(g: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = o.receiveShadow = true;
  o.userData.alwaysDraw = true;
  g.add(o);
  return o;
}
const box = (g: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) =>
  mesh(g, new THREE.BoxGeometry(w, h, d), m, x, y, z);

function glow(color: number, size: number, opacity = 0) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
  s.scale.setScalar(size);
  s.userData.alwaysDraw = true;
  return s;
}
const setOpacity = (s: THREE.Sprite, o: number) => {
  (s.material as THREE.SpriteMaterial).opacity = o;
  s.visible = o > 0.003;
};

function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const c = cv.getContext("2d")!;
  draw(c);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A wobbly crayon stroke. */
function crayon(c: CanvasRenderingContext2D, pts: Array<[number, number]>, color: string, width = 6, close = false) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = c.lineJoin = "round";
  for (let pass = 0; pass < 3; pass++) {
    c.globalAlpha = 0.55;
    c.beginPath();
    pts.forEach(([x, y], i) => {
      const jx = x + Math.sin(i * 3.1 + pass * 1.7) * 1.6;
      const jy = y + Math.cos(i * 2.3 + pass * 2.1) * 1.6;
      if (i === 0) c.moveTo(jx, jy);
      else c.lineTo(jx, jy);
    });
    if (close) c.closePath();
    c.stroke();
  }
  c.globalAlpha = 1;
}

// ---- The props ------------------------------------------------------------------

interface Frozen {
  group: THREE.Group;
  ice: THREE.Mesh;
}

interface Set {
  root: THREE.Group;
  lamp: Frozen & { head: THREE.MeshStandardMaterial; halo: THREE.Sprite };
  house: Frozen & { flag: THREE.Mesh };
  buildings: Record<Building, Frozen & { glow?: THREE.Sprite }>;
  notice: THREE.Group;
  bureau: THREE.Group & { userData: { lights: THREE.Sprite[]; engines: THREE.Sprite[]; window: THREE.Sprite } };
  barge: THREE.Group;
  clipboard: THREE.Group;
  cap: THREE.Group;
  stamps: THREE.Sprite[];
  snow: THREE.Points;
  spark: THREE.Sprite;
  sparkCore: THREE.Sprite;
  flash: THREE.Sprite;
  box: THREE.Group & { userData: { lid: THREE.Object3D; drawing: THREE.Mesh } };
  monolith: THREE.Group & { userData: { halo: THREE.Sprite } };
  cardboard: THREE.Group & { userData: { pieces: THREE.Object3D[]; robot: THREE.Group } };
  jar: THREE.Group & { userData: { glow: THREE.Sprite; core: THREE.Sprite } };
  pile: THREE.Group;
  burst: THREE.Group;
  tiny: THREE.Group;
  egg: THREE.Group & { userData: { top: THREE.Object3D; bottom: THREE.Object3D; glow: THREE.Sprite } };
  floe: THREE.Group;
}
let set: Set | null = null;

const iceMat = () =>
  new THREE.MeshStandardMaterial({ color: 0xcdeeff, roughness: 0.08, metalness: 0.05, transparent: true, opacity: 0, emissive: 0x3a8fd0, emissiveIntensity: 0.35, depthWrite: false });

function iceShell(g: THREE.Group, w: number, h: number, d: number) {
  const ice = new THREE.Mesh(new THREE.BoxGeometry(w, h, d, 2, 3, 2), iceMat());
  // Rough the box up so it reads as ice, not glass.
  const p = ice.geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const k = Math.sin(i * 12.9898) * 43758.5453;
    const r = (k - Math.floor(k) - 0.5) * 0.22;
    p.setXYZ(i, p.getX(i) * (1 + r), p.getY(i) * (1 + r * 0.6), p.getZ(i) * (1 - r));
  }
  ice.geometry.computeVertexNormals();
  ice.position.y = h / 2 - 0.05;
  ice.userData.alwaysDraw = true;
  ice.renderOrder = 2;
  g.add(ice);
  return ice;
}

function makeLamp() {
  const group = new THREE.Group();
  const pole = std(0x3a3f4a, { metalness: 0.4 });
  box(group, 0.12, 2.4, 0.12, pole, 0, 1.2, 0).rotation.z = 0.04;
  box(group, 0.5, 0.08, 0.12, pole, 0.18, 2.42, 0);
  const head = std(0xffd88a, { emissive: 0xffc35a, emissiveIntensity: 0 });
  mesh(group, new THREE.SphereGeometry(0.22, 16, 12), head, 0.4, 2.22, 0);
  const halo = glow(0xffcf7a, 3.2);
  halo.position.set(0.4, 2.22, 0);
  group.add(halo);
  const ice = iceShell(group, 1.3, 3.1, 0.9);
  ice.position.x = 0.15;
  group.rotation.y = -Math.PI / 2;
  return { group, head, halo, ice };
}

function makeHouse() {
  const group = new THREE.Group();
  box(group, 2.2, 1.6, 2, std(0xffa64d), 0, 0.8, 0);
  const roof = mesh(group, new THREE.ConeGeometry(1.75, 1.1, 4), std(0xd9483b), 0, 2.15, 0);
  roof.rotation.y = Math.PI / 4;
  box(group, 0.6, 1, 0.06, std(0x6b3e1f), 0.4, 0.5, 1.02);
  box(group, 0.45, 0.45, 0.06, std(0xbfe6ff, { emissive: 0x9fd0ff, emissiveIntensity: 0.4 }), -0.55, 0.95, 1.02);
  box(group, 0.05, 1.3, 0.05, std(0xdddddd), -0.8, 3.1, -0.6);
  const flag = box(group, 0.62, 0.36, 0.02, std(0x2dd4a8, { side: THREE.DoubleSide }), -0.48, 3.55, -0.6);
  const slide = box(group, 0.5, 0.06, 2.1, std(0xffd23f), 1.85, 0.75, 0.1);
  slide.rotation.set(-0.62, Math.PI / 2, 0);
  const ice = iceShell(group, 3.4, 3.4, 2.9);
  group.rotation.y = 0.25;
  return { group, flag, ice };
}

/** Toadstool's tower: two mushrooms, one on top of the other's shoulder. */
function makeToad() {
  const group = new THREE.Group();
  const stem = std(0xf3ead8);
  const cap = std(0xe8453c, { roughness: 0.55 });
  const dot = std(0xffffff);
  mesh(group, new THREE.CylinderGeometry(0.55, 0.8, 4.2, 14), stem, 0, 2.1, 0);
  const c1 = mesh(group, new THREE.SphereGeometry(2.1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), cap, 0, 4.0, 0);
  c1.scale.y = 0.75;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const r = i % 2 ? 1.45 : 0.9;
    mesh(group, new THREE.SphereGeometry(0.2, 8, 6), dot, Math.cos(a) * r, 4.0 + (2.1 - r) * 0.55 + 0.25, Math.sin(a) * r);
  }
  mesh(group, new THREE.CylinderGeometry(0.3, 0.4, 2.2, 10), stem, 1.7, 1.1, 0.6);
  const c2 = mesh(group, new THREE.SphereGeometry(1.0, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), std(0xffb347), 1.7, 2.15, 0.6);
  c2.scale.y = 0.7;
  box(group, 0.5, 0.8, 0.06, std(0x6b3e1f), 0, 0.4, 0.6);
  const w = glow(0xffd88a, 1.4, 0.6);
  w.position.set(0, 2.6, 0.62);
  group.add(w);
  const ice = iceShell(group, 5, 6.2, 5);
  return { group, ice, glow: w };
}

/** Cow's barn: red, white trim, and a milk bottle on the roof. */
function makeBarn() {
  const group = new THREE.Group();
  box(group, 4.2, 2.8, 3.4, std(0xb8322a), 0, 1.4, 0);
  const roofGeo = new THREE.CylinderGeometry(2.4, 2.4, 3.6, 3, 1);
  const roof = mesh(group, roofGeo, std(0x5a5f66, { roughness: 0.6 }), 0, 3.4, 0);
  roof.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  roof.scale.set(1, 1, 0.55);
  const trim = std(0xf4f1ea);
  box(group, 1.5, 2, 0.08, trim, 0, 1, 1.72);
  box(group, 1.3, 1.8, 0.1, std(0x8a241e), 0, 0.95, 1.74);
  box(group, 0.1, 1.8, 0.12, trim, 0, 0.95, 1.8).rotation.z = 0.72;
  box(group, 0.1, 1.8, 0.12, trim, 0, 0.95, 1.8).rotation.z = -0.72;
  mesh(group, new THREE.CylinderGeometry(0.42, 0.42, 1.1, 14), std(0xffffff, { roughness: 0.3 }), 1.3, 4.6, 0);
  mesh(group, new THREE.CylinderGeometry(0.2, 0.32, 0.4, 12), std(0xffffff, { roughness: 0.3 }), 1.3, 5.35, 0);
  mesh(group, new THREE.CylinderGeometry(0.22, 0.22, 0.12, 12), std(0x2d8cff), 1.3, 5.6, 0);
  const ice = iceShell(group, 5.6, 6, 4.6);
  return { group, ice };
}

/** Pug's house is a bone. A very large bone. */
function makeBone() {
  const group = new THREE.Group();
  const b = std(0xf6eedc, { roughness: 0.5 });
  const shaft = mesh(group, new THREE.CylinderGeometry(0.75, 0.75, 5.2, 16), b, 0, 1.3, 0);
  shaft.rotation.z = Math.PI / 2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) mesh(group, new THREE.SphereGeometry(1.0, 16, 12), b, sx * 2.7, 1.3 + sz * 0.6, sz * 0.25);
  // A door in the middle, because it is a house.
  box(group, 0.7, 1.0, 0.1, std(0x6b3e1f), 0, 1.0, 0.72);
  mesh(group, new THREE.SphereGeometry(0.06, 8, 6), std(0xffd23f, { metalness: 0.6 }), 0.22, 1.0, 0.8);
  const ice = iceShell(group, 8.2, 3.6, 3);
  return { group, ice };
}

/** Scrap's workshop: a tin shed with a brass telescope through the roof. */
function makeShop() {
  const group = new THREE.Group();
  box(group, 3.4, 2.4, 2.8, std(0x8d96a0, { metalness: 0.5, roughness: 0.45 }), 0, 1.2, 0);
  box(group, 3.7, 0.15, 3.1, std(0x5d646c, { metalness: 0.5 }), 0, 2.45, 0);
  const brass = std(0xc9a243, { metalness: 0.8, roughness: 0.3 });
  const tube = mesh(group, new THREE.CylinderGeometry(0.28, 0.4, 3.6, 14), brass, 0.4, 3.6, -0.2);
  tube.rotation.set(-0.5, 0, -0.35);
  mesh(group, new THREE.TorusGeometry(0.33, 0.06, 8, 16), brass, 1.0, 5.15, -1.05).rotation.x = 1.1;
  box(group, 0.8, 1.6, 0.06, std(0x40464d), -0.9, 0.8, 1.41);
  const w = glow(0xffc77a, 1.3, 0.55);
  w.position.set(0.8, 1.4, 1.45);
  group.add(w);
  box(group, 0.7, 0.5, 0.05, std(0xffe2a8, { emissive: 0xffb84d, emissiveIntensity: 0.8 }), 0.8, 1.4, 1.42);
  const ice = iceShell(group, 4.4, 5.8, 3.8);
  return { group, ice, glow: w };
}

/** The Wizard's spire, the tallest thing on the beach. */
function makeSpire() {
  const group = new THREE.Group();
  const stone = std(0x6f6a8f, { roughness: 0.85 });
  mesh(group, new THREE.CylinderGeometry(1.0, 1.5, 7.5, 10), stone, 0, 3.75, 0);
  mesh(group, new THREE.ConeGeometry(1.6, 3.4, 10), std(0x5b3fb3, { roughness: 0.5 }), 0, 9.2, 0);
  mesh(group, new THREE.SphereGeometry(0.25, 10, 8), std(0xffe9a8, { emissive: 0xffd36b, emissiveIntensity: 1.5 }), 0, 11.05, 0);
  for (const y of [2.4, 5.2]) box(group, 0.5, 0.8, 0.1, std(0xd8c9ff, { emissive: 0xa78bfa, emissiveIntensity: 1.2 }), 0, y, 1.3 - y * 0.04);
  const w = glow(0xa78bfa, 3.2, 0.5);
  w.position.set(0, 11.05, 0);
  group.add(w);
  const ice = iceShell(group, 3.6, 11.8, 3.6);
  return { group, ice, glow: w };
}

function makeNotice() {
  const group = new THREE.Group();
  const wood = std(0x7a5532);
  box(group, 0.1, 1.6, 0.1, wood, 0, 0.8, 0);
  const tex = canvasTex(512, 384, (c) => {
    c.fillStyle = "#f1ede2";
    c.fillRect(0, 0, 512, 384);
    c.strokeStyle = "#1d2633";
    c.lineWidth = 10;
    c.strokeRect(14, 14, 484, 356);
    c.fillStyle = "#1d2633";
    c.textAlign = "center";
    c.font = "900 64px Georgia, serif";
    c.fillText("NOTICE", 256, 92);
    c.font = "700 34px Georgia, serif";
    c.fillText("ALL BUILDING", 256, 160);
    c.fillText("REQUIRES A PERMIT", 256, 204);
    c.font = "italic 26px Georgia, serif";
    c.fillText("By order of the Bureau", 256, 268);
    c.fillStyle = "#b3262a";
    c.font = "900 30px Georgia, serif";
    c.fillText("FORM 1-A  ·  NO EXCEPTIONS", 256, 330);
  });
  const board = mesh(group, new THREE.BoxGeometry(1.1, 0.82, 0.04), [wood, wood, wood, wood, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }), wood] as unknown as THREE.Material, 0, 1.55, 0.04);
  board.rotation.z = -0.05;
  return group;
}

/** The Bureau: an ice ship the size of a neighbourhood, a wedge pointed at you. */
function makeBureau() {
  const group = new THREE.Group() as Set["bureau"];
  const hull = std(0x7b8ea3, { roughness: 0.35, metalness: 0.25, emissive: 0x0d1a2a, emissiveIntensity: 0.4 });
  const dark = std(0x2f3a48, { roughness: 0.5, metalness: 0.3 });
  // The wedge: a flat triangle, nose toward -z, extruded thin.
  const shape = new THREE.Shape();
  shape.moveTo(0, -90);
  shape.lineTo(46, 60);
  shape.lineTo(-46, 60);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 9, bevelEnabled: true, bevelThickness: 3, bevelSize: 3, bevelSegments: 1 });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 4.5, 0);
  const w1 = mesh(group, geo, hull, 0, 0, 0);
  w1.castShadow = false;
  // A second, smaller layer on top, then the tower at the stern.
  const top = mesh(group, geo.clone(), hull, 0, 9, 10);
  top.scale.set(0.62, 0.7, 0.62);
  top.castShadow = false;
  box(group, 34, 7, 12, dark, 0, 21, 44).castShadow = false;
  box(group, 22, 9, 8, hull, 0, 28, 46).castShadow = false;
  box(group, 30, 2, 3, dark, 0, 33.5, 46).castShadow = false;
  // Its one window, long and cold, where the Inspector reads.
  const win = glow(0xbfe4ff, 26, 0);
  win.scale.set(30, 3.2, 1);
  win.position.set(0, 28.5, 41.6);
  group.add(win);
  const lights: THREE.Sprite[] = [];
  for (let i = 0; i < 26; i++) {
    const k = i / 25;
    const z = -80 + k * 132;
    const half = (46 * (z + 90)) / 150;
    for (const sx of [-1, 1]) {
      const s = glow(0x9fd8ff, 2.6, 0);
      s.position.set(sx * half * 0.92, -7.9, z);
      group.add(s);
      lights.push(s);
    }
  }
  for (let i = 0; i < 6; i++) {
    const s = glow(0x9fd8ff, 7, 0);
    s.position.set(-10 + (i % 3) * 10, -8, -20 + Math.floor(i / 3) * 40);
    group.add(s);
    lights.push(s);
  }
  const engines: THREE.Sprite[] = [];
  for (let i = 0; i < 5; i++) {
    const s = glow(0x7fc8ff, 14, 0);
    s.position.set(-24 + i * 12, 6, 64);
    group.add(s);
    engines.push(s);
  }
  group.userData = { lights, engines, window: win };
  group.traverse((o) => (o.userData.alwaysDraw = true));
  return group;
}

function makeBarge() {
  const group = new THREE.Group();
  const ice = std(0xdff2ff, { roughness: 0.25, emissive: 0x2a6a9a, emissiveIntensity: 0.15 });
  const slab = mesh(group, new THREE.CylinderGeometry(4.2, 3.6, 0.7, 7), ice, 0, 0.1, 0);
  slab.scale.z = 1.7;
  box(group, 0.25, 1.2, 0.25, std(0x2f3a48), 0, 1.0, -5.8);
  const lamp = glow(0x9fd8ff, 2.2, 0.9);
  lamp.position.set(0, 1.8, -5.8);
  group.add(lamp);
  return group;
}

function makeClipboard() {
  const group = new THREE.Group();
  box(group, 0.5, 0.68, 0.04, std(0x8a5a32), 0, 0, 0);
  const tex = canvasTex(128, 160, (c) => {
    c.fillStyle = "#f7f5ee";
    c.fillRect(0, 0, 128, 160);
    c.fillStyle = "#3a4250";
    for (let i = 0; i < 9; i++) c.fillRect(14, 22 + i * 14, 70 + ((i * 37) % 30), 4);
    c.strokeStyle = "#b3262a";
    c.lineWidth = 5;
    c.strokeRect(84, 110, 34, 34);
    c.beginPath();
    c.moveTo(88, 114);
    c.lineTo(114, 140);
    c.moveTo(114, 114);
    c.lineTo(88, 140);
    c.stroke();
  });
  mesh(group, new THREE.PlaneGeometry(0.44, 0.58), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }), 0, -0.02, 0.025);
  box(group, 0.2, 0.06, 0.06, std(0xc0c4cc, { metalness: 0.8 }), 0, 0.33, 0.03);
  return group;
}

/** The Inspector's peaked cap. */
function makeCap() {
  const group = new THREE.Group();
  const black = std(0x1a1e26, { roughness: 0.45 });
  mesh(group, new THREE.CylinderGeometry(0.2, 0.17, 0.12, 16), black, 0, 0.06, 0);
  mesh(group, new THREE.CylinderGeometry(0.24, 0.24, 0.03, 16), black, 0, 0.12, 0.01);
  const visor = mesh(group, new THREE.CylinderGeometry(0.16, 0.16, 0.015, 16, 1, false, -Math.PI / 2, Math.PI), black, 0, 0.02, 0.1);
  visor.rotation.x = 0.25;
  box(group, 0.1, 0.06, 0.02, std(0xc0c4cc, { metalness: 0.9, roughness: 0.2 }), 0, 0.08, 0.2);
  return group;
}

let deniedTex: THREE.Texture | null = null;
function stampTex() {
  if (deniedTex) return deniedTex;
  deniedTex = canvasTex(512, 200, (c) => {
    c.clearRect(0, 0, 512, 200);
    c.strokeStyle = "#e0262f";
    c.fillStyle = "#e0262f";
    c.lineWidth = 14;
    c.strokeRect(14, 14, 484, 172);
    c.lineWidth = 4;
    c.strokeRect(30, 30, 452, 140);
    c.font = "900 112px Impact, 'Arial Black', sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText("DENIED", 256, 104);
    // Ink that did not take.
    c.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 260; i++) {
      const x = (Math.sin(i * 91.7) * 0.5 + 0.5) * 512;
      const y = (Math.cos(i * 47.3) * 0.5 + 0.5) * 200;
      c.globalAlpha = 0.35 + (i % 5) * 0.12;
      c.beginPath();
      c.arc(x, y, 1 + (i % 4), 0, Math.PI * 2);
      c.fill();
    }
  });
  return deniedTex;
}

function makeSnow() {
  const N = 3200;
  const pos = new Float32Array(N * 3);
  const seed = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const r = (k: number) => {
      const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
      return v - Math.floor(v);
    };
    seed[i * 3] = r(1);
    seed[i * 3 + 1] = r(2);
    seed[i * 3 + 2] = r(3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.userData.seed = seed;
  const m = new THREE.PointsMaterial({ map: softDot(), color: 0xffffff, size: 0.16, transparent: true, opacity: 0, depthWrite: false, sizeAttenuation: true });
  const p = new THREE.Points(geo, m);
  p.frustumCulled = false;
  return p;
}

function makeBox() {
  const group = new THREE.Group() as Set["box"];
  const card = std(0xc29a62, { roughness: 0.95 });
  box(group, 0.9, 0.05, 0.7, card, 0, 0.025, 0);
  box(group, 0.9, 0.5, 0.05, card, 0, 0.25, 0.33);
  box(group, 0.9, 0.5, 0.05, card, 0, 0.25, -0.33);
  box(group, 0.05, 0.5, 0.7, card, 0.43, 0.25, 0);
  box(group, 0.05, 0.5, 0.7, card, -0.43, 0.25, 0);
  const lid = new THREE.Group();
  lid.position.set(0, 0.5, -0.35);
  box(lid, 0.9, 0.04, 0.7, card, 0, 0, 0.35);
  group.add(lid);
  const tex = canvasTex(512, 384, (c) => {
    c.fillStyle = "#f4efe2";
    c.fillRect(0, 0, 512, 384);
    // A little robot, a little house, a lamp, a sun. And a footprint for a signature.
    crayon(c, [[150, 150], [250, 150], [250, 250], [150, 250]], "#1fb89a", 9, true);
    crayon(c, [[165, 95], [235, 95], [235, 150], [165, 150]], "#1fb89a", 9, true);
    crayon(c, [[200, 95], [200, 60]], "#1fb89a", 6);
    c.fillStyle = "#ffd23f";
    c.beginPath();
    c.arc(200, 54, 9, 0, Math.PI * 2);
    c.fill();
    crayon(c, [[183, 118], [186, 121]], "#222", 8);
    crayon(c, [[215, 118], [218, 121]], "#222", 8);
    crayon(c, [[184, 136], [200, 142], [216, 136]], "#222", 4);
    crayon(c, [[150, 180], [110, 140]], "#1fb89a", 6);
    crayon(c, [[250, 180], [292, 138]], "#1fb89a", 6);
    crayon(c, [[180, 210], [200, 200], [220, 210]], "#ffb000", 7);
    crayon(c, [[320, 300], [320, 210], [400, 210], [400, 300]], "#ff8a2a", 8);
    crayon(c, [[310, 214], [360, 160], [410, 214]], "#e0362f", 8);
    crayon(c, [[60, 300], [60, 180], [90, 180]], "#444", 6);
    c.fillStyle = "#ffd23f";
    c.beginPath();
    c.arc(96, 186, 12, 0, Math.PI * 2);
    c.fill();
    crayon(c, [[20, 300], [492, 300]], "#d8b36a", 6);
    // The footprint: three toes and a heel, in blue.
    c.fillStyle = "#3a7bd5";
    for (const [x, y, r] of [[452, 338, 7], [466, 326, 7], [480, 338, 7], [466, 352, 9]] as Array<[number, number, number]>) {
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    }
  });
  const drawing = mesh(group, new THREE.PlaneGeometry(0.8, 0.6), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, side: THREE.DoubleSide }), 0, 0.3, 0);
  drawing.visible = false;
  group.userData = { lid, drawing };
  return group;
}

function makeMonolith() {
  const group = new THREE.Group() as Set["monolith"];
  mesh(group, new THREE.BoxGeometry(1.4, 4.6, 0.36), std(0x050507, { roughness: 0.18, metalness: 0.85 }), 0, 2.3, 0);
  const halo = glow(0xb9a2ff, 7, 0);
  halo.position.set(0, 2.4, 0.5);
  group.add(halo);
  group.userData = { halo };
  return group;
}

/** The cardboard city a lonely chick built on this beach, long before anybody. */
function makeCardboard() {
  const group = new THREE.Group() as Set["cardboard"];
  const pieces: THREE.Object3D[] = [];
  const shades = [0xc29a62, 0xb88d56, 0xcfa871, 0xa97f4c];
  const window = canvasTex(128, 128, (c) => {
    c.fillStyle = "#c29a62";
    c.fillRect(0, 0, 128, 128);
    crayon(c, [[30, 30], [98, 30], [98, 98], [30, 98]], "#3a7bd5", 7, true);
    crayon(c, [[64, 30], [64, 98]], "#3a7bd5", 5);
    crayon(c, [[30, 64], [98, 64]], "#3a7bd5", 5);
  });
  const lit = new THREE.MeshStandardMaterial({ map: window, roughness: 0.95 });
  const spots: Array<[number, number, number, number, number]> = [
    [-6, -197, 1.2, 1.6, 1.0],
    [-4.4, -199.5, 0.9, 2.4, 0.9],
    [-2.2, -201, 1.4, 1.2, 1.1],
    [2.4, -201.5, 1.0, 3.0, 1.0],
    [4.4, -199.6, 1.3, 1.8, 1.2],
    [6.2, -197.8, 0.8, 1.2, 0.8],
    [-7.6, -200.5, 1.1, 2.0, 1.0],
    [7.8, -201, 1.2, 2.4, 1.0],
    [0.6, -203.2, 2.2, 0.8, 1.0],
  ];
  spots.forEach(([x, z, w, h, d], i) => {
    const b = new THREE.Group();
    const m = std(shades[i % shades.length], { roughness: 0.95 });
    box(b, w, h, d, [m, m, m, m, lit, m] as unknown as THREE.Material, 0, h / 2, 0);
    if (i % 3 === 0) {
      const r = mesh(b, new THREE.ConeGeometry(w * 0.8, 0.7, 4), std(0xa97f4c, { roughness: 0.95 }), 0, h + 0.35, 0);
      r.rotation.y = Math.PI / 4;
    }
    b.position.set(x, gy(x, z), z);
    b.rotation.y = Math.sin(i * 7.7) * 0.25;
    group.add(b);
    pieces.push(b);
  });
  // The cardboard robot: a box body, a box head, an antenna with a yellow bead.
  const robot = new THREE.Group();
  const card = std(0xc8a26a, { roughness: 0.95 });
  const face = canvasTex(128, 128, (c) => {
    c.fillStyle = "#c8a26a";
    c.fillRect(0, 0, 128, 128);
    crayon(c, [[38, 52], [42, 56]], "#222", 12);
    crayon(c, [[86, 52], [90, 56]], "#222", 12);
    crayon(c, [[40, 84], [64, 94], [88, 84]], "#222", 6);
  });
  box(robot, 0.7, 0.7, 0.5, card, 0, 0.55, 0);
  box(robot, 0.55, 0.45, 0.45, [card, card, card, card, new THREE.MeshStandardMaterial({ map: face, roughness: 0.95 }), card] as unknown as THREE.Material, 0, 1.15, 0);
  box(robot, 0.04, 0.3, 0.04, std(0x555555), 0, 1.5, 0);
  mesh(robot, new THREE.SphereGeometry(0.07, 8, 6), std(0xffd23f, { emissive: 0xffb000, emissiveIntensity: 0.6 }), 0, 1.68, 0);
  box(robot, 0.14, 0.2, 0.14, card, -0.18, 0.1, 0);
  box(robot, 0.14, 0.2, 0.14, card, 0.18, 0.1, 0);
  robot.position.set(...g(0.8, -197.4));
  group.add(robot);
  pieces.push(robot);
  group.userData = { pieces, robot };
  return group;
}

function makeJar() {
  const group = new THREE.Group() as Set["jar"];
  mesh(group, new THREE.CylinderGeometry(0.2, 0.2, 0.46, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0xd8f0ff, transparent: true, opacity: 0.35, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false }), 0, 0.23, 0);
  mesh(group, new THREE.CylinderGeometry(0.22, 0.22, 0.06, 16), std(0x8a5a32), 0, 0.49, 0);
  const core = glow(0xffffff, 0.35, 1);
  core.position.y = 0.23;
  group.add(core);
  const gl = glow(0xb36bff, 1.6, 0.9);
  gl.position.y = 0.23;
  group.add(gl);
  group.userData = { glow: gl, core };
  return group;
}

/** The Bureau's lost and found: everything it ever confiscated, in a heap. */
function makePile() {
  const group = new THREE.Group();
  const cols = [0xffa64d, 0x2dd4a8, 0xffd23f, 0xe8453c, 0x3a7bd5, 0xa78bfa, 0xf2f2f2];
  for (let i = 0; i < 26; i++) {
    const a = i * 2.39996;
    const r = 0.25 + Math.sqrt(i) * 0.42;
    const s = 0.35 + ((i * 37) % 7) / 12;
    const geo = i % 3 === 0 ? new THREE.SphereGeometry(s * 0.6, 10, 8) : i % 3 === 1 ? new THREE.BoxGeometry(s, s * 0.8, s) : new THREE.ConeGeometry(s * 0.55, s, 6);
    const m = mesh(group, geo, std(cols[i % cols.length], { roughness: 0.6 }), Math.cos(a) * r, s * 0.4 + Math.max(0, 1.6 - r) * 0.7, Math.sin(a) * r);
    m.rotation.set(i * 0.7, i * 1.3, i * 0.4);
  }
  // A tag on a string: CONFISCATED.
  const tag = canvasTex(256, 96, (c) => {
    c.fillStyle = "#f1ede2";
    c.fillRect(0, 0, 256, 96);
    c.fillStyle = "#b3262a";
    c.font = "900 36px Georgia, serif";
    c.textAlign = "center";
    c.fillText("CONFISCATED", 128, 62);
  });
  const t = mesh(group, new THREE.PlaneGeometry(1.2, 0.45), new THREE.MeshStandardMaterial({ map: tag, side: THREE.DoubleSide }), 0, 2.6, 0.6);
  t.rotation.z = 0.08;
  return group;
}

/** Everybody building at once: a field of things popping up all over the beach. */
function makeBurst() {
  const group = new THREE.Group();
  const cols = [0xffa64d, 0x2dd4a8, 0xffd23f, 0xe8453c, 0x3a7bd5, 0xa78bfa, 0xff6fd0, 0x7be07b];
  for (let i = 0; i < 44; i++) {
    const a = i * 2.39996;
    const r = 5 + Math.sqrt(i) * 3.1;
    let x = Math.cos(a) * r * 1.5;
    const z = -197 + Math.sin(a) * r * 0.55;
    // keep the waterline in front of the lamp clear: that is where Vibey and the Inspector stand
    if (Math.abs(x) < 4.5 && z < -199) x = (x < 0 ? -1 : 1) * (4.5 + Math.abs(x));
    const piece = new THREE.Group();
    const c = std(cols[i % cols.length], { roughness: 0.55 });
    const kind = i % 5;
    const h = 1 + ((i * 53) % 9) / 3;
    if (kind === 0) box(piece, 1.2, h, 1.2, c, 0, h / 2, 0);
    else if (kind === 1) {
      box(piece, 0.3, h, 0.3, c, -0.8, h / 2, 0);
      box(piece, 0.3, h, 0.3, c, 0.8, h / 2, 0);
      box(piece, 1.9, 0.3, 0.3, c, 0, h, 0);
    } else if (kind === 2) mesh(piece, new THREE.ConeGeometry(0.8, h * 1.3, 8), c, 0, h * 0.65, 0);
    else if (kind === 3) mesh(piece, new THREE.SphereGeometry(0.8, 14, 10), c, 0, 0.8, 0);
    else {
      box(piece, 1, 0.5, 1, c, 0, 0.25, 0);
      box(piece, 0.7, 0.5, 0.7, std(cols[(i + 3) % cols.length]), 0, 0.75, 0);
      box(piece, 0.4, 0.5, 0.4, std(cols[(i + 5) % cols.length]), 0, 1.25, 0);
    }
    piece.position.set(x, gy(x, z), z);
    piece.rotation.y = i * 0.9;
    group.add(piece);
  }
  return group;
}

/** The Inspector's cardboard house, folded at the end. */
function makeTiny() {
  const group = new THREE.Group();
  const card = std(0xc8a26a, { roughness: 0.95 });
  box(group, 0.36, 0.28, 0.3, card, 0, 0.14, 0);
  const r = mesh(group, new THREE.ConeGeometry(0.3, 0.2, 4), std(0xa97f4c, { roughness: 0.95 }), 0, 0.38, 0);
  r.rotation.y = Math.PI / 4;
  box(group, 0.08, 0.13, 0.01, std(0x3a7bd5), 0.06, 0.07, 0.155);
  return group;
}

function makeEgg() {
  const group = new THREE.Group() as Set["egg"];
  const shell = std(0xf4f0ff, { roughness: 0.35, emissive: 0x6a5ab0, emissiveIntensity: 0.15 });
  const top = new THREE.Group();
  const bottom = new THREE.Group();
  const t = mesh(top, new THREE.SphereGeometry(0.45, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), shell, 0, 0, 0);
  t.scale.y = 1.35;
  const b = mesh(bottom, new THREE.SphereGeometry(0.45, 20, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), shell, 0, 0, 0);
  b.scale.y = 1.1;
  top.position.y = 0.5;
  bottom.position.y = 0.5;
  group.add(top, bottom);
  const gl = glow(0xe9e4ff, 2.4, 0);
  gl.position.y = 0.6;
  group.add(gl);
  group.userData = { top, bottom, glow: gl };
  return group;
}

function makeFloe() {
  const group = new THREE.Group();
  const ice = mesh(group, new THREE.CylinderGeometry(2.2, 2.6, 0.5, 9), std(0xeaf6ff, { roughness: 0.35 }), 0, 0.05, 0);
  ice.receiveShadow = true;
  return group;
}

function build(): Set {
  const root = new THREE.Group();
  root.name = "vibelife-set";
  const at = (o: THREE.Object3D, p: Vec3) => {
    o.position.set(p[0], p[1], p[2]);
    root.add(o);
    return o;
  };
  const lamp = makeLamp();
  at(lamp.group, SPOT.lamp);
  const house = makeHouse();
  at(house.group, SPOT.house);
  const toad = makeToad();
  at(toad.group, SPOT.toad);
  toad.group.rotation.y = 0.5;
  const barn = makeBarn();
  at(barn.group, SPOT.barn);
  barn.group.rotation.y = -0.35;
  const bone = makeBone();
  at(bone.group, SPOT.bone);
  bone.group.rotation.y = 0.3;
  const shop = makeShop();
  at(shop.group, SPOT.shop);
  shop.group.rotation.y = -0.2;
  const spire = makeSpire();
  at(spire.group, SPOT.spire);
  spire.group.rotation.y = -0.6;
  const notice = makeNotice();
  at(notice, SPOT.notice);
  notice.rotation.y = 0.15;
  const bureau = makeBureau();
  root.add(bureau);
  const barge = makeBarge();
  root.add(barge);
  const clipboard = makeClipboard();
  root.add(clipboard);
  const cap = makeCap();
  root.add(cap);
  const stamps: THREE.Sprite[] = [];
  for (let i = 0; i < 12; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: stampTex(), transparent: true, opacity: 0, depthWrite: false, depthTest: false }));
    s.renderOrder = 10;
    s.userData.alwaysDraw = true;
    root.add(s);
    stamps.push(s);
  }
  const snow = makeSnow();
  root.add(snow);
  const spark = glow(0x7ff5d8, 1.1);
  const sparkCore = glow(0xffffff, 0.3);
  spark.renderOrder = sparkCore.renderOrder = 5;
  root.add(spark, sparkCore);
  const flash = glow(0xffffff, 30);
  root.add(flash);
  const boxP = makeBox();
  root.add(boxP);
  const monolith = makeMonolith();
  root.add(monolith);
  const cardboard = makeCardboard();
  root.add(cardboard);
  const jar = makeJar();
  root.add(jar);
  const pile = makePile();
  root.add(pile);
  const burst = makeBurst();
  root.add(burst);
  const tiny = makeTiny();
  root.add(tiny);
  const egg = makeEgg();
  root.add(egg);
  const floe = makeFloe();
  root.add(floe);
  return {
    root,
    lamp,
    house,
    buildings: { toad, barn, bone, shop, spire },
    notice,
    bureau,
    barge,
    clipboard,
    cap,
    stamps,
    snow,
    spark,
    sparkCore,
    flash,
    box: boxP,
    monolith,
    cardboard,
    jar,
    pile,
    burst,
    tiny,
    egg,
    floe,
  };
}

// ---- Dressing a frame -------------------------------------------------------------

/** How built (0..1+) and how frozen (0..1) one thing is. */
export interface Built {
  grow?: number;
  ice?: number;
}

export interface Dress {
  lamp?: Built & { lit?: number };
  house?: Built;
  buildings?: Partial<Record<Building, Built>>;
  notice?: number;
  /** The Bureau: where it is, which way it points (yaw), how lit (0..1). */
  bureau?: { at: Vec3; yaw?: number; lit?: number; engines?: number; window?: number; tilt?: number };
  barge?: { at: Vec3; yaw?: number };
  /** Dress an actor (usually the Inspector) with the clipboard and cap. */
  inspector?: string;
  /** DENIED stamps: where, and seconds since each one landed. */
  stamps?: Array<{ at: Vec3; age: number; size?: number }>;
  /** Snowfall: how hard, and around where. */
  snow?: { amount: number; at: Vec3 };
  /** Vibey's spark: an actor id and a strength (0 out, 1 normal, 2 blazing). */
  spark?: { actor: string; amount: number };
  flash?: { at: Vec3; amount: number };
  box?: { at: Vec3; yaw?: number; open?: number; drawing?: { at: Vec3; yaw: number; tilt?: number } };
  monolith?: { at: Vec3; yaw?: number; glow?: number };
  /** The cardboard city: 0 gone, 1 standing; `robot` 0..1 how built the cardboard robot is. */
  cardboard?: { amount: number; robot?: number; flat?: number };
  jar?: { at: Vec3; glow?: number };
  pile?: { at: Vec3 };
  /** Seconds since everybody started building; 0 or less is none yet. */
  burst?: number;
  tiny?: { at: Vec3; grow: number; yaw?: number };
  egg?: { at: Vec3; crack: number; glow?: number };
  floe?: { at: Vec3 };
}

function frozen(f: Frozen, b: Built | undefined, t: number) {
  const k = b?.grow ?? 0;
  f.group.visible = k > 0.001;
  if (!f.group.visible) return;
  f.group.scale.setScalar(Math.max(0.001, pop(k)));
  const ice = clamp01(b?.ice ?? 0);
  f.ice.visible = ice > 0.002;
  const m = f.ice.material as THREE.MeshStandardMaterial;
  m.opacity = 0.62 * ice;
  f.ice.scale.setScalar(0.55 + 0.45 * ease(ice) + Math.sin(t * 0.5) * 0.002);
}

const tmp = new THREE.Vector3();

export function dress(a: CueApi, t: number, d: Dress) {
  if (!set) set = build();
  const s = set;
  if (s.root.parent !== a.stage.group) a.stage.group.add(s.root);
  s.root.visible = true;

  frozen(s.lamp, d.lamp, t);
  const lit = (d.lamp?.lit ?? 0) * (1 - clamp01(d.lamp?.ice ?? 0));
  s.lamp.head.emissiveIntensity = lit * 2.4;
  setOpacity(s.lamp.halo, lit * (0.85 + Math.sin(t * 2.3) * 0.08));
  frozen(s.house, d.house, t);
  s.house.flag.rotation.y = Math.sin(t * 3.1) * 0.35 * (1 - clamp01(d.house?.ice ?? 0));
  for (const id of Object.keys(s.buildings) as Building[]) {
    const b = s.buildings[id];
    const spec = d.buildings?.[id];
    frozen(b, spec, t);
    if (b.glow) setOpacity(b.glow, 0.6 * (1 - clamp01(spec?.ice ?? 0)));
  }

  s.notice.visible = (d.notice ?? 0) > 0.001;
  s.notice.scale.setScalar(Math.max(0.001, pop(d.notice ?? 0)));

  const B = s.bureau;
  B.visible = !!d.bureau;
  if (d.bureau) {
    B.position.set(...d.bureau.at);
    B.rotation.set(d.bureau.tilt ?? 0, d.bureau.yaw ?? 0, 0);
    const l = d.bureau.lit ?? 1;
    B.userData.lights.forEach((sp, i) => setOpacity(sp, l * (0.7 + 0.3 * Math.sin(t * 1.3 + i * 0.7))));
    B.userData.engines.forEach((sp, i) => setOpacity(sp, (d.bureau!.engines ?? l) * (0.75 + 0.25 * Math.sin(t * 17 + i * 2))));
    setOpacity(B.userData.window, (d.bureau.window ?? l) * 0.9);
  }

  s.barge.visible = !!d.barge;
  if (d.barge) {
    s.barge.position.set(d.barge.at[0], d.barge.at[1] + Math.sin(t * 0.9) * 0.05, d.barge.at[2]);
    s.barge.rotation.set(Math.sin(t * 0.7) * 0.012, d.barge.yaw ?? 0, Math.sin(t * 0.8) * 0.015);
  }

  const insp = d.inspector ? a.stage.actor(d.inspector) : null;
  s.clipboard.visible = s.cap.visible = !!insp?.visible;
  if (insp?.visible) {
    const k = insp.head / 1.1;
    const yaw = insp.yaw;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    // Held at the chest, a little to his right, tilted up toward his eyes.
    tmp.set(insp.pos.x + fx * 0.36 * k - fz * 0.2 * k, insp.pos.y + 0.62 * k, insp.pos.z + fz * 0.36 * k + fx * 0.2 * k);
    s.clipboard.position.copy(tmp);
    s.clipboard.rotation.set(-0.55, yaw, 0, "YXZ");
    s.clipboard.scale.setScalar(k * 0.9);
    s.cap.position.set(insp.pos.x + fx * 0.02 * k, insp.pos.y + 1.24 * k, insp.pos.z + fz * 0.02 * k);
    s.cap.rotation.set(0, yaw, 0);
    s.cap.scale.setScalar(k);
  }

  const st = d.stamps ?? [];
  s.stamps.forEach((sp, i) => {
    const one = st[i];
    if (!one || one.age < 0) {
      sp.visible = false;
      return;
    }
    sp.visible = true;
    const age = one.age;
    const slam = age < 0.14 ? 1 + (1 - age / 0.14) * 2.2 : 1 + Math.max(0, Math.sin(Math.min(1, (age - 0.14) / 0.2) * Math.PI)) * 0.06;
    const size = (one.size ?? 1.6) * slam;
    sp.scale.set(size, size * 0.39, 1);
    sp.position.set(...one.at);
    const m = sp.material as THREE.SpriteMaterial;
    m.opacity = age < 0.14 ? age / 0.14 : 0.96;
    m.rotation = -0.18 + ((i * 37) % 7) * 0.03 - 0.09;
  });

  s.snow.visible = !!d.snow && d.snow.amount > 0.001;
  if (d.snow && s.snow.visible) {
    const geo = s.snow.geometry;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const seed = geo.userData.seed as Float32Array;
    const [cx, cy, cz] = d.snow.at;
    const n = pos.count;
    for (let i = 0; i < n; i++) {
      const sx = seed[i * 3];
      const sy = seed[i * 3 + 1];
      const sz = seed[i * 3 + 2];
      const fall = 0.9 + sz * 0.8;
      const y = ((sy * 22 - t * fall) % 22 + 22) % 22;
      pos.setXYZ(i, cx + (sx - 0.5) * 70 + Math.sin(t * 0.6 + i) * 0.5, cy - 2 + y, cz + (sz - 0.5) * 70 + Math.cos(t * 0.5 + i * 1.3) * 0.5);
    }
    pos.needsUpdate = true;
    (s.snow.material as THREE.PointsMaterial).opacity = 0.9 * clamp01(d.snow.amount);
    s.snow.geometry.setDrawRange(0, Math.floor(n * clamp01(d.snow.amount)));
  }

  const sparkActor = d.spark ? a.stage.actor(d.spark.actor) : null;
  if (sparkActor?.visible && d.spark) {
    const amt = d.spark.amount;
    const yaw = sparkActor.yaw;
    const h = sparkActor.head;
    const p = tmp.set(sparkActor.pos.x + Math.sin(yaw) * 0.32, sparkActor.pos.y + h * 0.62, sparkActor.pos.z + Math.cos(yaw) * 0.32);
    s.spark.position.copy(p);
    s.sparkCore.position.copy(p);
    const flick = 0.85 + 0.15 * Math.sin(t * 6.3) * Math.sin(t * 2.1);
    // a heart, not a floodlight: it has to read on a close-up without whiting out the face
    setOpacity(s.spark, Math.min(0.6, 0.3 * amt * flick));
    setOpacity(s.sparkCore, Math.min(0.9, 0.6 * amt * flick));
    s.spark.scale.setScalar(0.25 + amt * 0.3);
    s.sparkCore.scale.setScalar(0.06 + amt * 0.05);
  } else {
    setOpacity(s.spark, 0);
    setOpacity(s.sparkCore, 0);
  }

  if (d.flash) {
    s.flash.position.set(...d.flash.at);
    setOpacity(s.flash, clamp01(d.flash.amount));
    s.flash.scale.setScalar(6 + 40 * clamp01(d.flash.amount));
  } else setOpacity(s.flash, 0);

  const bx = s.box;
  bx.visible = !!d.box;
  if (d.box) {
    bx.position.set(...d.box.at);
    bx.rotation.y = d.box.yaw ?? 0;
    bx.userData.lid.rotation.x = -ease(d.box.open ?? 0) * 2.1;
    const dr = d.box.drawing;
    const pic = bx.userData.drawing;
    pic.visible = !!dr;
    if (dr) {
      // The drawing leaves the box: placed in world space, held up to the light.
      bx.worldToLocal(tmp.set(...dr.at));
      pic.position.copy(tmp);
      pic.rotation.set(dr.tilt ?? 0, dr.yaw - (d.box.yaw ?? 0), 0, "YXZ");
    }
  }

  const mo = s.monolith;
  mo.visible = !!d.monolith;
  if (d.monolith) {
    mo.position.set(...d.monolith.at);
    mo.rotation.y = d.monolith.yaw ?? 0;
    setOpacity(mo.userData.halo, clamp01(d.monolith.glow ?? 0) * (0.8 + 0.2 * Math.sin(t * 3)));
  }

  const cb = s.cardboard;
  cb.visible = !!d.cardboard && d.cardboard.amount > 0.001;
  if (d.cardboard && cb.visible) {
    const n = cb.userData.pieces.length;
    cb.userData.pieces.forEach((p, i) => {
      if (p === cb.userData.robot) return;
      const k = pop(d.cardboard!.amount * (n + 2) - i);
      p.visible = k > 0.001;
      const flat = clamp01((d.cardboard!.flat ?? 0) * 1.6 - (i % 4) * 0.2);
      p.scale.set(Math.max(0.001, k), Math.max(0.001, k * (1 - flat * 0.92)), Math.max(0.001, k));
    });
    const r = d.cardboard.robot ?? 0;
    cb.userData.robot.visible = r > 0.001;
    cb.userData.robot.scale.setScalar(Math.max(0.001, pop(r)));
  }

  s.jar.visible = !!d.jar;
  if (d.jar) {
    s.jar.position.set(...d.jar.at);
    const gl = clamp01(d.jar.glow ?? 1);
    setOpacity(s.jar.userData.glow, gl * (0.75 + 0.25 * Math.sin(t * 4)));
    setOpacity(s.jar.userData.core, gl);
  }

  s.pile.visible = !!d.pile;
  if (d.pile) s.pile.position.set(...d.pile.at);

  const bt = d.burst ?? 0;
  s.burst.visible = bt > 0;
  if (bt > 0)
    s.burst.children.forEach((p, i) => {
      const k = pop((bt - i * 0.16) / 0.5);
      p.visible = k > 0.001;
      p.scale.setScalar(Math.max(0.001, k));
    });

  s.tiny.visible = !!d.tiny && d.tiny.grow > 0.001;
  if (d.tiny && s.tiny.visible) {
    s.tiny.position.set(...d.tiny.at);
    s.tiny.rotation.y = d.tiny.yaw ?? 0;
    s.tiny.scale.setScalar(Math.max(0.001, pop(d.tiny.grow)));
  }

  s.egg.visible = !!d.egg;
  if (d.egg) {
    s.egg.position.set(...d.egg.at);
    const c = d.egg.crack;
    const wob = c > 0 && c < 0.5 ? Math.sin(t * 30) * 0.08 * (c / 0.5) : 0;
    s.egg.rotation.z = wob;
    const open = clamp01((c - 0.5) * 2);
    s.egg.userData.top.position.set(open * 0.35, 0.5 + open * 0.9, 0);
    s.egg.userData.top.rotation.z = -open * 1.2;
    s.egg.userData.top.visible = open < 0.98;
    s.egg.userData.bottom.position.set(-open * 0.15, 0.5 - open * 0.2, 0);
    s.egg.userData.bottom.rotation.z = open * 0.5;
    setOpacity(s.egg.userData.glow, clamp01(d.egg.glow ?? c) * 0.55);
  }

  s.floe.visible = !!d.floe;
  if (d.floe) {
    s.floe.position.set(d.floe.at[0], d.floe.at[1] + Math.sin(t * 0.9) * 0.08, d.floe.at[2]);
    s.floe.rotation.z = Math.sin(t * 0.7) * 0.025;
  }
}

/** Hide the whole set (a cut from somewhere else is playing). */
export function hideSet() {
  if (set) set.root.visible = false;
}

/** The colony as it stood after Episode 2: everything built, nothing frozen. */
export const COLONY: Pick<Dress, "lamp" | "house" | "buildings"> = {
  lamp: { grow: 1, lit: 1 },
  house: { grow: 1 },
  buildings: { toad: { grow: 1 }, barn: { grow: 1 }, bone: { grow: 1 }, shop: { grow: 1 }, spire: { grow: 1 } },
};

/** The colony frozen to `ice` (0..1). */
export const frozenColony = (ice: number): Pick<Dress, "lamp" | "house" | "buildings"> => ({
  lamp: { grow: 1, lit: 1, ice },
  house: { grow: 1, ice },
  buildings: { toad: { grow: 1, ice }, barn: { grow: 1, ice }, bone: { grow: 1, ice }, shop: { grow: 1, ice }, spire: { grow: 1, ice } },
});
