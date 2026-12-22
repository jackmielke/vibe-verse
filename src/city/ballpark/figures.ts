/**
 * Ballplayers for the Vibe Ballpark: low-poly people drawn as five instanced
 * meshes (torsos, heads, caps, legs, arms) however many are on the field, so
 * a whole team game costs five draw calls. Each one is posed every frame from
 * a handful of angles (`Pose`), and the poses are pure functions of a clock:
 * a pitcher's delivery, a run, a batter's swing, a fielder's ready crouch.
 *
 * Figure space: feet at the origin, facing +z, the right hand on -x.
 */
import * as THREE from "three";

export interface Pose {
  /** Shoulders turned about the spine (radians, + turns the chest toward the left hand, +x). */
  twist: number;
  /** Bent forward at the hips. */
  lean: number;
  /** Hip angles, + lifts the leg forward. */
  legL: number;
  legR: number;
  /** Shoulder angles: + swings the arm forward and up (pi is straight up, a full turn past is back down). */
  armL: number;
  armR: number;
  /** Arms out from the side (radians). */
  rollL: number;
  rollR: number;
  /** Body raised or dropped (metres). */
  bob: number;
  /** The front (left) foot's stride toward +z (metres): the whole body shifts half of it. */
  stride: number;
}

export const STAND: Pose = { twist: 0, lean: 0, legL: 0, legR: 0, armL: 0.05, armR: 0.05, rollL: 0.12, rollR: 0.12, bob: 0, stride: 0 };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
};
function mix(a: Pose, b: Pose, t: number): Pose {
  const k = smooth(t);
  return {
    twist: lerp(a.twist, b.twist, k),
    lean: lerp(a.lean, b.lean, k),
    legL: lerp(a.legL, b.legL, k),
    legR: lerp(a.legR, b.legR, k),
    armL: lerp(a.armL, b.armL, k),
    armR: lerp(a.armR, b.armR, k),
    rollL: lerp(a.rollL, b.rollL, k),
    rollR: lerp(a.rollR, b.rollR, k),
    bob: lerp(a.bob, b.bob, k),
    stride: lerp(a.stride, b.stride, k),
  };
}

/**
 * A right-handed pitcher's delivery, keyed on `u`: 0 to 1 is the windup
 * (set, leg kick, stride and cock, then the whip), with the ball leaving the
 * hand at 1; past 1 is the follow-through, in seconds since release (`u - 1`).
 * The throwing arm goes down, back, up behind and over the top, which is one
 * continuous turn of the shoulder angle.
 */
const KEYS: Array<[number, Pose]> = [
  [0, { ...STAND, armL: 0.55, armR: 0.55, rollL: -0.35, rollR: -0.35 }],
  [0.16, { ...STAND, armL: 0.9, armR: 0.9, rollL: -0.5, rollR: -0.5, twist: -0.25 }],
  // The leg kick: the front knee comes up, the shoulders close.
  [0.42, { ...STAND, legL: 1.45, armL: 0.95, armR: 0.95, rollL: -0.45, rollR: -0.45, twist: -0.95, lean: -0.08, bob: 0.06 }],
  // Stride and cock: the front foot reaches for the plate, the ball goes back.
  [0.74, { ...STAND, legL: 0.75, legR: -0.35, armL: 1.55, armR: -2.15, rollL: 0.1, rollR: 0.55, twist: -0.7, lean: 0.05, bob: -0.12, stride: 0.9 }],
  // Over the top to release.
  [1, { ...STAND, legL: 0.55, legR: -0.55, armL: 0.4, armR: -4.45, rollL: 0.35, rollR: 0.35, twist: 0.45, lean: 0.4, bob: -0.18, stride: 1.05 }],
  // Follow-through: the arm finishes across the body, the back leg comes round.
  [1.35, { ...STAND, legL: 0.35, legR: 0.55, armL: -0.3, armR: -5.95, rollL: 0.2, rollR: -0.2, twist: 0.75, lean: 0.75, bob: -0.2, stride: 1.05 }],
  [2.2, { ...STAND, armL: 0.25, armR: -6.1, stride: 0.6, lean: 0.15 }],
];
export function pitchPose(u: number): Pose {
  if (u <= KEYS[0][0]) return KEYS[0][1];
  for (let i = 1; i < KEYS.length; i++) {
    const [t1, p1] = KEYS[i];
    const [t0, p0] = KEYS[i - 1];
    if (u <= t1) return mix(p0, p1, (u - t0) / (t1 - t0));
  }
  const last = KEYS[KEYS.length - 1][1];
  // Settle back to the set position.
  return mix(last, { ...KEYS[0][1], armR: KEYS[0][1].armR - Math.PI * 2 }, (u - 2.2) / 0.8);
}

/** Running: legs and arms opposed. `phase` advances about 2 pi per stride pair. */
export function runPose(phase: number, effort = 1): Pose {
  const s = Math.sin(phase);
  return {
    twist: s * 0.12 * effort,
    lean: 0.22 * effort,
    legL: s * 0.85 * effort,
    legR: -s * 0.85 * effort,
    armL: -s * 0.9 * effort + 0.2,
    armR: s * 0.9 * effort + 0.2,
    rollL: 0.15,
    rollR: 0.15,
    bob: Math.abs(Math.cos(phase)) * 0.08 * effort,
    stride: 0,
  };
}

/** A fielder's ready position, swaying a little. */
export function readyPose(t: number, seed = 0): Pose {
  const w = Math.sin(t * 1.7 + seed) * 0.05;
  return { ...STAND, lean: 0.38 + w, legL: 0.25, legR: 0.25, armL: 0.7, armR: 0.7, rollL: 0.25, rollR: 0.25, bob: -0.12 };
}

/** The catcher, down in his crouch. */
export const CROUCH: Pose = { ...STAND, lean: 0.35, legL: 1.25, legR: 1.25, armL: 1.25, armR: 0.6, rollL: 0.2, rollR: 0.2, bob: -0.55 };

/** A batter: set with the bat up (u <= 0), then the swing through to the follow-through at 1. */
export function batPose(u: number, lefty: boolean): Pose {
  const set: Pose = { ...STAND, twist: -0.35, lean: 0.12, legL: 0.12, legR: -0.12, armL: 2.2, armR: 2.2, rollL: -0.55, rollR: -0.55, bob: -0.08 };
  const through: Pose = { ...STAND, twist: 1.0, lean: 0.1, legL: 0.25, legR: -0.25, armL: 1.6, armR: 1.6, rollL: -0.9, rollR: 0.4, bob: -0.12 };
  const p = u <= 0 ? set : mix(set, through, u);
  if (!lefty) return p;
  // A lefty is the mirror image.
  return { ...p, twist: -p.twist, legL: p.legR, legR: p.legL, armL: p.armR, armR: p.armL, rollL: p.rollR, rollR: p.rollL };
}

/** Sitting: thighs forward, hands on knees. */
export const SIT: Pose = { ...STAND, legL: 1.5, legR: 1.5, armL: 0.9, armR: 0.9, bob: -0.45 };

// ---- Drawing them -------------------------------------------------------------------

const HIP_Y = 0.9;
const HIP_X = 0.11;
const SHOULDER = { x: 0.25, y: 0.48 };
const LEG_LEN = 0.9;
const ARM_LEN = 0.64;

export interface Look {
  jersey: number;
  pants: number;
  cap: number;
  skin: number;
}

export interface Figures {
  meshes: THREE.InstancedMesh[];
  /** Pose figure i at (x, y, z) facing `yaw` (forward is (sin yaw, cos yaw)). */
  set(i: number, x: number, y: number, z: number, yaw: number, pose: Pose): void;
  hide(i: number): void;
  look(i: number, l: Look): void;
  /** Where figure i's right (throwing) hand is, from its last pose. */
  hand(i: number, right?: boolean): THREE.Vector3;
  /** Call once after posing them all for the frame. */
  commit(): void;
  dispose(): void;
}

/** `n` figures, five instanced meshes between them. */
export function makeFigures(n: number): Figures {
  const geos: THREE.BufferGeometry[] = [];
  const g = <T extends THREE.BufferGeometry>(x: T) => (geos.push(x), x);
  const torsoG = g(new THREE.BoxGeometry(0.44, 0.58, 0.26).translate(0, 0.29, 0));
  const headG = g(new THREE.SphereGeometry(0.13, 10, 8).translate(0, 0.13, 0));
  const capTop = new THREE.SphereGeometry(0.138, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.15, 0);
  const brim = new THREE.BoxGeometry(0.2, 0.025, 0.14).translate(0, 0.16, 0.16);
  const capG = g(mergeTwo(capTop, brim));
  const legG = g(new THREE.CylinderGeometry(0.085, 0.065, LEG_LEN, 7).translate(0, -LEG_LEN / 2, 0));
  const armG = g(new THREE.CylinderGeometry(0.06, 0.05, ARM_LEN, 6).translate(0, -ARM_LEN / 2, 0));
  const matOf = () => new THREE.MeshStandardMaterial({ roughness: 0.7 });
  const torso = new THREE.InstancedMesh(torsoG, matOf(), n);
  const head = new THREE.InstancedMesh(headG, matOf(), n);
  const cap = new THREE.InstancedMesh(capG, matOf(), n);
  const legs = new THREE.InstancedMesh(legG, matOf(), n * 2);
  const arms = new THREE.InstancedMesh(armG, matOf(), n * 2);
  const meshes = [torso, head, cap, legs, arms];
  const white = new THREE.Color(0xffffff);
  for (const m of meshes) {
    m.frustumCulled = false;
    m.castShadow = true;
    for (let i = 0; i < m.count; i++) m.setColorAt(i, white);
  }
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const body = new THREE.Matrix4();
  const tm = new THREE.Matrix4();
  const tmp = new THREE.Matrix4();
  const hands = Array.from({ length: n * 2 }, () => new THREE.Vector3());
  const e = new THREE.Euler();
  const q = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const v = new THREE.Vector3();
  const rot = (x: number, y: number, z: number, order: THREE.EulerOrder = "YXZ") => tmp.makeRotationFromQuaternion(q.setFromEuler(e.set(x, y, z, order)));
  const at = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z);
  const col = new THREE.Color();
  const api: Figures = {
    meshes,
    set(i, x, y, z, yaw, p) {
      // The body: shifted half the stride toward the target, dropped by the bob.
      body.compose(v.set(x, y, z), q.setFromEuler(e.set(0, yaw, 0)), one).multiply(at(0, p.bob, p.stride * 0.5));
      // Legs from the hips (the front leg's foot reaches the stride).
      for (const s of [1, -1]) {
        const ang = s > 0 ? p.legL : p.legR;
        const m = body.clone().multiply(at(s * HIP_X, HIP_Y, 0)).multiply(rot(-ang, 0, 0));
        legs.setMatrixAt(i * 2 + (s > 0 ? 0 : 1), m);
      }
      // The torso, turned and bent at the hips.
      tm.copy(body).multiply(at(0, HIP_Y, 0)).multiply(rot(p.lean, p.twist, 0));
      torso.setMatrixAt(i, tm);
      const neck = tm.clone().multiply(at(0, 0.6, 0));
      head.setMatrixAt(i, neck);
      cap.setMatrixAt(i, neck);
      // Arms from the shoulders: pitch forward/up, rolled out from the side.
      for (const s of [1, -1]) {
        const ang = s > 0 ? p.armL : p.armR;
        const roll = s > 0 ? p.rollL : p.rollR;
        const m = tm.clone().multiply(at(s * SHOULDER.x, SHOULDER.y, 0)).multiply(rot(-ang, 0, s * roll, "XYZ"));
        arms.setMatrixAt(i * 2 + (s > 0 ? 0 : 1), m);
        hands[i * 2 + (s > 0 ? 0 : 1)].set(0, -ARM_LEN, 0).applyMatrix4(m);
      }
    },
    hide(i) {
      torso.setMatrixAt(i, zero);
      head.setMatrixAt(i, zero);
      cap.setMatrixAt(i, zero);
      legs.setMatrixAt(i * 2, zero);
      legs.setMatrixAt(i * 2 + 1, zero);
      arms.setMatrixAt(i * 2, zero);
      arms.setMatrixAt(i * 2 + 1, zero);
    },
    look(i, l) {
      torso.setColorAt(i, col.setHex(l.jersey));
      arms.setColorAt(i * 2, col.setHex(l.jersey));
      arms.setColorAt(i * 2 + 1, col.setHex(l.jersey));
      legs.setColorAt(i * 2, col.setHex(l.pants));
      legs.setColorAt(i * 2 + 1, col.setHex(l.pants));
      head.setColorAt(i, col.setHex(l.skin));
      cap.setColorAt(i, col.setHex(l.cap));
      for (const m of meshes) if (m.instanceColor) m.instanceColor.needsUpdate = true;
    },
    hand(i, right = true) {
      return hands[i * 2 + (right ? 1 : 0)];
    },
    commit() {
      for (const m of meshes) m.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      for (const x of geos) x.dispose();
      for (const m of meshes) {
        (m.material as THREE.Material).dispose();
        m.dispose();
      }
    },
  };
  for (let i = 0; i < n; i++) api.hide(i);
  return api;
}

function mergeTwo(a: THREE.BufferGeometry, b: THREE.BufferGeometry): THREE.BufferGeometry {
  const na = a.index ? a.toNonIndexed() : a;
  const nb = b.index ? b.toNonIndexed() : b;
  const out = new THREE.BufferGeometry();
  for (const k of ["position", "normal"]) {
    const x = na.getAttribute(k).array as Float32Array;
    const y = nb.getAttribute(k).array as Float32Array;
    const arr = new Float32Array(x.length + y.length);
    arr.set(x, 0);
    arr.set(y, x.length);
    out.setAttribute(k, new THREE.BufferAttribute(arr, 3));
  }
  for (const x of [a, b, na, nb]) x.dispose();
  return out;
}
