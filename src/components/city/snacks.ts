/**
 * Snack Storm: God mode's food weather. Sandwiches, pizza slices, donuts,
 * burgers, hot dogs and watermelon wedges tumble out of the sky around you,
 * land on whatever is underneath (streets, roofs, a car), squash a little,
 * sit there long enough to be noticed, then sink away and fall again.
 *
 * Budget: six InstancedMeshes (one per food, vertex coloured, one material
 * between them) and no lights. Every piece is cartoon sized, about a metre
 * across, so it reads from a chase camera.
 *
 * Like the rain, the pieces only exist inside a box that rides with the
 * player. Unlike the rain they keep their world position once they land,
 * so you can walk away from a burger; a piece that ends up too far from you
 * simply falls again somewhere near.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const PER_KIND = 34;
const HALF = 34; // half the box's width, metres
const TOP = 46; // how far above the player they start
const FALL = 10.5; // terminal speed, m/s; slow enough to see what it is
const SIT = [5, 11] as const; // seconds a landed snack stays
const UP = new THREE.Vector3(0, 1, 0);

type Snack = {
  x: number; y: number; z: number;
  vy: number;
  ground: number;
  /** Tumble axis and rate while falling; the landed rest pose after. */
  ax: THREE.Vector3; spin: number; angle: number;
  rest: THREE.Quaternion;
  /** <0 falling; >=0 seconds since landing. */
  landed: number;
  sit: number;
  scale: number;
};

/** One coloured part, painted into the geometry's vertex colours. */
function part(geo: THREE.BufferGeometry, color: string, at: [number, number, number] = [0, 0, 0], rot?: [number, number, number]) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (rot) g.rotateX(rot[0]).rotateY(rot[1]).rotateZ(rot[2]);
  g.translate(at[0], at[1], at[2]);
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal" && k !== "color") g.deleteAttribute(k);
  return g;
}

function merge(parts: THREE.BufferGeometry[]) {
  const g = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  g.computeBoundingSphere();
  return g;
}

/** Each food, built from primitives, centred, roughly a metre across. */
function foods(): THREE.BufferGeometry[] {
  const bread = "#e8c27a";
  const crust = "#b9803d";
  const sandwich = merge([
    part(new THREE.BoxGeometry(1, 0.16, 1), bread, [0, -0.2, 0]),
    part(new THREE.BoxGeometry(1.06, 0.06, 1.06), "#5fb53a", [0, -0.09, 0]),
    part(new THREE.BoxGeometry(0.98, 0.09, 0.98), "#d9535a", [0, -0.02, 0]),
    part(new THREE.BoxGeometry(1.04, 0.05, 1.04), "#f4c531", [0, 0.05, 0], [0, Math.PI / 4, 0]),
    part(new THREE.BoxGeometry(1, 0.16, 1), bread, [0, 0.16, 0]),
  ]);
  const pizza = merge([
    // A wedge: a one-segment slice of a cylinder.
    part(new THREE.CylinderGeometry(1.05, 1.05, 0.08, 1, 1, false, -Math.PI / 9, (Math.PI * 2) / 9), "#f2c14e", [0, 0, -0.5]),
    part(new THREE.CylinderGeometry(1.08, 1.08, 0.12, 6, 1, true, -Math.PI / 9, (Math.PI * 2) / 9), crust, [0, 0, -0.5]),
    part(new THREE.CylinderGeometry(0.11, 0.11, 0.1, 10), "#c0392b", [0.12, 0.03, 0.15]),
    part(new THREE.CylinderGeometry(0.1, 0.1, 0.1, 10), "#c0392b", [-0.12, 0.03, 0.3]),
    part(new THREE.CylinderGeometry(0.1, 0.1, 0.1, 10), "#c0392b", [0.02, 0.03, 0.48]),
  ]);
  const donut = merge([
    part(new THREE.TorusGeometry(0.42, 0.2, 10, 20), "#d6a25c", [0, 0, 0], [Math.PI / 2, 0, 0]),
    part(new THREE.TorusGeometry(0.42, 0.205, 6, 20, Math.PI * 2), "#f28fb8", [0, 0.06, 0], [Math.PI / 2, 0, 0]),
  ]);
  const burger = merge([
    part(new THREE.CylinderGeometry(0.5, 0.52, 0.16, 18), bread, [0, -0.24, 0]),
    part(new THREE.CylinderGeometry(0.56, 0.56, 0.05, 18), "#5fb53a", [0, -0.13, 0]),
    part(new THREE.CylinderGeometry(0.53, 0.53, 0.16, 18), "#6b3a1f", [0, -0.03, 0]),
    part(new THREE.BoxGeometry(0.85, 0.04, 0.85), "#f4c531", [0, 0.07, 0], [0, Math.PI / 4, 0]),
    part(new THREE.SphereGeometry(0.52, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), bread, [0, 0.09, 0]),
  ]);
  const hotdog = merge([
    part(new THREE.CapsuleGeometry(0.2, 0.75, 4, 10), bread, [0.13, 0, 0], [0, 0, Math.PI / 2]),
    part(new THREE.CapsuleGeometry(0.2, 0.75, 4, 10), bread, [-0.13, 0, 0], [0, 0, Math.PI / 2]),
    part(new THREE.CapsuleGeometry(0.13, 1.0, 4, 10), "#b8452e", [0, 0.1, 0], [0, 0, Math.PI / 2]),
    part(new THREE.BoxGeometry(0.9, 0.03, 0.05), "#f4c531", [0, 0.24, 0]),
  ].map((g) => g.rotateY(Math.PI / 2)));
  const melon = merge([
    part(new THREE.CylinderGeometry(0.62, 0.62, 0.2, 14, 1, false, 0, Math.PI), "#e84b5a", [0, 0, 0], [Math.PI / 2, 0, 0]),
    part(new THREE.CylinderGeometry(0.7, 0.7, 0.22, 14, 1, true, 0, Math.PI), "#3f9a45", [0, 0, 0], [Math.PI / 2, 0, 0]),
    part(new THREE.SphereGeometry(0.045, 6, 4), "#2a1a12", [0.2, 0.25, 0.11]),
    part(new THREE.SphereGeometry(0.045, 6, 4), "#2a1a12", [-0.18, 0.3, 0.11]),
    part(new THREE.SphereGeometry(0.045, 6, 4), "#2a1a12", [0.0, 0.4, 0.11]),
  ]);
  return [sandwich, pizza, donut, burger, hotdog, melon];
}

export interface SnackStorm {
  group: THREE.Group;
  setActive(on: boolean): void;
  setGround(fn: (x: number, z: number, y: number) => number): void;
  /** `origin` is the weather group's world position (its children are relative to it). */
  update(dt: number, center: THREE.Vector3, origin: THREE.Vector3): void;
  /** For a check script: how many are falling, how many have landed. */
  count(): { falling: number; landed: number };
  dispose(): void;
}

export function createSnacks(): SnackStorm {
  const group = new THREE.Group();
  group.visible = false;
  const geos = foods();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0 });
  const meshes = geos.map((g) => {
    const m = new THREE.InstancedMesh(g, mat, PER_KIND);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    m.castShadow = true;
    group.add(m);
    return m;
  });
  let groundAt: ((x: number, z: number, y: number) => number) | null = null;
  let active = false;
  let seeded = false;
  const all: Snack[][] = meshes.map(() => []);

  const spawn = (s: Snack, c: THREE.Vector3, high: boolean) => {
    s.x = c.x + (Math.random() * 2 - 1) * HALF;
    s.z = c.z + (Math.random() * 2 - 1) * HALF;
    // On the first fill they are spread through the whole column, so the
    // storm is already going rather than all arriving in one wave.
    s.y = c.y + (high ? TOP : 4 + Math.random() * TOP);
    s.vy = -FALL * (0.55 + Math.random() * 0.45);
    let g = c.y - 1;
    if (groundAt) {
      const h = groundAt(s.x, s.z, s.y);
      if (Number.isFinite(h)) g = h;
    }
    s.ground = g;
    s.ax.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    s.spin = 1.5 + Math.random() * 3;
    s.angle = Math.random() * Math.PI * 2;
    s.rest.setFromAxisAngle(UP, Math.random() * Math.PI * 2);
    s.landed = -1;
    s.sit = SIT[0] + Math.random() * (SIT[1] - SIT[0]);
    s.scale = 0.85 + Math.random() * 0.45;
  };

  const seed = (c: THREE.Vector3) => {
    for (const list of all) {
      list.length = 0;
      for (let i = 0; i < PER_KIND; i++) {
        const s: Snack = {
          x: 0, y: 0, z: 0, vy: 0, ground: 0, ax: new THREE.Vector3(), spin: 0, angle: 0,
          rest: new THREE.Quaternion(), landed: -1, sit: 0, scale: 1,
        };
        spawn(s, c, false);
        list.push(s);
      }
    }
    seeded = true;
  };

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const sc = new THREE.Vector3();
  let falling = 0;
  let landedN = 0;

  return {
    group,
    setActive(on) {
      active = on;
      group.visible = on;
      if (!on) seeded = false;
    },
    setGround(fn) { groundAt = fn; },
    update(dt, center, origin) {
      if (!active) return;
      if (!seeded) seed(center);
      const step = Math.min(dt, 0.1);
      falling = 0;
      landedN = 0;
      for (let k = 0; k < meshes.length; k++) {
        const list = all[k];
        for (let i = 0; i < list.length; i++) {
          const s = list[i];
          const far = Math.abs(s.x - center.x) > HALF + 12 || Math.abs(s.z - center.z) > HALF + 12;
          if (far) spawn(s, center, true);
          let squash = 1;
          let sink = 0;
          if (s.landed < 0) {
            falling++;
            s.y += s.vy * step;
            s.angle += s.spin * step;
            q.setFromAxisAngle(s.ax, s.angle);
            if (s.y <= s.ground + 0.25 * s.scale) {
              s.y = s.ground + 0.25 * s.scale;
              s.landed = 0;
            }
          } else {
            landedN++;
            s.landed += step;
            q.copy(s.rest);
            // A squash on impact, a little bounce back, then still.
            const t = s.landed;
            if (t < 0.35) squash = 1 - 0.35 * Math.sin((t / 0.35) * Math.PI);
            // At the end it sinks into the ground and shrinks away.
            const out = t - s.sit;
            if (out > 0) sink = Math.min(1, out / 0.8);
            if (out > 0.8) spawn(s, center, true);
          }
          const size = s.scale * (1 - sink * 0.9);
          sc.set(size * (2 - squash), size * squash, size * (2 - squash));
          p.set(s.x - origin.x, s.y - origin.y - sink * 0.3, s.z - origin.z);
          m4.compose(p, q, sc);
          meshes[k].setMatrixAt(i, m4);
        }
        meshes[k].instanceMatrix.needsUpdate = true;
      }
    },
    count: () => ({ falling, landed: landedN }),
    dispose() {
      for (const g of geos) g.dispose();
      mat.dispose();
      for (const m of meshes) m.dispose();
      group.clear();
    },
  };
}
