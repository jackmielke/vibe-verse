/**
 * An off-duty officer: the person who climbs out of a parked cruiser outside
 * Dude Heaven and hangs out with a frosty root beer (Jack, Dec 6: "the cops
 * just become good guys... come out of their cars and start drinking beer
 * with you"). GTA Junior, so the mug is root beer and the cap stays on.
 *
 * Plain boxes and cylinders, about a dozen draws, shared geometry and
 * materials across every officer. `update` sways, sips and cheers; it turns
 * toward you when you are close.
 */
import * as THREE from "three";

let shared: {
  geos: THREE.BufferGeometry[];
  mats: THREE.Material[];
  body: THREE.BoxGeometry;
  head: THREE.BoxGeometry;
  cap: THREE.CylinderGeometry;
  brim: THREE.BoxGeometry;
  limb: THREE.BoxGeometry;
  leg: THREE.BoxGeometry;
  mug: THREE.CylinderGeometry;
  foam: THREE.CylinderGeometry;
  handle: THREE.TorusGeometry;
  badge: THREE.BoxGeometry;
  navy: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  skin: THREE.MeshStandardMaterial[];
  glass: THREE.MeshStandardMaterial;
  white: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  users: number;
} | null = null;

function parts() {
  if (shared) return shared;
  const body = new THREE.BoxGeometry(0.46, 0.62, 0.26);
  const head = new THREE.BoxGeometry(0.26, 0.28, 0.26);
  const cap = new THREE.CylinderGeometry(0.16, 0.15, 0.1, 10);
  const brim = new THREE.BoxGeometry(0.3, 0.025, 0.14);
  const limb = new THREE.BoxGeometry(0.11, 0.5, 0.11);
  const leg = new THREE.BoxGeometry(0.15, 0.78, 0.16);
  const mug = new THREE.CylinderGeometry(0.06, 0.055, 0.17, 10);
  const foam = new THREE.CylinderGeometry(0.063, 0.06, 0.04, 10);
  const handle = new THREE.TorusGeometry(0.04, 0.012, 5, 10, Math.PI);
  const badge = new THREE.BoxGeometry(0.06, 0.07, 0.01);
  const navy = new THREE.MeshStandardMaterial({ color: 0x1b2a4e, roughness: 0.8 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x0e1424, roughness: 0.7 });
  const skin = [0xf1c9a5, 0xc68a5e, 0x8d5a3b, 0xe0b48c].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75 }));
  const glass = new THREE.MeshStandardMaterial({ color: 0x5a2c0e, roughness: 0.25, metalness: 0.1, emissive: 0x2a1004, emissiveIntensity: 0.4 });
  const white = new THREE.MeshStandardMaterial({ color: 0xfff6e8, roughness: 0.9 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xffc94a, roughness: 0.35, metalness: 0.7, emissive: 0x3a2800 });
  shared = {
    geos: [body, head, cap, brim, limb, leg, mug, foam, handle, badge],
    mats: [navy, dark, ...skin, glass, white, gold],
    body, head, cap, brim, limb, leg, mug, foam, handle, badge, navy, dark, skin, glass, white, gold, users: 0,
  };
  return shared;
}

export interface ChillCop {
  group: THREE.Group;
  /** `t` seconds since getting out; `look` is where you are (or null). */
  update(dt: number, t: number, look: { x: number; z: number } | null): void;
  dispose(): void;
}

export function buildChillCop(seed = Math.random()): ChillCop {
  const p = parts();
  p.users++;
  const g = new THREE.Group();
  g.name = "chill-cop";
  const skin = p.skin[Math.floor(seed * p.skin.length) % p.skin.length];
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = g) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const torso = new THREE.Group();
  torso.position.y = 0.8;
  g.add(torso);
  mesh(p.body, p.navy, 0, 0.31, 0, torso);
  mesh(p.badge, p.gold, 0.11, 0.45, 0.135, torso);
  const headG = new THREE.Group();
  headG.position.y = 0.62;
  torso.add(headG);
  mesh(p.head, skin, 0, 0.15, 0, headG);
  mesh(p.cap, p.dark, 0, 0.33, 0, headG);
  mesh(p.brim, p.dark, 0, 0.285, 0.12, headG);
  const legL = mesh(p.leg, p.dark, -0.1, 0.39, 0);
  const legR = mesh(p.leg, p.dark, 0.1, 0.39, 0);
  // Arms hang from the shoulders; the right one holds the mug.
  const armL = new THREE.Group();
  armL.position.set(-0.3, 0.58, 0);
  torso.add(armL);
  mesh(p.limb, p.navy, 0, -0.22, 0, armL);
  mesh(p.limb, skin, 0, -0.47, 0, armL).scale.set(0.9, 0.12, 0.9);
  const armR = new THREE.Group();
  armR.position.set(0.3, 0.58, 0);
  torso.add(armR);
  mesh(p.limb, p.navy, 0, -0.22, 0, armR);
  const hand = new THREE.Group();
  hand.position.set(0, -0.48, 0.04);
  armR.add(hand);
  mesh(p.mug, p.glass, 0, 0.02, 0.05, hand);
  mesh(p.foam, p.white, 0, 0.12, 0.05, hand);
  const h = mesh(p.handle, p.glass, 0.065, 0.02, 0.05, hand);
  h.rotation.z = -Math.PI / 2;
  void legL;
  void legR;

  const phase = seed * 10;
  let yaw = 0;
  return {
    group: g,
    update(dt, t, look) {
      const k = t + phase;
      // Stepping out of the car: a little hop up for the first half second.
      const out = Math.min(1, t / 0.6);
      g.scale.setScalar(0.4 + 0.6 * out);
      // A sip every few seconds: the arm comes up and the head tips back.
      const cyc = k % 6.5;
      const sip = cyc < 1.4 ? Math.sin((cyc / 1.4) * Math.PI) : 0;
      // Now and then a cheers: the mug goes high.
      const cheersCyc = (k + 3) % 13;
      const cheers = cheersCyc < 1.2 ? Math.sin((cheersCyc / 1.2) * Math.PI) : 0;
      armR.rotation.x = -0.35 - sip * 1.55 - cheers * 2.2;
      armR.rotation.z = cheers * 0.25;
      hand.rotation.x = 0.35 + sip * 1.2 + cheers * 2.0;
      headG.rotation.x = -sip * 0.35;
      // Bopping to whatever is coming out of the club.
      const bop = Math.sin(k * 3.9);
      torso.rotation.z = bop * 0.05;
      torso.position.y = 0.8 + Math.abs(bop) * 0.02;
      armL.rotation.x = 0.1 + Math.sin(k * 1.3) * 0.08;
      armL.rotation.z = 0.08;
      if (look) {
        const want = Math.atan2(look.x - g.position.x, look.z - g.position.z);
        let d = want - yaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        yaw += d * Math.min(1, dt * 3);
        g.rotation.y = yaw;
      } else {
        yaw = g.rotation.y;
      }
    },
    dispose() {
      g.removeFromParent();
      if (!shared) return;
      shared.users--;
      if (shared.users <= 0) {
        shared.geos.forEach((x) => x.dispose());
        shared.mats.forEach((x) => x.dispose());
        shared = null;
      }
    },
  };
}
