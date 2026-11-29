/**
 * Penguins, drawn as one instanced mesh per body part.
 *
 * A penguin is ten primitives (body, belly, head, face, two eyes, beak, two
 * feet, two flippers, a scarf and an optional crown); a flock of forty is
 * therefore a dozen draw calls rather than four hundred. Each frame the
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
  const dark = keep(new THREE.MeshStandardMaterial({ color: 0x1b2430, roughness: 0.55 }));
  const white = keep(new THREE.MeshStandardMaterial({ color: 0xf7f7f2, roughness: 0.7 }));
  const orange = keep(new THREE.MeshStandardMaterial({ color: 0xff9a1f, roughness: 0.5 }));
  const eye = keep(new THREE.MeshBasicMaterial({ color: 0x0b0d10 }));
  const scarf = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }));
  const gold = keep(new THREE.MeshStandardMaterial({ color: 0xffd34d, roughness: 0.3, metalness: 0.7, emissive: 0x6a4a00, emissiveIntensity: 0.4 }));
  for (const m of [dark, white, orange, scarf, gold]) m.userData.noSnow = true;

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
  const sphere = () => new THREE.SphereGeometry(1, 14, 10);
  add(sphere(), dark, M([0, 0.52, 0], [0.38, 0.52, 0.34]));
  add(sphere(), white, M([0, 0.48, 0.12], [0.31, 0.42, 0.25]));
  add(sphere(), dark, M([0, 1.02, 0.02], [0.25, 0.24, 0.24]));
  add(sphere(), white, M([0, 1.0, 0.13], [0.18, 0.16, 0.13]));
  const eyeGeo = new THREE.SphereGeometry(0.042, 8, 6);
  add(eyeGeo, eye, M([-0.085, 1.07, 0.235]));
  add(eyeGeo.clone(), eye, M([0.085, 1.07, 0.235]));
  const beak = new THREE.ConeGeometry(0.065, 0.2, 8);
  beak.rotateX(Math.PI / 2);
  add(beak, orange, M([0, 0.98, 0.3]));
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
  const crown = new THREE.CylinderGeometry(0.15, 0.13, 0.15, 6, 1, true);
  add(crown, gold, M([0, 1.31, 0.02]), { crown: true });

  const base = new THREE.Matrix4();
  const tmp = new THREE.Matrix4();
  const pivot = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const col = new THREE.Color();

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
          tmp.copy(part.local);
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
