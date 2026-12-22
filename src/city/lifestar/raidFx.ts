/**
 * What a raid looks like: the skeletons and the ships they came in, the Green
 * Hats, bolts, seeds, and the flower beds where a skeleton used to be.
 *
 * Everything here is posed from the battle's own numbers (`raid.ts`) each
 * frame, in the station's coordinates. Bodies are a handful of instanced
 * parts, so twenty of them are about a dozen draw calls, and no light is real.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { DECK, SEALED, type V3 } from "./layout";
import { TAIL, VERT, rng } from "./kit";
import { BERTHS, SHIP_Y, bonkAt, shipAt, type Battle, type Skeleton } from "./raid";

const MAX_SK = 10;
const MAX_BOT = 12;
const PI = Math.PI;
const BONE = 0xf1ead8;
const VIOLET = 0xb35cff;

/** Lit by a made-up lamp overhead; a colour brighter than white shines by itself. */
const FIGURE = /* glsl */ `
  uniform float uDim; varying vec3 vCol; varying vec3 vP; varying vec3 vN; varying vec3 vV; varying vec2 vUv2;
  void main() {
    vec3 n = normalize(vN), v = normalize(vV);
    float glow = step(1.3, max(vCol.r, max(vCol.g, vCol.b)));
    float key = max(0.0, dot(n, normalize(vec3(0.25, 0.85, -0.45))));
    float rim = pow(1.0 - abs(dot(n, v)), 3.0);
    vec3 lit = vCol * (vec3(0.34, 0.4, 0.5) + 0.2 * n.y + key * vec3(0.95, 0.9, 0.82)) + rim * vec3(0.32, 0.4, 0.62);
    vec3 c = mix(lit * (0.35 + 0.65 * uDim), vCol, glow);
    gl_FragColor = vec4(c, 1.0);
    ${TAIL}
  }`;

type Geo = THREE.BufferGeometry;
/** Paint a geometry; `k` over 1 makes it shine. */
const paint = (g: Geo, hex: number, k = 1): Geo => {
  const out = g.index ? g.toNonIndexed() : g;
  if (out !== g) g.dispose();
  const c = new THREE.Color(hex).multiplyScalar(k);
  if (k > 1) c.multiplyScalar(1.35 / Math.min(1.35, Math.max(c.r, c.g, c.b)));
  const n = out.getAttribute("position").count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  out.setAttribute("color", new THREE.BufferAttribute(a, 3));
  if (!out.getAttribute("uv")) out.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return out;
};
const join = (parts: Geo[]): Geo => {
  const g = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  return g;
};
const ball = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, w = 16, h = 12) => {
  const g = new THREE.SphereGeometry(r, w, h);
  g.scale(sx, sy, sz);
  g.translate(x, y, z);
  return g;
};
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z) as Geo;
const rod = (r0: number, r1: number, h: number, x: number, y: number, z: number, seg = 8) => new THREE.CylinderGeometry(r0, r1, h, seg).translate(x, y, z) as Geo;

// ---- Skeleton parts, each about the joint it hangs from; +z is forward ------------------------

const skullGeo = () => {
  const p: Geo[] = [paint(ball(0.25, 0, 0.2, 0, 0.94, 1, 1.04, 20, 16), BONE), paint(box(0.24, 0.13, 0.2, 0, -0.02, 0.1), BONE), paint(box(0.2, 0.025, 0.02, 0, 0.0, 0.205), 0x2b2338)];
  for (let i = -2; i <= 2; i++) p.push(paint(box(0.012, 0.1, 0.02, i * 0.042, 0.0, 0.206), 0x2b2338));
  for (const s of [-1, 1]) {
    p.push(paint(ball(0.085, s * 0.1, 0.2, 0.2, 1, 1.1, 0.6), 0x1c1428));
    p.push(paint(ball(0.032, s * 0.1, 0.2, 0.255, 1, 1, 0.5, 10, 8), VIOLET, 2.2));
  }
  p.push(paint(new THREE.ConeGeometry(0.03, 0.07, 3).rotateX(PI).translate(0, 0.1, 0.25) as Geo, 0x2b2338));
  return join(p);
};
const potGeo = () =>
  join([
    paint(new THREE.SphereGeometry(0.31, 18, 10, 0, PI * 2, 0, PI * 0.52).translate(0, 0.24, 0) as Geo, 0x5b4d78),
    paint(new THREE.TorusGeometry(0.31, 0.03, 6, 22).rotateX(PI / 2).translate(0, 0.23, 0) as Geo, 0x8a78b5),
    paint(rod(0.03, 0.03, 0.34, 0, 0, 0).rotateZ(PI / 2).translate(0.46, 0.3, 0) as Geo, 0x3a3050),
    paint(ball(0.05, 0, 0.56, 0), 0x8a78b5),
  ]);
const torsoGeo = () => {
  const p: Geo[] = [paint(ball(0.16, 0, 0, 0, 1.15, 0.62, 0.8), BONE)];
  for (let i = 0; i < 7; i++) p.push(paint(ball(0.052, 0, 0.1 + i * 0.075, -0.05, 1, 0.75, 1, 8, 6), BONE));
  for (let i = 0; i < 4; i++) p.push(paint(new THREE.TorusGeometry(0.135 + i * 0.022, 0.022, 6, 18).scale(1.1, 0.78, 1).rotateX(PI / 2 + 0.16).translate(0, 0.26 + i * 0.085, 0.015) as Geo, BONE));
  p.push(paint(rod(0.028, 0.028, 0.46, 0, 0, 0).rotateZ(PI / 2).translate(0, 0.6, 0) as Geo, BONE));
  // A scrap of a scarf, so they read as a crew and not a lesson.
  p.push(paint(new THREE.TorusGeometry(0.1, 0.045, 6, 14).rotateX(PI / 2).translate(0, 0.65, 0) as Geo, 0x7a3fd0));
  p.push(paint(box(0.09, 0.26, 0.03, 0.09, 0.52, 0.17).rotateZ(0.1) as Geo, 0x7a3fd0));
  return join(p);
};
/** One metre of bone along y, knobs at the ends; scaled to the limb. */
const boneGeo = () => {
  const p: Geo[] = [paint(rod(0.03, 0.03, 1, 0, 0.5, 0, 7), BONE)];
  for (const y of [0.02, 0.98]) for (const s of [-1, 1]) p.push(paint(ball(0.042, s * 0.026, y, 0, 1, 0.4, 1, 8, 6), BONE));
  return join(p);
};
const footGeo = () => join([paint(ball(0.08, 0, 0.045, 0.07, 0.8, 0.55, 1.7, 10, 8), BONE)]);
const blasterGeo = () =>
  join([
    paint(box(0.09, 0.13, 0.42, 0, 0.02, 0.12), 0x3b2f5c),
    paint(box(0.06, 0.16, 0.08, 0, -0.1, 0), 0x2a2142),
    paint(new THREE.CylinderGeometry(0.1, 0.04, 0.24, 14, 1, true).rotateX(PI / 2).translate(0, 0.03, 0.42) as Geo, 0xd9c48a),
    paint(new THREE.TorusGeometry(0.09, 0.022, 6, 16).translate(0, 0.03, 0.54) as Geo, VIOLET, 1.8),
    paint(ball(0.06, 0, 0.12, 0.05), VIOLET, 1.8),
  ]);
const capHatGeo = () => {
  // A great folded hat and a cape. He sewed both himself.
  const p: Geo[] = [];
  const brim = new THREE.CylinderGeometry(0.46, 0.46, 0.05, 28);
  brim.scale(1.15, 1, 0.72);
  brim.translate(0, 0.38, 0);
  p.push(paint(brim, 0x2a1f45));
  p.push(paint(ball(0.3, 0, 0.42, 0, 1.15, 0.85, 0.8), 0x35285a));
  p.push(paint(new THREE.TorusGeometry(0.33, 0.03, 6, 26).scale(1.12, 0.78, 1).rotateX(PI / 2).translate(0, 0.43, 0) as Geo, 0xf2c14e));
  p.push(paint(ball(0.07, 0, 0.55, 0.23), VIOLET, 2));
  for (const s of [-1, 1]) p.push(paint(new THREE.ConeGeometry(0.06, 0.4, 7).rotateZ(-s * 0.9).translate(s * 0.55, 0.52, 0) as Geo, BONE));
  return join(p);
};
const capeGeo = () => {
  const g = new THREE.PlaneGeometry(0.95, 1.15, 6, 6);
  const a = g.getAttribute("position");
  for (let i = 0; i < a.count; i++) {
    const v = 0.575 - a.getY(i);
    a.setXYZ(i, a.getX(i) * (0.55 + v * 0.55), 0.62 - v, -0.17 - v * 0.3 - Math.cos(a.getX(i) * 9) * 0.03 * v);
  }
  g.computeVertexNormals();
  const back = g.clone();
  const idx = back.index!;
  for (let i = 0; i < idx.count; i += 3) {
    const t = idx.getX(i);
    idx.setX(i, idx.getX(i + 1));
    idx.setX(i + 1, t);
  }
  back.computeVertexNormals();
  back.translate(0, 0, -0.012);
  return join([paint(g, 0x4b2a86), paint(back, 0x35205f)]);
};
const greenHatGeo = () => {
  const p: Geo[] = [];
  p.push(paint(new THREE.CylinderGeometry(0.62, 0.66, 0.06, 28), 0x2f8a46));
  p.push(paint(new THREE.SphereGeometry(0.46, 22, 12, 0, PI * 2, 0, PI / 2).scale(1, 0.95, 1).translate(0, 0.02, 0) as Geo, 0x3fae5a));
  p.push(paint(new THREE.TorusGeometry(0.465, 0.045, 6, 28).rotateX(PI / 2).translate(0, 0.07, 0) as Geo, 0xffd166));
  p.push(paint(new THREE.SphereGeometry(0.17, 10, 6).scale(1, 0.2, 0.5).rotateZ(0.7).translate(0.52, 0.32, 0) as Geo, 0x9dff7a));
  return join(p);
};

/** A small round robot with a very big head. */
const botGeo = () => {
  const p: Geo[] = [];
  p.push(paint(ball(0.3, 0, 0.42, 0, 1, 0.95, 0.9), 0xdfe9f1));
  p.push(paint(new THREE.TorusGeometry(0.29, 0.05, 8, 24).rotateX(PI / 2).translate(0, 0.42, 0) as Geo, 0x3fae5a));
  p.push(paint(ball(0.56, 0, 1.05, 0, 1, 0.86, 0.94, 26, 18), 0xf4f8fb));
  p.push(paint(ball(0.46, 0, 1.03, 0.2, 0.98, 0.6, 0.8, 22, 14), 0x0f2230));
  for (const s of [-1, 1]) {
    p.push(paint(ball(0.14, s * 0.17, 0.09, 0.06, 1, 0.6, 1.4), 0x3fae5a));
    p.push(paint(rod(0.05, 0.05, 0.2, s * 0.15, 0.2, 0), 0x5a6f86));
    p.push(paint(ball(0.1, s * 0.56, 1.05, 0, 0.5, 1, 1), 0x3fae5a));
  }
  // The arm with the seed blaster.
  p.push(paint(rod(0.05, 0.05, 0.42, 0, 0, 0).rotateX(PI / 2 - 0.2).translate(0.32, 0.5, 0.2) as Geo, 0x5a6f86));
  p.push(paint(rod(0.09, 0.11, 0.5, 0, 0, 0, 14).rotateX(PI / 2).translate(0.32, 0.55, 0.5) as Geo, 0x2f8a46));
  p.push(paint(new THREE.TorusGeometry(0.1, 0.03, 6, 18).translate(0.32, 0.55, 0.76) as Geo, 0x7dff8a, 1.7));
  p.push(paint(ball(0.13, 0.32, 0.72, 0.42), 0xffd166));
  const g = join(p);
  const hat = greenHatGeo().rotateX(-0.12).translate(0, 1.36, -0.03) as Geo;
  return join([g, hat]);
};
const botEyesGeo = () => join([-1, 1].map((s) => paint(ball(0.075, s * 0.16, 1.05, 0.55, 0.9, 1.25, 0.45, 12, 10), 0x7dff8a, 2)));

/**
 * A raider. Pointed at both ends and fat in the middle, like a ball somebody
 * threw at a planet: a hull in dark plates held in bone ribs, a spine of
 * vertebrae, slit eyes, a jaw that drops for a ramp, and a ring of violet fire.
 */
const shipGeo = () => {
  const p: Geo[] = [];
  const L = 5.6, W = 2.7;
  const r = (z: number) => W * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(z) / L, 1.75)), 0.85);
  const prof: THREE.Vector2[] = [];
  for (let i = 0; i <= 30; i++) {
    const z = -L + (2 * L * i) / 30;
    prof.push(new THREE.Vector2(Math.max(0.001, r(z)), z));
  }
  const hull = new THREE.LatheGeometry(prof, 32);
  hull.rotateX(PI / 2);
  hull.scale(1, 0.9, 1);
  hull.computeVertexNormals();
  const hp = paint(hull, 0x3a2f58);
  // Plates: every other panel a shade off.
  const col = hp.getAttribute("color"), pos = hp.getAttribute("position");
  for (let i = 0; i < pos.count; i += 3) {
    const z = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
    const a = Math.atan2(pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2), pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2));
    const k = 0.78 + 0.4 * (((Math.floor(z * 1.1 + 20) * 7 + Math.floor(a * 2.55 + 9) * 5) % 9) / 9);
    for (let q = i; q < i + 3; q++) col.setXYZ(q, col.getX(q) * k, col.getY(q) * k, col.getZ(q) * k);
  }
  p.push(hp);
  for (const z of [-3.9, -2.7, -1.4, 0, 1.4, 2.7, 3.9]) p.push(paint(new THREE.TorusGeometry(r(z) + 0.02, 0.15, 7, 36, PI * 1.5).rotateZ(-PI * 0.25).scale(1, 0.9, 1).translate(0, 0, z) as Geo, BONE));
  for (let i = 0; i < 15; i++) {
    const z = -4.6 + i * 0.66;
    p.push(paint(ball(0.24, 0, r(z) * 0.9 + 0.12, z, 0.8, 0.8, 0.9, 8, 6), BONE));
    if (i % 2) p.push(paint(new THREE.ConeGeometry(0.11, 0.55, 6).rotateX(-0.5).translate(0, r(z) * 0.9 + 0.48, z - 0.1) as Geo, BONE));
  }
  for (const s of [-1, 1]) {
    // Slit eyes and a row of ports.
    p.push(paint(box(0.12, 0.3, 1.5, 0, 0, 0).rotateY(-s * 0.72).rotateZ(-s * 0.3).translate(s * 1.62, 0.72, 3.25) as Geo, VIOLET, 2.2));
    for (let i = 0; i < 6; i++) p.push(paint(ball(0.13, s * (r(-2.4 + i * 0.8) + 0.01), -0.1, -2.4 + i * 0.8, 0.5, 1, 1, 8, 6), 0xffb35c, 1.6));
    // Fins like rib bones, swept back.
    for (const up of [0.55, -0.45]) {
      const c = new THREE.CatmullRomCurve3([new THREE.Vector3(s * 1.7, up * 1.2, -2.2), new THREE.Vector3(s * 3.2, up * 3.2, -3.6), new THREE.Vector3(s * 3.5, up * 4.1, -6)]);
      p.push(paint(new THREE.TubeGeometry(c, 10, 0.16, 7), BONE));
      p.push(paint(ball(0.24, s * 3.5, up * 4.1, -6), VIOLET, 2));
    }
    // The landing feet.
    for (const z of [-1.8, 1.8]) {
      p.push(paint(rod(0.1, 0.1, 1.5, s * 1.4, -2.15, z), BONE));
      p.push(paint(ball(0.34, s * 1.4, -2.78, z, 1, 0.35, 1.3), BONE));
    }
  }
  // Teeth round the nose, and the engine ring.
  for (let i = 0; i < 9; i++) p.push(paint(new THREE.ConeGeometry(0.13, 0.5, 5).rotateX(PI / 2).translate(Math.cos(PI + (i / 8) * PI) * 1.02, Math.sin(PI + (i / 8) * PI) * 0.92 - 0.1, 4.75) as Geo, BONE));
  p.push(paint(new THREE.TorusGeometry(1.15, 0.2, 8, 30).translate(0, 0, -4.7) as Geo, VIOLET, 2.4));
  p.push(paint(new THREE.TorusGeometry(1.5, 0.12, 8, 30).translate(0, 0, -4.25) as Geo, BONE));
  return join(p);
};
const rampGeo = () => join([paint(box(1.9, 0.14, 3.6, 0, 0, 1.8), 0x4a3d6c), ...[0, 1, 2, 3, 4].map((i) => paint(box(1.7, 0.06, 0.12, 0, 0.1, 0.5 + i * 0.7), VIOLET, 1.7))]);

/** Exhaust from the engine at the origin back along -z, a cone in a cone, gone to nothing by the tip. */
const flameGeo = () => {
  const make = (r: number, len: number, hex: number, k: number) => {
    const g = new THREE.CylinderGeometry(r * 0.1, r, 1, 16, 8, true).rotateX(-PI / 2).translate(0, 0, -0.5).toNonIndexed();
    const c = new THREE.Color(hex), a = g.getAttribute("position"), out = new Float32Array(a.count * 3);
    for (let i = 0; i < a.count; i++) c.clone().multiplyScalar(k * (1 + a.getZ(i)) ** 2).toArray(out, i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(out, 3));
    return g.scale(1, 1, len);
  };
  return mergeGeometries([make(1.05, 9, 0x7a2cff, 0.55), make(0.6, 6, 0xd9a8ff, 0.75)], false)!;
};

const STAND_HIP = 0.93;
const V = () => new THREE.Vector3();

/** Knee or elbow between `a` and `b`, bent toward `pole`. */
function joint(a: THREE.Vector3, b: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, out: THREE.Vector3) {
  out.copy(b).sub(a);
  const d = Math.min(l1 + l2 - 0.001, Math.max(0.05, out.length()));
  out.normalize();
  const k = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - k * k));
  const px = pole.x - out.x * pole.dot(out), py = pole.y - out.y * pole.dot(out), pz = pole.z - out.z * pole.dot(out);
  const n = Math.hypot(px, py, pz) || 1;
  out.set(a.x + out.x * k + (px / n) * h, a.y + out.y * k + (py / n) * h, a.z + out.z * k + (pz / n) * h);
}

export interface RaidFx {
  group: THREE.Group;
  /** Pose everything. `sprout` is where your seed blaster hovers and which way it points, or null. */
  update(dt: number, clock: number, b: Battle, o: { sprout: { at: V3; dir: V3 } | null; dim: number }): void;
  /** A skeleton became a flower bed. */
  flowers(at: V3, big: boolean): void;
  puff(at: V3, color: number, n: number, speed?: number, up?: number): void;
  say(at: V3, text: string, css: string, secs?: number): void;
  clear(): void;
  dispose(): void;
}

export function buildRaidFx(low: boolean): RaidFx {
  const group = new THREE.Group();
  group.name = "life-star-raid";
  group.visible = false;
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(x: T) => (trash.push(x), x);
  const uDim = { value: 1 };
  const mat = keep(new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FIGURE, uniforms: { uDim } }));
  const many = (g: Geo, n: number, name: string, m: THREE.Material = mat) => {
    const im = new THREE.InstancedMesh(keep(g), m, n);
    im.name = `raid-${name}`;
    im.count = 0;
    im.frustumCulled = false;
    im.userData.alwaysDraw = true;
    trash.push(im);
    group.add(im);
    return im;
  };
  const skull = many(skullGeo(), MAX_SK, "skulls");
  const pot = many(potGeo(), MAX_SK, "pots");
  const torso = many(torsoGeo(), MAX_SK, "ribs");
  const bone = many(boneGeo(), MAX_SK * 8, "bones");
  const foot = many(footGeo(), MAX_SK * 2, "feet");
  const gun = many(blasterGeo(), MAX_SK, "blasters");
  const lid = many(greenHatGeo(), MAX_SK, "hats");
  const capHat = many(capHatGeo(), 1, "captain-hat");
  const cape = many(capeGeo(), 1, "captain-cape");
  const bot = many(botGeo(), MAX_BOT, "green-hats");
  const botEyes = many(botEyesGeo(), MAX_BOT, "green-hat-eyes");
  const ship = many(shipGeo(), 4, "ships");
  const ramp = many(rampGeo(), 3, "ramps");
  const plainMat = (hex: number, o: THREE.MeshBasicMaterialParameters = {}) => keep(new THREE.MeshBasicMaterial({ color: hex, fog: false, ...o }));
  const bolt = many(new THREE.SphereGeometry(0.075, 8, 6).scale(1, 1, 8) as Geo, 90, "bolts", plainMat(0xe3b8ff));
  const boltHalo = many(new THREE.SphereGeometry(0.2, 8, 6).scale(1, 1, 4) as Geo, 90, "bolt-glow", plainMat(0x8a2fff, { transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
  const seed = many(new THREE.SphereGeometry(0.13, 8, 6).scale(1, 1, 2) as Geo, 60, "seeds", plainMat(0xb6ff8a));
  const flame = many(flameGeo(), 4, "flames", plainMat(0xffffff, { vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  const ROWS = low ? 7 : 11;
  const BEDS = 34;
  const stem = many(join([paint(rod(0.02, 0.028, 0.5, 0, 0.25, 0, 5), 0x4fae4f), paint(ball(0.12, 0.08, 0.2, 0, 1, 0.22, 0.5, 8, 5), 0x62c95a)]), ROWS * BEDS, "stems");
  const headG = (() => {
    const p: Geo[] = [];
    for (let i = 0; i < 6; i++) p.push(paint(ball(0.11, 0, 0, 0.13, 0.75, 0.32, 1.1, 8, 5).rotateY((i / 6) * PI * 2) as Geo, 0xffffff));
    p.push(paint(ball(0.08, 0, 0.03, 0, 1, 0.7, 1, 8, 6), 0xffd166, 1.4));
    return join(p);
  })();
  const head = many(headG, ROWS * BEDS, "flowers");
  // The one at your shoulder.
  const sprout = new THREE.Mesh(
    keep(join([
      paint(ball(0.16, 0, 0, 0, 1, 1, 1.35), 0x7cd35f),
      paint(new THREE.CylinderGeometry(0.09, 0.06, 0.22, 12, 1, true).rotateX(PI / 2).translate(0, 0, 0.27) as Geo, 0xffd166),
      paint(new THREE.TorusGeometry(0.09, 0.025, 6, 16).translate(0, 0, 0.38) as Geo, 0x7dff8a, 1.8),
      ...[-1, 1].map((s) => paint(ball(0.16, s * 0.2, 0.12, -0.05, 1, 0.16, 0.55).rotateZ(s * 0.3) as Geo, 0x3fae5a)),
    ])),
    mat,
  );
  sprout.name = "raid-sprout";
  sprout.visible = false;
  group.add(sprout);

  // ---- Sparks: one pool of points -----------------------------------------------------------
  const N = low ? 220 : 520;
  const pp = new Float32Array(N * 3), pc = new Float32Array(N * 3), pk = new Float32Array(N);
  const pv = new Float32Array(N * 3), pl = new Float32Array(N);
  const pg = keep(new THREE.BufferGeometry());
  pg.setAttribute("position", new THREE.BufferAttribute(pp, 3));
  pg.setAttribute("color", new THREE.BufferAttribute(pc, 3));
  pg.setAttribute("k", new THREE.BufferAttribute(pk, 1));
  const points = new THREE.Points(pg, keep(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `attribute vec3 color; attribute float k; varying vec3 vC; varying float vK; void main() { vC = color; vK = k; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = min(40.0, k * 150.0 / max(1.0, -mv.z)); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vC; varying float vK; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0 || vK <= 0.0) discard; gl_FragColor = vec4(vC * (1.35 - 0.5 * d), 0.92 * (1.0 - d * d * d)); ${TAIL} }`,
  })));
  points.name = "raid-sparks";
  points.frustumCulled = false;
  group.add(points);
  let pn = 0;
  const C = new THREE.Color();
  const puff: RaidFx["puff"] = (at, color, n, speed = 3, up = 2) => {
    C.set(color);
    for (let q = 0; q < (low ? Math.ceil(n / 2) : n); q++) {
      const i = pn++ % N;
      const a = Math.random() * PI * 2, e = Math.random() * 2 - 1, s = speed * (0.3 + Math.random() * 0.7);
      pp.set(at, i * 3);
      pv[i * 3] = Math.cos(a) * Math.sqrt(1 - e * e) * s;
      pv[i * 3 + 1] = e * s + up;
      pv[i * 3 + 2] = Math.sin(a) * Math.sqrt(1 - e * e) * s;
      C.toArray(pc, i * 3);
      pl[i] = 0.5 + Math.random() * 0.8;
    }
  };

  // ---- What they say ---------------------------------------------------------------------------
  const bubbles = [0, 1, 2].map(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 150;
    const tex = keep(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    const m = keep(new THREE.SpriteMaterial({ map: tex, depthTest: false, fog: false }));
    const s = new THREE.Sprite(m);
    s.scale.set(5.1, 1.2, 1);
    s.renderOrder = 20;
    s.visible = false;
    group.add(s);
    return { canvas, tex, s, until: 0, y: 0 };
  });
  let now = 0;
  const say: RaidFx["say"] = (at, text, css, secs = 2.6) => {
    const b = bubbles.reduce((p, q) => (q.until < p.until ? q : p));
    const g = b.canvas.getContext("2d")!;
    g.clearRect(0, 0, 640, 150);
    let size = 38;
    g.font = `700 ${size}px system-ui, sans-serif`;
    while (size > 16 && g.measureText(text).width > 580) g.font = `700 ${--size}px system-ui, sans-serif`;
    const w = Math.min(630, g.measureText(text).width + 52);
    g.fillStyle = "rgba(12,10,26,0.88)";
    g.strokeStyle = css;
    g.lineWidth = 4;
    g.beginPath();
    g.roundRect(320 - w / 2, 16, w, 84, 26);
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(304, 100);
    g.lineTo(320, 128);
    g.lineTo(336, 100);
    g.fill();
    g.fillStyle = "#ffffff";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, 320, 60);
    b.tex.needsUpdate = true;
    b.s.position.set(...at);
    b.y = at[1];
    b.until = now + secs;
    b.s.visible = true;
  };

  // ---- Flower beds ------------------------------------------------------------------------------
  const rand = rng(909);
  type Bed = { x: number; z: number; t: number; big: boolean; hue: number };
  const beds: Bed[] = [];
  const PETAL = [0xff8ad8, 0xffd166, 0x9fe8ff, 0xff9a6b, 0xc9a2ff, 0xffffff];
  const petal = PETAL.map((h) => new THREE.Color(h));
  const jitter = Array.from({ length: ROWS * BEDS }, () => [rand(), rand(), rand(), rand()]);

  // ---- Posing -----------------------------------------------------------------------------------
  const M = new THREE.Matrix4(), R = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E = new THREE.Euler();
  const S = V(), P = V(), D = V(), UP = new THREE.Vector3(0, 1, 0), FWD = new THREE.Vector3(0, 0, 1);
  const hip = [V(), V()], knee = V(), ankle = V(), shoulder = V(), hand = V(), elbow = V(), pole = V();
  const n = { sk: 0, bone: 0, foot: 0, pot: 0, lid: 0, cap: 0 };
  const hash = (a: number) => {
    const x = Math.sin(a * 91.7) * 43758.5;
    return x - Math.floor(x);
  };
  /**
   * Place a part: `p`, `q` in the skeleton's own frame, `k` how far it has
   * fallen to bits (0 whole, 1 on the floor in a heap).
   */
  const part = (im: THREE.InstancedMesh, i: number, seedN: number, k: number, sy = 1) => {
    if (k > 0) {
      const a = hash(seedN) * PI * 2, r = 0.25 + hash(seedN + 5) * 0.6;
      D.set(Math.cos(a) * r, 0.09, Math.sin(a) * r);
      P.lerp(D, k);
      P.y += Math.sin(k * PI) * 0.35;
      Q2.setFromEuler(E.set(hash(seedN + 1) * 6, a, PI / 2));
      Q.slerp(Q2, k);
    }
    M.compose(P, Q, S.set(1, sy, 1));
    M.premultiply(R);
    im.setMatrixAt(i, M);
  };
  const limb = (a: THREE.Vector3, b: THREE.Vector3, seedN: number, k: number) => {
    D.copy(b).sub(a);
    const l = D.length() || 0.01;
    Q.setFromUnitVectors(UP, D.divideScalar(l));
    P.copy(a);
    part(bone, n.bone++, seedN, k, l);
  };
  const poseSkeleton = (s: Skeleton, t: number) => {
    const whole = s.mode !== "pile" ? 0 : s.t < 0.35 ? s.t / 0.35 : s.t > 2 ? Math.max(0, 1 - (s.t - 2) / 0.6) : 1;
    const k = whole * whole * (3 - 2 * whole);
    const pop = s.mode === "arrive" ? Math.min(1, s.t * 2.5) : 1;
    const moving = s.mode === "walk" || s.mode === "leave";
    const cheer = s.mode === "cheer";
    const c = s.stride * 2.7;
    const id = s.id * 13;
    const sway = cheer ? Math.sin(t * 7 + s.id) : 0;
    R.compose(P.set(s.x, DECK, s.z), Q.setFromAxisAngle(UP, s.yaw + sway * 0.4), S.setScalar(s.scale * (0.2 + 0.8 * pop)));
    const bob = moving ? Math.abs(Math.sin(c)) * 0.06 : cheer ? Math.abs(Math.sin(t * 7 + s.id)) * 0.2 : Math.sin(t * 2.2 + s.id) * 0.012;
    const lean = (moving ? 0.16 : 0) - s.kick * 0.22 - s.hurt * 0.4;
    const hy = STAND_HIP + bob - (moving ? 0.05 : 0.02);
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1;
      const a = c + (i ? PI : 0);
      hip[i].set(side * 0.1, hy, 0);
      ankle.set(side * 0.13, moving ? Math.max(0, Math.sin(a)) * 0.24 + 0.06 : 0.06 + (cheer ? bob : 0), moving ? Math.cos(a) * 0.36 : side * 0.06);
      joint(hip[i], ankle, 0.47, 0.45, pole.set(0, 0, 1), knee);
      limb(hip[i], knee, id + i, k);
      limb(knee, ankle, id + 2 + i, k);
      P.copy(ankle).setY(ankle.y - 0.05);
      Q.setFromAxisAngle(pole.set(1, 0, 0), moving ? Math.max(0, Math.sin(a)) * 0.5 : 0);
      part(foot, n.foot++, id + 20 + i, k);
    }
    P.set(0, hy, 0);
    Q.setFromEuler(E.set(lean, 0, moving ? Math.sin(c) * 0.06 : sway * 0.12));
    part(torso, n.sk, id + 6, k);
    const top = 0.6;
    const sx = Math.sin(lean), cx = Math.cos(lean);
    const aim = s.mode === "aim";
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1;
      shoulder.set(side * 0.23, hy + top * cx, top * sx);
      if (cheer) hand.set(side * (0.4 + 0.1 * sway), hy + 1.25 + Math.sin(t * 9 + i * 2 + s.id) * 0.12, 0.1);
      else if (s.hat) hand.set(side * 0.3, hy + 0.1, 0.12);
      else if (aim) hand.set(side > 0 ? 0.12 : 0.04, hy + 0.46 + s.kick * 0.16, side > 0 ? 0.36 - s.kick * 0.12 : 0.52 - s.kick * 0.12);
      else hand.set(side > 0 ? 0.2 : 0.02, hy + 0.2 + Math.sin(c * 2) * 0.03, side > 0 ? 0.26 : 0.4);
      joint(shoulder, hand, 0.31, 0.31, pole.set(side * 0.7, -0.8, -0.2), elbow);
      limb(shoulder, elbow, id + 8 + i, k);
      limb(elbow, hand, id + 10 + i, k);
      if (i === 1 && !s.hat) {
        P.copy(hand);
        // Held properly, pointed roughly: nobody has told him about the sights.
        Q.setFromEuler(cheer ? E.set(-1.4, 0, 0) : aim ? E.set(-s.kick * 0.5 + Math.sin(t * 3 + s.id) * 0.05, Math.sin(t * 2.3 + s.id) * 0.09, 0) : E.set(0.35, -0.5, 0));
        part(gun, n.sk, id + 12, k);
      } else if (i === 1) {
        P.set(0, -50, 0);
        part(gun, n.sk, id + 12, 0);
      }
    }
    P.set(0, hy + (top + 0.12) * cx, (top + 0.12) * sx + 0.02);
    Q.setFromEuler(E.set(lean * 0.3 + (cheer ? -0.25 : 0), Math.sin(t * 1.7 + s.id) * 0.16, Math.sin(t * 2.1 + s.id * 2) * 0.09));
    part(skull, n.sk, id + 13, k);
    if (s.hat) lid.setMatrixAt(n.lid++, M.multiply(R.makeScale(0.62, 0.62, 0.62).setPosition(0, 0.36, 0)));
    else if (s.kind === "pot") pot.setMatrixAt(n.pot++, M);
    else if (s.kind === "captain") capHat.setMatrixAt(0, M);
    if (s.kind === "captain") {
      n.cap = 1;
      torso.getMatrixAt(n.sk, M);
      cape.setMatrixAt(0, M);
    }
    n.sk++;
  };
  const show = (im: THREE.InstancedMesh, count: number) => {
    im.count = count;
    im.instanceMatrix.needsUpdate = true;
  };

  const last = [V(), V(), V(), V()];
  const face = [V(), V(), V(), V()].map((v) => v.set(0, 0, 1));
  const landed = [false, false, false];
  /** 0 parked, 1 gone: how far along the way home the ships are. */
  const poseShips = (b: Battle, dt: number) => {
    const st = b.state();
    let count = 0, ramps = 0;
    // They stay a while after the end (some of them live here now), then go.
    const home = st.phase === "over" && st.how !== "lost" && st.how !== "soup" ? st.endT - 9 : st.phase === "over" ? st.endT - 27 : -1;
    for (let i = 0; i < 4; i++) {
      const t0 = i === 2 ? st.captainT : st.t;
      const s = i === 3 ? (b.twist === "bonk" ? { p: bonkAt(st.t), down: 0 } : null) : shipAt(i, t0);
      if (!s?.p) continue;
      const berth = BERTHS[Math.min(2, i)];
      const size = i === 2 ? berth.scale : 1;
      P.set(...s.p);
      if (home > 0 && i < 3) {
        // Up, back out of the mouth, and away.
        const h = Math.min(1, home / 1.4), g = Math.max(0, home - 1.2);
        P.y += (4 - P.y) * h * h * (3 - 2 * h);
        P.x *= 1 - h * 0.4;
        P.z -= g * g * 16;
        if (P.z < -900) continue;
      }
      D.copy(P).sub(last[i]);
      const going = D.length() / Math.max(dt, 1e-3);
      if (D.lengthSq() > 0.0004 && D.lengthSq() < 4000 && home <= 0 && s.p[2] < -141 && s.down === 0) face[i].lerp(D.normalize(), Math.min(1, dt * 7)).normalize();
      else if (home <= 0) face[i].lerp(FWD, Math.min(1, dt * 4)).normalize();
      last[i].copy(P);
      Q.setFromRotationMatrix(M.lookAt(face[i], D.set(0, 0, 0), UP));
      // A lazy spiral, the way a thrown one goes.
      Q.multiply(Q2.setFromAxisAngle(FWD, s.down > 0 || P.z > -150 ? 0 : Math.sin(t0 * 1.3 + i) * 0.5));
      if (i === 3 && st.t > 11) Q.multiply(Q2.setFromAxisAngle(pole.set(0.4, 0.3, 1).normalize(), (st.t - 11) * 9));
      if (s.down > 0 && s.down < 1) P.y += Math.sin(s.down * PI) * 0.3 * (1 - s.down);
      ship.setMatrixAt(count, M.compose(P, Q, S.setScalar(size)));
      const burn = s.down > 0 && home <= 0 ? 0.001 : Math.min(1.6, 0.35 + going / 60) * (0.85 + Math.random() * 0.3);
      flame.setMatrixAt(count, M.compose(D.set(0, 0, -4.7 * size).applyQuaternion(Q).add(P), Q, S.set(size, size, size * burn)));
      count++;
      if (i < 3 && s.down >= 1 && !landed[i]) {
        landed[i] = true;
        for (let q = 0; q < 8; q++) puff([P.x + Math.cos(q) * 3, DECK + 0.3, P.z + Math.sin(q) * 3], 0x9fb4d8, 5, 5, 0.6);
      }
      if (i < 3 && s.down > 0 && home <= 0) {
        // The jaw drops.
        Q.setFromAxisAngle(pole.set(1, 0, 0), -0.9 + s.down * 1.36);
        ramp.setMatrixAt(ramps++, M.compose(P.set(berth.x, SHIP_Y - 1.0 * size + (size - 1) * 2.4, berth.z + 3.6 * size), Q, S.setScalar(size)));
      }
    }
    show(ship, count);
    show(flame, count);
    show(ramp, ramps);
  };

  const poseBots = (b: Battle, t: number) => {
    let eyes = 0, i = 0;
    b.bots.forEach((q, id) => {
      if (q.wait > 0) return;
      const door = SEALED[id % 2];
      const run = Math.hypot(q.to[0] - q.x, q.to[1] - q.z) > 0.6;
      const win = b.state().phase === "over" && b.state().how !== "lost" || b.state().dancing;
      const hop = q.nap ? 0 : run ? Math.abs(Math.sin(q.hop)) * 0.28 : win ? Math.abs(Math.sin(t * 7 + id)) * 0.45 : Math.sin(t * 2 + id) * 0.02;
      E.set(q.nap ? 0 : run ? 0.16 : -q.kick * 0.18, q.yaw + (win && !q.nap ? Math.sin(t * 3.5 + id) * 0.8 : 0), q.nap ? 1.25 * (door.side > 0 ? 1 : -1) : run ? Math.sin(q.hop) * 0.12 : 0, "YXZ");
      Q.setFromEuler(E);
      M.compose(P.set(q.x, DECK + hop + (q.nap ? 0.42 + Math.sin(t * 1.6 + id) * 0.02 : 0), q.z), Q, S.setScalar(1));
      bot.setMatrixAt(i++, M);
      // Eyes shut when asleep, and now and then for a blink.
      if (!q.nap && Math.sin(t * 0.9 + id * 2.1) < 0.985) botEyes.setMatrixAt(eyes++, M);
      if (q.nap && Math.random() < 0.02) puff([q.x, DECK + 1.1, q.z], 0x9fd8ff, 1, 0.3, 1.1);
    });
    show(bot, i);
    show(botEyes, eyes);
  };
  const poseShots = (im: THREE.InstancedMesh, list: Battle["bolts"], halo?: THREE.InstancedMesh) => {
    let i = 0;
    for (const s of list) {
      if (i >= im.instanceMatrix.count) break;
      Q.setFromUnitVectors(FWD, D.set(...s.v).normalize());
      M.compose(P.set(...s.p), Q, S.setScalar(1));
      im.setMatrixAt(i, M);
      halo?.setMatrixAt(i, M);
      i++;
    }
    show(im, i);
    if (halo) show(halo, i);
  };
  const poseBeds = (dt: number) => {
    let i = 0;
    for (const b of beds) {
      b.t += dt;
      for (let q = 0; q < ROWS; q++) {
        const j = jitter[i];
        const u = Math.max(0, Math.min(1, (b.t - j[0] * 0.5) / 0.55));
        // Up with a bounce.
        const k = u === 0 ? 0.001 : 1 + Math.pow(1 - u, 2) * Math.sin(u * 13) * 0.7 - Math.pow(1 - u, 3);
        const a = (q / ROWS) * PI * 2 + j[1], r = (q === 0 ? 0 : 0.25 + j[2] * 0.6) * (b.big ? 2.4 : 1);
        const h = (0.7 + j[3] * 0.8) * (b.big ? 1.7 : 1) * k;
        Q.setFromEuler(E.set((j[1] - 0.5) * 0.3, a, (j[2] - 0.5) * 0.3 + Math.sin(now * 1.4 + i) * 0.04));
        M.compose(P.set(b.x + Math.cos(a) * r, DECK, b.z + Math.sin(a) * r), Q, S.setScalar(h));
        stem.setMatrixAt(i, M);
        D.set(0, 0.5, 0).applyMatrix4(M);
        Q.multiply(Q2.setFromAxisAngle(pole.set(1, 0, 0), 0.55));
        head.setMatrixAt(i, M.compose(D, Q, S.setScalar(h * 1.15)));
        head.setColorAt(i, petal[Math.floor(j[0] * 3 + b.hue) % petal.length]);
        i++;
      }
    }
    show(stem, i);
    show(head, i);
    if (head.instanceColor) head.instanceColor.needsUpdate = true;
  };

  return {
    group,
    puff,
    say,
    flowers(at, big) {
      beds.push({ x: at[0], z: at[2], t: 0, big, hue: Math.floor(Math.random() * 6) });
      if (beds.length > BEDS) beds.shift();
      puff([at[0], DECK + 1, at[2]], 0xffd1f0, big ? 40 : 14, big ? 6 : 3.4, 2.5);
      puff([at[0], DECK + 1, at[2]], 0x9dff7a, big ? 30 : 10, big ? 5 : 2.6, 2);
    },
    update(dt, clock, b, o) {
      now = clock;
      uDim.value = o.dim;
      n.sk = n.bone = n.foot = n.pot = n.lid = n.cap = 0;
      for (const s of b.list) if (n.sk < MAX_SK) poseSkeleton(s, clock);
      show(skull, n.sk);
      show(torso, n.sk);
      show(gun, n.sk);
      show(bone, n.bone);
      show(foot, n.foot);
      show(pot, n.pot);
      show(lid, n.lid);
      show(capHat, n.cap);
      show(cape, n.cap);
      poseShips(b, dt);
      poseBots(b, clock);
      poseShots(bolt, b.bolts, boltHalo);
      poseShots(seed, b.seeds);
      poseBeds(dt);
      sprout.visible = !!o.sprout;
      if (o.sprout) {
        sprout.position.set(...o.sprout.at);
        sprout.quaternion.setFromUnitVectors(FWD, D.set(...o.sprout.dir).normalize());
      }
      for (let i = 0; i < N; i++) {
        if (pl[i] <= 0) {
          pk[i] = 0;
          continue;
        }
        pl[i] -= dt;
        pv[i * 3 + 1] -= 4 * dt;
        for (let a = 0; a < 3; a++) pp[i * 3 + a] += pv[i * 3 + a] * dt;
        pk[i] = Math.max(0, Math.min(1, pl[i] * 2));
      }
      for (const a of ["position", "color", "k"]) pg.getAttribute(a).needsUpdate = true;
      for (const q of bubbles) {
        if (!q.s.visible) continue;
        q.y += dt * 0.25;
        q.s.position.y = q.y;
        if (clock > q.until) q.s.visible = false;
      }
    },
    clear() {
      beds.length = 0;
      landed.fill(false);
      pl.fill(0);
      face.forEach((f) => f.set(0, 0, 1));
      bubbles.forEach((q) => ((q.s.visible = false), (q.until = 0)));
    },
    dispose() {
      trash.forEach((x) => x.dispose());
      group.removeFromParent();
    },
  };
}
