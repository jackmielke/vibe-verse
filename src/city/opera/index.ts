/**
 * The Vibe Opera House: white sails on a pink granite point in the harbour,
 * off Vibe City's south shore at the end of the avenue at x = -60.
 *
 * An original building in the spirit of the great harbour opera houses: a
 * causeway walks out from the city over the beach onto a broad promenade at
 * the water's edge, the grand steps climb to the podium, and two rows of
 * nested shells rise from it, every shell a pointed vault whose mouth is
 * filled with bronze glass. The west row is the Concert Hall: walk up the
 * steps, in through the glass, and an orchestra is playing on the city clock
 * (`programme.ts`, synthesised in `music.ts`), so everyone in the room is at
 * the same bar. Climb the rows and press E to take a seat.
 *
 * At night the sails are floodlit and slowly washed with colour; in Christmas
 * mode they turn red and green and the players wear hats.
 *
 * Like the arcade and the cinema: no real lights. Every glow is emissive, so
 * the city's materials never recompile.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { createOperaMusic } from "./music";
import { operaAt, pieceSeconds } from "./programme";

export { operaAt, PIECES, CHRISTMAS_PIECES } from "./programme";

/** Where the podium's centre sits in the world. */
export const OPERA_AT: [number, number] = [-60, 262];
const OX = OPERA_AT[0];
const OZ = OPERA_AT[1];

/** Top of the waterside promenade, the causeway and the foot of the steps. */
const PROM_Y = 2.4;
/** Top of the podium the shells stand on. */
const PY = 4.5;
const STEPS = 10;
const STEP_D = 1.1;
/** Local z where the podium (and the top of the steps) begins, city side. */
const POD_Z0 = -30;
const POD_HALF = 24;
const POD_RECT_Z1 = 24;
const PROM_HALF = 30;
const PROM_Z0 = POD_Z0 - STEPS * STEP_D - 5;
/** Where the causeway meets the city plate (world z 176). */
const CAUSE_Z0 = 176 - OZ;
const CAUSE_HALF = 10;

// The Concert Hall, inside the west row of shells.
const HALL = { x0: -15.5, x1: -4.5, z0: -6, z1: 22.4 };
const HALL_H = 9;
const FOYER_Z0 = -10;
const STAGE_Z0 = 15;
const STAGE_H = 1.0;
const ROWS = 9;
const ROW_D = 1.15;
const ROW_RISE = 0.28;
const FRONT_ROW_Z = 12.6;
const SEAT_X0 = -13.4;
const SEAT_X1 = -6.6;
/** The conductor's podium; the orchestra sits in arcs around it. */
const COND = { x: -10, z: 15.9 };

interface ShellSpec {
  x: number;
  /** Local z of the mouth. */
  z: number;
  W: number;
  H: number;
  D: number;
  /** +1: the mouth looks out to sea (+z). -1: back at the city. */
  dir: 1 | -1;
  row: "a" | "b" | "r";
  door?: boolean;
}

const SHELLS: ShellSpec[] = [
  // The Concert Hall, smallest at the sea end, tallest in the middle, one
  // turned back to face the steps over the entrance.
  { x: -10, z: 26, W: 8, H: 18, D: 13, dir: 1, row: "a" },
  { x: -10, z: 15, W: 9.5, H: 27, D: 18, dir: 1, row: "a" },
  { x: -10, z: 2, W: 10.5, H: 36, D: 24, dir: 1, row: "a" },
  { x: -10, z: -10, W: 9.5, H: 27, D: 17, dir: -1, row: "a", door: true },
  // The second hall, a touch smaller.
  { x: 11, z: 22, W: 7.5, H: 16, D: 12, dir: 1, row: "b" },
  { x: 11, z: 12, W: 9, H: 23, D: 16, dir: 1, row: "b" },
  { x: 11, z: 0, W: 10, H: 31, D: 21, dir: 1, row: "b" },
  { x: 11, z: -11, W: 9, H: 23, D: 15, dir: -1, row: "b" },
  // The restaurant's little pair, back to back at the city end.
  { x: 16, z: -26, W: 5, H: 10, D: 8, dir: -1, row: "r" },
  { x: 16, z: -24, W: 4, H: 7, D: 6, dir: 1, row: "r" },
];

export interface OperaUi {
  inside: boolean;
  inHall: boolean;
  seated: boolean;
  canSit: boolean;
  title: string;
  composer: string;
  applause: boolean;
  next: string;
  nextComposer: string;
  /** Seconds into the piece, or until it starts during the applause. */
  at: number;
  length: number;
  /** The browser has not let the orchestra play yet. */
  needsTap: boolean;
}

export interface OperaHouse {
  group: THREE.Group;
  boxes: WorldBox[];
  /** On the causeway, looking at the sails, for "take me to the opera house". */
  entrance: THREE.Vector3;
  /** At the back of the Concert Hall facing the stage, for /city?spawn=opera. */
  spawn: THREE.Vector3;
  snowMaterials: THREE.Material[];
  contains(p: THREE.Vector3): boolean;
  inHall(p: THREE.Vector3): boolean;
  toggleSeat(p: THREE.Vector3): void;
  cameraShot(aspect?: number): { eye: THREE.Vector3; look: THREE.Vector3; fov: number } | null;
  ui(): OperaUi;
  update(dt: number, player: THREE.Vector3, o: { muted: boolean; night: boolean; christmas: boolean }): void;
  setMuted(m: boolean): void;
  /** For checks: how loud it is meant to be, how loud it is, and whether the browser is holding it. */
  sound(): { level: number; meter: number; blocked: boolean };
  dispose(): void;
}

// ---- The shell ------------------------------------------------------------------

/**
 * A pointed-arch vault: the mouth is a gothic arch, and the ridge sweeps back
 * and down to a point on the ground behind. Local frame: mouth at z = 0, the
 * body behind it toward -z, feet on y = 0. The upper part of the mouth leans
 * forward over the feet, as the real thing does.
 */
const K = 1; // arch circle centre offset, in half-widths
const APEX = Math.sqrt(1 + 2 * K);
const PHI_APEX = Math.acos(-K / (1 + K));

/** Unit pointed arch: t 0 left foot, 0.5 apex, 1 right foot. */
function archPoint(t: number): [number, number] {
  const side = t <= 0.5 ? -1 : 1;
  const u = t <= 0.5 ? t / 0.5 : (1 - t) / 0.5;
  const phi = Math.PI - (Math.PI - PHI_APEX) * u;
  const x = K + (1 + K) * Math.cos(phi);
  const y = (1 + K) * Math.sin(phi);
  return [side < 0 ? x : -x, y / APEX];
}

const widthAt = (W: number, s: number) => W * Math.pow(Math.max(0, 1 - s), 0.55);
const heightAt = (H: number, s: number) => H * Math.pow(Math.cos((Math.min(1, s) * Math.PI) / 2), 0.8);

function shellPoint(W: number, H: number, D: number, t: number, s: number, out: THREE.Vector3) {
  const [ux, uy] = archPoint(t);
  const w = widthAt(W, s);
  const h = heightAt(H, s);
  const y = uy * h;
  return out.set(ux * w, y, -s * D + 0.12 * H * (y / H) * (1 - s));
}

function shellGeometry(W: number, H: number, D: number, nu: number, nv: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const v = new THREE.Vector3();
  for (let j = 0; j <= nv; j++) {
    // Bunch the rings toward the mouth, where the curvature is.
    const s = Math.pow(j / nv, 1.25) * 0.999;
    for (let i = 0; i <= nu; i++) {
      const t = i / nu;
      shellPoint(W, H, D, t, s, v);
      pos.push(v.x, v.y, v.z);
      uv.push(t * (W / 2.2), s * (D / 2.2));
    }
  }
  const row = nu + 1;
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * row + i;
      idx.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** The glass that fills a mouth, set back a little under the rim. */
function mouthShape(W: number, H: number, door: boolean): THREE.Shape {
  const sh = new THREE.Shape();
  const n = 24;
  for (let i = 0; i <= n; i++) {
    const [x, y] = archPoint(i / n);
    if (i === 0) sh.moveTo(x * W, y * H);
    else sh.lineTo(x * W, y * H);
  }
  sh.lineTo(-W, 0);
  if (door) {
    const hole = new THREE.Path();
    hole.moveTo(-2.2, 0.02);
    hole.lineTo(2.2, 0.02);
    hole.lineTo(2.2, 3.4);
    hole.lineTo(-2.2, 3.4);
    hole.lineTo(-2.2, 0.02);
    sh.holes.push(hole);
  }
  return sh;
}

/** The rounded point: a rectangle with a half-disc on its sea end. */
function pointShape(half: number, z0: number, z1: number): THREE.Shape {
  const sh = new THREE.Shape();
  sh.moveTo(-half, z0);
  sh.lineTo(half, z0);
  sh.lineTo(half, z1);
  sh.absarc(0, z1, half, 0, Math.PI, false);
  sh.lineTo(-half, z0);
  return sh;
}

function canvasTex(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function buildOperaHouse(opts: { lowDetail?: boolean } = {}): OperaHouse {
  const low = !!opts.lowDetail;
  const group = new THREE.Group();
  group.name = "vibe-opera";
  group.position.set(OX, 0, OZ);
  const boxes: WorldBox[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const mat = <M extends THREE.Material>(m: M) => (mats.push(m), m);
  const geo = <G extends THREE.BufferGeometry>(g: G) => (geos.push(g), g);

  /** A collision box in local coordinates. */
  const collide = (x0: number, x1: number, z0: number, z1: number, base: number, top: number) => {
    boxes.push({ minX: OX + x0, maxX: OX + x1, minZ: OZ + z0, maxZ: OZ + z1, base, height: top });
  };
  const solid = (m: THREE.Material, x0: number, x1: number, z0: number, z1: number, base: number, top: number, hit = true) => {
    const mesh = new THREE.Mesh(geo(new THREE.BoxGeometry(x1 - x0, top - base, z1 - z0)), m);
    mesh.position.set((x0 + x1) / 2, (base + top) / 2, (z0 + z1) / 2);
    mesh.castShadow = !low;
    mesh.receiveShadow = true;
    group.add(mesh);
    if (hit) collide(x0, x1, z0, z1, base, top);
    return mesh;
  };
  /** Collision for a rounded point, sliced into strips. */
  const collidePoint = (half: number, z0: number, z1: number, top: number) => {
    collide(-half, half, z0, z1, -3, top);
    const step = 2;
    for (let d = 0; d < half; d += step) {
      const mid = Math.min(half, d + step * 0.5);
      const hw = Math.sqrt(Math.max(0, half * half - mid * mid));
      if (hw < 0.5) break;
      collide(-hw, hw, z1 + d, z1 + Math.min(half, d + step), -3, top);
    }
  };
  /** An extruded point from y = base up to y = top. */
  const slab = (shape: THREE.Shape, base: number, top: number, m: THREE.Material) => {
    const g = geo(new THREE.ExtrudeGeometry(shape, { depth: top - base, bevelEnabled: false, curveSegments: low ? 10 : 20 }));
    g.rotateX(Math.PI / 2);
    g.translate(0, top, 0);
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = !low;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  // ---- Materials -------------------------------------------------------------
  const tileTex = canvasTex(256, 256, (x) => {
    x.fillStyle = "#f6f3ec";
    x.fillRect(0, 0, 256, 256);
    // Chevron tiling, faint, as on the real sails.
    x.strokeStyle = "rgba(170,160,140,0.35)";
    x.lineWidth = 2;
    for (let r = 0; r <= 8; r++) {
      const y = r * 32;
      x.beginPath();
      for (let c = 0; c <= 8; c++) {
        const px = c * 32;
        const py = y + (c % 2 === 0 ? 0 : 16);
        if (c === 0) x.moveTo(px, py);
        else x.lineTo(px, py);
      }
      x.stroke();
    }
    x.strokeStyle = "rgba(190,180,160,0.25)";
    for (let c = 0; c <= 8; c++) {
      x.beginPath();
      x.moveTo(c * 32, 0);
      x.lineTo(c * 32, 256);
      x.stroke();
    }
  });
  tileTex.wrapS = tileTex.wrapT = THREE.RepeatWrapping;
  texs.push(tileTex);
  const shellMatA = mat(new THREE.MeshStandardMaterial({ color: 0xf7f3ea, map: tileTex, roughness: 0.5, metalness: 0.02, side: THREE.DoubleSide, emissive: 0xffffff, emissiveIntensity: 0 }));
  const shellMatB = mat(shellMatA.clone());
  mats.push(shellMatB);
  /*
   * The hall is a box inside a nest of vaults, and the vaults' backs and
   * glass dip into it: from a seat you would be looking at the back of a sail
   * where the orchestra should be. Everything inside the hall's box is
   * therefore simply not drawn on the row's sails and on the glass. Its walls
   * and ceiling are opaque, so from outside nothing is missing.
   */
  const cutHall = (m: THREE.Material, key: string) => {
    const x0 = (OX + HALL.x0 - 0.25).toFixed(2);
    const x1 = (OX + HALL.x1 + 0.25).toFixed(2);
    const z0 = (OZ + HALL.z0 - 0.35).toFixed(2);
    const z1 = (OZ + HALL.z1 + 0.35).toFixed(2);
    const y1 = (PY + HALL_H + 0.05).toFixed(2);
    m.customProgramCacheKey = () => `opera-cut-${key}`;
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace("void main() {", "varying vec3 vOperaW;\nvoid main() {")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\n  vOperaW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      shader.fragmentShader = shader.fragmentShader.replace(
        "void main() {",
        `varying vec3 vOperaW;
void main() {
  if (vOperaW.x > ${x0} && vOperaW.x < ${x1} && vOperaW.z > ${z0} && vOperaW.z < ${z1} && vOperaW.y < ${y1}) discard;`,
      );
    };
  };
  const rimMat = mat(new THREE.MeshStandardMaterial({ color: 0xe6e0d4, roughness: 0.6 }));
  const glassMat = mat(new THREE.MeshStandardMaterial({
    color: 0x2a1d14, metalness: 0.6, roughness: 0.15, emissive: 0xffb466, emissiveIntensity: 0.02,
    transparent: true, opacity: 0.93, side: THREE.DoubleSide,
  }));
  cutHall(shellMatA, "sail");
  cutHall(glassMat, "glass");
  cutHall(rimMat, "rim");
  const granite = mat(new THREE.MeshStandardMaterial({ color: 0xcf9f88, roughness: 0.85 }));
  const graniteDark = mat(new THREE.MeshStandardMaterial({ color: 0xb88670, roughness: 0.85 }));
  const band = mat(new THREE.MeshStandardMaterial({ color: 0x2c211a, roughness: 0.35, metalness: 0.3, emissive: 0xffb060, emissiveIntensity: 0.04 }));
  const paving = mat(new THREE.MeshStandardMaterial({ color: 0xd6b8a3, roughness: 0.9 }));
  const wood = mat(new THREE.MeshStandardMaterial({ color: 0x9a6438, roughness: 0.6, emissive: 0x9a6438, emissiveIntensity: 0.35 }));
  const ceiling = mat(new THREE.MeshStandardMaterial({ color: 0x2e241e, roughness: 0.9, emissive: 0x2e241e, emissiveIntensity: 0.5 }));
  const seatMat = mat(new THREE.MeshStandardMaterial({ color: 0xa8182b, roughness: 0.8, emissive: 0x5a0812, emissiveIntensity: 0.45 }));
  const stageMat = mat(new THREE.MeshStandardMaterial({ color: 0xc89a62, roughness: 0.5, emissive: 0xc89a62, emissiveIntensity: 0.45 }));
  const gold = mat(new THREE.MeshStandardMaterial({ color: 0xd9b45c, roughness: 0.3, metalness: 0.7, emissive: 0x8a6420, emissiveIntensity: 0.5 }));
  const ringMat = mat(new THREE.MeshStandardMaterial({ color: 0xf2efe8, roughness: 0.3, emissive: 0xffffff, emissiveIntensity: 0.25 }));
  const people = mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, emissive: 0xffffff, emissiveIntensity: 0.05 }));
  const lampPole = mat(new THREE.MeshStandardMaterial({ color: 0x3a3631, roughness: 0.5, metalness: 0.5 }));
  const lampGlobe = mat(new THREE.MeshStandardMaterial({ color: 0xfff3d6, emissive: 0xffe2a8, emissiveIntensity: 0.2 }));

  // ---- The point: causeway, promenade, steps, podium --------------------------
  // The causeway from the end of the avenue, over the beach to the promenade.
  {
    const stepsIn = 8;
    for (let i = 0; i < stepsIn; i++) {
      const top = (PROM_Y * (i + 1)) / stepsIn;
      solid(paving, -CAUSE_HALF, CAUSE_HALF, CAUSE_Z0 + i, CAUSE_Z0 + i + 1, -1, top);
    }
    solid(paving, -CAUSE_HALF, CAUSE_HALF, CAUSE_Z0 + stepsIn, PROM_Z0 + 0.5, -3, PROM_Y);
    // Low granite kerbs either side.
    solid(granite, -CAUSE_HALF - 0.5, -CAUSE_HALF, CAUSE_Z0 + stepsIn, PROM_Z0, PROM_Y - 0.4, PROM_Y + 0.55, false);
    solid(granite, CAUSE_HALF, CAUSE_HALF + 0.5, CAUSE_Z0 + stepsIn, PROM_Z0, PROM_Y - 0.4, PROM_Y + 0.55, false);
  }
  // The waterside promenade round the whole point.
  slab(pointShape(PROM_HALF, PROM_Z0, POD_RECT_Z1), -3, PROM_Y, paving);
  collidePoint(PROM_HALF, PROM_Z0, POD_RECT_Z1, PROM_Y);
  // Its sea wall, a lighter band at the waterline.
  {
    const wall = pointShape(PROM_HALF + 0.3, PROM_Z0 - 0.3, POD_RECT_Z1);
    const inner = pointShape(PROM_HALF - 0.01, PROM_Z0, POD_RECT_Z1);
    wall.holes.push(new THREE.Path(inner.getPoints(24)));
    slab(wall, -1.5, PROM_Y - 0.05, graniteDark);
  }
  // The grand steps, the full width of the podium's city face.
  for (let i = 0; i < STEPS; i++) {
    const z0 = POD_Z0 - (STEPS - i) * STEP_D;
    const top = PROM_Y + ((PY - PROM_Y) * (i + 1)) / STEPS;
    solid(i % 2 ? granite : graniteDark, -20, 20, z0, z0 + STEP_D, PROM_Y - 0.1, top);
  }
  // Cheek walls either side of the steps.
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -POD_HALF : 20;
    solid(granite, x0, x0 + 4, POD_Z0 - STEPS * STEP_D, POD_Z0, PROM_Y - 0.1, PY);
  }
  // The podium.
  slab(pointShape(POD_HALF, POD_Z0, POD_RECT_Z1), -3, PY, granite);
  collidePoint(POD_HALF, POD_Z0, POD_RECT_Z1, PY);
  // A band of dark windows round it.
  {
    const outer = pointShape(POD_HALF + 0.06, POD_Z0 + 0.6, POD_RECT_Z1);
    outer.holes.push(new THREE.Path(pointShape(POD_HALF - 0.4, POD_Z0 + 1, POD_RECT_Z1).getPoints(24)));
    slab(outer, 2.3, 3.4, band);
  }

  // Lamps round the promenade.
  {
    const poleGeos: THREE.BufferGeometry[] = [];
    const globeGeos: THREE.BufferGeometry[] = [];
    const at: Array<[number, number]> = [];
    const r = PROM_HALF - 0.9;
    for (let z = PROM_Z0 + 3; z <= POD_RECT_Z1; z += 9) for (const s of [-1, 1]) at.push([s * r, z]);
    for (let a = 1; a < 8; a++) {
      const ang = (a / 8) * Math.PI;
      at.push([Math.cos(ang) * r, POD_RECT_Z1 + Math.sin(ang) * r]);
    }
    for (let z = CAUSE_Z0 + 8; z < PROM_Z0; z += 8) for (const s of [-1, 1]) at.push([s * (CAUSE_HALF - 0.6), z]);
    for (const [x, z] of at) {
      poleGeos.push(new THREE.CylinderGeometry(0.06, 0.09, 3.4, 6).translate(x, PROM_Y + 1.7, z));
      globeGeos.push(new THREE.SphereGeometry(0.24, 10, 8).translate(x, PROM_Y + 3.5, z));
    }
    const poles = new THREE.Mesh(geo(mergeGeometries(poleGeos)!), lampPole);
    const globes = new THREE.Mesh(geo(mergeGeometries(globeGeos)!), lampGlobe);
    poleGeos.forEach((g) => g.dispose());
    globeGeos.forEach((g) => g.dispose());
    globes.userData.noSnow = true;
    group.add(poles, globes);
  }

  // ---- The sails ---------------------------------------------------------------
  for (const s of SHELLS) {
    const g = new THREE.Group();
    g.position.set(s.x, PY, s.z);
    if (s.dir < 0) g.rotation.y = Math.PI;
    const m = s.row === "b" ? shellMatB : shellMatA;
    const shell = new THREE.Mesh(geo(shellGeometry(s.W, s.H, s.D, low ? 18 : 30, low ? 12 : 20)), m);
    shell.castShadow = !low;
    shell.receiveShadow = true;
    g.add(shell);
    // The rim along the mouth.
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) pts.push(shellPoint(s.W, s.H, s.D, i / 24, 0, new THREE.Vector3()));
    const rim = new THREE.Mesh(geo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), low ? 24 : 48, Math.max(0.18, s.W * 0.03), 6, false)), rimMat);
    rim.castShadow = !low;
    g.add(rim);
    // Bronze glass in the mouth, set back under the rim.
    const glass = new THREE.Mesh(geo(new THREE.ShapeGeometry(mouthShape(s.W * 0.97, s.H * 0.97, !!s.door), 16)), glassMat);
    glass.position.z = -0.5;
    glass.renderOrder = 1;
    g.add(glass);
    group.add(g);
    // The second hall and the restaurant are solid; the Concert Hall is walled below.
    if (s.row !== "a") {
      const n = 6;
      for (let j = 0; j < n; j++) {
        const s0 = j / n;
        const s1 = (j + 1) / n;
        const hw = widthAt(s.W, (s0 + s1) / 2) * 0.9;
        const za = s.z - s.dir * s0 * s.D;
        const zb = s.z - s.dir * s1 * s.D;
        collide(s.x - hw, s.x + hw, Math.min(za, zb), Math.max(za, zb), PY - 0.2, PY + Math.min(8, heightAt(s.H, s1) * 0.8 + 1));
      }
    }
  }

  // ---- The Concert Hall --------------------------------------------------------
  const TOP = PY + HALL_H;
  // Fill between the hall and the shells' feet, so nobody walks under a sail.
  collide(-20.5, HALL.x0, FOYER_Z0, 28, PY - 0.2, TOP);
  collide(HALL.x1, 0.5, FOYER_Z0, 28, PY - 0.2, TOP);
  collide(HALL.x0, HALL.x1, HALL.z1, 28, PY - 0.2, TOP);
  // The glass front, with its door.
  collide(-20.5, -12.2, FOYER_Z0 - 0.4, FOYER_Z0 + 0.2, PY - 0.2, TOP);
  collide(-7.8, 0.5, FOYER_Z0 - 0.4, FOYER_Z0 + 0.2, PY - 0.2, TOP);
  // Walls (visible from inside and through the glass).
  const T = 0.3;
  solid(wood, HALL.x0 - T, HALL.x0, FOYER_Z0, HALL.z1, PY, TOP, false);
  solid(wood, HALL.x1, HALL.x1 + T, FOYER_Z0, HALL.z1, PY, TOP, false);
  solid(wood, HALL.x0, HALL.x1, HALL.z1, HALL.z1 + T, PY, TOP, false);
  // The wall between the foyer and the hall, two doors wide.
  solid(wood, HALL.x0, -12, HALL.z0 - T, HALL.z0, PY, TOP);
  solid(wood, -8, HALL.x1, HALL.z0 - T, HALL.z0, PY, TOP);
  solid(wood, -12, -8, HALL.z0 - T, HALL.z0, PY + 3.6, TOP);
  // Ceiling over hall and foyer.
  solid(ceiling, HALL.x0 - T, HALL.x1 + T, FOYER_Z0, HALL.z1 + T, TOP, TOP + 0.4);
  // Floor: a warm carpet over the granite.
  solid(mat(new THREE.MeshStandardMaterial({ color: 0x5a1a22, roughness: 1, emissive: 0x2a080c, emissiveIntensity: 0.5 })), HALL.x0, HALL.x1, FOYER_Z0, HALL.z1, PY - 0.05, PY + 0.02, false);
  // The stage.
  solid(stageMat, HALL.x0, HALL.x1, STAGE_Z0, HALL.z1, PY, PY + STAGE_H);
  // The rows of seats rise toward the back, with an aisle either side.
  {
    const seatGeos: THREE.BufferGeometry[] = [];
    for (let i = 0; i < ROWS; i++) {
      const z1 = FRONT_ROW_Z - i * ROW_D;
      const z0 = z1 - ROW_D;
      const top = PY + (i + 1) * ROW_RISE;
      solid(wood, SEAT_X0, SEAT_X1, z0, z1, PY, top);
      for (let x = SEAT_X0 + 0.32; x < SEAT_X1 - 0.2; x += 0.6) {
        seatGeos.push(new THREE.BoxGeometry(0.5, 0.14, 0.46).translate(x, top + 0.42, z0 + 0.5));
        seatGeos.push(new THREE.BoxGeometry(0.5, 0.62, 0.1).translate(x, top + 0.66, z0 + 0.22));
        seatGeos.push(new THREE.BoxGeometry(0.08, 0.4, 0.4).translate(x - 0.29, top + 0.2, z0 + 0.5));
      }
    }
    // From the doors, steps climb to the back row, so you come in at the top
    // and walk down toward the orchestra, as in any concert hall.
    const backZ = FRONT_ROW_Z - ROWS * ROW_D;
    const n = ROWS;
    const d = (backZ - (HALL.z0 + 0.4)) / n;
    for (let i = 0; i < n; i++) {
      const z0 = HALL.z0 + 0.4 + i * d;
      solid(wood, SEAT_X0, SEAT_X1, z0, z0 + d + 0.01, PY, PY + (i + 1) * ROW_RISE);
    }
    const seats = new THREE.Mesh(geo(mergeGeometries(seatGeos)!), seatMat);
    seatGeos.forEach((g) => g.dispose());
    group.add(seats);
  }
  // The organ over the stage: a wooden case and a fan of gold pipes.
  {
    solid(wood, -14.6, -5.4, HALL.z1 - 1.2, HALL.z1, PY + STAGE_H, PY + 3.2, false);
    const pipes: THREE.BufferGeometry[] = [];
    const n = low ? 15 : 27;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const x = -14.2 + u * 8.4;
      const h = 2.2 + 3.6 * Math.pow(Math.sin(u * Math.PI), 1.4) + (i % 2) * 0.5;
      pipes.push(new THREE.CylinderGeometry(0.13, 0.13, h, 8).translate(x, PY + 3.2 + h / 2, HALL.z1 - 0.5));
    }
    group.add(new THREE.Mesh(geo(mergeGeometries(pipes)!), gold));
    pipes.forEach((g) => g.dispose());
  }
  // Acoustic rings hanging over the orchestra.
  {
    const rings: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const r = i === 0 ? 0 : 2.6;
      rings.push(new THREE.TorusGeometry(0.85, 0.14, 6, 18).rotateX(Math.PI / 2).translate(COND.x + Math.cos(a) * r, PY + 7.2, 18.4 + Math.sin(a) * r * 0.8));
    }
    const ringMesh = new THREE.Mesh(geo(mergeGeometries(rings)!), ringMat);
    rings.forEach((g) => g.dispose());
    ringMesh.userData.noSnow = true;
    group.add(ringMesh);
  }

  // ---- Roofs you can land on --------------------------------------------------------
  // Each sail becomes a field of columns whose tops follow its curve, so a
  // jetpack or a glider can set you down on the tiles. A column reaches down
  // to its lowest neighbour, so there is no gap to slip into under a steep
  // part. Over the Concert Hall they stop at its ceiling, so the hall itself
  // is untouched.
  {
    const CX = 1.4;
    const CZ = 1.6;
    const hallLid = PY + HALL_H + 0.4;
    const v = new THREE.Vector3();
    for (const sp of SHELLS) {
      const x0 = -sp.W - CX;
      const nx = Math.ceil((2 * sp.W + 2 * CX) / CX);
      const zMin = -sp.D - CZ;
      const zMax = 0.12 * sp.H + CZ;
      const nz = Math.ceil((zMax - zMin) / CZ);
      const top = new Float32Array(nx * nz).fill(-1);
      for (let j = 0; j <= 120; j++) {
        const sv = Math.pow(j / 120, 1.25) * 0.999;
        for (let i = 0; i <= 160; i++) {
          shellPoint(sp.W, sp.H, sp.D, i / 160, sv, v);
          const ci = Math.floor((v.x - x0) / CX);
          const cj = Math.floor((v.z - zMin) / CZ);
          if (ci < 0 || ci >= nx || cj < 0 || cj >= nz) continue;
          const k = cj * nx + ci;
          if (v.y > top[k]) top[k] = v.y;
        }
      }
      const at = (i: number, j: number) => (i < 0 || i >= nx || j < 0 || j >= nz ? 0 : Math.max(0, top[j * nx + i]));
      const floor = sp.row === "a" ? hallLid : PY - 0.2;
      for (let j = 0; j < nz; j++) {
        for (let i = 0; i < nx; i++) {
          const t = top[j * nx + i];
          if (t < 0.6) continue;
          const h = PY + t;
          if (h < floor + 0.3) continue;
          // In front of the mouth the sail is only a lip leaning out.
          const lip = zMin + j * CZ > 0.2;
          let base = lip ? h - 1.2 : PY + Math.min(at(i - 1, j), at(i + 1, j), at(i, j - 1), at(i, j + 1)) - 0.3;
          base = Math.max(floor, Math.min(base, h - 0.6));
          // Shell frame to podium frame.
          const ax = sp.x + sp.dir * (x0 + i * CX);
          const bx = sp.x + sp.dir * (x0 + (i + 1) * CX);
          const az = sp.z + sp.dir * (zMin + j * CZ);
          const bz = sp.z + sp.dir * (zMin + (j + 1) * CZ);
          collide(Math.min(ax, bx), Math.max(ax, bx), Math.min(az, bz), Math.max(az, bz), base, h);
        }
      }
    }
  }

  // ---- The orchestra -----------------------------------------------------------
  const stageY = PY + STAGE_H;
  const SKIN = [0xf1c7a5, 0xc99067, 0x8d5a3b, 0xe8b48a, 0x6b4229];
  const HAIR = [0x2a1d15, 0x5a3a20, 0xb08a4a, 0x111111, 0x8a8a8a];
  const body: THREE.BufferGeometry[] = [];
  const hats: THREE.BufferGeometry[] = [];
  const color = (g: THREE.BufferGeometry, c: number) => {
    const col = new THREE.Color(c);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) arr.set([col.r, col.g, col.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    return g;
  };
  const place = (m: THREE.Matrix4, g: THREE.BufferGeometry, c: number, into = body) => {
    const ng = g.index ? g.toNonIndexed() : g;
    if (ng !== g) g.dispose();
    ng.deleteAttribute("uv");
    ng.applyMatrix4(m);
    into.push(color(ng, c));
  };
  interface Player {
    bow: THREE.Object3D;
    kind: "violin" | "cello" | "bass" | "horn";
    phase: number;
  }
  const players: Player[] = [];
  const bowMat = mat(new THREE.MeshStandardMaterial({ color: 0xf0e6d0, emissive: 0xf0e6d0, emissiveIntensity: 0.3 }));
  const bowGeo = geo(new THREE.BoxGeometry(0.02, 0.02, 0.66));
  const BLACK = 0x17171d;
  const WOOD = 0x7a3f17;
  const seated = (x: number, z: number, yaw: number, kind: Player["kind"], k: number) => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, stageY, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(1, 1, 1));
    const at = (gx: number, gy: number, gz: number, rx = 0, ry = 0, rz = 0) =>
      m.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(gx, gy, gz), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
    place(at(0, 0.23, -0.05), new THREE.BoxGeometry(0.46, 0.46, 0.46), 0x262626);
    place(at(0, 0.8, -0.05), new THREE.BoxGeometry(0.42, 0.58, 0.26), BLACK);
    place(at(0, 0.88, 0.085), new THREE.BoxGeometry(0.14, 0.34, 0.02), 0xf4f4f4);
    place(at(0, 0.52, 0.18), new THREE.BoxGeometry(0.38, 0.14, 0.46), BLACK);
    place(at(0, 0.26, 0.4), new THREE.BoxGeometry(0.36, 0.5, 0.14), BLACK);
    place(at(0, 1.25, -0.03), new THREE.SphereGeometry(0.15, 10, 8), SKIN[k % SKIN.length]);
    place(at(0, 1.3, -0.07), new THREE.SphereGeometry(0.152, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), HAIR[(k * 3) % HAIR.length]);
    // Upper arms.
    place(at(-0.27, 0.86, 0.02, 0.5), new THREE.BoxGeometry(0.11, 0.42, 0.11), BLACK);
    place(at(0.27, 0.86, 0.02, 0.5), new THREE.BoxGeometry(0.11, 0.42, 0.11), BLACK);
    // A Christmas hat for every player, shown in December.
    place(at(0, 1.5, -0.05, -0.2), new THREE.ConeGeometry(0.15, 0.36, 10), 0xd21f2c, hats);
    place(at(0, 1.38, -0.05), new THREE.TorusGeometry(0.15, 0.04, 6, 12).rotateX(Math.PI / 2), 0xffffff, hats);
    place(at(0.02, 1.68, -0.12), new THREE.SphereGeometry(0.055, 8, 6), 0xffffff, hats);

    const bowPivot = new THREE.Group();
    const bow = new THREE.Mesh(bowGeo, bowMat);
    bowPivot.add(bow);
    if (kind === "violin") {
      place(at(-0.16, 1.07, 0.18, 0.2, 0.5, 1.1), new THREE.BoxGeometry(0.11, 0.05, 0.36), WOOD);
      bowPivot.position.set(0.22, 1.0, 0.25);
      bow.position.set(-0.1, 0, 0.1);
      bow.rotation.y = 1.1;
    } else if (kind === "cello") {
      place(at(0, 0.55, 0.5), new THREE.BoxGeometry(0.36, 0.7, 0.2), WOOD);
      place(at(0, 1.05, 0.5), new THREE.BoxGeometry(0.06, 0.45, 0.05), 0x2a1a10);
      bowPivot.position.set(0, 0.6, 0.66);
      bow.rotation.y = Math.PI / 2;
    } else if (kind === "bass") {
      place(at(0.1, 0.8, 0.45, 0, 0, 0.1), new THREE.BoxGeometry(0.5, 1.0, 0.26), WOOD);
      place(at(0.14, 1.55, 0.45, 0, 0, 0.1), new THREE.BoxGeometry(0.07, 0.7, 0.06), 0x2a1a10);
      bowPivot.position.set(0.05, 0.75, 0.66);
      bow.rotation.y = Math.PI / 2;
    } else {
      place(at(0, 1.0, 0.3, Math.PI / 2), new THREE.TorusGeometry(0.17, 0.045, 6, 16), 0xe0b450);
      place(at(0.12, 1.06, 0.36, 0, 0, -0.6), new THREE.ConeGeometry(0.12, 0.26, 10, 1, true), 0xe0b450);
      bow.visible = false;
    }
    const holder = new THREE.Group();
    holder.position.set(x, stageY, z);
    holder.rotation.y = yaw;
    holder.add(bowPivot);
    group.add(holder);
    players.push({ bow: bowPivot, kind, phase: k * 0.37 });
  };
  {
    const arcs: Array<{ r: number; n: number; kind: Player["kind"]; lift: number }> = [
      { r: 2.0, n: 4, kind: "violin", lift: 0 },
      { r: 3.3, n: 6, kind: "violin", lift: 0 },
      { r: 4.6, n: 6, kind: "cello", lift: 0 },
      { r: 5.8, n: 5, kind: "bass", lift: 0 },
    ];
    let k = 0;
    for (const arc of arcs) {
      for (let i = 0; i < arc.n; i++) {
        const a = -1.1 + (2.2 * (i + 0.5)) / arc.n;
        const x = COND.x + Math.sin(a) * arc.r;
        const z = COND.z + Math.cos(a) * arc.r;
        const kind = arc.kind === "bass" && i % 2 === 1 ? "horn" : arc.kind;
        seated(x, z, Math.atan2(COND.x - x, COND.z - z), kind, k++);
      }
    }
  }
  // Risers for the back two arcs, so the cellos and basses show over the violins.
  const orchestra = new THREE.Mesh(geo(mergeGeometries(body)!), people);
  body.forEach((g) => g.dispose());
  group.add(orchestra);
  const hatMesh = new THREE.Mesh(geo(mergeGeometries(hats)!), people);
  hats.forEach((g) => g.dispose());
  hatMesh.visible = false;
  group.add(hatMesh);

  // The conductor, on a little podium, back to the audience.
  const conductor = new THREE.Group();
  conductor.position.set(COND.x, stageY, COND.z - 0.6);
  {
    const parts: THREE.BufferGeometry[] = [];
    const p = (g: THREE.BufferGeometry, c: number, x: number, y: number, z: number) => {
      const ng = g.index ? g.toNonIndexed() : g;
      if (ng !== g) g.dispose();
      ng.deleteAttribute("uv");
      ng.translate(x, y, z);
      parts.push(color(ng, c));
    };
    p(new THREE.BoxGeometry(0.9, 0.25, 0.9), 0x3a2a20, 0, 0.125, 0);
    p(new THREE.BoxGeometry(0.16, 0.8, 0.18), BLACK, -0.12, 0.65, 0);
    p(new THREE.BoxGeometry(0.16, 0.8, 0.18), BLACK, 0.12, 0.65, 0);
    p(new THREE.BoxGeometry(0.46, 0.66, 0.28), BLACK, 0, 1.38, 0);
    // Tails.
    p(new THREE.BoxGeometry(0.4, 0.4, 0.06), BLACK, 0, 0.95, -0.15);
    p(new THREE.BoxGeometry(0.11, 0.5, 0.11), BLACK, -0.29, 1.4, 0);
    p(new THREE.SphereGeometry(0.16, 10, 8), SKIN[0], 0, 1.88, 0);
    p(new THREE.SphereGeometry(0.17, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), 0xdedede, 0, 1.93, -0.03);
    const torso = new THREE.Mesh(geo(mergeGeometries(parts)!), people);
    parts.forEach((g) => g.dispose());
    conductor.add(torso);
  }
  const batonArm = new THREE.Group();
  batonArm.position.set(0.29, 1.62, 0);
  {
    const arm = new THREE.Mesh(geo(new THREE.BoxGeometry(0.11, 0.11, 0.5).translate(0, 0, 0.25)), mat(new THREE.MeshStandardMaterial({ color: BLACK })));
    const baton = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.008, 0.012, 0.42, 5).rotateX(Math.PI / 2).translate(0, 0, 0.7)), bowMat);
    batonArm.add(arm, baton);
  }
  conductor.add(batonArm);
  group.add(conductor);

  // A tree on stage for Christmas.
  const tree = new THREE.Group();
  {
    const green = mat(new THREE.MeshStandardMaterial({ color: 0x1d6b33, emissive: 0x0c3318, emissiveIntensity: 0.5 }));
    for (let i = 0; i < 3; i++) {
      const c = new THREE.Mesh(geo(new THREE.ConeGeometry(1.0 - i * 0.25, 1.3, 10)), green);
      c.position.y = 0.9 + i * 0.75;
      tree.add(c);
    }
    const star = new THREE.Mesh(geo(new THREE.OctahedronGeometry(0.2)), gold);
    star.position.y = 3.15;
    tree.add(star);
    tree.position.set(HALL.x0 + 1.4, stageY, STAGE_Z0 + 1.2);
    tree.visible = false;
    group.add(tree);
  }

  // ---- The audience -------------------------------------------------------------
  // About two seats in three are taken. Two halves, so the applause ripples.
  const audGeos: [THREE.BufferGeometry[], THREE.BufferGeometry[]] = [[], []];
  {
    const CLOTHES = [0x2b3a67, 0x8a1c2b, 0x1f5a44, 0x3a3a3a, 0x6b4a8a, 0xc9a227, 0x225f8a, 0x7a2f1a, 0xe7e2d6];
    let seed = 1234567;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const m = new THREE.Matrix4();
    for (let i = 0; i < ROWS; i++) {
      const z1 = FRONT_ROW_Z - i * ROW_D;
      const z0 = z1 - ROW_D;
      const top = PY + (i + 1) * ROW_RISE;
      for (let x = SEAT_X0 + 0.32; x < SEAT_X1 - 0.2; x += 0.6) {
        if (rand() > 0.64) continue;
        // Keep the seat the camera takes when you sit down.
        if (i >= 4 && i <= 6 && Math.abs(x - COND.x) < 1.1) continue;
        const into = audGeos[rand() < 0.5 ? 0 : 1];
        const cloth = CLOTHES[Math.floor(rand() * CLOTHES.length)];
        const zc = z0 + 0.42;
        place(m.makeTranslation(x, top + 0.86, zc), new THREE.BoxGeometry(0.38, 0.5, 0.24), cloth, into);
        place(m.makeTranslation(x, top + 0.56, zc + 0.2), new THREE.BoxGeometry(0.36, 0.13, 0.42), cloth, into);
        place(m.makeTranslation(x, top + 1.25, zc), new THREE.SphereGeometry(0.14, 8, 6), SKIN[Math.floor(rand() * SKIN.length)], into);
        place(m.makeTranslation(x, top + 1.3, zc - 0.03), new THREE.SphereGeometry(0.145, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), HAIR[Math.floor(rand() * HAIR.length)], into);
      }
    }
  }
  const audience = audGeos.map((list) => {
    const mesh = new THREE.Mesh(geo(mergeGeometries(list)!), people);
    list.forEach((g) => g.dispose());
    group.add(mesh);
    return mesh;
  });

  // ---- The soprano ------------------------------------------------------------------
  // She walks on for the arias, front of the stage beside the conductor.
  const diva = new THREE.Group();
  diva.position.set(COND.x + 2.7, stageY, STAGE_Z0 + 0.9);
  diva.rotation.y = Math.PI;
  const divaArms: THREE.Object3D[] = [];
  {
    const parts: THREE.BufferGeometry[] = [];
    const m = new THREE.Matrix4();
    const GOWN = 0xb0122e;
    place(m.makeTranslation(0, 0.68, 0), new THREE.ConeGeometry(0.62, 1.36, 14), GOWN, parts);
    place(m.makeTranslation(0, 1.5, 0), new THREE.BoxGeometry(0.36, 0.42, 0.22), GOWN, parts);
    place(m.makeTranslation(0, 1.76, 0), new THREE.CylinderGeometry(0.06, 0.07, 0.12, 8), SKIN[1], parts);
    place(m.makeTranslation(0, 1.92, 0), new THREE.SphereGeometry(0.15, 10, 8), SKIN[1], parts);
    place(m.makeTranslation(0, 2.0, -0.04), new THREE.SphereGeometry(0.16, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), HAIR[0], parts);
    place(m.makeTranslation(0, 2.08, -0.16), new THREE.SphereGeometry(0.1, 8, 6), HAIR[0], parts);
    // A rose in her hair.
    place(m.makeTranslation(0.13, 2.02, -0.02), new THREE.SphereGeometry(0.05, 6, 5), 0xff3355, parts);
    const body = new THREE.Mesh(geo(mergeGeometries(parts)!), people);
    parts.forEach((g) => g.dispose());
    diva.add(body);
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.22, 1.66, 0);
      const armParts: THREE.BufferGeometry[] = [];
      place(m.makeTranslation(0, -0.27, 0), new THREE.BoxGeometry(0.09, 0.54, 0.09), SKIN[1], armParts);
      const arm = new THREE.Mesh(geo(mergeGeometries(armParts)!), people);
      armParts.forEach((g) => g.dispose());
      pivot.add(arm);
      pivot.userData.side = side;
      diva.add(pivot);
      divaArms.push(pivot);
    }
    // A soft spotlight on her.
    const beamMat = mat(new THREE.MeshBasicMaterial({ color: 0xfff1d0, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    const beam = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.25, 1.1, HALL_H - STAGE_H - 0.2, 16, 1, true)), beamMat);
    beam.position.y = (HALL_H - STAGE_H - 0.2) / 2;
    beam.userData.noSnow = true;
    diva.add(beam);
  }
  diva.visible = false;
  group.add(diva);

  // ---- People out for a stroll round the promenade ------------------------------
  const R_WALK = PROM_HALF - 3.2;
  const Z_FRONT = PROM_Z0 + 2.5;
  const legs = [POD_RECT_Z1 - Z_FRONT, Math.PI * R_WALK, POD_RECT_Z1 - Z_FRONT, 2 * R_WALK];
  const LOOP = legs.reduce((a, b) => a + b, 0);
  /** Where on the loop, `u` metres round from the city-side west corner. */
  const walkAt = (u: number, out: THREE.Vector3) => {
    let d = ((u % LOOP) + LOOP) % LOOP;
    if (d < legs[0]) return out.set(-R_WALK, PROM_Y, Z_FRONT + d);
    d -= legs[0];
    if (d < legs[1]) {
      const a = Math.PI - d / R_WALK;
      return out.set(Math.cos(a) * R_WALK, PROM_Y, POD_RECT_Z1 + Math.sin(a) * R_WALK);
    }
    d -= legs[1];
    if (d < legs[2]) return out.set(R_WALK, PROM_Y, POD_RECT_Z1 - d);
    d -= legs[2];
    return out.set(R_WALK - d, PROM_Y, Z_FRONT);
  };
  interface Walker {
    g: THREE.Group;
    u: number;
    speed: number;
    side: number;
  }
  const walkers: Walker[] = [];
  {
    const COATS = [0x2f4d7a, 0xa23b2a, 0x3d6b3a, 0xd6b25a, 0x5b3d7a, 0x2a2a2a, 0xe6dccb, 0x7a5236];
    const m = new THREE.Matrix4();
    const n = low ? 8 : 14;
    for (let i = 0; i < n; i++) {
      const parts: THREE.BufferGeometry[] = [];
      const coat = COATS[i % COATS.length];
      const kid = i % 5 === 3;
      const k = kid ? 0.62 : 1;
      place(m.makeTranslation(-0.1 * k, 0.42 * k, 0), new THREE.BoxGeometry(0.14 * k, 0.84 * k, 0.16 * k), 0x2a2a35, parts);
      place(m.makeTranslation(0.1 * k, 0.42 * k, 0), new THREE.BoxGeometry(0.14 * k, 0.84 * k, 0.16 * k), 0x2a2a35, parts);
      place(m.makeTranslation(0, 1.12 * k, 0), new THREE.BoxGeometry(0.42 * k, 0.62 * k, 0.26 * k), coat, parts);
      place(m.makeTranslation(0, 1.58 * k, 0), new THREE.SphereGeometry(0.15 * k, 8, 6), SKIN[i % SKIN.length], parts);
      place(m.makeTranslation(0, 1.63 * k, -0.02), new THREE.SphereGeometry(0.155 * k, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), HAIR[(i * 2) % HAIR.length], parts);
      // A few carry an ice cream.
      if (i % 4 === 1) place(m.makeTranslation(0.26 * k, 1.05 * k, 0.12), new THREE.ConeGeometry(0.05, 0.16, 6).rotateX(Math.PI), 0xd9a55b, parts);
      const g = new THREE.Group();
      g.add(new THREE.Mesh(geo(mergeGeometries(parts)!), people));
      parts.forEach((pg) => pg.dispose());
      group.add(g);
      // Pairs walk together; some go the other way round.
      const prev = walkers[i - 1];
      if (i % 3 === 1 && prev) {
        walkers.push({ g, u: prev.u, speed: prev.speed, side: 0.8 });
      } else {
        const dir = i % 4 === 2 ? -1 : 1;
        walkers.push({ g, u: (i / n) * LOOP, speed: dir * (1.05 + (i % 5) * 0.12), side: 0 });
      }
    }
  }
  const wp = new THREE.Vector3();
  const wq = new THREE.Vector3();

  // ---- State ----------------------------------------------------------------------
  const music = createOperaMusic();
  let mutedNow = false;
  let christmasNow = false;
  let inside = false;
  let inHallNow = false;
  let seatedNow = false;
  const seatAt = new THREE.Vector3();
  let clock = 0;
  let glow = 0;
  let levelNow = 0;

  const local = (p: THREE.Vector3) => ({ x: p.x - OX, z: p.z - OZ });
  const containsP = (p: THREE.Vector3) => {
    const l = local(p);
    return l.x > HALL.x0 && l.x < HALL.x1 && l.z > FOYER_Z0 - 0.4 && l.z < HALL.z1 && p.y > PY - 1 && p.y < PY + HALL_H;
  };
  const hallP = (p: THREE.Vector3) => {
    const l = local(p);
    return l.x > HALL.x0 && l.x < HALL.x1 && l.z > HALL.z0 && l.z < STAGE_Z0 && p.y > PY - 1 && p.y < PY + HALL_H;
  };

  const entrance = new THREE.Vector3(OX, PROM_Y, OZ + PROM_Z0 - 18);
  const spawn = new THREE.Vector3(OX + COND.x, PY + 5 * ROW_RISE + 1, OZ + FRONT_ROW_Z - 4.5 * ROW_D);

  const snowMaterials = [shellMatA, shellMatB, rimMat, granite, graniteDark, paving];

  const night = new THREE.Color();
  const pastel = (h: number) => night.setHSL(((h % 1) + 1) % 1, 0.55, 0.62);

  return {
    group,
    boxes,
    entrance,
    spawn,
    snowMaterials,
    contains: containsP,
    inHall: hallP,
    toggleSeat(p) {
      if (seatedNow) {
        seatedNow = false;
        return;
      }
      if (!hallP(p)) return;
      seatedNow = true;
      seatAt.copy(p);
    },
    cameraShot(aspect = 16 / 9) {
      if (!seatedNow) return null;
      const row = 5;
      const eye = new THREE.Vector3(OX + COND.x, PY + (row + 1) * ROW_RISE + 1.3, OZ + FRONT_ROW_Z - row * ROW_D - 0.4);
      const look = new THREE.Vector3(OX + COND.x, stageY + 1.6, OZ + 18.5);
      const dist = look.distanceTo(eye);
      const fitW = 2 * Math.atan(14 / 2 / dist / Math.max(0.3, aspect));
      const fov = Math.max(52, (fitW * 180) / Math.PI);
      return { eye, look, fov: Math.min(fov, 100) };
    },
    ui() {
      const st = operaAt(Date.now() / 1000, christmasNow);
      return {
        inside,
        inHall: inHallNow,
        seated: seatedNow,
        canSit: inHallNow && !seatedNow,
        title: st.piece.title,
        composer: st.piece.composer,
        applause: st.applause,
        next: st.next.title,
        nextComposer: st.next.composer,
        at: st.applause ? -st.at : st.at,
        length: pieceSeconds(st.piece),
        needsTap: levelNow > 0.12 && music.blocked() && !mutedNow,
      };
    },
    sound: () => ({ level: levelNow, meter: music.meter(), blocked: music.blocked() }),
    setMuted(m) {
      mutedNow = m;
      music.setMuted(m);
    },
    update(dt, player, o) {
      clock += dt;
      mutedNow = o.muted;
      music.setMuted(o.muted);
      if (o.christmas !== christmasNow) {
        christmasNow = o.christmas;
        music.setChristmas(christmasNow);
        hatMesh.visible = christmasNow;
        tree.visible = christmasNow;
      }
      inside = containsP(player);
      inHallNow = hallP(player);
      if (seatedNow && (!inHallNow || Math.hypot(player.x - seatAt.x, player.z - seatAt.z) > 0.6)) seatedNow = false;

      // How loud: the whole thing inside, a murmur through the glass outside.
      const l = local(player);
      const d = Math.hypot(Math.max(0, HALL.x0 - l.x, l.x - HALL.x1), Math.max(0, FOYER_Z0 - l.z, l.z - HALL.z1));
      // Outside it carries across the steps, the promenade and up on the
      // sails, the way a hall with its doors open does on a summer night.
      levelNow = inside ? 1 : Math.max(0, 1 - d / 30) * 0.5; // the steps, not the block (Jack, Dec 4)
      music.setLevel(levelNow);

      const st = operaAt(Date.now() / 1000, christmasNow);
      const beat = st.beat;
      const playing = !st.applause;
      // The sails breathe on the beat at night.
      const pulse = playing ? Math.pow(1 - (beat % 1), 3) : 0;

      // Night: floodlit sails, the glass glowing, the lamps on.
      glow += ((o.night ? 1 : 0) - glow) * Math.min(1, dt * 0.8);
      glassMat.emissiveIntensity = 0.02 + glow * 0.9;
      band.emissiveIntensity = 0.04 + glow * 0.5;
      lampGlobe.emissiveIntensity = 0.2 + glow * 1.6;
      if (glow > 0.01) {
        // A slow wash of colour across the sails, red and green in December.
        if (christmasNow) {
          const flip = Math.floor(clock / 6) % 2 === 0;
          shellMatA.emissive.set(flip ? 0xd42a35 : 0x1f9a4a);
          shellMatB.emissive.set(flip ? 0x1f9a4a : 0xd42a35);
        } else {
          shellMatA.emissive.copy(pastel(clock / 90));
          shellMatB.emissive.copy(pastel(clock / 90 + 0.33));
        }
        shellMatA.emissiveIntensity = shellMatB.emissiveIntensity = glow * (0.28 + pulse * 0.1);
      } else {
        shellMatA.emissiveIntensity = shellMatB.emissiveIntensity = 0;
      }

      // The orchestra, only worth animating when somebody can see it.
      if (Math.hypot(l.x - COND.x, l.z - 10) > 140) return;

      // Strollers on the promenade.
      for (const w of walkers) {
        w.u += w.speed * dt;
        walkAt(w.u, wp);
        walkAt(w.u + Math.sign(w.speed) * 0.5, wq);
        const hx = wq.x - wp.x;
        const hz = wq.z - wp.z;
        const len = Math.hypot(hx, hz) || 1;
        // A partner walks beside, on the outside.
        w.g.position.set(wp.x - (hz / len) * w.side * Math.sign(w.speed), wp.y + Math.abs(Math.sin(w.u * 3.2)) * 0.05, wp.z + (hx / len) * w.side * Math.sign(w.speed));
        w.g.rotation.y = Math.atan2(hx, hz);
      }
      if (Math.hypot(l.x - COND.x, l.z - 10) > 90) return;

      // The audience: on their feet and clapping between pieces.
      audience.forEach((a, i) => {
        a.position.y = playing ? 0 : 0.1 + Math.abs(Math.sin(clock * 9 + i * 1.7)) * 0.06;
      });
      // The soprano comes on for the arias and takes a bow in the applause.
      diva.visible = !!st.piece.singer;
      if (diva.visible) {
        if (playing) {
          const lift = 0.35 + 0.55 * Math.pow(Math.sin((beat / 8) * Math.PI), 2);
          for (const a of divaArms) a.rotation.set(-0.3 - lift * 0.6, 0, a.userData.side * (0.25 + lift));
          diva.rotation.x = 0;
          diva.rotation.y = Math.PI + Math.sin(beat * 0.4) * 0.25;
        } else {
          for (const a of divaArms) a.rotation.set(0, 0, a.userData.side * 0.15);
          diva.rotation.y = Math.PI;
        }
      }
      for (const p of players) {
        if (p.kind === "horn") continue;
        const stroke = playing ? Math.sin((beat + p.phase) * Math.PI) : 0;
        if (p.kind === "violin") p.bow.rotation.y = stroke * 0.45;
        else p.bow.position.x = stroke * 0.22;
      }
      // Conducting a four-beat pattern; bowing to the hall in the applause.
      if (playing) {
        const b = beat % 4;
        const ph = (beat % 1) * Math.PI;
        conductor.rotation.set(0, 0, 0);
        batonArm.rotation.x = -0.3 - Math.sin(ph) * 0.5;
        batonArm.rotation.y = b < 1 ? 0 : b < 2 ? 0.5 : b < 3 ? -0.5 : 0.1;
      } else {
        const t = (-st.at) / 8; // 1 -> 0 through the applause
        conductor.rotation.y = Math.PI;
        conductor.rotation.x = t > 0.3 && t < 0.8 ? 0.45 : 0;
        batonArm.rotation.set(0.6, 0, 0);
      }
    },
    dispose() {
      music.dispose();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}
