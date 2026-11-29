/**
 * A lumpy rock island with a flat walkable top: the shape both The Rock and
 * Penguin Point stand on. The cliff runs from the seabed to the plateau; the
 * plateau is boxed in strips so its round edge holds.
 */
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { merge } from "../landmarks/common";

export function buildIslet(o: {
  group: THREE.Group;
  boxes: WorldBox[];
  keep: <T extends { dispose(): void }>(t: T) => T;
  x: number;
  z: number;
  top: number;
  r: number;
  cliff: THREE.Material;
  cap: THREE.Material;
  seed?: number;
}) {
  const { group, boxes, keep, x: cx, z: cz, top, r } = o;
  const s = o.seed ?? 0;
  const g = new THREE.CylinderGeometry(r, r + 14, 30, 28, 4);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const a = Math.atan2(z, x);
    const n = Math.sin(a * 5 + s) * 2.2 + Math.sin(a * 11 + 1.3 + s * 2) * 1.2 + Math.sin(y * 0.4 + a * 3) * 1.1;
    const k = 1 + (y < 14 ? n / r : 0);
    pos.setXYZ(i, x * k, y, z * k);
  }
  g.computeVertexNormals();
  g.translate(cx, top - 15, cz);
  const cliff = new THREE.Mesh(keep(g), o.cliff);
  cliff.receiveShadow = true;
  group.add(cliff);
  const cap = new THREE.Mesh(keep(new THREE.CircleGeometry(r - 0.5, 40).rotateX(-Math.PI / 2).translate(cx, top + 0.02, cz)), o.cap);
  cap.receiveShadow = true;
  group.add(cap);
  const strips = 14;
  const step = (2 * r) / strips;
  for (let i = 0; i < strips; i++) {
    const z0 = -r + i * step;
    const zm = z0 <= 0 && z0 + step >= 0 ? 0 : Math.min(Math.abs(z0), Math.abs(z0 + step));
    const half = Math.sqrt(Math.max(0, r * r - zm * zm)) - 1;
    boxes.push({ minX: cx - half, maxX: cx + half, minZ: cz + z0, maxZ: cz + z0 + step, base: top - 3, height: top });
  }
}

/** A plank dock at sea level with steps up the cliff to the plateau. `side` is +1 (south) or -1 (north). */
export function buildDock(o: {
  group: THREE.Group;
  boxes: WorldBox[];
  keep: <T extends { dispose(): void }>(t: T) => T;
  x: number;
  z: number;
  top: number;
  r: number;
  side: 1 | -1;
  wood: THREE.Material;
  stone: THREE.Material;
}) {
  const { group, boxes, keep, x: dx, top, r, side } = o;
  const edge = o.z + side * r; // plateau rim
  const dz = edge + side * 10;
  const g = new THREE.BoxGeometry(6, 0.4, 14);
  g.translate(dx, 1.3, dz);
  group.add(new THREE.Mesh(keep(g), o.wood));
  // Pilings.
  const piles: THREE.BufferGeometry[] = [];
  for (const px of [-2.6, 2.6]) for (const pz of [-6, -2, 2, 6]) piles.push(new THREE.CylinderGeometry(0.18, 0.18, 3, 6).translate(dx + px, -0.2, dz + pz));
  const pm = new THREE.Mesh(keep(merge(piles)), o.wood);
  group.add(pm);
  boxes.push({ minX: dx - 3, maxX: dx + 3, minZ: dz - 7, maxZ: dz + 7, base: 0.9, height: 1.5 });
  // Steps from the dock up to the rim: thin boxes, each from its own start to the rim.
  const n = 18;
  const z0 = dz - side * 7; // dock's inner end
  for (let i = 0; i < n; i++) {
    const h = 1.5 + ((top - 1.5) * (i + 1)) / n;
    const za = z0 - side * i * ((Math.abs(z0 - edge) + 1) / n);
    boxes.push({ minX: dx - 1.5, maxX: dx + 1.5, minZ: Math.min(za, edge - side * 2), maxZ: Math.max(za, edge - side * 2), base: h - 1, height: h });
  }
  const len = Math.abs(z0 - edge) + 2;
  const path = new THREE.BoxGeometry(3, 0.4, Math.hypot(len, top - 1.5));
  path.rotateX(side * Math.atan2(top - 1.5, len));
  path.translate(dx, (top + 1.5) / 2, (z0 + edge - side * 2) / 2);
  group.add(new THREE.Mesh(keep(path), o.stone));
  /** The dock's outer end at deck height, and the way out to sea from it. */
  return { end: new THREE.Vector3(dx, 1.5, dz + side * 7), out: new THREE.Vector3(0, 0, side) };
}
