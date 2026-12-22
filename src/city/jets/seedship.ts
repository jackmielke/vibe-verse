/**
 * The Life Star's seedship: a teardrop with two leaves for wings. The same
 * shape parked in the Bloom Dock (`src/city/lifestar`) and flown round the
 * city (`index.ts` here), so the one you walk up to is the one you get.
 * Nose toward -Z, standing on y = 0.
 */
import * as THREE from "three";

export interface SeedPart {
  g: THREE.BufferGeometry;
  color: number;
  /** Over 0: it shines, this much. */
  glow: number;
}

/** Paint for each of the three berths: hull, leaves. */
export const SEED_PAINT = [
  { name: "Dewdrop", hull: 0xeaf6ff, trim: 0x2f9fe0 },
  { name: "Petal", hull: 0xffe3f1, trim: 0xff6fae },
  { name: "Pollen", hull: 0xfff0cf, trim: 0xffa63d },
] as const;

export function seedshipParts(hullColor: number, trim: number, legs = true): SeedPart[] {
  const out: SeedPart[] = [];
  const put = (g: THREE.BufferGeometry, color: number, glow = 0) => out.push({ g, color, glow });
  const PI = Math.PI;
  const hull = new THREE.LatheGeometry([[0, -4.4], [0.5, -4.1], [1.25, -3], [1.75, -1.4], [1.85, 0.2], [1.5, 2], [0.9, 3.4], [0.3, 4.3], [0, 4.6]].map(([a, b]) => new THREE.Vector2(a, b)), 28);
  hull.rotateX(-PI / 2);
  hull.scale(1, 0.82, 1);
  hull.translate(0, 2.1, 0);
  hull.computeVertexNormals();
  put(hull, hullColor);
  const can = new THREE.SphereGeometry(1.15, 22, 14);
  can.scale(1, 0.8, 1.7);
  can.translate(0, 2.95, -1.1);
  put(can, 0x1c3d5c);
  const ring = new THREE.TorusGeometry(1.7, 0.16, 8, 32);
  ring.scale(1, 0.82, 1);
  ring.translate(0, 2.1, 1.2);
  put(ring, trim);
  for (const s of [-1, 1]) {
    const w = new THREE.SphereGeometry(1, 18, 10);
    w.scale(2.7, 0.12, 1.15);
    w.rotateZ(s * 0.32);
    w.rotateY(s * 0.4);
    w.translate(s * 3.3, 2.9, 1.0);
    put(w, trim);
    const v = new THREE.BoxGeometry(4.4, 0.06, 0.09);
    v.rotateZ(s * 0.32);
    v.rotateY(s * 0.4);
    v.translate(s * 3.3, 3.08, 1.0);
    put(v, 0xffffff, 1.1);
    if (!legs) continue;
    const leg = new THREE.CylinderGeometry(0.1, 0.14, 1.5, 8);
    leg.rotateZ(s * 0.35);
    leg.translate(s * 1.5, 0.7, 0.8);
    put(leg, 0x5a6f86);
    const foot = new THREE.CylinderGeometry(0.4, 0.5, 0.14, 14);
    foot.translate(s * 1.76, 0.08, 0.8);
    put(foot, 0x5a6f86);
  }
  if (legs) {
    const nose = new THREE.CylinderGeometry(0.1, 0.14, 1.4, 8);
    nose.translate(0, 0.7, -2.4);
    put(nose, 0x5a6f86);
  }
  const jet = new THREE.TorusGeometry(0.62, 0.15, 8, 24);
  jet.translate(0, 2.1, 3.7);
  put(jet, 0x9ff3ff, 1.9);
  return out;
}
