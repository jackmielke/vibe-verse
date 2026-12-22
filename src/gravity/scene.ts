/**
 * Gravity Isles: what you see. Each isle's solids are drawn from the very
 * primitives the physics walks on (`isles.ts`), painted by their `paint`,
 * then dressed: trees that grow whichever way is up, an upside-down
 * picnic, a waterfall that falls up, floating cows. Gems, bounce pads and
 * the gate to the next isle are here too.
 *
 * Budget: two lights (hemisphere and sun), no shadows (a blob shadow in the
 * engine instead), every isle a handful of meshes.
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Prim, V3 } from "./sdf";
import { ISLES, ISLE_ORDER, nextIsle, type Isle, type IsleKey } from "./isles";

export interface IsleView {
  key: IsleKey;
  group: THREE.Group;
  gems: THREE.Object3D[];
  pads: THREE.Object3D[];
  gate: THREE.Group;
  /** Floatside's drifting herd, in step with the physics props. */
  props: { obj: THREE.Object3D; r: number; p: V3 }[];
  update(t: number, dt: number): void;
}

export interface GravityScene {
  root: THREE.Group;
  sky: THREE.Mesh;
  isles: Record<IsleKey, IsleView>;
  setSky(isle: Isle): void;
  dispose(): void;
}

const disposables: { dispose(): void }[] = [];
const keep = <T extends { dispose(): void }>(x: T): T => { disposables.push(x); return x; };

function std(color: THREE.ColorRepresentation, opts: THREE.MeshStandardMaterialParameters = {}) {
  return keep(new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...opts }));
}

/** Paint a geometry's vertices by which way each one faces. */
function paintByNormal(g: THREE.BufferGeometry, pick: (n: THREE.Vector3, p: THREE.Vector3) => THREE.Color) {
  const pos = g.getAttribute("position");
  const nor = g.getAttribute("normal");
  const col = new Float32Array(pos.count * 3);
  const n = new THREE.Vector3(), p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    n.fromBufferAttribute(nor, i);
    p.fromBufferAttribute(pos, i);
    const c = pick(n, p);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
}

function geometryFor(p: Prim): THREE.BufferGeometry {
  switch (p.k) {
    case "box": {
      const g = new RoundedBoxGeometry(p.h[0] * 2, p.h[1] * 2, p.h[2] * 2, 4, Math.min(p.r ?? 0.01, Math.min(...p.h) * 0.99) || 0.01);
      return g;
    }
    case "ball":
      return p.paint === "rock" || p.paint === "moon" ? new THREE.IcosahedronGeometry(p.r, 3) : new THREE.SphereGeometry(p.r, 40, 24);
    case "torus": {
      const g = new THREE.TorusGeometry(p.R, p.r, 20, 64);
      if (p.axis === "y") g.rotateX(Math.PI / 2);
      else if (p.axis === "x") g.rotateY(Math.PI / 2);
      return g;
    }
    case "cyl":
      return new THREE.CylinderGeometry(p.r, p.r, p.h * 2, 40, 1);
  }
}

function solidMesh(p: Prim, isle: Isle): THREE.Mesh {
  const g = geometryFor(p);
  const grass = new THREE.Color(isle.colors.grass);
  const grass2 = grass.clone().offsetHSL(0.03, 0, -0.06);
  const rock = new THREE.Color(isle.colors.rock);
  const rockDark = rock.clone().offsetHSL(0, 0, -0.08);
  const paint = p.paint ?? "rock";
  let mat: THREE.Material;
  const speckle = (pp: THREE.Vector3) => (Math.sin(pp.x * 1.7) * Math.sin(pp.z * 1.3 + pp.y * 0.9) > 0.35 ? 1 : 0);
  if (paint.startsWith("island")) {
    const up = paint !== "island-down", down = paint !== "island";
    paintByNormal(g, (n, pp) => {
      if ((up && n.y > 0.6) || (down && n.y < -0.6)) return speckle(pp) ? grass2 : grass;
      // Rock strata on the sides.
      return Math.sin(pp.y * 2.2) > 0.3 ? rockDark : rock;
    });
    mat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: false }));
  } else if (paint === "donut") {
    // Pink icing on the outer half of the tube, dough on the inner half.
    const dough = new THREE.Color("#e8b778"), icing = new THREE.Color("#ff7ab8"), sprinkle = new THREE.Color("#7cf2ff");
    const pos = g.getAttribute("position");
    const col = new Float32Array(pos.count * 3);
    const v = new THREE.Vector3();
    const R = (p as Extract<Prim, { k: "torus" }>).R;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const out = Math.hypot(v.x, v.y) > R - 0.2;
      const c = out ? ((i * 7919) % 23 === 0 ? sprinkle : icing) : dough;
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    mat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
  } else if (paint === "marble") {
    paintByNormal(g, (n) => new THREE.Color().setHSL(0.55 + n.y * 0.25 + n.x * 0.1, 0.7, 0.62));
    mat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.1 }));
  } else if (paint === "rock" || paint === "moon") {
    const base = new THREE.Color(paint === "moon" ? "#d9d2ff" : isle.colors.rock);
    paintByNormal(g, (n, pp) => base.clone().offsetHSL(0, 0, (Math.sin(pp.x * 2.1 + pp.y * 1.3) * Math.cos(pp.z * 1.7)) * 0.08));
    mat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
  } else if (paint === "ring") {
    mat = keep(new THREE.MeshStandardMaterial({ color: isle.colors.accent, emissive: isle.colors.accent, emissiveIntensity: 0.9, roughness: 0.4 }));
  } else if (paint === "station") {
    paintByNormal(g, (n, pp) => (Math.abs(n.y) > 0.6 ? new THREE.Color((Math.floor(pp.x) + Math.floor(pp.z)) & 1 ? "#d7dbe6" : "#aeb5c7") : new THREE.Color("#8a92a8")));
    mat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.3 }));
  } else if (paint === "wall" || paint === "roof" || paint.startsWith("house")) {
    const c = paint === "roof" ? "#ff6b6b" : paint === "wall" ? "#fff3d6" : "#fff3d6";
    mat = std(c, { roughness: 0.8 });
  } else {
    mat = std(paint, { roughness: 0.55 });
  }
  keep(g);
  const m = new THREE.Mesh(g, mat);
  m.position.set(p.c[0], p.c[1], p.c[2]);
  return m;
}

// ---------------------------------------------------------------------------
// Dressing
// ---------------------------------------------------------------------------

const UP = new THREE.Vector3(0, 1, 0);
function placeUp(o: THREE.Object3D, at: V3, up: V3) {
  o.position.set(at[0], at[1], at[2]);
  o.quaternion.setFromUnitVectors(UP, new THREE.Vector3(up[0], up[1], up[2]).normalize());
}

function treeGeo() {
  const trunk = new THREE.CylinderGeometry(0.18, 0.26, 1.6, 8).translate(0, 0.8, 0);
  const crown = new THREE.IcosahedronGeometry(1.1, 1).translate(0, 2.3, 0);
  return { trunk: keep(trunk), crown: keep(crown) };
}

function tree(at: V3, up: V3, crownColor: string, s = 1): THREE.Group {
  const g = new THREE.Group();
  const geo = treeGeo();
  const t = new THREE.Mesh(geo.trunk, std("#8a5a3c"));
  const c = new THREE.Mesh(geo.crown, std(crownColor, { flatShading: true }));
  g.add(t, c);
  g.scale.setScalar(s);
  placeUp(g, at, up);
  return g;
}

function cow(): THREE.Group {
  const g = new THREE.Group();
  const white = std("#ffffff"), black = std("#222222"), pink = std("#ffb3c7");
  const body = new THREE.Mesh(keep(new RoundedBoxGeometry(1.4, 0.8, 0.8, 2, 0.2)), white);
  const spot = new THREE.Mesh(keep(new THREE.SphereGeometry(0.28, 10, 8)), black);
  spot.position.set(0.2, 0.25, 0.3); spot.scale.set(1.3, 0.8, 0.5);
  const spot2 = spot.clone(); spot2.position.set(-0.35, 0.05, -0.32);
  const head = new THREE.Mesh(keep(new RoundedBoxGeometry(0.55, 0.5, 0.5, 2, 0.12)), white);
  head.position.set(0.9, 0.25, 0);
  const snout = new THREE.Mesh(keep(new RoundedBoxGeometry(0.2, 0.3, 0.42, 2, 0.08)), pink);
  snout.position.set(1.2, 0.15, 0);
  g.add(body, spot, spot2, head, snout);
  for (const [x, z] of [[0.5, 0.25], [0.5, -0.25], [-0.5, 0.25], [-0.5, -0.25]]) {
    const leg = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.09, 0.09, 0.6, 6)), white);
    leg.position.set(x, -0.6, z);
    g.add(leg);
  }
  for (const z of [0.18, -0.18]) {
    const horn = new THREE.Mesh(keep(new THREE.ConeGeometry(0.05, 0.2, 6)), std("#fff1c2"));
    horn.position.set(0.95, 0.58, z);
    g.add(horn);
  }
  return g;
}

function duck(): THREE.Group {
  const g = new THREE.Group();
  const y = std("#ffd23f", { roughness: 0.4 });
  const body = new THREE.Mesh(keep(new THREE.SphereGeometry(0.5, 16, 12)), y);
  body.scale.set(1.25, 0.85, 1);
  const head = new THREE.Mesh(keep(new THREE.SphereGeometry(0.3, 14, 10)), y);
  head.position.set(0.4, 0.5, 0);
  const beak = new THREE.Mesh(keep(new THREE.ConeGeometry(0.12, 0.3, 8)), std("#ff8a2a"));
  beak.rotation.z = -Math.PI / 2;
  beak.position.set(0.75, 0.45, 0);
  g.add(body, head, beak);
  return g;
}

function beachBall(): THREE.Mesh {
  const g = keep(new THREE.SphereGeometry(0.6, 24, 16));
  const cols = ["#ff4d6d", "#ffffff", "#2ec4ff", "#ffffff", "#ffd23f", "#ffffff"].map((c) => new THREE.Color(c));
  paintByNormal(g, (n) => cols[Math.floor(((Math.atan2(n.z, n.x) + Math.PI) / (Math.PI * 2)) * 6) % 6]);
  return new THREE.Mesh(g, keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 })));
}

function donutProp(): THREE.Mesh {
  const g = keep(new THREE.TorusGeometry(0.45, 0.22, 12, 24));
  const dough = new THREE.Color("#e8b778"), icing = new THREE.Color("#8b5cf6");
  paintByNormal(g, (n) => (n.z > 0 ? icing : dough));
  return new THREE.Mesh(g, keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })));
}

function gemMesh(color: string): THREE.Object3D {
  const g = new THREE.Group();
  const m = new THREE.Mesh(keep(new THREE.OctahedronGeometry(0.42, 0)), std(color, { emissive: color, emissiveIntensity: 1.1, roughness: 0.2, flatShading: true }));
  m.scale.set(1, 1.4, 1);
  const halo = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: haloTex(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8 })));
  halo.scale.setScalar(2.4);
  g.add(m, halo);
  return g;
}

let halo: THREE.CanvasTexture | null = null;
function haloTex() {
  if (halo) return halo;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.3, "rgba(255,255,255,0.45)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  halo = keep(new THREE.CanvasTexture(c));
  return halo;
}

function swirlTex(a: string, b: string) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  for (let i = 0; i < 14; i++) {
    g.save();
    g.translate(128, 128);
    g.rotate((i / 14) * Math.PI * 2);
    const grad = g.createLinearGradient(0, 0, 128, 0);
    grad.addColorStop(0, i % 2 ? a : b);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(70, 40, 128, 10);
    g.lineTo(128, 30);
    g.quadraticCurveTo(60, 60, 0, 0);
    g.fill();
    g.restore();
  }
  const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  r.addColorStop(0, "rgba(255,255,255,0.95)");
  r.addColorStop(0.25, "rgba(255,255,255,0.2)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 256, 256);
  const t = keep(new THREE.CanvasTexture(c));
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function label(text: string, sub: string, color: string): THREE.Sprite {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 160;
  const g = c.getContext("2d")!;
  g.fillStyle = "rgba(10,12,30,0.62)";
  g.beginPath();
  g.roundRect(8, 8, 496, 144, 40);
  g.fill();
  g.fillStyle = color;
  g.font = "800 58px 'Bricolage Grotesque', Inter, system-ui, sans-serif";
  g.textAlign = "center";
  g.fillText(text, 256, 78);
  g.fillStyle = "rgba(255,255,255,0.85)";
  g.font = "600 30px Inter, system-ui, sans-serif";
  g.fillText(sub, 256, 122);
  const t = keep(new THREE.CanvasTexture(c));
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false })));
  s.scale.set(3.6, 1.12, 1);
  return s;
}

function gateMesh(isle: Isle): THREE.Group {
  const to = ISLES[nextIsle(isle.key)];
  const g = new THREE.Group();
  const ring = new THREE.Mesh(keep(new THREE.TorusGeometry(1.7, 0.16, 12, 48)), std(to.colors.accent, { emissive: to.colors.accent, emissiveIntensity: 1.4 }));
  const disc = new THREE.Mesh(keep(new THREE.CircleGeometry(1.6, 48)), keep(new THREE.MeshBasicMaterial({ map: swirlTex(to.colors.accent, to.colors.sky), transparent: true, side: THREE.DoubleSide, depthWrite: false })));
  disc.name = "swirl";
  const sign = label(`${to.emoji} ${to.name}`, "walk in", to.colors.accent);
  sign.position.y = 2.7;
  g.add(ring, disc, sign);
  return g;
}

function padMesh(color: string): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(keep(new THREE.CylinderGeometry(1.4, 1.55, 0.2, 32)), std("#ffffff", { roughness: 0.4 }));
  base.position.y = 0.05;
  const top = new THREE.Mesh(keep(new THREE.CylinderGeometry(1.15, 1.15, 0.06, 32)), std(color, { emissive: color, emissiveIntensity: 0.9 }));
  top.position.y = 0.17;
  const arrow = new THREE.Mesh(keep(new THREE.ConeGeometry(0.5, 0.9, 4)), std("#ffffff", { emissive: "#ffffff", emissiveIntensity: 0.6 }));
  arrow.position.y = 1.0;
  arrow.name = "arrow";
  g.add(base, top, arrow);
  return g;
}

/** A column of drops that falls UP, from Flipside's pond to the ceiling. */
function upfall(at: V3, height: number): { obj: THREE.Points; update(t: number): void } {
  const N = 260;
  const pos = new Float32Array(N * 3);
  const seed = Array.from({ length: N }, (_, i) => [((i * 37) % 100) / 100, ((i * 61) % 100) / 100, ((i * 13) % 100) / 100]);
  const geo = keep(new THREE.BufferGeometry());
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const mat = keep(new THREE.PointsMaterial({ color: "#bfefff", size: 0.28, transparent: true, opacity: 0.85, depthWrite: false }));
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return {
    obj: pts,
    update(t) {
      for (let i = 0; i < N; i++) {
        const [a, b, c] = seed[i];
        const h = ((t * 0.35 + a) % 1) * height;
        const ang = b * Math.PI * 2;
        const rr = 0.9 * Math.sqrt(c) * (1 - h / height * 0.4);
        pos[i * 3] = at[0] + Math.cos(ang) * rr;
        pos[i * 3 + 1] = at[1] + h;
        pos[i * 3 + 2] = at[2] + Math.sin(ang) * rr;
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}

function picnic(at: V3, up: V3): THREE.Group {
  const g = new THREE.Group();
  const cloth = new THREE.Mesh(keep(new THREE.PlaneGeometry(2.6, 2.6)).rotateX(-Math.PI / 2), std("#ff4d6d"));
  cloth.position.y = 0.03;
  const basket = new THREE.Mesh(keep(new RoundedBoxGeometry(0.7, 0.45, 0.5, 2, 0.08)), std("#c48a4a"));
  basket.position.set(0.5, 0.25, -0.4);
  const cake = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.35, 0.35, 0.3, 20)), std("#fff3d6"));
  cake.position.set(-0.5, 0.18, 0.3);
  const cherry = new THREE.Mesh(keep(new THREE.SphereGeometry(0.08, 10, 8)), std("#e0144c"));
  cherry.position.set(-0.5, 0.4, 0.3);
  g.add(cloth, basket, cake, cherry);
  placeUp(g, at, up);
  return g;
}

function buildIsle(isle: Isle): IsleView {
  const group = new THREE.Group();
  group.position.set(isle.at[0], isle.at[1], isle.at[2]);
  for (const p of isle.field.prims) group.add(solidMesh(p, isle));
  const updaters: ((t: number, dt: number) => void)[] = [];
  const crowns = ["#4fcf6b", "#7ee06a", "#ff9ec9", "#ffd166"];

  if (isle.key === "stick") {
    // Trees on top, and an upside-down garden underneath.
    const top: [number, number][] = [[-20, -20], [-18, 4], [20, -2], [2, -4], [-4, 22], [22, 8], [-22, 20]];
    top.forEach(([x, z], i) => group.add(tree([x, 0, z], [0, 1, 0], crowns[i % 4], 1 + (i % 3) * 0.2)));
    const under: [number, number][] = [[-14, -10], [8, 6], [16, -18], [-6, 14], [6, -6], [-20, 18]];
    under.forEach(([x, z], i) => group.add(tree([x, -6, z], [0, -1, 0], crowns[(i + 2) % 4], 1.1)));
    group.add(picnic([4, -6, 10], [0, -1, 0]));
    // Trees on the sides of the Cube Moon, sticking straight out.
    group.add(tree([18, 15, -8], [1, 0, 0], "#ff9ec9", 0.8), tree([14, 15, -12], [0, 0, -1], "#7ee06a", 0.8), tree([10, 15, -8], [-1, 0, 0], "#ffd166", 0.8));
    // A sign by the spawn.
    const s = label("🧲 STICKYSIDE", "walk off any edge", isle.colors.accent);
    s.position.set(4, 2.4, 16);
    group.add(s);
    // A picture on the house's ceiling, the right way up for whoever is up there.
    group.add(picnic([-10, 6.0, 14], [0, -1, 0]));
  } else if (isle.key === "flip") {
    const floor: [number, number][] = [[-18, -14], [16, 10], [-4, -10], [10, 14], [-8, 6]];
    floor.forEach(([x, z], i) => group.add(tree([x, 0, z], [0, 1, 0], crowns[i % 4], 1.1)));
    const ceil: [number, number][] = [[18, 14], [-16, -6], [4, 12], [-10, -14], [8, -4]];
    ceil.forEach(([x, z], i) => group.add(tree([x, 18, z], [0, -1, 0], crowns[(i + 1) % 4], 1.1)));
    group.add(picnic([6, 0, 4], [0, 1, 0]), picnic([-6, 18, -4], [0, -1, 0]));
    // A pond on the floor whose water falls up into a pond on the ceiling.
    const pond = new THREE.Mesh(keep(new THREE.CircleGeometry(2.2, 32)).rotateX(-Math.PI / 2), std("#4cc9f0", { emissive: "#1d6fa3", emissiveIntensity: 0.3, roughness: 0.1 }));
    pond.position.set(16, 0.03, -2);
    const pond2 = pond.clone();
    pond2.rotation.x = Math.PI;
    pond2.position.set(16, 17.97, -2);
    group.add(pond, pond2);
    const fall = upfall([16, 0, -2], 18);
    group.add(fall.obj);
    updaters.push((t) => fall.update(t));
    const s = label("🙃 FLIPSIDE", "press F to flip", isle.colors.accent);
    s.position.set(-3, 2.6, -4);
    group.add(s);
    // Windows on the houses so you can tell which way they hang.
    for (const [x, y, z, up] of [[-14, 2, 10, 1], [14, 16, -10, -1]] as const) {
      const roof = new THREE.Mesh(keep(new THREE.ConeGeometry(4.3, 2.2, 4)).rotateY(Math.PI / 4), std("#ff6b6b", { flatShading: true }));
      roof.position.set(x, y + up * 3.1, z);
      if (up < 0) roof.rotation.x = Math.PI;
      group.add(roof);
      const door = new THREE.Mesh(keep(new THREE.PlaneGeometry(1.1, 1.9)), std("#5a3a2a"));
      door.position.set(x, y - up * 1.05, z + 3.02);
      if (up < 0) door.rotation.z = Math.PI;
      group.add(door);
    }
  } else {
    // Stars far away.
    const N = 900;
    const sp = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = 380 + Math.random() * 60;
      const s = Math.sqrt(1 - u * u);
      sp.set([Math.cos(a) * s * r, u * r, Math.sin(a) * s * r], i * 3);
    }
    const sg = keep(new THREE.BufferGeometry());
    sg.setAttribute("position", new THREE.BufferAttribute(sp, 3));
    const stars = new THREE.Points(sg, keep(new THREE.PointsMaterial({ color: "#ffffff", size: 1.6, sizeAttenuation: true, fog: false })));
    stars.name = "stars";
    group.add(stars);
    const s = label("🪐 FLOATSIDE", "no gravity at all", isle.colors.accent);
    s.position.set(0, 8.6, 4);
    group.add(s);
    // A flag on the moon rock.
    const pole = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6)), std("#dddddd"));
    pole.position.set(-2.2, 6.4, -1.6);
    const flag = new THREE.Mesh(keep(new THREE.PlaneGeometry(1.2, 0.7)), std(isle.colors.accent, { side: THREE.DoubleSide, emissive: isle.colors.accent, emissiveIntensity: 0.3 }));
    flag.position.set(-1.6, 7.25, -1.6);
    group.add(pole, flag);
  }

  // Gems.
  const gems = isle.gems.map((g) => {
    const m = gemMesh(isle.colors.accent);
    m.position.set(g[0], g[1], g[2]);
    group.add(m);
    return m;
  });
  // Pads, along their surface's up.
  const pads = isle.pads.map((p) => {
    const m = padMesh(isle.colors.accent);
    placeUp(m, p.c, [0, 1, 0]);
    group.add(m);
    return m;
  });
  // The gate on to the next isle, facing the isle's middle.
  const gate = gateMesh(isle);
  gate.position.set(isle.gate.c[0], isle.gate.c[1], isle.gate.c[2]);
  gate.lookAt(new THREE.Vector3(isle.at[0], isle.at[1] + isle.gate.c[1], isle.at[2]));
  group.add(gate);

  // Floatside's herd.
  const props: IsleView["props"] = [];
  if (isle.key === "float") {
    const makers = [cow, duck, beachBall, donutProp, cow, duck, beachBall, cow, duck, donutProp, beachBall, cow, duck, beachBall];
    makers.forEach((make, i) => {
      const obj = make();
      const a = (i / makers.length) * Math.PI * 2;
      const p: V3 = [Math.cos(a) * (11 + (i % 3) * 4), Math.sin(i * 1.7) * 7, Math.sin(a) * (11 + (i % 3) * 4)];
      obj.position.set(p[0], p[1], p[2]);
      obj.rotation.set(i, i * 0.7, i * 0.3);
      group.add(obj);
      props.push({ obj, r: make === cow ? 0.9 : 0.6, p });
    });
  }

  return {
    key: isle.key,
    group,
    gems,
    pads,
    gate,
    props,
    update(t, dt) {
      for (const [i, g] of gems.entries()) {
        g.rotation.y = t * 1.6 + i;
        g.position.y = isle.gems[i][1] + Math.sin(t * 2 + i) * 0.12;
      }
      for (const p of pads) {
        const a = p.getObjectByName("arrow");
        if (a) a.position.y = 1 + Math.abs(Math.sin(t * 3)) * 0.5;
      }
      const sw = gate.getObjectByName("swirl");
      if (sw) sw.rotation.z = -t * 1.4;
      for (const u of updaters) u(t, dt);
    },
  };
}

function skyDome(): THREE.Mesh {
  const geo = keep(new THREE.SphereGeometry(900, 32, 16));
  const mat = keep(new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { top: { value: new THREE.Color("#7ec8ff") }, bottom: { value: new THREE.Color("#ffe3f3") } },
    vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: "uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = clamp(vP.y * 0.5 + 0.5, 0.0, 1.0); vec3 c = mix(bottom, top, smoothstep(0.35, 0.95, h)); c = mix(c, bottom * 0.8, smoothstep(0.35, 0.0, h)); gl_FragColor = vec4(c, 1.0); }",
  }));
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = -1;
  m.frustumCulled = false;
  return m;
}

function clouds(): THREE.Group {
  const g = new THREE.Group();
  const mat = keep(new THREE.SpriteMaterial({ map: haloTex(), color: "#ffffff", transparent: true, opacity: 0.55, depthWrite: false }));
  for (let i = 0; i < 40; i++) {
    const s = new THREE.Sprite(mat);
    const a = (i / 40) * Math.PI * 2 + Math.sin(i) * 0.3;
    const r = 160 + (i % 5) * 50;
    s.position.set(Math.cos(a) * r, -40 + ((i * 37) % 9) * 12, Math.sin(a) * r);
    s.scale.set(70 + (i % 4) * 20, 30 + (i % 3) * 10, 1);
    g.add(s);
  }
  return g;
}

export function buildScene(): GravityScene {
  const root = new THREE.Group();
  const sky = skyDome();
  root.add(sky);
  root.add(clouds());
  const isles = {} as Record<IsleKey, IsleView>;
  for (const k of ISLE_ORDER) {
    isles[k] = buildIsle(ISLES[k]);
    root.add(isles[k].group);
  }
  return {
    root,
    sky,
    isles,
    setSky(isle) {
      const m = sky.material as THREE.ShaderMaterial;
      m.uniforms.top.value.set(isle.colors.sky);
      m.uniforms.bottom.value.set(isle.colors.horizon);
    },
    dispose() {
      for (const d of disposables.splice(0)) d.dispose();
      halo = null;
    },
  };
}
