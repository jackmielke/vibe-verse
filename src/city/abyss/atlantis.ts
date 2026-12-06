/**
 * Atlantis: a drowned city in a crater off the carrier's starboard side.
 *
 * Built from Plato's plan, which is the one thing everybody agrees Atlantis
 * looked like: concentric rings of land and water round a central hill with a
 * temple on it. Under the sea the "water" rings are canals of light, so the
 * plan still reads from above, and the whole place is lit by itself — glowing
 * windows, lamps on posts, crystal obelisks — because at sixty metres the sun
 * is nearly gone and emissive is the only light that survives having none.
 *
 * Everything static is merged by material (see kit.ts), so the whole city is
 * a few dozen draw calls, and it is hidden outright unless somebody is under
 * the water near it. The beacon is the exception: a faint column of light
 * from the temple's crystal up through the surface, so you can find the place
 * from the carrier's deck.
 */
import * as THREE from "three";
import { bedHeight } from "@/city/ocean";
import {
  AIR_POCKETS,
  ATLANTIS,
  POSEIDON,
  TEMPLE,
  atlantisAt,
  atlantisFloor,
  craterProfile,
} from "@/city/abyss/layout";
import { Kit, seeded, signTexture, twoSided } from "@/city/abyss/kit";
import { softDot } from "@/city/softDot";

export interface AtlantisWorld {
  group: THREE.Group;
  /** The always-on signpost: beacon and the glow on the surface. */
  beacon: THREE.Group;
  /** Lit materials, for the caustics. */
  materials: THREE.Material[];
  /** Where the Heart of Atlantis floats. */
  heart: THREE.Vector3;
  setHeartTaken(taken: boolean): void;
  update(dt: number, t: number, eye: THREE.Vector3, under: boolean): void;
  setQuality(low: boolean): void;
  dispose(): void;
}

const TAU = Math.PI * 2;
const MARBLE = "#e9e3d2";
const MARBLE_DIM = "#c9c1ad";
const GOLD = "#d8a93f";

/** Shared sway shader for kelp: tips move, roots do not. */
export function kelpMaterial(time: { value: number }, color = "#4f7d3a") {
  const mat = new THREE.MeshStandardMaterial({ color, vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uKelpTime = time;
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "uniform float uKelpTime;\nvoid main() {")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float kelpTip = uv.y * uv.y;
        float kelpPh = position.x * 0.31 + position.z * 0.23;
        transformed.x += sin(uKelpTime * 1.1 + kelpPh) * kelpTip * 1.1;
        transformed.z += cos(uKelpTime * 0.8 + kelpPh * 1.3) * kelpTip * 0.8;`,
      );
  };
  mat.customProgramCacheKey = () => "abyss-kelp";
  return mat;
}

/** A strand of kelp `h` tall at (x, y, z), into the kit's `kelp` batch. */
export function addKelp(kit: Kit, x: number, y: number, z: number, h: number, rnd: () => number) {
  const w = 0.5 + rnd() * 0.5;
  const tint = new THREE.Color("#5f8f3f").lerp(new THREE.Color("#8a7a2a"), rnd() * 0.6);
  for (const ry of [0, Math.PI / 2]) {
    const g = new THREE.PlaneGeometry(w, h, 1, 6);
    g.translate(0, h / 2, 0);
    kit.add("kelp", g, { x, y, z, ry: ry + rnd() }, tint);
  }
}

/** A cluster of coral at (x, y, z). */
export function addCoral(kit: Kit, x: number, y: number, z: number, s: number, rnd: () => number) {
  const palette = ["#ff6f91", "#ff9671", "#ffc75f", "#c34a9c", "#f9f871", "#ff5e5b", "#9b5de5", "#00bbf9"];
  const n = 3 + Math.floor(rnd() * 4);
  for (let i = 0; i < n; i++) {
    const c = palette[Math.floor(rnd() * palette.length)];
    const ox = (rnd() - 0.5) * 2.4 * s;
    const oz = (rnd() - 0.5) * 2.4 * s;
    const kind = rnd();
    if (kind < 0.35) {
      // Brain coral.
      const g = new THREE.IcosahedronGeometry(0.7 * s * (0.6 + rnd() * 0.6), 1);
      kit.add("coral", g, { x: x + ox, y: y + 0.25 * s, z: z + oz, sy: 0.65 }, c);
    } else if (kind < 0.7) {
      // Branching: a few cones leaning out.
      for (let b = 0; b < 4; b++) {
        const g = new THREE.ConeGeometry(0.16 * s, 1.6 * s * (0.6 + rnd() * 0.7), 6);
        g.translate(0, 0.7 * s, 0);
        kit.add("coral", g, { x: x + ox, y, z: z + oz, rx: (rnd() - 0.5) * 0.9, rz: (rnd() - 0.5) * 0.9, ry: rnd() * TAU }, c);
      }
    } else if (kind < 0.85) {
      // Fan.
      const g = new THREE.CircleGeometry(0.9 * s, 10, 0, Math.PI);
      kit.add("coral", g, { x: x + ox, y, z: z + oz, ry: rnd() * TAU }, c);
    } else {
      // Tube sponges.
      for (let b = 0; b < 3; b++) {
        const g = new THREE.CylinderGeometry(0.22 * s, 0.18 * s, 1.2 * s * (0.6 + rnd()), 8, 1, true);
        g.translate(0, 0.5 * s, 0);
        kit.add("coral", g, { x: x + ox + b * 0.35 * s, y, z: z + oz, rz: (rnd() - 0.5) * 0.3 }, c);
      }
    }
  }
}

export function buildAtlantis(opts: { lowDetail?: boolean } = {}): AtlantisWorld {
  const group = new THREE.Group();
  group.name = "atlantis";
  group.visible = false;
  const beacon = new THREE.Group();
  const trash: Array<{ dispose(): void }> = [];
  const rnd = seeded(77);
  const kit = new Kit();
  const ground = (x: number, z: number) => atlantisFloor(x, z) ?? bedHeight(x, z);
  const low = !!opts.lowDetail;

  // ---- Age: moss on everything that faces up, grime and streaks near the
  // ground, blotches of stain, and verdigris eating the gold. Baked into the
  // vertex colours, so it costs nothing at draw time.
  {
    const moss = new THREE.Color("#4d6b3c");
    const algae = new THREE.Color("#3f5f55");
    const grime = new THREE.Color("#3b3a33");
    const verdigris = new THREE.Color("#4f9a86");
    const hash = (x: number, y: number, z: number) => {
      const n = Math.sin(x * 0.83 + z * 1.27) * Math.sin(y * 1.61 - x * 0.37 + z * 0.29) +
        0.5 * Math.sin(x * 2.9 - y * 2.3 + z * 3.1);
      return n * 0.5 + 0.5;
    };
    kit.weather.stone = (x, y, z, _nx, ny, _nz, c) => {
      const f = atlantisFloor(x, z);
      const up = f === null ? 6 : y - f;
      const n = hash(x, y, z);
      // Dulled with age everywhere.
      c.multiplyScalar(0.84 + n * 0.1);
      // Grime rising from the floor, in vertical streaks.
      const streak = 0.5 + 0.5 * Math.sin(x * 3.7 + z * 3.3);
      const low = Math.max(0, 1 - up / (2.5 + streak * 4));
      c.lerp(grime, low * 0.55);
      // Moss on top faces, blotchy.
      if (ny > 0.45) c.lerp(moss, Math.min(0.75, (ny - 0.45) * 1.6) * (0.35 + n * 0.65));
      else if (n > 0.72) c.lerp(algae, (n - 0.72) * 2.2);
    };
    kit.weather.gold = (x, y, z, _nx, ny, _nz, c) => {
      const n = hash(x * 1.3, y * 1.3, z * 1.3);
      // Patchy, so it still reads as gold from a distance.
      const k = Math.max(0, n - 0.6) * 1.6 + (ny > 0.6 ? 0.12 : 0);
      c.lerp(verdigris, Math.min(0.4, k));
    };
  }

  // ---- Materials ----------------------------------------------------------
  const stone = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.05 });
  const gold = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.28, metalness: 0.85, emissive: "#3a2600", emissiveIntensity: 0.6,
  });
  const glow = new THREE.MeshStandardMaterial({
    vertexColors: true, emissive: "#ffffff", emissiveIntensity: 1.25, roughness: 0.4,
  });
  // Emissive driven by vertex colour: the windows, the lamps and the crystals
  // each glow their own colour from one material.
  glow.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      "#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor;",
    );
  };
  glow.customProgramCacheKey = () => "abyss-glow";
  const crystal = new THREE.MeshStandardMaterial({
    vertexColors: true, emissive: "#ffffff", emissiveIntensity: 1.6, roughness: 0.15, metalness: 0.2,
    transparent: true, opacity: 0.92,
  });
  crystal.onBeforeCompile = glow.onBeforeCompile;
  crystal.customProgramCacheKey = () => "abyss-crystal";
  const coral = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, emissive: "#ff4fa0", emissiveIntensity: 0.08 });
  const kelpTime = { value: 0 };
  const kelp = kelpMaterial(kelpTime);
  const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  trash.push(stone, gold, glow, crystal, coral, kelp, terrainMat);

  // ---- Terrain: the crater, as a polar mesh -------------------------------
  {
    const radii: number[] = [];
    for (let r = 0; r <= 140; r += r < 20 ? 2 : r < 100 ? 1.6 : 2.2) radii.push(r);
    const SEG = low ? 96 : 160;
    const verts: number[] = [];
    const cols: number[] = [];
    const idx: number[] = [];
    const sand = new THREE.Color("#6f8f7c");
    const pale = new THREE.Color("#b9b39b");
    const rock = new THREE.Color("#33434a");
    const canal = new THREE.Color("#173640");
    const tmp = new THREE.Color();
    const hAt = (x: number, z: number) => {
      const f = atlantisFloor(x, z);
      // Past the rim, sit just proud of the bay floor so the seam is hidden.
      return f !== null ? f : bedHeight(x, z) + 0.05;
    };
    for (let ri = 0; ri < radii.length; ri++) {
      const r = radii[ri];
      const segs = ri === 0 ? 1 : SEG;
      for (let si = 0; si < segs; si++) {
        const a = (si / SEG) * TAU;
        const x = ATLANTIS.x + Math.sin(a) * r;
        const z = ATLANTIS.z + Math.cos(a) * r;
        const y = hAt(x, z);
        verts.push(x, y, z);
        // Steepness from a neighbour a metre out.
        const yo = hAt(x + Math.sin(a), z + Math.cos(a));
        const steep = Math.min(1, Math.abs(yo - y) / 1.4);
        const inCanal = ATLANTIS.canals.some((c) => Math.abs(r - c.r) < c.w * 0.7);
        tmp.copy(sand);
        if (r < ATLANTIS.hillR + 2) tmp.lerp(pale, 0.8);
        if (inCanal) tmp.copy(canal);
        tmp.lerp(rock, steep * 0.85);
        const v = 1 + 0.08 * Math.sin(x * 0.7 + z * 0.4) + 0.06 * Math.sin(x * 0.13 - z * 0.21);
        cols.push(tmp.r * v, tmp.g * v, tmp.b * v);
      }
    }
    // Index: centre fan, then quads between rings.
    for (let si = 0; si < SEG; si++) idx.push(0, 1 + si, 1 + ((si + 1) % SEG));
    for (let ri = 1; ri < radii.length - 1; ri++) {
      const a0 = 1 + (ri - 1) * SEG;
      const b0 = 1 + ri * SEG;
      for (let si = 0; si < SEG; si++) {
        const s1 = (si + 1) % SEG;
        idx.push(a0 + si, b0 + si, b0 + s1, a0 + si, b0 + s1, a0 + s1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    trash.push(geo);
    const terrain = new THREE.Mesh(geo, terrainMat);
    terrain.name = "atlantis-terrain";
    group.add(terrain);
  }

  // ---- Rivers of light in the canals --------------------------------------
  const riverTex = (() => {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 64;
    const g = c.getContext("2d");
    if (!g) return null;
    g.fillStyle = "#000";
    g.fillRect(0, 0, 256, 64);
    for (let i = 0; i < 60; i++) {
      const y = Math.random() * 64;
      const x = Math.random() * 256;
      const len = 20 + Math.random() * 80;
      const grd = g.createLinearGradient(x, 0, x + len, 0);
      grd.addColorStop(0, "rgba(120,255,240,0)");
      grd.addColorStop(0.5, `rgba(${120 + Math.random() * 100},255,240,${0.4 + Math.random() * 0.5})`);
      grd.addColorStop(1, "rgba(120,255,240,0)");
      g.fillStyle = grd;
      g.fillRect(x, y, len, 1 + Math.random() * 3);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  })();
  if (riverTex) trash.push(riverTex);
  const riverMat = new THREE.MeshBasicMaterial({
    color: "#7af7ff", map: riverTex ?? undefined, transparent: true, opacity: 0.85,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  trash.push(riverMat);
  for (const c of ATLANTIS.canals) {
    const SEG = 128;
    const verts: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    const inner = c.r - c.w * 0.5;
    const outer = c.r + c.w * 0.5;
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * TAU;
      for (const [j, r] of [inner, outer].entries()) {
        const x = ATLANTIS.x + Math.sin(a) * r;
        const z = ATLANTIS.z + Math.cos(a) * r;
        verts.push(x, craterProfile(x, z) + 0.35, z);
        uvs.push((i / SEG) * c.r * 0.25, j);
      }
    }
    for (let i = 0; i < SEG; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    trash.push(g);
    const m = new THREE.Mesh(g, riverMat);
    m.renderOrder = 1;
    group.add(m);
  }

  // ---- The Great Temple on the acropolis ----------------------------------
  const hill = ATLANTIS.hill;
  const AX = ATLANTIS.x;
  const AZ = ATLANTIS.z;
  // Podium: three drums.
  for (let i = 0; i < 3; i++) {
    const r = TEMPLE.podiumR - i * 1.2;
    kit.add("stone", new THREE.CylinderGeometry(r, r + 0.3, 1.2 + (i === 0 ? 4 : 0), 48), {
      x: AX, y: hill + 0.6 + i * 1.2 - (i === 0 ? 2 : 0), z: AZ,
    }, i === 1 ? MARBLE_DIM : MARBLE);
  }
  // Four flights of steps up the podium.
  for (let s = 0; s < 4; s++) {
    const a = (s / 4) * TAU + ATLANTIS.gate;
    for (let k = 0; k < 6; k++) {
      const r = TEMPLE.podiumR + 3 - k * 0.6;
      const [x, z] = [AX + Math.sin(a) * r, AZ + Math.cos(a) * r];
      kit.add("stone", new THREE.BoxGeometry(5, 0.6, 1.2), { x, y: hill + 0.3 + k * 0.6, z, ry: a }, MARBLE);
    }
  }
  const floorY = hill + TEMPLE.podium;
  // Mosaic floor: a gold sunburst ring.
  kit.add("gold", new THREE.RingGeometry(3.2, 3.8, 48), { x: AX, y: floorY + 0.03, z: AZ, rx: -Math.PI / 2 }, GOLD);
  kit.add("gold", new THREE.RingGeometry(6.4, 6.8, 64), { x: AX, y: floorY + 0.03, z: AZ, rx: -Math.PI / 2 }, GOLD);
  // Sixteen columns.
  const COLS = 16;
  for (let i = 0; i < COLS; i++) {
    const a = (i / COLS) * TAU;
    const [x, z] = [AX + Math.sin(a) * TEMPLE.colR, AZ + Math.cos(a) * TEMPLE.colR];
    kit.add("stone", new THREE.CylinderGeometry(0.85, 0.95, 0.6, 16), { x, y: floorY + 0.3, z }, MARBLE);
    kit.add("stone", new THREE.CylinderGeometry(0.55, 0.62, TEMPLE.colH, 16), { x, y: floorY + 0.6 + TEMPLE.colH / 2, z }, MARBLE);
    kit.add("gold", new THREE.CylinderGeometry(0.95, 0.6, 0.7, 16), { x, y: floorY + 0.6 + TEMPLE.colH + 0.35, z }, GOLD);
  }
  const entab = floorY + 0.6 + TEMPLE.colH + 0.7;
  kit.add("stone", new THREE.CylinderGeometry(TEMPLE.colR + 1.2, TEMPLE.colR + 1.2, 1.4, 64, 1, true), { x: AX, y: entab + 0.7, z: AZ }, MARBLE);
  kit.add("stone", new THREE.RingGeometry(TEMPLE.domeR - 0.2, TEMPLE.colR + 1.2, 64), { x: AX, y: entab + 1.4, z: AZ, rx: -Math.PI / 2 }, MARBLE_DIM);
  kit.add("glow", new THREE.TorusGeometry(TEMPLE.colR + 1.25, 0.12, 6, 96), { x: AX, y: entab + 0.25, z: AZ, rx: Math.PI / 2 }, "#55f7ff");
  // The dome, with glowing ribs.
  const domeY = entab + 1.4;
  kit.add("gold", new THREE.SphereGeometry(TEMPLE.domeR, 48, 20, 0, TAU, 0, Math.PI / 2), { x: AX, y: domeY, z: AZ }, GOLD);
  for (let i = 0; i < 12; i++) {
    const rib = new THREE.TorusGeometry(TEMPLE.domeR + 0.05, 0.09, 5, 40, Math.PI / 2);
    kit.add("glow", rib, { x: AX, y: domeY, z: AZ, ry: (i / 12) * TAU, rz: 0 }, "#7ff9ff");
  }
  // Inner ceiling (seen from inside the hall): a dark-blue starry bowl.
  const ceilMat = new THREE.MeshStandardMaterial({ color: "#123a5a", emissive: "#0c2a44", emissiveIntensity: 0.7, side: THREE.BackSide, roughness: 0.9 });
  trash.push(ceilMat);
  const ceilGeo = new THREE.SphereGeometry(TEMPLE.domeR - 0.15, 32, 12, 0, TAU, 0, Math.PI / 2);
  trash.push(ceilGeo);
  const ceil = new THREE.Mesh(ceilGeo, ceilMat);
  ceil.position.set(AX, domeY, AZ);
  group.add(ceil);
  // The spire and its crystal.
  const spireBase = domeY + TEMPLE.domeR - 0.4;
  kit.add("gold", new THREE.CylinderGeometry(0.9, 1.5, 2, 12), { x: AX, y: spireBase + 1, z: AZ }, GOLD);
  kit.add("gold", new THREE.ConeGeometry(0.9, 9, 12), { x: AX, y: spireBase + 6.5, z: AZ }, GOLD);
  const crownY = spireBase + 13;
  const crown = new THREE.Mesh(new THREE.OctahedronGeometry(1.8, 0), crystal);
  crown.geometry.setAttribute("color", new THREE.Float32BufferAttribute(new Array(crown.geometry.getAttribute("position").count).fill(0).flatMap(() => [0.45, 1, 1]), 3));
  crown.position.set(AX, crownY, AZ);
  crown.scale.set(1, 1.6, 1);
  trash.push(crown.geometry);
  group.add(crown);
  const orbiters: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const o = new THREE.Mesh(crown.geometry, crystal);
    o.scale.setScalar(0.35);
    group.add(o);
    orbiters.push(o);
  }

  // ---- The Heart of Atlantis, in the Hall of Air --------------------------
  const hall = AIR_POCKETS.find((p) => p.key === "temple")!;
  kit.add("stone", new THREE.CylinderGeometry(0.9, 1.2, 1.1, 24), { x: AX, y: hall.floor + 0.55, z: AZ }, MARBLE);
  kit.add("gold", new THREE.CylinderGeometry(1.0, 1.0, 0.12, 24), { x: AX, y: hall.floor + 1.12, z: AZ }, GOLD);
  const heart = new THREE.Vector3(AX, hall.floor + 2.1, AZ);
  const heartGeo = new THREE.IcosahedronGeometry(0.55, 0);
  heartGeo.setAttribute("color", new THREE.Float32BufferAttribute(new Array(heartGeo.getAttribute("position").count).fill(0).flatMap(() => [1, 0.45, 0.95]), 3));
  trash.push(heartGeo);
  const heartMesh = new THREE.Mesh(heartGeo, crystal);
  heartMesh.position.copy(heart);
  group.add(heartMesh);
  // Benches and braziers round the hall, so it reads as a room.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + Math.PI / 8;
    const [x, z] = [AX + Math.sin(a) * 6.2, AZ + Math.cos(a) * 6.2];
    kit.add("stone", new THREE.BoxGeometry(2.4, 0.5, 0.8), { x, y: hall.floor + 0.25, z, ry: a }, MARBLE_DIM);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    const [x, z] = [AX + Math.sin(a) * 4.2, AZ + Math.cos(a) * 4.2];
    kit.add("gold", new THREE.CylinderGeometry(0.12, 0.2, 1.6, 8), { x, y: hall.floor + 0.8, z }, GOLD);
    kit.add("gold", new THREE.CylinderGeometry(0.55, 0.25, 0.4, 12), { x, y: hall.floor + 1.75, z }, GOLD);
    kit.add("glow", new THREE.SphereGeometry(0.38, 12, 8), { x, y: hall.floor + 2.05, z }, "#7ffcff");
  }

  // ---- Inner ring: colonnade and four shrines -----------------------------
  const ringY = (x: number, z: number) => craterProfile(x, z);
  {
    const R = 55;
    const N = low ? 36 : 56;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      // Leave the four processional ways open.
      const off = Math.abs(((a - ATLANTIS.gate + TAU * 2 + Math.PI / 4) % (Math.PI / 2)) - Math.PI / 4);
      if (off < 0.06) continue;
      const [x, z] = atlantisAt(R, a);
      const y = ringY(x, z);
      kit.add("stone", new THREE.CylinderGeometry(0.42, 0.5, 6, 10), { x, y: y + 3, z }, MARBLE);
      kit.add("stone", new THREE.BoxGeometry(1.3, 0.5, 1.3), { x, y: y + 6.2, z, ry: a }, MARBLE_DIM);
      // Architrave to the next column.
      const a2 = ((i + 1) / N) * TAU;
      const [x2, z2] = atlantisAt(R, a2);
      const len = Math.hypot(x2 - x, z2 - z);
      kit.add("stone", new THREE.BoxGeometry(0.9, 0.7, len + 0.6), {
        x: (x + x2) / 2, y: y + 6.75, z: (z + z2) / 2, ry: Math.atan2(x2 - x, z2 - z),
      }, MARBLE);
    }
    for (let s = 0; s < 4; s++) {
      const a = ATLANTIS.gate + Math.PI / 4 + (s / 4) * TAU;
      const [x, z] = atlantisAt(60, a);
      const y = ringY(x, z);
      kit.add("stone", new THREE.BoxGeometry(7, 1.2, 7), { x, y: y + 0.6, z, ry: a }, MARBLE);
      for (const [cx, cz] of [[-2.6, -2.6], [2.6, -2.6], [-2.6, 2.6], [2.6, 2.6]]) {
        const px = x + cx * Math.cos(a) + cz * Math.sin(a);
        const pz = z - cx * Math.sin(a) + cz * Math.cos(a);
        kit.add("stone", new THREE.CylinderGeometry(0.35, 0.4, 4.5, 10), { x: px, y: y + 3.45, z: pz }, MARBLE);
      }
      kit.add("gold", new THREE.ConeGeometry(5.2, 3, 4), { x, y: y + 7.2, z, ry: a + Math.PI / 4 }, GOLD);
      kit.add("crystal", new THREE.OctahedronGeometry(0.8, 0), { x, y: y + 2.4, z, sy: 1.6 }, "#c58bff");
    }
  }

  // ---- Bridges over the canals, on the four processional ways --------------
  for (let s = 0; s < 4; s++) {
    const a = ATLANTIS.gate + (s / 4) * TAU;
    for (const c of ATLANTIS.canals) {
      const span = c.w * 2 + 4;
      const [x, z] = atlantisAt(c.r, a);
      const deck = Math.max(craterProfile(...atlantisAt(c.r - c.w - 1, a)), craterProfile(...atlantisAt(c.r + c.w + 1, a))) + 0.6;
      kit.add("stone", new THREE.BoxGeometry(4.5, 0.6, span), { x, y: deck, z, ry: a }, MARBLE);
      // Rails and lamp posts.
      for (const side of [-2.1, 2.1]) {
        const rx = x + Math.cos(a) * side;
        const rz = z - Math.sin(a) * side;
        kit.add("stone", new THREE.BoxGeometry(0.25, 0.8, span), { x: rx, y: deck + 0.7, z: rz, ry: a }, MARBLE_DIM);
        for (const e of [-span / 2 + 0.3, span / 2 - 0.3]) {
          const lx = rx + Math.sin(a) * e;
          const lz = rz + Math.cos(a) * e;
          kit.add("gold", new THREE.CylinderGeometry(0.08, 0.1, 2.2, 6), { x: lx, y: deck + 1.4, z: lz }, GOLD);
          kit.add("glow", new THREE.SphereGeometry(0.3, 10, 8), { x: lx, y: deck + 2.6, z: lz }, "#9ffcff");
        }
      }
      // The arch under it.
      const arch = new THREE.TorusGeometry(c.w * 0.9, 0.7, 6, 20, Math.PI);
      kit.add("stone", arch, { x, y: deck - 0.4 - c.w * 0.9 + 0.2, z, ry: a + Math.PI / 2 }, MARBLE_DIM);
    }
  }

  // ---- Outer terrace: towers and houses -----------------------------------
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + Math.PI / 8;
    const [x, z] = atlantisAt(98, a);
    const y = ATLANTIS.terrace;
    kit.add("stone", new THREE.CylinderGeometry(3.6, 4.2, 30, 20), { x, y: y + 13, z }, MARBLE);
    for (let b = 0; b < 4; b++) {
      kit.add("glow", new THREE.CylinderGeometry(3.75 - b * 0.05, 3.75 - b * 0.05, 0.35, 24, 1, true), { x, y: y + 6 + b * 6, z }, "#5cf3ff");
    }
    // Windows: lit slits round the drum.
    for (let w = 0; w < 6; w++) {
      const wa = (w / 6) * TAU;
      for (let f = 0; f < 3; f++) {
        kit.add("glow", new THREE.BoxGeometry(0.5, 1.4, 0.2), {
          x: x + Math.sin(wa) * 3.75, y: y + 9 + f * 6, z: z + Math.cos(wa) * 3.75, ry: wa,
        }, "#ffd98a");
      }
    }
    kit.add("gold", new THREE.ConeGeometry(4.6, 7, 20), { x, y: y + 31.5, z }, GOLD);
    kit.add("crystal", new THREE.OctahedronGeometry(1.1, 0), { x, y: y + 36.5, z, sy: 1.5 }, i % 2 ? "#78f6ff" : "#c58bff");
  }
  {
    const N = low ? 50 : 90;
    const roofCols = ["#2fb6a9", "#e07a5f", "#3d85c6", GOLD, "#81b29a"];
    const wallCols = [MARBLE, "#d8d1bf", "#bfd8d2", "#e6d5c3", "#c9d6e3"];
    let placed = 0;
    for (let tries = 0; tries < N * 4 && placed < N; tries++) {
      const a = rnd() * TAU;
      const r = 84 + rnd() * 22;
      // Clear of the processional ways and the towers.
      const off = Math.abs(((a - ATLANTIS.gate + TAU * 2 + Math.PI / 4) % (Math.PI / 2)) - Math.PI / 4);
      if (off < 0.09) continue;
      const towerOff = Math.abs(((a - Math.PI / 8 + TAU * 2 + Math.PI / 8) % (Math.PI / 4)) - Math.PI / 8);
      if (towerOff < 0.07 && Math.abs(r - 98) < 8) continue;
      const [x, z] = atlantisAt(r, a);
      const y = craterProfile(x, z);
      const w = 3.5 + rnd() * 3.5;
      const d = 3.5 + rnd() * 3.5;
      const h = 3.5 + rnd() * 5.5;
      const ry = a + (rnd() - 0.5) * 0.3;
      const wall = wallCols[Math.floor(rnd() * wallCols.length)];
      const roof = roofCols[Math.floor(rnd() * roofCols.length)];
      kit.add("stone", new THREE.BoxGeometry(w, h, d), { x, y: y + h / 2 - 0.3, z, ry }, wall);
      const style = rnd();
      const L = (lx: number, lz: number): [number, number] => [
        x + Math.cos(ry) * lx + Math.sin(ry) * lz,
        z - Math.sin(ry) * lx + Math.cos(ry) * lz,
      ];
      // Doorway on the front, always lit: somebody is still home.
      {
        const [dx, dz] = L(0, d / 2 + 0.03);
        kit.add("glow", new THREE.PlaneGeometry(1.1, 1.9), { x: dx, y: y + 0.65, z: dz, ry }, "#ffb54d");
        const [lx, lz] = L(0.95, d / 2 + 0.35);
        kit.add("gold", new THREE.CylinderGeometry(0.05, 0.07, 1.6, 5), { x: lx, y: y + 0.5, z: lz }, GOLD);
        kit.add("glow", new THREE.SphereGeometry(0.2, 8, 6), { x: lx, y: y + 1.4, z: lz }, "#ffcf7a");
      }
      if (style > 0.88) {
        // A ruin: the roof fell in long ago, rubble round the walls.
        for (let k = 0; k < 4; k++) {
          const [rx, rz] = L((rnd() - 0.5) * (w + 3), (rnd() < 0.5 ? -1 : 1) * (d / 2 + 0.6 + rnd()));
          const s2 = 0.5 + rnd() * 0.8;
          kit.add("stone", new THREE.BoxGeometry(s2, s2 * 0.6, s2 * 0.8), { x: rx, y: craterProfile(rx, rz) + s2 * 0.25, z: rz, ry: rnd() * TAU, rz: (rnd() - 0.5) * 0.5 }, MARBLE_DIM);
        }
      } else if (style < 0.4) {
        kit.add("gold", new THREE.SphereGeometry(Math.min(w, d) * 0.48, 16, 8, 0, TAU, 0, Math.PI / 2), { x, y: y + h - 0.3, z }, roof);
      } else if (style < 0.75) {
        kit.add("stone", new THREE.ConeGeometry(Math.max(w, d) * 0.75, 2.6, 4), { x, y: y + h + 1, z, ry: ry + Math.PI / 4 }, roof);
      } else {
        // Flat roof with a little garden of coral.
        kit.add("stone", new THREE.BoxGeometry(w + 0.4, 0.4, d + 0.4), { x, y: y + h - 0.1, z, ry }, MARBLE_DIM);
        addCoral(kit, x, y + h + 0.1, z, 0.5, rnd);
      }
      // Lit windows, front and back.
      const nW = Math.max(1, Math.floor(w / 1.8));
      for (const face of [-1, 1]) {
        for (let k = 0; k < nW; k++) {
          const lx = (k - (nW - 1) / 2) * 1.5;
          const wx = x + Math.cos(ry) * lx + Math.sin(ry) * face * (d / 2 + 0.02);
          const wz = z - Math.sin(ry) * lx + Math.cos(ry) * face * (d / 2 + 0.02);
          if (face > 0 && Math.abs(lx) < 0.9) continue; // the door is there
          kit.add("glow", new THREE.PlaneGeometry(0.8, 1.1), { x: wx, y: y + h * 0.55, z: wz, ry: ry + (face < 0 ? Math.PI : 0) }, rnd() < 0.8 ? "#ffd27a" : "#7ff3ff");
          if (h > 6.5) kit.add("glow", new THREE.PlaneGeometry(0.7, 0.9), { x: wx, y: y + h * 0.8, z: wz, ry: ry + (face < 0 ? Math.PI : 0) }, rnd() < 0.7 ? "#ffc260" : "#9ff6ff");
        }
      }
      // And the sides.
      const nS = Math.max(1, Math.floor(d / 2.2));
      for (const face of [-1, 1]) {
        for (let k = 0; k < nS; k++) {
          const lz = (k - (nS - 1) / 2) * 1.6;
          const [sx, sz] = L(face * (w / 2 + 0.02), lz);
          kit.add("glow", new THREE.PlaneGeometry(0.8, 1.1), { x: sx, y: y + h * 0.55, z: sz, ry: ry + face * Math.PI / 2 }, rnd() < 0.8 ? "#ffd27a" : "#7ff3ff");
        }
      }
      placed++;
    }
  }

  // ---- The Grand Gate on the rim, facing the carrier ----------------------
  {
    const a = ATLANTIS.gate;
    const R = 121;
    const [gx, gz] = atlantisAt(R, a);
    const gy = ground(gx, gz);
    const side = (s: number): [number, number] => [gx + Math.cos(a) * s, gz - Math.sin(a) * s];
    for (const s of [-8, 8]) {
      const [px, pz] = side(s);
      kit.add("stone", new THREE.BoxGeometry(3.6, 26, 3.6), { x: px, y: gy + 12, z: pz, ry: a }, MARBLE);
      kit.add("glow", new THREE.BoxGeometry(3.7, 0.4, 3.7), { x: px, y: gy + 6, z: pz, ry: a }, "#5cf3ff");
      kit.add("glow", new THREE.BoxGeometry(3.7, 0.4, 3.7), { x: px, y: gy + 18, z: pz, ry: a }, "#5cf3ff");
      kit.add("gold", new THREE.BoxGeometry(4.4, 1.2, 4.4), { x: px, y: gy + 25.4, z: pz, ry: a }, GOLD);
    }
    kit.add("stone", new THREE.BoxGeometry(21, 2.4, 4.4), { x: gx, y: gy + 27, z: gz, ry: a }, MARBLE);
    // Pediment.
    const ped = new THREE.CylinderGeometry(0.01, 11.5, 4.5, 3, 1);
    ped.rotateZ(Math.PI / 2);
    ped.rotateY(Math.PI / 2);
    kit.add("stone", ped, { x: gx, y: gy + 30.4, z: gz, ry: a, sx: 1, sy: 1, sz: 1 }, MARBLE_DIM);
    // The trident emblem, glowing, in the gap.
    const [ex, ez] = [gx, gz];
    kit.add("glow", new THREE.CylinderGeometry(0.22, 0.22, 9, 8), { x: ex, y: gy + 17, z: ez }, "#ffe08a");
    for (const s of [-1.4, 0, 1.4]) {
      const [tx, tz] = [ex + Math.cos(a) * s, ez - Math.sin(a) * s];
      kit.add("glow", new THREE.ConeGeometry(0.4, 1.8, 6), { x: tx, y: gy + 22.6 + (s === 0 ? 0.6 : 0), z: tz }, "#ffe08a");
      if (s !== 0) kit.add("glow", new THREE.CylinderGeometry(0.16, 0.16, 2.2, 6), { x: tx, y: gy + 21.1, z: tz }, "#ffe08a");
    }
    kit.add("glow", new THREE.BoxGeometry(3.2, 0.3, 0.3), { x: ex, y: gy + 20.2, z: ez, ry: a }, "#ffe08a");
    // A grand stair down the cliff, from the gate to the terrace.
    for (let k = 0; k < 22; k++) {
      const r = R - 1 - k * 0.95;
      const [sx, sz] = atlantisAt(r, a);
      const sy = ground(sx, sz);
      kit.add("stone", new THREE.BoxGeometry(12, 1.2, 1.4), { x: sx, y: sy + 0.25, z: sz, ry: a }, k % 2 ? MARBLE : MARBLE_DIM);
      if (k % 4 === 0) {
        for (const s of [-6.6, 6.6]) {
          const [lx, lz] = [sx + Math.cos(a) * s, sz - Math.sin(a) * s];
          kit.add("gold", new THREE.CylinderGeometry(0.1, 0.12, 2.6, 6), { x: lx, y: sy + 1.5, z: lz }, GOLD);
          kit.add("glow", new THREE.SphereGeometry(0.34, 10, 8), { x: lx, y: sy + 3, z: lz }, "#9ffcff");
        }
      }
    }
    // The Tide Wardens: two stone giants with tridents either side of the gate.
    for (const s of [-15, 15]) {
      const [wx, wz] = side(s);
      const wy = ground(wx, wz);
      const ry = a;
      const P = (lx: number, ly: number, lz: number): [number, number, number] => [
        wx + Math.cos(ry) * lx + Math.sin(ry) * lz,
        wy + ly,
        wz - Math.sin(ry) * lx + Math.cos(ry) * lz,
      ];
      const put = (g: THREE.BufferGeometry, lx: number, ly: number, lz: number, color: string, key = "stone", rx = 0, rz = 0) => {
        const [x, y, z] = P(lx, ly, lz);
        kit.add(key, g, { x, y, z, ry, rx, rz }, color);
      };
      const st = "#9fb3b0";
      put(new THREE.CylinderGeometry(3, 3.4, 2, 16), 0, 1, 0, MARBLE_DIM);
      put(new THREE.CylinderGeometry(0.9, 1.1, 7, 10), -1.1, 5.5, 0, st);
      put(new THREE.CylinderGeometry(0.9, 1.1, 7, 10), 1.1, 5.5, 0, st);
      put(new THREE.CylinderGeometry(2.2, 1.7, 6.5, 12), 0, 12, 0, st);
      put(new THREE.SphereGeometry(2.25, 14, 10), 0, 15.2, 0, st);
      put(new THREE.SphereGeometry(1.3, 14, 10), 0, 17.6, 0, st);
      put(new THREE.ConeGeometry(1.5, 1.2, 10), 0, 18.9, 0, GOLD, "gold");
      put(new THREE.SphereGeometry(0.22, 8, 6), -0.45, 17.8, 1.15, "#7ff9ff", "glow");
      put(new THREE.SphereGeometry(0.22, 8, 6), 0.45, 17.8, 1.15, "#7ff9ff", "glow");
      // Beard of kelp-like stone.
      put(new THREE.ConeGeometry(0.9, 2.2, 8), 0, 16, 1.0, "#879c99", "stone", Math.PI, 0);
      // Arms: one at the side, one up holding the trident.
      put(new THREE.CylinderGeometry(0.6, 0.55, 6, 8), -3, 12.5, 0, st, "stone", 0, -0.25);
      put(new THREE.CylinderGeometry(0.6, 0.55, 5, 8), 3, 15, 0.6, st, "stone", -0.3, 0.6);
      const hx = s < 0 ? 4.6 : 4.6;
      put(new THREE.CylinderGeometry(0.22, 0.22, 20, 8), hx, 12, 1.2, GOLD, "gold");
      for (const t of [-0.9, 0, 0.9]) {
        put(new THREE.ConeGeometry(0.32, 1.6, 6), hx + t, 23 + (t === 0 ? 0.5 : 0), 1.2, GOLD, "gold");
        if (t !== 0) put(new THREE.CylinderGeometry(0.12, 0.12, 1.6, 6), hx + t, 21.6, 1.2, GOLD, "gold");
      }
      put(new THREE.BoxGeometry(2.2, 0.25, 0.25), hx, 21, 1.2, GOLD, "gold");
    }
  }

  // ---- Ruins: broken columns, fallen drums, rubble -------------------------
  {
    const N = low ? 26 : 48;
    let placed = 0;
    for (let tries = 0; tries < N * 5 && placed < N; tries++) {
      const a = rnd() * TAU;
      const r = rnd() < 0.5 ? 46 + rnd() * 18 : 82 + rnd() * 24;
      const off = Math.abs(((a - ATLANTIS.gate + TAU * 2 + Math.PI / 4) % (Math.PI / 2)) - Math.PI / 4);
      if (off < 0.12) continue;
      const [x, z] = atlantisAt(r, a);
      const y = craterProfile(x, z);
      const kind = rnd();
      if (kind < 0.45) {
        // A snapped column: base, a stump, a jagged top.
        const hh = 1.2 + rnd() * 4;
        kit.add("stone", new THREE.BoxGeometry(1.6, 0.5, 1.6), { x, y: y + 0.2, z, ry: rnd() }, MARBLE_DIM);
        kit.add("stone", new THREE.CylinderGeometry(0.5, 0.56, hh, 12), { x, y: y + 0.4 + hh / 2, z }, MARBLE);
        kit.add("stone", new THREE.ConeGeometry(0.5, 0.6, 5), { x, y: y + 0.4 + hh + 0.2, z, rx: (rnd() - 0.5) * 0.7, rz: (rnd() - 0.5) * 0.7 }, MARBLE);
      } else if (kind < 0.8) {
        // Drums of a fallen column, lying in a line.
        const ry = rnd() * TAU;
        const n = 2 + Math.floor(rnd() * 3);
        for (let k = 0; k < n; k++) {
          const lx = x + Math.sin(ry) * k * 1.3;
          const lz = z + Math.cos(ry) * k * 1.3;
          kit.add("stone", new THREE.CylinderGeometry(0.52, 0.52, 1.15, 12), {
            x: lx, y: craterProfile(lx, lz) + 0.45, z: lz, rx: Math.PI / 2, ry: ry + (rnd() - 0.5) * 0.25,
          }, k % 2 ? MARBLE : MARBLE_DIM);
        }
      } else {
        // A tumbled lintel and some blocks.
        kit.add("stone", new THREE.BoxGeometry(4, 0.8, 1), { x, y: y + 0.35, z, ry: rnd() * TAU, rz: (rnd() - 0.5) * 0.25 }, MARBLE_DIM);
        for (let k = 0; k < 3; k++) {
          const bx = x + (rnd() - 0.5) * 4;
          const bz = z + (rnd() - 0.5) * 4;
          const s2 = 0.5 + rnd() * 0.7;
          kit.add("stone", new THREE.BoxGeometry(s2, s2 * 0.7, s2), { x: bx, y: craterProfile(bx, bz) + s2 * 0.3, z: bz, ry: rnd() * TAU }, MARBLE);
        }
      }
      placed++;
    }
  }

  // ---- Poseidon: a bronze colossus gone green, trident raised ------------
  {
    const a = ATLANTIS.gate;
    const [px, pz] = atlantisAt(POSEIDON.r, a);
    const py = craterProfile(px, pz);
    const ry = a;
    const P = (lx: number, ly: number, lz: number): [number, number, number] => [
      px + Math.cos(ry) * lx + Math.sin(ry) * lz,
      py + ly,
      pz - Math.sin(ry) * lx + Math.cos(ry) * lz,
    ];
    const put = (g: THREE.BufferGeometry, lx: number, ly: number, lz: number, color: string, key = "stone", rx = 0, rz = 0, ryo = 0) => {
      const [x, y, z] = P(lx, ly, lz);
      kit.add(key, g, { x, y, z, ry: ry + ryo, rx, rz }, color);
    };
    const bronze = "#5d8f7c";
    const dark = "#48705f";
    const H = POSEIDON.plinthH;
    // Stepped plinth with a glowing band and a gold plaque facing the gate.
    put(new THREE.CylinderGeometry(POSEIDON.plinthR + 1.2, POSEIDON.plinthR + 1.5, 0.8, 24), 0, 0.4, 0, MARBLE_DIM);
    put(new THREE.CylinderGeometry(POSEIDON.plinthR, POSEIDON.plinthR + 0.3, H - 0.8, 24), 0, 0.8 + (H - 0.8) / 2, 0, MARBLE);
    put(new THREE.TorusGeometry(POSEIDON.plinthR + 0.08, 0.1, 6, 64), 0, H - 0.6, 0, "#55f7ff", "glow", Math.PI / 2);
    put(new THREE.BoxGeometry(3, 1.2, 0.2), 0, H * 0.5, POSEIDON.plinthR + 0.1, GOLD, "gold");
    // Legs in a sea-robe, a broad chest, shoulders.
    const B = H; // feet
    put(new THREE.CylinderGeometry(2.1, 3.1, 7, 14), 0, B + 3.5, 0, bronze);
    put(new THREE.CylinderGeometry(0.9, 1.0, 1.0, 10), -1.1, B + 0.5, 1.6, dark);
    put(new THREE.CylinderGeometry(0.9, 1.0, 1.0, 10), 1.1, B + 0.5, 1.6, dark);
    put(new THREE.CylinderGeometry(2.6, 2.1, 5, 14), 0, B + 9.5, 0, bronze);
    put(new THREE.SphereGeometry(1.35, 12, 8), -2.6, B + 11.6, 0, bronze);
    put(new THREE.SphereGeometry(1.35, 12, 8), 2.6, B + 11.6, 0, bronze);
    // A sash across the chest.
    put(new THREE.BoxGeometry(0.7, 6.2, 0.4), 0, B + 9.6, 2.2, dark, "stone", 0, 0.55);
    // Head, a full beard in three tiers, the crown.
    put(new THREE.CylinderGeometry(0.9, 1.1, 1.2, 10), 0, B + 12.6, 0, bronze);
    put(new THREE.SphereGeometry(1.55, 14, 12), 0, B + 14.3, 0, bronze);
    put(new THREE.ConeGeometry(1.4, 2.6, 10), 0, B + 12.4, 1.0, dark, "stone", Math.PI);
    put(new THREE.ConeGeometry(0.5, 1.4, 6), -0.8, B + 12.6, 1.1, dark, "stone", Math.PI, 0.2);
    put(new THREE.ConeGeometry(0.5, 1.4, 6), 0.8, B + 12.6, 1.1, dark, "stone", Math.PI, -0.2);
    put(new THREE.BoxGeometry(1.4, 0.25, 0.4), 0, B + 13.7, 1.35, dark);
    put(new THREE.SphereGeometry(0.2, 8, 6), -0.5, B + 14.5, 1.38, "#7ff9ff", "glow");
    put(new THREE.SphereGeometry(0.2, 8, 6), 0.5, B + 14.5, 1.38, "#7ff9ff", "glow");
    put(new THREE.CylinderGeometry(1.45, 1.5, 0.5, 16, 1, true), 0, B + 15.6, 0, GOLD, "gold");
    for (let k = 0; k < 7; k++) {
      const ca = (k / 7) * TAU;
      put(new THREE.ConeGeometry(0.22, 1.3, 5), Math.sin(ca) * 1.45, B + 16.4, Math.cos(ca) * 1.45, GOLD, "gold");
    }
    // Left arm out, palm open over the city.
    put(new THREE.CylinderGeometry(0.75, 0.65, 5.2, 10), -4.4, B + 10.6, 1.1, bronze, "stone", 0.5, -0.9);
    put(new THREE.SphereGeometry(0.75, 10, 8), -6.4, B + 9.4, 2.6, bronze);
    // Right arm raised, gripping the trident.
    put(new THREE.CylinderGeometry(0.75, 0.65, 5.4, 10), 3.6, B + 14, 0.4, bronze, "stone", -0.1, 0.45);
    put(new THREE.SphereGeometry(0.8, 10, 8), 4.8, B + 16.4, 0.6, bronze);
    const tx = 4.8;
    put(new THREE.CylinderGeometry(0.28, 0.28, 24, 8), tx, B + 13, 0.6, GOLD, "gold");
    put(new THREE.BoxGeometry(3.4, 0.35, 0.35), tx, B + 24.6, 0.6, GOLD, "gold");
    for (const t of [-1.5, 0, 1.5]) {
      put(new THREE.CylinderGeometry(0.16, 0.16, 2.2, 6), tx + t, B + 25.8, 0.6, GOLD, "gold");
      put(new THREE.ConeGeometry(0.42, 1.8, 6), tx + t, B + 27.7 + (t === 0 ? 0.6 : 0), 0.6, "#ffe08a", "glow");
    }
    // Kelp has had a long time to climb him.
    addKelp(kit, ...P(-4.8, 0.1, -4.2), 7, rnd);
    addKelp(kit, ...P(4.6, 0.1, -4.6), 9, rnd);
    addCoral(kit, ...P(-4.6, 0.6, 3.2), 0.9, rnd);
  }

  // ---- Crystal obelisks, lamps, coral and kelp ----------------------------
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + 0.13;
    const [x, z] = atlantisAt(i % 2 ? 46 : 68, a);
    const y = craterProfile(x, z);
    kit.add("stone", new THREE.CylinderGeometry(1.1, 1.4, 1, 6), { x, y: y + 0.5, z }, MARBLE_DIM);
    const g = new THREE.CylinderGeometry(0.01, 0.9, 7, 4);
    g.translate(0, 3.5, 0);
    kit.add("crystal", g, { x, y: y + 1, z, ry: a }, i % 3 === 0 ? "#c58bff" : "#6ff7ff");
  }
  // Processional lamp posts along the four ways.
  for (let s = 0; s < 4; s++) {
    const a = ATLANTIS.gate + (s / 4) * TAU;
    for (let r = 22; r < 108; r += 7) {
      if (ATLANTIS.canals.some((c) => Math.abs(r - c.r) < c.w + 2)) continue;
      if (s === 0 && Math.abs(r - POSEIDON.r) < 7) continue; // his plinth
      for (const side of [-3.4, 3.4]) {
        const [x0, z0] = atlantisAt(r, a);
        const x = x0 + Math.cos(a) * side;
        const z = z0 - Math.sin(a) * side;
        const y = craterProfile(x, z);
        kit.add("gold", new THREE.CylinderGeometry(0.09, 0.12, 2.6, 6), { x, y: y + 1.3, z }, GOLD);
        kit.add("glow", new THREE.SphereGeometry(0.32, 10, 8), { x, y: y + 2.8, z }, "#a6fdff");
      }
    }
  }
  {
    const nCoral = low ? 70 : 140;
    for (let i = 0; i < nCoral; i++) {
      const a = rnd() * TAU;
      const r = 20 + rnd() * 128;
      const [x, z] = atlantisAt(r, a);
      if (ATLANTIS.canals.some((c) => Math.abs(r - c.r) < c.w * 0.6)) continue;
      addCoral(kit, x, ground(x, z), z, 0.7 + rnd() * 0.8, rnd);
    }
    const nKelp = low ? 120 : 260;
    for (let i = 0; i < nKelp; i++) {
      // Thick on the crater's rim and cliff, scattered on the terraces.
      const a = rnd() * TAU;
      const r = rnd() < 0.7 ? 108 + rnd() * 44 : 80 + rnd() * 30;
      const [x, z] = atlantisAt(r, a);
      if (Math.abs(((a - ATLANTIS.gate + Math.PI) % TAU) - Math.PI) < 0.12) continue;
      const y = ground(x, z);
      addKelp(kit, x, y - 0.2, z, 5 + rnd() * 9, rnd);
    }
  }

  kit.build({ stone, gold, glow, crystal, coral, kelp }, group, trash);

  // ---- Life: mantas, jellies, a golden school, bubble vents ---------------
  const life = new THREE.Group();
  group.add(life);
  const mantaMat = new THREE.MeshStandardMaterial({ color: "#2a3d4f", roughness: 0.7, side: THREE.DoubleSide });
  const bellyMat = new THREE.MeshStandardMaterial({ color: "#dfe8ea", roughness: 0.7, side: THREE.DoubleSide });
  trash.push(mantaMat, bellyMat);
  const mantas: Array<{ g: THREE.Group; wingL: THREE.Mesh; wingR: THREE.Mesh; r: number; y: number; ph: number; sp: number }> = [];
  {
    const wing = new THREE.BufferGeometry();
    wing.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 1.6, 0, 0, -1.4, 3.6, 0, -0.6], 3));
    wing.computeVertexNormals();
    trash.push(wing);
    const bodyG = new THREE.SphereGeometry(0.9, 12, 8);
    bodyG.scale(1, 0.35, 1.8);
    trash.push(bodyG);
    const tailG = new THREE.CylinderGeometry(0.02, 0.08, 3, 5);
    tailG.rotateX(Math.PI / 2);
    tailG.translate(0, 0, -2.8);
    trash.push(tailG);
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(bodyG, mantaMat));
      g.add(new THREE.Mesh(tailG, mantaMat));
      const wingL = new THREE.Mesh(wing, mantaMat);
      const wingR = new THREE.Mesh(wing, bellyMat);
      wingR.scale.x = -1;
      g.add(wingL, wingR);
      g.scale.setScalar(1.6 + i * 0.4);
      life.add(g);
      mantas.push({ g, wingL, wingR, r: 40 + i * 24, y: -38 - i * 4, ph: i * 2.1, sp: 0.05 - i * 0.008 });
    }
  }
  const jellyMat = new THREE.MeshStandardMaterial({
    color: "#ffb3f0", emissive: "#ff6fd8", emissiveIntensity: 0.9, transparent: true, opacity: 0.7, depthWrite: false,
  });
  trash.push(jellyMat);
  const JELLY = low ? 14 : 28;
  const jellyGeo = new THREE.SphereGeometry(0.7, 14, 8, 0, TAU, 0, Math.PI / 2);
  trash.push(jellyGeo);
  const jellies = new THREE.InstancedMesh(jellyGeo, jellyMat, JELLY);
  jellies.frustumCulled = false;
  life.add(jellies);
  const jellySeed = Array.from({ length: JELLY }, () => ({
    a: rnd() * TAU, r: 15 + rnd() * 100, y: -56 + rnd() * 26, ph: rnd() * TAU, s: 0.7 + rnd() * 0.8,
  }));
  const fishMat = new THREE.MeshStandardMaterial({ color: "#ffcf4d", emissive: "#a86b00", emissiveIntensity: 0.4, roughness: 0.4, metalness: 0.4 });
  trash.push(fishMat);
  const fishGeo = new THREE.ConeGeometry(0.22, 0.8, 5);
  fishGeo.rotateX(Math.PI / 2);
  trash.push(fishGeo);
  const FISH = low ? 40 : 90;
  const fish = new THREE.InstancedMesh(fishGeo, fishMat, FISH);
  fish.frustumCulled = false;
  life.add(fish);
  const fishSeed = Array.from({ length: FISH }, () => ({ ph: rnd() * TAU, r: rnd() * 3.5, y: (rnd() - 0.5) * 3, off: rnd() * TAU }));
  // Bubble vents at the towers' feet.
  const VENT = 140;
  const ventPos = new Float32Array(VENT * 3);
  const ventSrc: Array<[number, number, number]> = [];
  for (let i = 0; i < 8; i++) {
    const [x, z] = atlantisAt(92, (i / 8) * TAU + Math.PI / 8 + 0.12);
    ventSrc.push([x, ATLANTIS.terrace + 0.3, z]);
  }
  for (let i = 0; i < VENT; i++) {
    const s = ventSrc[i % ventSrc.length];
    ventPos[i * 3] = s[0];
    ventPos[i * 3 + 1] = s[1] + rnd() * 40;
    ventPos[i * 3 + 2] = s[2];
  }
  const ventGeo = new THREE.BufferGeometry();
  ventGeo.setAttribute("position", new THREE.BufferAttribute(ventPos, 3));
  ventGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(AX, -40, AZ), 140);
  trash.push(ventGeo);
  const dot = softDot();
  if (dot) trash.push(dot);
  const ventMat = new THREE.PointsMaterial({
    color: "#dffcff", size: 0.45, transparent: true, opacity: 0.75, depthWrite: false, ...(dot ? { map: dot } : {}),
  });
  trash.push(ventMat);
  const vents = new THREE.Points(ventGeo, ventMat);
  life.add(vents);

  // ---- The welcome sign at the gate ---------------------------------------
  {
    const tex = signTexture(["ATLANTIS", "City of the Tide"], { w: 1024, h: 320, fg: "#ffe9a8", stroke: "#3a2600" });
    if (tex) {
      trash.push(tex);
      const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide });
      trash.push(m);
      const g = new THREE.PlaneGeometry(14, 4.4);
      trash.push(g);
      const sign = twoSided(new THREE.Mesh(g, m));
      const [gx, gz] = atlantisAt(118.6, ATLANTIS.gate);
      sign.position.set(gx, ground(gx, gz) + 27, gz);
      sign.rotation.y = ATLANTIS.gate; // face out toward the carrier, readable on approach
      group.add(sign);
    }
  }

  // ---- The beacon: always drawn, faint ------------------------------------
  const beamMat = new THREE.MeshBasicMaterial({
    color: "#7ff6ff", transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide, fog: false,
  });
  trash.push(beamMat);
  const beamH = -crownY;
  const beamGeo = new THREE.CylinderGeometry(2.6, 1.2, beamH, 20, 1, true);
  trash.push(beamGeo);
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.set(AX, crownY + beamH / 2, AZ);
  beam.renderOrder = 4;
  beacon.add(beam);
  const skyBeamMat = beamMat.clone();
  skyBeamMat.opacity = 0.07;
  trash.push(skyBeamMat);
  const skyGeo = new THREE.CylinderGeometry(1.2, 2.6, 70, 20, 1, true);
  trash.push(skyGeo);
  const skyBeam = new THREE.Mesh(skyGeo, skyBeamMat);
  skyBeam.position.set(AX, 35, AZ);
  beacon.add(skyBeam);
  const ringTex = softDot();
  if (ringTex) trash.push(ringTex);
  const surfMat = new THREE.MeshBasicMaterial({
    color: "#6ff6ff", map: ringTex ?? undefined, transparent: true, opacity: 0.55,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  trash.push(surfMat);
  const surfGeo = new THREE.PlaneGeometry(26, 26);
  surfGeo.rotateX(-Math.PI / 2);
  trash.push(surfGeo);
  const surfGlow = new THREE.Mesh(surfGeo, surfMat);
  surfGlow.position.set(AX, 0.35, AZ);
  beacon.add(surfGlow);

  const M = new THREE.Matrix4();
  const Q = new THREE.Quaternion();
  const E = new THREE.Euler();
  const S = new THREE.Vector3();
  const P = new THREE.Vector3();
  let heartTaken = false;

  return {
    group,
    beacon,
    materials: [stone, gold, coral, terrainMat, mantaMat, bellyMat, fishMat],
    heart,
    setHeartTaken(t) {
      heartTaken = t;
      heartMesh.visible = !t;
    },
    setQuality(lowQ) {
      vents.visible = !lowQ;
    },
    update(dt, t, eye, under) {
      const d = Math.hypot(eye.x - AX, eye.z - AZ);
      // Drawn only for somebody under the water and near enough to see it.
      group.visible = under && d < ATLANTIS.rim + 260;
      const pulse = 0.5 + 0.5 * Math.sin(t * 1.4);
      beamMat.opacity = 0.09 + pulse * 0.06;
      surfMat.opacity = 0.35 + pulse * 0.25;
      skyBeam.visible = !under;
      if (!group.visible) return;
      kelpTime.value = t;
      glow.emissiveIntensity = 1.1 + Math.sin(t * 0.9) * 0.15;
      crystal.emissiveIntensity = 1.4 + pulse * 0.8;
      if (riverTex) riverTex.offset.x = -t * 0.18;
      crown.rotation.y = t * 0.6;
      crown.position.y = crownY + Math.sin(t * 0.8) * 0.35;
      for (let i = 0; i < orbiters.length; i++) {
        const a = t * 0.9 + (i / orbiters.length) * TAU;
        orbiters[i].position.set(AX + Math.sin(a) * 3.4, crownY + Math.sin(t * 1.3 + i) * 0.8, AZ + Math.cos(a) * 3.4);
        orbiters[i].rotation.y = -a;
      }
      if (!heartTaken) {
        heartMesh.rotation.y = t * 1.2;
        heartMesh.rotation.x = Math.sin(t * 0.7) * 0.3;
        heartMesh.position.y = heart.y + Math.sin(t * 1.5) * 0.12;
      }
      for (const m of mantas) {
        const a = t * m.sp + m.ph;
        m.g.position.set(AX + Math.sin(a) * m.r, m.y + Math.sin(t * 0.3 + m.ph) * 3, AZ + Math.cos(a) * m.r);
        m.g.rotation.set(0, a + Math.PI / 2, Math.sin(t * 0.4 + m.ph) * 0.15, "YXZ");
        const flap = Math.sin(t * 1.4 + m.ph) * 0.45;
        m.wingL.rotation.z = flap;
        m.wingR.rotation.z = -flap;
      }
      for (let i = 0; i < JELLY; i++) {
        const j = jellySeed[i];
        const beat = Math.sin(t * 1.8 + j.ph);
        P.set(AX + Math.sin(j.a + t * 0.01) * j.r, j.y + Math.sin(t * 0.25 + j.ph) * 3, AZ + Math.cos(j.a + t * 0.01) * j.r);
        S.set(j.s * (1 + beat * 0.12), j.s * (1 - beat * 0.15), j.s * (1 + beat * 0.12));
        jellies.setMatrixAt(i, M.compose(P, Q.identity(), S));
      }
      jellies.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < FISH; i++) {
        const f = fishSeed[i];
        const a = t * 0.35 + f.off * 0.15;
        const R = 12 + f.r;
        P.set(AX + Math.sin(a + f.ph * 0.05) * R, hill + 14 + f.y + Math.sin(t + f.ph) * 0.4, AZ + Math.cos(a + f.ph * 0.05) * R);
        E.set(0, a + f.ph * 0.05 + Math.PI / 2, 0);
        Q.setFromEuler(E);
        S.setScalar(1);
        fish.setMatrixAt(i, M.compose(P, Q, S));
      }
      fish.instanceMatrix.needsUpdate = true;
      if (vents.visible) {
        for (let i = 0; i < VENT; i++) {
          const s = ventSrc[i % ventSrc.length];
          let y = ventPos[i * 3 + 1] + (1.4 + (i % 7) * 0.2) * dt;
          if (y > s[1] + 45) y = s[1];
          ventPos[i * 3 + 1] = y;
          ventPos[i * 3] = s[0] + Math.sin(t * 2 + i) * 0.4 + Math.sin(y * 0.2 + i) * 0.6;
          ventPos[i * 3 + 2] = s[2] + Math.cos(t * 1.7 + i) * 0.4;
        }
        (ventGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
      }
    },
    dispose() {
      trash.forEach((d) => d.dispose());
    },
  };
}
