/**
 * A tiny merge kit: pieces go in with a colour, come out as one vertex
 * coloured geometry per bucket, so a whole street of houses is a handful of
 * draw calls.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const tmpColor = new THREE.Color();

export class Kit {
  private parts: THREE.BufferGeometry[] = [];

  /** Add a geometry (consumed), already placed, painted one colour. */
  add(g: THREE.BufferGeometry, color: number, m?: THREE.Matrix4) {
    let geo = g.index ? g.toNonIndexed() : g;
    if (geo !== g) g.dispose();
    if (m) geo.applyMatrix4(m);
    geo.deleteAttribute("uv");
    if (!geo.getAttribute("normal")) geo.computeVertexNormals();
    const n = geo.getAttribute("position").count;
    const c = new Float32Array(n * 3);
    tmpColor.setHex(color);
    for (let i = 0; i < n; i++) {
      c[i * 3] = tmpColor.r;
      c[i * 3 + 1] = tmpColor.g;
      c[i * 3 + 2] = tmpColor.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(c, 3));
    this.parts.push(geo);
    return this;
  }

  /** An axis-aligned box by its min and max corners. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: number, m?: THREE.Matrix4) {
    const g = new THREE.BoxGeometry(Math.abs(x1 - x0) || 0.001, Math.abs(y1 - y0) || 0.001, Math.abs(z1 - z0) || 0.001);
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    return this.add(g, color, m);
  }

  /** A vertical cylinder between two heights. */
  post(x: number, z: number, y0: number, y1: number, r: number, color: number, seg = 6, m?: THREE.Matrix4) {
    const g = new THREE.CylinderGeometry(r, r, y1 - y0, seg);
    g.translate(x, (y0 + y1) / 2, z);
    return this.add(g, color, m);
  }

  get empty() {
    return this.parts.length === 0;
  }

  /** Everything added so far as one geometry (the kit is emptied). */
  build(): THREE.BufferGeometry {
    const g = this.parts.length ? mergeGeometries(this.parts, false) ?? new THREE.BufferGeometry() : new THREE.BufferGeometry();
    for (const p of this.parts) p.dispose();
    this.parts = [];
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/** A gable roof (triangular prism) spanning x0..x1, ridge along z. */
export function gablePrism(x0: number, x1: number, y: number, rise: number, z0: number, z1: number) {
  const shape = new THREE.Shape();
  shape.moveTo(x0, 0);
  shape.lineTo(x1, 0);
  shape.lineTo((x0 + x1) / 2, rise);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.abs(z1 - z0), bevelEnabled: false });
  g.translate(0, y, Math.min(z0, z1));
  return g;
}
