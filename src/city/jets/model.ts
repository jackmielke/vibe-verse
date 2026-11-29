/**
 * The Vibe Angel airframe: an original twin-tail stunt jet, built from
 * primitives with its paint in the vertex colours, so one geometry and one
 * material draw every jet in the squadron.
 *
 * Deep blue with gold: gold leading edges, gold fin tips, a gold cheat line
 * down each side and a gold chevron on the spine. No real squadron's crest,
 * numbers or lettering, on purpose.
 *
 * Body frame matches `flight.ts`: nose +Z, canopy +Y, left wing +X. About
 * 15 m long and 11 m across, which is roughly a real fighter.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export const BLUE = 0x1a3d9c;
export const GOLD = 0xf3c13a;
const DARK = 0x10131a;
const GLASS = 0x0d1a33;
const STEEL = 0x50555e;

function paint(g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  if (n !== g) g.dispose();
  for (const k of Object.keys(n.attributes)) if (k !== "position" && k !== "normal") n.deleteAttribute(k);
  if (!n.attributes.normal) n.computeVertexNormals();
  const c = new THREE.Color(hex);
  const count = n.attributes.position.count;
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  n.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  return n;
}

/** A flat panel from a polygon in the body's XZ plane, `t` thick, at height `y`. */
function panel(pts: Array<[number, number]>, t: number, y: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false });
  // Shape (x, y) -> body (x, z); extrusion -> down.
  g.rotateX(Math.PI / 2);
  g.translate(0, y + t / 2, 0);
  return g;
}

const mirror = (pts: Array<[number, number]>) => pts.map(([x, z]) => [-x, z] as [number, number]).reverse();

/** A fin from a polygon in the body's YZ plane (pts are [z, y]), `t` thick. */
function fin(pts: Array<[number, number]>, t: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false });
  // Shape (x, y) -> body (z, y); extrusion along x.
  g.rotateY(-Math.PI / 2);
  g.translate(t / 2, 0, 0);
  return g;
}

export function buildJetGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, hex: number) => parts.push(paint(g, hex));

  // Fuselage: narrow at the front, fat over the engines.
  const body = new THREE.CylinderGeometry(0.62, 0.8, 9.5, 14, 1);
  body.rotateX(Math.PI / 2);
  body.translate(0, 0, -0.6);
  add(body, BLUE);
  const nose = new THREE.ConeGeometry(0.62, 3.6, 14);
  nose.rotateX(Math.PI / 2);
  nose.translate(0, 0, 4.15 + 1.8);
  add(nose, BLUE);
  // Gold nose band.
  const band = new THREE.CylinderGeometry(0.64, 0.64, 0.35, 14, 1, true);
  band.rotateX(Math.PI / 2);
  band.translate(0, 0, 4.0);
  add(band, GOLD);
  // Engine section and two nozzles.
  const tailcone = new THREE.CylinderGeometry(0.8, 0.7, 1.6, 14);
  tailcone.rotateX(Math.PI / 2);
  tailcone.translate(0, 0, -6.1);
  add(tailcone, BLUE);
  for (const x of [0.38, -0.38]) {
    const n = new THREE.CylinderGeometry(0.36, 0.4, 1.1, 12, 1, true);
    n.rotateX(Math.PI / 2);
    n.translate(x, -0.05, -7.3);
    add(n, STEEL);
    const hole = new THREE.CircleGeometry(0.33, 12);
    hole.rotateY(Math.PI);
    hole.translate(x, -0.05, -7.6);
    add(hole, DARK);
  }
  // Canopy.
  const canopy = new THREE.SphereGeometry(0.55, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  canopy.scale(0.95, 0.9, 2.7);
  canopy.translate(0, 0.42, 2.6);
  add(canopy, GLASS);
  // Intakes, either side under the wing root.
  for (const x of [0.9, -0.9]) {
    const box = new THREE.BoxGeometry(0.5, 0.8, 3.2);
    box.translate(x, -0.25, 0.2);
    add(box, BLUE);
    const mouth = new THREE.PlaneGeometry(0.42, 0.7);
    mouth.translate(x, -0.25, 1.81);
    add(mouth, DARK);
  }
  // Gold cheat lines along the sides.
  for (const x of [0.79, -0.79]) {
    const s = new THREE.BoxGeometry(0.05, 0.18, 8.2);
    s.translate(x, 0.05, -1.4);
    add(s, GOLD);
  }

  // Wings: a cropped delta with a leading-edge extension along the body.
  const wing: Array<[number, number]> = [
    [0.7, 3.0],
    [1.4, 0.6],
    [5.6, -2.5],
    [5.6, -3.6],
    [0.7, -4.2],
  ];
  add(panel(wing, 0.16, -0.1), BLUE);
  add(panel(mirror(wing), 0.16, -0.1), BLUE);
  // Gold leading edges and tips, a hair above the wing.
  const lead: Array<[number, number]> = [
    [1.4, 0.6],
    [5.6, -2.5],
    [5.6, -3.1],
    [1.4, 0.0],
  ];
  add(panel(lead, 0.04, 0.0), GOLD);
  add(panel(mirror(lead), 0.04, 0.0), GOLD);
  // Stabilators.
  const stab: Array<[number, number]> = [
    [0.7, -5.5],
    [3.3, -7.1],
    [3.3, -7.8],
    [0.7, -7.6],
  ];
  add(panel(stab, 0.12, -0.2), BLUE);
  add(panel(mirror(stab), 0.12, -0.2), BLUE);
  // Gold chevron on the spine, behind the canopy.
  const chev: Array<[number, number]> = [
    [0, 0.8],
    [0.55, -0.4],
    [0.55, -1.0],
    [0, 0.2],
    [-0.55, -1.0],
    [-0.55, -0.4],
  ];
  add(panel(chev, 0.03, 0.7), GOLD);

  // Twin tails, canted out.
  const tailPts: Array<[number, number]> = [
    [-4.2, 0.4],
    [-6.6, 3.0],
    [-7.6, 3.0],
    [-7.3, 0.4],
  ];
  const tipPts: Array<[number, number]> = [
    [-6.25, 2.6],
    [-6.6, 3.0],
    [-7.6, 3.0],
    [-7.55, 2.6],
  ];
  for (const side of [1, -1]) {
    for (const [pts, hex] of [[tailPts, BLUE], [tipPts, GOLD]] as const) {
      const f = fin(pts as Array<[number, number]>, hex === GOLD ? 0.16 : 0.12);
      f.rotateZ(-side * 0.36);
      f.translate(side * 0.75, 0.2, 0);
      add(f, hex);
    }
  }

  const merged = mergeGeometries(parts, false) ?? new THREE.BufferGeometry();
  parts.forEach((p) => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

/** Landing gear: three legs and wheels, shown only on the ground. */
export function buildGearGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const leg = (x: number, z: number, h: number) => {
    const l = new THREE.CylinderGeometry(0.07, 0.07, h, 6);
    l.translate(x, -0.6 - h / 2 + 0.3, z);
    parts.push(paint(l, STEEL));
    const w = new THREE.CylinderGeometry(0.3, 0.3, 0.22, 12);
    w.rotateZ(Math.PI / 2);
    w.translate(x, -0.85, z);
    parts.push(paint(w, DARK));
  };
  leg(0, 3.6, 0.7);
  leg(1.6, -1.6, 0.7);
  leg(-1.6, -1.6, 0.7);
  const m = mergeGeometries(parts, false) ?? new THREE.BufferGeometry();
  parts.forEach((p) => p.dispose());
  return m;
}
