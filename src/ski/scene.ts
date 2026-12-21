/**
 * Snowline: the mountain, drawn. One terrain mesh whose columns crowd in on
 * the piste (so the groomers get the detail and the cliffs do not), one
 * instanced forest, the course furniture, the lift, the lodge and the crowd.
 *
 * Budget: no real lights besides the sky's two. Lamps are emissive globes
 * with additive halos. Static props are merged one mesh per material.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  BASE_Z, FINISH_Z, GATES, KICKERS, LIFT_LINE, LIFT_SPEED, MOGULS, PARK_FINISH_Z, PARK_START_Z, SLALOM_FINISH_Z, SPLITS,
  X_HALF, Z_MAX, Z_MIN, centerX, halfWidth, heightAt, kickerAt, liftAt, liftLength, offPiste, trees as placeTrees, type LiftPoint, type Tree,
} from "./layout";

export interface Mountain {
  group: THREE.Group;
  terrainMat: THREE.MeshStandardMaterial;
  treeHit(x: number, z: number, r: number): Tree | null;
  /** Writes onto the finish board. */
  board(lines: string[], accent?: string): void;
  setNextGate(i: number): void;
  setLamps(on: number): void;
  setSnowTint(c: string): void;
  update(t: number, dt: number, cheer: number): void;
  chairAt(s: number, out: LiftPoint): LiftPoint;
  riderChair: THREE.Mesh;
  dispose(): void;
}

interface Opts { phone: boolean; shadows: boolean }

/** A merge helper: every part gets a colour attribute so one material draws them all. */
function paint(g: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(color);
  const n = ng.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  ng.setAttribute("color", new THREE.BufferAttribute(col, 3));
  if (ng.attributes.uv) ng.deleteAttribute("uv");
  return ng;
}
function at(g: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0): THREE.BufferGeometry {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz));
  m.setPosition(x, y, z);
  g.applyMatrix4(m);
  return g;
}

export function buildMountain(opts: Opts): Mountain {
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(d: T) => { disposables.push(d); return d; };

  // ---- Terrain -------------------------------------------------------------
  const DZ = opts.phone ? 2.2 : 1.5;
  const NC = opts.phone ? 96 : 150;
  const rows = Math.ceil((Z_MAX - Z_MIN) / DZ) + 1;
  const pos = new Float32Array(rows * NC * 3);
  const col = new Float32Array(rows * NC * 3);
  const piste = new Float32Array(rows * NC);
  const snow = new THREE.Color("#f6f9ff");
  const groomed = new THREE.Color("#eef4ff");
  const rock = new THREE.Color("#6d6f78");
  const shade = new THREE.Color("#dde6f4");
  const kickerBlue = new THREE.Color("#c4d6f2");
  const tmp = new THREE.Color();
  for (let r = 0; r < rows; r++) {
    const z = Z_MIN + r * DZ;
    const c = centerX(z);
    for (let k = 0; k < NC; k++) {
      const u = (k / (NC - 1)) * 2 - 1;
      const x = c + Math.sign(u) * X_HALF * Math.pow(Math.abs(u), 1.8);
      const y = heightAt(x, z);
      const i = r * NC + k;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      const out = offPiste(x, z);
      const p = 1 - Math.min(1, out / 3);
      piste[i] = p;
      // Steep ground shows rock; estimate the slope from neighbours.
      const gx = (heightAt(x + 1.5, z) - heightAt(x - 1.5, z)) / 3;
      const gz = (heightAt(x, z + 1.5) - heightAt(x, z - 1.5)) / 3;
      const steep = Math.hypot(gx, gz);
      const rocky = Math.min(1, Math.max(0, (steep - 0.95) * 2.2)) * Math.min(1, out / 25);
      tmp.copy(snow).lerp(shade, Math.min(1, out / 160) * 0.5).lerp(groomed, p).lerp(rock, rocky);
      // Park features are shaped and salted snow: a touch bluer so they read.
      const kick = kickerAt(z, x - c);
      if (kick > 0.05) tmp.lerp(kickerBlue, Math.min(0.7, 0.25 + kick * 0.15));
      col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
    }
  }
  const idx = new Uint32Array((rows - 1) * (NC - 1) * 6);
  let w = 0;
  for (let r = 0; r < rows - 1; r++) {
    for (let k = 0; k < NC - 1; k++) {
      const a = r * NC + k, b = a + 1, c2 = a + NC, d = c2 + 1;
      idx[w++] = a; idx[w++] = c2; idx[w++] = b;
      idx[w++] = b; idx[w++] = c2; idx[w++] = d;
    }
  }
  const tg = keep(new THREE.BufferGeometry());
  tg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  tg.setAttribute("color", new THREE.BufferAttribute(col, 3));
  tg.setAttribute("aPiste", new THREE.BufferAttribute(piste, 1));
  tg.setIndex(new THREE.BufferAttribute(idx, 1));
  tg.computeVertexNormals();
  tg.computeBoundingSphere();

  // Groomed corduroy down the fall line and a glitter that only shows at a
  // glancing angle to the sun, both in world space so they never swim.
  const snowTint = { value: new THREE.Color("#ffffff") };
  const terrainMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 }));
  terrainMat.onBeforeCompile = (sh) => {
    sh.uniforms.uSnowTint = snowTint;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aPiste;\nvarying float vPiste;\nvarying vec3 vWorld;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPiste = aPiste;\nvWorld = (modelMatrix * vec4(position, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uSnowTint;\nvarying float vPiste;\nvarying vec3 vWorld;\nfloat skiHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        diffuseColor.rgb *= uSnowTint;
        float fw = fwidth(vWorld.x) * 2.2;
        float cord = 0.5 + 0.5 * sin(vWorld.x * 10.5);
        cord = mix(cord, 0.5, clamp(fw, 0.0, 1.0));
        diffuseColor.rgb *= 1.0 - vPiste * 0.055 * cord;
        float n2 = skiHash(floor(vWorld * 1.7));
        diffuseColor.rgb *= 0.975 + 0.05 * n2;`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        vec3 cell = floor(vWorld * 15.0);
        float sp = skiHash(cell);
        vec3 vdir = normalize(cameraPosition - vWorld);
        float glance = pow(1.0 - abs(dot(vdir, vec3(0.0, 1.0, 0.0))), 2.0);
        float dist = length(cameraPosition - vWorld);
        totalEmissiveRadiance += vec3(0.85, 0.92, 1.0) * step(0.9965, sp) * (0.6 + glance) * clamp(1.0 - dist / 60.0, 0.0, 1.0) * clamp((dist - 3.0) / 6.0, 0.0, 1.0) * 1.6;`,
      );
  };
  const terrain = new THREE.Mesh(tg, terrainMat);
  terrain.receiveShadow = opts.shadows;
  group.add(terrain);

  // ---- The forest -------------------------------------------------------------
  const forest = placeTrees(opts.phone ? 0.55 : 1);
  const pineParts = [
    paint(at(new THREE.CylinderGeometry(0.22, 0.3, 2.2, 6), 0, 1.1, 0), "#4a3426"),
    paint(at(new THREE.ConeGeometry(2.6, 4.2, 8), 0, 3.6, 0), "#1f4b35"),
    paint(at(new THREE.ConeGeometry(2.0, 3.4, 8), 0, 5.6, 0), "#24573d"),
    paint(at(new THREE.ConeGeometry(1.3, 2.8, 8), 0, 7.4, 0), "#2a6245"),
    // Snow lying on the boughs.
    paint(at(new THREE.ConeGeometry(2.0, 1.1, 8), 0, 4.75, 0), "#f2f6fc"),
    paint(at(new THREE.ConeGeometry(1.5, 0.95, 8), 0, 6.55, 0), "#f4f8fd"),
    paint(at(new THREE.ConeGeometry(0.75, 1.0, 8), 0, 8.45, 0), "#f7faff"),
  ];
  const pineGeo = keep(mergeGeometries(pineParts)!);
  pineParts.forEach((g) => g.dispose());
  const pineMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }));
  const pines = new THREE.InstancedMesh(pineGeo, pineMat, forest.length);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const sc = new THREE.Vector3();
  const v3 = new THREE.Vector3();
  forest.forEach((t, i) => {
    e.set(0, (t.x * 13.1 + t.z * 7.7) % (Math.PI * 2), 0);
    q.setFromEuler(e);
    sc.set(t.s, t.s * (0.9 + ((t.x * 3.3) % 0.3)), t.s);
    v3.set(t.x, heightAt(t.x, t.z) - 0.3, t.z);
    m4.compose(v3, q, sc);
    pines.setMatrixAt(i, m4);
  });
  pines.castShadow = opts.shadows && !opts.phone;
  pines.receiveShadow = false;
  pines.computeBoundingSphere();
  group.add(pines);

  // A coarse grid for collisions.
  const CELL = 16;
  const grid = new Map<number, Tree[]>();
  const key = (cx: number, cz: number) => cx * 100003 + cz;
  for (const t of forest) {
    const k = key(Math.floor(t.x / CELL), Math.floor(t.z / CELL));
    const list = grid.get(k);
    if (list) list.push(t); else grid.set(k, [t]);
  }
  const treeHit = (x: number, z: number, r: number): Tree | null => {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const list = grid.get(key(cx + a, cz + b));
      if (!list) continue;
      for (const t of list) {
        const rr = r + 0.45 * t.s;
        if ((t.x - x) ** 2 + (t.z - z) ** 2 < rr * rr) return t;
      }
    }
    return null;
  };

  // ---- Far mountains ------------------------------------------------------------
  {
    const parts: THREE.BufferGeometry[] = [];
    const rockC = new THREE.Color("#7f8ca3"), rockD = new THREE.Color("#6a7790"), snowC = new THREE.Color("#f2f6fc");
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + Math.sin(i * 7.3) * 0.08;
      const R = 2000 + 700 * ((i * 0.618) % 1);
      const H = 520 + 760 * ((i * 0.37 + 0.2) % 1);
      const B = H * (1.25 + 0.45 * ((i * 0.71) % 1));
      const cx = Math.sin(a) * R, cz = 800 + Math.cos(a) * R;
      const g = new THREE.ConeGeometry(B, H, 11, 5).toNonIndexed();
      const p = g.attributes.position;
      const colors = new Float32Array(p.count * 3);
      for (let v = 0; v < p.count; v++) {
        const x = p.getX(v), y = p.getY(v), z = p.getZ(v);
        const t = (y + H / 2) / H; // 0 at the foot, 1 at the peak
        // Ridges: push each ring in and out by angle, more near the middle.
        const ang = Math.atan2(z, x);
        const k = 1 + (Math.sin(ang * 3 + i) * 0.14 + Math.sin(ang * 7 + i * 2.3) * 0.08) * Math.sin(Math.PI * Math.min(1, t * 1.1));
        p.setXYZ(v, x * k, y, z * k);
        const snowLine = 0.5 + 0.12 * Math.sin(ang * 5 + i);
        const c = t > snowLine ? snowC : (Math.floor(ang * 3) % 2 ? rockC : rockD);
        colors[v * 3] = c.r; colors[v * 3 + 1] = c.g; colors[v * 3 + 2] = c.b;
      }
      g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      g.deleteAttribute("uv");
      g.computeVertexNormals();
      parts.push(at(g, cx, H / 2 - 140, cz, a));
    }
    const g = keep(mergeGeometries(parts)!);
    parts.forEach((p) => p.dispose());
    const far = new THREE.Mesh(g, keep(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 })));
    group.add(far);
  }

  // ---- Course furniture: gates, arches, kickers' dye lines, netting, huts ------
  const flatMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
  const parts: THREE.BufferGeometry[] = [];
  const glowParts: THREE.BufferGeometry[] = [];
  const ground = (x: number, z: number) => heightAt(x, z);

  // Gate panels are their own instanced meshes so the next one can glow.
  const gateCount = GATES.length;
  const poleGeo = keep(paint(new THREE.CylinderGeometry(0.035, 0.035, 1.9, 6).translate(0, 0.95, 0), "#ffffff"));
  const panelGeo = keep(new THREE.PlaneGeometry(1.2, 0.85).translate(0, 1.35, 0));
  const panelMat = keep(new THREE.MeshStandardMaterial({ vertexColors: false, side: THREE.DoubleSide, roughness: 0.5, emissive: "#000000" }));
  const poles = new THREE.InstancedMesh(poleGeo, keep(new THREE.MeshStandardMaterial({ vertexColors: true })), gateCount * 4);
  const panels = new THREE.InstancedMesh(panelGeo, panelMat, gateCount * 2);
  const red = new THREE.Color("#e8213b"), blue = new THREE.Color("#1f5fe0"), hot = new THREE.Color("#fff3a0");
  GATES.forEach((g, i) => {
    for (const s of [-1, 1]) {
      const px = g.x + s * g.half;
      for (const off of [-0.6, 0.6]) {
        m4.makeTranslation(px + off, ground(px + off, g.z), g.z);
        poles.setMatrixAt(i * 4 + (s > 0 ? 2 : 0) + (off > 0 ? 1 : 0), m4);
      }
      m4.makeTranslation(px, ground(px, g.z), g.z);
      panels.setMatrixAt(i * 2 + (s > 0 ? 1 : 0), m4);
      panels.setColorAt(i * 2 + (s > 0 ? 1 : 0), g.color === "red" ? red : blue);
    }
  });
  poles.computeBoundingSphere();
  panels.computeBoundingSphere();
  poles.castShadow = opts.shadows;
  group.add(poles, panels);
  let nextGate = -1;
  const setNextGate = (i: number) => {
    if (i === nextGate) return;
    if (nextGate >= 0 && nextGate < gateCount) {
      const c = GATES[nextGate].color === "red" ? red : blue;
      panels.setColorAt(nextGate * 2, c); panels.setColorAt(nextGate * 2 + 1, c);
    }
    nextGate = i;
    if (i >= 0 && i < gateCount) { panels.setColorAt(i * 2, hot); panels.setColorAt(i * 2 + 1, hot); }
    if (panels.instanceColor) panels.instanceColor.needsUpdate = true;
  };

  // Arches: two posts and a beam, across the piste.
  const arch = (z: number, color: string, beamColor: string) => {
    const c = centerX(z), hw = halfWidth(z) + 2;
    for (const s of [-1, 1]) {
      const x = c + s * hw;
      parts.push(paint(at(new THREE.BoxGeometry(0.7, 6, 0.7), x, ground(x, z) + 3, z), color));
    }
    const y = Math.max(ground(c - hw, z), ground(c + hw, z)) + 6;
    parts.push(paint(at(new THREE.BoxGeometry(hw * 2 + 0.7, 1.3, 0.5), c, y, z), beamColor));
  };
  for (const z of SPLITS) arch(z, "#1d2b4f", "#2c6bff");
  arch(SLALOM_FINISH_Z, "#1d2b4f", "#e8213b");
  arch(PARK_START_Z + 8, "#2a1d4f", "#9b4dff");
  arch(PARK_FINISH_Z, "#2a1d4f", "#9b4dff");

  // Kicker dye lines and side flags.
  for (const k of KICKERS) {
    const x = centerX(k.z) + k.dx;
    const y = ground(x, k.z);
    parts.push(paint(at(new THREE.BoxGeometry(k.half * 2, 0.03, 0.14), x, y + 0.015, k.z - 0.08, -Math.atan(centerXSlope(k.z))), "#3d64c9"));
    for (const s of [-1, 1]) {
      const fx = x + s * (k.half + 1.2);
      const fy = ground(fx, k.z - 1);
      parts.push(paint(at(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 5), fx, fy + 1.3, k.z - 1), "#ffffff"));
      parts.push(paint(at(new THREE.BoxGeometry(0.03, 0.7, 1.0), fx, fy + 2.2, k.z - 0.6), "#9b4dff"));
    }
  }
  // Orange B-netting down the Wall, both edges.
  for (let z = 540; z <= 880; z += 6) {
    for (const s of [-1, 1]) {
      const x = centerX(z) + s * (halfWidth(z) + 3);
      parts.push(paint(at(new THREE.CylinderGeometry(0.05, 0.05, 1.8, 4), x, ground(x, z) + 0.9, z), "#333a46"));
      const x2 = centerX(z + 6) + s * (halfWidth(z + 6) + 3);
      const y1 = ground(x, z), y2 = ground(x2, z + 6);
      const len = Math.hypot(x2 - x, y2 - y1, 6);
      const net = new THREE.BoxGeometry(0.03, 1.1, len);
      const ry = Math.atan2(x2 - x, 6);
      const rx = -Math.atan2(y2 - y1, Math.hypot(x2 - x, 6));
      parts.push(paint(at(net, (x + x2) / 2, (y1 + y2) / 2 + 1.0, z + 3, ry, rx), "#ff6a1a"));
    }
  }
  // Mogul field marker flags.
  for (const z of [MOGULS.z0, MOGULS.z1]) {
    const x = centerX(z) + MOGULS.dx0 - 2;
    parts.push(paint(at(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 5), x, ground(x, z) + 1.1, z), "#ffffff"));
    parts.push(paint(at(new THREE.BoxGeometry(0.03, 0.6, 0.9), x, ground(x, z) + 1.9, z + 0.45), "#111111"));
  }

  // Chalets: a box, a pitched roof with snow on it, warm windows.
  const chalet = (x: number, z: number, wdt: number, dep: number, hgt: number, ry: number) => {
    const y = ground(x, z) - 0.4;
    parts.push(paint(at(new THREE.BoxGeometry(wdt, hgt, dep), x, y + hgt / 2, z, ry), "#6b4a33"));
    // A pitched roof: a triangle pushed out along the depth, eaves overhanging.
    const tri = new THREE.Shape();
    tri.moveTo(-wdt * 0.62, 0); tri.lineTo(wdt * 0.62, 0); tri.lineTo(0, wdt * 0.42); tri.closePath();
    const roof = new THREE.ExtrudeGeometry(tri, { depth: dep + 1.2, bevelEnabled: false });
    roof.translate(0, 0, -(dep + 1.2) / 2);
    parts.push(paint(at(roof, x, y + hgt, z, ry), "#f4f7fc"));
    const wx = new THREE.Vector3(Math.cos(ry), 0, -Math.sin(ry));
    const wz = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry));
    for (let i = -1; i <= 1; i++) {
      const p = new THREE.Vector3(x, y + hgt * 0.55, z).addScaledVector(wx, i * wdt * 0.28).addScaledVector(wz, dep / 2 + 0.03);
      glowParts.push(paint(at(new THREE.PlaneGeometry(wdt * 0.16, hgt * 0.3), p.x, p.y, p.z, ry), "#ffc977"));
    }
  };
  // The start hut, the lodge, a couple of cabins.
  chalet(centerX(-34) + 8, -40, 9, 7, 4, 0.1);
  chalet(centerX(1640) - 42, 1650, 30, 16, 8, Math.PI);
  chalet(centerX(1640) + 6, 1672, 14, 10, 6, Math.PI + 0.2);
  chalet(centerX(1600) - 85, 1620, 10, 8, 5, Math.PI * 0.9);
  chalet(centerX(1060) - halfWidth(1060) - 26, 1060, 12, 9, 5, -Math.PI / 2);

  // The start: a wand gate between two posts.
  {
    const z = 7.2, c = centerX(z);
    for (const s of [-1, 1]) parts.push(paint(at(new THREE.BoxGeometry(0.16, 1.0, 0.16), c + s * 1.6, ground(c + s * 1.6, z) + 0.5, z), s > 0 ? "#1f5fe0" : "#e8213b"));
    parts.push(paint(at(new THREE.BoxGeometry(3.2, 0.06, 0.06), c, ground(c, z) + 0.55, z), "#ffdd33"));
  }

  // The finish corral: fences either side of the run-out.
  for (let z = FINISH_Z; z < BASE_Z + 30; z += 4) {
    for (const s of [-1, 1]) {
      const x = centerX(z) + s * (halfWidth(z) * 0.6);
      parts.push(paint(at(new THREE.BoxGeometry(0.12, 1.1, 4), x, ground(x, z) + 0.55, z + 2), s > 0 ? "#2c6bff" : "#e8213b"));
    }
  }

  // ---- The lift --------------------------------------------------------------------
  for (let i = 0; i < LIFT_LINE.length; i++) {
    const p = LIFT_LINE[i];
    const gy = ground(p.x, p.z);
    const station = i === 0 || i === LIFT_LINE.length - 1;
    if (station) {
      parts.push(paint(at(new THREE.BoxGeometry(9, 3.6, 12), p.x, gy + 1.8, p.z), "#c7ced9"));
      parts.push(paint(at(new THREE.BoxGeometry(10, 0.5, 13), p.x, gy + 3.8, p.z), "#e8213b"));
      parts.push(paint(at(new THREE.CylinderGeometry(4.2, 4.2, 0.6, 20), p.x, p.y, p.z), "#55606f"));
    } else {
      const h = p.y - gy;
      parts.push(paint(at(new THREE.CylinderGeometry(0.35, 0.5, h, 8), p.x, gy + h / 2, p.z), "#55606f"));
      parts.push(paint(at(new THREE.BoxGeometry(6.4, 0.35, 0.5), p.x, p.y, p.z), "#3d4654"));
    }
  }
  // Two cables, 3 m apart: up on the right, down on the left.
  const cableMat = keep(new THREE.LineBasicMaterial({ color: "#2d333d" }));
  for (const off of [-3, 3]) {
    const pts = LIFT_LINE.map((p) => new THREE.Vector3(p.x + off, p.y + 0.1, p.z));
    const lg = keep(new THREE.BufferGeometry().setFromPoints(pts));
    group.add(new THREE.Line(lg, cableMat));
  }
  const L = liftLength();
  const CHAIR_GAP = 26;
  const nChairs = Math.floor((L * 2) / CHAIR_GAP);
  const chairParts = [
    paint(at(new THREE.CylinderGeometry(0.04, 0.04, 2.4, 4), 0, -1.2, 0), "#2d333d"),
    paint(at(new THREE.BoxGeometry(2.2, 0.12, 0.7), 0, -2.4, 0), "#2d333d"),
    paint(at(new THREE.BoxGeometry(2.2, 0.8, 0.1), 0, -2.0, 0.33), "#e8213b"),
    paint(at(new THREE.BoxGeometry(2.3, 0.05, 0.05), 0, -1.55, -0.5), "#2d333d"),
  ];
  const chairGeo = keep(mergeGeometries(chairParts)!);
  chairParts.forEach((g) => g.dispose());
  const chairs = new THREE.InstancedMesh(chairGeo, flatMat, nChairs);
  chairs.frustumCulled = false;
  group.add(chairs);
  const riderChair = new THREE.Mesh(chairGeo, flatMat);
  riderChair.visible = false;
  group.add(riderChair);
  const lp: LiftPoint = { x: 0, y: 0, z: 0 };
  const lp2: LiftPoint = { x: 0, y: 0, z: 0 };
  const chairAt = (s: number, out: LiftPoint) => liftAt(s, out);

  // ---- Lamps for the night (and a few for the golden hour) ----------------------
  const lampGlowMat = keep(new THREE.MeshBasicMaterial({ color: "#ffe2a8" }));
  const haloTex = keep(radialTexture());
  const haloMat = keep(new THREE.SpriteMaterial({ map: haloTex, color: "#ffd38a", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: true }));
  const lampGroup = new THREE.Group();
  const globes: THREE.BufferGeometry[] = [];
  for (let z = 0; z < FINISH_Z + 60; z += 55) {
    for (const s of [-1, 1]) {
      const x = centerX(z) + s * (halfWidth(z) + 6);
      const y = ground(x, z);
      parts.push(paint(at(new THREE.CylinderGeometry(0.08, 0.12, 7, 5), x, y + 3.5, z), "#3d4654"));
      globes.push(at(new THREE.SphereGeometry(0.35, 8, 6), x, y + 7.1, z));
      const halo = new THREE.Sprite(haloMat);
      halo.position.set(x, y + 7.1, z);
      halo.scale.setScalar(5);
      lampGroup.add(halo);
    }
  }
  const globeGeo = keep(mergeGeometries(globes)!);
  globes.forEach((g) => g.dispose());
  const globeMesh = new THREE.Mesh(globeGeo, lampGlowMat);
  lampGroup.add(globeMesh);
  group.add(lampGroup);
  const setLamps = (on: number) => {
    lampGroup.visible = on > 0;
    haloMat.opacity = on;
    lampGlowMat.color.set(on > 0.5 ? "#ffe2a8" : "#e8d6b6");
  };

  // ---- Merge the static props --------------------------------------------------
  const propGeo = keep(mergeGeometries(parts)!);
  parts.forEach((g) => g.dispose());
  const props = new THREE.Mesh(propGeo, flatMat);
  props.castShadow = opts.shadows;
  props.receiveShadow = opts.shadows;
  group.add(props);
  const glowGeo = keep(mergeGeometries(glowParts)!);
  glowParts.forEach((g) => g.dispose());
  group.add(new THREE.Mesh(glowGeo, keep(new THREE.MeshBasicMaterial({ vertexColors: true }))));

  // ---- The finish board ------------------------------------------------------------
  const boardCanvas = document.createElement("canvas");
  boardCanvas.width = 1024; boardCanvas.height = 256;
  const bctx = boardCanvas.getContext("2d")!;
  const boardTex = keep(new THREE.CanvasTexture(boardCanvas));
  boardTex.colorSpace = THREE.SRGBColorSpace;
  const fz = FINISH_Z, fc = centerX(fz), fhw = halfWidth(fz) + 2;
  for (const s of [-1, 1]) {
    const x = fc + s * fhw;
    const gy = ground(x, fz);
    const ph = Math.max(ground(fc - fhw, fz), ground(fc + fhw, fz)) + 9 - gy;
    const pillar = new THREE.Mesh(keep(paint(new THREE.BoxGeometry(1.4, ph, 1.4), "#111827")), flatMat);
    pillar.position.set(x, gy + ph / 2, fz);
    group.add(pillar);
  }
  // The beam across, and the board standing on it in the middle.
  const by = Math.max(ground(fc - fhw, fz), ground(fc + fhw, fz)) + 9;
  const beam = new THREE.Mesh(keep(paint(new THREE.BoxGeometry(fhw * 2 + 1.4, 1.2, 1.0), "#111827")), flatMat);
  beam.position.set(fc, by, fz);
  group.add(beam);
  const boardMesh = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(20, 5)),
    keep(new THREE.MeshBasicMaterial({ map: boardTex, side: THREE.DoubleSide, toneMapped: false })),
  );
  boardMesh.position.set(fc, by + 3.1, fz - 0.55);
  boardMesh.rotation.y = Math.PI; // read from uphill
  group.add(boardMesh);
  const board = (lines: string[], accent = "#ffdd33") => {
    bctx.fillStyle = "#0b1020";
    bctx.fillRect(0, 0, 1024, 256);
    bctx.fillStyle = "#e8213b";
    bctx.fillRect(0, 0, 1024, 14);
    bctx.fillRect(0, 242, 1024, 14);
    bctx.textAlign = "center";
    bctx.fillStyle = accent;
    bctx.font = "800 92px ui-monospace, Menlo, monospace";
    bctx.fillText(lines[0] ?? "", 512, 130);
    bctx.fillStyle = "#ffffff";
    bctx.font = "600 46px Inter, system-ui, sans-serif";
    bctx.fillText(lines[1] ?? "", 512, 205);
    boardTex.needsUpdate = true;
  };
  board(["SNOWLINE", "FINISH"]);

  // ---- The crowd at the finish ---------------------------------------------------
  const crowdN = opts.phone ? 50 : 110;
  const fanGeo = keep(mergeGeometries([
    paint(at(new THREE.CapsuleGeometry(0.28, 0.8, 3, 6), 0, 0.68, 0), "#ffffff"),
    paint(at(new THREE.SphereGeometry(0.2, 7, 5), 0, 1.45, 0), "#f1c7a5"),
  ])!);
  const fanMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }));
  const fans = new THREE.InstancedMesh(fanGeo, fanMat, crowdN);
  const fanBase: { x: number; y: number; z: number; ph: number }[] = [];
  const jackets = ["#e8213b", "#2c6bff", "#ffdd33", "#13c28a", "#ff7a1a", "#9b4dff", "#ffffff", "#111827"];
  for (let i = 0; i < crowdN; i++) {
    const s = i % 2 ? 1 : -1;
    const z = FINISH_Z + 4 + ((i * 7.3) % 70);
    const x = centerX(z) + s * (halfWidth(z) * 0.6 + 1.2 + ((i * 3.7) % 4));
    const y = ground(x, z);
    fanBase.push({ x, y, z, ph: i * 1.7 });
    fans.setColorAt(i, new THREE.Color(jackets[i % jackets.length]));
  }
  fans.frustumCulled = false;
  group.add(fans);

  let tAcc = 0;
  const update = (t: number, dt: number, cheer: number) => {
    tAcc += dt;
    // Chairs: up one cable, round the bullwheel, down the other.
    for (let i = 0; i < nChairs; i++) {
      let s = (t * LIFT_SPEED + i * CHAIR_GAP) % (L * 2);
      let off = 3;
      if (s > L) { s = L * 2 - s; off = -3; }
      liftAt(s, lp);
      liftAt(Math.min(L, s + 2), lp2);
      // Riders face the way they travel: uphill on one cable, down the other.
      let dx = lp2.x - lp.x, dz = lp2.z - lp.z;
      if (off < 0) { dx = -dx; dz = -dz; }
      e.set(0, Math.atan2(-dx, -dz), 0);
      q.setFromEuler(e);
      v3.set(lp.x + off, lp.y, lp.z);
      sc.set(1, 1, 1);
      m4.compose(v3, q, sc);
      chairs.setMatrixAt(i, m4);
    }
    chairs.instanceMatrix.needsUpdate = true;
    // Fans bounce harder when somebody crosses the line.
    for (let i = 0; i < crowdN; i++) {
      const f = fanBase[i];
      const hop = Math.max(0, Math.sin(tAcc * (6 + cheer * 4) + f.ph)) * (0.06 + cheer * 0.4);
      v3.set(f.x, f.y + hop, f.z);
      e.set(0, Math.PI + Math.sin(f.ph) * 0.4, 0);
      q.setFromEuler(e);
      sc.set(1, 1, 1);
      m4.compose(v3, q, sc);
      fans.setMatrixAt(i, m4);
    }
    fans.instanceMatrix.needsUpdate = true;
  };
  update(0, 0, 0);

  return {
    group, terrainMat, treeHit, board, setNextGate, setLamps,
    setSnowTint: (c: string) => snowTint.value.set(c),
    update,
    chairAt,
    riderChair,
    dispose() {
      disposables.forEach((d) => d.dispose());
      pines.dispose(); poles.dispose(); panels.dispose(); chairs.dispose(); fans.dispose();
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry && !disposables.includes(m.geometry)) m.geometry.dispose?.();
      });
    },
  };
}

function centerXSlope(z: number) {
  return centerX(z + 0.5) - centerX(z - 0.5);
}

export function radialTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.35, "rgba(255,255,255,0.45)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
