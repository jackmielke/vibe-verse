/**
 * Vibe Park's two flat rides: Sky Drop (a ring of seats that climbs a 70 m
 * tower and falls) and Star Swing (chairs on chains flung out from a spinning
 * crown). Both are pure functions of the wall clock (layout.ts), so every
 * visitor sees the same ride, and a rider is placed on them every frame.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { DROP, GY, PARK_AT, SWING, dropHeight, parkClock, swingState } from "./layout";
import { boxAt, paint } from "./coaster";

export interface RideSeat {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

function label(text: string, bg: string, fg: string, w = 512, h = 128): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (!g) return null;
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = fg;
  g.lineWidth = 8;
  g.strokeRect(8, 8, w - 16, h - 16);
  g.fillStyle = fg;
  g.shadowColor = fg;
  g.shadowBlur = 16;
  g.font = `900 ${Math.round(h * 0.56)}px sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, w / 2, h / 2 + 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const SHIRTS = [0xff595e, 0xffca3a, 0x8ac926, 0x1982c4, 0x6a4c93, 0xff924c, 0xf15bb5, 0x00bbf9];
const SKIN = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac];
const wall = () => parkClock.now();

/** Which way the city lies from the park: the drop tower's seat 0 faces it. */
const CITY_DIR = Math.atan2(-PARK_AT[1], -PARK_AT[0]);

// ---- Sky Drop --------------------------------------------------------------------

export interface DropTower {
  group: THREE.Group;
  boxes: WorldBox[];
  update(): void;
  /** Seat k's position and facing now. */
  seat(k: number): RideSeat;
  height(): number;
  setNight(k: number): void;
  dispose(): void;
}

export function buildDropTower(opts: { low: boolean }): DropTower {
  const low = opts.low;
  const group = new THREE.Group();
  group.name = "sky-drop";
  const cx = PARK_AT[0] + DROP.x;
  const cz = PARK_AT[1] + DROP.z;
  const boxes: WorldBox[] = [];
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);
  const mat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.3 }));
  const glow = keep(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));

  const H = DROP.top + 6;
  const g: THREE.BufferGeometry[] = [];
  const gl: THREE.BufferGeometry[] = [];
  // The column: a square steel tower with a glowing stripe up each face.
  g.push(boxAt(2.6, H, 2.6, cx, GY + H / 2, cz, 0x2a2440));
  for (const [dx, dz] of [[1.32, 0], [-1.32, 0], [0, 1.32], [0, -1.32]]) gl.push(boxAt(dx ? 0.05 : 0.3, H - 6, dz ? 0.05 : 0.3, cx + dx, GY + H / 2 - 1, cz + dz, 0xff4fd8));
  // Horizontal bands every 6 m.
  for (let y = 6; y < H - 4; y += 6) g.push(boxAt(2.9, 0.35, 2.9, cx, GY + y, cz, 0x6b2bd6));
  // The crown, its sign on four sides.
  g.push(boxAt(5.4, 3.2, 5.4, cx, GY + H - 1.6, cz, 0x1d1830));
  g.push(paint(new THREE.ConeGeometry(2.4, 4, 4).rotateY(Math.PI / 4).translate(cx, GY + H + 2, cz), 0xff2fb4));
  // A base plinth and the loading ring.
  g.push(paint(new THREE.CylinderGeometry(DROP.r + 2.6, DROP.r + 2.9, 0.5, low ? 20 : 36).translate(cx, GY + 0.25, cz), 0xcfd3db));
  boxes.push({ minX: cx - 1.4, maxX: cx + 1.4, minZ: cz - 1.4, maxZ: cz + 1.4, base: GY, height: GY + H });
  const base = new THREE.Mesh(mergeGeometries(g, false)!, mat);
  base.castShadow = true;
  group.add(base);
  const stripes = new THREE.Mesh(mergeGeometries(gl, false)!, glow);
  group.add(stripes);
  for (const x of [...g, ...gl]) x.dispose();
  const tex = label("SKY DROP", "#160c2c", "#7df9ff");
  if (tex) keep(tex);
  const signMat = keep(new THREE.MeshBasicMaterial({ map: tex ?? undefined, color: tex ? 0xffffff : 0x7df9ff, toneMapped: false }));
  const signGeo = keep(new THREE.PlaneGeometry(5, 1.25));
  for (let k = 0; k < 4; k++) {
    const m = new THREE.Mesh(signGeo, signMat);
    const a = (k * Math.PI) / 2;
    m.position.set(cx + Math.sin(a) * 2.72, GY + H - 1.6, cz + Math.cos(a) * 2.72);
    m.rotation.y = a;
    group.add(m);
  }

  // The carriage: a ring of outward seats with shoulder bars and riders.
  const c: THREE.BufferGeometry[] = [];
  const ringR = DROP.r;
  c.push(paint(new THREE.TorusGeometry(ringR - 0.6, 0.28, 8, low ? 24 : 40).rotateX(Math.PI / 2).translate(0, 0.25, 0), 0xffd23f));
  c.push(paint(new THREE.CylinderGeometry(ringR - 0.4, ringR - 0.4, 0.5, low ? 24 : 40, 1, true).translate(0, 0.9, 0), 0x6b2bd6));
  c.push(boxAt(3.4, 1.2, 3.4, 0, 0.6, 0, 0x332a4f));
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < DROP.seats; k++) {
    const a = CITY_DIR + (k / DROP.seats) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const m = new THREE.Matrix4().makeRotationY(-a + Math.PI / 2);
    const at = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(ca * (ringR + z), y, sa * (ringR + z)).multiply(m).multiply(new THREE.Matrix4().makeTranslation(x, 0, 0));
    const put = (geo: THREE.BufferGeometry, hex: number, x: number, y: number, z: number) => c.push(paint(geo.applyMatrix4(at(x, y, z)), hex));
    put(new THREE.BoxGeometry(0.62, 0.12, 0.55), 0x1b1d24, 0, 0.0, 0.25);
    put(new THREE.BoxGeometry(0.62, 1.2, 0.14), 0x1b1d24, 0, 0.55, -0.02);
    put(new THREE.BoxGeometry(0.5, 0.12, 0.42), 0xffd23f, 0, 0.95, 0.3);
    if (k !== 0 && rnd() < 0.65) {
      const shirt = SHIRTS[Math.floor(rnd() * SHIRTS.length)];
      const skin = SKIN[Math.floor(rnd() * SKIN.length)];
      put(new THREE.BoxGeometry(0.4, 0.55, 0.24), shirt, 0, 0.42, 0.16);
      put(new THREE.SphereGeometry(0.15, 8, 6), skin, 0, 0.9, 0.14);
      put(new THREE.BoxGeometry(0.36, 0.14, 0.5), 0x2b3a67, 0, 0.12, 0.42);
    }
  }
  const carriage = new THREE.Mesh(mergeGeometries(c, false)!, mat);
  for (const x of c) x.dispose();
  carriage.castShadow = true;
  group.add(carriage);

  // Bulbs round the crown, and the carriage's chase lights.
  const bp: number[] = [];
  const bc: number[] = [];
  const col = new THREE.Color();
  for (let k = 0; k < 40; k++) {
    const a = (k / 40) * Math.PI * 2;
    bp.push(cx + Math.cos(a) * 2.9, GY + H - 0.2, cz + Math.sin(a) * 2.9);
    col.setHex(k % 2 ? 0xff4fd8 : 0x7df9ff);
    bc.push(col.r, col.g, col.b);
  }
  const bg = keep(new THREE.BufferGeometry());
  bg.setAttribute("position", new THREE.Float32BufferAttribute(bp, 3));
  bg.setAttribute("color", new THREE.Float32BufferAttribute(bc, 3));
  const bm = keep(new THREE.PointsMaterial({ size: 0.9, vertexColors: true, transparent: true, depthWrite: false }));
  const bulbs = new THREE.Points(bg, bm);
  bulbs.frustumCulled = false;
  group.add(bulbs);

  let h: number = DROP.seatY;
  const place = () => {
    h = dropHeight(wall());
    carriage.position.set(cx, GY + h - 0.2, cz);
  };
  place();
  return {
    group,
    boxes,
    update: place,
    height: () => h,
    seat(k) {
      const a = CITY_DIR + (k / DROP.seats) * Math.PI * 2;
      const r = ringR + 0.3;
      const fx = Math.cos(a);
      const fz = Math.sin(a);
      return { x: cx + fx * r, y: GY + h - 0.2 + 0.02, z: cz + fz * r, yaw: Math.atan2(-fx, -fz) };
    },
    setNight(k) {
      bm.opacity = 0.5 + 0.5 * k;
    },
    dispose() {
      base.geometry.dispose();
      stripes.geometry.dispose();
      carriage.geometry.dispose();
      for (const t of trash) t.dispose();
      group.removeFromParent();
    },
  };
}

// ---- Star Swing --------------------------------------------------------------------

export interface StarSwing {
  group: THREE.Group;
  boxes: WorldBox[];
  update(): void;
  seat(k: number): RideSeat;
  spin(): number;
  setNight(k: number): void;
  dispose(): void;
}

export function buildStarSwing(opts: { low: boolean }): StarSwing {
  const low = opts.low;
  const group = new THREE.Group();
  group.name = "star-swing";
  const cx = PARK_AT[0] + SWING.x;
  const cz = PARK_AT[1] + SWING.z;
  const boxes: WorldBox[] = [];
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);
  const mat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25 }));

  const POLE = SWING.high + 6;
  const g: THREE.BufferGeometry[] = [];
  g.push(paint(new THREE.CylinderGeometry(0.75, 1.0, POLE, low ? 10 : 18).translate(cx, GY + POLE / 2, cz), 0xf2f5fa));
  for (let y = 3; y < POLE; y += 3) g.push(paint(new THREE.TorusGeometry(0.82, 0.07, 6, 18).rotateX(Math.PI / 2).translate(cx, GY + y, cz), 0xff2fb4));
  g.push(paint(new THREE.CylinderGeometry(SWING.crownR + SWING.chain + 3, SWING.crownR + SWING.chain + 3.4, 0.3, low ? 24 : 48).translate(cx, GY + 0.15, cz), 0xd7c9a8));
  g.push(paint(new THREE.SphereGeometry(1.1, 12, 8).translate(cx, GY + POLE + 0.6, cz), 0xffd23f));
  boxes.push({ minX: cx - 1, maxX: cx + 1, minZ: cz - 1, maxZ: cz + 1, base: GY, height: GY + POLE });
  const pole = new THREE.Mesh(mergeGeometries(g, false)!, mat);
  for (const x of g) x.dispose();
  pole.castShadow = true;
  group.add(pole);

  // The crown: a striped canopy that rises and turns.
  const crown = new THREE.Group();
  const cg = new THREE.ConeGeometry(SWING.crownR + 1, 3.2, 24, 1, false).toNonIndexed();
  const cc = new Float32Array(cg.attributes.position.count * 3);
  const col = new THREE.Color();
  for (let t = 0; t < cg.attributes.position.count / 3; t++) {
    col.setHex(Math.floor(t / 2) % 2 ? 0x6b2bd6 : 0xfff1f8);
    for (let v = 0; v < 3; v++) cc.set([col.r, col.g, col.b], (t * 3 + v) * 3);
  }
  cg.setAttribute("color", new THREE.BufferAttribute(cc, 3));
  cg.deleteAttribute("uv");
  cg.translate(0, 2.2, 0);
  const rim = paint(new THREE.CylinderGeometry(SWING.crownR + 1, SWING.crownR + 1, 0.9, 24, 1, true).translate(0, 0.15, 0), 0xff2fb4);
  const crownGeo = mergeGeometries([cg, rim], false)!;
  cg.dispose();
  rim.dispose();
  const crownMesh = new THREE.Mesh(crownGeo, keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide })));
  crownMesh.castShadow = true;
  crown.add(crownMesh);
  const bp: number[] = [];
  const bc: number[] = [];
  for (let k = 0; k < 48; k++) {
    const a = (k / 48) * Math.PI * 2;
    bp.push(Math.cos(a) * (SWING.crownR + 1.05), -0.25, Math.sin(a) * (SWING.crownR + 1.05));
    col.setHex(k % 3 === 0 ? 0x7df9ff : k % 3 === 1 ? 0xfff1b8 : 0xff4fd8);
    bc.push(col.r, col.g, col.b);
  }
  const bg = keep(new THREE.BufferGeometry());
  bg.setAttribute("position", new THREE.Float32BufferAttribute(bp, 3));
  bg.setAttribute("color", new THREE.Float32BufferAttribute(bc, 3));
  const bm = keep(new THREE.PointsMaterial({ size: 0.5, vertexColors: true, transparent: true, depthWrite: false }));
  const bulbs = new THREE.Points(bg, bm);
  bulbs.frustumCulled = false;
  crown.add(bulbs);
  group.add(crown);

  // Chairs on chains: origin at the chain's top, hanging down -y.
  const L = SWING.chain;
  const chairParts = [
    paint(new THREE.CylinderGeometry(0.025, 0.025, L, 4).translate(-0.28, -L / 2, 0), 0xc9ced8),
    paint(new THREE.CylinderGeometry(0.025, 0.025, L, 4).translate(0.28, -L / 2, 0), 0xc9ced8),
    boxAt(0.66, 0.1, 0.55, 0, -L - 0.05, 0.02, 0xffd23f),
    boxAt(0.66, 0.7, 0.1, 0, -L + 0.3, 0.28, 0xffd23f),
    boxAt(0.62, 0.06, 0.06, 0, -L + 0.45, -0.22, 0xc9ced8),
  ];
  const chairGeo = keep(mergeGeometries(chairParts, false)!);
  for (const x of chairParts) x.dispose();
  const chairs = new THREE.InstancedMesh(chairGeo, mat, SWING.chairs);
  chairs.frustumCulled = false;
  chairs.castShadow = true;
  group.add(chairs);
  let seed = 5;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const filled: number[] = [];
  for (let k = 1; k < SWING.chairs; k++) if (rnd() < 0.6) filled.push(k);
  const riderParts = [
    boxAt(0.4, 0.55, 0.24, 0, -L + 0.3, 0.12, 0xffffff),
    paint(new THREE.SphereGeometry(0.15, 8, 6).translate(0, -L + 0.78, 0.1), 0xf1c27d),
    boxAt(0.36, 0.12, 0.5, 0, -L + 0.05, -0.12, 0x2b3a67),
  ];
  const riderGeo = keep(mergeGeometries(riderParts, false)!);
  for (const x of riderParts) x.dispose();
  const riders = new THREE.InstancedMesh(riderGeo, keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })), Math.max(1, filled.length));
  riders.frustumCulled = false;
  filled.forEach((_, i) => riders.setColorAt(i, col.setHex(SHIRTS[i % SHIRTS.length])));
  group.add(riders);

  const m4 = new THREE.Matrix4();
  const rot = new THREE.Matrix4();
  const tilt = new THREE.Matrix4();
  const chairMatrix = (k: number, s: ReturnType<typeof swingState>, out: THREE.Matrix4) => {
    // Chairs face along the direction of travel (tangent), hanging outward.
    const a = -s.ang + (k / SWING.chairs) * Math.PI * 2;
    const px = cx + Math.cos(a) * SWING.crownR;
    const pz = cz + Math.sin(a) * SWING.crownR;
    // Local frame: x outward... build: yaw so local +x points outward, then tilt about the tangent.
    rot.makeRotationY(-a);
    tilt.makeRotationZ(s.theta);
    return out.makeTranslation(px, GY + s.crownY - 0.2, pz).multiply(rot).multiply(tilt);
  };
  let state = swingState(wall());
  const place = () => {
    state = swingState(wall());
    crown.position.set(cx, GY + state.crownY, cz);
    crown.rotation.y = state.ang;
    for (let k = 0; k < SWING.chairs; k++) chairs.setMatrixAt(k, chairMatrix(k, state, m4));
    chairs.instanceMatrix.needsUpdate = true;
    filled.forEach((k, i) => riders.setMatrixAt(i, chairMatrix(k, state, m4)));
    riders.instanceMatrix.needsUpdate = true;
  };
  place();
  const v = new THREE.Vector3();
  const f = new THREE.Vector3();
  return {
    group,
    boxes,
    update: place,
    spin: () => state.w,
    seat(k) {
      chairMatrix(k, state, m4);
      v.set(0, -L - 0.05, 0.02).applyMatrix4(m4);
      // Facing: local -z after the yaw is the direction of travel.
      f.set(0, 0, -1).transformDirection(m4);
      return { x: v.x, y: v.y, z: v.z, yaw: Math.atan2(-f.x, -f.z) };
    },
    setNight(k) {
      bm.opacity = 0.5 + 0.5 * k;
    },
    dispose() {
      pole.geometry.dispose();
      crownGeo.dispose();
      chairs.dispose();
      riders.dispose();
      for (const t of trash) t.dispose();
      group.removeFromParent();
    },
  };
}
