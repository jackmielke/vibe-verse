/**
 * The Wilds: Vibe City's second land, east over the Wilds Bridge.
 *
 * Everything that is a number or a rule is in `layout.ts` (pure, tested);
 * this file builds it and runs it:
 *
 *  - the land: one terrain mesh from `groundAt` (savanna, desert, jungle,
 *    Thunder Falls' mesa), water ribbons for the rivers, the falls;
 *  - the Wilds Bridge from the street at z = 180 (the south-east corner);
 *  - the Great Pyramid: four faces you can climb, a gold capstone, and inside
 *    the Hall of Glyphs, the Sun Chamber's brazier puzzle, the Grand Gallery
 *    behind a sealed door, the King's Chamber with Queen Ama-Vibe's
 *    sarcophagus and the star shaft that throws you to the top;
 *  - the Vibe Sphinx and its daily riddle; the Watchers on the north coast;
 *  - the Spirit of Vibes, a harbour statue on its own rock in the strait.
 *
 * Budget, after Glitch Guard: no real lights (flames are emissive, the
 * torch and the capstone glow with additive halo sprites), terrain one
 * mesh, each structure merged per material, trees instanced per kind.
 */
import { findPiece, hasPiece } from "@/mystery/firstDrawing";
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { Kit } from "@/city/cableCar/kit";
import { BRIDGE_GAP as PARK_BRIDGE_GAP } from "@/city/park/layout";
import { buildTomb } from "./tomb";
import { buildWatchers, type WalkUi } from "./watchers";
import { buildColosseum, type Colosseum, type RaceUi } from "./colosseum";
import type { ArenaUi } from "./arena";
import { colosseumPushOut } from "./colosseumLayout";
import {
  AHU,
  BRAZIERS,
  BRIDGE,
  DAIS,
  DASH,
  OASIS,
  SCARABS,
  SCARAB_PAY,
  FALLS,
  GALLERY,
  KINGS,
  KING_Y,
  MESA,
  PANELS,
  PASSAGE,
  PAY,
  POOL,
  PYRAMID,
  RIVER,
  RIVER_HALF,
  SAFARI,
  SARCOPHAGUS,
  SEALED_DOOR,
  SHAFT,
  SPAWNS,
  SPHINX,
  STAIR,
  STATUE,
  SUN_HALL,
  TRAILHEAD,
  TRAIL_Z,
  UPPER_RIVER,
  WATCHERS,
  WILDS,
  bridgeDeckAt,
  coastDist,
  desertness,
  groundAt,
  heightAt,
  inSafari,
  inWilds,
  jungleness,
  lightBrazier,
  oasisLevel,
  onCapstone,
  polyDist,
  pyramidPushOut,
  quarryness,
  riddleFor,
  riverLevel,
  roomAt,
  scarabY,
  scatterTrees,
  smooth,
  utcDay,
  type PayKind,
  type Sign,
  type WildsSpawn,
} from "./layout";

export { SPAWNS as WILDS_SPAWNS } from "./layout";
export type { WildsSpawn } from "./layout";

export interface WildsHost {
  earn(n: number, why: string): void;
  sound(kind: "chime" | "fanfare" | "coin" | "rumble" | "whoosh"): void;
  toast(title: string, description?: string): void;
}

export interface WildsUi {
  /** What E does here, if anything. */
  near: { emoji: string; verb: string; name: string } | null;
  /** A card to read (a glyph panel, a Watcher's words). */
  card: { title: string; text: string } | null;
  /** The Sphinx's riddle, while it is asking. */
  riddle: { q: string; a: string[]; answered: number | null; ok: boolean | null } | null;
  /** In the Sun Chamber: how many braziers burn. */
  braziers: { lit: number; total: number; solved: boolean } | null;
  /** Which room of the pyramid you are in. */
  room: string | null;
  /** On The Wilds or its bridge. */
  here: boolean;
  /** Golden scarabs found on this device, out of all of them (on The Wilds only). */
  scarabs: { found: number; total: number } | null;
  /** The Pyramid Dash, while it runs: seconds so far and the device's best. */
  dash: { t: number; best: number | null } | null;
  /** Walk the Stone, while it runs. */
  walk: WalkUi | null;
  /** The chariot race, while it runs. */
  race: RaceUi | null;
  /** The Colosseum's games: watching, or your gladiator bout. */
  arena: ArenaUi | null;
}

export interface Wilds {
  group: THREE.Group;
  boxes: WorldBox[];
  heightAt(x: number, z: number): number | null;
  contains(p: THREE.Vector3): boolean;
  /** Per frame. Returns where to put the player while the star shaft carries them. */
  update(dt: number, player: THREE.Vector3, o: { night: boolean }): THREE.Vector3 | null;
  act(player: THREE.Vector3): boolean;
  answer(i: number): void;
  closeCard(): void;
  ui(): WildsUi;
  spawn(which: WildsSpawn): { pos: THREE.Vector3; yaw: number };
  /** Entrances for the travel list and the map. */
  places: Array<{ id: string; name: string; at: THREE.Vector3; words: string[] }>;
  snowMaterials: THREE.Material[];
  debug(): Record<string, unknown>;
  /** For scripts: light a brazier as if E were pressed beside it. */
  light(sign: Sign): string;
  /** For scripts: forget the scarabs this device has found. */
  resetScarabs(): void;
  /** Walk the Stone: a pull on one rope (A/Left, D/Right, or the HUD's buttons). */
  pull(side: "left" | "right"): string | null;
  /** For scripts: the Watchers' own hooks. */
  watchers: { reset(): void; skipTo(s: number): void; debug(): Record<string, unknown> };
  /** The chariot race: touch controls, and scripts' hooks. */
  chariot: { steer(s: number): void; whip(): void; brake(on: boolean): void; start(): void; sim(seconds: number, auto?: boolean): RaceUi | null; quit(): void; debug(): Record<string, unknown> };
  /** Gladiators: touch controls, and scripts' hooks. */
  gladiator: Colosseum["gladiator"];
  /** The camera while you race a chariot, watch the games or fight (hideBody: you are drawn as the gold gladiator). */
  cameraShot(aspect: number): { eye: THREE.Vector3; look: THREE.Vector3; fov: number; hideBody?: boolean } | null;
  carryYaw(): number | null;
  launch(): void;
  dispose(): void;
}

const STORE = "city.wilds";
interface Saved {
  day: number;
  paid: number;
  got: Partial<Record<PayKind, boolean>>;
  watchers: number[];
}
function load(): Saved {
  const today = utcDay(Date.now());
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || "null") as Saved | null;
    if (s && s.day === today) return { ...s, got: s.got ?? {}, watchers: s.watchers ?? [] };
  } catch {
    /* fresh */
  }
  return { day: today, paid: 0, got: {}, watchers: [] };
}
function save(s: Saved) {
  try {
    localStorage.setItem(STORE, JSON.stringify(s));
  } catch {
    /* private mode */
  }
}

const PX = PYRAMID.x;
const PZ = PYRAMID.z;
const PY = PYRAMID.y;

/** A canvas texture, repeat-wrapped unless told otherwise. */
function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, repeat = true) {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  draw(cv.getContext("2d")!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** A soft additive halo: the stand-in for a light, which would recompile the city. */
function glowSprite(r: number, g: number, b: number, size: number) {
  const tex = canvasTex(128, 128, (c) => {
    const gr = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, `rgba(${r},${g},${b},0.95)`);
    gr.addColorStop(0.25, `rgba(${r},${g},${b},0.42)`);
    gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
    c.fillStyle = gr;
    c.fillRect(0, 0, 128, 128);
  }, false);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.scale.setScalar(size);
  return s;
}

export function buildWilds(host: WildsHost, opts: { lowDetail?: boolean } = {}): Wilds {
  const low = !!opts.lowDetail;
  const group = new THREE.Group();
  group.name = "the-wilds";
  const boxes: WorldBox[] = [];
  const trash: Array<{ dispose(): void }> = [];
  const snowMaterials: THREE.Material[] = [];
  const mat = <T extends THREE.Material>(m: T) => {
    trash.push(m);
    return m;
  };
  const geo = <T extends THREE.BufferGeometry>(g: T) => {
    trash.push(g);
    return g;
  };
  const sprite = (s: THREE.Sprite) => {
    trash.push(s.material, s.material.map!);
    return s;
  };
  const solid = (minX: number, maxX: number, minZ: number, maxZ: number, base: number, height: number) => {
    const b: WorldBox = { minX: Math.min(minX, maxX), maxX: Math.max(minX, maxX), minZ: Math.min(minZ, maxZ), maxZ: Math.max(minZ, maxZ), base, height };
    boxes.push(b);
    return b;
  };
  const vcMat = mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
  snowMaterials.push(vcMat);
  const glowMat = mat(new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0.85, roughness: 0.4 }));
  // Emissive by its own vertex colour: three multiplies emissive by the map, so
  // a white emissive over vertex colours would glow white. Patch it in.
  glowMat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      "vec3 totalEmissiveRadiance = emissive;",
      "vec3 totalEmissiveRadiance = emissive * vColor.rgb;",
    );
  };
  const addKit = (k: Kit, m: THREE.Material, name: string, shadow = true) => {
    if (k.empty) return null;
    const mesh = new THREE.Mesh(geo(k.build()), m);
    mesh.name = name;
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  // ---- The land ------------------------------------------------------------------------
  {
    const step = low ? 8 : 4;
    const x0 = WILDS.x - WILDS.hx - WILDS.r - 40;
    const x1 = WILDS.x + WILDS.hx + WILDS.r + 40;
    const z0 = WILDS.z - WILDS.hz - WILDS.r - 40;
    const z1 = WILDS.z + WILDS.hz + WILDS.r + 40;
    const nx = Math.ceil((x1 - x0) / step) + 1;
    const nz = Math.ceil((z1 - z0) / step) + 1;
    const pos = new Float32Array(nx * nz * 3);
    const col = new Float32Array(nx * nz * 3);
    const hs = new Float32Array(nx * nz);
    const c = new THREE.Color();
    const sand = new THREE.Color("#dcb36e");
    const beach = new THREE.Color("#eedcae");
    const grass = new THREE.Color("#9da95a");
    const jungle = new THREE.Color("#3e7a37");
    const rock = new THREE.Color("#a37a58");
    const mud = new THREE.Color("#6d5a3e");
    const trail = new THREE.Color("#cfb07a");
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const x = x0 + i * step;
        const z = z0 + j * step;
        let h = groundAt(x, z);
        if (inSafari(x, z)) h = SAFARI.gy - 1.2;
        const m = Math.max(Math.abs(x - PX), Math.abs(z - PZ));
        // Under the pyramid the ground drops away inward, so it never shares
        // a height with the tomb's floors (it is drawn pulled forward, and it
        // showed through the Sun Chamber as a pale band, Jack, Dec 9).
        if (m < PYRAMID.half) h = PY - 0.02 - 1.5 * smooth(PYRAMID.half, PYRAMID.half - 6, m);
        const k = j * nx + i;
        hs[k] = h;
        pos[k * 3] = x;
        pos[k * 3 + 1] = h;
        pos[k * 3 + 2] = z;
        const sd = coastDist(x, z);
        c.copy(grass).lerp(sand, desertness(x, z)).lerp(jungle, jungleness(x, z) * 0.9);
        c.lerp(beach, smooth(-26, -8, sd));
        // Steep ground is bare rock (the mesa's cliffs, the river banks).
        const slope = Math.abs(groundAt(x + 1.5, z) - groundAt(x - 1.5, z)) + Math.abs(groundAt(x, z + 1.5) - groundAt(x, z - 1.5));
        c.lerp(rock, smooth(1.6, 3.4, slope));
        // The quarry hill is grass, worn to rock only where it is steepest.
        c.lerp(grass, quarryness(x, z) * 0.7);
        if (polyDist(x, z, RIVER).d < RIVER_HALF + 3 || Math.hypot(x - POOL.x, z - POOL.z) < POOL.r + 3) c.lerp(mud, 0.55);
        // The sand road from the trailhead to the Sphinx.
        if (x > TRAILHEAD.x && x < SPHINX.x - 10 && Math.abs(z - TRAIL_Z(x)) < 3.2) c.lerp(trail, 0.8);
        const v = 1 + 0.06 * Math.sin(x * 0.17 + z * 0.11) + 0.04 * Math.sin(x * 0.05 - z * 0.07);
        col[k * 3] = c.r * v;
        col[k * 3 + 1] = c.g * v;
        col[k * 3 + 2] = c.b * v;
      }
    }
    const idx: number[] = [];
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i;
        const b = a + 1;
        const d = a + nx;
        const e = d + 1;
        if (Math.max(hs[a], hs[b], hs[d], hs[e]) < -1.5) continue;
        idx.push(a, d, b, b, d, e);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const terrainMat = mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
    snowMaterials.push(terrainMat);
    const terrain = new THREE.Mesh(geo(g), terrainMat);
    terrain.name = "the-wilds/terrain";
    terrain.receiveShadow = true;
    group.add(terrain);
  }

  // ---- Water: the rivers, the plunge pool, Thunder Falls -------------------------------
  const flowing: THREE.Texture[] = [];
  let fallsTex: THREE.Texture | null = null;
  const mists: THREE.Sprite[] = [];
  {
    const ripples = canvasTex(64, 256, (c) => {
      c.fillStyle = "#3f9db0";
      c.fillRect(0, 0, 64, 256);
      for (let i = 0; i < 70; i++) {
        c.fillStyle = `rgba(255,255,255,${0.08 + Math.random() * 0.18})`;
        c.fillRect(Math.random() * 64, Math.random() * 256, 2 + Math.random() * 10, 1 + Math.random() * 2);
      }
    });
    flowing.push(ripples);
    const waterMat = mat(new THREE.MeshStandardMaterial({ map: ripples, color: 0xb8e6ec, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.86 }));
    const ribbon = (line: Array<[number, number]>, level: (at: number) => number, cutDry: boolean) => {
      const pts: Array<[number, number]> = [];
      for (let i = 1; i < line.length; i++) {
        const [ax, az] = line[i - 1];
        const [bx, bz] = line[i];
        const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 3);
        for (let s = i === 1 ? 0 : 1; s <= n; s++) pts.push([ax + ((bx - ax) * s) / n, az + ((bz - az) * s) / n]);
      }
      const verts: number[] = [];
      const uvs: number[] = [];
      const ids: number[] = [];
      let run = 0;
      for (let i = 0; i < pts.length; i++) {
        const [px, pz] = pts[i];
        const [qx, qz] = pts[Math.min(pts.length - 1, i + 1)];
        const [ox, oz] = pts[Math.max(0, i - 1)];
        const dx = qx - ox;
        const dz = qz - oz;
        const L = Math.hypot(dx, dz) || 1;
        const nx = -dz / L;
        const nz = dx / L;
        if (i > 0) run += Math.hypot(px - pts[i - 1][0], pz - pts[i - 1][1]);
        const y = level(i / (pts.length - 1));
        const w = RIVER_HALF + 1.2;
        verts.push(px + nx * w, y, pz + nz * w, px - nx * w, y, pz - nz * w);
        uvs.push(0, run / 12, 1, run / 12);
        if (i > 0 && !(cutDry && groundAt(px, pz) < 0.15 && groundAt(ox, oz) < 0.15)) {
          const a = (i - 1) * 2;
          ids.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      g.setIndex(ids);
      g.computeVertexNormals();
      // Faces up whichever way the strip was wound.
      const n = g.getAttribute("normal") as THREE.BufferAttribute;
      if (n.count && n.getY(0) < 0) {
        for (let i = 0; i < ids.length; i += 3) {
          const t = ids[i];
          ids[i] = ids[i + 2];
          ids[i + 2] = t;
        }
        g.setIndex(ids);
        g.computeVertexNormals();
      }
      const m = new THREE.Mesh(geo(g), waterMat);
      m.renderOrder = 2;
      group.add(m);
    };
    ribbon(RIVER, (at) => riverLevel(at), true);
    const lipY = MESA.top - 1.1;
    ribbon(UPPER_RIVER, () => lipY, false);
    const pool = new THREE.Mesh(geo(new THREE.CircleGeometry(POOL.r + 1.5, 40).rotateX(-Math.PI / 2).translate(POOL.x, POOL.y, POOL.z)), waterMat);
    pool.renderOrder = 2;
    group.add(pool);
    // The falls: a sheet bowing out over the lip, its texture streaming down.
    fallsTex = canvasTex(64, 256, (c) => {
      c.fillStyle = "rgba(220,245,250,0.85)";
      c.fillRect(0, 0, 64, 256);
      for (let i = 0; i < 90; i++) {
        c.fillStyle = `rgba(255,255,255,${0.2 + Math.random() * 0.6})`;
        c.fillRect(Math.random() * 64, Math.random() * 256, 1 + Math.random() * 3, 10 + Math.random() * 40);
      }
      for (let i = 0; i < 40; i++) {
        c.fillStyle = `rgba(120,190,205,${0.2 + Math.random() * 0.3})`;
        c.fillRect(Math.random() * 64, Math.random() * 256, 1 + Math.random() * 2, 20 + Math.random() * 50);
      }
    });
    fallsTex.repeat.set(2, 1.5);
    const hgt = lipY - POOL.y;
    const sheet = new THREE.PlaneGeometry(FALLS.width, hgt, 8, 16);
    const sp = sheet.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < sp.count; i++) {
      const t = 1 - (sp.getY(i) + hgt / 2) / hgt; // 0 at the lip, 1 at the pool
      sp.setZ(i, 1.2 * Math.sqrt(t) + t * t * 1.4);
    }
    sheet.computeVertexNormals();
    // The plane's +z is out from the cliff, which faces west (-x).
    sheet.rotateY(-Math.PI / 2);
    sheet.translate(FALLS.x - 1.2, POOL.y + hgt / 2, FALLS.z);
    const fallsMat = mat(new THREE.MeshStandardMaterial({ map: fallsTex, transparent: true, opacity: 0.92, roughness: 0.3, side: THREE.DoubleSide, emissive: 0x9fd8e0, emissiveIntensity: 0.12, depthWrite: false }));
    const falls = new THREE.Mesh(geo(sheet), fallsMat);
    falls.renderOrder = 3;
    falls.name = "the-wilds/thunder-falls";
    group.add(falls);
    // Mist where it lands.
    for (let i = 0; i < (low ? 5 : 10); i++) {
      const s = sprite(glowSprite(235, 250, 255, 8 + Math.random() * 8));
      s.material.blending = THREE.NormalBlending;
      s.material.opacity = 0.45;
      s.position.set(FALLS.x - 5 - Math.random() * 8, POOL.y + 1 + Math.random() * 4, FALLS.z + (Math.random() - 0.5) * FALLS.width);
      s.userData.phase = Math.random() * 6;
      s.userData.y = s.position.y;
      group.add(s);
      mists.push(s);
    }
  }

  // ---- Trees -----------------------------------------------------------------------------
  {
    const trees = scatterTrees(low ? 520 : 1100);
    const kinds: Record<string, THREE.BufferGeometry> = {};
    {
      const k = new Kit();
      k.add(new THREE.CylinderGeometry(0.22, 0.34, 9, 6).translate(0, 4.5, 0), 0x8a6a46);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const leaf = new THREE.BoxGeometry(5.2, 0.12, 1.1).translate(2.6, 0, 0);
        const m = new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeTranslation(0, 9, 0)).multiply(new THREE.Matrix4().makeRotationZ(-0.45));
        k.add(leaf, i % 2 ? 0x4f8f3a : 0x5fa344, m);
      }
      k.add(new THREE.SphereGeometry(0.5, 6, 4).translate(0, 8.8, 0), 0x6b4a2a);
      kinds.palm = k.build();
    }
    {
      const k = new Kit();
      k.add(new THREE.CylinderGeometry(0.4, 0.7, 7, 7).translate(0, 3.5, 0), 0x6e5338);
      k.add(new THREE.IcosahedronGeometry(4.2, 1).scale(1, 0.75, 1).translate(0, 8.2, 0), 0x2f6b2c);
      k.add(new THREE.IcosahedronGeometry(3, 1).translate(2.4, 6.8, 1.2), 0x3b7d34);
      k.add(new THREE.IcosahedronGeometry(2.8, 1).translate(-2.2, 7, -1.4), 0x2a6127);
      kinds.broadleaf = k.build();
    }
    {
      const k = new Kit();
      k.add(new THREE.CylinderGeometry(0.25, 0.4, 4.5, 6).translate(0, 2.25, 0), 0x7a5b3a);
      k.add(new THREE.CylinderGeometry(4.6, 3.6, 1.1, 10).translate(0, 5, 0), 0x7d8f3d);
      k.add(new THREE.CylinderGeometry(3, 2.6, 0.8, 9).translate(1.2, 5.9, 0.6), 0x8a9c45);
      kinds.acacia = k.build();
    }
    {
      const k = new Kit();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const m = new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeRotationZ(-0.9));
        k.add(new THREE.BoxGeometry(0.1, 2.6, 0.7).translate(0, 1.3, 0), 0x3d8a3a, m);
      }
      kinds.fern = k.build();
    }
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    for (const kind of Object.keys(kinds)) {
      const list = trees.filter((t) => t.kind === kind);
      if (!list.length) {
        kinds[kind].dispose();
        continue;
      }
      const im = new THREE.InstancedMesh(geo(kinds[kind]), vcMat, list.length);
      list.forEach((t, i) => {
        q.setFromAxisAngle(up, t.yaw);
        m4.compose(new THREE.Vector3(t.x, t.y - 0.2, t.z), q, new THREE.Vector3(t.s, t.s, t.s));
        im.setMatrixAt(i, m4);
      });
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.castShadow = kind !== "fern";
      im.receiveShadow = true;
      im.name = `the-wilds/trees-${kind}`;
      group.add(im);
    }
  }

  // ---- The Wilds Bridge --------------------------------------------------------------------
  {
    const stone = new Kit();
    const road = new Kit();
    const glow = new Kit();
    const Z = BRIDGE.z;
    const W = BRIDGE.half;
    const seg = 2;
    /** A box whose top follows the deck from xa to xb. */
    const sloped = (k: Kit, xa: number, xb: number, za: number, zb: number, below: number, above: number, color: number) => {
      const ya = bridgeDeckAt(xa, Z)!;
      const yb = bridgeDeckAt(Math.min(xb, BRIDGE.x1 - 0.001), Z)!;
      const g = new THREE.BoxGeometry(xb - xa, 1, zb - za);
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const lx = p.getX(i);
        const yTop = lx < 0 ? ya : yb;
        p.setXYZ(i, (xa + xb) / 2 + lx, yTop + (p.getY(i) > 0 ? above : -below), (za + zb) / 2 + p.getZ(i));
      }
      g.computeVertexNormals();
      k.add(g, color);
      return [ya, yb] as const;
    };
    for (let x = BRIDGE.x0; x < BRIDGE.x1; x += seg) {
      const xa = x;
      const xb = Math.min(BRIDGE.x1, x + seg);
      const [ya, yb] = sloped(road, xa, xb, Z - W, Z + W, 1.1, 0, 0x3b3f47);
      for (const s of [-1, 1]) {
        // Vibe Park's boardwalk leaves the south side here: no parapet.
        if (s > 0 && xb > PARK_BRIDGE_GAP.x0 && xa < PARK_BRIDGE_GAP.x1) continue;
        const pz = Z + s * (W - 0.3);
        sloped(stone, xa, xb, pz - 0.3, pz + 0.3, 0, 1.15, 0xd8b98a);
        solid(xa, xb, pz - 0.3, pz + 0.3, Math.min(ya, yb) - 1, Math.max(ya, yb) + 1.15);
      }
      if (Math.round(x / seg) % 3 === 0) sloped(road, xa, Math.min(xb, xa + 1.2), Z - 0.12, Z + 0.12, -0.01, 0.03, 0xf3d36b);
    }
    // Piers under the deck, wading into the strait.
    for (let x = BRIDGE.x0 + 30; x < BRIDGE.x1 - 20; x += 26) {
      const y = bridgeDeckAt(x, Z)!;
      if (y < 2) continue;
      stone.box(x - 1.6, -8, Z - W + 1, x + 1.6, y - 1.1, Z + W - 1, 0xc9a877);
    }
    // Two sandstone towers with arches between, and the cables.
    const towerTop = BRIDGE.towerTop;
    for (const tx of BRIDGE.towers) {
      for (const s of [-1, 1]) {
        const tz = Z + s * (W + 1.6);
        stone.add(new THREE.CylinderGeometry(1.5, 2.4, towerTop + 8, 4).rotateY(Math.PI / 4).translate(tx, (towerTop - 8) / 2, tz), 0xd2ad78);
        stone.add(new THREE.ConeGeometry(1.9, 4, 4).rotateY(Math.PI / 4).translate(tx, towerTop + 6, tz), 0xe8c27a);
        solid(tx - 2, tx + 2, tz - 2, tz + 2, -8, towerTop + 4);
        glow.add(new THREE.SphereGeometry(0.9, 10, 8).translate(tx, towerTop + 8.6, tz), 0xffd27a);
      }
      stone.box(tx - 1.4, towerTop - 7, Z - W - 3, tx + 1.4, towerTop - 4, Z + W + 3, 0xd2ad78);
      stone.box(tx - 1.4, BRIDGE.span + 7, Z - W - 3, tx + 1.4, BRIDGE.span + 8.5, Z + W + 3, 0xc59e6a);
    }
    // Main cables: a sag between the towers, a fall to the deck at each end.
    const [ta, tb] = BRIDGE.towers;
    const cableY = (x: number) => {
      if (x <= ta) return THREE.MathUtils.lerp(BRIDGE.span + 1.5, towerTop - 1, smooth(BRIDGE.up - 30, ta, x));
      if (x >= tb) return THREE.MathUtils.lerp(towerTop - 1, BRIDGE.span + 1.5, smooth(tb, BRIDGE.down + 30, x));
      const t = (x - ta) / (tb - ta);
      return towerTop - 1 - 28 * 4 * t * (1 - t);
    };
    for (const s of [-1, 1]) {
      const cz = Z + s * (W + 1.6);
      let last: THREE.Vector3 | null = null;
      for (let x = BRIDGE.up - 30; x <= BRIDGE.down + 30; x += 6) {
        const p = new THREE.Vector3(x, cableY(x), cz);
        if (last) {
          const d = p.distanceTo(last);
          const qq = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), p.clone().sub(last).normalize());
          stone.add(new THREE.CylinderGeometry(0.28, 0.28, d, 6), 0xb8752f, new THREE.Matrix4().compose(last.clone().add(p).multiplyScalar(0.5), qq, new THREE.Vector3(1, 1, 1)));
        }
        const dy = bridgeDeckAt(x, Z);
        if (dy !== null && x % 12 === 0 && cableY(x) - dy > 2.4) stone.post(x, cz, dy + 1.1, cableY(x), 0.07, 0xb8752f, 4);
        last = p;
      }
    }
    // Lamps.
    for (let x = BRIDGE.x0 + 14; x < BRIDGE.x1; x += 22) {
      const y = bridgeDeckAt(x, Z)!;
      for (const s of [-1, 1]) {
        const lz = Z + s * (W - 0.3);
        stone.post(x, lz, y + 1.1, y + 6.2, 0.1, 0x3a3328, 6);
        glow.add(new THREE.SphereGeometry(0.36, 8, 6).translate(x, y + 6.4, lz), 0xfff0c2);
      }
    }
    // The trailhead plaza and its welcome arch.
    stone.add(new THREE.CylinderGeometry(TRAILHEAD.r - 4, TRAILHEAD.r - 3, 0.5, 40).translate(TRAILHEAD.x, TRAILHEAD.y - 0.22, TRAILHEAD.z), 0xd9bf8e);
    for (const s of [-1, 1]) {
      const az = TRAILHEAD.z + s * 8.5;
      stone.box(TRAILHEAD.x - 1.4, TRAILHEAD.y, az - 1.4, TRAILHEAD.x + 1.4, TRAILHEAD.y + 9, az + 1.4, 0xcfa56c);
      solid(TRAILHEAD.x - 1.4, TRAILHEAD.x + 1.4, az - 1.4, az + 1.4, TRAILHEAD.y - 1, TRAILHEAD.y + 9);
    }
    stone.box(TRAILHEAD.x - 1.8, TRAILHEAD.y + 9, TRAILHEAD.z - 10, TRAILHEAD.x + 1.8, TRAILHEAD.y + 11, TRAILHEAD.z + 10, 0xb98f58);
    addKit(stone, vcMat, "the-wilds/bridge");
    addKit(road, vcMat, "the-wilds/bridge-deck");
    addKit(glow, glowMat, "the-wilds/bridge-lamps", false);
    const signTex = canvasTex(1024, 192, (c) => {
      c.fillStyle = "#3b2a17";
      c.fillRect(0, 0, 1024, 192);
      c.strokeStyle = "#e8c27a";
      c.lineWidth = 8;
      c.strokeRect(10, 10, 1004, 172);
      c.fillStyle = "#ffe2a6";
      c.font = "bold 104px Georgia, serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText("THE WILDS", 512, 100);
    }, false);
    trash.push(signTex);
    const signMat = mat(new THREE.MeshStandardMaterial({ map: signTex, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.35, roughness: 0.7 }));
    for (const [x, y, rot] of [
      [TRAILHEAD.x - 1.85, TRAILHEAD.y + 10, -Math.PI / 2],
      [TRAILHEAD.x + 1.85, TRAILHEAD.y + 10, Math.PI / 2],
      [BRIDGE.towers[0] - 1.45, towerTop - 5.5, -Math.PI / 2],
    ] as const) {
      const p = new THREE.Mesh(geo(new THREE.PlaneGeometry(14, 2.6)), signMat);
      p.position.set(x, y, Z);
      p.rotation.y = rot;
      group.add(p);
    }
  }

  // ---- The Great Pyramid -------------------------------------------------------------------
  const H = PYRAMID.height;
  const B = PYRAMID.half;
  {
    const limestone = canvasTex(256, 256, (c) => {
      c.fillStyle = "#e3cf9f";
      c.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 900; i++) {
        c.fillStyle = `rgba(${150 + Math.random() * 60},${120 + Math.random() * 50},${80 + Math.random() * 40},0.12)`;
        c.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 6, 2 + Math.random() * 4);
      }
      c.fillStyle = "rgba(110,84,52,0.55)";
      for (let r = 0; r < 4; r++) {
        c.fillRect(0, r * 64 + 60, 256, 4);
        const off = r % 2 ? 0 : 64;
        for (let x = off; x < 256; x += 128) c.fillRect(x, r * 64, 3, 64);
      }
    });
    trash.push(limestone);
    const faceMat = mat(new THREE.MeshStandardMaterial({ map: limestone, roughness: 0.92 }));
    snowMaterials.push(faceMat);
    /** One face: a polygon in (along, y) mapped onto the sloped plane. */
    const face = (axis: "x" | "z", s: 1 | -1, poly: Array<[number, number]>) => {
      const shape = new THREE.Shape(poly.map(([a, y]) => new THREE.Vector2(a, y)));
      const g = new THREE.ShapeGeometry(shape);
      const p = g.attributes.position as THREE.BufferAttribute;
      const uv = new Float32Array(p.count * 2);
      for (let i = 0; i < p.count; i++) {
        const a = p.getX(i);
        const y = p.getY(i);
        const out = s * B * (1 - (y - PY) / H);
        if (axis === "x") p.setXYZ(i, PX + out, y, PZ + a);
        else p.setXYZ(i, PX + a, y, PZ + out);
        uv[i * 2] = a / 6;
        uv[i * 2 + 1] = (y - PY) / 6.4;
      }
      g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      g.computeVertexNormals();
      const n = g.attributes.normal as THREE.BufferAttribute;
      const outward = (axis === "x" ? n.getX(0) : n.getZ(0)) * s;
      if (outward < 0 && g.index) {
        const ix = g.index.array as Uint16Array;
        for (let i = 0; i < ix.length; i += 3) {
          const t = ix[i];
          ix[i] = ix[i + 2];
          ix[i + 2] = t;
        }
        g.index.needsUpdate = true;
        g.computeVertexNormals();
      }
      const m = new THREE.Mesh(geo(g), faceMat);
      m.name = "the-wilds/great-pyramid";
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    };
    const tri: Array<[number, number]> = [
      [-B, PY],
      [B, PY],
      [0, PY + H],
    ];
    // West face, the doorway cut out of its foot.
    face("x", -1, [
      [-B, PY],
      [-3.5, PY],
      [-3.5, PY + 7.6],
      [3.5, PY + 7.6],
      [3.5, PY],
      [B, PY],
      [0, PY + H],
    ]);
    face("x", 1, tri);
    face("z", -1, tri);
    face("z", 1, tri);
    // The gold capstone, and its glow.
    const capH = 5.2;
    const capHalf = (B * capH) / H;
    const gold = mat(new THREE.MeshStandardMaterial({ color: 0xffcf5a, metalness: 0.9, roughness: 0.25, emissive: 0xffa21a, emissiveIntensity: 0.35 }));
    const cap = new THREE.Mesh(geo(new THREE.ConeGeometry(capHalf * Math.SQRT2 * 1.04, capH, 4).rotateY(Math.PI / 4).translate(PX, PY + H - capH / 2 + 0.06, PZ)), gold);
    cap.name = "the-wilds/vibestone";
    group.add(cap);
    const capGlow = sprite(glowSprite(255, 210, 110, 26));
    capGlow.position.set(PX, PY + H + 1, PZ);
    group.add(capGlow);
  }

  // The inside: walls are thick slabs (so the camera's wall check sees them), with holes.
  const inside = new Kit();
  const insideGlow = new Kit();
  const SAND = 0xcdb183;
  const DARK = 0xa58b62;
  type Hole = { a0: number; a1: number; y0: number; y1: number };
  /** A wall with rectangular holes, as boxes: along x when `alongX` (c0..c1 is its z), else along z. */
  const wall = (alongX: boolean, a0: number, a1: number, c0: number, c1: number, y0: number, y1: number, holes: Hole[] = [], color = SAND) => {
    const cuts = new Set<number>([a0, a1]);
    for (const h of holes) {
      cuts.add(Math.max(a0, Math.min(a1, h.a0)));
      cuts.add(Math.max(a0, Math.min(a1, h.a1)));
    }
    const xs = [...cuts].sort((p, q) => p - q);
    for (let i = 0; i < xs.length - 1; i++) {
      const s0 = xs[i];
      const s1 = xs[i + 1];
      if (s1 - s0 < 0.01) continue;
      const mid = (s0 + s1) / 2;
      const gaps = holes.filter((h) => mid > h.a0 && mid < h.a1).map((h) => [h.y0, h.y1] as const).sort((p, q) => p[0] - q[0]);
      let y = y0;
      const spans: Array<[number, number]> = [];
      for (const [g0, g1] of gaps) {
        if (g0 > y) spans.push([y, g0]);
        y = Math.max(y, g1);
      }
      if (y < y1) spans.push([y, y1]);
      for (const [p, q] of spans) {
        if (alongX) {
          inside.box(PX + s0, p, PZ + c0, PX + s1, q, PZ + c1, color);
          solid(PX + s0, PX + s1, PZ + c0, PZ + c1, p, q);
        } else {
          inside.box(PX + c0, p, PZ + s0, PX + c1, q, PZ + s1, color);
          solid(PX + c0, PX + c1, PZ + s0, PZ + s1, p, q);
        }
      }
    }
  };
  const slab = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, color = DARK, collide = true) => {
    inside.box(PX + x0, y0, PZ + z0, PX + x1, y1, PZ + z1, color);
    if (collide) solid(PX + x0, PX + x1, PZ + z0, PZ + z1, y0, y1);
  };
  const stairY = (lx: number) => {
    if (lx >= STAIR.x0) return PY;
    if (lx <= STAIR.x1) return KING_Y;
    return PY + ((STAIR.x0 - lx) / (STAIR.x0 - STAIR.x1)) * STAIR.rise;
  };
  let sealed: { box: WorldBox; mesh: THREE.Mesh; open: number } | null = null;
  const flames: Partial<Record<Sign, THREE.Mesh>> = {};
  let lid: THREE.Mesh | null = null;
  let shaftGlow: THREE.Sprite | null = null;
  {
    // The Hall of Glyphs.
    const P = PASSAGE;
    slab(P.x0 - 2.5, P.x1, P.z0 - 1, P.z1 + 1, P.floor - 1, P.floor, 0x9c8158);
    wall(true, P.x0, P.x1, P.z0 - 1, P.z0, P.floor, P.ceil);
    wall(true, P.x0, P.x1, P.z1, P.z1 + 1, P.floor, P.ceil);
    slab(P.x0, P.x1, P.z0 - 1, P.z1 + 1, P.ceil, P.ceil + 1, DARK);
    // Roof steps over the passage, up to the face, so a climber stands on stone there.
    for (let x = -74.4; x < P.x1; x += 0.3) {
      const top = PY + H * (1 - Math.abs(x) / B) - 0.02;
      if (top > P.ceil + 1) solid(PX + x, PX + x + 0.3, PZ + P.z0 - 1.5, PZ + P.z1 + 1.5, P.ceil + 1, top);
    }
    // The portal: two pylons and a lintel standing proud of the face.
    for (const s of [-1, 1]) {
      const za = s < 0 ? -6.5 : 4;
      const zb = s < 0 ? -4 : 6.5;
      inside.box(PX - B - 2.5, PY, PZ + za, PX - B + 2, PY + 9.5, PZ + zb, 0xd9bf8e);
      solid(PX - B - 2.5, PX - B + 2, PZ + za, PZ + zb, PY - 1, PY + 9.5);
    }
    inside.box(PX - B - 2.5, PY + 7.5, PZ - 6.5, PX - B + 2, PY + 10.2, PZ + 6.5, 0xc9a774);
    solid(PX - B - 2.5, PX - B + 2, PZ - 6.5, PZ + 6.5, PY + 7.5, PY + 10.2);

    // The Sun Chamber.
    const S = SUN_HALL;
    slab(S.x0, S.x1, S.z0, S.z1, S.floor - 1, S.floor, 0xa88a5c);
    wall(false, S.z0 - 1, S.z1 + 1, S.x0 - 1, S.x0, S.floor, S.ceil, [{ a0: P.z0, a1: P.z1, y0: P.floor, y1: P.ceil }]);
    wall(false, S.z0 - 1, S.z1 + 1, S.x1, S.x1 + 1, S.floor, S.ceil);
    wall(true, S.x0 - 1, S.x1 + 1, S.z1, S.z1 + 1, S.floor, S.ceil);
    slab(S.x0 - 1, S.x1 + 1, S.z0 - 1, S.z1 + 1, S.ceil, S.ceil + 1, DARK);
    // Its north wall is the Gallery's south wall too, the Gallery's whole height.
    const G = GALLERY;
    wall(true, G.x0 - 1, G.x1 + 1, G.z1, S.z0, PY, G.ceil, [
      { a0: SEALED_DOOR.x0, a1: SEALED_DOOR.x1, y0: PY, y1: PY + SEALED_DOOR.h },
      { a0: KINGS.x0, a1: KINGS.x0 + 10, y0: KING_Y, y1: KING_Y + 8 },
    ]);
    // Columns down both sides, papyrus capitals.
    for (const x of [-30, -18, -6, 6, 18]) {
      for (const z of [-15, 15]) {
        inside.post(PX + x, PZ + z, PY, S.ceil, 1.3, 0xd6bd8c, 10);
        inside.add(new THREE.CylinderGeometry(2.1, 1.3, 1.6, 10).translate(PX + x, S.ceil - 0.8, PZ + z), 0x6f8f8a);
        solid(PX + x - 1.2, PX + x + 1.2, PZ + z - 1.2, PZ + z + 1.2, PY, S.ceil);
      }
    }
    // The dais and the Star Altar.
    slab(DAIS.x - DAIS.hx, DAIS.x + DAIS.hx, DAIS.z - DAIS.hz, DAIS.z + DAIS.hz, PY, PY + 0.4, 0xd9c49a);
    slab(DAIS.x - 2.2, DAIS.x + 2.2, DAIS.z - 1.2, DAIS.z + 1.2, PY + 0.4, PY + 1.5, 0x8a6d47);
    insideGlow.add(new THREE.OctahedronGeometry(0.7, 0).translate(PX + DAIS.x, PY + 2.4, PZ + DAIS.z), 0x9ff3ff);
    // Braziers on stands, each with its sign on a plate.
    const flameMat = mat(new THREE.MeshStandardMaterial({ color: 0xffb347, emissive: 0xff7a1a, emissiveIntensity: 2.2, transparent: true, opacity: 0.92 }));
    for (const b of BRAZIERS) {
      inside.post(PX + b.x, PZ + b.z, PY, PY + 1.4, 0.25, 0x3c3226, 6);
      inside.add(new THREE.CylinderGeometry(0.9, 0.5, 0.6, 10).translate(PX + b.x, PY + 1.7, PZ + b.z), 0x7a5b2c);
      solid(PX + b.x - 0.8, PX + b.x + 0.8, PZ + b.z - 0.8, PZ + b.z + 0.8, PY, PY + 2);
      const f = new THREE.Mesh(geo(new THREE.ConeGeometry(0.6, 1.6, 8)), flameMat);
      f.position.set(PX + b.x, PY + 2.7, PZ + b.z);
      f.visible = false;
      group.add(f);
      flames[b.sign] = f;
      const tex = canvasTex(128, 128, (c) => {
        c.fillStyle = "#2a1f14";
        c.fillRect(0, 0, 128, 128);
        c.fillStyle = "#7fe3ff";
        c.font = "84px serif";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText(b.glyph, 64, 70);
      }, false);
      trash.push(tex);
      const plate = new THREE.Mesh(geo(new THREE.PlaneGeometry(1.1, 1.1)), mat(new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.7 })));
      // Each plate faces the dais's west end, where you walk in.
      plate.position.set(PX + b.x - 0.95, PY + 0.9, PZ + b.z);
      plate.rotation.y = -Math.PI / 2;
      group.add(plate);
    }
    // The sealed door: a slab that sinks into the floor when the braziers are right.
    const door = new THREE.Mesh(geo(new THREE.BoxGeometry(SEALED_DOOR.x1 - SEALED_DOOR.x0, SEALED_DOOR.h, 1.6)), mat(new THREE.MeshStandardMaterial({ color: 0x9d7d50, roughness: 0.95 })));
    door.position.set(PX + (SEALED_DOOR.x0 + SEALED_DOOR.x1) / 2, PY + SEALED_DOOR.h / 2, PZ + SEALED_DOOR.z);
    door.castShadow = true;
    group.add(door);
    const db = solid(PX + SEALED_DOOR.x0, PX + SEALED_DOOR.x1, PZ + SEALED_DOOR.z - 0.8, PZ + SEALED_DOOR.z + 0.8, PY - 1, PY + SEALED_DOOR.h);
    sealed = { box: db, mesh: door, open: 0 };

    // The Grand Gallery and its stair.
    slab(G.x0, G.x1, G.z0, G.z1, PY - 1, PY, 0xa88a5c);
    wall(true, G.x0 - 1, G.x1 + 1, G.z0 - 1, G.z0, PY, G.ceil);
    wall(false, G.z0 - 1, G.z1, G.x0 - 1, G.x0, PY, G.ceil);
    wall(false, G.z0 - 1, G.z1, G.x1, G.x1 + 1, PY, G.ceil);
    slab(G.x0 - 1, G.x1 + 1, G.z0 - 1, G.z1, G.ceil, G.ceil + 1, DARK);
    const run = (STAIR.x0 - STAIR.x1) / STAIR.steps;
    for (let i = 1; i <= STAIR.steps; i++) {
      const xa = STAIR.x0 - i * run;
      const xb = STAIR.x0 - (i - 1) * run;
      const top = PY + (i / STAIR.steps) * STAIR.rise;
      inside.box(PX + xa, Math.max(PY, top - 1.2), PZ + G.z0, PX + xb, top, PZ + G.z1, i % 2 ? 0xc8ab7a : 0xbfa271);
      solid(PX + xa, PX + xb, PZ + G.z0, PZ + G.z1, PY, top);
    }
    // Under the stair it is solid stone (drawn in tenths, so you never see daylight through it).
    for (let i = 0; i < 10; i++) {
      const xb = STAIR.x0 - i * 6;
      const xa = xb - 6;
      const top = stairY(xb) - 1.2;
      if (top > PY + 0.1) inside.box(PX + xa, PY, PZ + G.z0, PX + xb, top, PZ + G.z1, 0x9c8158);
    }
    slab(G.x0, STAIR.x1, G.z0, G.z1, PY, KING_Y, 0xc8ab7a);
    // Torches climbing the Gallery's north wall.
    for (let i = 0; i < 8; i++) {
      const x = STAIR.x0 - 4 - i * 7.6;
      const y = stairY(x) + 2.6;
      inside.box(PX + x - 0.15, y - 0.6, PZ + G.z0 + 0.01, PX + x + 0.15, y, PZ + G.z0 + 0.4, 0x3c3226);
      insideGlow.add(new THREE.ConeGeometry(0.22, 0.6, 6).translate(PX + x, y + 0.3, PZ + G.z0 + 0.3), 0xffa340);
    }

    // The King's Chamber, over the Sun Chamber.
    const K = KINGS;
    slab(K.x0 - 1, K.x1 + 1, K.z0, K.z1 + 1, K.floor - 1, K.floor, 0x8f7552);
    wall(false, K.z0, K.z1 + 1, K.x0 - 1, K.x0, K.floor, K.ceil);
    wall(false, K.z0, K.z1 + 1, K.x1, K.x1 + 1, K.floor, K.ceil);
    wall(true, K.x0 - 1, K.x1 + 1, K.z1, K.z1 + 1, K.floor, K.ceil, [{ a0: SHAFT.x - 1.2, a1: SHAFT.x + 1.2, y0: K.floor + 1.2, y1: K.floor + 3.6 }], 0x6e5a3e);
    slab(K.x0 - 1, K.x1 + 1, K.z0, K.z1 + 1, K.ceil, K.ceil + 1, 0x5e4c33);
    // The shaft behind the hole: dark, with starlight at the end of it.
    inside.box(PX + SHAFT.x - 1.4, K.floor + 1.0, PZ + K.z1 + 1, PX + SHAFT.x + 1.4, K.floor + 3.8, PZ + K.z1 + 4, 0x15110c);
    shaftGlow = sprite(glowSprite(170, 200, 255, 3.2));
    shaftGlow.position.set(PX + SHAFT.x, K.floor + 2.4, PZ + K.z1 + 1.3);
    group.add(shaftGlow);
    // The sarcophagus of Queen Ama-Vibe, and her gold.
    const sarc = new Kit();
    sarc.box(PX + SARCOPHAGUS.x - 1.6, K.floor, PZ + SARCOPHAGUS.z - 3, PX + SARCOPHAGUS.x + 1.6, K.floor + 1.5, PZ + SARCOPHAGUS.z + 3, 0x2f6f8a);
    sarc.box(PX + SARCOPHAGUS.x - 1.7, K.floor, PZ + SARCOPHAGUS.z - 3.1, PX + SARCOPHAGUS.x + 1.7, K.floor + 0.3, PZ + SARCOPHAGUS.z + 3.1, 0xd4a640);
    for (let i = 0; i < (low ? 20 : 46); i++) {
      const a = (i * 2.399) % (Math.PI * 2);
      const r = 4 + ((i * 7) % 9) * 0.5;
      const x = PX + SARCOPHAGUS.x + Math.cos(a) * r;
      const z = PZ + SARCOPHAGUS.z + Math.sin(a) * r * 0.6 + 2;
      if (z > PZ + K.z1 - 0.6 || z < PZ + K.z0 + 0.6 || x < PX + K.x0 + 0.6 || x > PX + K.x1 - 0.6) continue;
      sarc.add(new THREE.ConeGeometry(0.4 + (i % 3) * 0.15, 0.35 + (i % 4) * 0.12, 8).translate(x, K.floor + 0.18, z), 0xf2c14e);
    }
    const sm = new THREE.Mesh(geo(sarc.build()), mat(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.6, roughness: 0.35 })));
    sm.castShadow = true;
    group.add(sm);
    solid(PX + SARCOPHAGUS.x - 1.7, PX + SARCOPHAGUS.x + 1.7, PZ + SARCOPHAGUS.z - 3.1, PZ + SARCOPHAGUS.z + 3.1, K.floor, K.floor + 1.5);
    const gold = mat(new THREE.MeshStandardMaterial({ color: 0xffcf5a, metalness: 0.85, roughness: 0.3, emissive: 0x6a4300, emissiveIntensity: 0.4 }));
    lid = new THREE.Mesh(geo(new THREE.BoxGeometry(3.6, 0.5, 6.4)), gold);
    lid.position.set(PX + SARCOPHAGUS.x, K.floor + 1.75, PZ + SARCOPHAGUS.z);
    lid.castShadow = true;
    group.add(lid);
    // Lapis eyes on the lid: Vibey's.
    for (const s of [-0.55, 0.55]) insideGlow.add(new THREE.SphereGeometry(0.3, 10, 8).scale(1, 0.4, 1).translate(PX + SARCOPHAGUS.x + s, K.floor + 2.05, PZ + SARCOPHAGUS.z - 2), 0x4fd2ff);
  }
  addKit(insideGlow, glowMat, "the-wilds/pyramid-glow", false);
  // Darker than daylight stone: it is lit by torches in there, not the sun.
  const insideMat = mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, color: 0x8c7d6a }));
  addKit(inside, insideMat, "the-wilds/pyramid-inside");
  const tomb = buildTomb({
    group, low, mat, geo, addKit, glowMat, solid,
    tex: (w, h, draw, repeat) => {
      const t = canvasTex(w, h, draw, repeat);
      trash.push(t);
      return t;
    },
    glow: (r, g, b, size) => sprite(glowSprite(r, g, b, size)),
  });

  // The glyph panels: painted, glowing faintly, readable with E.
  const panelMeshes: THREE.Mesh[] = [];
  PANELS.forEach((p, i) => {
    const tex = canvasTex(512, 384, (c) => {
      c.fillStyle = "#2a1f14";
      c.fillRect(0, 0, 512, 384);
      c.strokeStyle = "#d9a441";
      c.lineWidth = 6;
      c.strokeRect(12, 12, 488, 360);
      c.fillStyle = "#f4cf72";
      c.font = "bold 34px Georgia, serif";
      c.textAlign = "center";
      c.fillText(p.title, 256, 64);
      const signs = ["◎", "✶", "≈", "☀ ☾"];
      c.font = "120px serif";
      c.fillStyle = "#7fe3ff";
      c.fillText(signs[i], 256, 210);
      c.font = "bold 30px Georgia, serif";
      c.fillStyle = "#d9a441";
      c.fillText("◬  ☥  ◉  ⌇  ☥  ◬", 256, 296);
      c.font = "20px Georgia, serif";
      c.fillStyle = "rgba(244,207,114,0.75)";
      c.fillText("E to read", 256, 352);
    }, false);
    trash.push(tex);
    const m = mat(new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.55, roughness: 0.8 }));
    const mesh = new THREE.Mesh(geo(new THREE.PlaneGeometry(4.4, 3.3)), m);
    const z = p.side < 0 ? PASSAGE.z0 + 0.02 : PASSAGE.z1 - 0.02;
    mesh.position.set(PX + p.x, PY + 3, PZ + z);
    mesh.rotation.y = p.side < 0 ? 0 : Math.PI;
    group.add(mesh);
    panelMeshes.push(mesh);
  });
  // The lintel's inscription.
  {
    const tex = canvasTex(1024, 160, (c) => {
      c.fillStyle = "#b8925a";
      c.fillRect(0, 0, 1024, 160);
      c.fillStyle = "#4a3418";
      c.font = "bold 58px Georgia, serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText("THE HOUSE OF THE FIRST VIBE", 512, 84);
    }, false);
    trash.push(tex);
    const mesh = new THREE.Mesh(geo(new THREE.PlaneGeometry(12.6, 2)), mat(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 })));
    mesh.position.set(PX - B - 2.52, PY + 8.85, PZ);
    mesh.rotation.y = -Math.PI / 2;
    group.add(mesh);
  }

  // ---- The Vibe Sphinx ---------------------------------------------------------------------
  {
    const k = new Kit();
    const sx = SPHINX.x;
    const sz = SPHINX.z;
    const y = SPHINX.y;
    const S2 = 0xd7b77f;
    // The plinth, the body lying east-west, the head to the west, towards the city.
    k.box(sx - 24, y, sz - 9, sx + 24, y + 2.2, sz + 9, 0xc6a46e);
    k.add(new THREE.CapsuleGeometry(5.2, 22, 6, 12).rotateZ(Math.PI / 2).scale(1, 1, 1.15).translate(sx + 5, y + 7.2, sz), S2);
    k.add(new THREE.SphereGeometry(6, 12, 10).scale(1.2, 0.9, 1.25).translate(sx + 15, y + 6.4, sz), S2);
    for (const s of [-1, 1]) {
      k.box(sx - 19, y + 2.2, sz + s * 4.6 - 1.6, sx - 4, y + 4.4, sz + s * 4.6 + 1.6, S2);
      k.add(new THREE.SphereGeometry(1.8, 10, 8).scale(1.3, 0.7, 1).translate(sx - 19, y + 3.2, sz + s * 4.6), S2);
    }
    k.add(new THREE.SphereGeometry(5.4, 12, 10).scale(1, 1.25, 1).translate(sx - 7, y + 9, sz), S2);
    // The head: Vibey's square screen face in a striped headdress.
    const hx = sx - 11;
    const hy = y + 17;
    k.add(new THREE.BoxGeometry(6.6, 6.2, 6.6).translate(hx, hy, sz), 0xe6cfa0);
    k.add(new THREE.BoxGeometry(0.4, 4, 5.4).translate(hx - 3.4, hy + 0.2, sz), 0x1d2a33);
    for (let i = 0; i < 7; i++) {
      const c = i % 2 ? 0x2b5fa8 : 0xe2b443;
      for (const s of [-1, 1]) k.box(hx - 2.2 + i * 0.7, hy - 6 + i * 0.25, sz + s * 3.3, hx - 1.5 + i * 0.7, hy + 3.4, sz + s * (4.6 - i * 0.1), c);
    }
    k.box(hx - 3.4, hy + 3.1, sz - 4, hx + 3.4, hy + 4.2, sz + 4, 0xe2b443);
    k.post(hx, sz, hy + 4.2, hy + 7.5, 0.18, 0x7a5b2c, 6);
    addKit(k, vcMat, "the-wilds/sphinx");
    const eyes = new Kit();
    for (const s of [-1.3, 1.3]) eyes.add(new THREE.SphereGeometry(0.75, 12, 10).scale(0.3, 1, 1).translate(hx - 3.65, hy + 0.6, sz + s), 0x7ff3ff);
    eyes.add(new THREE.SphereGeometry(0.6, 10, 8).translate(hx, hy + 7.9, sz), 0xff6bd6);
    addKit(eyes, glowMat, "the-wilds/sphinx-eyes", false);
    solid(sx - 24, sx + 24, sz - 9, sz + 9, y - 1, y + 2.2);
    solid(sx - 8, sx + 22, sz - 6, sz + 6, y + 2.2, y + 12);
    solid(hx - 3.4, hx + 3.4, sz - 4.6, sz + 4.6, y + 9, y + 20);
  }

  // ---- The Watchers' Coast (watchers.ts): the heads, the quarry, Walk the Stone ----------
  const watchers = buildWatchers({
    group, low, mat, geo, addKit, vcMat, solid,
    sound: (k) => host.sound(k),
    toast: (t, d) => host.toast(t, d),
    payWalk: () => pay("walk", "You walked the Last Watcher home"),
  });

  // ---- The Colosseum -------------------------------------------------------------------------------
  const colosseum = buildColosseum({
    group, low, mat, geo, addKit, vcMat, glowMat, solid,
    sound: (k) => host.sound(k),
    toast: (t, d) => host.toast(t, d),
    pay: (n, why) => payN(n, why),
  });

  // ---- The Spirit of Vibes ----------------------------------------------------------------------
  let torchGlow: THREE.Sprite | null = null;
  {
    const k = new Kit();
    const sx = STATUE.x;
    const sz = STATUE.z;
    const y = STATUE.y;
    // The rock, flaring under the water.
    k.add(new THREE.CylinderGeometry(STATUE.r, STATUE.r + 7, y + 8, 28).translate(sx, (y - 8) / 2, sz), 0x8a7f72);
    k.add(new THREE.CylinderGeometry(STATUE.r - 0.5, STATUE.r - 0.5, 0.3, 28).translate(sx, y + 0.15, sz), 0xb7ad99);
    // An eleven-pointed star fort with low walls.
    const pts = 11;
    for (let i = 0; i < pts * 2; i++) {
      const a0 = (i / (pts * 2)) * Math.PI * 2;
      const a1 = ((i + 1) / (pts * 2)) * Math.PI * 2;
      const r0 = i % 2 ? 9 : 15;
      const r1 = i % 2 ? 15 : 9;
      const p0 = new THREE.Vector3(sx + Math.cos(a0) * r0, 0, sz + Math.sin(a0) * r0);
      const p1 = new THREE.Vector3(sx + Math.cos(a1) * r1, 0, sz + Math.sin(a1) * r1);
      const L = p0.distanceTo(p1);
      const ang = Math.atan2(p1.z - p0.z, p1.x - p0.x);
      const mid = p0.clone().add(p1).multiplyScalar(0.5);
      k.add(new THREE.BoxGeometry(L, 2.6, 1.2), 0xc9bda6, new THREE.Matrix4().compose(new THREE.Vector3(mid.x, y + 1.3, mid.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -ang), new THREE.Vector3(1, 1, 1)));
    }
    // The pedestal.
    k.add(new THREE.CylinderGeometry(4.6, 6.2, 16, 4).rotateY(Math.PI / 4).translate(sx, y + 8, sz), 0xd8cfbd);
    k.box(sx - 5, y + 15.8, sz - 5, sx + 5, y + 17, sz + 5, 0xc8bea9);
    solid(sx - 4.6, sx + 4.6, sz - 4.6, sz + 4.6, y - 1, y + 17);
    addKit(k, vcMat, "the-wilds/statue-base");
    const patina = new Kit();
    const PAT = 0x6fb59f;
    const PAT2 = 0x5a9d88;
    const fy = y + 17;
    // The robe, folds as ribs.
    patina.add(new THREE.CylinderGeometry(2.6, 4.2, 17, 14).translate(sx, fy + 8.5, sz), PAT);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      patina.add(new THREE.BoxGeometry(0.5, 16, 0.6).translate(sx + Math.cos(a) * 3.3, fy + 8, sz + Math.sin(a) * 3.3), PAT2);
    }
    // Shoulders, and Vibey's round head with its visor (it faces west, -x).
    patina.add(new THREE.SphereGeometry(3.2, 14, 10).scale(1.3, 0.7, 1).translate(sx, fy + 17.2, sz), PAT);
    patina.add(new THREE.SphereGeometry(2.7, 16, 12).translate(sx, fy + 20.4, sz), PAT);
    patina.add(new THREE.SphereGeometry(2.75, 16, 10, -Math.PI * 0.38, Math.PI * 0.76, Math.PI * 0.32, Math.PI * 0.3).translate(sx, fy + 20.4, sz), 0x2c4d47);
    // The crown: seven rays fanned across the brow.
    for (let i = 0; i < 7; i++) {
      const f = (i - 3) / 3;
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(sx - 0.4, fy + 23.1 - Math.abs(f) * 0.6, sz + f * 2.2),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(f * 0.9, 0, 0.18)),
        new THREE.Vector3(1, 1, 1),
      );
      patina.add(new THREE.ConeGeometry(0.42, 3.4, 4), PAT, m);
    }
    // The raised right arm (it faces west, so its right hand is to the north, -z) and the torch.
    const shoulder = new THREE.Vector3(sx, fy + 17.6, sz - 3.2);
    const hand = new THREE.Vector3(sx + 0.6, fy + 27.5, sz - 4.4);
    {
      const d = shoulder.distanceTo(hand);
      const qq = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), hand.clone().sub(shoulder).normalize());
      patina.add(new THREE.CylinderGeometry(0.9, 1.2, d, 10), PAT, new THREE.Matrix4().compose(shoulder.clone().add(hand).multiplyScalar(0.5), qq, new THREE.Vector3(1, 1, 1)));
    }
    patina.add(new THREE.CylinderGeometry(0.8, 0.5, 3.4, 10).translate(hand.x, hand.y + 1.4, hand.z), PAT2);
    patina.add(new THREE.CylinderGeometry(1.5, 0.9, 1, 12).translate(hand.x, hand.y + 3.4, hand.z), 0xd8b45a);
    // The left arm holds a tablet against the hip: VIBE ON.
    patina.add(new THREE.CylinderGeometry(0.85, 1.0, 8, 10).translate(sx - 0.6, fy + 13, sz + 3.6), PAT);
    patina.box(sx - 1.6, fy + 8.5, sz + 3.6, sx + 0.6, fy + 13, sz + 4.6, PAT2);
    addKit(patina, mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.25 })), "the-wilds/spirit-of-vibes");
    const flameMat = mat(new THREE.MeshStandardMaterial({ color: 0xffd36b, emissive: 0xffb12e, emissiveIntensity: 2.4, metalness: 0.3, roughness: 0.3 }));
    const flame = new THREE.Mesh(geo(new THREE.ConeGeometry(1.1, 3.2, 10).translate(hand.x, hand.y + 5.4, hand.z)), flameMat);
    flame.name = "the-wilds/torch-flame";
    group.add(flame);
    torchGlow = sprite(glowSprite(255, 205, 110, 16));
    torchGlow.position.set(hand.x, hand.y + 5.6, hand.z);
    group.add(torchGlow);
    const tex = canvasTex(256, 192, (c) => {
      c.fillStyle = "#5a9d88";
      c.fillRect(0, 0, 256, 192);
      c.fillStyle = "#d9f2e8";
      c.font = "bold 54px Georgia, serif";
      c.textAlign = "center";
      c.fillText("VIBE", 128, 86);
      c.fillText("ON", 128, 150);
    }, false);
    trash.push(tex);
    const tm = new THREE.Mesh(geo(new THREE.PlaneGeometry(2.1, 4.3)), mat(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 })));
    tm.position.set(sx - 1.62, fy + 10.75, sz + 4.1);
    tm.rotation.y = -Math.PI / 2;
    group.add(tm);
  }

  // ---- The oasis --------------------------------------------------------------------------
  {
    const level = oasisLevel();
    const water = new THREE.Mesh(
      geo(new THREE.CircleGeometry(OASIS.r * 1.12, 48).rotateX(-Math.PI / 2).translate(OASIS.x, level, OASIS.z)),
      mat(new THREE.MeshStandardMaterial({ color: 0x2fb7b0, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.86, emissive: 0x0b4a4a, emissiveIntensity: 0.35 })),
    );
    water.name = "the-wilds/oasis-water";
    group.add(water);
    const ok = new Kit();
    const fr = new Kit();
    // Palms leaning over the water.
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.3;
      const r = OASIS.r * (1.25 + (i % 3) * 0.18);
      const bx = OASIS.x + Math.cos(a) * r;
      const bz = OASIS.z + Math.sin(a) * r;
      const by = groundAt(bx, bz) - 0.2;
      const lean = 0.18 + (i % 2) * 0.1;
      const hgt = 7 + (i % 4) * 1.3;
      let px = bx;
      let pz = bz;
      let py = by;
      for (let k = 0; k < 7; k++) {
        const t = (k + 1) / 7;
        const nx = bx - Math.cos(a) * lean * hgt * t * t;
        const nz = bz - Math.sin(a) * lean * hgt * t * t;
        const ny = by + hgt * t;
        const d = Math.hypot(nx - px, ny - py, nz - pz);
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(nx - px, ny - py, nz - pz).normalize());
        ok.add(new THREE.CylinderGeometry(0.22 - k * 0.012, 0.26 - k * 0.012, d, 7), k % 2 ? 0x8a6a3e : 0x7a5c34, new THREE.Matrix4().compose(new THREE.Vector3((px + nx) / 2, (py + ny) / 2, (pz + nz) / 2), q, new THREE.Vector3(1, 1, 1)));
        px = nx;
        py = ny;
        pz = nz;
      }
      for (let f = 0; f < 8; f++) {
        const fa = (f / 8) * Math.PI * 2;
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(px + Math.cos(fa) * 1.7, py - 0.35, pz + Math.sin(fa) * 1.7),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -fa, 0.42, "YXZ")),
          new THREE.Vector3(1, 1, 1),
        );
        fr.add(new THREE.BoxGeometry(3.6, 0.06, 0.8), f % 2 ? 0x3f8a3a : 0x2f7a33, m);
      }
      fr.add(new THREE.SphereGeometry(0.35, 6, 5).translate(px, py - 0.4, pz), 0x7a5a2a);
    }
    // A ring of stones, a striped tent with rugs, and a camel having a rest.
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2;
      const x = OASIS.x + Math.cos(a) * OASIS.r * 1.08;
      const z = OASIS.z + Math.sin(a) * OASIS.r * 1.08;
      ok.add(new THREE.DodecahedronGeometry(0.55 + (i % 3) * 0.2, 0).translate(x, Math.max(level, groundAt(x, z)) + 0.1, z), i % 2 ? 0xb69a72 : 0xa48660);
    }
    const tx = OASIS.x + 4;
    const tz = OASIS.z + OASIS.r * 1.9;
    const ty = groundAt(tx, tz);
    // The tent: a striped peak on four poles, open at the front.
    ok.add(new THREE.ConeGeometry(4, 2.4, 4, 1, true).rotateY(Math.PI / 4).translate(tx, ty + 3.6, tz), 0xf2e3c0);
    ok.add(new THREE.ConeGeometry(4.05, 0.5, 4, 1, true).rotateY(Math.PI / 4).translate(tx, ty + 2.65, tz), 0xc0392b);
    ok.add(new THREE.ConeGeometry(1.3, 0.8, 4, 1, true).rotateY(Math.PI / 4).translate(tx, ty + 4.4, tz), 0xc0392b);
    for (const [dx, dz] of [[-2.7, -2.7], [2.7, -2.7], [-2.7, 2.7], [2.7, 2.7]]) ok.post(tx + dx, tz + dz, ty, ty + 2.5, 0.08, 0x6b4a2a);
    ok.box(tx - 2.8, ty + 0.4, tz + 2.6, tx + 2.8, ty + 2.4, tz + 2.75, 0xe9d7b0);
    ok.box(tx - 3.4, ty + 0.02, tz - 4.2, tx + 3.4, ty + 0.06, tz - 2.2, 0x9b2d30);
    ok.box(tx - 2.6, ty + 0.06, tz - 3.9, tx + 2.6, ty + 0.08, tz - 2.5, 0xe0b04a);
    {
      const cx = OASIS.x - OASIS.r * 1.7;
      const cz = OASIS.z - 5;
      const cy = groundAt(cx, cz);
      const CAMEL = 0xc8a06a;
      ok.add(new THREE.SphereGeometry(1, 12, 8).scale(1.5, 0.75, 0.85).translate(cx, cy + 0.8, cz), CAMEL);
      ok.add(new THREE.SphereGeometry(0.6, 10, 8).translate(cx, cy + 1.45, cz), CAMEL);
      ok.add(new THREE.CylinderGeometry(0.22, 0.3, 1.6, 8).rotateZ(-0.6).translate(cx + 1.65, cy + 1.45, cz), CAMEL);
      ok.box(cx + 1.95, cy + 1.9, cz - 0.22, cx + 2.75, cy + 2.32, cz + 0.22, CAMEL);
      ok.box(cx - 1.2, cy + 0.05, cz - 0.7, cx + 1.2, cy + 0.35, cz + 0.7, 0xb08850);
      ok.box(cx - 0.7, cy + 1.25, cz - 0.95, cx + 0.7, cy + 1.32, cz + 0.95, 0x9b2d30);
      solid(cx - 1.6, cx + 2.8, cz - 0.9, cz + 0.9, cy, cy + 1.9);
    }
    addKit(ok, vcMat, "the-wilds/oasis");
    addKit(fr, mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide })), "the-wilds/oasis-fronds");
  }

  // ---- The scarabs, the Dash stone and the Scarab Keeper's tablet -----------------------------
  const scarabMeshes: Array<{ id: string; mesh: THREE.Mesh; halo: THREE.Sprite; y: number }> = [];
  {
    const sk = new Kit();
    sk.add(new THREE.SphereGeometry(0.32, 14, 10).scale(0.8, 0.5, 1.1), 0xe9b83f);
    sk.add(new THREE.SphereGeometry(0.15, 10, 8).scale(1.1, 0.7, 0.8).translate(0, 0.02, 0.38), 0xc99a2a);
    sk.box(-0.012, 0.12, -0.32, 0.012, 0.17, 0.3, 0x8a6a1a);
    for (const s of [-1, 1]) {
      for (let k = 0; k < 3; k++) sk.box(s * 0.2, -0.05, -0.18 + k * 0.17, s * 0.42, -0.02, -0.15 + k * 0.17, 0x8a6a1a);
    }
    const g = geo(sk.build());
    const m = mat(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.85, roughness: 0.25, emissive: 0x7a4a00, emissiveIntensity: 0.55 }));
    for (const sc of SCARABS) {
      const y = scarabY(sc);
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(sc.x, y, sc.z);
      mesh.scale.setScalar(1.4);
      mesh.name = "the-wilds/scarab-" + sc.id;
      group.add(mesh);
      const halo = sprite(glowSprite(255, 210, 90, 2.4));
      halo.position.set(sc.x, y, sc.z);
      group.add(halo);
      scarabMeshes.push({ id: sc.id, mesh, halo, y });
    }
    // The Dash's start stone: a round pad and an obelisk with its name.
    const dk = new Kit();
    const dy = groundAt(DASH.x, DASH.z);
    dk.add(new THREE.CylinderGeometry(DASH.r, DASH.r + 0.3, 0.3, 32).translate(DASH.x, dy + 0.1, DASH.z), 0xd9bf8e);
    dk.add(new THREE.TorusGeometry(DASH.r - 0.35, 0.12, 6, 40).rotateX(Math.PI / 2).translate(DASH.x, dy + 0.27, DASH.z), 0xe0b04a);
    dk.box(DASH.x - 0.7, dy, DASH.z - DASH.r - 2.2, DASH.x + 0.7, dy + 6, DASH.z - DASH.r - 0.8, 0xcfb07a);
    dk.add(new THREE.ConeGeometry(1, 1.2, 4).rotateY(Math.PI / 4).translate(DASH.x, dy + 6.6, DASH.z - DASH.r - 1.5), 0xe0b04a);
    solid(DASH.x - 0.7, DASH.x + 0.7, DASH.z - DASH.r - 2.2, DASH.z - DASH.r - 0.8, dy - 1, dy + 6);
    // The tablet at the trailhead.
    const tx = TRAILHEAD.x + 13;
    const tz = TRAILHEAD.z - 12;
    const ty = TRAILHEAD.y;
    dk.box(tx - 0.4, ty, tz - 1.6, tx + 0.4, ty + 2.6, tz + 1.6, 0xb69a6a);
    dk.box(tx - 0.6, ty, tz - 2, tx + 0.6, ty + 0.4, tz + 2, 0x9c8158);
    solid(tx - 0.6, tx + 0.6, tz - 2, tz + 2, ty - 1, ty + 2.6);
    addKit(dk, vcMat, "the-wilds/dash-and-tablet");
    const paintSign = (text: string[], w: number, h: number) =>
      canvasTex(512, Math.round((512 * h) / w), (c) => {
        c.fillStyle = "#3a2614";
        c.fillRect(0, 0, 512, 512);
        c.fillStyle = "#f4cf72";
        c.textAlign = "center";
        c.textBaseline = "middle";
        const H = (512 * h) / w;
        c.font = "bold 46px Georgia, serif";
        text.forEach((t, i) => c.fillText(t, 256, ((i + 1) * H) / (text.length + 1)));
      }, false);
    const t1 = paintSign(["PYRAMID", "DASH", "Start here,", "finish on top"], 1.2, 4.4);
    const t2 = paintSign(["🪲 THE NINE", "GOLDEN SCARABS", "E to read"], 3, 2.2);
    trash.push(t1, t2);
    const s1 = new THREE.Mesh(geo(new THREE.PlaneGeometry(1.2, 4.4)), mat(new THREE.MeshStandardMaterial({ map: t1, emissive: 0xffffff, emissiveMap: t1, emissiveIntensity: 0.35 })));
    s1.position.set(DASH.x, dy + 3, DASH.z - DASH.r - 0.78);
    group.add(s1);
    const s2 = new THREE.Mesh(geo(new THREE.PlaneGeometry(3, 2.2)), mat(new THREE.MeshStandardMaterial({ map: t2, emissive: 0xffffff, emissiveMap: t2, emissiveIntensity: 0.35 })));
    s2.position.set(tx - 0.42, ty + 1.4, tz);
    s2.rotation.y = -Math.PI / 2;
    group.add(s2);
  }

  // ---- The game ------------------------------------------------------------------------------
  let saved = load();
  let lit: Sign[] = [];
  let solved = false;
  let lidOpen = 0;
  let lidTaken = false;
  let card: WildsUi["card"] = null;
  let cardSpot = "";
  let riddle: WildsUi["riddle"] = null;
  let flight: { t: number; from: THREE.Vector3 } | null = null;
  const lastPlayer = new THREE.Vector3(1e6, 0, 1e6);
  const out = new THREE.Vector3();
  const apex = new THREE.Vector3(PX, PY + H + 0.15, PZ);
  let time = 0;
  // The scarabs this device has found, for good (not reset each day).
  const SCARAB_STORE = "city.wilds.scarabs";
  const loadScarabs = (): string[] => {
    try {
      const v = JSON.parse(localStorage.getItem(SCARAB_STORE) || "[]");
      return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
    } catch {
      return [];
    }
  };
  let found = new Set(loadScarabs());
  for (const sm of scarabMeshes) sm.mesh.visible = sm.halo.visible = !found.has(sm.id);
  // The Pyramid Dash: armed on the start stone, running once you step off it.
  const DASH_STORE = "city.wilds.dash";
  let dashArmed = false;
  let dashT0: number | null = null;
  let dashBest: number | null = (() => {
    const v = Number(localStorage.getItem(DASH_STORE));
    return Number.isFinite(v) && v > 0 ? v : null;
  })();

  const payN = (n: number, why: string) => {
    saved = load();
    const k = Math.max(0, Math.min(n, PAY.dailyCap - saved.paid));
    saved.paid += k;
    save(saved);
    if (k > 0) host.earn(k, why);
  };

  const pay = (kind: PayKind, why: string) => {
    saved = load();
    if (saved.got[kind]) return;
    const n = Math.max(0, Math.min(PAY[kind], PAY.dailyCap - saved.paid));
    saved.got[kind] = true;
    saved.paid += n;
    save(saved);
    if (n > 0) host.earn(n, why);
  };

  type Spot = { key: string; emoji: string; verb: string; name: string; run: () => void };
  const spotAt = (p: THREE.Vector3): Spot | null => {
    const lx = p.x - PX;
    const lz = p.z - PZ;
    const room = roomAt(p.x, p.y, p.z);
    if (room === PASSAGE) {
      for (const pn of PANELS) {
        if (Math.abs(lx - pn.x) < 3) {
          return {
            key: "panel:" + pn.x, emoji: "📜", verb: "Read the glyphs", name: pn.title,
            run: () => {
              card = card && card.title === pn.title ? null : { title: pn.title, text: pn.text };
              host.sound("chime");
            },
          };
        }
      }
    }
    if (room === SUN_HALL) {
      for (const b of BRAZIERS) {
        if (Math.hypot(lx - b.x, lz - b.z) < 3) {
          if (solved || lit.includes(b.sign)) return null;
          return { key: "brazier:" + b.sign, emoji: "🔥", verb: `Light ${b.name}`, name: `${b.glyph} brazier`, run: () => void lightOne(b.sign) };
        }
      }
      if (!solved && Math.abs(lx - (SEALED_DOOR.x0 + SEALED_DOOR.x1) / 2) < 5 && Math.abs(lz - SEALED_DOOR.z) < 4) {
        return { key: "door", emoji: "🚪", verb: "Push the door", name: "Sealed door", run: () => {
          host.sound("rumble");
          card = { title: "The sealed door", text: "It will not move. Four braziers stand round the altar, cold. The Hall of Glyphs tells the order to light them in." };
        } };
      }
    }
    if (room === KINGS) {
      if (tomb.nearWrappy(p)) {
        return { key: "wrappy", emoji: "🧻", verb: "Talk to Wrappy", name: "The Queen's mummy", run: () => {
          card = { title: "Wrappy", text: tomb.line() };
          host.sound("chime");
        } };
      }
      if (Math.hypot(lx - SARCOPHAGUS.x, lz - SARCOPHAGUS.z) < 4.5 && !lidTaken) {
        return { key: "sarc", emoji: "⚱️", verb: "Open the sarcophagus", name: "Queen Ama-Vibe", run: () => {
          lidTaken = true;
          host.sound("rumble");
          card = { title: "Queen Ama-Vibe", text: "Inside, no Queen: a mirror of polished gold, and words round its rim. \"Whoever reads this carries the Vibe now. Keep it loud.\" She left you her gold. Then, behind you, a case in the corner creaks open..." };
          tomb.wake();
          pay("sarcophagus", "Queen Ama-Vibe's gold");
        } };
      }
      // The First Drawing: a piece, folded under the Queen's mirror (src/mystery).
      if (Math.hypot(lx - SARCOPHAGUS.x, lz - SARCOPHAGUS.z) < 4.5 && lidTaken && !hasPiece("pyramid")) {
        return { key: "drawing", emoji: "🖍️", verb: "Look under the gold mirror", name: "Something is folded under it", run: () => {
          host.sound("chime");
          findPiece("pyramid");
        } };
      }
      if (Math.abs(lx - SHAFT.x) < 2.6 && Math.abs(lz - SHAFT.z) < 2.4) {
        return { key: "shaft", emoji: "🌠", verb: "Climb into the star shaft", name: "It points at the stars", run: () => launch() };
      }
    }
    if (!room) {
      if (Math.hypot(p.x - (TRAILHEAD.x + 12), p.z - (TRAILHEAD.z - 12)) < 3.6) {
        return { key: "tablet", emoji: "🪲", verb: "Read the tablet", name: "The nine golden scarabs", run: () => {
          const left = SCARABS.filter((sc) => !found.has(sc.id));
          card = {
            title: `The nine golden scarabs: ${found.size} of ${SCARABS.length} found`,
            text: left.length
              ? "Queen Ama-Vibe hid nine gold scarabs round the Wilds. Walk into one to pick it up. Still out there:\n\n" + left.map((sc) => "🪲 " + sc.hint).join("\n")
              : "You found all nine. The Queen would be proud. The capstone shines a little brighter for you.",
          };
          host.sound("chime");
        } };
      }
      if (Math.hypot(p.x - (SPHINX.x - 22), p.z - SPHINX.z) < 10 && p.y < SPHINX.y + 6) {
        return { key: "sphinx", emoji: "🦁", verb: "Hear the Sphinx's riddle", name: "The Vibe Sphinx", run: () => {
          if (riddle) {
            riddle = null;
            return;
          }
          const r = riddleFor(utcDay(Date.now()));
          riddle = { q: r.q, a: r.a.slice(), answered: null, ok: null };
          host.sound("chime");
        } };
      }
      const cs = colosseum.spot(p);
      if (cs) {
        return { key: cs.key, emoji: cs.emoji, verb: cs.verb, name: cs.name, run: () => {
          card = cs.run();
        } };
      }
      const ws = watchers.spot(p);
      if (ws) {
        return { key: ws.key, emoji: ws.emoji, verb: ws.verb, name: ws.name, run: () => {
          const c = ws.run();
          card = c;
        } };
      }
      for (let i = 0; i < WATCHERS.length; i++) {
        const w = WATCHERS[i];
        if (Math.hypot(p.x - w.x, p.z - (w.z + 6)) < 5) {
          return { key: "watcher:" + i, emoji: "🗿", verb: "Listen", name: `Watcher ${i + 1}`, run: () => {
            card = { title: `Watcher ${i + 1} of 7`, text: w.line };
            host.sound("chime");
            saved = load();
            if (!saved.watchers.includes(i)) {
              saved.watchers.push(i);
              save(saved);
              if (saved.watchers.length === WATCHERS.length) pay("watchers", "You listened to all seven Watchers");
            }
          } };
        }
      }
    }
    return null;
  };

  function lightOne(sign: Sign) {
    const r = lightBrazier(lit, sign);
    lit = r.lit;
    if (r.result === "wrong") {
      host.sound("rumble");
      host.toast("💨 The flames die", "Sand pours from the ceiling. That is not the order the Hall of Glyphs tells.");
    } else if (r.result === "ok") host.sound("chime");
    else if (r.result === "solved") {
      solved = true;
      host.sound("fanfare");
      host.toast("☀️ The sealed door sinks into the floor", "The Grand Gallery is open. Climb it to the King's Chamber.");
      pay("braziers", "You lit the four braziers in order");
    }
    return r.result;
  }

  function launch() {
    if (flight) return;
    flight = { t: 0, from: lastPlayer.clone() };
    card = null;
    host.sound("whoosh");
  }

  const update: Wilds["update"] = (dt, player, o) => {
    time += dt;
    lastPlayer.copy(player);
    const walkCarry = watchers.update(dt, player, o.night);
    const raceCarry = colosseum.update(dt, player, o.night);
    for (const t of flowing) t.offset.y -= dt * 0.35;
    if (fallsTex) fallsTex.offset.y += dt * 1.1;
    if (torchGlow) torchGlow.scale.setScalar((o.night ? 22 : 15) + Math.sin(time * 3.1) * 1.2);
    for (const m of mists) {
      m.position.y = m.userData.y + Math.sin(time * 0.7 + m.userData.phase) * 1.2;
      m.material.opacity = 0.32 + Math.sin(time * 0.9 + m.userData.phase) * 0.12;
    }
    const near = Math.abs(player.x - PX) < 140 && Math.abs(player.z - PZ) < 140;
    for (const b of BRAZIERS) {
      const f = flames[b.sign];
      if (!f) continue;
      f.visible = solved || lit.includes(b.sign);
      if (f.visible && near) f.scale.set(1 + Math.sin(time * 11 + f.id) * 0.08, 1 + Math.sin(time * 7 + f.id) * 0.15, 1 + Math.cos(time * 9 + f.id) * 0.08);
    }
    if (sealed && solved && sealed.open < 1) {
      sealed.open = Math.min(1, sealed.open + dt / 3);
      sealed.mesh.position.y = PY + SEALED_DOOR.h / 2 - sealed.open * (SEALED_DOOR.h + 0.2);
      if (sealed.open > 0.6) sealed.box.height = -50;
    }
    if (lid && lidTaken && lidOpen < 1) {
      lidOpen = Math.min(1, lidOpen + dt / 2);
      lid.position.x = PX + SARCOPHAGUS.x + lidOpen * 3.4;
      lid.rotation.z = -lidOpen * 0.35;
    }
    if (shaftGlow) shaftGlow.material.opacity = 0.6 + Math.sin(time * 2) * 0.3;
    tomb.update(dt, time, near);
    // Scarabs turn and bob; walk into one to pick it up.
    for (const sm of scarabMeshes) {
      if (!sm.mesh.visible) continue;
      const dx = player.x - sm.mesh.position.x;
      const dz = player.z - sm.mesh.position.z;
      if (dx * dx + dz * dz > 160 * 160) continue;
      sm.mesh.rotation.y = time * 1.6;
      sm.mesh.position.y = sm.y + 0.25 + Math.sin(time * 2.2 + sm.y) * 0.15;
      sm.halo.position.y = sm.mesh.position.y;
      if (dx * dx + dz * dz < 2.2 * 2.2 && Math.abs(player.y + 0.8 - sm.mesh.position.y) < 2.4) {
        found.add(sm.id);
        try {
          localStorage.setItem(SCARAB_STORE, JSON.stringify([...found]));
        } catch {
          /* private mode */
        }
        sm.mesh.visible = sm.halo.visible = false;
        host.sound("coin");
        if (found.size === SCARABS.length) {
          host.sound("fanfare");
          host.toast("🪲 All nine golden scarabs!", "Queen Ama-Vibe's whole collection. You are the Scarab Keeper now.");
          payN(SCARAB_PAY, "A golden scarab");
          pay("scarabs", "All nine golden scarabs");
        } else {
          host.toast(`🪲 Golden scarab ${found.size} of ${SCARABS.length}`, "The tablet at the trailhead has clues for the rest.");
          payN(SCARAB_PAY, "A golden scarab");
        }
      }
    }
    // The Pyramid Dash.
    {
      const onStone = Math.hypot(player.x - DASH.x, player.z - DASH.z) < DASH.r;
      if (dashT0 === null) {
        if (onStone && !dashArmed) {
          dashArmed = true;
          host.toast("🏃 Pyramid Dash", "Step off the stone to start the clock. Finish on the capstone.");
        } else if (dashArmed && !onStone && Math.hypot(player.x - DASH.x, player.z - DASH.z) > DASH.r + 0.6) {
          dashArmed = false;
          dashT0 = time;
          host.sound("whoosh");
        }
      } else {
        const t = time - dashT0;
        if (onCapstone(player.x, player.y, player.z)) {
          dashT0 = null;
          const record = dashBest === null || t < dashBest;
          if (record) {
            dashBest = t;
            try {
              localStorage.setItem(DASH_STORE, String(t));
            } catch {
              /* private mode */
            }
          }
          host.sound("fanfare");
          host.toast(`${record ? "🏆 New record" : "🔺 On top"}: Pyramid Dash in ${t.toFixed(1)} s`, record ? "Your best yet." : `Your best is ${dashBest!.toFixed(1)} s.`);
          pay("dash", "You ran the Pyramid Dash");
        } else if (t > DASH.limit || Math.hypot(player.x - PX, player.z - PZ) > 420 || onStone) {
          dashT0 = null;
          dashArmed = onStone;
          if (!onStone) host.toast("🏃 Pyramid Dash", "Out of time. Back to the start stone to try again.");
        }
      }
    }
    if (near) {
      for (let i = 0; i < panelMeshes.length; i++) {
        const m = panelMeshes[i].material as THREE.MeshStandardMaterial;
        m.emissiveIntensity = Math.abs(player.x - (PX + PANELS[i].x)) < 3.5 && Math.abs(player.z - PZ) < 4 ? 0.95 : 0.45;
      }
    }
    // A card closes itself when you walk away from what it was about.
    const s = spotAt(player);
    if (card) {
      if (!cardSpot) cardSpot = s?.key ?? "";
      if (!s || s.key !== cardSpot) {
        card = null;
        cardSpot = "";
      }
    } else cardSpot = "";
    if (riddle && Math.hypot(player.x - (SPHINX.x - 22), player.z - SPHINX.z) > 14) riddle = null;
    // Standing on the capstone.
    if (!flight && player.y > PY + H - 7 && Math.abs(player.x - PX) < 6 && Math.abs(player.z - PZ) < 6) {
      saved = load();
      if (!saved.got.capstone) {
        host.toast("🔺 On top of the Great Pyramid", "The Vibestone hums under your feet. Vibe City is the glow across the water.");
        pay("capstone", "You stood on the Vibestone");
      }
    }
    // The star shaft: a moment of starlight, then up through the stone to the top.
    if (flight) {
      flight.t += dt;
      const t = flight.t;
      if (t < 0.7) out.copy(flight.from).setY(flight.from.y + t * 0.6);
      else {
        const k = smooth(0.7, 3.0, t);
        out.lerpVectors(flight.from, apex, k);
        out.y += Math.sin(k * Math.PI) * 14;
      }
      if (t >= 3.0) {
        out.copy(apex);
        flight = null;
        host.toast("🌠 Out of the star shaft", "You are on the capstone of the Great Pyramid. Walk down any face, carefully.");
        host.sound("fanfare");
      }
      return out;
    }
    if (walkCarry) return out.copy(walkCarry);
    if (raceCarry) return out.copy(raceCarry);
    // The Colosseum's stone: walked into from the gate cut or the terrace, back out.
    const cpush = colosseumPushOut(player.x, player.y, player.z);
    if (cpush) return out.set(cpush.x, player.y, cpush.z);
    // Solid stone: a jetpack or a fast run into a face lands you back on it.
    const push = pyramidPushOut(player.x, player.y, player.z);
    if (push) return out.set(push.x, push.y, push.z);
    return null;
  };

  const places: Wilds["places"] = [
    { id: "the-wilds", name: "The Wilds (over the bridge)", at: new THREE.Vector3(SPAWNS.wilds.x, TRAILHEAD.y + 0.3, SPAWNS.wilds.z), words: ["the wilds", "wilds", "the wild", "nature", "wilds bridge", "the bridge east", "jungle", "desert", "savanna"] },
    { id: "great-pyramid", name: "The Great Pyramid", at: new THREE.Vector3(SPAWNS.pyramid.x, PY + 0.3, SPAWNS.pyramid.z), words: ["great pyramid", "pyramid", "the pyramid", "pyramids", "egypt", "tomb", "tombs", "mummy", "pharaoh", "king's chamber", "kings chamber", "treasure", "capstone"] },
    { id: "vibe-sphinx", name: "The Vibe Sphinx", at: new THREE.Vector3(SPAWNS.sphinx.x, PY + 0.3, SPAWNS.sphinx.z), words: ["sphinx", "the sphinx", "riddle", "riddles", "vibe sphinx"] },
    { id: "the-watchers", name: "The Watchers (stone heads)", at: new THREE.Vector3(SPAWNS.watchers.x, groundAt(SPAWNS.watchers.x, SPAWNS.watchers.z) + 0.3, SPAWNS.watchers.z), words: ["watchers", "the watchers", "stone heads", "giant heads", "easter island", "easter island heads", "moai", "head statues"] },
    { id: "watchers-quarry", name: "The Quarry (Walk the Stone)", at: new THREE.Vector3(SPAWNS.quarry.x, groundAt(SPAWNS.quarry.x, SPAWNS.quarry.z) + 0.3, SPAWNS.quarry.z), words: ["quarry", "the quarry", "walk the stone", "last watcher", "the last watcher", "buried heads", "crater lake", "volcano"] },
    { id: "thunder-falls", name: "Thunder Falls", at: new THREE.Vector3(SPAWNS.falls.x, groundAt(SPAWNS.falls.x, SPAWNS.falls.z) + 0.3, SPAWNS.falls.z), words: ["thunder falls", "falls", "waterfall", "the waterfall", "river", "jungle"] },
    { id: "the-colosseum", name: "The Colosseum (chariot race)", at: new THREE.Vector3(SPAWNS.colosseum.x, groundAt(SPAWNS.colosseum.x, SPAWNS.colosseum.z) + 0.3, SPAWNS.colosseum.z), words: ["colosseum", "the colosseum", "coliseum", "rome", "roman", "amphitheatre", "amphitheater", "arena", "gladiator", "gladiators", "chariot", "chariots", "chariot race", "circus maximus", "ben hur", "emperor", "horses", "horse race"] },
    { id: "the-oasis", name: "The Oasis", at: new THREE.Vector3(SPAWNS.oasis.x, groundAt(SPAWNS.oasis.x, SPAWNS.oasis.z) + 0.3, SPAWNS.oasis.z), words: ["oasis", "the oasis", "camel", "palm trees", "desert spring", "scarab", "scarabs", "golden scarabs"] },
    { id: "spirit-of-vibes", name: "The Spirit of Vibes (harbour statue)", at: new THREE.Vector3(SPAWNS.statue.x, STATUE.y + 0.3, SPAWNS.statue.z), words: ["spirit of vibes", "the statue", "harbour statue", "harbor statue", "statue of liberty", "liberty", "the torch", "big statue"] },
  ];

  return {
    group,
    boxes,
    heightAt,
    contains: (p) => inWilds(p.x, p.z) && p.y > -6 && p.y < 160,
    update,
    act(p) {
      const s = spotAt(p);
      if (!s) return false;
      s.run();
      cardSpot = card ? s.key : "";
      return true;
    },
    answer(i: number) {
      if (!riddle || riddle.answered !== null) return;
      const r = riddleFor(utcDay(Date.now()));
      riddle.answered = i;
      riddle.ok = i === r.ok;
      if (riddle.ok) {
        host.sound("fanfare");
        pay("riddle", "You answered the Sphinx's riddle");
      } else host.sound("rumble");
    },
    closeCard() {
      card = null;
      riddle = null;
    },
    ui() {
      const p = lastPlayer;
      const s = flight ? null : spotAt(p);
      const room = roomAt(p.x, p.y, p.z);
      return {
        near: s ? { emoji: s.emoji, verb: s.verb, name: s.name } : null,
        card,
        riddle,
        braziers: room === SUN_HALL ? { lit: solved ? 4 : lit.length, total: 4, solved } : null,
        room: room ? room.name : null,
        here: inWilds(p.x, p.z),
        scarabs: inWilds(p.x, p.z) ? { found: found.size, total: SCARABS.length } : null,
        dash: dashT0 !== null ? { t: time - dashT0, best: dashBest } : null,
        walk: watchers.walk(),
        race: colosseum.race(),
        arena: colosseum.arena(),
      };
    },
    spawn(which) {
      const s = SPAWNS[which];
      let y = heightAt(s.x, s.z) ?? 1;
      if (which === "tomb") y = PY;
      return { pos: new THREE.Vector3(s.x, y + 0.3, s.z), yaw: s.yaw };
    },
    places,
    snowMaterials,
    debug: () => ({ scarabs: [...found], dash: { armed: dashArmed, running: dashT0 !== null, best: dashBest }, wrappy: tomb.awake(), player: lastPlayer.toArray().map((v) => Math.round(v * 10) / 10), lit: [...lit], solved, lidTaken, flight: !!flight, saved: load(), room: roomAt(lastPlayer.x, lastPlayer.y, lastPlayer.z)?.name ?? null, boxes: boxes.length }),
    light: (sign) => lightOne(sign),
    pull: (side) => watchers.pull(side),
    watchers: { reset: () => watchers.reset(), skipTo: (s) => watchers.skipTo(s), debug: () => watchers.debug() },
    chariot: {
      steer: (v) => colosseum.steer(v),
      whip: () => colosseum.whip(),
      brake: (on) => colosseum.brake(on),
      start: () => colosseum.start(),
      sim: (sec, auto) => colosseum.sim(sec, auto),
      quit: () => colosseum.quit(),
      debug: () => colosseum.debug(),
    },
    gladiator: colosseum.gladiator,
    cameraShot: (aspect) => colosseum.cameraShot(aspect),
    carryYaw: () => colosseum.yaw(),
    resetScarabs() {
      found = new Set();
      try {
        localStorage.removeItem(SCARAB_STORE);
      } catch {
        /* private mode */
      }
      for (const sm of scarabMeshes) sm.mesh.visible = sm.halo.visible = true;
    },
    launch,
    dispose() {
      for (const t of trash) t.dispose();
      for (const t of flowing) t.dispose();
      fallsTex?.dispose();
      group.removeFromParent();
    },
  };
}
