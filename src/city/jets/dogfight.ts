/**
 * Dogfight: the Rascals, a three-ship squadron of cartoon bandits that come
 * for whoever calls them while flying (G, or the Dogfight button).
 *
 * A Rascal is a stubby orange and charcoal fighter with a grin painted on
 * the nose. Each one chases a point near you (its own offset, so the three
 * do not stack), turns at a limited rate, keeps above the sea and well above
 * the city's roofs, and fires slow purple bolts when you are in front of it
 * and close. Your blasters knock them down (`hit(i)`); five of theirs and
 * your aircraft is shot down. Shoot them all for the win.
 *
 * Levels (Jack, Dec 22 2026: "it gets increasingly more difficult when we
 * click G"): every win unlocks the next level and G calls it in. `LEVELS`
 * is the ladder: more Rascals, faster, tighter turns, quicker and straighter
 * fire, then new tricks: a Boss Rascal (big, red, takes several hits, fires
 * a three-bolt spread) and Jinkers, who break hard when you sit on their
 * tail. Past the last named level it goes on as Endless, a notch harder each
 * time. The highest level reached is saved on the device (`LEVEL_KEY`).
 *
 * Kinematic, not `stepJet`: they never stall, crash or land, which keeps
 * them cheap and always in the fight.
 */
import * as THREE from "three";
import { done, fin, GLASS, mirror, paint, panel, tube } from "./model";

/** Rascals on level 1. */
export const RASCALS = 3;
export const RASCAL_R = 5.2;
export const PLAYER_HP = 5;
const BOLT_LIFE = 2.2;
/** The most Rascals ever in the air at once (a level's wing plus its boss). */
const POOL = 9;
const BOSS_SCALE = 2.2;
export const LEVEL_KEY = "city.jets.dogfight.v1";

export interface DogfightLevel {
  n: number;
  name: string;
  /** One line for the toast: what is new on this level. */
  blurb: string;
  /** Ordinary Rascals. */
  count: number;
  /** A Boss Rascal as well. */
  boss: boolean;
  /** Hits the boss takes. */
  bossHp: number;
  /** They break hard when you are on their tail. */
  jink: boolean;
  speed: number;
  /** Turn rate, radians a second. */
  turn: number;
  /** Seconds between shots: `fire` plus up to `fireRand`. */
  fire: number;
  fireRand: number;
  /** Aim error, per axis. */
  spread: number;
  boltSpeed: number;
  range: number;
  /** Your hull. */
  hp: number;
  /** Coins for clearing it. */
  pay: number;
}

const NAMED: Array<Omit<DogfightLevel, "n" | "pay" | "bossHp" | "hp"> & { hp?: number; bossHp?: number }> = [
  { name: "Rookie", blurb: "Three bandits dead ahead, and they shoot back.", count: 3, boss: false, jink: false, speed: 58, turn: 0.95, fire: 0.9, fireRand: 0.6, spread: 0.03, boltSpeed: 240, range: 380 },
  { name: "Wingmen", blurb: "Four of them now, and quicker.", count: 4, boss: false, jink: false, speed: 62, turn: 1.05, fire: 0.8, fireRand: 0.5, spread: 0.025, boltSpeed: 250, range: 400 },
  { name: "Aces", blurb: "Tighter turns, faster trigger fingers, better aim.", count: 4, boss: false, jink: false, speed: 68, turn: 1.25, fire: 0.65, fireRand: 0.45, spread: 0.018, boltSpeed: 270, range: 430 },
  { name: "Big Boss", blurb: "The Boss Rascal flies in. Big, red, takes six hits and fires three at once.", count: 2, boss: true, bossHp: 6, jink: false, speed: 66, turn: 1.15, fire: 0.7, fireRand: 0.4, spread: 0.02, boltSpeed: 260, range: 420 },
  { name: "Swarm", blurb: "Six Rascals at once. Keep moving.", count: 6, boss: false, jink: false, speed: 66, turn: 1.2, fire: 0.8, fireRand: 0.6, spread: 0.022, boltSpeed: 260, range: 420 },
  { name: "Jinkers", blurb: "These ones break hard the moment you get on their tail.", count: 5, boss: false, jink: true, speed: 72, turn: 1.4, fire: 0.6, fireRand: 0.4, spread: 0.016, boltSpeed: 280, range: 450 },
  { name: "Storm", blurb: "Jinkers and the Boss together, with faster bolts.", count: 5, boss: true, bossHp: 8, jink: true, speed: 76, turn: 1.5, fire: 0.5, fireRand: 0.35, spread: 0.014, boltSpeed: 300, range: 470 },
  { name: "Legend", blurb: "Seven Jinkers and the Boss, and only four hits of hull.", count: 7, boss: true, bossHp: 10, jink: true, speed: 82, turn: 1.65, fire: 0.45, fireRand: 0.3, spread: 0.012, boltSpeed: 320, range: 500, hp: 4 },
];
/** How many named levels there are; past it is Endless. */
export const NAMED_LEVELS = NAMED.length;

/** Level `n` (1 up). Past the named ones each level is a notch harder, to a ceiling. */
export function levelFor(n: number): DogfightLevel {
  const k = Math.max(1, Math.floor(n) || 1);
  const base = NAMED[Math.min(k, NAMED.length) - 1];
  const extra = Math.max(0, k - NAMED.length);
  return {
    ...base,
    n: k,
    name: extra ? `Endless ${extra}` : base.name,
    blurb: extra ? "Endless: every round a little faster and a little meaner." : base.blurb,
    count: Math.min(POOL - 1, base.count + Math.floor(extra / 3)),
    bossHp: (base.bossHp ?? 0) + extra,
    speed: Math.min(100, base.speed + extra * 3),
    turn: Math.min(2.1, base.turn + extra * 0.06),
    fire: Math.max(0.3, base.fire - extra * 0.02),
    fireRand: Math.max(0.15, base.fireRand - extra * 0.02),
    spread: Math.max(0.008, base.spread - extra * 0.0005),
    boltSpeed: Math.min(380, base.boltSpeed + extra * 6),
    range: Math.min(560, base.range + extra * 6),
    hp: base.hp ?? PLAYER_HP,
    pay: Math.min(150, 20 + k * 10),
  };
}

function loadUnlocked(): number {
  try {
    const v = JSON.parse(localStorage.getItem(LEVEL_KEY) ?? "null");
    return Math.max(1, Math.floor(Number(v?.unlocked)) || 1);
  } catch {
    return 1;
  }
}
function saveUnlocked(n: number) {
  try {
    localStorage.setItem(LEVEL_KEY, JSON.stringify({ unlocked: n }));
  } catch {
    /* private mode */
  }
}

function buildRascalGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, hex: number) => parts.push(paint(g, hex));
  const ORANGE = 0xff7a1a;
  const CHAR = 0x2c2f36;
  add(tube(0.95, 0.75, -3.2, 2.0, 14, 0), ORANGE);
  const nose = new THREE.SphereGeometry(0.75, 14, 10);
  nose.scale(1, 1, 1.5);
  nose.translate(0, 0, 2.0);
  add(nose, ORANGE);
  // The grin: a white band of teeth under a dark mouth line.
  const mouth = new THREE.TorusGeometry(0.62, 0.07, 6, 16, Math.PI * 0.8);
  mouth.rotateZ(Math.PI + Math.PI * 0.1);
  mouth.translate(0, -0.05, 2.95);
  add(mouth, 0x111111);
  for (const s of [1, -1]) {
    const eye = new THREE.SphereGeometry(0.14, 8, 6);
    eye.translate(s * 0.32, 0.35, 2.95);
    add(eye, 0x111111);
    // Angry eyebrows.
    const brow = new THREE.BoxGeometry(0.36, 0.08, 0.08);
    brow.rotateZ(s * -0.45);
    brow.translate(s * 0.32, 0.56, 2.88);
    add(brow, 0x111111);
  }
  const canopy = new THREE.SphereGeometry(0.55, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  canopy.scale(1, 0.8, 1.6);
  canopy.translate(0, 0.6, 0.6);
  add(canopy, GLASS);
  // Short, thick wings with charcoal tips.
  const wing: Array<[number, number]> = [[0.8, 0.6], [3.8, -0.8], [3.8, -1.8], [0.8, -2.0]];
  add(panel(wing, 0.22, -0.1), ORANGE);
  add(panel(mirror(wing), 0.22, -0.1), ORANGE);
  const tip: Array<[number, number]> = [[3.4, -0.6], [3.9, -0.8], [3.9, -1.8], [3.4, -1.8]];
  add(panel(tip, 0.26, -0.1), CHAR);
  add(panel(mirror(tip), 0.26, -0.1), CHAR);
  // Twin tails, splayed.
  for (const s of [1, -1]) {
    const f = fin([[-1.8, 0.5], [-3.0, 2.0], [-3.5, 2.0], [-3.3, 0.5]], 0.12);
    f.rotateZ(s * 0.35);
    f.translate(s * 0.45, 0, 0);
    add(f, CHAR);
  }
  const g = new THREE.CircleGeometry(0.6, 12);
  g.rotateY(Math.PI);
  g.translate(0, 0, -3.22);
  add(g, 0xc59bff);
  return done(parts);
}

export interface DogfightWorld {
  /** Ground (or roof) height under a point. */
  floor: (x: number, z: number) => number;
}

export type DogfightEvent =
  | { type: "dogfight"; phase: "start"; level: number; name: string; blurb: string; count: number; boss: boolean; hp: number }
  | { type: "dogfight"; phase: "down"; left: number; x: number; y: number; z: number }
  | { type: "dogfight"; phase: "hurt"; hp: number }
  | { type: "dogfight"; phase: "won"; time: number; level: number; name: string; pay: number; next: string }
  | { type: "dogfight"; phase: "lost"; level: number; name: string }
  | { type: "dogfight"; phase: "off" };

export function createDogfight(parent: THREE.Object3D, world: DogfightWorld) {
  const group = new THREE.Group();
  group.name = "jets/dogfight";
  parent.add(group);
  const geo = buildRascalGeometry();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.3, roughness: 0.4 });
  const flameGeo = new THREE.ConeGeometry(0.5, 3, 10, 1, true);
  flameGeo.rotateX(-Math.PI / 2);
  flameGeo.translate(0, 0, -4.7);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xc59bff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
  // A red marker over each Rascal, a constant size on screen, so you can
  // find them at a distance.
  const mk = document.createElement("canvas");
  mk.width = mk.height = 64;
  const mg = mk.getContext("2d");
  if (mg) {
    mg.strokeStyle = "#ff3b30";
    mg.lineWidth = 7;
    mg.beginPath();
    mg.moveTo(10, 14);
    mg.lineTo(32, 50);
    mg.lineTo(54, 14);
    mg.closePath();
    mg.stroke();
  }
  const markTex = new THREE.CanvasTexture(mk);
  const markMat = new THREE.SpriteMaterial({ map: markTex, depthTest: false, sizeAttenuation: false, toneMapped: false });
  // The boss is the same airframe, bigger and redder.
  const bossMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.45, roughness: 0.35, color: 0xff5a5a, emissive: 0x330000 });
  const rascals = Array.from({ length: POOL }, (_, i) => {
    const root = new THREE.Group();
    const body = new THREE.Mesh(geo, mat);
    body.castShadow = true;
    body.userData.alwaysDraw = true;
    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.userData.alwaysDraw = true;
    root.add(body, flame);
    const mark = new THREE.Sprite(markMat);
    mark.scale.set(0.035, 0.035, 1);
    mark.position.y = 6;
    mark.renderOrder = 10;
    root.add(mark);
    root.visible = false;
    group.add(root);
    return {
      root,
      body,
      mark,
      pos: new THREE.Vector3(),
      fwd: new THREE.Vector3(0, 0, 1),
      alive: false,
      boss: false,
      hp: 1,
      cool: 1 + i * 0.6,
      // Each one aims at its own spot round you, so they come from different sides.
      offset: new THREE.Vector3(Math.cos(i * 2.1) * 40, 10 - (i % 3) * 10, Math.sin(i * 2.1) * 40),
      bank: 0,
      // Jinking: seconds left in a break, and which way.
      jinkT: 0,
      jinkCool: 0,
      jinkDir: new THREE.Vector3(),
    };
  });

  // Their bolts: purple, slower and fatter than yours so you can dodge them.
  const boltGeo = new THREE.CylinderGeometry(0.28, 0.28, 5, 6);
  boltGeo.rotateX(Math.PI / 2);
  const boltMat = new THREE.MeshBasicMaterial({ color: 0xd08bff, toneMapped: false, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const bolts = Array.from({ length: 48 }, () => {
    const m = new THREE.Mesh(boltGeo, boltMat);
    m.visible = false;
    m.userData.alwaysDraw = true;
    group.add(m);
    return { m, vel: new THREE.Vector3(), life: 0 };
  });
  let nextBolt = 0;

  let on = false;
  let hp = PLAYER_HP;
  let time = 0;
  let unlocked = loadUnlocked();
  /** The level G calls next. Starts at the highest reached. */
  let level = unlocked;
  let cur = levelFor(level);
  /** Pool slots the current (or last) fight used. */
  let inUse = cur.count + (cur.boss ? 1 : 0);
  const events: DogfightEvent[] = [];
  const want = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const tmp2 = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const m4 = new THREE.Matrix4();

  const minY = (x: number, z: number) => Math.max(world.floor(x, z) + 25, z < 430 ? 110 : 22);

  const clearBolts = () => bolts.forEach((b) => ((b.m.visible = false), (b.life = 0)));

  const stop = (phase: "off" | "won" | "lost") => {
    if (!on) return;
    on = false;
    rascals.forEach((r) => ((r.alive = false), (r.root.visible = false)));
    clearBolts();
    if (phase === "won") {
      // A win unlocks the next level, and G calls it.
      const won = cur;
      level = won.n + 1;
      if (level > unlocked) {
        unlocked = level;
        saveUnlocked(unlocked);
      }
      events.push({ type: "dogfight", phase, time, level: won.n, name: won.name, pay: won.pay, next: levelFor(level).name });
    } else if (phase === "lost") events.push({ type: "dogfight", phase, level: cur.n, name: cur.name });
    else events.push({ type: "dogfight", phase });
  };

  return {
    group,
    active: () => on,
    hp: () => hp,
    /** The level G calls next (or the one being flown). */
    level: () => (on ? cur : levelFor(level)),
    /** The highest level reached on this device. */
    unlocked: () => unlocked,
    /** Pick any level reached so far. Not during a fight. Returns the level picked. */
    setLevel(n: number) {
      if (!on) level = THREE.MathUtils.clamp(Math.floor(n) || 1, 1, unlocked);
      return level;
    },
    /** For scripts: unlock up to `n` without flying it. */
    unlockTo(n: number) {
      unlocked = Math.max(1, Math.floor(n) || 1);
      saveUnlocked(unlocked);
      if (!on) level = unlocked;
    },
    /** Boss hull left, or null when there is no boss up. */
    bossHp: () => {
      const b = rascals.find((r) => r.alive && r.boss);
      return on && b ? { hp: b.hp, max: cur.bossHp } : null;
    },
    /** Call the Rascals in, ahead of the player, at the current level. */
    start(pos: THREE.Vector3, fwd: THREE.Vector3) {
      if (on) return;
      on = true;
      cur = levelFor(level);
      hp = cur.hp;
      time = 0;
      const side = tmp.set(fwd.z, 0, -fwd.x).normalize();
      const n = cur.count + (cur.boss ? 1 : 0);
      inUse = n;
      rascals.forEach((r, i) => {
        const used = i < n;
        r.alive = used;
        r.root.visible = used;
        if (!used) return;
        // The boss is the last one, in the middle of the line and a bit further out.
        r.boss = cur.boss && i === n - 1;
        r.hp = r.boss ? cur.bossHp : 1;
        r.body.material = r.boss ? bossMat : mat;
        r.root.scale.setScalar(r.boss ? BOSS_SCALE : 1);
        r.mark.scale.set(r.boss ? 0.035 / BOSS_SCALE * 1.5 : 0.035, r.boss ? 0.035 / BOSS_SCALE * 1.5 : 0.035, 1);
        r.mark.position.y = r.boss ? 4 : 6;
        const slot = r.boss ? 0 : i - (cur.count - 1) / 2;
        r.pos.copy(pos).addScaledVector(fwd, 520 + (r.boss ? 160 : i * 40)).addScaledVector(side, slot * 55);
        r.pos.y = Math.max(minY(r.pos.x, r.pos.z), pos.y + 20 - (i % 3) * 10);
        r.fwd.copy(fwd).multiplyScalar(-1);
        r.cool = 2 + i * 0.5;
        r.jinkT = 0;
        r.jinkCool = 0;
      });
      events.push({ type: "dogfight", phase: "start", level: cur.n, name: cur.name, blurb: cur.blurb, count: cur.count, boss: cur.boss, hp: cur.hp });
    },
    stop: () => stop("off"),
    /** Targets for the player's blasters. */
    targets: () => rascals.map((r) => ({ pos: r.pos, r: r.boss ? RASCAL_R * BOSS_SCALE : RASCAL_R, alive: on && r.alive })),
    /** One of ours hit Rascal `i`. The boss takes several. */
    hit(i: number) {
      const r = rascals[i];
      if (!on || !r?.alive) return;
      if (r.boss && --r.hp > 0) return;
      r.alive = false;
      r.root.visible = false;
      const left = rascals.filter((x) => x.alive).length;
      events.push({ type: "dogfight", phase: "down", left, x: r.pos.x, y: r.pos.y, z: r.pos.z });
      if (!left) stop("won");
    },
    /**
     * Advance. `player` is the flown aircraft (null when nobody is flying,
     * which calls the fight off). Returns true on the frame the player is
     * shot down.
     */
    update(dt: number, player: { pos: THREE.Vector3; vel: THREE.Vector3 } | null): boolean {
      if (!on) return false;
      if (!player) {
        stop("off");
        return false;
      }
      time += dt;
      for (const r of rascals) {
        if (!r.alive) continue;
        // Lead the target a little, from this Rascal's own side.
        want.copy(player.pos).addScaledVector(player.vel, 0.6).add(r.offset);
        want.y = Math.max(want.y, minY(want.x, want.z));
        tmp.copy(want).sub(r.pos);
        const dist = tmp.length();
        tmp.normalize();
        // Too close: peel off to the side rather than ram.
        if (dist < 60) tmp.addScaledVector(r.offset, 0.02).normalize();
        // Jinkers: with you sat on their tail, close, they break hard one way.
        if (cur.jink && !r.boss) {
          r.jinkCool -= dt;
          tmp2.copy(r.pos).sub(player.pos);
          const behind = tmp2.length();
          if (r.jinkT <= 0 && r.jinkCool <= 0 && behind < 260 && r.fwd.dot(tmp2.normalize()) > 0.85) {
            r.jinkT = 1.1 + Math.random() * 0.5;
            r.jinkCool = 2.5 + Math.random() * 1.5;
            const s = Math.random() < 0.5 ? 1 : -1;
            r.jinkDir.set(r.fwd.z * s, (Math.random() - 0.3) * 0.8, -r.fwd.x * s).normalize();
          }
          if (r.jinkT > 0) {
            r.jinkT -= dt;
            tmp.copy(r.jinkDir).addScaledVector(r.fwd, 0.4).normalize();
          }
        }
        const ang = r.fwd.angleTo(tmp);
        const turn = Math.min(1, ((r.jinkT > 0 ? cur.turn * 1.8 : r.boss ? cur.turn * 0.8 : cur.turn) * dt) / Math.max(ang, 1e-4));
        const before = tmp2.copy(r.fwd);
        r.fwd.lerp(tmp, turn).normalize();
        // Bank into the turn, for looks.
        const yawRate = before.x * r.fwd.z - before.z * r.fwd.x;
        r.bank += (THREE.MathUtils.clamp(-yawRate / Math.max(dt, 1e-3) * 1.4, -1.1, 1.1) - r.bank) * Math.min(1, dt * 3);
        const sp = (r.boss ? cur.speed * 0.9 : cur.speed) + Math.min(40, Math.max(0, dist - 200) * 0.15);
        r.pos.addScaledVector(r.fwd, sp * dt);
        const floorY = minY(r.pos.x, r.pos.z);
        if (r.pos.y < floorY) {
          r.pos.y = floorY;
          if (r.fwd.y < 0.1) r.fwd.y = 0.1;
          r.fwd.normalize();
        }
        r.root.position.copy(r.pos);
        m4.lookAt(tmp.copy(r.pos).add(r.fwd), r.pos, up);
        r.root.quaternion.setFromRotationMatrix(m4);
        r.root.rotateZ(r.bank);
        // Fire when the player is in front and in range.
        r.cool -= dt;
        tmp.copy(player.pos).sub(r.pos);
        const d = tmp.length();
        if (r.cool <= 0 && d < cur.range && r.fwd.dot(tmp.normalize()) > (r.boss ? 0.9 : 0.96)) {
          r.cool = cur.fire + Math.random() * cur.fireRand;
          if (r.boss) r.cool *= 1.6;
          // The boss fires a fan of three; everybody else one.
          const fan = r.boss ? [-1, 0, 1] : [0];
          const side = tmp2.set(r.fwd.z, 0, -r.fwd.x).normalize();
          for (const f of fan) {
            const b = bolts[nextBolt];
            nextBolt = (nextBolt + 1) % bolts.length;
            b.m.position.copy(r.pos).addScaledVector(r.fwd, r.boss ? 9 : 4);
            b.m.quaternion.copy(r.root.quaternion);
            // Aim where the player is going, a little sloppily.
            const flight = d / cur.boltSpeed;
            tmp.copy(player.pos).addScaledVector(player.vel, flight * 0.8).sub(b.m.position).normalize();
            tmp.x += (Math.random() - 0.5) * cur.spread;
            tmp.y += (Math.random() - 0.5) * cur.spread;
            tmp.addScaledVector(side, f * 0.05);
            b.vel.copy(tmp.normalize()).multiplyScalar(cur.boltSpeed);
            b.life = BOLT_LIFE;
            b.m.visible = true;
          }
        }
      }
      let downed = false;
      for (const b of bolts) {
        if (!b.m.visible) continue;
        b.life -= dt;
        if (b.life <= 0) {
          b.m.visible = false;
          continue;
        }
        // Swept closest approach to the player.
        tmp2.copy(b.vel).multiplyScalar(dt);
        const len2 = tmp2.lengthSq() || 1;
        tmp.copy(player.pos).sub(b.m.position);
        const u = THREE.MathUtils.clamp(tmp.dot(tmp2) / len2, 0, 1);
        tmp.copy(b.m.position).addScaledVector(tmp2, u);
        if (tmp.distanceToSquared(player.pos) < 5.5 * 5.5) {
          b.m.visible = false;
          hp = Math.max(0, hp - 1);
          events.push({ type: "dogfight", phase: "hurt", hp });
          if (hp === 0 && !downed) {
            downed = true;
            stop("lost");
          }
          continue;
        }
        b.m.position.add(tmp2);
      }
      return downed;
    },
    events(): DogfightEvent[] {
      return events.splice(0);
    },
    /** Where the Rascals are, for tests and photographs. */
    live: () => rascals.slice(0, inUse).map((r) => ({ alive: r.alive, boss: r.boss, pos: r.pos.toArray() })),
    dispose() {
      parent.remove(group);
      [geo, flameGeo, boltGeo].forEach((g) => g.dispose());
      [mat, bossMat, flameMat, boltMat, markMat].forEach((m) => m.dispose());
      markTex.dispose();
    },
  };
}
