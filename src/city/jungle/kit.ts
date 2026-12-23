/**
 * A small merge helper for the Glass Jungle: add three primitives with a
 * matrix and a colour (or a colour per vertex), get one mesh per material.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type Paint = number | THREE.Color | ((x: number, y: number, z: number) => THREE.Color);

const tmp = new THREE.Color();

export class Bin {
  private parts: THREE.BufferGeometry[] = [];

  /** `g` is consumed. */
  add(g: THREE.BufferGeometry, m: THREE.Matrix4 | null, paint: Paint): this {
    let geo = g.index ? g.toNonIndexed() : g;
    if (geo !== g) g.dispose();
    for (const k of Object.keys(geo.attributes)) if (k !== "position" && k !== "normal") geo.deleteAttribute(k);
    if (m) geo.applyMatrix4(m);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const p = geo.attributes.position;
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const c = typeof paint === "function" ? paint(p.getX(i), p.getY(i), p.getZ(i)) : tmp.set(paint as THREE.ColorRepresentation);
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    this.parts.push(geo);
    return this;
  }

  /** Raw triangles (positions in triples), flat shaded. */
  tris(pos: number[], paint: Paint): this {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return this.add(g, null, paint);
  }

  get empty() {
    return this.parts.length === 0;
  }

  mesh(mat: THREE.Material, name: string): THREE.Mesh {
    const geo = this.parts.length ? mergeGeometries(this.parts, false)! : new THREE.BufferGeometry();
    for (const p of this.parts) p.dispose();
    this.parts = [];
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    return m;
  }
}

/** Seeded random, the same jungle on every machine. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const up = new THREE.Vector3(0, 1, 0);
const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const vd = new THREE.Vector3();
const sc = new THREE.Vector3();

/** A matrix that stands a unit-height Y-up primitive between a and b. */
export function between(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, thick = 1): THREE.Matrix4 {
  va.set(a.x, a.y, a.z);
  vb.set(b.x, b.y, b.z);
  vd.subVectors(vb, va);
  const len = vd.length() || 1e-4;
  q.setFromUnitVectors(up, vd.multiplyScalar(1 / len));
  sc.set(thick, len, thick);
  return m4.compose(va.add(vb).multiplyScalar(0.5), q, sc).clone();
}

export function at(x: number, y: number, z: number, ry = 0, s: number | [number, number, number] = 1, rx = 0, rz = 0): THREE.Matrix4 {
  const e = new THREE.Euler(rx, ry, rz, "YXZ");
  const ss = typeof s === "number" ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s);
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(e), ss);
}
