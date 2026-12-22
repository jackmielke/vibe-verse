/**
 * The Glass Jungle's animals, built from simple shapes and moved by the wall
 * clock (layout.ts), so everybody sees Mango in the same place on the path.
 */
import * as THREE from "three";
import { Bin, at } from "./kit";
import {
  CAPYS,
  KAPOKS,
  MONKEY_BRANCH,
  PADS,
  RING,
  SLOTH_A,
  TOUCAN_A,
  WALK,
  groundAt,
  jaguarAt,
  macawAt,
  monkeyAt,
  morphoAt,
  walkHeight,
  MORPHO_SPOTS,
} from "./layout";

export interface Animals {
  group: THREE.Group;
  update(sec: number): void;
  dispose(): void;
}

const C = (h: number) => new THREE.Color(h);

export function buildAnimals(low: boolean): Animals {
  const group = new THREE.Group();
  group.name = "jungle-animals";
  const mats: THREE.Material[] = [];
  const mat = (o: THREE.MeshStandardMaterialParameters = {}) => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, flatShading: true, ...o });
    mats.push(m);
    return m;
  };
  const body = mat();
  const wingMat = mat({ side: THREE.DoubleSide });
  const part = (b: Bin, name: string, m = body) => {
    const mesh = b.mesh(m, name);
    mesh.castShadow = true;
    return mesh;
  };
  const ball = (r: number, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, 8, 6).scale(sx, sy, sz);

  /* Mango the jaguar ------------------------------------------------ */
  const jag = new THREE.Group();
  const legs: THREE.Mesh[] = [];
  let tail: THREE.Object3D;
  {
    const gold = C(0xd9a441), spot = C(0x3a2a18), belly = C(0xf2e2c0);
    const coat = (x: number, y: number, z: number) => {
      const s = Math.sin(x * 9.1 + z * 3.3) * Math.sin(y * 8.7 - x * 4.1) * Math.sin(z * 7.9 + y * 2.3);
      if (y < 0.62) return belly;
      return s > 0.42 ? spot : gold;
    };
    const b = new Bin();
    b.add(ball(0.5, 1, 0.8, 2.1), at(0, 0.85, 0), coat);
    b.add(ball(0.34, 1.05, 0.95, 1.15), at(0, 1.08, 1.12), coat);
    b.add(ball(0.18, 1.2, 0.8, 1), at(0, 0.98, 1.42), belly);
    b.add(new THREE.ConeGeometry(0.1, 0.18, 4), at(-0.2, 1.38, 1.05), spot);
    b.add(new THREE.ConeGeometry(0.1, 0.18, 4), at(0.2, 1.38, 1.05), spot);
    b.add(ball(0.05), at(-0.14, 1.15, 1.41), 0x1a3a10);
    b.add(ball(0.05), at(0.14, 1.15, 1.41), 0x1a3a10);
    jag.add(part(b, "jaguar"));
    for (const [x, z] of [[-0.28, 0.7], [0.28, 0.7], [-0.28, -0.75], [0.28, -0.75]]) {
      const lb = new Bin();
      lb.add(new THREE.CylinderGeometry(0.11, 0.09, 0.72, 6), at(0, -0.36, 0), coat);
      lb.add(ball(0.12, 1, 0.6, 1.3), at(0, -0.72, 0.05), gold);
      const leg = part(lb, "jaguar-leg");
      leg.position.set(x, 0.78, z);
      jag.add(leg);
      legs.push(leg);
    }
    const tb = new Bin();
    tb.add(new THREE.CylinderGeometry(0.07, 0.04, 1.3, 5), at(0, 0, -0.65, 0, 1, Math.PI / 2), coat);
    tail = part(tb, "jaguar-tail");
    tail.position.set(0, 0.95, -1.0);
    jag.add(tail);
    group.add(jag);
  }

  /* Scarlet macaws ---------------------------------------------------- */
  const macaws: { g: THREE.Group; l: THREE.Mesh; r: THREE.Mesh }[] = [];
  for (let i = 0; i < 4; i++) {
    const g = new THREE.Group();
    const b = new Bin();
    b.add(ball(0.22, 1, 1, 2), at(0, 0, 0), 0xd8261c);
    b.add(ball(0.16), at(0, 0.08, 0.42), 0xd8261c);
    b.add(new THREE.ConeGeometry(0.07, 0.18, 5), at(0, 0.03, 0.6, 0, 1, Math.PI / 2 + 0.4), 0xf0ead8);
    b.add(new THREE.BoxGeometry(0.16, 0.03, 0.9), at(0, 0, -0.75), 0x2a5fd8);
    g.add(part(b, "macaw"));
    const wing = (side: number) => {
      const wb = new Bin();
      wb.tris([0, 0, 0.25, side * 0.95, 0, 0.05, side * 0.7, 0, -0.3, 0, 0, 0.25, side * 0.7, 0, -0.3, 0, 0, -0.25], (x) => (Math.abs(x) > 0.55 ? C(0x2a5fd8) : Math.abs(x) > 0.3 ? C(0xf2c12e) : C(0xd8261c)));
      return part(wb, "macaw-wing", wingMat);
    };
    const l = wing(-1), r = wing(1);
    g.add(l, r);
    group.add(g);
    macaws.push({ g, l, r });
  }

  /* Professor the toucan ---------------------------------------------- */
  const toucan = new THREE.Group();
  const toucanHead = new THREE.Group();
  {
    const b = new Bin();
    b.add(ball(0.2, 1, 1.4, 1), at(0, 0.28, 0), 0x141414);
    b.add(ball(0.11, 1, 0.8, 0.6), at(0, 0.36, 0.13), 0xf6f0c8);
    b.add(new THREE.BoxGeometry(0.1, 0.32, 0.05), at(0, 0.02, -0.18, 0, 1, -0.5), 0x141414);
    toucan.add(part(b, "toucan"));
    const hb = new Bin();
    hb.add(ball(0.13), at(0, 0, 0), 0x141414);
    hb.add(ball(0.05), at(0.08, 0.03, 0.05), 0x7fd6ff);
    hb.add(ball(0.05), at(-0.08, 0.03, 0.05), 0x7fd6ff);
    hb.add(new THREE.ConeGeometry(0.08, 0.42, 6).rotateX(Math.PI / 2), at(0, -0.02, 0.3), (_x, y) => (y > 0.01 ? C(0xff8a1f) : C(0xe8d22a)));
    toucanHead.add(part(hb, "toucan-head"));
    toucanHead.position.set(0, 0.6, 0.02);
    toucan.add(toucanHead);
    const a = TOUCAN_A;
    toucan.position.set(Math.cos(a) * (RING.r1 + 0.15), WALK.top + 1.08, Math.sin(a) * (RING.r1 + 0.15));
    toucan.rotation.y = -a + Math.PI / 2;
    group.add(toucan);
  }

  /* Spider monkeys on lianas ------------------------------------------- */
  const monkeys: { g: THREE.Group; vine: THREE.Mesh }[] = [];
  const vineMat = mat();
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    const b = new Bin();
    const fur = 0x5a3a24, face = 0xd9b48a;
    b.add(ball(0.24, 1, 1.3, 0.9), at(0, -0.3, 0), fur);
    b.add(ball(0.2), at(0, 0.05, 0.05), fur);
    b.add(ball(0.13, 1, 0.9, 0.6), at(0, 0.02, 0.17), face);
    b.add(new THREE.CylinderGeometry(0.05, 0.05, 0.7, 4), at(0.12, 0.25, 0, 0, 1, 0, -0.2), fur);
    b.add(new THREE.CylinderGeometry(0.05, 0.05, 0.65, 4), at(-0.16, -0.75, 0.05, 0, 1, 0, 0.3), fur);
    b.add(new THREE.CylinderGeometry(0.05, 0.05, 0.65, 4), at(0.16, -0.75, -0.05, 0, 1, 0, -0.3), fur);
    b.add(new THREE.TorusGeometry(0.3, 0.035, 4, 10, Math.PI * 1.4), at(-0.1, -0.5, -0.25, 0.4, 1, Math.PI / 2), fur);
    g.add(part(b, "monkey"));
    group.add(g);
    const vb = new Bin();
    vb.add(new THREE.CylinderGeometry(0.05, 0.05, 1, 4), at(0, -0.5, 0), 0x4f5d2e);
    const vine = vb.mesh(vineMat, "monkey-vine");
    group.add(vine);
    monkeys.push({ g, vine });
  }

  /* Gerald the sloth ------------------------------------------------- */
  const sloth = new THREE.Group();
  {
    const b = new Bin();
    const fur = 0x8b7a5e;
    b.add(ball(0.42, 1, 0.8, 1.4), at(0, -0.55, 0), fur);
    b.add(ball(0.24), at(0, -0.6, 0.62), fur);
    b.add(ball(0.17, 1, 0.8, 0.5), at(0, -0.62, 0.78), 0xe0d0b0);
    b.add(ball(0.06, 1.6, 0.7, 0.5), at(-0.09, -0.56, 0.84), 0x2a2018);
    b.add(ball(0.06, 1.6, 0.7, 0.5), at(0.09, -0.56, 0.84), 0x2a2018);
    for (const [x, z] of [[-0.25, 0.4], [0.25, 0.4], [-0.25, -0.4], [0.25, -0.4]]) b.add(new THREE.CylinderGeometry(0.07, 0.06, 0.55, 5), at(x, -0.22, z), fur);
    sloth.add(part(b, "sloth"));
    const a = SLOTH_A;
    const h = walkHeight(a) ?? 8;
    sloth.position.set(Math.cos(a) * WALK.r, h - 0.3, Math.sin(a) * WALK.r);
    sloth.rotation.y = -a;
    group.add(sloth);
  }

  /* Blue morphos, instanced ----------------------------------------- */
  const nMorpho = low ? 30 : 60;
  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0.1, 0.24, 0, 0.16, 0.2, 0, -0.12, 0, 0, 0.1, 0.2, 0, -0.12, 0, 0, -0.08], 3));
  wingGeo.computeVertexNormals();
  const morphoMat = new THREE.MeshStandardMaterial({ color: 0x2a9bff, emissive: 0x1050c0, emissiveIntensity: 0.9, side: THREE.DoubleSide, roughness: 0.3, metalness: 0.4 });
  mats.push(morphoMat);
  const morphL = new THREE.InstancedMesh(wingGeo, morphoMat, nMorpho);
  const morphR = new THREE.InstancedMesh(wingGeo, morphoMat, nMorpho);
  morphL.name = "morphos-l";
  morphR.name = "morphos-r";
  morphL.frustumCulled = morphR.frustumCulled = false;
  group.add(morphL, morphR);

  /* Glass frogs on lily pads ---------------------------------------- */
  const frogs: THREE.Group[] = [];
  const frogMat = mat({ transparent: true, opacity: 0.85 });
  for (let i = 0; i < PADS.length; i++) {
    const g = new THREE.Group();
    const b = new Bin();
    b.add(ball(0.16, 1, 0.6, 1.2), at(0, 0.1, 0), 0x9ef04a);
    b.add(ball(0.06), at(-0.08, 0.2, 0.12), 0xffe14a);
    b.add(ball(0.06), at(0.08, 0.2, 0.12), 0xffe14a);
    b.add(ball(0.06, 1.5, 0.5, 1.6), at(-0.15, 0.04, -0.12), 0x7fd63a);
    b.add(ball(0.06, 1.5, 0.5, 1.6), at(0.15, 0.04, -0.12), 0x7fd63a);
    g.add(b.mesh(frogMat, "frog"));
    g.position.set(PADS[i][0], -0.12, PADS[i][1]);
    g.rotation.y = i * 1.7;
    group.add(g);
    frogs.push(g);
  }

  /* Capybaras, one with an orange ------------------------------------ */
  const capys: THREE.Group[] = [];
  CAPYS.forEach(([x, z, yaw], i) => {
    const g = new THREE.Group();
    const b = new Bin();
    const fur = i === 1 ? 0x8a5e3a : 0x9a6a40;
    b.add(ball(0.45, 1, 0.85, 1.5), at(0, 0.5, 0), fur);
    b.add(new THREE.BoxGeometry(0.42, 0.38, 0.55), at(0, 0.62, 0.72), fur);
    b.add(new THREE.BoxGeometry(0.36, 0.26, 0.12), at(0, 0.56, 1.02), 0x5a3c26);
    b.add(ball(0.05), at(-0.16, 0.72, 0.85), 0x1a1208);
    b.add(ball(0.05), at(0.16, 0.72, 0.85), 0x1a1208);
    b.add(ball(0.07, 1, 1, 0.5), at(-0.15, 0.86, 0.6), 0x5a3c26);
    b.add(ball(0.07, 1, 1, 0.5), at(0.15, 0.86, 0.6), 0x5a3c26);
    for (const [lx, lz] of [[-0.25, 0.45], [0.25, 0.45], [-0.25, -0.45], [0.25, -0.45]]) b.add(new THREE.CylinderGeometry(0.08, 0.07, 0.3, 5), at(lx, 0.12, lz), 0x6a4a2e);
    if (i === 0) {
      b.add(ball(0.13), at(0, 0.95, 0.68), 0xff8a1a);
      b.add(new THREE.ConeGeometry(0.04, 0.08, 4), at(0, 1.09, 0.68), 0x3a8a2a);
    }
    g.add(part(b, "capybara"));
    g.position.set(x, (groundAt(x, z) ?? 0) + 0.02, z);
    g.rotation.y = yaw;
    group.add(g);
    capys.push(g);
  });

  const m4 = new THREE.Matrix4();
  const qq = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const prevJ = { x: 0, z: 0 };

  return {
    group,
    update(sec: number) {
      // Mango.
      const j = jaguarAt(sec);
      const g = groundAt(j.x, j.z) ?? 0;
      jag.position.set(j.x, g, j.z);
      jag.rotation.y = Math.atan2(j.x - prevJ.x, j.z - prevJ.z) || jag.rotation.y;
      prevJ.x = j.x;
      prevJ.z = j.z;
      const stride = sec * 3.4;
      legs.forEach((l, i) => (l.rotation.x = Math.sin(stride + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.45));
      tail.rotation.y = Math.sin(sec * 1.3) * 0.5;
      tail.rotation.x = 0.4 + Math.sin(sec * 0.9) * 0.15;
      // Macaws.
      macaws.forEach((m, i) => {
        const p = macawAt(i, sec);
        const q = macawAt(i, sec + 0.1);
        m.g.position.set(p[0], p[1], p[2]);
        m.g.lookAt(q[0], q[1], q[2]);
        m.g.rotateZ(-0.35);
        const f = Math.sin(sec * 9 + i) * 0.7;
        m.l.rotation.z = -f;
        m.r.rotation.z = f;
      });
      toucanHead.rotation.y = Math.sin(sec * 0.6) * 0.9 + (Math.sin(sec * 0.17) > 0.8 ? 0.6 : 0);
      toucanHead.rotation.x = Math.sin(sec * 2.1) * 0.08;
      // Monkeys.
      monkeys.forEach((m, i) => {
        const p = monkeyAt(i, sec);
        const top = monkeyAt(i, sec);
        m.g.position.set(p.x, p.y, p.z);
        m.g.rotation.set(0, i * 2.1, p.swing * 0.8);
        // The vine from the branch to the hand.
        const [kx, kz, kh] = KAPOKS[0];
        const a = i * 2.1 + 0.4;
        const px = kx + Math.cos(a) * 8, pz = kz + Math.sin(a) * 8, py = kh * MONKEY_BRANCH;
        v.set(top.x - px, top.y + 0.35 - py, top.z - pz);
        const len = v.length();
        m.vine.position.set(px, py, pz);
        qq.setFromUnitVectors(new THREE.Vector3(0, -1, 0), v.normalize());
        m.vine.quaternion.copy(qq);
        m.vine.scale.set(1, len, 1);
      });
      // Gerald, very slowly.
      sloth.rotation.x = Math.sin(sec * 0.15) * 0.08;
      // Morphos.
      for (let i = 0; i < nMorpho; i++) {
        const p = morphoAt(i, sec);
        const q = morphoAt(i, sec + 0.05);
        const yaw = Math.atan2(q[0] - p[0], q[2] - p[2]);
        const flap = Math.sin(sec * 14 + i * 1.7) * 1.1;
        const s = 1.4 + (i % 3) * 0.25;
        e.set(0, yaw, flap, "YXZ");
        qq.setFromEuler(e);
        m4.compose(v.set(p[0], p[1], p[2]), qq, one.set(s, s, s));
        morphL.setMatrixAt(i, m4);
        e.set(0, yaw + Math.PI, -flap, "YXZ");
        qq.setFromEuler(e);
        m4.compose(v.set(p[0], p[1], p[2]), qq, one.set(s, s, s));
        morphR.setMatrixAt(i, m4);
      }
      morphL.instanceMatrix.needsUpdate = true;
      morphR.instanceMatrix.needsUpdate = true;
      // Frogs hop now and then.
      frogs.forEach((f, i) => {
        const t = (sec * 0.35 + i * 0.37) % 1;
        const hop = t < 0.12 ? Math.sin((t / 0.12) * Math.PI) * 0.5 : 0;
        f.position.y = -0.12 + hop;
      });
      // Capybaras nod off.
      capys.forEach((c, i) => {
        c.rotation.x = Math.max(0, Math.sin(sec * 0.25 + i * 2)) * 0.06;
      });
    },
    dispose() {
      group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      for (const m of mats) m.dispose();
    },
  };
}

export const MORPHO_COUNT = MORPHO_SPOTS.length;
