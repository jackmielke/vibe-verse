/**
 * Penguins, drawn as one instanced mesh per body part.
 *
 * A penguin is a score of primitives (body, belly, head, face, eyes with a
 * glint, cheek patches, a beak in two halves so it can talk, feet, flippers,
 * a tail, a scarf and an optional crown); a flock of forty is therefore
 * about twenty draw calls rather than eight hundred. Each frame the
 * caller hands every penguin a `PenguinPose` and the flock composes one
 * matrix per part.
 *
 * The waddle is the whole character: a side-to-side roll timed to the feet,
 * flippers held out a little for balance, and a belly flop when hit.
 */
import * as THREE from "three";

export interface PenguinPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** 0 standing still, 1 at full waddle. */
  walk: number;
  /** Phase of the waddle, advanced by the caller with distance walked. */
  phase: number;
  /** 0 upright, 1 flat on its belly. */
  down: number;
  /** 0..1 through a throw; the right flipper swings over. */
  throwT: number;
  /** Scarf colour. */
  color: number;
  crown: boolean;
  /** Overall size (1 is about 1.1 m tall). */
  scale: number;
  /** 0..1 how far the beak is open (talking). */
  talk?: number;
  /** Head pitch (a nod, radians) and turn (radians about y). */
  nod?: number;
  turn?: number;
}

export function blankPose(): PenguinPose {
  return { x: 0, y: -999, z: 0, yaw: 0, walk: 0, phase: 0, down: 0, throwT: 0, color: 0xffffff, crown: false, scale: 1 };
}

interface Part {
  mesh: THREE.InstancedMesh;
  local: THREE.Matrix4;
  /** Flippers pivot at the shoulder; this is which one. */
  flipper?: -1 | 1;
  crown?: boolean;
  scarf?: boolean;
  feet?: -1 | 1;
  /** Turns and nods with the head. */
  head?: boolean;
  /** The lower half of the beak, hinged at its base. */
  jaw?: boolean;
}

export interface Flock {
  group: THREE.Group;
  /** Draw `poses` (only the first `n`). */
  draw(poses: readonly PenguinPose[], n?: number): void;
  dispose(): void;
}

export function createFlock(max: number): Flock {
  const group = new THREE.Group();
  group.name = "penguins";
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);
  // Feathers have a sheen: a little gloss on the back, a soft belly.
  const dark = keep(new THREE.MeshStandardMaterial({ color: 0x18202b, roughness: 0.38, metalness: 0.05 }));
  const white = keep(new THREE.MeshStandardMaterial({ color: 0xf7f6f0, roughness: 0.75 }));
  const orange = keep(new THREE.MeshStandardMaterial({ color: 0xff9a1f, roughness: 0.45 }));
  const cheek = keep(new THREE.MeshStandardMaterial({ color: 0xffc23d, roughness: 0.6, emissive: 0x3a2400, emissiveIntensity: 0.25 }));
  const eye = keep(new THREE.MeshBasicMaterial({ color: 0x0b0d10 }));
  const glint = keep(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const scarf = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }));
  const gold = keep(new THREE.MeshStandardMaterial({ color: 0xffd34d, roughness: 0.3, metalness: 0.7, emissive: 0x6a4a00, emissiveIntensity: 0.4 }));
  for (const m of [dark, white, orange, cheek, scarf, gold]) m.userData.noSnow = true;

  const parts: Part[] = [];
  const M = (pos: [number, number, number], scale: [number, number, number] = [1, 1, 1], rot: [number, number, number] = [0, 0, 0]) =>
    new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale));
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, local: THREE.Matrix4, extra: Partial<Part> = {}) => {
    const mesh = new THREE.InstancedMesh(keep(geo), mat, max);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    group.add(mesh);
    parts.push({ mesh, local, ...extra });
    return mesh;
  };
  const sphere = () => new THREE.SphereGeometry(1, 22, 16);
  // Pear-shaped: a fuller bottom, a narrower chest.
  add(sphere(), dark, M([0, 0.5, 0], [0.39, 0.5, 0.35]));
  add(sphere(), dark, M([0, 0.78, -0.04], [0.3, 0.26, 0.25]));
  add(sphere(), white, M([0, 0.47, 0.12], [0.32, 0.42, 0.26]));
  const H = { head: true } as const;
  add(sphere(), dark, M([0, 1.02, 0.02], [0.25, 0.24, 0.24]), H);
  add(sphere(), white, M([0, 0.99, 0.15], [0.18, 0.16, 0.13]), H);
  // Emperor-style gold patches behind the face.
  add(sphere(), cheek, M([-0.17, 0.97, 0.1], [0.06, 0.09, 0.08], [0, 0, 0.35]), H);
  add(sphere(), cheek, M([0.17, 0.97, 0.1], [0.06, 0.09, 0.08], [0, 0, -0.35]), H);
  const eyeGeo = new THREE.SphereGeometry(0.044, 10, 8);
  add(eyeGeo, eye, M([-0.085, 1.07, 0.232]), H);
  add(eyeGeo.clone(), eye, M([0.085, 1.07, 0.232]), H);
  // A glint in each eye is most of what makes it look alive.
  const glintGeo = new THREE.SphereGeometry(0.013, 6, 5);
  add(glintGeo, glint, M([-0.072, 1.083, 0.268]), H);
  add(glintGeo.clone(), glint, M([0.098, 1.083, 0.268]), H);
  // The beak in two halves: the lower one hinges open to talk.
  const upper = new THREE.ConeGeometry(0.062, 0.2, 10);
  upper.rotateX(Math.PI / 2);
  add(upper, orange, M([0, 0.99, 0.3], [1, 0.62, 1]), H);
  const lower = new THREE.ConeGeometry(0.05, 0.16, 10);
  lower.rotateX(Math.PI / 2);
  add(lower, orange, M([0, 0.962, 0.285], [1, 0.5, 1]), { head: true, jaw: true });
  const foot = new THREE.BoxGeometry(0.15, 0.05, 0.24);
  add(foot, orange, M([-0.13, 0.025, 0.08]), { feet: -1 });
  add(foot.clone(), orange, M([0.13, 0.025, 0.08]), { feet: 1 });
  // Flippers: a flattened sphere hanging from the shoulder pivot.
  const flip = new THREE.SphereGeometry(1, 10, 8);
  flip.scale(0.05, 0.25, 0.12);
  flip.translate(0, -0.22, 0);
  add(flip, dark, M([-0.36, 0.78, 0]), { flipper: -1 });
  add(flip.clone(), dark, M([0.36, 0.78, 0]), { flipper: 1 });
  const ring = new THREE.TorusGeometry(0.24, 0.065, 8, 18);
  ring.rotateX(Math.PI / 2);
  add(ring, scarf, M([0, 0.82, 0.01]), { scarf: true });
  const tail = new THREE.BoxGeometry(0.1, 0.32, 0.06);
  add(tail, scarf, M([0.12, 0.66, 0.24], [1, 1, 1], [0.15, 0, 0.2]), { scarf: true });
  const tailGeo = new THREE.ConeGeometry(0.1, 0.18, 8);
  tailGeo.rotateX(-Math.PI / 2 - 0.5);
  add(tailGeo, dark, M([0, 0.12, -0.3]));
  const crown = new THREE.CylinderGeometry(0.15, 0.13, 0.15, 6, 1, true);
  add(crown, gold, M([0, 1.31, 0.02]), { crown: true, head: true });

  const base = new THREE.Matrix4();
  const tmp = new THREE.Matrix4();
  const pivot = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const col = new THREE.Color();
  const headM = new THREE.Matrix4();
  const jawM = new THREE.Matrix4();
  const NECK = new THREE.Vector3(0, 0.86, 0.02);
  const HINGE = new THREE.Vector3(0, 0.965, 0.22);
  const rot = new THREE.Matrix4();

  return {
    group,
    draw(poses, n = poses.length) {
      n = Math.min(n, max);
      for (const part of parts) part.mesh.count = n;
      for (let i = 0; i < n; i++) {
        const P = poses[i];
        const roll = Math.sin(P.phase) * 0.14 * P.walk;
        const hop = Math.abs(Math.sin(P.phase)) * 0.05 * P.walk;
        // Falling forward onto the belly pivots about the feet.
        e.set(P.down * 1.35, P.yaw, roll * (1 - P.down), "YXZ");
        q.setFromEuler(e);
        p.set(P.x, P.y + hop + P.down * 0.32, P.z);
        s.setScalar(P.scale);
        base.compose(p, q, s);
        col.setHex(P.color);
        // The head turns and nods about the neck; the jaw opens about the beak's root.
        const nod = P.nod ?? 0;
        const turn = P.turn ?? 0;
        headM.makeTranslation(NECK.x, NECK.y, NECK.z).multiply(rot.makeRotationFromEuler(e.set(nod, turn, 0, "YXZ"))).multiply(tmp.makeTranslation(-NECK.x, -NECK.y, -NECK.z));
        jawM.copy(headM).multiply(tmp.makeTranslation(HINGE.x, HINGE.y, HINGE.z)).multiply(rot.makeRotationX((P.talk ?? 0) * 0.55)).multiply(tmp.makeTranslation(-HINGE.x, -HINGE.y, -HINGE.z));
        for (const part of parts) {
          if (part.crown && !P.crown) {
            part.mesh.setMatrixAt(i, zero);
            continue;
          }
          if (part.flipper) {
            const side = part.flipper;
            // Out for balance as it walks; a big swing on the right for a throw.
            let ang = side * (0.18 + 0.25 * P.walk + Math.sin(P.phase * 2) * 0.1 * P.walk);
            let pitch = 0;
            if (side === 1 && P.throwT > 0) {
              const k = Math.sin(P.throwT * Math.PI);
              pitch = -2.6 * k;
              ang = 0.25;
            }
            if (P.down > 0.5) ang = side * 1.3; // flat out on the ice
            pivot.makeRotationFromEuler(e.set(pitch, 0, ang, "XYZ"));
            tmp.copy(part.local).multiply(pivot);
            part.mesh.setMatrixAt(i, tmp.premultiply(base));
            continue;
          }
          if (part.feet) {
            const step = Math.sin(P.phase + (part.feet > 0 ? 0 : Math.PI)) * 0.06 * P.walk;
            tmp.makeTranslation(0, Math.max(0, step), step).multiply(part.local);
            part.mesh.setMatrixAt(i, tmp.premultiply(base));
            continue;
          }
          if (part.jaw) tmp.copy(jawM).multiply(part.local);
          else if (part.head) tmp.copy(headM).multiply(part.local);
          else tmp.copy(part.local);
          part.mesh.setMatrixAt(i, tmp.premultiply(base));
          if (part.scarf) part.mesh.setColorAt(i, col);
        }
      }
      for (const part of parts) {
        part.mesh.instanceMatrix.needsUpdate = true;
        if (part.scarf && part.mesh.instanceColor) part.mesh.instanceColor.needsUpdate = true;
      }
    },
    dispose() {
      trash.forEach((t) => t.dispose());
      group.removeFromParent();
    },
  };
}
