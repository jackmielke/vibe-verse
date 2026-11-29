/**
 * The two penguin armies from the Penguin Legion paintings in the Vibe
 * Gallery, drawn as instanced meshes (one per body part, like the snow
 * penguins in src/city/snow/penguins.ts, so a whole battle is a few dozen
 * draw calls).
 *
 * - The Red Legion: steel helmet with a red crest, red tunic, a tall red
 *   rectangular shield with a gold boss, and a short sword that chops.
 * - The Brown Militia: plain steel helmet, brown tunic, a round wooden
 *   shield, and a long spear that thrusts.
 */
import * as THREE from "three";

export type ArmyKind = "legion" | "militia";

export interface WarriorPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** 0 standing, 1 full waddle. */
  walk: number;
  phase: number;
  /** 0 upright, 1 flat out (beaten). */
  down: number;
  /** 0..1 through a swing or a thrust. */
  attack: number;
  /** 0..1, a jolt when hit. */
  flinch: number;
  /** 0..1, a victory hop. */
  cheer: number;
  scale: number;
}

interface Part {
  mesh: THREE.InstancedMesh;
  local: THREE.Matrix4;
  flipper?: -1 | 1;
  feet?: -1 | 1;
  /** Rides the right flipper and animates as the weapon. */
  weapon?: boolean;
}

export interface Army {
  group: THREE.Group;
  draw(poses: readonly WarriorPose[], n?: number): void;
  dispose(): void;
}

export function createArmy(kind: ArmyKind, max: number, opts: { shadows?: boolean } = {}): Army {
  const group = new THREE.Group();
  group.name = `penguin-${kind}`;
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);
  const legion = kind === "legion";
  const dark = keep(new THREE.MeshStandardMaterial({ color: 0x1b2430, roughness: 0.55 }));
  const white = keep(new THREE.MeshStandardMaterial({ color: 0xf7f4ea, roughness: 0.7 }));
  const orange = keep(new THREE.MeshStandardMaterial({ color: 0xff9a1f, roughness: 0.5 }));
  const eye = keep(new THREE.MeshBasicMaterial({ color: 0x0b0d10 }));
  const steel = keep(new THREE.MeshStandardMaterial({ color: 0xb9bec6, roughness: 0.35, metalness: 0.75 }));
  const tunic = keep(new THREE.MeshStandardMaterial({ color: legion ? 0xc4162a : 0x7a4a26, roughness: 0.8 }));
  const shieldM = keep(new THREE.MeshStandardMaterial({ color: legion ? 0xd0182c : 0x8a5a30, roughness: 0.6 }));
  const gold = keep(new THREE.MeshStandardMaterial({ color: 0xffc23d, roughness: 0.3, metalness: 0.7, emissive: 0x4a3000, emissiveIntensity: 0.4 }));
  const wood = keep(new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.8 }));
  for (const m of [dark, white, orange, steel, tunic, shieldM, gold, wood]) m.userData.noSnow = true;

  const parts: Part[] = [];
  const M = (pos: [number, number, number], scale: [number, number, number] = [1, 1, 1], rot: [number, number, number] = [0, 0, 0]) =>
    new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale));
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, local: THREE.Matrix4, extra: Partial<Part> = {}) => {
    const mesh = new THREE.InstancedMesh(keep(geo), mat, max);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = !!opts.shadows;
    group.add(mesh);
    parts.push({ mesh, local, ...extra });
    return mesh;
  };
  const sphere = () => new THREE.SphereGeometry(1, 14, 10);
  // Body.
  add(sphere(), dark, M([0, 0.52, 0], [0.38, 0.52, 0.34]));
  add(sphere(), white, M([0, 0.5, 0.12], [0.3, 0.4, 0.25]));
  add(sphere(), dark, M([0, 1.02, 0.02], [0.25, 0.24, 0.24]));
  add(sphere(), white, M([0, 0.99, 0.13], [0.18, 0.15, 0.13]));
  const eyeGeo = new THREE.SphereGeometry(0.042, 8, 6);
  add(eyeGeo, eye, M([-0.085, 1.05, 0.235]));
  add(eyeGeo.clone(), eye, M([0.085, 1.05, 0.235]));
  // A cross little brow, so they look like they mean it.
  const brow = new THREE.BoxGeometry(0.11, 0.025, 0.02);
  add(brow, eye, M([-0.085, 1.11, 0.24], [1, 1, 1], [0, 0, -0.35]));
  add(brow.clone(), eye, M([0.085, 1.11, 0.24], [1, 1, 1], [0, 0, 0.35]));
  const beak = new THREE.ConeGeometry(0.065, 0.2, 8);
  beak.rotateX(Math.PI / 2);
  add(beak, orange, M([0, 0.97, 0.3]));
  const foot = new THREE.BoxGeometry(0.15, 0.05, 0.24);
  add(foot, orange, M([-0.13, 0.025, 0.08]), { feet: -1 });
  add(foot.clone(), orange, M([0.13, 0.025, 0.08]), { feet: 1 });
  const flip = new THREE.SphereGeometry(1, 10, 8);
  flip.scale(0.05, 0.25, 0.12);
  flip.translate(0, -0.22, 0);
  add(flip, dark, M([-0.36, 0.78, 0]), { flipper: -1 });
  add(flip.clone(), dark, M([0.36, 0.78, 0]), { flipper: 1 });
  // Tunic: a skirt round the middle and a band across the chest.
  const skirt = new THREE.CylinderGeometry(0.36, 0.42, 0.3, 16, 1, true);
  add(skirt, tunic, M([0, 0.36, 0]));
  const band = new THREE.TorusGeometry(0.33, 0.05, 6, 18);
  band.rotateX(Math.PI / 2);
  add(band, legion ? gold : wood, M([0, 0.55, 0.01]));
  // Helmet: a steel cap with cheek guards, and the legion's red crest.
  const cap = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  add(cap, steel, M([0, 1.06, 0.01], [0.27, 0.24, 0.27]));
  const rim = new THREE.TorusGeometry(0.27, 0.025, 6, 20);
  rim.rotateX(Math.PI / 2);
  add(rim, steel, M([0, 1.07, 0.01]));
  if (legion) {
    const crest = new THREE.BoxGeometry(0.06, 0.16, 0.42);
    add(crest, tunic, M([0, 1.35, -0.02]));
  } else {
    const knob = new THREE.SphereGeometry(0.045, 8, 6);
    add(knob, steel, M([0, 1.32, 0.01]));
  }
  // Shield, held on the left out in front.
  if (legion) {
    const s = new THREE.BoxGeometry(0.06, 0.66, 0.46);
    add(s, shieldM, M([-0.4, 0.58, 0.18], [1, 1, 1], [0, 0.35, 0]));
    const boss = new THREE.SphereGeometry(0.07, 10, 8);
    add(boss, gold, M([-0.44, 0.58, 0.2], [1, 1, 1], [0, 0.35, 0]));
  } else {
    const s = new THREE.CylinderGeometry(0.3, 0.3, 0.05, 20);
    s.rotateZ(Math.PI / 2);
    add(s, shieldM, M([-0.42, 0.6, 0.16], [1, 1, 1], [0, 0.35, 0]));
    const boss = new THREE.SphereGeometry(0.06, 10, 8);
    add(boss, steel, M([-0.46, 0.6, 0.18], [1, 1, 1], [0, 0.35, 0]));
  }
  // Weapon, in the right flipper's "hand", pointing forward.
  if (legion) {
    const blade = new THREE.BoxGeometry(0.04, 0.06, 0.5);
    blade.translate(0, 0, 0.32);
    add(blade, steel, M([0, -0.4, 0]), { weapon: true });
    const hilt = new THREE.BoxGeometry(0.16, 0.05, 0.05);
    hilt.translate(0, 0, 0.06);
    add(hilt, gold, M([0, -0.4, 0]), { weapon: true });
  } else {
    // Along the arm (its -y), so held out it points where the penguin faces.
    const shaft = new THREE.CylinderGeometry(0.018, 0.018, 1.7, 6);
    shaft.translate(0, -0.35, 0);
    add(shaft, wood, M([0, -0.4, 0]), { weapon: true });
    const tip = new THREE.ConeGeometry(0.045, 0.2, 6);
    tip.rotateX(Math.PI);
    tip.translate(0, -1.28, 0);
    add(tip, steel, M([0, -0.4, 0]), { weapon: true });
  }

  const base = new THREE.Matrix4();
  const tmp = new THREE.Matrix4();
  const pivot = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();

  return {
    group,
    draw(poses, n = poses.length) {
      n = Math.min(n, max);
      for (const part of parts) part.mesh.count = n;
      for (let i = 0; i < n; i++) {
        const P = poses[i];
        const roll = Math.sin(P.phase) * 0.14 * P.walk;
        const hop = Math.abs(Math.sin(P.phase)) * 0.05 * P.walk + Math.sin(P.cheer * Math.PI) * 0.45;
        e.set(P.down * 1.35 - P.flinch * 0.35, P.yaw, roll * (1 - P.down), "YXZ");
        q.setFromEuler(e);
        p.set(P.x, P.y + hop + P.down * 0.32, P.z);
        s.setScalar(P.scale);
        base.compose(p, q, s);
        const k = Math.sin(P.attack * Math.PI);
        for (const part of parts) {
          if (part.flipper || part.weapon) {
            const side = part.flipper ?? 1;
            let ang = side * (0.18 + 0.25 * P.walk + Math.sin(P.phase * 2) * 0.1 * P.walk);
            let pitch = 0;
            if (side === 1) {
              // Arm forward to hold the weapon level; a chop or a thrust on attack.
              pitch = legion ? -1.25 - 1.5 * k : -1.45;
              ang = 0.2;
              if (P.cheer > 0) pitch = -2.8;
            } else if (P.cheer > 0) {
              pitch = -2.6;
            }
            if (P.down > 0.5) { ang = side * 1.3; pitch = 0; }
            pivot.makeRotationFromEuler(e.set(pitch, 0, ang, "XYZ"));
            if (part.weapon) {
              // The weapon's local sits at the hand along the flipper; the
              // flipper's own shoulder offset comes first.
              tmp.makeTranslation(0.36, 0.78, 0).multiply(pivot);
              if (!legion && k > 0) tmp.multiply(pivot.makeTranslation(0, -0.55 * k, 0));
              tmp.multiply(part.local);
            } else {
              tmp.copy(part.local).multiply(pivot);
            }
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
        }
      }
      for (const part of parts) part.mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      trash.forEach((t) => t.dispose());
      group.removeFromParent();
    },
  };
}
