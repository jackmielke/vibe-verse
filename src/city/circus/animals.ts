/**
 * The Vibe Circus's two stars, built from primitives with real joints: Sir
 * Pounce the lion and Peanut the elephant.
 *
 * Unlike the safari's herds (instanced, legs swung in a shader), there are
 * exactly two of these and they have to do things a herd never does: rear up,
 * bow, leap through a hoop, stand on a drum, carry a rider. So each is a small
 * hierarchy of groups and about twenty meshes sharing a handful of materials.
 *
 *     root (x, z, yaw)
 *      └ lift (y: the ground, the drum, the top of a leap)
 *         ├ hind legs (stay planted when rearing)
 *         └ pivot (at the hind hips; pitches back to rear, forward to bow)
 *            ├ body, head, tail, front legs, saddle
 *
 * Everything faces +z with its feet at y = 0. `pose()` is the whole
 * animation interface, so the AI, the rider and the ringmaster all drive the
 * same handful of numbers.
 */
import * as THREE from "three";

export type AnimalKind = "lion" | "elephant";

export interface AnimalPose {
  /** Stride phase, radians, and how hard it is moving (0 still, 1 walk, 2 gallop). */
  phase: number;
  gait: number;
  /** 0..1: up on the hind legs. */
  rear: number;
  /** 0..1: front down, a bow. */
  bow: number;
  /** 0..1: mouth open (roar) or trunk up (trumpet, spray). */
  call: number;
  /** -1..1: body lean into a leap (+ nose up). */
  pitch: number;
  /** 0..1: legs tucked, for the top of a leap. */
  tuck: number;
  /** Seconds, for idle motion (tail, ears, breathing). */
  t: number;
}

export interface Animal {
  kind: AnimalKind;
  root: THREE.Group;
  lift: THREE.Group;
  pivot: THREE.Group;
  /** Saddle top, in pivot space. */
  saddle: THREE.Vector3;
  /** Where the water comes out (elephant) or the roar (lion), in world space. */
  mouth(out: THREE.Vector3): THREE.Vector3;
  /** Where a rider sits, in world space. */
  seat(out: THREE.Vector3): THREE.Vector3;
  pose(p: AnimalPose): void;
  /** Body length and shoulder height, for spacing and hoop clearance. */
  length: number;
  height: number;
  dispose(): void;
}

export function restPose(): AnimalPose {
  return { phase: 0, gait: 0, rear: 0, bow: 0, call: 0, pitch: 0, tuck: 0, t: 0 };
}

const mats = new Map<string, THREE.MeshStandardMaterial>();
function mat(key: string, color: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  let m = mats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, ...o });
    mats.set(key, m);
  }
  return m;
}
let users = 0;

function mesh(g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, shadow = true) {
  const o = new THREE.Mesh(g, m);
  o.castShadow = shadow;
  o.receiveShadow = false;
  parent.add(o);
  return o;
}
const ell = (rx: number, ry: number, rz: number, seg = 14) => new THREE.SphereGeometry(1, seg, Math.max(8, seg - 4)).scale(rx, ry, rz);

interface Leg {
  hip: THREE.Group;
  knee: THREE.Group;
  front: boolean;
  side: number;
  len: number;
}

/** A leg: a hip group with a thigh, a knee group with a shin and a foot. */
function buildLeg(parent: THREE.Object3D, x: number, y: number, z: number, upper: number, lower: number, r: number, m: THREE.Material, foot: THREE.Material, front: boolean, side: number, footR: number, footH: number): Leg {
  const hip = new THREE.Group();
  hip.position.set(x, y, z);
  parent.add(hip);
  mesh(new THREE.CylinderGeometry(r * 1.15, r, upper, 10).translate(0, -upper / 2, 0), m, hip);
  mesh(ell(r * 1.2, r * 1.1, r * 1.25, 10), m, hip);
  const knee = new THREE.Group();
  knee.position.y = -upper;
  hip.add(knee);
  mesh(new THREE.CylinderGeometry(r, r * 0.92, lower, 10).translate(0, -lower / 2, 0), m, knee);
  mesh(new THREE.CylinderGeometry(footR, footR * 1.05, footH, 12).translate(0, -lower + footH / 2 - 0.02, footR * 0.12), foot, knee);
  return { hip, knee, front, side, len: upper + lower };
}

// ---- Sir Pounce, the lion ------------------------------------------------------------

export function buildLion(): Animal {
  users++;
  const fur = mat("lion-fur", 0xe0a54a);
  const furLight = mat("lion-light", 0xf3d199);
  const mane = mat("lion-mane", 0x9a4a1c, { roughness: 0.95 });
  const dark = mat("ink", 0x1b1410, { roughness: 0.4 });
  const white = mat("eye-white", 0xffffff, { roughness: 0.3 });
  const nose = mat("lion-nose", 0x5a2a22, { roughness: 0.5 });
  const red = mat("circus-red", 0xc9202c, { roughness: 0.55 });
  const gold = mat("circus-gold", 0xf2c14e, { roughness: 0.3, metalness: 0.6, emissive: 0x3a2800 });
  const pink = mat("mouth", 0x8a1f2a, { roughness: 0.6 });

  const root = new THREE.Group();
  root.name = "circus-lion";
  const lift = new THREE.Group();
  root.add(lift);
  const HIP_Y = 0.95;
  const HIP_Z = -0.62;
  const pivot = new THREE.Group();
  pivot.position.set(0, HIP_Y, HIP_Z);
  lift.add(pivot);
  const P = (x: number, y: number, z: number) => new THREE.Vector3(x, y - HIP_Y, z - HIP_Z);

  // Body: a barrel chest tapering to the haunches.
  const body = mesh(ell(0.42, 0.44, 0.95), fur, pivot);
  body.position.copy(P(0, 1.02, 0.05));
  const chest = mesh(ell(0.46, 0.5, 0.5), fur, pivot);
  chest.position.copy(P(0, 1.08, 0.55));
  const belly = mesh(ell(0.3, 0.25, 0.7), furLight, pivot);
  belly.position.copy(P(0, 0.8, 0.1));

  // The head, on a neck group so it can toss for a roar.
  const neck = new THREE.Group();
  neck.position.copy(P(0, 1.32, 0.88));
  pivot.add(neck);
  const maneBall = mesh(ell(0.62, 0.62, 0.5, 16), mane, neck);
  maneBall.position.set(0, 0.12, 0.05);
  // Tufts round the mane's rim, so it reads as hair rather than a ball.
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const tuft = mesh(new THREE.ConeGeometry(0.15, 0.42, 6), mane, neck);
    tuft.position.set(Math.cos(a) * 0.6, 0.12 + Math.sin(a) * 0.6, -0.02);
    tuft.rotation.z = a - Math.PI / 2;
  }
  const head = mesh(ell(0.34, 0.34, 0.36), fur, neck);
  head.position.set(0, 0.14, 0.3);
  const muzzle = mesh(ell(0.22, 0.15, 0.2), furLight, neck);
  muzzle.position.set(0, 0.02, 0.58);
  mesh(ell(0.08, 0.06, 0.06), nose, neck).position.set(0, 0.1, 0.76);
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.06, 0.45);
  neck.add(jaw);
  mesh(ell(0.17, 0.07, 0.2), furLight, jaw).position.set(0, -0.04, 0.12);
  const mouthIn = mesh(ell(0.13, 0.05, 0.13), pink, jaw);
  mouthIn.position.set(0, 0.0, 0.14);
  for (const s of [-1, 1]) {
    const eye = mesh(ell(0.075, 0.085, 0.05), white, neck, false);
    eye.position.set(s * 0.14, 0.27, 0.6);
    mesh(ell(0.04, 0.05, 0.03), dark, neck, false).position.set(s * 0.145, 0.27, 0.64);
    const ear = mesh(ell(0.1, 0.11, 0.05), fur, neck);
    ear.position.set(s * 0.26, 0.46, 0.26);
  }
  // A little red fez with a gold tassel: he is in show business.
  const fez = mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.2, 12), red, neck);
  fez.position.set(0.08, 0.6, 0.28);
  fez.rotation.z = -0.25;
  mesh(new THREE.SphereGeometry(0.04, 8, 6), gold, neck).position.set(0.06, 0.71, 0.28);

  // Tail: two segments and a tuft.
  const tail = new THREE.Group();
  tail.position.copy(P(0, 1.1, -0.9));
  pivot.add(tail);
  mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.7, 6).translate(0, -0.35, 0), fur, tail);
  const tail2 = new THREE.Group();
  tail2.position.y = -0.7;
  tail.add(tail2);
  mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.5, 6).translate(0, -0.25, 0), fur, tail2);
  mesh(ell(0.1, 0.14, 0.1), mane, tail2).position.y = -0.55;

  // Saddle: a red blanket with gold trim, and a seat on it.
  const saddleY = 1.47;
  const blanket = mesh(new THREE.BoxGeometry(0.98, 0.06, 0.8), red, pivot);
  blanket.position.copy(P(0, saddleY - 0.06, 0.05));
  const trim = mesh(new THREE.BoxGeometry(1.0, 0.04, 0.82), gold, pivot);
  trim.position.copy(P(0, saddleY - 0.1, 0.05));
  for (const s of [-1, 1]) {
    const flap = mesh(new THREE.BoxGeometry(0.04, 0.42, 0.72), red, pivot);
    flap.position.copy(P(s * 0.47, saddleY - 0.28, 0.05));
    flap.rotation.z = s * 0.18;
  }

  const legs: Leg[] = [];
  const legR = 0.1;
  for (const s of [-1, 1]) {
    // Front legs hang off the chest (pivot); hind legs off the lift.
    const f = buildLeg(pivot, s * 0.24, 0.95 - HIP_Y, 0.62 - HIP_Z, 0.46, 0.42, legR, fur, furLight, true, s, 0.13, 0.1);
    legs.push(f);
    const h = buildLeg(lift, s * 0.24, HIP_Y, HIP_Z, 0.46, 0.42, legR * 1.1, fur, furLight, false, s, 0.13, 0.1);
    legs.push(h);
  }
  // A haunch over each hind leg.
  for (const s of [-1, 1]) mesh(ell(0.2, 0.3, 0.34), fur, pivot).position.copy(P(s * 0.25, 0.98, -0.6));

  const saddle = P(0, saddleY, 0.0);
  return {
    kind: "lion",
    root,
    lift,
    pivot,
    saddle,
    length: 2.2,
    height: 1.3,
    mouth(out) {
      neck.updateWorldMatrix(true, false);
      return out.set(0, 0.05, 0.85).applyMatrix4(neck.matrixWorld);
    },
    seat(out) {
      pivot.updateWorldMatrix(true, false);
      return out.copy(saddle).applyMatrix4(pivot.matrixWorld);
    },
    pose(p) {
      animateLegs(legs, p, 0.55);
      pivot.rotation.x = -p.rear * 0.95 + p.bow * 0.32 - p.pitch * 0.25;
      neck.rotation.x = -p.call * 0.45 + p.bow * 0.35 - p.rear * 0.3 + Math.sin(p.t * 1.3) * 0.03;
      neck.rotation.y = Math.sin(p.t * 0.4) * 0.12 * (1 - p.gait * 0.5);
      jaw.rotation.x = p.call * 0.7;
      body.scale.y = 1 + Math.sin(p.t * 1.8) * 0.015;
      tail.rotation.x = -0.6 - p.gait * 0.5 + Math.sin(p.t * 2.1) * 0.15;
      tail.rotation.z = Math.sin(p.t * 1.4) * 0.35;
      tail2.rotation.x = -0.4 + Math.sin(p.t * 2.1 + 1) * 0.3;
    },
    dispose() {
      disposeTree(root);
    },
  };
}

// ---- Peanut, the elephant -----------------------------------------------------------

export function buildElephant(): Animal {
  users++;
  const skin = mat("ele-skin", 0x8e9aa8, { roughness: 0.9 });
  const skinDark = mat("ele-dark", 0x6f7b89, { roughness: 0.9 });
  const ear = mat("ele-ear", 0xc79aa6, { roughness: 0.85 });
  const dark = mat("ink", 0x1b1410, { roughness: 0.4 });
  const white = mat("eye-white", 0xffffff, { roughness: 0.3 });
  const ivory = mat("ivory", 0xf4ecd8, { roughness: 0.4 });
  const red = mat("circus-red", 0xc9202c, { roughness: 0.55 });
  const purple = mat("circus-purple", 0x5b2a9a, { roughness: 0.55 });
  const gold = mat("circus-gold", 0xf2c14e, { roughness: 0.3, metalness: 0.6, emissive: 0x3a2800 });
  const gem = mat("gem", 0x2fd0ff, { roughness: 0.15, emissive: 0x0a6a90 });
  const toe = mat("ele-toe", 0xe8e0cf, { roughness: 0.6 });

  const root = new THREE.Group();
  root.name = "circus-elephant";
  const lift = new THREE.Group();
  root.add(lift);
  const HIP_Y = 1.75;
  const HIP_Z = -1.05;
  const pivot = new THREE.Group();
  pivot.position.set(0, HIP_Y, HIP_Z);
  lift.add(pivot);
  const P = (x: number, y: number, z: number) => new THREE.Vector3(x, y - HIP_Y, z - HIP_Z);

  const body = mesh(ell(1.08, 1.05, 1.55, 18), skin, pivot);
  body.position.copy(P(0, 2.25, 0.05));
  // The head, ears and trunk ride a neck group.
  const neck = new THREE.Group();
  neck.position.copy(P(0, 2.55, 1.35));
  pivot.add(neck);
  const head = mesh(ell(0.78, 0.82, 0.72, 16), skin, neck);
  head.position.set(0, 0.25, 0.32);
  const brow = mesh(ell(0.62, 0.32, 0.4), skin, neck);
  brow.position.set(0, 0.7, 0.42);
  for (const s of [-1, 1]) {
    const e = mesh(ell(0.1, 0.11, 0.06), white, neck, false);
    e.position.set(s * 0.42, 0.42, 0.88);
    mesh(ell(0.055, 0.065, 0.035), dark, neck, false).position.set(s * 0.43, 0.42, 0.93);
    // Tusks.
    const tusk = mesh(new THREE.ConeGeometry(0.075, 0.62, 8), ivory, neck);
    tusk.position.set(s * 0.3, -0.15, 0.95);
    tusk.rotation.set(1.95, 0, s * -0.25);
  }
  const ears: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const eg = new THREE.Group();
    eg.position.set(s * 0.68, 0.35, 0.15);
    neck.add(eg);
    const flap = mesh(new THREE.CircleGeometry(0.72, 18).scale(1, 1.18, 1), ear, eg);
    flap.position.set(s * 0.55, -0.1, 0);
    flap.rotation.y = s * -1.25;
    (flap.material as THREE.Material).side = THREE.DoubleSide;
    const back = mesh(new THREE.CircleGeometry(0.76, 18).scale(1, 1.18, 1), skin, eg);
    back.position.set(s * 0.53, -0.1, -0.03);
    back.rotation.y = s * -1.25 + Math.PI;
    ears.push(eg);
  }
  // Jewelled headpiece: a purple and gold plate with a gem.
  const plate = mesh(new THREE.CylinderGeometry(0.32, 0.4, 0.06, 6).rotateX(Math.PI / 2 - 0.35), purple, neck);
  plate.position.set(0, 0.78, 0.78);
  mesh(new THREE.TorusGeometry(0.36, 0.035, 6, 6).rotateX(-0.35), gold, neck).position.set(0, 0.78, 0.8);
  mesh(new THREE.OctahedronGeometry(0.11), gem, neck).position.set(0, 0.8, 0.86);
  // A plume.
  for (let i = 0; i < 3; i++) {
    const f = mesh(new THREE.ConeGeometry(0.06, 0.55, 6), i === 1 ? red : gold, neck);
    f.position.set((i - 1) * 0.1, 1.2, 0.5);
    f.rotation.z = (i - 1) * -0.3;
  }

  // The trunk: five segments, each a group, so it can curl up.
  const trunk: THREE.Group[] = [];
  {
    let parent: THREE.Object3D = neck;
    const seg = [0.42, 0.4, 0.36, 0.32, 0.28];
    const rad = [0.27, 0.22, 0.18, 0.15, 0.12];
    let y = 0;
    let z = 0;
    for (let i = 0; i < seg.length; i++) {
      const g = new THREE.Group();
      if (i === 0) g.position.set(0, -0.05, 0.92);
      else g.position.set(y, -seg[i - 1], z);
      parent.add(g);
      mesh(new THREE.CylinderGeometry(rad[i], rad[i + 1] ?? rad[i] * 0.85, seg[i], 10).translate(0, -seg[i] / 2, 0), i % 2 ? skinDark : skin, g);
      trunk.push(g);
      parent = g;
      y = 0;
      z = 0;
    }
    mesh(new THREE.TorusGeometry(0.1, 0.03, 6, 10).rotateX(Math.PI / 2), skinDark, trunk[4]).position.y = -0.28;
  }

  // Tail.
  const tail = new THREE.Group();
  tail.position.copy(P(0, 2.4, -1.5));
  pivot.add(tail);
  mesh(new THREE.CylinderGeometry(0.04, 0.07, 1.0, 6).translate(0, -0.5, 0), skin, tail);
  mesh(ell(0.08, 0.16, 0.08), dark, tail).position.y = -1.05;

  // Saddle blanket and a seat.
  const saddleY = 3.32;
  const blanket = mesh(new THREE.CylinderGeometry(1.12, 1.12, 1.5, 18, 1, true, -Math.PI / 2 - 1.2, 2.4).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), red, pivot);
  (blanket.material as THREE.Material).side = THREE.DoubleSide;
  blanket.position.copy(P(0, 2.27, 0.1));
  blanket.scale.set(1.04, 1.06, 1.0);
  for (const s of [-1, 1]) {
    const fringe = mesh(new THREE.BoxGeometry(0.05, 0.12, 1.5), gold, pivot);
    fringe.position.copy(P(s * 1.02, 1.62, 0.1));
  }
  const seat = mesh(new THREE.BoxGeometry(0.75, 0.14, 0.8), purple, pivot);
  seat.position.copy(P(0, saddleY - 0.07, 0.1));
  mesh(new THREE.BoxGeometry(0.8, 0.05, 0.85), gold, pivot).position.copy(P(0, saddleY - 0.16, 0.1));
  const back = mesh(new THREE.BoxGeometry(0.75, 0.5, 0.1), purple, pivot);
  back.position.copy(P(0, saddleY + 0.18, -0.32));

  const legs: Leg[] = [];
  for (const s of [-1, 1]) {
    legs.push(buildLeg(pivot, s * 0.58, 1.75 - HIP_Y, 0.9 - HIP_Z, 0.9, 0.78, 0.29, skin, toe, true, s, 0.34, 0.16));
    legs.push(buildLeg(lift, s * 0.6, HIP_Y, HIP_Z, 0.9, 0.78, 0.31, skin, toe, false, s, 0.35, 0.16));
  }

  const saddle = P(0, saddleY, 0.12);
  return {
    kind: "elephant",
    root,
    lift,
    pivot,
    saddle,
    length: 3.6,
    height: 3.2,
    mouth(out) {
      trunk[4].updateWorldMatrix(true, false);
      return out.set(0, -0.3, 0).applyMatrix4(trunk[4].matrixWorld);
    },
    seat(out) {
      pivot.updateWorldMatrix(true, false);
      return out.copy(saddle).applyMatrix4(pivot.matrixWorld);
    },
    pose(p) {
      animateLegs(legs, p, 0.38);
      pivot.rotation.x = -p.rear * 0.62 + p.bow * 0.22 - p.pitch * 0.15;
      neck.rotation.x = -p.call * 0.3 + p.bow * 0.3 - p.rear * 0.2 + Math.sin(p.t * 0.9) * 0.02;
      neck.rotation.y = Math.sin(p.t * 0.33) * 0.1 * (1 - Math.min(1, p.gait));
      // The trunk swings at rest and curls up (back over the head) to call.
      const sway = Math.sin(p.t * 1.1) * 0.12 * (1 - p.call);
      for (let i = 0; i < trunk.length; i++) {
        const up = p.call * (i === 0 ? -1.0 : -0.55);
        trunk[i].rotation.x = up + (i === 0 ? 0.1 : 0.05) - p.gait * 0.05 + Math.sin(p.t * 1.6 + i * 0.6) * 0.04 * (1 - p.call);
        trunk[i].rotation.z = sway * (i + 1) * 0.35;
      }
      for (let i = 0; i < ears.length; i++) {
        const s = i === 0 ? -1 : 1;
        ears[i].rotation.y = s * (0.12 + Math.sin(p.t * (1.2 + p.call * 4)) * (0.12 + p.call * 0.25));
      }
      tail.rotation.x = -0.25 + Math.sin(p.t * 1.7) * 0.1;
      tail.rotation.z = Math.sin(p.t * 1.2) * 0.3;
      body.scale.y = 1 + Math.sin(p.t * 1.2) * 0.012;
    },
    dispose() {
      disposeTree(root);
    },
  };
}

function animateLegs(legs: Leg[], p: AnimalPose, amp: number) {
  const g = Math.min(2, p.gait);
  const gallop = Math.max(0, g - 1);
  for (const l of legs) {
    // Walk: diagonal pairs. Gallop: fronts together, hinds together.
    const walkOff = (l.front ? 0 : Math.PI) + (l.side > 0 ? Math.PI : 0);
    const galOff = l.front ? 0 : Math.PI * 0.8;
    const off = walkOff * (1 - gallop) + galOff * gallop + (l.side > 0 ? 0.25 * gallop : 0);
    const s = Math.sin(p.phase + off);
    const swing = s * amp * Math.min(1, g) * (1 + gallop * 0.6);
    let hip = swing;
    let knee = Math.max(0, -Math.cos(p.phase + off)) * 0.5 * Math.min(1, g);
    if (l.front) {
      // Rearing: forelegs paw the air. Bowing: they stretch forward and fold.
      hip += -p.rear * (0.9 + Math.sin(p.t * 7) * 0.25 * p.rear) - p.bow * 0.9;
      knee += p.rear * 1.1 + p.bow * 0.2;
      hip += p.tuck * -0.9;
      knee += p.tuck * 1.3;
    } else {
      // Hind legs stay under the body when it rears (the pivot is the hip).
      hip += p.rear * 0.25 + p.tuck * 0.9;
      knee += p.tuck * 0.6;
    }
    l.hip.rotation.x = -hip;
    l.knee.rotation.x = l.front ? knee : knee * 0.4;
  }
}

function disposeTree(root: THREE.Object3D) {
  const geos = new Set<THREE.BufferGeometry>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) geos.add(m.geometry);
  });
  geos.forEach((g) => g.dispose());
  root.removeFromParent();
  users--;
  if (users <= 0) {
    mats.forEach((m) => m.dispose());
    mats.clear();
    users = 0;
  }
}
