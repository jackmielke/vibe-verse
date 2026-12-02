/**
 * Blaster bolts for the flown jet, and the target drones they are for.
 *
 * A bolt is a short bright rod that flies straight from one of the type's
 * guns (alternating) at 420 m/s on top of the jet's own speed, for at most
 * 1.3 s. Each frame it sweeps the stretch it covered against the drones
 * (spheres), the ground and buildings (`blocked`) and the sea, so a fast bolt
 * cannot step over anything at a low frame rate.
 *
 * The drones are red and white target orbs circling the bay around the
 * carrier at different heights. Their paths are a pure function of the
 * clock; one that is hit pops and comes back 20 s later.
 *
 * Vibe City passes `drones: 0` (Dec 2026): from the air they read as
 * unexplained red circles hovering over the bay, and Jack asked for them
 * gone. The code stays so a real target game can bring them back with a
 * reason on screen.
 */
import * as THREE from "three";

export interface LaserWorld {
  floor: (x: number, z: number, y: number) => number;
  blocked: (x: number, z: number, y: number) => boolean;
  wet: (x: number, z: number) => boolean;
}

export type LaserHit =
  | { type: "zap"; x: number; y: number; z: number; wet: boolean; color: number }
  | { type: "drone"; x: number; y: number; z: number }
  | { type: "target"; index: number; x: number; y: number; z: number };

const SPEED = 420;
const LIFE = 1.3;
const POOL = 96;
const DRONE_R = 4.2;
const DRONE_BACK = 20;

/** Where drone `i` is at time `t` (seconds). Circles over the bay around the carrier. */
export function droneAt(i: number, t: number, out: THREE.Vector3): THREE.Vector3 {
  const r = 160 + i * 45;
  const w = (0.05 + (i % 3) * 0.012) * (i % 2 ? 1 : -1);
  const a = t * w + i * 1.7;
  const y = 45 + i * 14 + Math.sin(t * 0.3 + i) * 8;
  return out.set(200 + Math.cos(a) * r, y, 690 + Math.sin(a) * r * 0.8);
}

export const DRONES = 6;

export function createLasers(parent: THREE.Group, world: LaserWorld, opts: { drones?: number } = {}) {
  const droneCount = opts.drones ?? DRONES;
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);
  const group = new THREE.Group();
  group.name = "jets/lasers";
  parent.add(group);

  // Bolts: a bright core and a softer, wider halo, both unlit.
  const coreGeo = keep(new THREE.CylinderGeometry(0.1, 0.1, 6, 6));
  coreGeo.rotateX(Math.PI / 2);
  const haloGeo = keep(new THREE.CylinderGeometry(0.34, 0.34, 7, 8));
  haloGeo.rotateX(Math.PI / 2);
  const coreMat = keep(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
  const haloMats = new Map<number, THREE.MeshBasicMaterial>();
  const haloMat = (c: number) => {
    let m = haloMats.get(c);
    if (!m) {
      m = keep(new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      haloMats.set(c, m);
    }
    return m;
  };
  interface Bolt {
    root: THREE.Group;
    halo: THREE.Mesh;
    vel: THREE.Vector3;
    life: number;
    color: number;
    size: number;
  }
  const bolts: Bolt[] = [];
  for (let i = 0; i < POOL; i++) {
    const root = new THREE.Group();
    const core = new THREE.Mesh(coreGeo, coreMat);
    const halo = new THREE.Mesh(haloGeo, haloMat(0xff3030));
    core.userData.alwaysDraw = true;
    halo.userData.alwaysDraw = true;
    root.add(core, halo);
    root.visible = false;
    group.add(root);
    bolts.push({ root, halo, vel: new THREE.Vector3(), life: 0, color: 0xff3030, size: 1 });
  }
  let next = 0;

  // Drones: a red and white orb with a spinning ring and a blinking eye.
  const orbGeo = keep(new THREE.SphereGeometry(2.4, 16, 12));
  const ringGeo = keep(new THREE.TorusGeometry(3.6, 0.35, 6, 24));
  const eyeGeo = keep(new THREE.SphereGeometry(0.7, 10, 8));
  const red = keep(new THREE.MeshStandardMaterial({ color: 0xd8262b, roughness: 0.45, metalness: 0.2 }));
  const white = keep(new THREE.MeshStandardMaterial({ color: 0xf1f1ee, roughness: 0.5 }));
  const eyeMat = keep(new THREE.MeshBasicMaterial({ color: 0xffd23a, toneMapped: false }));
  const drones: Array<{ root: THREE.Group; ring: THREE.Mesh; eye: THREE.Mesh; downUntil: number; pos: THREE.Vector3 }> = [];
  for (let i = 0; i < droneCount; i++) {
    const root = new THREE.Group();
    const orb = new THREE.Mesh(orbGeo, red);
    const ring = new THREE.Mesh(ringGeo, white);
    ring.rotation.x = Math.PI / 2;
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.z = 2.1;
    for (const m of [orb, ring, eye]) m.userData.alwaysDraw = true;
    root.add(orb, ring, eye);
    group.add(root);
    drones.push({ root, ring, eye, downUntil: 0, pos: new THREE.Vector3() });
  }

  const hits: LaserHit[] = [];
  const a = new THREE.Vector3();
  const seg = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const Z = new THREE.Vector3(0, 0, 1);
  let clock = 0;
  // Extra things to shoot (the dogfight's Rascals), supplied by the owner.
  let targets: () => Array<{ pos: THREE.Vector3; r: number; alive: boolean }> = () => [];

  return {
    group,
    /** Fire one bolt from `gun` (body frame) of a jet at `pos`/`q` moving at `speed`. */
    fire(pos: THREE.Vector3, q: THREE.Quaternion, speed: number, gun: [number, number, number], color: number, size = 1) {
      const b = bolts[next];
      next = (next + 1) % POOL;
      const fwd = tmp.copy(Z).applyQuaternion(q);
      b.root.position.set(gun[0], gun[1], gun[2]).applyQuaternion(q).add(pos).addScaledVector(fwd, 2.5);
      b.root.quaternion.copy(q);
      b.vel.copy(fwd).multiplyScalar(SPEED + speed);
      b.life = LIFE;
      b.size = size;
      // A fat bolt is wider, not much longer, and a touch slower.
      b.root.scale.set(size, size, Math.sqrt(size));
      if (size > 1.5) b.vel.multiplyScalar(0.8);
      b.root.visible = true;
      if (b.color !== color) {
        b.color = color;
        b.halo.material = haloMat(color);
      }
    },
    /** Advance; returns what the bolts hit this frame. */
    update(dt: number): LaserHit[] {
      hits.length = 0;
      clock += dt;
      const now = Date.now() / 1000;
      for (let i = 0; i < drones.length; i++) {
        const d = drones[i];
        const up = now >= d.downUntil;
        d.root.visible = up;
        if (!up) continue;
        droneAt(i, now, d.pos);
        d.root.position.copy(d.pos);
        // Face along the path.
        droneAt(i, now + 0.5, a);
        d.root.lookAt(a);
        d.ring.rotation.z += dt * 2.2;
        d.eye.visible = Math.sin(clock * 6 + i) > -0.4;
      }
      for (const b of bolts) {
        if (!b.root.visible) continue;
        b.life -= dt;
        if (b.life <= 0) {
          b.root.visible = false;
          continue;
        }
        a.copy(b.root.position);
        seg.copy(b.vel).multiplyScalar(dt);
        const len = seg.length();
        let hit = false;
        // Drones: closest approach of the swept segment to each centre.
        for (const d of drones) {
          if (!d.root.visible) continue;
          tmp.copy(d.pos).sub(a);
          const u = Math.max(0, Math.min(1, tmp.dot(seg) / (len * len || 1)));
          tmp.copy(a).addScaledVector(seg, u);
          const r = DRONE_R + (b.size - 1) * 1.8;
          if (tmp.distanceToSquared(d.pos) < r * r) {
            d.downUntil = Date.now() / 1000 + DRONE_BACK;
            d.root.visible = false;
            hits.push({ type: "drone", x: d.pos.x, y: d.pos.y, z: d.pos.z });
            hit = true;
            break;
          }
        }
        if (!hit) {
          const ts = targets();
          for (let ti = 0; ti < ts.length; ti++) {
            const tg = ts[ti];
            if (!tg.alive) continue;
            tmp.copy(tg.pos).sub(a);
            const u = Math.max(0, Math.min(1, tmp.dot(seg) / (len * len || 1)));
            tmp.copy(a).addScaledVector(seg, u);
            const r = tg.r + (b.size - 1) * 1.8;
            if (tmp.distanceToSquared(tg.pos) < r * r) {
              hits.push({ type: "target", index: ti, x: tg.pos.x, y: tg.pos.y, z: tg.pos.z });
              hit = true;
              break;
            }
          }
        }
        // Ground, buildings and sea: march the segment in 6 m steps.
        if (!hit) {
          const steps = Math.max(1, Math.ceil(len / 6));
          for (let k = 1; k <= steps; k++) {
            tmp.copy(a).addScaledVector(seg, k / steps);
            const fl = world.floor(tmp.x, tmp.z, tmp.y + 0.5);
            if (tmp.y <= Math.max(0, fl) || world.blocked(tmp.x, tmp.z, tmp.y)) {
              hits.push({ type: "zap", x: tmp.x, y: Math.max(tmp.y, fl, 0) + 0.3, z: tmp.z, wet: tmp.y <= 0.3 && world.wet(tmp.x, tmp.z), color: b.color });
              hit = true;
              break;
            }
          }
        }
        if (hit) b.root.visible = false;
        else b.root.position.add(seg);
      }
      return hits;
    },
    /** Extra targets for the bolts; hits come back as `{ type: "target", index }`. */
    setTargets(fn: () => Array<{ pos: THREE.Vector3; r: number; alive: boolean }>) {
      targets = fn;
    },
    /** Live drones, for photographs and tests. */
    drones: () => drones.map((d) => ({ up: d.root.visible, pos: d.pos.toArray() })),
    dispose() {
      parent.remove(group);
      trash.forEach((t) => t.dispose());
    },
  };
}
