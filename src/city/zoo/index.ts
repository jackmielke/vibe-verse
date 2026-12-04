/**
 * The Vibe Safari: a savanna island off Vibe City's north-east shore, at the
 * east end of the street at z = -140, for riding a jeep past animals.
 *
 * A boardwalk causeway with tiki torches crosses the beach to a log gate
 * under a big carved sign. Inside: the jeep shelter and the ranger hut on a
 * sandy plaza, a dirt road looping the whole island, and eight species
 * living their lives along it: giraffes in the acacias (with a feeding tower
 * at head height), elephants at the waterhole with hippos in it and
 * flamingos in the shallows, a pride of lions on a granite kopje behind a
 * fence, rhinos and ostriches on the eastern plains, zebras in the south,
 * and the great baobab.
 *
 * Things to do, all on E (or the button):
 *  - At the jeep: ride the safari. Ranger Kiki drives the loop and talks you
 *    round it, slowing for the good bits and stopping dead when something
 *    wanders across the road. Space hops you off.
 *  - Anywhere: 📸 Snap the nearest animal for your Safari Log. First photo of
 *    each species pays a little, the full set pays more.
 *  - Up the feeding tower: feed a giraffe, who walks over and leans in.
 *  - The Golden Giraffe: out about one window in three, ten minutes at a
 *    time, in one of seven corners, the same for everybody (`goldenAt`).
 *    Photograph her for 100 ✦ (once per sighting window, 300 ✦ a day cap
 *    across the whole safari). `?golden` stands her out whatever the clock.
 *
 * Budget: like the ashram, no real lights (every glow is emissive), almost
 * everything static is merged into one mesh per material, and every animal
 * is an instance in one of about twenty instanced meshes (`animals.ts`).
 * The animals stop thinking when nobody is within 500 m.
 */
import * as THREE from "three";
import { markLawn } from "@/city/lawns";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { softDot } from "@/city/softDot";
import { buildSpecies, createCoatMaterial, Herd, lionessHead, type AnimalState } from "./animals";
import {
  BAOBAB,
  CAUSE_HALF,
  CAUSE_X0,
  CAUSE_X1,
  CAUSE_Z,
  COMMENTARY,
  COMPLETE_PAY,
  GATE_X,
  GOLDEN_PAY,
  GOLDEN_SPOTS,
  GOLDEN_WINDOW,
  GY,
  HERDS,
  HUT,
  KOPJE,
  LION_FENCE,
  LODGE,
  LOG_KEY,
  POND,
  POND_Y,
  SPECIES,
  SPECIES_INFO,
  SPECIES_PAY,
  TOWER,
  TRACK,
  ZOO_AT,
  ZOO_R,
  capPay,
  goldenAt,
  inEllipse,
  nearestU,
  parseLog,
  track,
  type Range,
  type SafariLog,
  type Species,
} from "./layout";

export { ZOO_AT, ZOO_R, goldenAt, track } from "./layout";

const ZX = ZOO_AT[0];
const ZZ = ZOO_AT[1];

export interface ZooHost {
  earn(n: number, why: string): void;
  sound(kind: "coin" | "fanfare" | "snap" | "chime"): void;
}

export interface ZooUi {
  /** On the island or the causeway. */
  near: boolean;
  riding: boolean;
  /** What E does right now, if anything. */
  action: { emoji: string; label: string } | null;
  /** Ranger Kiki's current line on a ride. */
  caption: string;
  progress: number;
  canSnap: boolean;
  log: { seen: number; total: number; golden: number; seenList: Species[] };
  golden: { out: boolean; hint: string; mins: number; close: boolean };
  toast: string;
  /** Bumps on every photo, for the shutter flash. */
  flash: number;
}

export interface Zoo {
  group: THREE.Group;
  boxes: WorldBox[];
  /** At the city end of the causeway looking east, for "take me to the zoo". */
  entrance: THREE.Vector3;
  /** On the plaza inside the gate, looking at the jeep, for /city?spawn=zoo. */
  spawn: THREE.Vector3;
  spawnYaw: number;
  snowMaterials: THREE.Material[];
  contains(p: THREE.Vector3): boolean;
  /** E. True when it did something. */
  act(p: THREE.Vector3): boolean;
  /** Take a photo (the 📸 button). */
  snap(p: THREE.Vector3): boolean;
  riding(): boolean;
  /** Where the rider sits right now, in world space, and which way they face. */
  seat(): { x: number; y: number; z: number; yaw: number };
  /** Space, or the button: off the jeep. Returns where to stand. */
  hopOff(): THREE.Vector3 | null;
  /** Set when a ride has just ended on its own: where to stand. Read once. */
  takeDrop(): THREE.Vector3 | null;
  ui(): ZooUi;
  update(dt: number, player: THREE.Vector3, o: { night: boolean }): void;
  dispose(): void;
}

// ---- Small helpers ------------------------------------------------------------------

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

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const dayStamp = () => new Date().toISOString().slice(0, 10);

/** Minutes until the Golden Giraffe is next out (0 if she is out now). */
function nextGoldenMins(tSec: number) {
  for (let k = 0; k < 40; k++) {
    const t = tSec + k * GOLDEN_WINDOW;
    const g = goldenAt(t);
    if (g.out) return k === 0 ? 0 : Math.ceil((Math.floor(t / GOLDEN_WINDOW) * GOLDEN_WINDOW - tSec) / 60);
  }
  return 99;
}

// ---- The build ------------------------------------------------------------------------

export function buildZoo(host: ZooHost, opts: { lowDetail?: boolean } = {}): Zoo {
  const low = !!opts.lowDetail;
  const group = new THREE.Group();
  group.name = "vibe-zoo";
  group.position.set(ZX, 0, ZZ);
  const boxes: WorldBox[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const mat = <M extends THREE.Material>(m: M) => (mats.push(m), m);
  const geo = <G extends THREE.BufferGeometry>(g: G) => (geos.push(g), g);
  const tex = <T extends THREE.Texture>(t: T) => (texs.push(t), t);
  const rand = rng(2026);
  const forceGolden = typeof location !== "undefined" && new URLSearchParams(location.search).has("golden");

  const collide = (x0: number, x1: number, z0: number, z1: number, base: number, top: number) => {
    boxes.push({ minX: ZX + Math.min(x0, x1), maxX: ZX + Math.max(x0, x1), minZ: ZZ + Math.min(z0, z1), maxZ: ZZ + Math.max(z0, z1), base, height: top });
  };

  // Static geometry is poured into one bucket per material and merged at the end.
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const put = (m: THREE.Material, g: THREE.BufferGeometry) => {
    const ng = g.index ? g.toNonIndexed() : g;
    if (ng !== g) g.dispose();
    for (const k of Object.keys(ng.attributes)) if (k !== "position" && k !== "normal" && k !== "uv" && k !== "color") ng.deleteAttribute(k);
    if (!ng.attributes.uv) ng.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(ng.attributes.position.count * 2), 2));
    let list = buckets.get(m);
    if (!list) buckets.set(m, (list = []));
    list.push(ng);
    return ng;
  };
  const paint = (g: THREE.BufferGeometry, c: number | THREE.Color) => {
    const ng = g.index ? g.toNonIndexed() : g;
    if (ng !== g) g.dispose();
    const col = c instanceof THREE.Color ? c : new THREE.Color(c);
    const n = ng.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) arr.set([col.r, col.g, col.b], i * 3);
    ng.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    return ng;
  };
  const box = (m: THREE.Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, hit = true) => {
    put(m, new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
    if (hit) collide(x0, x1, z0, z1, y0, y1);
  };
  /** A log from a to b. */
  const log = (m: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, r: number, seg = 7) => {
    const d = b.clone().sub(a);
    const g = new THREE.CylinderGeometry(r, r * 1.08, d.length(), seg);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    const mid = a.clone().add(b).multiplyScalar(0.5);
    put(m, g.translate(mid.x, mid.y, mid.z));
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  const curve = track();
  const TRACK_W = 4.6;
  /** Distance from a point to the road, roughly (sampled). */
  const roadSamples: Array<[number, number]> = [];
  for (let i = 0; i < 400; i++) roadSamples.push(curve.at(i / 400));
  const roadDist = (x: number, z: number) => {
    let best = Infinity;
    for (const [px, pz] of roadSamples) best = Math.min(best, (px - x) ** 2 + (pz - z) ** 2);
    return Math.sqrt(best);
  };
  /** Somewhere a tree or a rock may stand. */
  const clearOf = (x: number, z: number, pad = 0) => {
    const r = Math.hypot(x, z);
    if (r > ZOO_R - 5) return false;
    if (roadDist(x, z) < TRACK_W / 2 + 2.5 + pad) return false;
    if (inEllipse(x, z, POND, 3 + pad)) return false;
    if (x > LION_FENCE.x0 - 2 && x < LION_FENCE.x1 + 2 && z > LION_FENCE.z0 - 2 && z < LION_FENCE.z1 + 2) return false;
    if (Math.abs(x - TOWER.x) < 7 && z > TOWER.z - 6 && z < TOWER.z + 14) return false;
    if (Math.abs(z - CAUSE_Z) < 9 && x < -38) return false;
    if (Math.hypot(x - HUT.x, z - HUT.z) < 6) return false;
    if (Math.hypot(x - BAOBAB.x, z - BAOBAB.z) < 9) return false;
    for (const s of GOLDEN_SPOTS) if (Math.hypot(x - s.x, z - s.z) < 3.5) return false;
    return true;
  };

  // ---- Textures ---------------------------------------------------------------------------
  const GW = low ? 1024 : 2048;
  const toPx = (v: number) => ((v / ZOO_R + 1) / 2) * GW;
  const groundTex = tex(canvasTex(GW, GW, (x) => {
    const r = rng(7);
    // Savanna: dry gold grass with greener patches near the water.
    x.fillStyle = "#b9a65a";
    x.fillRect(0, 0, GW, GW);
    for (let i = 0; i < 260; i++) {
      const cx = r() * GW;
      const cy = r() * GW;
      const rad = (20 + r() * 90) * (GW / 1024);
      const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad);
      const tone = r();
      const col = tone < 0.4 ? "142,150,72" : tone < 0.75 ? "204,178,96" : "170,140,70";
      g.addColorStop(0, `rgba(${col},0.45)`);
      g.addColorStop(1, `rgba(${col},0)`);
      x.fillStyle = g;
      x.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    }
    // Lusher round the waterhole.
    {
      const cx = toPx(POND.x);
      const cy = toPx(POND.z);
      const g = x.createRadialGradient(cx, cy, 0, cx, cy, toPx(28) - toPx(0));
      g.addColorStop(0, "rgba(108,140,62,0.85)");
      g.addColorStop(1, "rgba(108,140,62,0)");
      x.fillStyle = g;
      x.fillRect(0, 0, GW, GW);
    }
    // Grass strokes.
    for (let i = 0; i < GW * 14; i++) {
      const gx = r() * GW;
      const gy = r() * GW;
      const t = r();
      x.fillStyle = t < 0.5 ? `rgba(120,${110 + Math.floor(r() * 50)},50,0.35)` : `rgba(${210 + Math.floor(r() * 30)},${190 + Math.floor(r() * 30)},120,0.3)`;
      x.fillRect(gx, gy, 1.2, 2 + r() * 3);
    }
    const m = GW / (2 * ZOO_R);
    // The plaza: packed sand from the gate to the shelter.
    x.fillStyle = "#d9c08a";
    x.beginPath();
    x.ellipse(toPx(-56), toPx(CAUSE_Z), 13 * m, 9 * m, 0, 0, Math.PI * 2);
    x.fill();
    // Mud round the waterhole.
    x.fillStyle = "#7a6440";
    x.beginPath();
    x.ellipse(toPx(POND.x), toPx(POND.z), (POND.rx + 2.4) * m, (POND.rz + 2.2) * m, 0, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = "#5e4c30";
    x.beginPath();
    x.ellipse(toPx(POND.x), toPx(POND.z), (POND.rx + 0.8) * m, (POND.rz + 0.8) * m, 0, 0, Math.PI * 2);
    x.fill();
    // Inside the lion fence: trampled.
    x.fillStyle = "rgba(196,160,100,0.8)";
    x.fillRect(toPx(LION_FENCE.x0), toPx(LION_FENCE.z0), (LION_FENCE.x1 - LION_FENCE.x0) * m, (LION_FENCE.z1 - LION_FENCE.z0) * m);
    // Foot paths: gate to the tower, tower to the waterhole lookout.
    const path = (pts: Array<[number, number]>, w: number, col: string) => {
      x.strokeStyle = col;
      x.lineWidth = w * m;
      x.lineCap = "round";
      x.lineJoin = "round";
      x.beginPath();
      pts.forEach(([px, pz], i) => (i ? x.lineTo(toPx(px), toPx(pz)) : x.moveTo(toPx(px), toPx(pz))));
      x.stroke();
    };
    path([[-56, CAUSE_Z], [-44, 8], [-38, -2], [TOWER.x, TOWER.z + 13]], 2.4, "#cdb27a");
    path([[TOWER.x + 3, TOWER.z], [-20, -20], [POND.x - POND.rx - 2, POND.z]], 2.0, "#cdb27a");
    // The road: a dusty band with two darker ruts.
    const loop = (w: number, col: string, off = 0) => {
      x.strokeStyle = col;
      x.lineWidth = w * m;
      x.lineCap = "round";
      x.lineJoin = "round";
      x.beginPath();
      for (let i = 0; i <= 600; i++) {
        const u = i / 600;
        const [px, pz] = curve.at(u);
        const h = curve.heading(u);
        const ox = Math.cos(h) * off;
        const oz = -Math.sin(h) * off;
        const X = toPx(px + ox);
        const Y = toPx(pz + oz);
        if (i) x.lineTo(X, Y);
        else x.moveTo(X, Y);
      }
      x.stroke();
    };
    loop(TRACK_W + 1.4, "rgba(160,128,80,0.5)");
    loop(TRACK_W, "#b8925c");
    loop(0.5, "rgba(110,80,46,0.7)", 0.85);
    loop(0.5, "rgba(110,80,46,0.7)", -0.85);
    loop(0.9, "rgba(150,150,80,0.55)", 0);
    // Pebbles in the dust.
    for (let i = 0; i < 1800; i++) {
      const u = r();
      const [px, pz] = curve.at(u);
      x.fillStyle = r() < 0.5 ? "rgba(90,70,40,0.45)" : "rgba(230,210,170,0.5)";
      x.fillRect(toPx(px + (r() - 0.5) * TRACK_W), toPx(pz + (r() - 0.5) * TRACK_W), 1.5, 1.5);
    }
  }));
  const signTex = tex(canvasTex(1024, 256, (x) => {
    x.fillStyle = "#6b3f1e";
    x.fillRect(0, 0, 1024, 256);
    // Wood grain.
    const r = rng(3);
    for (let i = 0; i < 60; i++) {
      x.strokeStyle = `rgba(40,20,8,${0.1 + r() * 0.2})`;
      x.lineWidth = 1 + r() * 3;
      const y = r() * 256;
      x.beginPath();
      x.moveTo(0, y);
      x.bezierCurveTo(300, y + (r() - 0.5) * 20, 700, y + (r() - 0.5) * 20, 1024, y);
      x.stroke();
    }
    x.strokeStyle = "#f2c24a";
    x.lineWidth = 10;
    x.strokeRect(14, 14, 996, 228);
    x.fillStyle = "#ffd970";
    x.font = "900 128px 'Arial Black', Impact, sans-serif";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.shadowColor = "rgba(0,0,0,0.6)";
    x.shadowOffsetY = 6;
    x.fillText("VIBE SAFARI", 512, 112);
    x.shadowOffsetY = 0;
    x.font = "700 34px Georgia, serif";
    x.fillStyle = "#ffe9b8";
    x.fillText("GIRAFFES  ·  ELEPHANTS  ·  LIONS  ·  JEEP TOURS", 512, 206);
  }));
  /** Eight small signboards in one atlas, one row each. */
  const SIGNS = [
    ["🦒", "GIRAFFES"],
    ["🐘", "WATERHOLE"],
    ["🦁", "LIONS · NO POKING"],
    ["🦏", "RHINO PLAINS"],
    ["🦓", "ZEBRA MEADOW"],
    ["🚙", "SAFARI DEPARTURES"],
    ["🥬", "FEEDING TOWER"],
    ["🌳", "THE GREAT BAOBAB"],
  ];
  const atlasTex = tex(canvasTex(512, 512, (x) => {
    SIGNS.forEach(([e, t], i) => {
      const y = i * 64;
      x.fillStyle = i % 2 ? "#5c3a1c" : "#6a4422";
      x.fillRect(0, y, 512, 64);
      x.strokeStyle = "#e8c070";
      x.lineWidth = 3;
      x.strokeRect(4, y + 4, 504, 56);
      x.fillStyle = "#fff1cc";
      x.font = "700 30px 'Arial Black', Arial, sans-serif";
      x.textBaseline = "middle";
      x.textAlign = "center";
      x.fillText(`${e}  ${t}`, 256, y + 34);
    });
  }));
  const canopyTex = tex(canvasTex(256, 256, (x) => {
    x.fillStyle = "#f3eadb";
    x.fillRect(0, 0, 256, 256);
    x.fillStyle = "#1c1a18";
    for (let i = 0; i < 9; i++) {
      x.beginPath();
      const y = i * 30 + 6;
      x.moveTo(0, y);
      x.bezierCurveTo(80, y - 14, 170, y + 18, 256, y + 2);
      x.lineTo(256, y + 13);
      x.bezierCurveTo(170, y + 26, 80, y - 2, 0, y + 12);
      x.closePath();
      x.fill();
    }
  }));
  const doorTex = tex(canvasTex(512, 128, (x) => {
    x.fillStyle = "rgba(0,0,0,0)";
    x.clearRect(0, 0, 512, 128);
    x.font = "900 54px 'Arial Black', Impact, sans-serif";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillStyle = "#f6e6b0";
    x.fillText("VIBE SAFARI", 256, 50);
    x.font = "700 26px Arial, sans-serif";
    x.fillText("RANGER UNIT", 256, 100);
  }));
  const waterTex = tex(canvasTex(256, 256, (x) => {
    const g = x.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, "#3d6b5a");
    g.addColorStop(1, "#4f7f63");
    x.fillStyle = g;
    x.fillRect(0, 0, 256, 256);
    const r = rng(11);
    x.strokeStyle = "rgba(220,240,210,0.22)";
    for (let i = 0; i < 60; i++) {
      x.beginPath();
      x.ellipse(r() * 256, r() * 256, 5 + r() * 16, 2 + r() * 3, 0, 0, Math.PI * 2);
      x.stroke();
    }
  }));
  waterTex.wrapS = waterTex.wrapT = THREE.RepeatWrapping;
  waterTex.repeat.set(3, 2);

  // ---- Materials ------------------------------------------------------------------------
  const ground = mat(new THREE.MeshStandardMaterial({ color: 0xffffff, map: groundTex, roughness: 0.97 }));
  /*
   * Tall savanna grass (src/city/lawns.ts), coloured from the painted ground
   * underneath so the gold and green patches stand up as they lie. Bare where
   * the ground is worn: the road and its verges, the plaza, the mud round the
   * waterhole, the footpaths, and trampled thin inside the lion fence. A 1 m
   * raster, made the first time anything asks, so a visitor who never comes
   * near the island never pays for it.
   */
  let growMask: Float32Array | null = null;
  const MASK = Math.ceil(ZOO_R * 2);
  const segDist = (x: number, z: number, pts: Array<[number, number]>) => {
    let best = Infinity;
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1];
      const [bx, bz] = pts[i];
      const dx = bx - ax, dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
    }
    return best;
  };
  const FOOTPATHS: Array<Array<[number, number]>> = [
    [[-56, CAUSE_Z], [-44, 8], [-38, -2], [TOWER.x, TOWER.z + 13]],
    [[TOWER.x + 3, TOWER.z], [-20, -20], [POND.x - POND.rx - 2, POND.z]],
  ];
  const growLocal = (x: number, z: number) => {
    if (Math.hypot(x, z) > ZOO_R - 1.2) return 0;
    if (inEllipse(x, z, POND, 3.4)) return 0;
    if (((x + 56) / 14) ** 2 + ((z - CAUSE_Z) / 10) ** 2 < 1) return 0;
    const road = roadDist(x, z) - TRACK_W / 2;
    if (road < 0.6) return 0;
    let g = Math.min(1, (road - 0.6) / 2.5);
    for (const fp of FOOTPATHS) g = Math.min(g, Math.max(0, (segDist(x, z, fp) - 1.4) / 1.5));
    if (x > LION_FENCE.x0 && x < LION_FENCE.x1 && z > LION_FENCE.z0 && z < LION_FENCE.z1) g *= 0.3;
    return g;
  };
  markLawn(ground, {
    mapTint: true,
    height: 1.9,
    density: 1.4,
    grow: (wx, wz) => {
      if (!growMask) {
        growMask = new Float32Array(MASK * MASK);
        for (let j = 0; j < MASK; j++) for (let i = 0; i < MASK; i++) growMask[j * MASK + i] = growLocal(i + 0.5 - ZOO_R, j + 0.5 - ZOO_R);
      }
      const i = Math.floor(wx - ZX + ZOO_R);
      const j = Math.floor(wz - ZZ + ZOO_R);
      if (i < 0 || j < 0 || i >= MASK || j >= MASK) return 0;
      return growMask[j * MASK + i];
    },
  });
  const cliff = mat(new THREE.MeshStandardMaterial({ color: 0xa8875e, roughness: 0.95, flatShading: true }));
  const wood = mat(new THREE.MeshStandardMaterial({ color: 0x8a5e36, roughness: 0.85 }));
  const darkWood = mat(new THREE.MeshStandardMaterial({ color: 0x5a3a20, roughness: 0.9 }));
  const plank = mat(new THREE.MeshStandardMaterial({ color: 0xa9804e, roughness: 0.8 }));
  const thatch = mat(new THREE.MeshStandardMaterial({ color: 0xc9a65e, roughness: 1, flatShading: true }));
  const mud = mat(new THREE.MeshStandardMaterial({ color: 0xb98a5a, roughness: 1 }));
  const rope = mat(new THREE.MeshStandardMaterial({ color: 0xcbb080, roughness: 1 }));
  const rock = mat(new THREE.MeshStandardMaterial({ color: 0x9a8270, roughness: 0.95, flatShading: true }));
  const leaf = mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }));
  const bark = mat(new THREE.MeshStandardMaterial({ color: 0x7a6250, roughness: 0.95, flatShading: true }));
  const flame = mat(new THREE.MeshStandardMaterial({ color: 0xffc860, emissive: 0xff8a2a, emissiveIntensity: 1.4 }));
  const signMat = mat(new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.7, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.12 }));
  const atlasMat = mat(new THREE.MeshStandardMaterial({ map: atlasTex, roughness: 0.8, emissive: 0xffffff, emissiveMap: atlasTex, emissiveIntensity: 0.1 }));
  const water = mat(new THREE.MeshStandardMaterial({
    color: 0xffffff, map: waterTex, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.88, depthWrite: false,
  }));
  const tuft = mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
  const reed = mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
  // The jeep.
  const paintMat = mat(new THREE.MeshStandardMaterial({ color: 0x5d6b33, roughness: 0.55, metalness: 0.15 }));
  const trimMat = mat(new THREE.MeshStandardMaterial({ color: 0x2a2a26, roughness: 0.7 }));
  const tireMat = mat(new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.95 }));
  const hubMat = mat(new THREE.MeshStandardMaterial({ color: 0xd8cfb4, roughness: 0.5, metalness: 0.3 }));
  const chrome = mat(new THREE.MeshStandardMaterial({ color: 0xd9dcde, roughness: 0.25, metalness: 0.9 }));
  const seatMat = mat(new THREE.MeshStandardMaterial({ color: 0x7a4a26, roughness: 0.7 }));
  const canopyMat = mat(new THREE.MeshStandardMaterial({ map: canopyTex, roughness: 0.9, side: THREE.DoubleSide }));
  const glass = mat(new THREE.MeshStandardMaterial({ color: 0xbfe0ef, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.32, depthWrite: false }));
  const lamp = mat(new THREE.MeshStandardMaterial({ color: 0xfff4d0, emissive: 0xffe2a0, emissiveIntensity: 0.9 }));
  const doorMat = mat(new THREE.MeshStandardMaterial({ map: doorTex, transparent: true, roughness: 0.6, depthWrite: false }));
  const people = mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
  const sparkMat = mat(new THREE.PointsMaterial({ color: 0xffd060, size: 0.22, map: softDot(), transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }));
  const coat = createCoatMaterial();
  mats.push(coat.material);

  // ---- The island ------------------------------------------------------------------------
  {
    // The ground, with a hole for the waterhole.
    const shape = new THREE.Shape();
    shape.absarc(0, 0, ZOO_R, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absellipse(POND.x, -POND.z, POND.rx, POND.rz, 0, Math.PI * 2, true, 0);
    shape.holes.push(hole);
    const g = new THREE.ShapeGeometry(shape, low ? 48 : 96);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) / ZOO_R + 1) / 2, 1 - (pos.getZ(i) / ZOO_R + 1) / 2);
    g.translate(0, GY, 0);
    const lawn = new THREE.Mesh(geo(g), ground);
    lawn.receiveShadow = true;
    group.add(lawn);
    // A low cliff of red earth and rock, flaring under the water.
    const cg = new THREE.CylinderGeometry(ZOO_R, ZOO_R + 12, GY + 16, low ? 40 : 72, 4, true);
    const cp = cg.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < cp.count; i++) {
      const x = cp.getX(i);
      const y = cp.getY(i);
      const z = cp.getZ(i);
      const a = Math.atan2(z, x);
      const top = y > (GY + 16) / 2 - 0.01;
      const n = top ? 0 : Math.sin(a * 7) * 1.4 + Math.sin(a * 17 + 1.3) * 0.7 + Math.sin(y * 0.6 + a * 4) * 0.6;
      const k = 1 + n / ZOO_R;
      cp.setXYZ(i, x * k, y, z * k);
    }
    cg.computeVertexNormals();
    cg.translate(0, (GY - 16) / 2, 0);
    const c = new THREE.Mesh(geo(cg), cliff);
    c.receiveShadow = true;
    group.add(c);

    // Collision: the disc in strips, with the waterhole cut out and a lower floor in it.
    const P0 = POND.x - POND.rx;
    for (let z = -ZOO_R; z < ZOO_R; z += 2) {
      const mid = z < 0 && z + 2 > 0 ? 0 : Math.min(Math.abs(z), Math.abs(z + 2));
      const hw = Math.sqrt(Math.max(0, ZOO_R * ZOO_R - mid * mid));
      if (hw < 0.5) continue;
      // Does this strip cross the pond? Use its middle line.
      const zc = z + 1;
      const t = (zc - POND.z) / POND.rz;
      if (Math.abs(t) < 0.92) {
        const half = POND.rx * Math.sqrt(1 - t * t) - 0.6;
        collide(-hw, POND.x - half, z, z + 2, -3, GY);
        collide(POND.x + half, hw, z, z + 2, -3, GY);
        collide(POND.x - half, POND.x + half, z, z + 2, -3, POND_Y - 0.75);
      } else collide(-hw, hw, z, z + 2, -3, GY);
    }
    void P0;
    // The waterhole: a muddy bowl and the water.
    const bowl = new THREE.SphereGeometry(1, 32, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(POND.rx, 1.4, POND.rz).translate(POND.x, GY, POND.z);
    put(mud, bowl);
    const wg = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2).scale(POND.rx, 1, POND.rz).translate(POND.x, POND_Y, POND.z);
    const w = new THREE.Mesh(geo(wg), water);
    w.renderOrder = 2;
    group.add(w);
    // Reeds round the edge, and a few flat stones.
    for (let i = 0; i < (low ? 40 : 90); i++) {
      const a = rand() * Math.PI * 2;
      if (Math.cos(a) > 0.55 && Math.sin(a) > -0.3) continue; // the flamingos' open shallows
      const k = 0.92 + rand() * 0.14;
      const x = POND.x + Math.cos(a) * POND.rx * k;
      const z = POND.z + Math.sin(a) * POND.rz * k;
      const h = 0.8 + rand() * 1.2;
      put(reed, paint(new THREE.ConeGeometry(0.06, h, 4).translate(x, POND_Y + h / 2, z), rand() < 0.5 ? 0x6f8a3a : 0x8a9a48));
      if (rand() < 0.3) put(reed, paint(new THREE.CylinderGeometry(0.06, 0.06, 0.28, 6).translate(x, POND_Y + h + 0.1, z), 0x6a4426));
    }
  }

  // ---- The causeway: a boardwalk with tiki torches ----------------------------------------
  {
    const z0 = CAUSE_Z - CAUSE_HALF;
    const z1 = CAUSE_Z + CAUSE_HALF;
    // About 20 cm a step, so the climb from the street to the island stays a
    // walk however high the island sits.
    const steps = Math.ceil(GY / 0.2);
    const run = 1.0;
    for (let i = 0; i < steps; i++) {
      const x0 = CAUSE_X0 + i * run;
      box(plank, x0, x0 + run, -1, (GY * (i + 1)) / steps, z0, z1);
    }
    const fx0 = CAUSE_X0 + steps * run;
    box(plank, fx0, CAUSE_X1 + 1, GY - 0.3, GY, z0, z1);
    // Pilings and stringers.
    for (let x = fx0 + 1; x < CAUSE_X1; x += 4) {
      for (const z of [z0 + 0.3, z1 - 0.3]) log(darkWood, V(x, -2.5, z), V(x, GY - 0.25, z), 0.22);
    }
    // Plank seams, for a boardwalk that reads at a distance.
    for (let x = fx0 + 0.5; x < CAUSE_X1; x += 0.6) box(darkWood, x, x + 0.04, GY, GY + 0.005, z0 + 0.1, z1 - 0.1, false);
    // Rope rails on posts, a torch every few metres.
    for (const z of [z0 + 0.15, z1 - 0.15]) {
      let last: THREE.Vector3 | null = null;
      for (let x = fx0; x <= CAUSE_X1 + 0.5; x += 3) {
        log(wood, V(x, GY, z), V(x, GY + 1.1, z), 0.09);
        const top = V(x, GY + 1.0, z);
        if (last) log(rope, last, top, 0.03, 5);
        last = top;
      }
      for (let x = fx0 + 1.5; x < CAUSE_X1; x += 9) torch(x, z + (z < CAUSE_Z ? -0.35 : 0.35), GY);
    }
  }

  /** A tiki torch: bamboo pole, a woven cup, a flame. */
  function torch(x: number, z: number, y: number) {
    log(bark, V(x, y, z), V(x, y + 1.9, z), 0.05, 6);
    put(thatch, new THREE.CylinderGeometry(0.16, 0.09, 0.28, 7).translate(x, y + 2.0, z));
    put(flame, new THREE.ConeGeometry(0.12, 0.38, 6).translate(x, y + 2.3, z));
  }

  // ---- The gate ---------------------------------------------------------------------------
  {
    const gx = GATE_X;
    const top = GY + 6.2;
    for (const s of [-1, 1]) {
      const z = CAUSE_Z + s * (CAUSE_HALF + 0.9);
      log(wood, V(gx, GY - 0.5, z), V(gx, top + 0.6, z), 0.42, 9);
      log(darkWood, V(gx, GY - 0.5, z), V(gx, GY + 0.4, z), 0.55, 9);
      collide(gx - 0.5, gx + 0.5, z - 0.5, z + 0.5, GY - 0.5, top);
      // Diagonal braces.
      log(wood, V(gx, GY + 4.6, z), V(gx, top - 0.2, z - s * 1.6), 0.14);
      // A carved cap on each pillar.
      put(thatch, new THREE.ConeGeometry(0.62, 0.9, 7).translate(gx, top + 1.05, z));
    }
    const zA = CAUSE_Z - CAUSE_HALF - 1.6;
    const zB = CAUSE_Z + CAUSE_HALF + 1.6;
    log(darkWood, V(gx, top, zA), V(gx, top, zB), 0.32, 8);
    log(darkWood, V(gx, top - 2.1, zA + 0.6), V(gx, top - 2.1, zB - 0.6), 0.22, 8);
    // The sign hangs between the beams, both faces.
    for (const s of [-1, 1]) {
      const sign = new THREE.Mesh(geo(new THREE.PlaneGeometry(8.2, 2.05)), signMat);
      sign.position.set(gx + s * 0.13, top - 1.05, CAUSE_Z);
      sign.rotation.y = s < 0 ? -Math.PI / 2 : Math.PI / 2;
      group.add(sign);
    }
    box(darkWood, gx - 0.1, gx + 0.1, top - 2.1, top - 0.02, CAUSE_Z - 4.15, CAUSE_Z + 4.15, false);
    // A little thatch hat on the lintel.
    put(thatch, new THREE.ConeGeometry(1.2, 1.1, 4).rotateY(Math.PI / 4).scale(0.9, 1, 6.4).translate(gx, top + 0.85, CAUSE_Z));
  }

  // ---- The jeep shelter -------------------------------------------------------------------
  {
    const { x, z, hw, hd } = LODGE;
    const h = GY + 3.6;
    for (const sx of [-1, 1]) for (const sz of [-1, 0, 1]) {
      const px = x + sx * hw;
      const pz = z + sz * hd;
      log(wood, V(px, GY, pz), V(px, h, pz), 0.18);
      collide(px - 0.2, px + 0.2, pz - 0.2, pz + 0.2, GY, h);
    }
    for (const sx of [-1, 1]) log(darkWood, V(x + sx * hw, h, z - hd - 0.4), V(x + sx * hw, h, z + hd + 0.4), 0.16);
    put(thatch, new THREE.ConeGeometry(1, 1, 4, 1).rotateY(Math.PI / 4).scale((hw + 1.6) * 1.414, 2.2, (hd + 1.4) * 1.414).translate(x, h + 1.05, z));
    // A sign on the plaza side.
    signboard(5, x - hw - 0.4, z - 2.5, -Math.PI / 2, 2.6);
    // The ranger hut: a round mud house under a cone of thatch.
    const hx = HUT.x;
    const hz = HUT.z;
    put(mud, new THREE.CylinderGeometry(2.6, 2.7, 2.6, 18).translate(hx, GY + 1.3, hz));
    put(darkWood, new THREE.BoxGeometry(0.3, 1.9, 1.1).translate(hx + 2.55, GY + 0.95, hz));
    put(thatch, new THREE.ConeGeometry(3.6, 2.6, 18).translate(hx, GY + 3.9, hz));
    collide(hx - 2.6, hx + 2.6, hz - 2.6, hz + 2.6, GY, GY + 2.6);
    // The map board on the plaza.
    box(darkWood, -59.5, -59.3, GY, GY + 2.2, 26.5, 26.7, false);
    box(darkWood, -56.3, -56.1, GY, GY + 2.2, 26.5, 26.7, false);
    torch(-62, CAUSE_Z - 6, GY);
    torch(-62, CAUSE_Z + 6, GY);
  }

  /** A small wooden sign on two posts, from the atlas. */
  function signboard(row: number, x: number, z: number, yaw: number, y = 1.6) {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    for (const o of [-1.1, 1.1]) log(darkWood, V(x + c * o, GY, z - s * o), V(x + c * o, GY + y + 0.35, z - s * o), 0.07, 5);
    const g = new THREE.PlaneGeometry(2.6, 0.33);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (row + 1 - uv.getY(i)) / 8);
    for (const flip of [0, Math.PI]) {
      const gg = g.clone().rotateY(yaw + flip).translate(x + Math.sin(yaw + flip) * 0.03, GY + y, z + Math.cos(yaw + flip) * 0.03);
      put(atlasMat, gg);
    }
    g.dispose();
  }

  // ---- The feeding tower ------------------------------------------------------------------
  const STEP_RISE = 0.175;
  const STEPS = Math.round((TOWER.deck - GY) / STEP_RISE);
  const DECK_Y = GY + STEPS * STEP_RISE;
  {
    const { x, z, hw, hd } = TOWER;
    const x0 = x - hw;
    const x1 = x + hw;
    const z0 = z - hd;
    const z1 = z + hd;
    for (const px of [x0 + 0.2, x1 - 0.2]) for (const pz of [z0 + 0.2, z1 - 0.2]) {
      log(wood, V(px, GY, pz), V(px, DECK_Y + 3, pz), 0.17);
      collide(px - 0.2, px + 0.2, pz - 0.2, pz + 0.2, GY, DECK_Y - 0.3);
    }
    box(plank, x0, x1, DECK_Y - 0.25, DECK_Y, z0, z1);
    // Rails on three sides; the north rail is low, for leaning over to the giraffes.
    box(wood, x0, x1, DECK_Y, DECK_Y + 0.75, z0, z0 + 0.12);
    box(wood, x0, x0 + 0.12, DECK_Y, DECK_Y + 1.05, z0, z1);
    box(wood, x1 - 0.12, x1, DECK_Y, DECK_Y + 1.05, z0, z1);
    box(wood, x0, x - 0.9, DECK_Y, DECK_Y + 1.05, z1 - 0.12, z1);
    box(wood, x + 0.9, x1, DECK_Y, DECK_Y + 1.05, z1 - 0.12, z1);
    put(thatch, new THREE.ConeGeometry(1, 1, 4, 1).rotateY(Math.PI / 4).scale((hw + 1) * 1.414, 1.8, (hd + 1) * 1.414).translate(x, DECK_Y + 3.8, z));
    // A bucket of greens on the rail.
    put(darkWood, new THREE.CylinderGeometry(0.28, 0.22, 0.4, 10).translate(x + 1.6, DECK_Y + 0.95, z0 + 0.3));
    put(leaf, paint(new THREE.IcosahedronGeometry(0.3, 0).translate(x + 1.6, DECK_Y + 1.2, z0 + 0.3), 0x5fae3a));
    // The stair runs south from the deck down to the path.
    const sw = 0.85;
    for (let i = 0; i < STEPS; i++) {
      const top = GY + (i + 1) * STEP_RISE;
      const za = z1 + (STEPS - 1 - i) * 0.42;
      box(plank, x - sw, x + sw, GY, top, za, za + 0.42);
    }
    for (const s of [-1, 1]) log(wood, V(x + s * (sw + 0.05), GY + 0.9, z1 + STEPS * 0.42), V(x + s * (sw + 0.05), DECK_Y + 0.9, z1), 0.05, 5);
    signboard(6, x + 2.6, z1 + 4, 0, 1.4);
  }

  // ---- The lions' kopje and its fence -----------------------------------------------------
  const LEDGE_Y = GY + 2.4;
  {
    const { x, z, r } = KOPJE;
    // Big rounded boulders, then a flat-topped one for lounging.
    const rocks: Array<[number, number, number, number]> = [
      [x - 4, z + 2, 3.4, 2.6],
      [x + 3.5, z - 3, 3.0, 2.2],
      [x + 4, z + 3.5, 2.4, 1.8],
      [x - 3, z - 4, 2.6, 2.0],
      [x + 6.5, z, 1.8, 1.4],
      [x - 6.5, z - 1, 1.6, 1.2],
    ];
    for (const [rx, rz, rr, ry] of rocks) {
      put(rock, new THREE.DodecahedronGeometry(rr, 1).scale(1, ry / rr, 1).rotateY(rand() * 3).translate(rx, GY + ry * 0.55, rz));
      collide(rx - rr * 0.7, rx + rr * 0.7, rz - rr * 0.7, rz + rr * 0.7, GY, GY + ry * 1.2);
    }
    // The ledge: a slab of granite the pride lies on.
    put(rock, new THREE.CylinderGeometry(r * 0.62, r * 0.75, LEDGE_Y - GY, 9).translate(x, (LEDGE_Y + GY) / 2, z));
    collide(x - r * 0.55, x + r * 0.55, z - r * 0.55, z + r * 0.55, GY, LEDGE_Y);
    // The fence: posts and three rails, solid.
    const { x0, x1, z0, z1 } = LION_FENCE;
    const fh = 1.7;
    const side = (ax: number, az: number, bx: number, bz: number) => {
      const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 2.4);
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const px = ax + (bx - ax) * t;
        const pz = az + (bz - az) * t;
        log(darkWood, V(px, GY, pz), V(px, GY + fh + 0.15, pz), 0.1, 6);
      }
      for (const y of [0.45, 1.05, 1.6]) log(wood, V(ax, GY + y, az), V(bx, GY + y, bz), 0.05, 5);
      collide(Math.min(ax, bx) - 0.12, Math.max(ax, bx) + 0.12, Math.min(az, bz) - 0.12, Math.max(az, bz) + 0.12, GY, GY + fh);
    };
    side(x0, z0, x1, z0);
    side(x1, z0, x1, z1);
    side(x1, z1, x0, z1);
    side(x0, z1, x0, z0);
    signboard(2, x0 - 0.6, (z0 + z1) / 2 + 5, -Math.PI / 2, 1.3);
  }

  // ---- Trees, bushes, rocks, termite mounds ---------------------------------------------------
  const treeSpots: Array<[number, number]> = [];
  /** An umbrella acacia: a leaning trunk that forks, and a flat crown. */
  function acacia(x: number, z: number, s: number) {
    const lean = (rand() - 0.5) * 0.5;
    const h = (4.2 + rand() * 2) * s;
    const top = V(x + lean * 1.2, GY + h, z + (rand() - 0.5) * 0.6);
    log(bark, V(x, GY, z), V(x + lean * 0.4, GY + h * 0.55, z), 0.22 * s);
    log(bark, V(x + lean * 0.4, GY + h * 0.5, z), V(top.x - 1.0 * s, top.y, top.z), 0.13 * s);
    log(bark, V(x + lean * 0.4, GY + h * 0.5, z), V(top.x + 1.2 * s, top.y - 0.2, top.z + 0.4), 0.13 * s);
    const col = new THREE.Color().setHSL(0.21 + rand() * 0.05, 0.5, 0.17 + rand() * 0.05);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + rand();
      const d = (1.2 + rand() * 1.4) * s;
      put(leaf, paint(new THREE.IcosahedronGeometry(1.9 * s, 1).scale(1.2, 0.32, 1.2).translate(top.x + Math.cos(a) * d, top.y + 0.2 + rand() * 0.3, top.z + Math.sin(a) * d), col.clone().offsetHSL(0, 0, (rand() - 0.5) * 0.06)));
    }
    put(leaf, paint(new THREE.IcosahedronGeometry(2.4 * s, 1).scale(1.3, 0.3, 1.3).translate(top.x, top.y + 0.5, top.z), col));
    collide(x - 0.3 * s, x + 0.3 * s, z - 0.3 * s, z + 0.3 * s, GY, GY + h * 0.5);
    treeSpots.push([top.x, top.z]);
  }
  // Giraffe grove first: several trees in and round their range.
  const acaciaWant = low ? 16 : 26;
  const fixed: Array<[number, number, number]> = [
    [-36, -40, 1.15], [-20, -38, 1.0], [-30, -26, 0.95], [-44, -28, 1.1], [-14, 12, 1.35], [-8, 22, 0.9], [20, 14, 1.0],
  ];
  for (const [x, z, s] of fixed) if (clearOf(x, z)) acacia(x, z, s);
  for (let tries = 0; treeSpots.length < acaciaWant && tries < 600; tries++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * (ZOO_R - 6);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (!clearOf(x, z, 1)) continue;
    if (treeSpots.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < 9)) continue;
    acacia(x, z, 0.8 + rand() * 0.45);
  }
  // The great baobab: a fat bottle trunk with stubby root-like branches.
  {
    const { x, z } = BAOBAB;
    const prof: THREE.Vector2[] = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      prof.push(new THREE.Vector2(2.6 * (1 - 0.35 * t) + 0.5 * Math.sin(t * Math.PI) + (t > 0.85 ? -1.2 * (t - 0.85) * 6 : 0), t * 9));
    }
    put(bark, new THREE.LatheGeometry(prof, 11).translate(x, GY, z));
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.3;
      const tip = V(x + Math.cos(a) * 4.2, GY + 11 + rand() * 1.6, z + Math.sin(a) * 4.2);
      log(bark, V(x + Math.cos(a) * 0.8, GY + 8.6, z + Math.sin(a) * 0.8), tip, 0.32);
      put(leaf, paint(new THREE.IcosahedronGeometry(1.5, 1).scale(1.2, 0.55, 1.2).translate(tip.x, tip.y + 0.4, tip.z), 0x6f8a3c));
    }
    collide(x - 2.4, x + 2.4, z - 2.4, z + 2.4, GY, GY + 9);
    signboard(7, x + 4, z - 5, Math.PI / 4, 1.3);
  }
  // Bushes, boulders and termite mounds.
  for (let i = 0, made = 0; made < (low ? 30 : 70) && i < 900; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * (ZOO_R - 4);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (!clearOf(x, z, -1)) continue;
    made++;
    const k = rand();
    if (k < 0.6) {
      const s = 0.6 + rand() * 0.8;
      put(leaf, paint(new THREE.IcosahedronGeometry(s, 0).scale(1.3, 0.75, 1.2).translate(x, GY + s * 0.5, z), new THREE.Color().setHSL(0.19 + rand() * 0.07, 0.45, 0.16 + rand() * 0.06)));
    } else if (k < 0.85) {
      const s = 0.5 + rand() * 1.1;
      put(rock, new THREE.DodecahedronGeometry(s, 0).scale(1.2, 0.65, 1).rotateY(rand() * 3).translate(x, GY + s * 0.25, z));
    } else {
      const h = 1.6 + rand() * 1.6;
      put(mud, new THREE.ConeGeometry(0.75, h, 7).translate(x, GY + h / 2, z));
      put(mud, new THREE.ConeGeometry(0.32, h * 0.5, 6).translate(x + 0.5, GY + h * 0.25 + 0.1, z + 0.2));
    }
  }
  // Tall grass tufts across the savanna: one mesh.
  if (!low) {
    for (let i = 0, made = 0; made < 1600 && i < 7000; i++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * (ZOO_R - 2);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (roadDist(x, z) < TRACK_W / 2 + 0.5) continue;
      if (inEllipse(x, z, POND, 1.5)) continue;
      if (Math.abs(z - CAUSE_Z) < 9 && x < -40) continue;
      made++;
      // A clump of three or four leaning blades.
      const col = new THREE.Color().setHSL(0.11 + rand() * 0.05, 0.55, 0.24 + rand() * 0.1);
      const n = 3 + Math.floor(rand() * 2);
      for (let b = 0; b < n; b++) {
        const h = 0.45 + rand() * 0.6;
        const a = rand() * Math.PI * 2;
        const g = new THREE.ConeGeometry(0.05, h, 3, 1).translate(0, h / 2, 0).rotateZ((rand() - 0.5) * 0.7).rotateY(a).translate(x + Math.cos(a) * 0.12, GY, z + Math.sin(a) * 0.12);
        put(tuft, paint(g, col.clone().offsetHSL(0, 0, (rand() - 0.5) * 0.08)));
      }
    }
  }
  // Signposts.
  signboard(0, -20, -22, Math.PI * 0.9, 1.4);
  signboard(1, -14, -46, 0, 1.4);
  signboard(3, 24, 40, Math.PI * 0.75, 1.4);
  signboard(4, 8, 44, Math.PI, 1.4);
  // The rim: low posts with a rope, open at the causeway.
  {
    let last: THREE.Vector3 | null = null;
    const n = low ? 60 : 110;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const x = Math.cos(a) * (ZOO_R - 1.2);
      const z = Math.sin(a) * (ZOO_R - 1.2);
      if (x < 0 && Math.abs(z - CAUSE_Z) < CAUSE_HALF + 1.5) {
        last = null;
        continue;
      }
      log(darkWood, V(x, GY - 0.1, z), V(x, GY + 0.9, z), 0.07, 5);
      const top = V(x, GY + 0.8, z);
      if (last) log(rope, last, top, 0.025, 4);
      last = top;
    }
  }

  // ---- Merge the static buckets -------------------------------------------------------------
  for (const [m, list] of buckets) {
    const merged = mergeGeometries(list);
    for (const g of list) g.dispose();
    if (!merged) continue;
    geo(merged);
    const mesh = new THREE.Mesh(merged, m);
    mesh.castShadow = m !== tuft && m !== atlasMat && m !== water;
    mesh.receiveShadow = true;
    mesh.userData.alwaysDraw = true;
    group.add(mesh);
  }
  buckets.clear();

  // ---- The jeeps ------------------------------------------------------------------------
  interface Jeep {
    group: THREE.Group;
    wheels: THREE.Mesh[];
    u: number;
    speed: number;
    /** Sideways offset off the road (parked in the bay). */
    side: number;
    travelled: number;
    active: boolean;
    pause: number;
  }
  const jeepParts = (() => {
    const b = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const add = (m: THREE.Material, g: THREE.BufferGeometry) => {
      const ng = g.index ? g.toNonIndexed() : g;
      if (ng !== g) g.dispose();
      for (const k of Object.keys(ng.attributes)) if (k !== "position" && k !== "normal" && k !== "uv" && k !== "color") ng.deleteAttribute(k);
      if (!ng.attributes.uv) ng.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(ng.attributes.position.count * 2), 2));
      let l = b.get(m);
      if (!l) b.set(m, (l = []));
      l.push(ng);
    };
    const bx = (m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => add(m, new THREE.BoxGeometry(w, h, d).translate(x, y, z));
    // Body: a long open tub on a chassis, a squared bonnet.
    bx(paintMat, 1.9, 0.62, 4.1, 0, 0.82, -0.15);
    bx(paintMat, 1.78, 0.36, 1.25, 0, 1.28, 1.35);
    bx(trimMat, 1.95, 0.16, 4.3, 0, 0.47, -0.15);
    bx(trimMat, 1.6, 0.42, 0.08, 0, 1.0, 1.98);
    for (const s of [-1, 1]) {
      bx(trimMat, 0.5, 0.12, 1.1, s * 0.98, 1.06, 1.35);
      bx(trimMat, 0.5, 0.12, 1.2, s * 0.98, 1.06, -1.45);
      add(lamp, new THREE.CylinderGeometry(0.13, 0.13, 0.06, 12).rotateX(Math.PI / 2).translate(s * 0.62, 1.12, 2.02));
    }
    // Bull bar.
    for (const s of [-1, 1]) add(chrome, new THREE.CylinderGeometry(0.04, 0.04, 0.7, 6).translate(s * 0.55, 0.85, 2.15));
    add(chrome, new THREE.CylinderGeometry(0.04, 0.04, 1.2, 6).rotateZ(Math.PI / 2).translate(0, 1.18, 2.15));
    add(chrome, new THREE.CylinderGeometry(0.04, 0.04, 1.2, 6).rotateZ(Math.PI / 2).translate(0, 0.62, 2.15));
    // Windscreen: frame and glass.
    bx(trimMat, 1.8, 0.06, 0.06, 0, 2.02, 0.72);
    for (const s of [-1, 1]) bx(trimMat, 0.06, 0.6, 0.06, s * 0.87, 1.72, 0.72);
    bx(glass, 1.7, 0.55, 0.02, 0, 1.72, 0.72);
    // Seats: driver and passenger, then two raised benches behind.
    for (const s of [-1, 1]) {
      bx(seatMat, 0.62, 0.14, 0.55, s * 0.45, 1.12, 0.1);
      bx(seatMat, 0.62, 0.55, 0.12, s * 0.45, 1.42, -0.18);
    }
    bx(seatMat, 1.7, 0.16, 0.55, 0, 1.33, -0.85);
    bx(seatMat, 1.7, 0.5, 0.1, 0, 1.6, -1.12);
    bx(seatMat, 1.7, 0.16, 0.55, 0, 1.55, -1.65);
    bx(seatMat, 1.7, 0.5, 0.1, 0, 1.82, -1.92);
    bx(trimMat, 1.7, 0.4, 0.5, 0, 1.25, -0.85);
    bx(trimMat, 1.7, 0.6, 0.5, 0, 1.25, -1.65);
    // Steering wheel.
    add(trimMat, new THREE.TorusGeometry(0.18, 0.025, 6, 16).rotateX(-0.9).translate(-0.45, 1.52, 0.48));
    // Roll cage and the zebra-striped canopy.
    for (const sx of [-1, 1]) for (const sz of [0.72, -0.85, -2.0]) add(trimMat, new THREE.CylinderGeometry(0.04, 0.04, 1.35, 6).translate(sx * 0.88, 2.3 - (sz === 0.72 ? 0.28 : 0), sz));
    add(canopyMat, new THREE.BoxGeometry(2.0, 0.05, 3.0).translate(0, 2.98, -0.65));
    // Spare wheel on the tailgate.
    add(tireMat, new THREE.TorusGeometry(0.36, 0.13, 8, 16).translate(0, 1.15, -2.32));
    add(hubMat, new THREE.CylinderGeometry(0.22, 0.22, 0.12, 12).rotateX(Math.PI / 2).translate(0, 1.15, -2.32));
    // The decal.
    for (const s of [-1, 1]) add(doorMat, new THREE.PlaneGeometry(1.5, 0.38).rotateY(s * Math.PI / 2).translate(s * 0.955, 0.86, -0.4));
    // Ranger Kiki at the wheel: khaki shirt, bush hat.
    const skin = new THREE.Color(0x8a5a3a);
    const khaki = new THREE.Color(0xc2a66a);
    add(people, paint(new THREE.BoxGeometry(0.44, 0.55, 0.28).translate(-0.45, 1.5, 0.12), khaki));
    add(people, paint(new THREE.SphereGeometry(0.15, 10, 8).translate(-0.45, 1.92, 0.14), skin));
    add(people, paint(new THREE.CylinderGeometry(0.28, 0.28, 0.03, 14).translate(-0.45, 2.03, 0.14), 0x9a7a44));
    add(people, paint(new THREE.CylinderGeometry(0.14, 0.16, 0.14, 12).translate(-0.45, 2.1, 0.14), 0x9a7a44));
    for (const s of [-1, 1]) add(people, paint(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 6).rotateX(-1.1).translate(-0.45 + s * 0.18, 1.55, 0.35), khaki));
    const out = new Map<THREE.Material, THREE.BufferGeometry>();
    for (const [m, l] of b) {
      const g = mergeGeometries(l)!;
      for (const x of l) x.dispose();
      geos.push(g);
      out.set(m, g);
    }
    return out;
  })();
  const touristGeo = (() => {
    const l: THREE.BufferGeometry[] = [];
    const shirts = [0xe85a4a, 0x3a8ad8, 0xf2c23a, 0x7ac25a];
    const seats: Array<[number, number, number]> = [[0.45, 1.41, 0.1], [-0.45, 1.62, -0.85], [0.45, 1.62, -0.85], [0, 1.84, -1.65]];
    seats.forEach(([x, y, z], i) => {
      const add = (g: THREE.BufferGeometry, c: number) => l.push(paint(g, c));
      add(new THREE.BoxGeometry(0.42, 0.52, 0.26).translate(x, y + 0.26, z), shirts[i]);
      add(new THREE.SphereGeometry(0.14, 10, 8).translate(x, y + 0.66, z), [0xe8c09a, 0x8a5a3a, 0xf0d0b0, 0xb07a52][i]);
      if (i % 2 === 0) add(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 12).translate(x, y + 0.79, z), 0xf4f0e0);
      // A camera held up for the giraffes.
      if (i === 1 || i === 3) add(new THREE.BoxGeometry(0.16, 0.1, 0.1).translate(x + 0.12, y + 0.62, z + 0.22), 0x222222);
    });
    const g = mergeGeometries(l)!;
    for (const x of l) x.dispose();
    geos.push(g);
    return g;
  })();
  const wheelGeo = geo(new THREE.CylinderGeometry(0.43, 0.43, 0.32, 14).rotateZ(Math.PI / 2));
  const hubGeo = geo(new THREE.CylinderGeometry(0.24, 0.24, 0.34, 10).rotateZ(Math.PI / 2));
  function makeJeep(tourists: boolean): Jeep {
    const g = new THREE.Group();
    for (const [m, gg] of jeepParts) {
      const mesh = new THREE.Mesh(gg, m);
      mesh.castShadow = m !== glass && m !== doorMat;
      mesh.userData.alwaysDraw = true;
      g.add(mesh);
    }
    if (tourists) {
      const t = new THREE.Mesh(touristGeo, people);
      t.castShadow = true;
      g.add(t);
    }
    const wheels: THREE.Mesh[] = [];
    for (const sx of [-1, 1]) for (const sz of [1.35, -1.45]) {
      const w = new THREE.Mesh(wheelGeo, tireMat);
      w.position.set(sx * 0.92, 0.43, sz);
      w.castShadow = true;
      const h = new THREE.Mesh(hubGeo, hubMat);
      w.add(h);
      g.add(w);
      wheels.push(w);
    }
    group.add(g);
    return { group: g, wheels, u: 0, speed: 0, side: 0, travelled: 0, active: false, pause: 0 };
  }
  const L = curve.length;
  const BAY = 3.4;
  const mine = makeJeep(false);
  mine.side = BAY;
  const tour = makeJeep(true);
  tour.active = true;
  tour.u = 0.5;
  const commentary = COMMENTARY.map((c, i) => {
    const u = (nearestU(curve, c.at[0], c.at[1]).u - (c.lead ?? 0) + 1) % 1;
    // The welcome is at the very start, the goodbye at the very end.
    return { ...c, u: i === 0 ? 0 : i === COMMENTARY.length - 1 ? Math.max(u, 0.95) : u };
  }).sort((a, b) => a.u - b.u);
  const slowSpots = commentary.filter((c) => c.slow).map((c) => c.u);

  // ---- The animals --------------------------------------------------------------------------
  const animalGroup = new THREE.Group();
  animalGroup.name = "zoo-animals";
  group.add(animalGroup);
  const origin = new THREE.Vector3(0, 0, 0);
  interface HerdRec {
    species: Species | "golden";
    herd: Herd;
    states: AnimalState[];
    range: Range;
    first: number;
  }
  const herds: HerdRec[] = [];
  const tint = new THREE.Color();
  const ground0 = (s: Species | "golden") => (s === "hippo" ? POND_Y - 1.3 : s === "flamingo" ? POND_Y - 0.2 : s === "lion" ? LEDGE_Y : GY);
  const newState = (x: number, z: number, scale: number, s: Species | "golden"): AnimalState => ({
    x, z, y: ground0(s), yaw: rand() * Math.PI * 2, scale, phase: rand() * 6, gait: 0, speed: 0, pitch: 0, look: 0,
    lie: 0, tx: x, tz: z, wait: rand() * 4, mode: "idle", seed: rand(),
  });
  const randomIn = (r: Range): [number, number] => {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand());
    return [r.x + Math.cos(a) * r.rx * d, r.z + Math.sin(a) * r.rz * d];
  };
  for (const h of HERDS) {
    if (h.species === "lion") {
      // One maned male and two lionesses: two instanced pairs sharing a body shape.
      const male = buildSpecies("lion");
      const femaleGeo = buildSpecies("lion");
      femaleGeo.head.dispose();
      femaleGeo.head = lionessHead();
      for (const [g, n, first] of [[male, 1, 0], [femaleGeo, 2, 1]] as const) {
        const herd = new Herd(g, n, coat.material, { shadows: true, origin });
        const states: AnimalState[] = [];
        for (let i = 0; i < n; i++) {
          const [x, z] = randomIn(h.range);
          const st = newState(x, z, first === 0 ? 1.05 : 0.92, "lion");
          st.lie = 1;
          st.mode = "lie";
          st.wait = 10 + rand() * 20;
          states.push(st);
          herd.setTint(i, tint.setHSL(0.09, 0.2, 0.92 + rand() * 0.08));
        }
        animalGroup.add(herd.body, herd.head);
        herds.push({ species: "lion", herd, states, range: h.range, first });
      }
      continue;
    }
    const g = buildSpecies(h.species);
    const herd = new Herd(g, h.count, coat.material, { shadows: h.species !== "flamingo", origin });
    const states: AnimalState[] = [];
    for (let i = 0; i < h.count; i++) {
      const [x, z] = randomIn(h.range);
      const baby = i >= h.count - (h.babies ?? 0);
      states.push(newState(x, z, baby ? 0.55 : 0.92 + rand() * 0.16, h.species));
      herd.setTint(i, tint.setHSL(0.08, 0.15, 0.9 + rand() * 0.1));
    }
    animalGroup.add(herd.body, herd.head);
    herds.push({ species: h.species, herd, states, range: h.range, first: 0 });
  }
  // The Golden Giraffe.
  const goldenHerd = new Herd(buildSpecies("golden"), 1, coat.material, { shadows: true, origin });
  goldenHerd.setTint(0, tint.setRGB(1, 1, 1));
  const goldState = newState(GOLDEN_SPOTS[0].x, GOLDEN_SPOTS[0].z, 1.0, "golden");
  animalGroup.add(goldenHerd.body, goldenHerd.head);
  // Her sparkles: a little cloud of points that drifts round her.
  const SPARKS = 40;
  const sparkGeo = geo(new THREE.BufferGeometry());
  const sparkPos = new Float32Array(SPARKS * 3);
  const sparkSeed = new Float32Array(SPARKS * 3);
  for (let i = 0; i < SPARKS * 3; i++) sparkSeed[i] = rand();
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.frustumCulled = false;
  animalGroup.add(sparks);

  // ---- State --------------------------------------------------------------------------------
  let logState: SafariLog = (() => {
    try {
      return parseLog(localStorage.getItem(LOG_KEY));
    } catch {
      return parseLog(null);
    }
  })();
  const saveLog = () => {
    try {
      localStorage.setItem(LOG_KEY, JSON.stringify(logState));
    } catch {
      /* private window: the log lasts the visit */
    }
  };
  let riding = false;
  let caption = "";
  let captionT = 0;
  let nextLine = 0;
  let toast = "";
  let toastT = 0;
  let flash = 0;
  let drop: THREE.Vector3 | null = null;
  let feedCool = 0;
  let feeding: { i: number; t: number } | null = null;
  let clock = 0;
  let lastPlayer = new THREE.Vector3(1e9, 0, 1e9);
  let golden = goldenAt(Date.now() / 1000, forceGolden);
  let goldenSpotShown = -1;
  const say = (s: string, secs = 4) => {
    toast = s;
    toastT = secs;
  };

  const local = new THREE.Vector3();
  const toLocal = (p: THREE.Vector3) => local.set(p.x - ZX, p.y, p.z - ZZ);
  const contains = (p: THREE.Vector3) => {
    const l = toLocal(p);
    return (Math.hypot(l.x, l.z) < ZOO_R + 6 || (l.x > CAUSE_X0 - 4 && l.x < 0 && Math.abs(l.z - CAUSE_Z) < CAUSE_HALF + 6)) && p.y > -5 && p.y < 40;
  };

  const jeepPose = (j: Jeep) => {
    const [x, z] = curve.at(j.u);
    const h = curve.heading(j.u);
    // Right of the direction of travel.
    const rx = -Math.cos(h);
    const rz = Math.sin(h);
    return { x: x + rx * j.side, z: z + rz * j.side, yaw: h };
  };
  const placeJeep = (j: Jeep, dt: number) => {
    const p = jeepPose(j);
    j.group.position.set(p.x, GY + Math.sin(clock * 9 + j.u * 40) * 0.015 * Math.min(1, j.speed), p.z);
    j.group.rotation.y = p.yaw;
    for (const w of j.wheels) w.rotation.x += (j.speed * dt) / 0.43;
  };
  placeJeep(mine, 0);
  placeJeep(tour, 0);

  /** Along-road metres from a to b, forwards. */
  const ahead = (a: number, b: number) => ((((b - a) % 1) + 1) % 1) * L;

  /** Is any animal standing in the road just ahead of this jeep? */
  const blocked = (j: Jeep) => {
    const p = jeepPose(j);
    const fx = Math.sin(p.yaw);
    const fz = Math.cos(p.yaw);
    for (const h of herds) {
      if (h.species === "hippo" || h.species === "flamingo" || h.species === "lion") continue;
      for (const a of h.states) {
        const dx = a.x - p.x;
        const dz = a.z - p.z;
        const along = dx * fx + dz * fz;
        const across = Math.abs(dx * fz - dz * fx);
        if (along > 1.5 && along < 7 + a.scale * 2 && across < 2.4) return true;
      }
    }
    return false;
  };

  const stepJeep = (j: Jeep, dt: number, other: Jeep | null, isMine: boolean) => {
    let target = 6.4;
    for (const su of slowSpots) {
      const d = Math.min(ahead(su, j.u), ahead(j.u, su));
      if (d < 20) target = Math.min(target, 2.4 + (d / 20) * 3.8);
    }
    if (isMine) {
      // Pull out of the bay gently, and back into it at the end.
      const left = L - j.travelled;
      if (j.travelled < 14) target = Math.min(target, 2 + j.travelled * 0.4);
      if (left < 18) target = Math.min(target, 1 + left * 0.3);
    }
    if (other && other.active) {
      const gap = ahead(j.u, other.u);
      if (gap < 18) target = Math.min(target, Math.max(0, (gap - 9) * 0.7));
    }
    if (blocked(j)) target = 0;
    j.speed += (target - j.speed) * (1 - Math.exp(-(target < j.speed ? 3 : 1.2) * dt));
    const ds = j.speed * dt;
    j.u = (j.u + ds / L) % 1;
    j.travelled += ds;
  };

  // ---- Animal behaviour ---------------------------------------------------------------------
  const tmp = new THREE.Vector2();
  function think(rec: HerdRec, a: AnimalState, idx: number, dt: number, pl: THREE.Vector3 | null) {
    const s = rec.species;
    const g = rec.herd.geo;
    a.wait -= dt;
    // Somebody too close (on foot): step away.
    if (pl && s !== "lion" && s !== "hippo") {
      const d = Math.hypot(pl.x - a.x, pl.z - a.z);
      if (d < 3.2 + a.scale && Math.abs(pl.y - a.y) < 3 && a.mode !== "run") {
        const ang = Math.atan2(a.x - pl.x, a.z - pl.z);
        a.tx = a.x + Math.sin(ang) * 6;
        a.tz = a.z + Math.cos(ang) * 6;
        if (!inEllipse(a.tx, a.tz, rec.range, 3)) {
          tmp.set(rec.range.x - a.x, rec.range.z - a.z).normalize();
          a.tx = a.x + tmp.x * 5;
          a.tz = a.z + tmp.y * 5;
        }
        a.mode = s === "ostrich" || s === "zebra" ? "run" : "walk";
        a.wait = 4;
        a.lie = 0;
      }
    }
    if (feeding && rec.species === "giraffe" && rec.first === 0 && feeding.i === idx) {
      // Walking over to the tower, then leaning in.
      a.tx = TOWER.x + (idx % 2 ? 0.6 : -0.6);
      a.tz = TOWER.z - TOWER.hd - 2.1;
      a.mode = Math.hypot(a.tx - a.x, a.tz - a.z) > 0.5 ? "walk" : "graze";
      if (a.mode === "graze") a.yaw += wrapAngle(0 - a.yaw) * (1 - Math.exp(-2 * dt));
      a.wait = 2;
    } else if (a.wait <= 0) {
      const r = rand();
      if (s === "lion") {
        if (a.mode === "lie" && r < 0.75) {
          a.wait = 15 + rand() * 30;
        } else if (r < 0.55) {
          a.mode = "lie";
          a.wait = 20 + rand() * 40;
        } else {
          a.mode = "walk";
          [a.tx, a.tz] = randomIn(rec.range);
          a.wait = 8;
        }
      } else if (s === "flamingo") {
        a.mode = r < 0.55 ? "graze" : r < 0.8 ? "idle" : "walk";
        if (a.mode === "walk") [a.tx, a.tz] = randomIn(rec.range);
        a.wait = 3 + rand() * 6;
      } else if (s === "hippo") {
        a.mode = r < 0.5 ? "walk" : "idle";
        if (a.mode === "walk") [a.tx, a.tz] = randomIn(rec.range);
        a.wait = 6 + rand() * 10;
      } else {
        const lieOk = s === "zebra" || s === "rhino";
        if (r < 0.45) {
          a.mode = "walk";
          [a.tx, a.tz] = randomIn(rec.range);
          a.wait = 12;
        } else if (r < 0.75) {
          a.mode = "graze";
          a.wait = 3 + rand() * 7;
        } else if (lieOk && r < 0.82) {
          a.mode = "lie";
          a.wait = 15 + rand() * 25;
        } else if (s === "ostrich" && r < 0.88) {
          a.mode = "run";
          [a.tx, a.tz] = randomIn(rec.range);
          a.wait = 6;
        } else {
          a.mode = "idle";
          a.wait = 2 + rand() * 5;
        }
      }
    }
    // Move.
    const dx = a.tx - a.x;
    const dz = a.tz - a.z;
    const dist = Math.hypot(dx, dz);
    const moving = (a.mode === "walk" || a.mode === "run") && dist > 0.4;
    const want = moving ? (a.mode === "run" ? g.run : g.walk) * (0.75 + a.scale * 0.25) : 0;
    a.speed += (want - a.speed) * (1 - Math.exp(-2.5 * dt));
    if (moving) {
      const yawWant = Math.atan2(dx, dz);
      a.yaw += wrapAngle(yawWant - a.yaw) * (1 - Math.exp(-2.2 * dt));
    } else if (a.mode === "walk" || a.mode === "run") {
      a.mode = "idle";
      a.wait = Math.min(a.wait, 2 + rand() * 3);
    }
    const step = a.speed * dt;
    a.x += Math.sin(a.yaw) * step;
    a.z += Math.cos(a.yaw) * step;
    // Keep land animals out of the water and inside the island.
    if (s !== "hippo" && s !== "flamingo" && s !== "golden" && inEllipse(a.x, a.z, POND, 0.5)) {
      const ang = Math.atan2(a.z - POND.z, a.x - POND.x);
      a.x = POND.x + Math.cos(ang) * (POND.rx + 0.6);
      a.z = POND.z + Math.sin(ang) * (POND.rz + 0.6);
    }
    const rr = Math.hypot(a.x, a.z);
    if (rr > ZOO_R - 4) {
      a.x *= (ZOO_R - 4) / rr;
      a.z *= (ZOO_R - 4) / rr;
    }
    // Stride: phase advances with distance.
    a.phase += step / Math.max(0.05, g.stride * a.scale);
    a.gait += (Math.min(1.25, a.speed / Math.max(0.3, g.walk)) - a.gait) * (1 - Math.exp(-6 * dt));
    // Lying down and getting up.
    a.lie += ((a.mode === "lie" ? 1 : 0) - a.lie) * (1 - Math.exp(-1.6 * dt));
    // Head.
    let pitch = 0;
    let look = Math.sin(clock * 0.4 + a.seed * 20) * 0.35;
    if (a.mode === "graze") {
      pitch = s === "giraffe" ? (feeding && feeding.i === idx ? 0.32 + Math.sin(clock * 6) * 0.05 : 0.15) : s === "flamingo" ? 1.6 : s === "elephant" ? 0.25 : 1.05;
      look *= 0.3;
    } else if (s === "hippo" && a.mode === "idle" && Math.sin(clock * 0.3 + a.seed * 9) > 0.92) {
      pitch = -0.7; // the yawn
    } else if (a.mode === "lie") {
      pitch = s === "lion" ? 0.2 : 0.3;
    }
    if (pl && a.mode !== "graze") {
      // Glance at a nearby visitor.
      const d = Math.hypot(pl.x - a.x, pl.z - a.z);
      if (d < 14) look = Math.max(-1, Math.min(1, wrapAngle(Math.atan2(pl.x - a.x, pl.z - a.z) - a.yaw)));
    }
    a.pitch += (pitch - a.pitch) * (1 - Math.exp(-2 * dt));
    a.look += (look - a.look) * (1 - Math.exp(-2 * dt));
    a.y = ground0(s) + (s === "lion" && Math.hypot(a.x - KOPJE.x, a.z - KOPJE.z) > KOPJE.r * 0.55 ? GY - LEDGE_Y : 0);
  }

  // ---- The Safari Log -----------------------------------------------------------------------
  const nearestAnimal = (p: THREE.Vector3, reach: number) => {
    const l = toLocal(p);
    let best: { species: Species | "golden"; d: number } | null = null;
    let bestNew: { species: Species | "golden"; d: number } | null = null;
    for (const h of herds) {
      for (const a of h.states) {
        const d = Math.hypot(a.x - l.x, a.z - l.z);
        if (d > reach) continue;
        if (!best || d < best.d) best = { species: h.species, d };
        if (!logState.seen.includes(h.species as Species) && (!bestNew || d < bestNew.d)) bestNew = { species: h.species, d };
      }
    }
    if (golden.out) {
      const d = Math.hypot(goldState.x - l.x, goldState.z - l.z);
      if (d < reach + 6) return { species: "golden" as const, d };
    }
    return bestNew ?? best;
  };
  const snap = (p: THREE.Vector3) => {
    const reach = riding ? 32 : 24;
    const n = nearestAnimal(p, reach);
    flash++;
    host.sound("snap");
    if (!n) {
      say("📸 Nothing in the frame. Get closer to an animal.");
      return true;
    }
    const today = dayStamp();
    if (n.species === "golden") {
      logState.golden++;
      const fresh = !logState.paidWindows.includes(golden.window);
      if (fresh) {
        logState.paidWindows.push(golden.window);
        logState.paidWindows = logState.paidWindows.slice(-20);
        const pay = capPay(logState, GOLDEN_PAY, today);
        say(logState.golden === 1 ? "✨ YOU FOUND THE GOLDEN GIRAFFE! ✨" : "✨ The Golden Giraffe, again! ✨", 6);
        host.sound("fanfare");
        if (pay > 0) host.earn(pay, "Photographed the Golden Giraffe");
      } else say("✨ Another lovely photo of the Golden Giraffe.", 4);
      saveLog();
      return true;
    }
    const sp = n.species as Species;
    const info = SPECIES_INFO[sp];
    if (!logState.seen.includes(sp)) {
      logState.seen.push(sp);
      const done = logState.seen.length === SPECIES.length;
      say(`${info.emoji} New in your Safari Log: ${info.name}! ${info.fact}`, 6);
      host.sound("coin");
      const pay = capPay(logState, SPECIES_PAY + (done ? COMPLETE_PAY : 0), today);
      if (pay > 0) host.earn(pay, done ? `Safari Log complete: all ${SPECIES.length} species!` : `Safari Log: ${info.name}`);
      saveLog();
    } else say(`${info.emoji} ${info.name}. ${info.fact}`, 5);
    return true;
  };

  const onTower = (l: THREE.Vector3) =>
    Math.abs(l.x - TOWER.x) < TOWER.hw && Math.abs(l.z - TOWER.z) < TOWER.hd && Math.abs(l.y - DECK_Y) < 1.2;
  const atJeep = (l: THREE.Vector3) => {
    const p = jeepPose(mine);
    return Math.hypot(l.x - p.x, l.z - p.z) < 4.2 && Math.abs(l.y - GY) < 2.5 && !mine.active;
  };
  const nearGolden = (l: THREE.Vector3) => golden.out && Math.hypot(l.x - goldState.x, l.z - goldState.z) < 20;

  const startRide = () => {
    riding = true;
    mine.active = true;
    mine.travelled = 0;
    mine.u = 0;
    nextLine = 0;
    caption = "";
    host.sound("chime");
  };
  const endRide = (atStation: boolean) => {
    riding = false;
    caption = "";
    const p = jeepPose(mine);
    const d = new THREE.Vector3(p.x + ZX, GY + 0.2, p.z + ZZ);
    // Off the side of the jeep: towards the road in the bay, off the road out on the loop.
    const k = atStation ? -2.4 : 2.6;
    d.x += -Math.cos(p.yaw) * k;
    d.z += Math.sin(p.yaw) * k;
    return d;
  };

  // ---- The dev hook ---------------------------------------------------------------------------
  if (typeof window !== "undefined") {
    (window as unknown as Record<string, unknown>).__cityZoo = {
      ui: () => api.ui(),
      golden: () => ({ ...golden, at: [goldState.x + ZX, goldState.y, goldState.z + ZZ] }),
      forceGolden: (on = true) => {
        forced = on;
      },
      animals: () => herds.map((h) => ({ species: h.species, at: h.states.map((a) => [+(a.x + ZX).toFixed(1), +(a.z + ZZ).toFixed(1), a.mode]) })),
      jeep: () => ({ mine: { ...jeepPose(mine), u: mine.u, travelled: mine.travelled, speed: mine.speed }, tour: { ...jeepPose(tour), u: tour.u, speed: tour.speed }, length: L }),
      /** Jump the ride along: fraction of the loop. */
      seekRide: (u: number) => {
        if (!riding) return;
        mine.u = u % 1;
        mine.travelled = u * L;
      },
      log: () => ({ ...logState }),
      resetLog: () => {
        logState = parseLog(null);
        saveLog();
      },
      at: (x: number, z: number) => [x + ZX, z + ZZ],
    };
  }
  let forced = forceGolden;

  // ---- The API -------------------------------------------------------------------------------
  const api: Zoo = {
    group,
    boxes,
    entrance: new THREE.Vector3(ZX + CAUSE_X0 - 4, 1, ZZ + CAUSE_Z),
    spawn: new THREE.Vector3(ZX - 58, GY + 0.3, ZZ + CAUSE_Z - 2),
    spawnYaw: -Math.PI / 2 - 0.2,
    snowMaterials: [ground, thatch, rock, plank, wood, darkWood, cliff],
    contains,
    act(p) {
      const l = toLocal(p).clone();
      if (riding) return snap(p);
      if (nearGolden(l)) return snap(p);
      if (atJeep(l)) {
        startRide();
        return true;
      }
      if (onTower(l)) {
        if (feedCool > 0) {
          say("🥬 Give her a second to chew.");
          return true;
        }
        const gh = herds.find((h) => h.species === "giraffe");
        if (!gh) return false;
        let best = 0;
        let bd = Infinity;
        gh.states.forEach((a, i) => {
          if (a.scale < 0.7) return;
          const d = Math.hypot(a.x - TOWER.x, a.z - TOWER.z);
          if (d < bd) {
            bd = d;
            best = i;
          }
        });
        feeding = { i: best, t: 14 };
        feedCool = 16;
        say(["🥬 You hold out the greens. A giraffe ambles over.", "🥬 Here she comes, tongue first.", "🥬 Gerald spotted the lettuce. He's on his way."][Math.floor(rand() * 3)], 5);
        host.sound("chime");
        return true;
      }
      if (contains(p) && nearestAnimal(p, 24)) return snap(p);
      return false;
    },
    snap,
    riding: () => riding,
    seat() {
      const p = jeepPose(mine);
      const c = Math.cos(p.yaw);
      const s = Math.sin(p.yaw);
      // Right-hand side of the first raised bench.
      const lx = -0.42;
      const lz = -0.85;
      return { x: ZX + p.x + c * lx + s * lz, y: mine.group.position.y + 1.42, z: ZZ + p.z - s * lx + c * lz, yaw: p.yaw };
    },
    hopOff() {
      if (!riding) return null;
      const d = endRide(false);
      // The jeep heads home on its own.
      say("You hop off. The jeep will head back to the lodge.", 4);
      return d;
    },
    takeDrop() {
      const d = drop;
      drop = null;
      return d;
    },
    ui() {
      const l = toLocal(lastPlayer).clone();
      const near = contains(lastPlayer);
      let action: ZooUi["action"] = null;
      if (riding) action = { emoji: "📸", label: "Snap" };
      else if (near) {
        if (nearGolden(l)) action = { emoji: "✨", label: "Photograph the Golden Giraffe" };
        else if (atJeep(l)) action = { emoji: "🚙", label: "Ride the safari jeep" };
        else if (onTower(l)) action = { emoji: "🥬", label: "Feed the giraffes" };
        else if (nearestAnimal(lastPlayer, 24)) action = { emoji: "📸", label: "Snap a photo" };
      }
      const t = Date.now() / 1000;
      return {
        near,
        riding,
        action,
        caption: riding ? caption : "",
        progress: riding ? Math.min(1, mine.travelled / L) : 0,
        canSnap: riding || (near && !!nearestAnimal(lastPlayer, 24)),
        log: { seen: logState.seen.length, total: SPECIES.length, golden: logState.golden, seenList: [...logState.seen] },
        golden: {
          out: golden.out,
          hint: GOLDEN_SPOTS[golden.spot].hint,
          mins: golden.out ? Math.ceil(golden.left / 60) : nextGoldenMins(t),
          close: nearGolden(l),
        },
        toast: toastT > 0 ? toast : "",
        flash,
      };
    },
    update(dt, player, o) {
      dt = Math.min(dt, 0.1);
      clock += dt;
      lastPlayer.copy(player);
      coat.setTime(clock);
      toastT -= dt;
      captionT -= dt;
      feedCool -= dt;
      if (feeding) {
        feeding.t -= dt;
        if (feeding.t <= 0) feeding = null;
      }
      const l = toLocal(player);
      const far = Math.hypot(l.x, l.z) > 520;
      animalGroup.visible = !far;
      // Torches glow brighter at night.
      flame.emissiveIntensity = o.night ? 2.2 : 1.2;
      // Jeeps.
      stepJeep(tour, dt, mine.active ? mine : null, false);
      if (mine.active) {
        stepJeep(mine, dt, tour, true);
        const left = L - mine.travelled;
        // Merge out of the bay and back in.
        const outT = smooth(0, 12, mine.travelled);
        const inT = smooth(0, 14, left);
        mine.side = BAY * (1 - Math.min(outT, inT));
        if (riding) {
          // One line at a time, each on screen for at least six seconds.
          if (nextLine < commentary.length && mine.travelled / L >= commentary[nextLine].u - 1e-4 && (captionT <= 3 || !caption)) {
            caption = commentary[nextLine].line;
            captionT = 9;
            nextLine++;
          }
        }
        if (left <= 0.3) {
          mine.active = false;
          mine.speed = 0;
          mine.u = 0;
          mine.side = BAY;
          if (riding) {
            drop = endRide(true);
            logState.rides++;
            saveLog();
            say("🦒 Thanks for riding the Vibe Safari! Ride again any time.", 5);
          }
        }
      }
      placeJeep(mine, dt);
      placeJeep(tour, dt);
      // The Golden Giraffe's window.
      golden = goldenAt(Date.now() / 1000, forced);
      goldenHerd.body.visible = goldenHerd.head.visible = sparks.visible = golden.out;
      if (golden.out && goldenSpotShown !== golden.spot) {
        const s = GOLDEN_SPOTS[golden.spot];
        goldState.x = s.x;
        goldState.z = s.z;
        goldState.tx = s.x;
        goldState.tz = s.z;
        goldenSpotShown = golden.spot;
      }
      if (far) return;
      const pl = riding ? null : l.clone();
      for (const h of herds) {
        h.states.forEach((a, i) => {
          think(h, a, i, dt, pl);
          h.herd.set(i, a);
        });
        h.herd.commit();
      }
      if (golden.out) {
        // She wanders a little round her corner and keeps her distance politely.
        const s = GOLDEN_SPOTS[golden.spot];
        goldState.wait -= dt;
        if (goldState.wait <= 0) {
          const a = rand() * Math.PI * 2;
          goldState.tx = s.x + Math.cos(a) * 2.5;
          goldState.tz = s.z + Math.sin(a) * 2.5;
          goldState.mode = rand() < 0.5 ? "walk" : "graze";
          goldState.wait = 5 + rand() * 6;
        }
        const dx = goldState.tx - goldState.x;
        const dz = goldState.tz - goldState.z;
        const d = Math.hypot(dx, dz);
        const mv = goldState.mode === "walk" && d > 0.3;
        goldState.speed += ((mv ? 0.9 : 0) - goldState.speed) * (1 - Math.exp(-2 * dt));
        if (mv) goldState.yaw += wrapAngle(Math.atan2(dx, dz) - goldState.yaw) * (1 - Math.exp(-2 * dt));
        goldState.x += Math.sin(goldState.yaw) * goldState.speed * dt;
        goldState.z += Math.cos(goldState.yaw) * goldState.speed * dt;
        goldState.phase += (goldState.speed * dt) / 0.55;
        goldState.gait += (Math.min(1, goldState.speed / 1.3) - goldState.gait) * (1 - Math.exp(-6 * dt));
        const lookAt = Math.hypot(l.x - goldState.x, l.z - goldState.z) < 20 ? wrapAngle(Math.atan2(l.x - goldState.x, l.z - goldState.z) - goldState.yaw) : Math.sin(clock * 0.5) * 0.4;
        goldState.look += (Math.max(-1, Math.min(1, lookAt)) - goldState.look) * (1 - Math.exp(-2 * dt));
        goldState.pitch += ((goldState.mode === "graze" ? 0.18 : 0) - goldState.pitch) * (1 - Math.exp(-2 * dt));
        goldenHerd.set(0, goldState);
        goldenHerd.commit();
        for (let i = 0; i < SPARKS; i++) {
          const a = sparkSeed[i * 3] * Math.PI * 2 + clock * (0.3 + sparkSeed[i * 3 + 1] * 0.5);
          const rr = 0.8 + sparkSeed[i * 3 + 2] * 1.6;
          const y = ((sparkSeed[i * 3 + 1] * 5 + clock * 0.6) % 5.5);
          sparkPos[i * 3] = goldState.x + Math.cos(a) * rr;
          sparkPos[i * 3 + 1] = GY + 0.3 + y;
          sparkPos[i * 3 + 2] = goldState.z + Math.sin(a) * rr;
        }
        sparkGeo.attributes.position.needsUpdate = true;
      }
    },
    dispose() {
      for (const h of herds) h.herd.dispose();
      goldenHerd.dispose();
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      for (const t of texs) t.dispose();
      group.removeFromParent();
      const w = window as unknown as Record<string, unknown>;
      if (typeof window !== "undefined" && w.__cityZoo) delete w.__cityZoo;
    },
  };
  void TRACK;
  return api;
}
