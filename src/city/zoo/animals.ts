/**
 * The Vibe Safari's animals: eight species built from primitives, drawn as
 * instanced meshes, walking on their own legs.
 *
 * Every species is two geometries, a body (torso, legs, tail) and a head
 * (neck, head, ears, horns, trunk), each one instanced mesh, so the whole
 * park is about twenty draw calls however many animals are in it. They all
 * share one material, a MeshStandardMaterial patched three ways:
 *
 *  - Legs swing. Each leg's vertices carry their hip (`aLeg`), and each
 *    animal carries its stride phase and how hard it is walking (`aGait`), so
 *    the vertex shader rotates the leg about its hip. A walking giraffe costs
 *    the CPU one Vector2 a frame.
 *  - Coats are painted, not modelled. `aPat` picks zebra stripes (across the
 *    body, round the legs), giraffe patches (a cheap Voronoi, cream lines
 *    between orange-brown plates) or the Golden Giraffe's gold leaf, from the
 *    animal's own local position, so the pattern moves with it.
 *  - Gold shines. The golden coat lifts metalness and adds a slow shimmer.
 *
 * GLSL notes, both learned elsewhere in this repo: no backticks in the shader
 * text (it is a template literal), and no `patch` or other reserved words as
 * names (a shader that fails to compile is a silently missing mesh).
 *
 * The shadow pass draws the bodies with their legs at rest. Nobody can see a
 * leg's shadow swing at safari distance.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Species } from "./layout";

// ---- Building a species from parts ------------------------------------------------

/** Pattern codes, read by the fragment shader. */
const PAT_NONE = 0;
const PAT_ZEBRA_BODY = 1;
const PAT_ZEBRA_LEG = 2;
const PAT_GIRAFFE = 3;
const PAT_GOLD = 4;

interface PartOpts {
  /** Swing about a hip: [hipY, hipZ, phase (radians), amplitude scale]. */
  leg?: [number, number, number, number];
  pat?: number;
}

class Kit {
  parts: THREE.BufferGeometry[] = [];
  add(g: THREE.BufferGeometry, color: number, o: PartOpts = {}) {
    const ng = g.index ? g.toNonIndexed() : g;
    if (ng !== g) g.dispose();
    for (const k of Object.keys(ng.attributes)) if (k !== "position" && k !== "normal") ng.deleteAttribute(k);
    const n = ng.attributes.position.count;
    const c = new THREE.Color(color);
    const col = new Float32Array(n * 3);
    const leg = new Float32Array(n * 4);
    const pat = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
      if (o.leg) leg.set(o.leg, i * 4);
      pat[i] = o.pat ?? PAT_NONE;
    }
    ng.setAttribute("color", new THREE.BufferAttribute(col, 3));
    ng.setAttribute("aLeg", new THREE.BufferAttribute(leg, 4));
    ng.setAttribute("aPat", new THREE.BufferAttribute(pat, 1));
    this.parts.push(ng);
    return ng;
  }
  build() {
    const g = mergeGeometries(this.parts)!;
    for (const p of this.parts) p.dispose();
    g.computeBoundingSphere();
    return g;
  }
}

const ell = (rx: number, ry: number, rz: number, seg = 12) => new THREE.SphereGeometry(1, seg, Math.max(6, seg - 4)).scale(rx, ry, rz);
const cyl = (r0: number, r1: number, h: number, seg = 7) => new THREE.CylinderGeometry(r0, r1, h, seg);
/** A cylinder from a to b. */
function limb(r0: number, r1: number, a: THREE.Vector3, b: THREE.Vector3, seg = 7) {
  const d = b.clone().sub(a);
  const g = cyl(r1, r0, d.length(), seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
  const m = a.clone().add(b).multiplyScalar(0.5);
  return g.translate(m.x, m.y, m.z);
}
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Four legs from hips to hooves, trotting diagonally. */
function fourLegs(k: Kit, o: { hipY: number; fz: number; rz: number; x: number; r: number; foot: number; color: number; hoof: number; pat?: number; amp?: number; footR?: number }) {
  const amp = o.amp ?? 1;
  const legs: Array<[number, number, number]> = [
    [-o.x, o.fz, 0],
    [o.x, o.fz, Math.PI],
    [-o.x, o.rz, Math.PI],
    [o.x, o.rz, 0],
  ];
  for (const [x, z, ph] of legs) {
    const sw: [number, number, number, number] = [o.hipY, z, ph, amp];
    k.add(limb(o.r * 0.75, o.r, v(x, o.foot, z), v(x, o.hipY + o.r, z)), o.color, { leg: sw, pat: o.pat });
    k.add(cyl(o.footR ?? o.r * 0.8, (o.footR ?? o.r * 0.8) * 1.1, o.foot, 7).translate(x, o.foot / 2, z), o.hoof, { leg: sw });
  }
}

export interface SpeciesGeo {
  body: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  /** Where the head geometry's origin sits on the body. */
  neck: THREE.Vector3;
  /** Leg length: how far the body sinks to lie down. */
  legLen: number;
  /** Stride length per radian of gait phase, metres. */
  stride: number;
  walk: number;
  run: number;
}

function giraffe(gold: boolean): SpeciesGeo {
  const b = new Kit();
  const h = new Kit();
  const coat = gold ? 0xffd25a : 0xd99a4e;
  const pat = gold ? PAT_GOLD : PAT_GIRAFFE;
  const leg = gold ? 0xf5d98a : 0xe8c79a;
  const hoof = gold ? 0x9a6a1e : 0x3a2a20;
  fourLegs(b, { hipY: 2.0, fz: 0.62, rz: -0.62, x: 0.24, r: 0.1, foot: 0.12, color: leg, hoof, pat, amp: 0.8 });
  // Upper legs carry the coat.
  for (const [x, z] of [[-0.24, 0.62], [0.24, 0.62], [-0.24, -0.62], [0.24, -0.62]] as const) {
    const ph = (x < 0) === (z > 0) ? 0 : Math.PI;
    b.add(limb(0.12, 0.17, v(x, 1.35, z), v(x, 2.15, z)), coat, { leg: [2.0, z, ph, 0.8], pat });
  }
  // A sloping back: high at the withers, low at the rump.
  b.add(ell(0.5, 0.55, 1.0, 14).rotateX(-0.22).translate(0, 2.35, 0), coat, { pat });
  b.add(ell(0.42, 0.62, 0.42, 12).translate(0, 2.55, 0.62), coat, { pat });
  b.add(limb(0.02, 0.035, v(0, 2.45, -0.95), v(0, 1.5, -1.12), 5), coat, { pat });
  b.add(ell(0.07, 0.18, 0.07, 6).translate(0, 1.4, -1.14), gold ? 0x8a5a10 : 0x2a1a12);
  // The neck, from the withers up and forward, then the head.
  h.add(limb(0.17, 0.3, v(0, 0, 0), v(0, 2.0, 0.55), 10), coat, { pat });
  h.add(ell(0.17, 0.2, 0.36, 10).rotateX(0.35).translate(0, 2.08, 0.78), coat, { pat });
  h.add(ell(0.11, 0.12, 0.16, 8).translate(0, 1.98, 1.08), gold ? 0xf0c860 : 0xc68a52);
  for (const s of [-1, 1]) {
    h.add(cyl(0.035, 0.04, 0.26, 5).translate(s * 0.08, 2.36, 0.68), gold ? 0xb88a2a : 0x6a4428);
    h.add(new THREE.SphereGeometry(0.055, 6, 5).translate(s * 0.08, 2.5, 0.68), gold ? 0xfff0b0 : 0x3a2418);
    h.add(ell(0.12, 0.04, 0.06, 6).rotateZ(s * 0.5).translate(s * 0.2, 2.22, 0.66), coat);
    h.add(new THREE.SphereGeometry(0.035, 6, 5).translate(s * 0.13, 2.15, 0.92), 0x111111);
  }
  // The mane, a dark crest down the back of the neck.
  h.add(limb(0.04, 0.06, v(0, 0.3, -0.18), v(0, 2.05, 0.42), 5), gold ? 0xa87418 : 0x6a3e1e);
  return { body: b.build(), head: h.build(), neck: v(0, 2.45, 0.78), legLen: 1.9, stride: 0.55, walk: 1.3, run: 4.5 };
}

function elephant(): SpeciesGeo {
  const b = new Kit();
  const h = new Kit();
  const skin = 0x8e8a86;
  fourLegs(b, { hipY: 1.35, fz: 0.75, rz: -0.75, x: 0.45, r: 0.27, foot: 0.18, color: skin, hoof: 0x6e6a66, amp: 0.5, footR: 0.3 });
  b.add(ell(0.95, 0.95, 1.45, 16).translate(0, 1.95, 0), skin);
  b.add(ell(0.8, 0.85, 0.6, 12).translate(0, 2.05, 0.85), skin);
  b.add(limb(0.03, 0.06, v(0, 2.1, -1.4), v(0, 1.2, -1.55), 5), skin);
  // The head hangs forward of the shoulders; the trunk curls under it.
  h.add(ell(0.62, 0.68, 0.62, 14).translate(0, 0.05, 0.35), skin);
  const trunk = [v(0, -0.1, 0.85), v(0, -0.55, 1.0), v(0, -1.0, 1.02), v(0, -1.4, 0.96), v(0, -1.65, 1.06)];
  for (let i = 0; i < trunk.length - 1; i++) h.add(limb(0.19 - i * 0.03, 0.16 - i * 0.03, trunk[i], trunk[i + 1], 8), skin);
  for (const s of [-1, 1]) {
    // Big ears: flat, a little cupped, pink inside.
    h.add(ell(0.08, 0.62, 0.55, 10).rotateY(s * 0.35).translate(s * 0.62, 0.1, 0.05), 0x8a8682);
    h.add(ell(0.03, 0.5, 0.42, 8).rotateY(s * 0.35).translate(s * 0.67, 0.1, 0.12), 0xc49a92);
    h.add(limb(0.03, 0.07, v(s * 0.2, -0.35, 0.72), v(s * 0.28, -0.8, 1.12), 6), 0xf3ecd8);
    h.add(new THREE.SphereGeometry(0.05, 6, 5).translate(s * 0.34, 0.2, 0.86), 0x151515);
  }
  return { body: b.build(), head: h.build(), neck: v(0, 2.2, 1.15), legLen: 1.2, stride: 0.6, walk: 1.0, run: 3 };
}

function zebra(): SpeciesGeo {
  const b = new Kit();
  const h = new Kit();
  const w = 0xf4f1ea;
  fourLegs(b, { hipY: 0.82, fz: 0.42, rz: -0.42, x: 0.15, r: 0.065, foot: 0.08, color: w, hoof: 0x1a1a1a, pat: PAT_ZEBRA_LEG });
  b.add(ell(0.3, 0.34, 0.72, 14).translate(0, 1.08, 0), w, { pat: PAT_ZEBRA_BODY });
  b.add(limb(0.02, 0.03, v(0, 1.18, -0.68), v(0, 0.7, -0.82), 5), w, { pat: PAT_ZEBRA_LEG });
  b.add(ell(0.05, 0.12, 0.05, 6).translate(0, 0.62, -0.84), 0x111111);
  h.add(limb(0.12, 0.17, v(0, 0, 0), v(0, 0.5, 0.25), 9), w, { pat: PAT_ZEBRA_LEG });
  h.add(ell(0.12, 0.14, 0.32, 10).rotateX(0.7).translate(0, 0.5, 0.42), w, { pat: PAT_ZEBRA_LEG });
  h.add(ell(0.09, 0.09, 0.1, 8).translate(0, 0.3, 0.62), 0x2a2a2a);
  h.add(limb(0.03, 0.05, v(0, 0.05, -0.1), v(0, 0.66, 0.24), 5), 0x1a1a1a);
  for (const s of [-1, 1]) {
    h.add(ell(0.035, 0.11, 0.05, 6).rotateZ(s * 0.3).translate(s * 0.08, 0.7, 0.3), w);
    h.add(new THREE.SphereGeometry(0.025, 5, 4).translate(s * 0.1, 0.58, 0.45), 0x111111);
  }
  return { body: b.build(), head: h.build(), neck: v(0, 1.2, 0.55), legLen: 0.72, stride: 0.38, walk: 1.2, run: 6 };
}

function lion(maned: boolean): SpeciesGeo {
  const b = new Kit();
  const h = new Kit();
  const fur = 0xc99a58;
  fourLegs(b, { hipY: 0.62, fz: 0.48, rz: -0.48, x: 0.16, r: 0.08, foot: 0.08, color: fur, hoof: 0xb08048 });
  b.add(ell(0.3, 0.32, 0.78, 14).translate(0, 0.82, 0), fur);
  b.add(limb(0.025, 0.035, v(0, 0.88, -0.74), v(0, 0.55, -1.25), 5), fur);
  b.add(ell(0.07, 0.09, 0.07, 6).translate(0, 0.52, -1.28), 0x4a2a14);
  if (maned) h.add(ell(0.38, 0.4, 0.3, 12).translate(0, 0.02, 0.02), 0x7a4a1e);
  h.add(ell(0.22, 0.22, 0.24, 12).translate(0, 0.02, 0.16), fur);
  h.add(ell(0.12, 0.1, 0.12, 8).translate(0, -0.05, 0.36), 0xe0c08a);
  h.add(new THREE.SphereGeometry(0.035, 6, 4).translate(0, -0.01, 0.47), 0x2a1a12);
  for (const s of [-1, 1]) {
    h.add(new THREE.SphereGeometry(0.06, 6, 5).translate(s * 0.15, 0.2, 0.08), fur);
    h.add(new THREE.SphereGeometry(0.028, 5, 4).translate(s * 0.08, 0.07, 0.36), 0x1a1408);
  }
  return { body: b.build(), head: h.build(), neck: v(0, 0.95, 0.72), legLen: 0.52, stride: 0.34, walk: 1.0, run: 7 };
}

function rhino(): SpeciesGeo {
  const b = new Kit();
  const h = new Kit();
  const skin = 0x8d847a;
  fourLegs(b, { hipY: 0.72, fz: 0.62, rz: -0.62, x: 0.34, r: 0.17, foot: 0.12, color: skin, hoof: 0x5a524a, amp: 0.6 });
  b.add(ell(0.66, 0.66, 1.25, 16).translate(0, 1.18, 0), skin);
  b.add(ell(0.55, 0.38, 0.5, 10).translate(0, 1.6, 0.55), skin);
  b.add(limb(0.02, 0.04, v(0, 1.3, -1.2), v(0, 0.9, -1.32), 5), skin);
  h.add(ell(0.34, 0.36, 0.62, 12).rotateX(0.35).translate(0, -0.12, 0.42), skin);
  h.add(new THREE.ConeGeometry(0.11, 0.55, 8).rotateX(-0.25).translate(0, 0.14, 0.88), 0xd8cfbd);
  h.add(new THREE.ConeGeometry(0.08, 0.28, 7).rotateX(-0.2).translate(0, 0.12, 0.6), 0xcfc4b0);
  for (const s of [-1, 1]) {
    h.add(new THREE.ConeGeometry(0.07, 0.2, 6).translate(s * 0.2, 0.3, 0.12), skin);
    h.add(new THREE.SphereGeometry(0.03, 5, 4).translate(s * 0.27, 0.0, 0.42), 0x151515);
  }
  return { body: b.build(), head: h.build(), neck: v(0, 1.25, 1.1), legLen: 0.65, stride: 0.42, walk: 0.9, run: 5 };
}

function hippo(): SpeciesGeo {
  const b = new Kit();
  const h = new Kit();
  const skin = 0x7c6a78;
  fourLegs(b, { hipY: 0.45, fz: 0.7, rz: -0.7, x: 0.42, r: 0.17, foot: 0.08, color: skin, hoof: 0x5a4a56, amp: 0.5 });
  b.add(ell(0.8, 0.68, 1.4, 16).translate(0, 0.9, 0), skin);
  b.add(ell(0.55, 0.2, 1.0, 10).translate(0, 0.4, 0), 0xb08a96);
  h.add(ell(0.5, 0.4, 0.55, 12).translate(0, 0.0, 0.3), skin);
  h.add(ell(0.48, 0.32, 0.4, 12).translate(0, -0.12, 0.72), 0x9a7c8c);
  for (const s of [-1, 1]) {
    h.add(new THREE.SphereGeometry(0.1, 7, 5).translate(s * 0.22, 0.32, 0.12), skin);
    h.add(new THREE.SphereGeometry(0.07, 6, 4).translate(s * 0.3, 0.38, -0.05), 0x6a5866);
    h.add(new THREE.SphereGeometry(0.06, 6, 4).translate(s * 0.18, 0.12, 0.98), 0x5a4652);
    h.add(new THREE.SphereGeometry(0.045, 5, 4).translate(s * 0.2, 0.36, 0.2), 0x111111);
  }
  return { body: b.build(), head: h.build(), neck: v(0, 1.0, 1.25), legLen: 0.4, stride: 0.35, walk: 0.7, run: 2.5 };
}

function flamingo(): SpeciesGeo {
  const b = new Kit();
  const h = new Kit();
  const pink = 0xf58aa6;
  // One leg down, one folded up: the classic.
  b.add(limb(0.018, 0.022, v(0.0, 0, 0.0), v(0.0, 1.0, 0.0), 5), 0xe86a8a, { leg: [1.0, 0, 0, 0.6] });
  b.add(limb(0.018, 0.022, v(0.06, 1.0, 0), v(0.08, 0.72, 0.2), 5), 0xe86a8a);
  b.add(limb(0.018, 0.02, v(0.08, 0.72, 0.2), v(0.06, 0.95, 0.05), 5), 0xe86a8a);
  b.add(ell(0.17, 0.17, 0.3, 10).translate(0, 1.12, -0.02), pink);
  b.add(ell(0.12, 0.09, 0.18, 8).translate(0, 1.15, -0.28), 0x2a1a1e);
  const neck = [v(0, 0, 0), v(0, 0.22, 0.04), v(0, 0.42, -0.04), v(0, 0.6, 0.02), v(0, 0.72, 0.12)];
  for (let i = 0; i < neck.length - 1; i++) h.add(limb(0.035, 0.04, neck[i], neck[i + 1], 6), pink);
  h.add(new THREE.SphereGeometry(0.06, 8, 6).translate(0, 0.74, 0.14), pink);
  h.add(limb(0.02, 0.035, v(0, 0.73, 0.18), v(0, 0.66, 0.28), 5), 0xf4ead8);
  h.add(limb(0.012, 0.02, v(0, 0.66, 0.28), v(0, 0.6, 0.27), 5), 0x151515);
  return { body: b.build(), head: h.build(), neck: v(0, 1.18, 0.22), legLen: 0.0, stride: 0.2, walk: 0.5, run: 2 };
}

function ostrich(): SpeciesGeo {
  const b = new Kit();
  const h = new Kit();
  const leg = 0xd9a38c;
  for (const [x, ph] of [[-0.12, 0], [0.12, Math.PI]] as const) {
    b.add(limb(0.04, 0.07, v(x, 0.05, 0.05), v(x, 1.15, 0), 6), leg, { leg: [1.15, 0, ph, 1.1] });
    b.add(ell(0.06, 0.04, 0.12, 6).translate(x, 0.04, 0.08), leg, { leg: [1.15, 0, ph, 1.1] });
  }
  b.add(ell(0.42, 0.36, 0.55, 12).translate(0, 1.35, -0.05), 0x222222);
  b.add(ell(0.28, 0.26, 0.3, 10).translate(0, 1.42, -0.5), 0xf4f0e8);
  for (const s of [-1, 1]) b.add(ell(0.06, 0.24, 0.36, 8).translate(s * 0.4, 1.36, -0.08), 0x2e2e2e);
  h.add(limb(0.045, 0.08, v(0, 0, 0), v(0, 0.85, 0.12), 7), 0xcf9a8a);
  h.add(ell(0.08, 0.08, 0.1, 8).translate(0, 0.9, 0.15), 0xb9a49a);
  h.add(ell(0.035, 0.025, 0.08, 6).translate(0, 0.88, 0.26), 0xd8b080);
  for (const s of [-1, 1]) h.add(new THREE.SphereGeometry(0.025, 5, 4).translate(s * 0.06, 0.93, 0.17), 0x111111);
  return { body: b.build(), head: h.build(), neck: v(0, 1.55, 0.32), legLen: 0.9, stride: 0.5, walk: 1.2, run: 9 };
}

export function buildSpecies(s: Species | "golden"): SpeciesGeo {
  switch (s) {
    case "giraffe": return giraffe(false);
    case "golden": return giraffe(true);
    case "elephant": return elephant();
    case "zebra": return zebra();
    case "lion": return lion(true);
    case "rhino": return rhino();
    case "hippo": return hippo();
    case "flamingo": return flamingo();
    case "ostrich": return ostrich();
  }
}

/** A lioness's head: the same as a lion's, without the mane. */
export function lionessHead() {
  const g = lion(false);
  g.body.dispose();
  return g.head;
}

// ---- The coat material ------------------------------------------------------------

export interface CoatMaterial {
  material: THREE.MeshStandardMaterial;
  setTime(t: number): void;
}

export function createCoatMaterial(): CoatMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
  const uTime = { value: 0 };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uZooTime = uTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        [
          "#include <common>",
          "attribute vec4 aLeg;",
          "attribute float aPat;",
          "attribute vec2 aGait;",
          "varying vec3 vZooP;",
          "varying float vZooPat;",
        ].join("\n"),
      )
      .replace(
        "#include <begin_vertex>",
        [
          "#include <begin_vertex>",
          "vZooP = position;",
          "vZooPat = aPat;",
          "if (aLeg.w > 0.0) {",
          "  float zsw = sin(aGait.x + aLeg.z) * aGait.y * aLeg.w * 0.55;",
          "  float zc = cos(zsw);",
          "  float zs = sin(zsw);",
          "  vec2 zr = transformed.yz - aLeg.xy;",
          "  transformed.yz = vec2(zr.x * zc - zr.y * zs, zr.x * zs + zr.y * zc) + aLeg.xy;",
          "}",
        ].join("\n"),
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        [
          "#include <common>",
          "uniform float uZooTime;",
          "varying vec3 vZooP;",
          "varying float vZooPat;",
          "vec3 zooHash3(vec3 q) {",
          "  q = vec3(dot(q, vec3(127.1, 311.7, 74.7)), dot(q, vec3(269.5, 183.3, 246.1)), dot(q, vec3(113.5, 271.9, 124.6)));",
          "  return fract(sin(q) * 43758.5453);",
          "}",
          "vec2 zooCells(vec3 q) {",
          "  vec3 cell = floor(q);",
          "  vec3 fr = fract(q);",
          "  float d1 = 8.0;",
          "  float d2 = 8.0;",
          "  for (int i = -1; i <= 1; i++)",
          "  for (int j = -1; j <= 1; j++)",
          "  for (int k = -1; k <= 1; k++) {",
          "    vec3 o = vec3(float(i), float(j), float(k));",
          "    vec3 r = o + zooHash3(cell + o) * 0.8 + 0.1 - fr;",
          "    float d = dot(r, r);",
          "    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }",
          "  }",
          "  return vec2(sqrt(d1), sqrt(d2));",
          "}",
        ].join("\n"),
      )
      .replace(
        "#include <color_fragment>",
        [
          "#include <color_fragment>",
          "float zooGold = 0.0;",
          "if (vZooPat > 0.5) {",
          "  if (vZooPat < 1.5) {",
          "    float zs = sin(vZooP.z * 26.0 + vZooP.y * 7.0 + sin(vZooP.y * 9.0 + vZooP.z * 3.0) * 1.2);",
          "    diffuseColor.rgb *= mix(0.06, 1.0, smoothstep(-0.12, 0.12, zs));",
          "  } else if (vZooPat < 2.5) {",
          "    float zs = sin(vZooP.y * 34.0 + vZooP.z * 4.0 + sin(vZooP.x * 20.0) * 0.6);",
          "    diffuseColor.rgb *= mix(0.06, 1.0, smoothstep(-0.12, 0.12, zs));",
          "  } else {",
          "    vec2 zc = zooCells(vZooP * 5.5);",
          "    float edge = smoothstep(0.05, 0.13, zc.y - zc.x);",
          "    if (vZooPat < 3.5) {",
          "      diffuseColor.rgb = mix(vec3(0.98, 0.9, 0.74), diffuseColor.rgb * vec3(0.95, 0.62, 0.36), edge);",
          "    } else {",
          "      zooGold = 1.0;",
          "      diffuseColor.rgb = mix(vec3(1.0, 0.96, 0.78), vec3(1.0, 0.72, 0.18), edge);",
          "    }",
          "  }",
          "}",
        ].join("\n"),
      )
      .replace(
        "#include <roughnessmap_fragment>",
        ["#include <roughnessmap_fragment>", "roughnessFactor = mix(roughnessFactor, 0.28, zooGold);"].join("\n"),
      )
      .replace(
        "#include <metalnessmap_fragment>",
        ["#include <metalnessmap_fragment>", "metalnessFactor = mix(metalnessFactor, 0.75, zooGold);"].join("\n"),
      )
      .replace(
        "#include <emissivemap_fragment>",
        [
          "#include <emissivemap_fragment>",
          "float zooSheen = 0.5 + 0.5 * sin(uZooTime * 2.4 + vZooP.y * 3.0 + vZooP.z * 2.0);",
          "totalEmissiveRadiance += zooGold * vec3(0.55, 0.36, 0.06) * (0.35 + 0.45 * zooSheen);",
        ].join("\n"),
      );
  };
  // One program for every animal: the patch is the same text every time.
  material.customProgramCacheKey = () => "vibe-zoo-coat-1";
  return { material, setTime: (t) => (uTime.value = t) };
}

// ---- The herd -------------------------------------------------------------------------

export interface AnimalState {
  x: number;
  z: number;
  y: number;
  yaw: number;
  scale: number;
  /** Stride phase, radians. */
  phase: number;
  gait: number;
  speed: number;
  /** Head pitch (down is positive) and yaw. */
  pitch: number;
  look: number;
  /** 0 standing, 1 lying flat. */
  lie: number;
  tx: number;
  tz: number;
  /** Seconds until the next decision. */
  wait: number;
  mode: "idle" | "walk" | "graze" | "lie" | "run";
  seed: number;
}

/**
 * One species' instanced pair. `set(i, a)` writes animal i's matrices and
 * gait from its state.
 */
export class Herd {
  body: THREE.InstancedMesh;
  head: THREE.InstancedMesh;
  gait: THREE.InstancedBufferAttribute;
  geo: SpeciesGeo;
  private m = new THREE.Matrix4();
  private hm = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private origin: THREE.Vector3;

  constructor(geo: SpeciesGeo, count: number, mat: THREE.Material, opts: { headGeo?: THREE.BufferGeometry; shadows?: boolean; origin: THREE.Vector3 }) {
    this.geo = geo;
    this.origin = opts.origin;
    const head = opts.headGeo ?? geo.head;
    this.gait = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2);
    this.gait.setUsage(THREE.DynamicDrawUsage);
    // Both geometries need the per-animal gait attribute (the head ignores it).
    geo.body.setAttribute("aGait", this.gait);
    if (!head.getAttribute("aGait")) head.setAttribute("aGait", new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2));
    this.body = new THREE.InstancedMesh(geo.body, mat, count);
    this.head = new THREE.InstancedMesh(head, mat, count);
    for (const m of [this.body, this.head]) {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.castShadow = !!opts.shadows;
      m.receiveShadow = true;
    }
  }

  setTint(i: number, c: THREE.Color) {
    this.body.setColorAt(i, c);
    this.head.setColorAt(i, c);
  }

  set(i: number, a: AnimalState) {
    const g = this.geo;
    const sink = g.legLen * a.lie * a.scale;
    this.p.set(a.x + this.origin.x, a.y - sink + Math.abs(Math.sin(a.phase)) * 0.025 * a.gait * a.scale, a.z + this.origin.z);
    this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, a.yaw);
    this.s.setScalar(a.scale);
    this.m.compose(this.p, this.q, this.s);
    this.body.setMatrixAt(i, this.m);
    // Head: body matrix, then up to the neck, then the pitch and the turn.
    this.e.set(a.pitch, a.look, 0, "YXZ");
    this.hm.makeRotationFromEuler(this.e).setPosition(g.neck);
    this.hm.premultiply(this.m);
    this.head.setMatrixAt(i, this.hm);
    this.gait.setXY(i, a.phase, a.gait);
  }

  commit() {
    this.body.instanceMatrix.needsUpdate = true;
    this.head.instanceMatrix.needsUpdate = true;
    this.gait.needsUpdate = true;
  }

  dispose() {
    this.body.geometry.dispose();
    this.head.geometry.dispose();
    this.body.dispose();
    this.head.dispose();
  }
}
