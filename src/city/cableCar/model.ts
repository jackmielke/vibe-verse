/**
 * A Vibe Hill cable car: the classic San Francisco shape, made of boxes.
 * Open-ended at both ends with outward benches and brass poles, an enclosed
 * cabin in the middle with a clerestory roof, maroon and cream with gold
 * lining, running boards to hang off, a bell on the roof.
 *
 * Local frame: forward +z, x across, y up, origin on the rails at the
 * car's middle. Two meshes (paint and glass) plus a glowing headlight
 * sprite each end and the name boards.
 */
import * as THREE from "three";
import { CAR } from "./layout";
import { Kit } from "./kit";

const MAROON = 0x7c1c2a;
const CREAM = 0xf0e2c0;
const GOLD = 0xd8a845;
const WOOD = 0xa36a3d;
const DARK = 0x1c1a1a;
const BRASS = 0xc9a352;
const ROOF = 0xe8dcc0;

export interface CableCarModel {
  /** Yawed and positioned by the caller. */
  group: THREE.Group;
  /** Pitched by the caller (the body leans with the hill). */
  body: THREE.Group;
  setNight(n: number): void;
  dispose(): void;
}

function nameBoard(no: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f3e6c4";
  g.fillRect(0, 0, 512, 64);
  g.strokeStyle = "#7c1c2a";
  g.lineWidth = 6;
  g.strokeRect(4, 4, 504, 56);
  g.fillStyle = "#7c1c2a";
  g.font = "bold 38px Georgia, 'Times New Roman', serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(`VIBE HILL  ·  No. ${no}`, 256, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

let glowTex: THREE.CanvasTexture | null = null;
function glow() {
  if (glowTex) return glowTex;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(255,240,200,1)");
  gr.addColorStop(0.25, "rgba(255,210,140,0.6)");
  gr.addColorStop(1, "rgba(255,200,120,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

export function buildCableCarModel(no: number, opts: { lowDetail?: boolean } = {}): CableCarModel {
  const group = new THREE.Group();
  group.name = `city/cable-car-${no}`;
  const body = new THREE.Group();
  group.add(body);

  const L = CAR.length / 2;
  const W = CAR.width / 2;
  const D = CAR.deckY;
  const C = CAR.cabin;
  const k = new Kit();
  const glass = new Kit();

  // Running gear: the frame, two trucks, eight wheels.
  k.box(-W + 0.15, 0.42, -L + 0.2, W - 0.15, D - 0.08, L - 0.2, DARK);
  for (const tz of [-2.6, 2.6]) {
    k.box(-0.9, 0.18, tz - 0.9, 0.9, 0.48, tz + 0.9, 0x2a2626);
    if (!opts.lowDetail) {
      for (const wx of [-0.62, 0.62])
        for (const wz of [-0.6, 0.6]) {
          const wh = new THREE.CylinderGeometry(0.3, 0.3, 0.12, 10);
          wh.rotateZ(Math.PI / 2);
          wh.translate(wx, 0.3, tz + wz);
          k.add(wh, 0x3a3434);
        }
    }
  }
  // Deck: wood, the length of the car.
  k.box(-W, D - 0.08, -L, W, D, L, WOOD);
  // Running boards along the open ends.
  for (const s of [-1, 1])
    for (const [z0, z1] of [[-L + 0.1, -C - 0.1], [C + 0.1, L - 0.1]] as const) {
      k.box(s * W, 0.5, z0, s * (W + 0.32), 0.56, z1, DARK);
      k.box(s * W, D - 0.3, z0, s * (W + 0.04), D - 0.08, z1, MAROON);
    }

  // The cabin: maroon below the belt, cream above, gold line, windows.
  const belt = D + 0.85;
  const eave = D + 2.0;
  for (const s of [-1, 1]) {
    k.box(s * (W - 0.06), D, -C, s * W, belt, C, MAROON);
    k.box(s * (W - 0.06), belt - 0.03, -C, s * (W + 0.015), belt + 0.05, C, GOLD);
    // Window posts and the strip over the windows.
    for (let i = 0; i <= 4; i++) {
      const z = -C + (i * 2 * C) / 4;
      k.box(s * (W - 0.06), belt, z - 0.07, s * W, eave, z + 0.07, CREAM);
    }
    k.box(s * (W - 0.06), eave - 0.28, -C, s * W, eave, C, CREAM);
    glass.box(s * (W - 0.05), belt + 0.06, -C, s * (W - 0.03), eave - 0.3, C, 0x2b3a44);
  }
  // Bulkheads at each end of the cabin, with a doorway gap in the middle.
  for (const e of [-1, 1]) {
    const z = e * C;
    k.box(-W, D, z - 0.05, -0.45, eave, z + 0.05, CREAM);
    k.box(0.45, D, z - 0.05, W, eave, z + 0.05, CREAM);
    k.box(-0.45, D + 1.95, z - 0.05, 0.45, eave, z + 0.05, CREAM);
    k.box(-W, D, z - 0.06, -0.45, belt, z + 0.06, MAROON);
    k.box(0.45, D, z - 0.06, W, belt, z + 0.06, MAROON);
  }

  // Open ends: the dash, the outward bench, brass poles, the grip lever.
  for (const e of [-1, 1]) {
    const zEnd = e * L;
    // Dash panel across the very end.
    k.box(-W, D, zEnd - e * 0.12, W, D + 0.75, zEnd, MAROON);
    k.box(-W, D + 0.7, zEnd - e * 0.14, W, D + 0.78, zEnd + e * 0.02, GOLD);
    // Outward-facing benches either side of the spine.
    const zb0 = e > 0 ? C + 0.25 : -L + 0.45;
    const zb1 = e > 0 ? L - 0.45 : -C - 0.25;
    for (const s of [-1, 1]) {
      k.box(s * 0.15, D, zb0, s * 0.85, D + 0.45, zb1, WOOD);
      k.box(s * 0.08, D + 0.45, zb0, s * 0.18, D + 1.0, zb1, WOOD);
    }
    // Poles at the corners and along the boards.
    if (!opts.lowDetail) {
      for (const s of [-1, 1])
        for (const z of [e * (C + 0.3), e * ((C + L) / 2), e * (L - 0.2)]) k.post(s * (W - 0.08), z, D, eave, 0.035, BRASS, 6);
    }
    // The gripman's lever (front and back both have one: it is double-ended).
    k.box(-0.05, D, e * (L - 0.9) - 0.04, 0.05, D + 1.15, e * (L - 0.9) + 0.04, 0x444040);
    k.box(-0.09, D + 1.1, e * (L - 0.9) - 0.08, 0.09, D + 1.2, e * (L - 0.9) + 0.08, BRASS);
  }

  // Roof: over the whole car, a clerestory along the middle, maroon edge.
  k.box(-W - 0.1, eave, -L - 0.05, W + 0.1, eave + 0.12, L + 0.05, ROOF);
  k.box(-W - 0.11, eave - 0.02, -L - 0.06, W + 0.11, eave + 0.04, L + 0.06, MAROON);
  k.box(-0.62, eave + 0.12, -L + 0.3, 0.62, eave + 0.42, L - 0.3, ROOF);
  for (const s of [-1, 1]) glass.box(s * 0.63, eave + 0.17, -L + 0.6, s * 0.64, eave + 0.36, L - 0.6, 0x3a4a52);
  // The bell, on the roof at one end.
  k.post(0, L - 1.1, eave + 0.42, eave + 0.6, 0.12, GOLD, 10);

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.15, metalness: 0.3, emissive: 0xffc77a, emissiveIntensity: 0 });
  const paint = new THREE.Mesh(k.build(), mat);
  paint.castShadow = true;
  paint.receiveShadow = true;
  paint.userData.alwaysDraw = true;
  const glazing = new THREE.Mesh(glass.build(), glassMat);
  body.add(paint, glazing);

  // Name boards on the clerestory, both sides.
  const tex = nameBoard(no);
  const boardMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0 });
  const boardGeo = new THREE.PlaneGeometry(3.6, 0.45);
  for (const s of [-1, 1]) {
    const b = new THREE.Mesh(boardGeo, boardMat);
    b.position.set(s * (W + 0.115), eave - 0.14, 0);
    b.rotation.y = s * (Math.PI / 2);
    body.add(b);
  }

  // Headlights: a sprite each end, bright at night.
  const lampMat = new THREE.SpriteMaterial({ map: glow(), color: 0xffe2a8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.25 });
  const lamps: THREE.Sprite[] = [];
  for (const e of [-1, 1]) {
    const s = new THREE.Sprite(lampMat);
    s.position.set(0, D + 0.55, e * (L + 0.08));
    s.scale.setScalar(0.9);
    body.add(s);
    lamps.push(s);
  }

  return {
    group,
    body,
    setNight(n) {
      glassMat.emissiveIntensity = 0.85 * n;
      boardMat.emissiveIntensity = 0.55 * n;
      lampMat.opacity = 0.2 + 0.8 * n;
      for (const s of lamps) s.scale.setScalar(0.7 + 1.1 * n);
    },
    dispose() {
      paint.geometry.dispose();
      glazing.geometry.dispose();
      mat.dispose();
      glassMat.dispose();
      boardGeo.dispose();
      boardMat.dispose();
      tex.dispose();
      lampMat.dispose();
    },
  };
}
