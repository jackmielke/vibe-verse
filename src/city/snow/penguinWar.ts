/**
 * Penguin War: penguins you hatch from spawn eggs bought at the Penguin Shop.
 *
 * An egg lands in front of you, wobbles, cracks and out pops a penguin in
 * one of the three Penguin Factions colours (Glacier, Aurora, Ember). From
 * then on it is loose in the city: it hunts the nearest penguin of another
 * colour anywhere within 45 m and pelts it with snowballs, and with nobody
 * to fight it waddles after you like a pet. Three hits and a penguin is
 * knocked out in a puff of snow. Your own snowballs count too, on any side.
 *
 * This device only: what you hatch is yours to watch, nobody else's.
 * Everything draws through one shared flock (InstancedMesh per body part)
 * and one snowball pool, so a twenty-penguin brawl is a handful of draw
 * calls.
 *
 * Sides 3 and 4 are the two armies from Kai Mielke's Penguin Legion paintings in
 * the Vibe Gallery: the Red Legion (sword, tall red shield) and the Brown
 * Militia (spear, round shield), drawn by ./army.ts. They do not throw:
 * they march up and fight hand to hand, and they fight everybody, the
 * colours included. Snowballs still knock them down.
 */
import * as THREE from "three";
import { aimAt, createSnowballs, type Ball } from "./snowballs";
import { blankPose, createFlock, type PenguinPose } from "./penguins";
import { FACTIONS } from "./factions";
import { createArmy, type WarriorPose } from "./army";

/** Every side in the war: the three colours, then the two armies. */
export const WAR_SIDES: ReadonlyArray<{ name: string; emoji: string; color: number; melee?: "legion" | "militia" }> = [
  ...FACTIONS.map((f) => ({ name: f.name, emoji: f.emoji, color: f.color })),
  { name: "Red Legion", emoji: "🛡️", color: 0xd0182c, melee: "legion" },
  { name: "Brown Militia", emoji: "🔱", color: 0x8a5a30, melee: "militia" },
];
export const LEGION = 3;
export const MILITIA = 4;
/** Hand-to-hand: reach (m), swing cooldown (s), walking pace. */
const MELEE = {
  legion: { reach: 1.2, cool: 0.8, walk: 3.0, hp: 4 },
  militia: { reach: 1.8, cool: 0.8, walk: 3.4, hp: 4 },
};

const MAX = 30;
const HP = 3;
const SIGHT = 45;
const RANGE = 11;
const THROW_SPEED = 16;
const WALK = 3.2;

interface Warrior {
  id: number;
  f: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  /** 0 egg, 1 alive, 2 knocked out. */
  st: 0 | 1 | 2;
  t: number;
  cool: number;
  throwT: number;
  down: number;
  walk: number;
  phase: number;
  /** 0..1 through a sword chop or a spear thrust (the armies only). */
  swing: number;
  hitDone: boolean;
  flinch: number;
  /** A spot near you to stand at, so a crowd of pets does not stack. */
  ox: number;
  oz: number;
}

export interface PenguinWar {
  group: THREE.Group;
  /** Drop an egg of faction `f` just in front of `at` (facing `yaw`). */
  hatch(f: number, at: THREE.Vector3, yaw: number): boolean;
  update(dt: number, me: THREE.Vector3): void;
  /** One of your snowballs: did it hit a war penguin? */
  hit(b: Ball): boolean;
  /** Living penguins, for the snowball auto-aim. */
  aim(out: Array<{ x: number; y: number; z: number }>): void;
  count(): number[];
  /** Run the fight for `seconds` in 1/30 s steps (for scripts under SwiftShader). */
  settle(seconds: number, me: THREE.Vector3): void;
  /** Knocked out this visit, per faction. */
  kos(): number[];
  dispose(): void;
}

export function createPenguinWar(o: {
  groundAt: (x: number, z: number, y: number) => number;
  blocked?: (x: number, z: number, y: number) => boolean;
  onEvent?: (text: string) => void;
}): PenguinWar {
  const group = new THREE.Group();
  group.name = "penguin-war";
  const flock = createFlock(MAX);
  group.add(flock.group);
  const balls = createSnowballs();
  group.add(balls.group);

  // Eggs: speckled, in the faction colour, one small instanced mesh.
  const eggGeo = new THREE.SphereGeometry(0.32, 14, 10);
  eggGeo.scale(1, 1.3, 1);
  const eggMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 });
  const eggs = new THREE.InstancedMesh(eggGeo, eggMat, MAX);
  eggs.count = 0;
  eggs.frustumCulled = false;
  group.add(eggs);

  const armies = { legion: createArmy("legion", MAX), militia: createArmy("militia", MAX) };
  group.add(armies.legion.group, armies.militia.group);
  const blankW = (): WarriorPose => ({ x: 0, y: 0, z: 0, yaw: 0, walk: 0, phase: 0, down: 0, attack: 0, flinch: 0, cheer: 0, scale: 1 });
  const armyPoses = { legion: Array.from({ length: MAX }, blankW), militia: Array.from({ length: MAX }, blankW) };

  const list: Warrior[] = [];
  const poses: PenguinPose[] = Array.from({ length: MAX }, () => blankPose());
  const ko = WAR_SIDES.map(() => 0);
  let nextId = 1;
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const s = new THREE.Vector3();
  const col = new THREE.Color();

  const ground = (x: number, z: number, y: number) => o.groundAt(x, z, y + 1);

  function nearestEnemy(w: Warrior): Warrior | null {
    let best: Warrior | null = null;
    let bd = SIGHT * SIGHT;
    for (const u of list) {
      if (u.st !== 1 || u.f === w.f) continue;
      const d = (u.x - w.x) ** 2 + (u.z - w.z) ** 2;
      if (d < bd && Math.abs(u.y - w.y) < 8) {
        bd = d;
        best = u;
      }
    }
    return best;
  }

  function step(w: Warrior, tx: number, tz: number, speed: number, dt: number) {
    const dx = tx - w.x;
    const dz = tz - w.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.3) {
      w.walk = Math.max(0, w.walk - dt * 3);
      return;
    }
    const nx = w.x + (dx / d) * speed * dt;
    const nz = w.z + (dz / d) * speed * dt;
    // Walls stop a penguin; try sliding along one axis first.
    if (o.blocked?.(nx, nz, w.y + 0.2)) {
      if (!o.blocked(nx, w.z, w.y + 0.2)) w.x = nx;
      else if (!o.blocked(w.x, nz, w.y + 0.2)) w.z = nz;
    } else {
      w.x = nx;
      w.z = nz;
    }
    let dy = Math.atan2(dx, dz) - w.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    w.yaw += dy * Math.min(1, dt * 6);
    w.walk = Math.min(1, w.walk + dt * 3);
  }

  function knock(w: Warrior, vx: number, vz: number) {
    if (w.st !== 1) return;
    w.hp -= 1;
    w.yaw = Math.atan2(vx, vz);
    if (w.hp <= 0) {
      w.st = 2;
      w.t = 1.6;
      ko[w.f]++;
      o.onEvent?.(`${WAR_SIDES[w.f].emoji} A ${WAR_SIDES[w.f].name} penguin is out cold!`);
    } else if (WAR_SIDES[w.f].melee) {
      // Armour: a hit staggers rather than floors.
      w.flinch = 1;
      w.cool = Math.max(w.cool, 0.5);
    } else {
      w.down = 1;
      w.cool = Math.max(w.cool, 1.1);
    }
  }

  const api: PenguinWar = {
    group,
    hatch(f, at, yaw) {
      if (list.length >= MAX) return false;
      const k = list.length;
      const a = yaw + (Math.random() - 0.5) * 0.8;
      const x = at.x + Math.sin(a) * 2.2;
      const z = at.z + Math.cos(a) * 2.2;
      const ang = (k * 2.4) % (Math.PI * 2);
      list.push({
        id: nextId++, f, x, z, y: ground(x, z, at.y), yaw: yaw + Math.PI, hp: WAR_SIDES[f]?.melee ? MELEE[WAR_SIDES[f].melee!].hp : HP, st: 0, t: 1.4,
        swing: 0, hitDone: false, flinch: 0,
        cool: 1 + Math.random(), throwT: 0, down: 0, walk: 0, phase: Math.random() * 6,
        ox: Math.cos(ang) * (2 + (k % 3)), oz: Math.sin(ang) * (2 + (k % 3)),
      });
      return true;
    },
    update(dt, me) {
      for (let i = list.length - 1; i >= 0; i--) {
        const w = list[i];
        w.y = ground(w.x, w.z, w.y);
        if (w.st === 0) {
          w.t -= dt;
          if (w.t <= 0) {
            w.st = 1;
            balls.puff(w.x, w.y + 0.5, w.z, 1);
            o.onEvent?.(`🐣 A ${WAR_SIDES[w.f].name} penguin hatched!`);
          }
          continue;
        }
        if (w.st === 2) {
          w.t -= dt;
          w.down += (1 - w.down) * Math.min(1, dt * 9);
          if (w.t <= 0) {
            balls.puff(w.x, w.y + 0.4, w.z, 1.4);
            list.splice(i, 1);
          }
          continue;
        }
        w.cool -= dt;
        if (w.throwT > 0) w.throwT = Math.max(0, w.throwT - dt * 2.5);
        w.down += (0 - w.down) * Math.min(1, dt * 3);
        if (w.down > 0.3) continue;
        const foe = nearestEnemy(w);
        const melee = WAR_SIDES[w.f].melee;
        w.flinch = Math.max(0, w.flinch - dt * 4);
        if (melee) {
          const mm = MELEE[melee];
          if (w.swing > 0) {
            w.swing += dt / 0.45;
            // The blow lands halfway through the swing.
            if (!w.hitDone && w.swing >= 0.5) {
              w.hitDone = true;
              if (foe && Math.hypot(foe.x - w.x, foe.z - w.z) < mm.reach + 0.4) knock(foe, foe.x - w.x, foe.z - w.z);
            }
            if (w.swing >= 1) w.swing = 0;
          }
          if (foe) {
            const d = Math.hypot(foe.x - w.x, foe.z - w.z);
            if (d > mm.reach) step(w, foe.x, foe.z, mm.walk, dt);
            else {
              w.walk = Math.max(0, w.walk - dt * 3);
              w.yaw = Math.atan2(foe.x - w.x, foe.z - w.z);
              if (w.cool <= 0 && w.swing === 0) {
                w.swing = 0.001;
                w.hitDone = false;
                w.cool = mm.cool * (0.85 + Math.random() * 0.3);
              }
            }
          } else {
            const dMe = Math.hypot(me.x - w.x, me.z - w.z);
            if (dMe < 70 && Math.abs(me.y - w.y) < 10) step(w, me.x + w.ox, me.z + w.oz, dMe > 12 ? WALK * 1.8 : WALK, dt);
            else w.walk = Math.max(0, w.walk - dt * 3);
          }
        } else if (foe) {
          const d = Math.hypot(foe.x - w.x, foe.z - w.z);
          if (d > RANGE * 0.8) step(w, foe.x, foe.z, WALK * 1.15, dt);
          else {
            w.walk = Math.max(0, w.walk - dt * 3);
            let dy = Math.atan2(foe.x - w.x, foe.z - w.z) - w.yaw;
            dy = Math.atan2(Math.sin(dy), Math.cos(dy));
            w.yaw += dy * Math.min(1, dt * 8);
          }
          if (d < RANGE && w.cool <= 0) {
            const from = v.set(w.x, w.y + 1, w.z);
            const vel = aimAt(from, s.set(foe.x + (Math.random() - 0.5) * 0.6, foe.y + 0.5, foe.z + (Math.random() - 0.5) * 0.6), THROW_SPEED);
            if (vel) balls.throwBall(from.clone(), vel.clone(), `war:${w.id}`, w.f);
            w.throwT = 1;
            w.cool = 1.4 + Math.random() * 1.2;
          }
        } else {
          // A pet: keep near you, each at its own spot.
          const dMe = Math.hypot(me.x - w.x, me.z - w.z);
          if (dMe < 70 && Math.abs(me.y - w.y) < 10) step(w, me.x + w.ox, me.z + w.oz, dMe > 12 ? WALK * 1.8 : WALK, dt);
          else w.walk = Math.max(0, w.walk - dt * 3);
        }
        w.phase += dt * (5 + w.walk * 6) * Math.max(0.15, w.walk);
      }

      balls.update(dt, (x, z, y) => o.groundAt(x, z, y), (b) => {
        if (!b.owner.startsWith("war:")) return false;
        for (const w of list) {
          if (w.st !== 1 || w.f === b.team) continue;
          const dx = b.x - w.x;
          const dy = b.y - (w.y + 0.55);
          const dz = b.z - w.z;
          if (dx * dx + dy * dy * 0.6 + dz * dz < 0.36) {
            knock(w, b.vx, b.vz);
            return true;
          }
        }
        return false;
      });

      // Draw.
      let n = 0;
      let ne = 0;
      const na = { legion: 0, militia: 0 };
      for (const w of list) {
        if (w.st === 0) {
          const wob = Math.sin((1.4 - w.t) * 30) * (0.25 - w.t * 0.15);
          q.setFromEuler(e.set(0, 0, wob));
          m4.compose(v.set(w.x, w.y + 0.4, w.z), q, s.set(1, 1, 1));
          eggs.setMatrixAt(ne, m4);
          eggs.setColorAt(ne, col.setHex(WAR_SIDES[w.f].color).lerp(new THREE.Color(0xffffff), 0.45));
          ne++;
          continue;
        }
        const melee = WAR_SIDES[w.f].melee;
        if (melee) {
          const a = armyPoses[melee][na[melee]++];
          a.x = w.x; a.y = w.y; a.z = w.z; a.yaw = w.yaw; a.walk = w.walk; a.phase = w.phase;
          a.down = w.st === 2 ? w.down : 0; a.attack = w.swing; a.flinch = w.flinch; a.cheer = 0; a.scale = 0.9;
          continue;
        }
        const p = poses[n++];
        p.x = w.x;
        p.y = w.y;
        p.z = w.z;
        p.yaw = w.yaw;
        p.walk = w.walk;
        p.phase = w.phase;
        p.down = w.down;
        p.throwT = w.throwT;
        p.color = WAR_SIDES[w.f].color;
        p.crown = false;
        p.scale = 0.85;
      }
      eggs.count = ne;
      eggs.instanceMatrix.needsUpdate = true;
      if (eggs.instanceColor) eggs.instanceColor.needsUpdate = true;
      flock.draw(poses, n);
      armies.legion.draw(armyPoses.legion, na.legion);
      armies.militia.draw(armyPoses.militia, na.militia);
    },
    hit(b) {
      for (const w of list) {
        if (w.st !== 1) continue;
        const dx = b.x - w.x;
        const dy = b.y - (w.y + 0.55);
        const dz = b.z - w.z;
        if (dx * dx + dy * dy * 0.6 + dz * dz < 0.36) {
          knock(w, b.vx, b.vz);
          return true;
        }
      }
      return false;
    },
    aim(out) {
      for (const w of list) if (w.st === 1) out.push({ x: w.x, y: w.y + 0.5, z: w.z });
    },
    count() {
      const c = WAR_SIDES.map(() => 0);
      for (const w of list) if (w.st !== 2) c[w.f]++;
      return c;
    },
    kos: () => [...ko],
    settle(seconds, me) {
      for (let i = 0; i < Math.ceil(seconds * 30); i++) api.update(1 / 30, me);
    },
    dispose() {
      flock.dispose();
      armies.legion.dispose();
      armies.militia.dispose();
      balls.dispose();
      eggGeo.dispose();
      eggMat.dispose();
      group.removeFromParent();
    },
  };
  return api;
}
