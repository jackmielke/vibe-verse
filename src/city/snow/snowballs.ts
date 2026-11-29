/**
 * Snowballs: thrown by you, by other players, and by penguins.
 *
 * A thrown ball is a pure arc from where it left the hand, so every client
 * can fly the same ball from one broadcast (`origin`, `velocity`, `t0`)
 * without streaming it. Hits are decided by whoever is hit: your client
 * tests incoming balls against *your* body and tells the room, the same rule
 * Zombie Tag uses for tags, so a lost packet never hurts somebody who dodged.
 *
 * Everything is one InstancedMesh of balls and one of puffs, so a fight with
 * forty balls in the air is two draw calls.
 */
import * as THREE from "three";

export const SNOW_GRAVITY = 16;
export const BALL_R = 0.16;
const MAX_BALLS = 96;
const MAX_PUFFS = 48;
const BALL_LIFE = 4;

export interface Ball {
  id: number;
  /** Who threw it: a session id, "me", or "penguin:<n>". */
  owner: string;
  /** Faction index for Penguin Factions, or -1. */
  team: number;
  ox: number; oy: number; oz: number;
  vx: number; vy: number; vz: number;
  age: number;
  x: number; y: number; z: number;
  dead: boolean;
}

export interface SnowballHitTest {
  /** Return true to stop the ball here (it splats). */
  (ball: Ball): boolean;
}

export interface Snowballs {
  group: THREE.Group;
  /** Launch from `o` with velocity `v`. Returns the ball. */
  throwBall(o: THREE.Vector3, v: THREE.Vector3, owner: string, team?: number): Ball;
  /** Step every ball; `hit` is asked for each live ball after it moves. */
  update(dt: number, groundAt: (x: number, z: number, y: number) => number, hit: SnowballHitTest): void;
  /** A white burst where something was struck. */
  puff(x: number, y: number, z: number, size?: number): void;
  balls(): readonly Ball[];
  dispose(): void;
}

/** Velocity for a throw along `yaw`/`pitch` (radians), at `speed` m/s. */
export function throwVelocity(yaw: number, pitch: number, speed: number, out = new THREE.Vector3()) {
  const c = Math.cos(pitch);
  return out.set(Math.sin(yaw) * c * speed, Math.sin(pitch) * speed, Math.cos(yaw) * c * speed);
}

/**
 * The lob that lands on a target: a fixed launch speed, and the lower of the
 * two angles that reach it. Penguins use it, so they hit what they aim at
 * from any range up to their arm's reach. Null when out of range.
 */
export function aimAt(from: THREE.Vector3, to: THREE.Vector3, speed: number, out = new THREE.Vector3()) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const dy = to.y - from.y;
  const d = Math.hypot(dx, dz);
  if (d < 0.01) return null;
  const g = SNOW_GRAVITY;
  const v2 = speed * speed;
  const disc = v2 * v2 - g * (g * d * d + 2 * dy * v2);
  if (disc < 0) return null;
  const theta = Math.atan((v2 - Math.sqrt(disc)) / (g * d));
  const yaw = Math.atan2(dx, dz);
  return throwVelocity(yaw, theta, speed, out);
}

export function createSnowballs(): Snowballs {
  const group = new THREE.Group();
  group.name = "snowballs";
  const ballGeo = new THREE.IcosahedronGeometry(BALL_R, 1);
  const ballMat = new THREE.MeshStandardMaterial({ color: 0xf6fbff, roughness: 0.8, emissive: 0x223344, emissiveIntensity: 0.15 });
  const ballMesh = new THREE.InstancedMesh(ballGeo, ballMat, MAX_BALLS);
  ballMesh.frustumCulled = false;
  ballMesh.count = 0;
  group.add(ballMesh);

  const puffGeo = new THREE.IcosahedronGeometry(0.5, 0);
  const puffMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false });
  const puffMesh = new THREE.InstancedMesh(puffGeo, puffMat, MAX_PUFFS);
  puffMesh.frustumCulled = false;
  puffMesh.count = 0;
  group.add(puffMesh);

  const balls: Ball[] = [];
  const puffs: Array<{ x: number; y: number; z: number; age: number; size: number }> = [];
  let nextId = 1;
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();

  const puff = (x: number, y: number, z: number, size = 1) => {
    if (puffs.length >= MAX_PUFFS) puffs.shift();
    puffs.push({ x, y, z, age: 0, size });
  };

  return {
    group,
    throwBall(o, v, owner, team = -1) {
      if (balls.length >= MAX_BALLS) balls.shift();
      const b: Ball = { id: nextId++, owner, team, ox: o.x, oy: o.y, oz: o.z, vx: v.x, vy: v.y, vz: v.z, age: 0, x: o.x, y: o.y, z: o.z, dead: false };
      balls.push(b);
      return b;
    },
    update(dt, groundAt, hit) {
      for (const b of balls) {
        if (b.dead) continue;
        // Small steps, so a slow frame cannot carry a ball clean through a
        // car or a penguin (at 20 fps a ball moves a metre a frame).
        const n = Math.min(12, Math.max(1, Math.ceil(dt / 0.02)));
        let struck = false;
        for (let k = 0; k < n && !struck; k++) {
          b.age += dt / n;
          const t = b.age;
          b.x = b.ox + b.vx * t;
          b.y = b.oy + b.vy * t - 0.5 * SNOW_GRAVITY * t * t;
          b.z = b.oz + b.vz * t;
          struck = hit(b);
          if (!struck && k < n - 1 && b.y <= groundAt(b.x, b.z, b.y) + BALL_R) break;
        }
        if (struck) {
          b.dead = true;
          puff(b.x, b.y, b.z, 0.8);
          continue;
        }
        const t = b.age;
        if (b.y <= groundAt(b.x, b.z, b.y) + BALL_R || t > BALL_LIFE) {
          b.dead = true;
          puff(b.x, Math.max(b.y, groundAt(b.x, b.z, b.y) + 0.1), b.z, 0.6);
        }
      }
      for (let i = balls.length - 1; i >= 0; i--) if (balls[i].dead) balls.splice(i, 1);
      ballMesh.count = balls.length;
      balls.forEach((b, i) => ballMesh.setMatrixAt(i, m4.makeTranslation(b.x, b.y, b.z)));
      ballMesh.instanceMatrix.needsUpdate = true;

      for (const f of puffs) f.age += dt;
      while (puffs.length && puffs[0].age > 0.5) puffs.shift();
      puffMesh.count = puffs.length;
      puffs.forEach((f, i) => {
        const k = f.age / 0.5;
        s.setScalar(f.size * (0.3 + k * 1.1) * (1 - k * 0.6));
        p.set(f.x, f.y + k * 0.4, f.z);
        puffMesh.setMatrixAt(i, m4.compose(p, q, s));
      });
      puffMesh.instanceMatrix.needsUpdate = true;
      puffMat.opacity = 0.85;
    },
    puff,
    balls: () => balls,
    dispose() {
      ballGeo.dispose();
      ballMat.dispose();
      puffGeo.dispose();
      puffMat.dispose();
      group.removeFromParent();
    },
  };
}
