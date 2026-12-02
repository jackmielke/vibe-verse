/**
 * Dogfight: the Rascals, a three-ship squadron of cartoon bandits that come
 * for whoever calls them while flying (G, or the Dogfight button).
 *
 * A Rascal is a stubby orange and charcoal fighter with a grin painted on
 * the nose. Each one chases a point near you (its own offset, so the three
 * do not stack), turns at a limited rate, keeps above the sea and well above
 * the city's roofs, and fires slow purple bolts when you are in front of it
 * and close. Your blasters knock them down (`hit(i)`); five of theirs and
 * your aircraft is shot down. Shoot all three for the win.
 *
 * Kinematic, not `stepJet`: they never stall, crash or land, which keeps
 * them cheap and always in the fight.
 */
import * as THREE from "three";
import { done, fin, GLASS, mirror, paint, panel, tube } from "./model";

export const RASCALS = 3;
export const RASCAL_R = 5.2;
export const PLAYER_HP = 5;
const SPEED = 58;
const TURN = 0.95;
const BOLT_SPEED = 240;
const BOLT_LIFE = 2.2;
const RANGE = 380;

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
  | { type: "dogfight"; phase: "start" }
  | { type: "dogfight"; phase: "down"; left: number; x: number; y: number; z: number }
  | { type: "dogfight"; phase: "hurt"; hp: number }
  | { type: "dogfight"; phase: "won"; time: number }
  | { type: "dogfight"; phase: "lost" }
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
  const rascals = Array.from({ length: RASCALS }, (_, i) => {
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
      pos: new THREE.Vector3(),
      fwd: new THREE.Vector3(0, 0, 1),
      alive: false,
      cool: 1 + i * 0.6,
      // Each one aims at its own spot round you, so they come from different sides.
      offset: new THREE.Vector3(Math.cos(i * 2.1) * 40, 10 - i * 10, Math.sin(i * 2.1) * 40),
      bank: 0,
    };
  });

  // Their bolts: purple, slower and fatter than yours so you can dodge them.
  const boltGeo = new THREE.CylinderGeometry(0.28, 0.28, 5, 6);
  boltGeo.rotateX(Math.PI / 2);
  const boltMat = new THREE.MeshBasicMaterial({ color: 0xd08bff, toneMapped: false, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const bolts = Array.from({ length: 24 }, () => {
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
    if (phase === "won") events.push({ type: "dogfight", phase, time });
    else events.push({ type: "dogfight", phase } as DogfightEvent);
  };

  return {
    group,
    active: () => on,
    hp: () => hp,
    /** Call the Rascals in, ahead of the player. */
    start(pos: THREE.Vector3, fwd: THREE.Vector3) {
      if (on) return;
      on = true;
      hp = PLAYER_HP;
      time = 0;
      const side = tmp.set(fwd.z, 0, -fwd.x).normalize();
      rascals.forEach((r, i) => {
        r.alive = true;
        r.root.visible = true;
        r.pos.copy(pos).addScaledVector(fwd, 520 + i * 40).addScaledVector(side, (i - 1) * 60);
        r.pos.y = Math.max(minY(r.pos.x, r.pos.z), pos.y + 20 - i * 10);
        r.fwd.copy(fwd).multiplyScalar(-1);
        r.cool = 2 + i * 0.7;
      });
      events.push({ type: "dogfight", phase: "start" });
    },
    stop: () => stop("off"),
    /** Targets for the player's blasters. */
    targets: () => rascals.map((r) => ({ pos: r.pos, r: RASCAL_R, alive: on && r.alive })),
    /** One of ours hit Rascal `i`. */
    hit(i: number) {
      const r = rascals[i];
      if (!on || !r.alive) return;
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
        const ang = r.fwd.angleTo(tmp);
        const turn = Math.min(1, (TURN * dt) / Math.max(ang, 1e-4));
        const before = tmp2.copy(r.fwd);
        r.fwd.lerp(tmp, turn).normalize();
        // Bank into the turn, for looks.
        const yawRate = before.x * r.fwd.z - before.z * r.fwd.x;
        r.bank += (THREE.MathUtils.clamp(-yawRate / Math.max(dt, 1e-3) * 1.4, -1.1, 1.1) - r.bank) * Math.min(1, dt * 3);
        const sp = SPEED + Math.min(40, Math.max(0, dist - 200) * 0.15);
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
        if (r.cool <= 0 && d < RANGE && r.fwd.dot(tmp.normalize()) > 0.96) {
          r.cool = 0.9 + Math.random() * 0.6;
          const b = bolts[nextBolt];
          nextBolt = (nextBolt + 1) % bolts.length;
          b.m.position.copy(r.pos).addScaledVector(r.fwd, 4);
          b.m.quaternion.copy(r.root.quaternion);
          // Aim where the player is going, a little sloppily.
          const flight = d / BOLT_SPEED;
          tmp.copy(player.pos).addScaledVector(player.vel, flight * 0.8).sub(b.m.position).normalize();
          tmp.x += (Math.random() - 0.5) * 0.03;
          tmp.y += (Math.random() - 0.5) * 0.03;
          b.vel.copy(tmp.normalize()).multiplyScalar(BOLT_SPEED);
          b.life = BOLT_LIFE;
          b.m.visible = true;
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
    live: () => rascals.map((r) => ({ alive: r.alive, pos: r.pos.toArray() })),
    dispose() {
      parent.remove(group);
      [geo, flameGeo, boltGeo].forEach((g) => g.dispose());
      [mat, flameMat, boltMat, markMat].forEach((m) => m.dispose());
      markTex.dispose();
    },
  };
}
