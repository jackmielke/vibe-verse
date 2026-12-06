/**
 * The aircraft of Defend London, all original and all made of primitives:
 * the player's Vibe Bulldog biplane, the Frostwing's icy triplane fighters,
 * twin-engine bombers and great silver-blue zeppelins, plus barrage balloons.
 *
 * Each design is baked once into one merged geometry per material and the
 * geometry is shared by every copy, so a raider is three or four draw calls,
 * not thirty. Propellers stay separate so they can spin.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type Slot = "body" | "trim" | "dark" | "glow" | "skin";

interface Design {
  parts: Partial<Record<Slot, THREE.BufferGeometry>>;
  props: Array<{ x: number; y: number; z: number; r: number }>;
}

const E = new THREE.Euler();
const Q = new THREE.Quaternion();
const M = new THREE.Matrix4();

class Baker {
  lists: Partial<Record<Slot, THREE.BufferGeometry[]>> = {};
  props: Design["props"] = [];
  add(slot: Slot, g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    E.set(rx, ry, rz);
    Q.setFromEuler(E);
    M.compose(new THREE.Vector3(x, y, z), Q, new THREE.Vector3(sx, sy, sz));
    const geo = g.index ? g.toNonIndexed() : g;
    geo.applyMatrix4(M);
    for (const k of Object.keys(geo.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") geo.deleteAttribute(k);
    (this.lists[slot] ??= []).push(geo);
  }
  done(): Design {
    const parts: Design["parts"] = {};
    for (const [k, list] of Object.entries(this.lists) as Array<[Slot, THREE.BufferGeometry[]]>) {
      const m = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      if (m) {
        m.computeBoundingSphere();
        parts[k] = m;
      }
    }
    return { parts, props: this.props };
  }
}

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt: number, rb: number, h: number, s = 10) => new THREE.CylinderGeometry(rt, rb, h, s);

/** A biplane or triplane, nose toward +z. `wings` is 2 or 3. */
function plane(wings: 2 | 3, span: number): Design {
  const b = new Baker();
  // Fuselage: a tapered box, a round cowl, a tail.
  b.add("body", cyl(0.55, 0.3, 5.2, 8), 0, 0, -0.4, Math.PI / 2, 0, 0);
  b.add("dark", cyl(0.62, 0.6, 0.9, 12), 0, 0, 2.3, Math.PI / 2, 0, 0);
  b.add("trim", box(0.1, 1.1, 0.9), 0, 0.6, -2.8);
  b.add("trim", box(2.6, 0.08, 0.8), 0, 0.1, -2.7);
  // Wings, struts and the cockpit.
  const gap = 1.05;
  for (let i = 0; i < wings; i++) {
    const y = (i - (wings - 1) / 2) * gap + 0.2;
    const w = span * (1 - i * 0.06);
    b.add("body", box(w, 0.1, 1.2), 0, y, 0.7);
    b.add("trim", box(w * 0.18, 0.11, 1.21), w * 0.38, y, 0.7);
    b.add("trim", box(w * 0.18, 0.11, 1.21), -w * 0.38, y, 0.7);
  }
  const top = ((wings - 1) / 2) * gap + 0.2;
  const bot = -((wings - 1) / 2) * gap + 0.2;
  for (const sx of [-1, 1]) {
    for (const k of [0.25, 0.75]) {
      b.add("dark", cyl(0.04, 0.04, top - bot, 4), sx * span * 0.42 * k + sx * 0.3, (top + bot) / 2, 0.7);
    }
    // Undercarriage.
    b.add("dark", cyl(0.04, 0.04, 1.0, 4), sx * 0.5, -0.8, 1.2, 0, 0, sx * 0.3);
    b.add("dark", cyl(0.35, 0.35, 0.15, 12), sx * 0.75, -1.3, 1.2, 0, 0, Math.PI / 2);
  }
  b.add("dark", cyl(0.42, 0.42, 0.3, 10), 0, 0.55, -0.3);
  b.props.push({ x: 0, y: 0, z: 2.85, r: 1.3 });
  return b.done();
}

function bomber(): Design {
  const b = new Baker();
  b.add("body", cyl(0.9, 0.5, 9, 10), 0, 0, 0, Math.PI / 2, 0, 0);
  b.add("dark", new THREE.SphereGeometry(0.9, 12, 8), 0, 0, 4.4);
  b.add("glow", new THREE.SphereGeometry(0.5, 10, 8), 0, 0.3, 4.7, 0, 0, 0, 1, 0.7, 1);
  b.add("trim", box(0.12, 2.2, 1.5), 0, 1.0, -4.2);
  b.add("trim", box(4.4, 0.1, 1.2), 0, 0.2, -4.1);
  for (const y of [-0.3, 1.1]) {
    b.add("body", box(16, 0.14, 2), 0, y, 0.8);
    b.add("trim", box(3, 0.15, 2.02), 6.5, y, 0.8);
    b.add("trim", box(3, 0.15, 2.02), -6.5, y, 0.8);
  }
  for (const sx of [-1, 1]) {
    for (const k of [2.8, 6]) b.add("dark", cyl(0.05, 0.05, 1.4, 4), sx * k, 0.4, 0.8);
    // An engine nacelle on each side, with its own propeller.
    b.add("dark", cyl(0.45, 0.35, 2.2, 10), sx * 3, 0.4, 1.4, Math.PI / 2, 0, 0);
    b.props.push({ x: sx * 3, y: 0.4, z: 2.6, r: 1.25 });
  }
  return b.done();
}

function zeppelin(): Design {
  const b = new Baker();
  const L = 46;
  b.add("skin", new THREE.SphereGeometry(1, 28, 16), 0, 0, 0, 0, 0, 0, 7, 7, L / 2);
  // Ribs: rings round the envelope.
  for (let k = -4; k <= 4; k++) {
    const z = (k / 5) * (L / 2);
    const r = 7 * Math.sqrt(Math.max(0, 1 - (z / (L / 2)) ** 2)) + 0.05;
    b.add("trim", new THREE.TorusGeometry(r, 0.12, 4, 32), 0, 0, z);
  }
  // An orange band and the tail fins.
  b.add("trim", cyl(7.06, 7.06, 2.4, 28), 0, 0, 7, Math.PI / 2, 0, 0, 1, 1, 1);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    b.add("body", box(0.3, 7, 8), Math.sin(a) * 6, Math.cos(a) * 6, -L / 2 + 7, 0, 0, -a);
  }
  // Gondola with lit windows, and two engine cars.
  b.add("dark", box(2.4, 2, 10), 0, -8, 3);
  b.add("glow", box(2.45, 0.5, 8), 0, -7.8, 3);
  for (const sx of [-1, 1]) {
    b.add("dark", cyl(0.8, 0.6, 3.2, 10), sx * 5.5, -6, -6, Math.PI / 2, 0, 0);
    b.props.push({ x: sx * 5.5, y: -6, z: -8, r: 1.8 });
  }
  return b.done();
}

function balloon(): Design {
  const b = new Baker();
  b.add("skin", new THREE.SphereGeometry(1, 18, 12), 0, 0, 0, 0, 0, 0, 3.2, 3.2, 6);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    b.add("skin", new THREE.SphereGeometry(1, 10, 6), Math.cos(a) * 2.4, Math.sin(a) * 2.4, -4.8, 0, 0, 0, 0.5, 0.5 + (i === 0 ? 1.2 : 0.6), 1.8);
  }
  return b.done();
}

export type ModelKind = "player" | "fighter" | "bomber" | "zeppelin" | "balloon";

const PAINT: Record<ModelKind, Partial<Record<Slot, number>>> = {
  player: { body: 0x6f7d4e, trim: 0xd9322f, dark: 0x2b2420, glow: 0xffd27a },
  fighter: { body: 0x9fd4ff, trim: 0x1b2d4f, dark: 0x1a2230, glow: 0x9ff6ff },
  bomber: { body: 0xb8dcf5, trim: 0x274a7a, dark: 0x1a2230, glow: 0x9ff6ff },
  zeppelin: { skin: 0xa9c4d6, trim: 0xff8a2a, body: 0x6f8ea6, dark: 0x1e2733, glow: 0x9ff6ff },
  balloon: { skin: 0xc8ccd2 },
};

export interface ModelKit {
  make(kind: ModelKind): { group: THREE.Group; props: THREE.Object3D[]; body: THREE.Mesh[] };
  dispose(): void;
}

export function createModels(): ModelKit {
  const designs: Record<ModelKind, Design> = {
    player: plane(2, 9),
    fighter: plane(3, 7.2),
    bomber: bomber(),
    zeppelin: zeppelin(),
    balloon: balloon(),
  };
  const mats = new Map<string, THREE.Material>();
  const mat = (kind: ModelKind, slot: Slot) => {
    const key = kind + slot;
    let m = mats.get(key);
    if (!m) {
      const color = PAINT[kind][slot] ?? 0xffffff;
      m = slot === "glow"
        ? new THREE.MeshBasicMaterial({ color })
        : new THREE.MeshStandardMaterial({
            color,
            roughness: slot === "skin" ? 0.45 : 0.7,
            metalness: slot === "skin" ? 0.35 : 0.1,
            emissive: color,
            emissiveIntensity: 0.06,
          });
      mats.set(key, m);
    }
    return m;
  };
  const propGeo = new THREE.BoxGeometry(1, 0.16, 0.06);
  const hubGeo = new THREE.SphereGeometry(0.18, 8, 6);
  const propMat = new THREE.MeshStandardMaterial({ color: 0x5a3a20, roughness: 0.6 });
  const blurMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, depthWrite: false });
  const blurGeo = new THREE.CircleGeometry(1, 20);
  return {
    make(kind) {
      const d = designs[kind];
      const group = new THREE.Group();
      const body: THREE.Mesh[] = [];
      for (const [slot, geo] of Object.entries(d.parts) as Array<[Slot, THREE.BufferGeometry]>) {
        const m = new THREE.Mesh(geo, mat(kind, slot));
        group.add(m);
        body.push(m);
      }
      const props: THREE.Object3D[] = [];
      for (const p of d.props) {
        const pg = new THREE.Group();
        pg.position.set(p.x, p.y, p.z);
        const a = new THREE.Mesh(propGeo, propMat);
        a.scale.x = p.r * 2;
        const c = new THREE.Mesh(propGeo, propMat);
        c.scale.x = p.r * 2;
        c.rotation.z = Math.PI / 2;
        const disc = new THREE.Mesh(blurGeo, blurMat);
        disc.scale.setScalar(p.r);
        pg.add(a, c, new THREE.Mesh(hubGeo, propMat), disc);
        group.add(pg);
        props.push(pg);
      }
      return { group, props, body };
    },
    dispose() {
      for (const d of Object.values(designs)) for (const g of Object.values(d.parts)) g?.dispose();
      mats.forEach((m) => m.dispose());
      propGeo.dispose();
      hubGeo.dispose();
      propMat.dispose();
      blurMat.dispose();
      blurGeo.dispose();
    },
  };
}
