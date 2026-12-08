/**
 * The Vibe Ballpark: a little bayside ballpark on its own island off Vibe
 * City's north shore, and a Home Run Derby you can step into.
 *
 * Walk the causeway, through the gate behind home plate, into the batter's
 * box, and press E. Robo-Ace, the pitching machine on the mound, winds up and
 * throws; Space (or the big Swing button) swings. Ten outs. A homer to left
 * lands in the outfield bleachers; pull one to right and there is nothing
 * behind the short wall but Vibe Cove, which is a splash hit. Beat Big Sal's
 * park record for the Golden Bat. Coins go through the city jar, capped per
 * device per day (layout.ts `PAY`).
 *
 * Budget: no real lights (the tower lamps are emissive), the static build is
 * merged one mesh per material, the crowd is two instanced meshes that only
 * move while they cheer, and the sound is synthesised.
 *
 * All the numbers and the physics of a swing are in `layout.ts`, which is
 * pure and tested. `window.__cityBallpark` (wired in City.tsx) drives it
 * under SwiftShader, where a pitch crosses the plate between two frames.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { softDot } from "@/city/softDot";
import {
  BALLPARK_AT,
  BALLPARK_R,
  BASE_GAP,
  BETWEEN,
  BLEACH,
  BOARD,
  CAUSE_HALF,
  CAUSE_X,
  CAUSE_Z0,
  CAUSE_Z1,
  CHAMP,
  CHAMP_NAME,
  COVE_FROM,
  FOUL,
  GY,
  MOUND,
  OUTS,
  PAY,
  PLATE,
  SAVE_KEY,
  STANDS,
  SWING_LAG,
  WINDUP,
  atPlate,
  contact,
  fenceAt,
  fenceHeightAt,
  flightAt,
  judge,
  nearBallpark,
  pitchAt,
  pitchFor,
  rank,
  roundPay,
  sprayDir,
  type Hit,
  type Outcome,
  type Pitch,
  type Verdict,
} from "./layout";
import { createBallparkAudio } from "./audio";

const [CX, CZ] = BALLPARK_AT;

export interface BallparkHost {
  /** Pay coins into the city jar (one toast, at the end of a round). */
  earn(n: number, why: string): void;
}

export interface BallparkUi {
  /** Close enough to the plate to step in. */
  near: boolean;
  mode: "walk" | "bat" | "done";
  homers: number;
  outs: number;
  /** The last swing's result, for the banner. */
  last: { verdict: Verdict | "whiff" | "take"; feet: number } | null;
  /** Seconds the banner has been up (the HUD fades it). */
  bannerAge: number;
  best: number;
  champ: number;
  champName: string;
  /** Coins this round paid (once it is over), and today's total. */
  paid: number;
  capped: boolean;
  rank: string;
  /** The windup is on: the next pitch is coming. */
  windup: boolean;
}

export interface Ballpark {
  group: THREE.Group;
  boxes: WorldBox[];
  /** By the causeway's foot on the city side, for the place list. */
  entrance: THREE.Vector3;
  /** In front of the gate, looking in at the diamond, for /city?spawn=ballpark. */
  spawn: THREE.Vector3;
  spawnYaw: number;
  snowMaterials: THREE.Material[];
  contains(p: THREE.Vector3): boolean;
  /** E. Steps into the box (or out of it). True when it did something. */
  act(p: THREE.Vector3): boolean;
  batting(): boolean;
  /** Where you stand and which way you face while batting. */
  stance(): { x: number; y: number; z: number; yaw: number } | null;
  /** 0 loaded, 1 follow-through: drives the `rest-bat` pose. */
  swingPhase(): number;
  swing(): void;
  /** Another round, after one ends. */
  again(): void;
  /** Out of the box. Returns where to stand. */
  leave(): THREE.Vector3 | null;
  cameraShot(aspect: number): { eye: THREE.Vector3; look: THREE.Vector3; fov: number } | null;
  ui(): BallparkUi;
  update(dt: number, player: THREE.Vector3, o: { night: boolean; muted: boolean }): void;
  /** Dev: step the game without drawing, in small slices. */
  settle(sec: number): void;
  /** Dev: swing with this timing error (seconds, negative is early) on the pitch in flight. */
  swingAt(err: number): Outcome | null;
  debug(): Record<string, unknown>;
  dispose(): void;
}

// ---- Small helpers ------------------------------------------------------------------

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTex(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d");
  if (x) draw(x);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const ease = (v: number, to: number, k: number, dt: number) => v + (to - v) * (1 - Math.exp(-k * dt));

const TEAL = 0x1f7a8c;
const ORANGE = 0xff8a2a;
const NAVY = 0x1b2a49;
const WHITE = 0xf6f3ea;
const WALL = 0x1f5e3a;

interface Save {
  day: string;
  paid: number;
  best: number;
}
const today = () => new Date().toISOString().slice(0, 10);
function loadSave(): Save {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || "{}") as Partial<Save>;
    const day = today();
    return { day, paid: s.day === day ? Math.max(0, Number(s.paid) || 0) : 0, best: Math.max(0, Number(s.best) || 0) };
  } catch {
    return { day: today(), paid: 0, best: 0 };
  }
}
function writeSave(s: Save) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
  } catch {
    /* private mode */
  }
}

// ---- The build ----------------------------------------------------------------------

export function buildBallpark(host: BallparkHost, opts: { lowDetail?: boolean } = {}): Ballpark {
  const low = !!opts.lowDetail;
  const group = new THREE.Group();
  group.name = "vibe-ballpark";
  group.position.set(CX, 0, CZ);
  const boxes: WorldBox[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const mat = <M extends THREE.Material>(m: M) => (mats.push(m), m);
  const geo = <G extends THREE.BufferGeometry>(g: G) => (geos.push(g), g);
  const tex = <T extends THREE.Texture>(t: T) => (texs.push(t), t);
  const rand = rng(1958);

  const collide = (x0: number, x1: number, z0: number, z1: number, base: number, top: number) => {
    boxes.push({ minX: CX + Math.min(x0, x1), maxX: CX + Math.max(x0, x1), minZ: CZ + Math.min(z0, z1), maxZ: CZ + Math.max(z0, z1), base, height: top });
  };

  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const paint = (g: THREE.BufferGeometry, c: number) => {
    const ng = g.index ? g.toNonIndexed() : g;
    if (ng !== g) g.dispose();
    for (const k of Object.keys(ng.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") ng.deleteAttribute(k);
    if (!ng.attributes.uv) ng.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(ng.attributes.position.count * 2), 2));
    if (!ng.attributes.normal) ng.computeVertexNormals();
    const col = new THREE.Color(c);
    const n = ng.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) arr.set([col.r, col.g, col.b], i * 3);
    ng.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    return ng;
  };
  const put = (m: THREE.Material, g: THREE.BufferGeometry, c: number) => {
    let list = buckets.get(m);
    if (!list) buckets.set(m, (list = []));
    list.push(paint(g, c));
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const box = (m: THREE.Material, c: number, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, hit = true) => {
    put(m, new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), c);
    if (hit) collide(x0, x1, z0, z1, y0, y1);
  };
  /** A box turned to `yaw` about its centre (no collision: the caller blocks it out). */
  const turned = (m: THREE.Material, c: number, x: number, z: number, w: number, d: number, y0: number, y1: number, yaw: number) => {
    put(m, new THREE.BoxGeometry(w, y1 - y0, d).rotateY(yaw).translate(x, (y0 + y1) / 2, z), c);
  };
  const rod = (m: THREE.Material, c: number, a: THREE.Vector3, b: THREE.Vector3, r: number, seg = 7) => {
    const d = b.clone().sub(a);
    const g = new THREE.CylinderGeometry(r, r, d.length(), seg);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    const mid = a.clone().add(b).multiplyScalar(0.5);
    put(m, g.translate(mid.x, mid.y, mid.z), c);
  };
  /** A point at bearing `phi` (spray sense) and distance `r` from the plate. */
  const fromPlate = (phi: number, r: number): [number, number] => {
    const [dx, dz] = sprayDir(phi);
    return [PLATE.x + dx * r, PLATE.z + dz * r];
  };

  // ---- Materials ----------------------------------------------------------------------
  const paintMat = mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }));
  const metalMat = mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.55 }));
  const glowMat = mat(new THREE.MeshBasicMaterial({ vertexColors: true }));
  const lampMat = mat(new THREE.MeshBasicMaterial({ vertexColors: true }));
  const cliffMat = mat(new THREE.MeshStandardMaterial({ color: 0x8f8a80, roughness: 0.95 }));

  // ---- The field: one painted disc on a stone seawall ---------------------------------
  const FW = low ? 1024 : 2048;
  const toPx = (v: number) => ((v / BALLPARK_R + 1) / 2) * FW;
  const m = FW / (2 * BALLPARK_R);
  const fieldTex = tex(
    canvasTex(FW, FW, (x) => {
      const r = rng(11);
      // Concourse concrete everywhere, then the grass inside the fence.
      x.fillStyle = "#b9b4a8";
      x.fillRect(0, 0, FW, FW);
      const px = (p: [number, number]) => [toPx(p[0]), toPx(p[1])] as const;
      const fan = (rad: (phi: number) => number) => {
        x.beginPath();
        x.moveTo(toPx(PLATE.x), toPx(PLATE.z));
        for (let a = -FOUL; a <= FOUL + 1e-6; a += 0.02) {
          const [qx, qz] = px(fromPlate(a, rad(a)));
          x.lineTo(qx, qz);
        }
        x.closePath();
      };
      // Warning track (dirt), then the grass inside it.
      x.fillStyle = "#b07a4f";
      fan((a) => fenceAt(a));
      x.fill();
      // Foul territory behind and beside the plate is grass too.
      x.fillStyle = "#3f8f3a";
      x.beginPath();
      x.arc(toPx(PLATE.x), toPx(PLATE.z), (STANDS.r0 - 0.5) * m, 0, Math.PI * 2);
      x.fill();
      fan((a) => fenceAt(a) - 4.5);
      x.fill();
      // Mowing stripes, in bands across the outfield.
      x.save();
      fan((a) => fenceAt(a) - 4.5);
      x.clip();
      for (let i = -12; i < 12; i++) {
        x.fillStyle = i % 2 ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)";
        x.save();
        x.translate(toPx(PLATE.x), toPx(PLATE.z));
        x.rotate(Math.PI / 4);
        x.fillRect(i * 6 * m, -140 * m, 6 * m, 280 * m);
        x.restore();
      }
      x.restore();
      // The infield dirt: everything inside an arc round the mound, between the lines.
      x.save();
      fan((ph) => fenceAt(ph));
      x.clip();
      x.fillStyle = "#c08a5a";
      x.beginPath();
      x.arc(toPx(MOUND.x), toPx(MOUND.z), 25 * m, 0, Math.PI * 2);
      x.fill();
      x.restore();
      // The grass square inside the base paths.
      const b = BASE_GAP;
      const corners: Array<[number, number]> = [fromPlate(0, 0), fromPlate(FOUL, b), fromPlate(0, b * Math.SQRT2), fromPlate(-FOUL, b)];
      const mid = fromPlate(0, (b * Math.SQRT2) / 2);
      x.fillStyle = "#3f8f3a";
      x.beginPath();
      corners.forEach(([cx, cz], i) => {
        const dx = mid[0] - cx;
        const dz = mid[1] - cz;
        const L = Math.hypot(dx, dz);
        const k = 2.2 / L;
        const qx = toPx(cx + dx * k);
        const qz = toPx(cz + dz * k);
        if (i === 0) x.moveTo(qx, qz);
        else x.lineTo(qx, qz);
      });
      x.closePath();
      x.fill();
      // Dirt round the plate and the mound.
      x.fillStyle = "#c08a5a";
      x.beginPath();
      x.arc(toPx(PLATE.x), toPx(PLATE.z), 4 * m, 0, Math.PI * 2);
      x.fill();
      x.beginPath();
      x.arc(toPx(MOUND.x), toPx(MOUND.z), 2.8 * m, 0, Math.PI * 2);
      x.fill();
      for (const [cx, cz] of corners.slice(1)) {
        x.beginPath();
        x.arc(toPx(cx), toPx(cz), 2.2 * m, 0, Math.PI * 2);
        x.fill();
      }
      // Chalk: the foul lines all the way to the poles, and the batter's boxes.
      x.strokeStyle = "#ffffff";
      x.lineWidth = Math.max(2, 0.12 * m);
      for (const s of [1, -1]) {
        const [qx, qz] = fromPlate(FOUL * s, fenceAt(FOUL * s));
        x.beginPath();
        x.moveTo(toPx(PLATE.x), toPx(PLATE.z));
        x.lineTo(toPx(qx), toPx(qz));
        x.stroke();
        x.strokeRect(toPx(PLATE.x + s * 0.55), toPx(PLATE.z - 0.9), s * 1.2 * m, 1.8 * m);
      }
      // Grain.
      for (let i = 0; i < FW * 8; i++) {
        x.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.05)";
        x.fillRect(r() * FW, r() * FW, 1.2, 1.2);
      }
    }),
  );
  const fieldMat = mat(new THREE.MeshStandardMaterial({ map: fieldTex, roughness: 0.92 }));
  {
    const g = new THREE.CircleGeometry(BALLPARK_R, low ? 56 : 112).rotateX(-Math.PI / 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) / BALLPARK_R + 1) / 2, 1 - (pos.getZ(i) / BALLPARK_R + 1) / 2);
    g.translate(0, GY, 0);
    const field = new THREE.Mesh(geo(g), fieldMat);
    field.receiveShadow = true;
    field.userData.alwaysDraw = true;
    group.add(field);
    const cg = new THREE.CylinderGeometry(BALLPARK_R, BALLPARK_R + 9, GY + 14, low ? 44 : 80, 2, true);
    cg.translate(0, (GY - 14) / 2, 0);
    group.add(new THREE.Mesh(geo(cg), cliffMat));
    // Collision: the disc in strips.
    for (let z = -BALLPARK_R; z < BALLPARK_R; z += 2) {
      const mid = z < 0 && z + 2 > 0 ? 0 : Math.min(Math.abs(z), Math.abs(z + 2));
      const hw = Math.sqrt(Math.max(0, BALLPARK_R * BALLPARK_R - mid * mid));
      if (hw > 0.5) collide(-hw, hw, z, z + 2, -3, GY);
    }
    // A rail round the rim, so nobody strolls off into the cove.
    const segs = low ? 48 : 72;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const mx = Math.cos((a0 + a1) / 2) * (BALLPARK_R - 0.4);
      const mz = Math.sin((a0 + a1) / 2) * (BALLPARK_R - 0.4);
      // Leave the causeway's mouth open.
      if (mz > BALLPARK_R - 6 && Math.abs(mx - CAUSE_X) < CAUSE_HALF + 1) continue;
      const len = 2 * Math.PI * BALLPARK_R / segs;
      turned(metalMat, 0x2b2f38, mx, mz, len, 0.1, GY + 0.95, GY + 1.05, -(a0 + a1) / 2 + Math.PI / 2);
      rod(metalMat, 0x2b2f38, V(mx, GY, mz), V(mx, GY + 1, mz), 0.04, 5);
      collide(mx - 0.6, mx + 0.6, mz - 0.6, mz + 0.6, GY, GY + 1.1);
    }
  }

  // ---- The causeway: a brick promenade with lamps ------------------------------------
  {
    const x0 = CAUSE_X - CAUSE_HALF;
    const x1 = CAUSE_X + CAUSE_HALF;
    const steps = 10;
    for (let i = 0; i < steps; i++) {
      const z0 = CAUSE_Z0 - i * 1;
      box(paintMat, 0x9a5b45, x0, x1, -1, 1.2 + ((GY - 1.2) * (i + 1)) / steps, z0 - 1, z0);
    }
    const zs = CAUSE_Z0 - steps;
    box(paintMat, 0xa6634a, x0, x1, GY - 0.4, GY, CAUSE_Z1, zs);
    for (let z = zs - 2; z > CAUSE_Z1; z -= 4) for (const x of [x0 + 0.3, x1 - 0.3]) rod(paintMat, 0x5a4a40, V(x, -2.5, z), V(x, GY - 0.3, z), 0.22);
    for (const x of [x0 + 0.15, x1 - 0.15]) {
      rod(metalMat, 0x2b2f38, V(x, GY + 1, zs), V(x, GY + 1, CAUSE_Z1), 0.05, 6);
      for (let z = zs; z >= CAUSE_Z1; z -= 2) rod(metalMat, 0x2b2f38, V(x, GY, z), V(x, GY + 1, z), 0.035, 5);
      for (let z = zs - 3; z > CAUSE_Z1; z -= 9) {
        rod(metalMat, 0x2b2f38, V(x, GY, z), V(x, GY + 4, z), 0.08, 8);
        put(lampMat, new THREE.SphereGeometry(0.3, 12, 8).translate(x, GY + 4.2, z), 0xfff1c4);
      }
      collide(x - 0.2, x + 0.2, CAUSE_Z1, zs, GY, GY + 1.1);
    }
  }

  // ---- The stands: tiers round the plate, a gap behind it for the gate ----------------
  const crowdSpots: Array<{ x: number; y: number; z: number; yaw: number }> = [];
  {
    const segs = low ? 10 : 16;
    for (const s of [1, -1]) {
      for (let i = 0; i < segs; i++) {
        const a0 = STANDS.from + ((STANDS.to - STANDS.from) * i) / segs;
        const a1 = STANDS.from + ((STANDS.to - STANDS.from) * (i + 1)) / segs;
        const am = (a0 + a1) / 2;
        for (let k = 0; k < STANDS.tiers; k++) {
          const r = STANDS.r0 + STANDS.depth * (k + 0.5);
          const [mx, mz] = fromPlate(am * s, r);
          const w = r * (a1 - a0) + 0.06;
          const yawFacing = Math.atan2(PLATE.x - mx, PLATE.z - mz);
          const top = GY + STANDS.rise * (k + 1);
          turned(paintMat, k % 2 ? TEAL : 0x247f92, mx, mz, w, STANDS.depth, GY, top, yawFacing);
          // A seat back on every tier.
          const [bx, bz] = fromPlate(am * s, r + STANDS.depth * 0.4);
          turned(paintMat, k === STANDS.tiers - 1 ? NAVY : 0x14576a, bx, bz, w, 0.12, top, top + 0.45, yawFacing);
          // Fans, here and there.
          const n = Math.max(1, Math.round(w / 1.1));
          for (let j = 0; j < n; j++) {
            if (rand() < (low ? 0.55 : 0.32)) continue;
            const a = a0 + ((a1 - a0) * (j + 0.5)) / n;
            const [fx, fz] = fromPlate(a * s, r - 0.15);
            crowdSpots.push({ x: fx, y: top, z: fz, yaw: Math.atan2(PLATE.x - fx, PLATE.z - fz) });
          }
        }
      }
      // Collision round each side of the stands: the front rail, the back
      // wall and the two ends. Short pieces, so the arc stays an arc.
      const outer = STANDS.r0 + STANDS.depth * STANDS.tiers;
      const top = GY + STANDS.rise * STANDS.tiers + 0.5;
      for (let a = STANDS.from; a <= STANDS.to + 1e-6; a += 0.04) {
        for (const r of [STANDS.r0 - 0.2, (STANDS.r0 + outer) / 2, outer - 0.3]) {
          const [qx, qz] = fromPlate(a * s, r);
          collide(qx - 0.55, qx + 0.55, qz - 0.55, qz + 0.55, GY, r === STANDS.r0 - 0.2 ? GY + 1.1 : top);
        }
      }
      for (const a of [STANDS.from, STANDS.to]) {
        for (let r = STANDS.r0; r <= outer; r += 1) {
          const [qx, qz] = fromPlate(a * s, r);
          collide(qx - 0.55, qx + 0.55, qz - 0.55, qz + 0.55, GY, top);
        }
      }
      // The front rail.
      for (let i = 0; i < segs; i++) {
        const a0 = STANDS.from + ((STANDS.to - STANDS.from) * i) / segs;
        const a1 = STANDS.from + ((STANDS.to - STANDS.from) * (i + 1)) / segs;
        const am = (a0 + a1) / 2;
        const [mx, mz] = fromPlate(am * s, STANDS.r0 - 0.1);
        turned(paintMat, NAVY, mx, mz, (STANDS.r0 - 0.1) * (a1 - a0) + 0.05, 0.25, GY, GY + 1.1, Math.atan2(PLATE.x - mx, PLATE.z - mz));
      }
    }
  }

  // ---- The fence, the poles, and the bleachers past left ------------------------------
  {
    const step = low ? 0.05 : 0.03;
    for (let a = -FOUL; a < FOUL - 1e-6; a += step) {
      const b = Math.min(FOUL, a + step);
      const am = (a + b) / 2;
      const r = fenceAt(am);
      const [mx, mz] = fromPlate(am, r + 0.2);
      const [ax, az] = fromPlate(a, fenceAt(a) + 0.2);
      const [bx, bz] = fromPlate(b, fenceAt(b) + 0.2);
      const len = Math.hypot(bx - ax, bz - az) + 0.05;
      const yaw = Math.atan2(PLATE.x - mx, PLATE.z - mz);
      const h = fenceHeightAt(am);
      turned(paintMat, WALL, mx, mz, len, 0.4, GY, GY + h, yaw);
      turned(paintMat, ORANGE, mx, mz, len, 0.44, GY + h - 0.12, GY + h, yaw);
      collide(mx - 0.7, mx + 0.7, mz - 0.7, mz + 0.7, GY, GY + h);
    }
    for (const s of [1, -1]) {
      const [px, pz] = fromPlate(FOUL * s, fenceAt(FOUL * s) + 0.3);
      rod(metalMat, 0xffd43b, V(px, GY, pz), V(px, GY + 14, pz), 0.16, 8);
      turned(metalMat, 0xffd43b, px, pz, 0.05, 1.2, GY + 6, GY + 13.5, Math.atan2(PLATE.x - px, PLATE.z - pz) + Math.PI / 2);
    }
    // The outfield bleachers: from the left-field line round to the cove.
    const segA = low ? 0.08 : 0.05;
    for (let a = -FOUL; a < COVE_FROM - 1e-6; a += segA) {
      const b = Math.min(COVE_FROM, a + segA);
      const am = (a + b) / 2;
      const f = fenceAt(am) + 0.6;
      const [rx, rz] = fromPlate(am, f);
      const islandR = Math.hypot(rx, rz);
      const room = BLEACH.back - islandR;
      const tiers = Math.max(1, Math.min(4, Math.floor(room / 1.4)));
      const depth = room / tiers;
      for (let k = 0; k < tiers; k++) {
        const r = f + depth * (k + 0.5);
        const [mx, mz] = fromPlate(am, r);
        const w = r * (b - a) + 0.06;
        const yaw = Math.atan2(PLATE.x - mx, PLATE.z - mz);
        const top = GY + fenceHeightAt(am) + ((BLEACH.h - fenceHeightAt(am)) * (k + 1)) / tiers;
        turned(paintMat, k % 2 ? ORANGE : 0xf07a1e, mx, mz, w, depth, GY, top, yaw);
        if (rand() < (low ? 0.4 : 0.6)) {
          const [fx, fz] = fromPlate(am + (rand() - 0.5) * (b - a) * 0.7, r);
          crowdSpots.push({ x: fx, y: top, z: fz, yaw });
        }
        collide(mx - 0.6, mx + 0.6, mz - 0.6, mz + 0.6, GY, top);
      }
    }
  }

  // ---- Light towers (emissive lamps, never PointLights) -------------------------------
  {
    const towers: Array<[number, number]> = [fromPlate(1.55, 33), fromPlate(-1.55, 33), fromPlate(0.75, 33), fromPlate(-0.75, 34)];
    for (const [tx, tz] of towers) {
      if (Math.hypot(tx, tz) > BALLPARK_R - 1.5) continue;
      rod(metalMat, 0x3a4250, V(tx, GY, tz), V(tx, GY + 24, tz), 0.35, 8);
      const yaw = Math.atan2(PLATE.x - tx, PLATE.z - tz);
      turned(metalMat, 0x2b2f38, tx, tz, 5.2, 0.5, GY + 23.5, GY + 27.2, yaw);
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 3; j++) {
          const off = (i - 1.5) * 1.15;
          const lx = tx + Math.cos(yaw) * off + Math.sin(yaw) * 0.3;
          const lz = tz - Math.sin(yaw) * off + Math.cos(yaw) * 0.3;
          put(lampMat, new THREE.SphereGeometry(0.42, 10, 8).translate(lx, GY + 24.1 + j * 1.15, lz), 0xfff6dc);
        }
      }
      collide(tx - 0.5, tx + 0.5, tz - 0.5, tz + 0.5, GY, GY + 24);
    }
  }

  // ---- The diamond's furniture ---------------------------------------------------------
  {
    // Home plate, the bases, the rubber and the mound.
    put(paintMat, new THREE.CylinderGeometry(0.3, 0.3, 0.04, 5).rotateY(Math.PI / 2 + Math.PI / 5).translate(PLATE.x, GY + 0.02, PLATE.z), WHITE);
    for (const s of [1, 0, -1]) {
      const [bx, bz] = s === 0 ? fromPlate(0, BASE_GAP * Math.SQRT2) : fromPlate(FOUL * s, BASE_GAP);
      put(paintMat, new THREE.BoxGeometry(0.42, 0.1, 0.42).rotateY(Math.PI / 4).translate(bx, GY + 0.05, bz), WHITE);
    }
    put(paintMat, new THREE.CylinderGeometry(2.7, 2.9, 0.25, 24).translate(MOUND.x, GY + 0.12, MOUND.z), 0xb88454);
    box(paintMat, WHITE, MOUND.x - 0.3, MOUND.x + 0.3, GY + 0.25, GY + 0.28, MOUND.z - 0.08, MOUND.z + 0.08, false);
    // The backstop: a dark net on posts across the front of the stands behind the plate.
    // Dugouts, one down each line: a sunken bench under a roof.
    for (const s of [1, -1]) {
      const [dx, dz] = fromPlate((FOUL + 0.42) * s, 15.6);
      const yaw = Math.atan2(PLATE.x - dx, PLATE.z - dz);
      turned(paintMat, 0x2a2f3a, dx, dz, 6, 1.6, GY, GY + 0.45, yaw);
      turned(paintMat, TEAL, dx, dz, 6.3, 1.8, GY + 1.55, GY + 1.7, yaw);
      const bx = dx + Math.sin(yaw) * -0.75;
      const bz = dz + Math.cos(yaw) * -0.75;
      turned(paintMat, 0x2a2f3a, bx, bz, 6, 0.2, GY, GY + 1.55, yaw);
      collide(dx - 1.2, dx + 1.2, dz - 1.2, dz + 1.2, GY, GY + 1.2);
    }
  }

  // ---- The gate, the sign, the scoreboard ----------------------------------------------
  const signTex = tex(
    canvasTex(1024, 256, (x) => {
      x.fillStyle = "#1b2a49";
      x.fillRect(0, 0, 1024, 256);
      x.strokeStyle = "#ff8a2a";
      x.lineWidth = 12;
      x.strokeRect(10, 10, 1004, 236);
      x.font = "900 120px 'Arial Black', Impact, sans-serif";
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.fillStyle = "#fff6e8";
      x.fillText("VIBE BALLPARK", 512, 118);
      x.font = "700 32px Arial, sans-serif";
      x.fillStyle = "#ffb15e";
      x.fillText("HOME RUN DERBY  ·  SPLASH HITS INTO VIBE COVE", 512, 214);
    }),
  );
  const signMat = mat(new THREE.MeshBasicMaterial({ map: signTex }));
  {
    // The gate arch at the island's south rim, over the causeway's mouth.
    const gz = BALLPARK_R - 3;
    for (const s of [1, -1]) {
      const x = CAUSE_X + s * (CAUSE_HALF + 1.2);
      box(paintMat, 0xa6634a, x - 0.7, x + 0.7, GY, GY + 7.5, gz - 0.7, gz + 0.7);
    }
    box(paintMat, NAVY, CAUSE_X - CAUSE_HALF - 2, CAUSE_X + CAUSE_HALF + 2, GY + 7.5, GY + 9.9, gz - 0.4, gz + 0.4, false);
    const sg = new THREE.PlaneGeometry(11, 2.75).translate(CAUSE_X, GY + 8.7, gz + 0.42);
    const sign = new THREE.Mesh(geo(sg), signMat);
    group.add(sign);
    const sb = new THREE.Mesh(geo(new THREE.PlaneGeometry(11, 2.75).rotateY(Math.PI).translate(CAUSE_X, GY + 8.7, gz - 0.42)), signMat);
    group.add(sb);
  }
  // The scoreboard: one canvas repainted on events.
  const boardCanvas = document.createElement("canvas");
  boardCanvas.width = 1024;
  boardCanvas.height = 512;
  const boardTex = tex(new THREE.CanvasTexture(boardCanvas));
  boardTex.colorSpace = THREE.SRGBColorSpace;
  const boardMat = mat(new THREE.MeshBasicMaterial({ map: boardTex }));
  {
    const y0 = GY + BOARD.y0;
    for (const s of [1, -1]) rod(metalMat, 0x3a4250, V(BOARD.x + s * BOARD.w * 0.35, GY, BOARD.z - 0.4), V(BOARD.x + s * BOARD.w * 0.35, y0 + 0.2, BOARD.z - 0.4), 0.3, 8);
    box(paintMat, NAVY, BOARD.x - BOARD.w / 2 - 0.4, BOARD.x + BOARD.w / 2 + 0.4, y0 - 0.4, y0 + BOARD.h + 0.4, BOARD.z - 0.9, BOARD.z - 0.1, false);
    const face = new THREE.Mesh(geo(new THREE.PlaneGeometry(BOARD.w, BOARD.h).translate(BOARD.x, y0 + BOARD.h / 2, BOARD.z)), boardMat);
    face.userData.alwaysDraw = true;
    group.add(face);
  }
  // A sandwich board by the plate, so you know where to stand.
  const derbyTex = tex(
    canvasTex(512, 384, (x) => {
      x.fillStyle = "#fff6e8";
      x.fillRect(0, 0, 512, 384);
      x.fillStyle = "#1b2a49";
      x.fillRect(0, 0, 512, 96);
      x.font = "900 54px 'Arial Black', Impact, sans-serif";
      x.textAlign = "center";
      x.fillStyle = "#ffb15e";
      x.fillText("HOME RUN", 256, 66);
      x.fillStyle = "#1b2a49";
      x.font = "900 86px 'Arial Black', Impact, sans-serif";
      x.fillText("DERBY", 256, 190);
      x.font = "700 30px Arial, sans-serif";
      x.fillText("Step in the box, press E", 256, 256);
      x.fillText(`Beat ${CHAMP_NAME}'s ${CHAMP} homers`, 256, 300);
      x.fillText("for the Golden Bat", 256, 340);
    }),
  );
  const derbyMat = mat(new THREE.MeshBasicMaterial({ map: derbyTex }));
  {
    const sx = PLATE.x - 5.5;
    const sz = PLATE.z + 3.5;
    const g = new THREE.PlaneGeometry(1.6, 1.2).rotateY(Math.PI / 6).translate(sx, GY + 1.1, sz);
    group.add(new THREE.Mesh(geo(g), derbyMat));
    rod(paintMat, NAVY, V(sx, GY, sz), V(sx, GY + 0.5, sz), 0.04, 5);
  }

  // ---- A giant glove past left, and kayaks out in the cove ------------------------------
  {
    const [gx, gz] = fromPlate(-0.62, 96);
    const gy = GY + 9.5;
    const leather = 0x8a4b22;
    put(paintMat, new THREE.SphereGeometry(2.4, 16, 12).scale(1, 1.15, 0.55).translate(gx, gy, gz), leather);
    for (let i = 0; i < 4; i++) {
      const a = -0.55 + i * 0.36;
      rod(paintMat, leather, V(gx + Math.sin(a) * 1.4, gy + Math.cos(a) * 1.8, gz), V(gx + Math.sin(a) * 2.6, gy + Math.cos(a) * 3.8, gz + 0.3), 0.55, 8);
    }
    rod(paintMat, leather, V(gx - 1.8, gy - 0.6, gz), V(gx - 3.4, gy + 1.2, gz + 0.4), 0.6, 8);
    put(paintMat, new THREE.SphereGeometry(1.2, 14, 10).translate(gx + 0.2, gy + 0.6, gz + 1.1), WHITE);
    rod(metalMat, 0x3a4250, V(gx, GY, gz), V(gx, gy - 2.2, gz), 0.35, 8);
  }
  const kayaks: THREE.Mesh[] = [];
  {
    const colors = [0xffd43b, 0xff3b5c, 0x2fa7ff];
    for (let i = 0; i < 3; i++) {
      const g = new THREE.SphereGeometry(1, 12, 6).scale(0.42, 0.22, 1.6);
      const k = new THREE.Mesh(geo(g), mat(new THREE.MeshStandardMaterial({ color: colors[i], roughness: 0.5 })));
      const head = new THREE.Mesh(geo(new THREE.SphereGeometry(0.22, 10, 8).translate(0, 0.55, 0)), mat(new THREE.MeshStandardMaterial({ color: 0xf2c09a })));
      const body = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.2, 0.26, 0.55, 8).translate(0, 0.3, 0)), mat(new THREE.MeshStandardMaterial({ color: 0x1b2a49 })));
      k.add(head, body);
      const a = 0.28 + i * 0.16;
      const [kx, kz] = fromPlate(a, 112 + i * 7);
      k.position.set(kx, 0.2, kz);
      k.rotation.y = a + i;
      kayaks.push(k);
      group.add(k);
    }
  }

  // ---- Robo-Ace, the pitching machine --------------------------------------------------
  const robo = new THREE.Group();
  robo.position.set(MOUND.x, GY + 0.25, MOUND.z);
  // Faces the plate (south, +z).
  const roboArm = new THREE.Group();
  {
    const shell = mat(new THREE.MeshStandardMaterial({ color: 0xe9edf2, roughness: 0.35, metalness: 0.4 }));
    const trim = mat(new THREE.MeshStandardMaterial({ color: ORANGE, roughness: 0.45 }));
    const visor = mat(new THREE.MeshBasicMaterial({ color: 0x5ff0ff }));
    const leg = geo(new THREE.CylinderGeometry(0.14, 0.18, 0.9, 8));
    for (const s of [1, -1]) {
      const l = new THREE.Mesh(leg, shell);
      l.position.set(s * 0.22, 0.45, 0);
      robo.add(l);
    }
    const body = new THREE.Mesh(geo(new THREE.CapsuleGeometry(0.42, 0.6, 6, 12)), shell);
    body.position.y = 1.45;
    robo.add(body);
    const belt = new THREE.Mesh(geo(new THREE.TorusGeometry(0.43, 0.06, 6, 16).rotateX(Math.PI / 2)), trim);
    belt.position.y = 1.2;
    robo.add(belt);
    const head = new THREE.Mesh(geo(new THREE.SphereGeometry(0.32, 16, 12)), shell);
    head.position.y = 2.25;
    robo.add(head);
    const eye = new THREE.Mesh(geo(new THREE.BoxGeometry(0.42, 0.1, 0.06)), visor);
    eye.position.set(0, 2.28, 0.29);
    robo.add(eye);
    const cap = new THREE.Mesh(geo(new THREE.SphereGeometry(0.33, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2)), trim);
    cap.position.y = 2.3;
    robo.add(cap);
    const brim = new THREE.Mesh(geo(new THREE.BoxGeometry(0.4, 0.04, 0.3)), trim);
    brim.position.set(0, 2.33, 0.36);
    robo.add(brim);
    // The throwing arm (its right), pivoting at the shoulder.
    roboArm.position.set(-0.52, 1.8, 0);
    const arm = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.09, 0.09, 0.8, 8).translate(0, -0.4, 0)), shell);
    roboArm.add(arm);
    const hand = new THREE.Mesh(geo(new THREE.SphereGeometry(0.14, 10, 8).translate(0, -0.85, 0)), trim);
    roboArm.add(hand);
    robo.add(roboArm);
    const other = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.09, 0.09, 0.8, 8).translate(0, -0.4, 0)), shell);
    other.position.set(0.52, 1.8, 0);
    other.rotation.z = 0.25;
    robo.add(other);
  }
  group.add(robo);
  collide(MOUND.x - 0.6, MOUND.x + 0.6, MOUND.z - 0.6, MOUND.z + 0.6, GY, GY + 2.6);

  // ---- The crowd: two instanced meshes ------------------------------------------------
  const nFans = crowdSpots.length;
  const fanBody = new THREE.InstancedMesh(geo(new THREE.BoxGeometry(0.44, 0.62, 0.3).translate(0, 0.31, 0)), mat(new THREE.MeshStandardMaterial({ roughness: 0.8 })), nFans);
  const fanHead = new THREE.InstancedMesh(geo(new THREE.SphereGeometry(0.15, 8, 6).translate(0, 0.78, 0)), mat(new THREE.MeshStandardMaterial({ roughness: 0.7 })), nFans);
  {
    const shirts = [0xff8a2a, 0x1f7a8c, 0xf6f3ea, 0x1b2a49, 0xffd43b, 0xe2463c, 0x6bc06b];
    const skins = [0xf2c09a, 0xd9a07a, 0xa86f4c, 0x6e4630, 0xf7d8bf];
    const c = new THREE.Color();
    for (let i = 0; i < nFans; i++) {
      fanBody.setColorAt(i, c.setHex(shirts[Math.floor(rand() * shirts.length)]));
      fanHead.setColorAt(i, c.setHex(skins[Math.floor(rand() * skins.length)]));
    }
  }
  const fanPhase = crowdSpots.map(() => rand() * Math.PI * 2);
  const dummy = new THREE.Object3D();
  const placeFans = (jump: number, t: number) => {
    for (let i = 0; i < nFans; i++) {
      const f = crowdSpots[i];
      const hop = jump > 0 ? Math.max(0, Math.sin(t * 9 + fanPhase[i])) * 0.35 * jump : 0;
      dummy.position.set(f.x, f.y + hop, f.z);
      dummy.rotation.set(0, f.yaw, 0);
      dummy.updateMatrix();
      fanBody.setMatrixAt(i, dummy.matrix);
      fanHead.setMatrixAt(i, dummy.matrix);
    }
    fanBody.instanceMatrix.needsUpdate = true;
    fanHead.instanceMatrix.needsUpdate = true;
  };
  placeFans(0, 0);
  for (const im of [fanBody, fanHead]) {
    im.computeBoundingSphere();
    im.frustumCulled = false;
    group.add(im);
  }

  // ---- Merge the static build ----------------------------------------------------------
  for (const [mt, list] of buckets) {
    const merged = mergeGeometries(list, false);
    for (const g of list) g.dispose();
    if (!merged) continue;
    const mesh = new THREE.Mesh(geo(merged), mt);
    mesh.castShadow = mt !== lampMat && mt !== glowMat;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // ---- The ball, its trail, the splash -------------------------------------------------
  const ball = new THREE.Mesh(geo(new THREE.SphereGeometry(0.15, 14, 10)), mat(new THREE.MeshBasicMaterial({ color: 0xffffff })));
  ball.visible = false;
  ball.userData.alwaysDraw = true;
  group.add(ball);
  const TRAIL = 28;
  const trailPos = new Float32Array(TRAIL * 3);
  const trailGeo = geo(new THREE.BufferGeometry());
  trailGeo.setAttribute("position", new THREE.BufferAttribute(trailPos, 3));
  const trail = new THREE.Line(trailGeo, mat(new THREE.LineBasicMaterial({ color: 0xffe8a8, transparent: true, opacity: 0.75 })));
  trail.frustumCulled = false;
  trail.visible = false;
  group.add(trail);
  let trailN = 0;
  const pushTrail = (x: number, y: number, z: number) => {
    trailPos.copyWithin(3, 0, (TRAIL - 1) * 3);
    trailPos[0] = x;
    trailPos[1] = y;
    trailPos[2] = z;
    trailN = Math.min(TRAIL, trailN + 1);
    trailGeo.setDrawRange(0, trailN);
    (trailGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  };
  const DROPS = 40;
  const dropPos = new Float32Array(DROPS * 3);
  const dropVel = new Float32Array(DROPS * 3);
  const dropGeo = geo(new THREE.BufferGeometry());
  dropGeo.setAttribute("position", new THREE.BufferAttribute(dropPos, 3));
  const dot = softDot();
  if (dot) texs.push(dot);
  const drops = new THREE.Points(dropGeo, mat(new THREE.PointsMaterial({ color: 0xe8fbff, size: 0.55, map: dot ?? undefined, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
  drops.frustumCulled = false;
  drops.visible = false;
  group.add(drops);
  const ringMat = mat(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
  const ring = new THREE.Mesh(geo(new THREE.RingGeometry(0.7, 1, 32).rotateX(-Math.PI / 2)), ringMat);
  ring.visible = false;
  group.add(ring);
  let splashT = -1;
  const splashAt = (x: number, z: number) => {
    splashT = 0;
    ring.position.set(x, 0.25, z);
    ring.visible = true;
    drops.visible = true;
    for (let i = 0; i < DROPS; i++) {
      const a = rand() * Math.PI * 2;
      const s = 1 + rand() * 3;
      dropPos.set([x, 0.3, z], i * 3);
      dropVel.set([Math.cos(a) * s, 5 + rand() * 6, Math.sin(a) * s], i * 3);
    }
  };

  // ---- The bat (held in front of the batter, swung by hand) ---------------------------
  const bat = new THREE.Group();
  {
    const wood = mat(new THREE.MeshStandardMaterial({ color: 0xd9a86c, roughness: 0.55 }));
    const g = new THREE.CylinderGeometry(0.035, 0.022, 0.86, 10);
    g.translate(0, 0.43, 0);
    const barrel = new THREE.Mesh(geo(g), wood);
    const knob = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 8)), wood);
    bat.add(barrel, knob);
    // CylinderGeometry tapers the wrong way for a bat: fatten the far end.
    barrel.scale.set(1.6, 1, 1.6);
    barrel.rotation.x = Math.PI;
    barrel.position.y = 0.86;
  }
  bat.visible = false;
  group.add(bat);

  // ---- Audio --------------------------------------------------------------------------
  const audio = createBallparkAudio();

  // ---- The game -----------------------------------------------------------------------
  const save = loadSave();
  type Phase = "ready" | "windup" | "pitch" | "flight" | "result";
  let mode: "walk" | "bat" | "done" = "walk";
  let phase: Phase = "ready";
  let phaseT = 0;
  let clock = 0;
  let wallAtUpdate = 0;
  let seed = 1;
  let pitchN = 0;
  let pitch: Pitch = pitchFor(1, 0);
  let swungAt: number | null = null;
  let hit: Hit | null = null;
  let outcome: Outcome | null = null;
  let homers = 0;
  let outs = 0;
  const log: Array<{ verdict: Verdict; feet: number }> = [];
  let last: BallparkUi["last"] = null;
  let bannerAt = 0;
  let paid = 0;
  let capped = false;
  let swingT = -1;
  let cheer = 0;
  let near = false;
  let night = false;
  // Camera: where it looks, eased.
  const look = new THREE.Vector3();
  const eye = new THREE.Vector3();
  let camInit = false;

  const stanceAt = { x: PLATE.x + 0.95, z: PLATE.z + 0.15 };
  const STANCE_YAW = -Math.PI / 2;

  const paintBoard = () => {
    const x = boardCanvas.getContext("2d");
    if (!x) return;
    x.fillStyle = "#0d1526";
    x.fillRect(0, 0, 1024, 512);
    x.strokeStyle = "#ff8a2a";
    x.lineWidth = 10;
    x.strokeRect(8, 8, 1008, 496);
    x.textAlign = "center";
    x.textBaseline = "middle";
    const big = last && (last.verdict === "homer" || last.verdict === "splash") && clock - bannerAt < 4;
    if (big && last) {
      x.fillStyle = last.verdict === "splash" ? "#5ff0ff" : "#ffd43b";
      x.font = "900 120px 'Arial Black', Impact, sans-serif";
      x.fillText(last.verdict === "splash" ? "SPLASH HIT!" : "HOME RUN!", 512, 190);
      x.fillStyle = "#fff6e8";
      x.font = "900 96px 'Arial Black', Impact, sans-serif";
      x.fillText(`${last.feet} FT`, 512, 340);
      x.font = "700 40px Arial, sans-serif";
      x.fillText(`HR ${homers}   OUTS ${outs}/${OUTS}`, 512, 450);
    } else {
      x.fillStyle = "#ffb15e";
      x.font = "900 64px 'Arial Black', Impact, sans-serif";
      x.fillText("HOME RUN DERBY", 512, 80);
      x.font = "900 150px 'Arial Black', Impact, sans-serif";
      x.fillStyle = "#fff6e8";
      x.fillText(String(homers), 300, 250);
      x.fillText(`${outs}`, 724, 250);
      x.font = "700 40px Arial, sans-serif";
      x.fillStyle = "#9fb3d1";
      x.fillText("HOME RUNS", 300, 350);
      x.fillText(`OUTS (OF ${OUTS})`, 724, 350);
      x.fillStyle = "#ffd43b";
      x.fillText(`RECORD: ${CHAMP_NAME} ${CHAMP}   ·   YOUR BEST: ${save.best}`, 512, 440);
    }
    boardTex.needsUpdate = true;
  };
  paintBoard();
  let boardDirty = false;

  const nextPitch = () => {
    pitchN++;
    pitch = pitchFor(seed, pitchN);
    phase = "windup";
    phaseT = 0;
    swungAt = null;
    hit = null;
    outcome = null;
    trailN = 0;
    trail.visible = false;
    ball.visible = false;
  };
  const startRound = () => {
    mode = "bat";
    seed = Math.floor(Math.random() * 1e6);
    pitchN = -1;
    homers = 0;
    outs = 0;
    log.length = 0;
    last = null;
    paid = 0;
    capped = false;
    phase = "ready";
    phaseT = BETWEEN * 0.4;
    boardDirty = true;
  };
  const finishRound = () => {
    mode = "done";
    ball.visible = false;
    trail.visible = false;
    const fresh = loadSave();
    save.paid = fresh.paid;
    save.day = fresh.day;
    if (homers > save.best) save.best = homers;
    const want = roundPay(log);
    const room = Math.max(0, PAY.dayCap - save.paid);
    paid = Math.min(want, room);
    capped = want > room;
    save.paid += paid;
    writeSave(save);
    boardDirty = true;
    const r = rank(homers);
    if (homers > CHAMP) {
      audio.organ(true);
      cheer = 4;
    }
    if (paid > 0) host.earn(paid, `Home Run Derby: ${homers} homer${homers === 1 ? "" : "s"}, ${r}`);
  };

  /** Resolve a swing at clock time `at`. */
  const doSwing = (at: number): Outcome | null => {
    if (mode !== "bat" || swungAt !== null) return null;
    if (phase !== "windup" && phase !== "pitch") return null;
    swungAt = at;
    swingT = 0;
    audio.whoosh();
    // Pitch clock: seconds since release (negative during the windup).
    const tRelease = phase === "windup" ? at - (clock - phaseT) - WINDUP : at - (clock - phaseT);
    const err = tRelease + SWING_LAG - pitch.flight;
    hit = contact(err, [Math.random(), Math.random()]);
    if (!hit) return null;
    outcome = judge(hit);
    return outcome;
  };

  const resolve = (v: Verdict | "whiff" | "take", feet: number) => {
    last = { verdict: v, feet };
    bannerAt = clock;
    if (v === "homer" || v === "splash") {
      homers++;
      log.push({ verdict: v, feet });
      cheer = v === "splash" ? 3.2 : 2.6;
      audio.cheer(true);
      audio.organ(false);
    } else if (v !== "take") {
      outs++;
      log.push({ verdict: v === "whiff" ? "out" : v, feet });
      if (v === "out") audio.cheer(false);
    }
    boardDirty = true;
    phase = "result";
    phaseT = 0;
  };

  const step = (dt: number) => {
    clock += dt;
    if (swingT >= 0) {
      swingT += dt / 0.3;
      if (swingT > 1.6) swingT = -1;
    }
    if (cheer > 0) {
      cheer = Math.max(0, cheer - dt);
      placeFans(Math.min(1, cheer), clock);
      if (cheer === 0) placeFans(0, 0);
    }
    if (splashT >= 0) {
      splashT += dt;
      const s = 1 + splashT * 9;
      ring.scale.set(s, 1, s);
      ringMat.opacity = Math.max(0, 0.8 - splashT * 0.6);
      for (let i = 0; i < DROPS; i++) {
        dropVel[i * 3 + 1] -= 14 * dt;
        dropPos[i * 3] += dropVel[i * 3] * dt;
        dropPos[i * 3 + 1] = Math.max(0, dropPos[i * 3 + 1] + dropVel[i * 3 + 1] * dt);
        dropPos[i * 3 + 2] += dropVel[i * 3 + 2] * dt;
      }
      (dropGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      if (splashT > 1.6) {
        splashT = -1;
        ring.visible = false;
        drops.visible = false;
      }
    }
    // Robo-Ace's arm: down at rest, back and over in the windup, through on release.
    let armA = 0.15;
    if (mode === "bat" && phase === "windup") {
      const u = phaseT / WINDUP;
      armA = u < 0.7 ? 0.15 + (u / 0.7) * 2.6 : 2.75 - ((u - 0.7) / 0.3) * 0.4;
    } else if (mode === "bat" && phase === "pitch") {
      armA = Math.max(-1.2, 2.35 - phaseT * 14);
    }
    roboArm.rotation.x = -armA;
    if (mode !== "bat") return;
    phaseT += dt;
    if (phase === "ready") {
      if (phaseT >= BETWEEN) {
        if (outs >= OUTS) finishRound();
        else nextPitch();
      }
    } else if (phase === "windup") {
      if (phaseT >= WINDUP) {
        phase = "pitch";
        phaseT -= WINDUP;
        ball.visible = true;
      }
    } else if (phase === "pitch") {
      const t = phaseT;
      if (hit && outcome && swungAt !== null) {
        // Contact happens when the bat reaches the zone.
        const tContact = swungAt + SWING_LAG - (clock - phaseT);
        if (t >= tContact) {
          phase = "flight";
          phaseT = t - tContact;
          trail.visible = true;
          trailN = 0;
          audio.crack(hit.q);
        }
      }
      if (phase === "pitch") {
        const [px, py, pz] = pitchAt(pitch, t);
        ball.position.set(px, GY + py, pz);
        if (t > pitch.flight + 0.35) {
          ball.visible = false;
          resolve(swungAt !== null ? "whiff" : "take", 0);
        }
      }
    }
    if (phase === "flight" && hit && outcome) {
      const t = phaseT;
      let [bx, by, bz] = flightAt(hit, Math.min(t, outcome.t));
      // A homer to the left side drops into the bleachers.
      const endT = outcome.t;
      if (outcome.verdict === "splash" && t >= endT) {
        splashAt(outcome.land[0], outcome.land[1]);
        audio.splash();
      }
      if (t >= endT) {
        resolve(outcome.verdict, outcome.feet);
        [bx, by, bz] = flightAt(hit, endT);
      }
      ball.position.set(bx, GY + Math.max(outcome.verdict === "splash" ? -GY : 0, by), bz);
      pushTrail(ball.position.x, ball.position.y, ball.position.z);
    }
    if (phase === "result") {
      const hold = last && (last.verdict === "homer" || last.verdict === "splash") ? 2.0 : 1.1;
      if (phaseT > hold * 0.5 && ball.visible && outcome?.verdict !== "out") ball.visible = false;
      if (phaseT >= hold) {
        phase = "ready";
        phaseT = 0;
        ball.visible = false;
        trail.visible = false;
      }
    }
  };

  const bannerAge = () => (last ? clock - bannerAt : 99);

  const self: Ballpark = {
    group,
    boxes,
    entrance: new THREE.Vector3(CX + CAUSE_X, 1, CZ + CAUSE_Z0 + 4),
    spawn: new THREE.Vector3(CX + CAUSE_X, GY + 0.3, CZ + BALLPARK_R - 8),
    spawnYaw: 0,
    snowMaterials: [paintMat],
    contains(p) {
      return nearBallpark(p.x - CX, p.z - CZ) && p.y > -5 && p.y < 80;
    },
    act(p) {
      if (mode !== "walk") {
        self.leave();
        return true;
      }
      if (!atPlate(p.x - CX, p.z - CZ)) return false;
      audio.wake();
      startRound();
      return true;
    },
    batting: () => mode !== "walk",
    stance() {
      if (mode === "walk") return null;
      return { x: CX + stanceAt.x, y: GY + 0.02, z: CZ + stanceAt.z, yaw: STANCE_YAW };
    },
    swingPhase() {
      if (swingT < 0) return 0;
      return Math.min(1, swingT);
    },
    swing() {
      if (mode !== "bat") return;
      const late = Math.max(0, Math.min(0.05, (performance.now() - wallAtUpdate) / 1000));
      doSwing(clock + late);
    },
    again() {
      if (mode === "done") startRound();
    },
    leave() {
      if (mode === "walk") return null;
      mode = "walk";
      ball.visible = false;
      trail.visible = false;
      bat.visible = false;
      camInit = false;
      boardDirty = true;
      return new THREE.Vector3(CX + PLATE.x - 3, GY + 0.3, CZ + PLATE.z + 5);
    },
    cameraShot(aspect) {
      if (mode === "walk") return null;
      // Behind and above the plate, looking out at the mound; follows a hit.
      const wantEye = new THREE.Vector3(PLATE.x - 0.6, GY + 2.9, PLATE.z + 7.2);
      const wantLook = new THREE.Vector3(MOUND.x, GY + 1.3, MOUND.z);
      let fov = aspect < 0.8 ? 66 : 50;
      if (phase === "flight" || (phase === "result" && ball.visible)) {
        wantLook.copy(ball.position);
        wantLook.y = Math.max(GY + 1, wantLook.y);
        wantEye.y += 3;
        wantEye.z += 3;
        fov += 6;
      }
      if (!camInit) {
        eye.copy(wantEye);
        look.copy(wantLook);
        camInit = true;
      }
      return {
        eye: new THREE.Vector3(CX + eye.x, eye.y, CZ + eye.z),
        look: new THREE.Vector3(CX + look.x, look.y, CZ + look.z),
        fov,
      };
    },
    ui() {
      return {
        near: mode === "walk" && near,
        mode,
        homers,
        outs,
        last,
        bannerAge: bannerAge(),
        best: save.best,
        champ: CHAMP,
        champName: CHAMP_NAME,
        paid,
        capped,
        rank: rank(homers),
        windup: mode === "bat" && phase === "windup",
      };
    },
    update(dt, player, o) {
      wallAtUpdate = performance.now();
      night = o.night;
      const lx = player.x - CX;
      const lz = player.z - CZ;
      const inside = nearBallpark(lx, lz);
      near = inside && atPlate(lx, lz);
      audio.setMuted(o.muted);
      audio.setLevel(inside ? (mode === "walk" ? 0.35 : 0.8) : 0);
      // The tower lamps burn brighter after dark.
      (lampMat as THREE.MeshBasicMaterial).color.setScalar(night ? 1.25 : 0.9);
      const d = Math.min(0.05, Math.max(0, dt));
      step(d);
      // Camera easing (local coordinates).
      if (mode !== "walk") {
        const wantEye = new THREE.Vector3(PLATE.x - 0.6, GY + 2.9, PLATE.z + 7.2);
        const wantLook = new THREE.Vector3(MOUND.x, GY + 1.3, MOUND.z);
        if (phase === "flight" || (phase === "result" && ball.visible)) {
          wantLook.copy(ball.position);
          wantLook.y = Math.max(GY + 1, wantLook.y);
          wantEye.set(PLATE.x - 0.6, GY + 5.5, PLATE.z + 10);
        }
        eye.x = ease(eye.x, wantEye.x, 3, dt);
        eye.y = ease(eye.y, wantEye.y, 3, dt);
        eye.z = ease(eye.z, wantEye.z, 3, dt);
        look.x = ease(look.x, wantLook.x, 6, dt);
        look.y = ease(look.y, wantLook.y, 6, dt);
        look.z = ease(look.z, wantLook.z, 6, dt);
      }
      // The bat, in the batter's hands: loaded over the back shoulder, swept
      // through the zone over the plate, wrapped round on the follow-through.
      bat.visible = mode !== "walk";
      if (bat.visible) {
        const u = self.swingPhase();
        const sweep = u * Math.PI * 1.15;
        // Direction in the xz plane: from the catcher's side (+z) through
        // the plate (-x) round toward the mound (-z).
        const dx = -Math.sin(sweep);
        const dz = Math.cos(sweep);
        const lift = u <= 0 ? 1.05 : u < 0.55 ? 1.05 * (1 - u / 0.55) : ((u - 0.55) / 0.45) * 0.7;
        const hx = stanceAt.x - 0.25 - 0.25 * Math.sin(sweep);
        const hz = stanceAt.z + 0.1 - 0.15 * u;
        const hy = GY + 1.15 + (u <= 0 ? 0.25 : 0.1 - 0.1 * Math.sin(Math.min(1, u) * Math.PI));
        bat.position.set(hx, hy, hz);
        const dir = new THREE.Vector3(dx * Math.cos(lift), Math.sin(lift), dz * Math.cos(lift)).normalize();
        bat.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      }
      // The kayakers bob in the cove.
      for (let i = 0; i < kayaks.length; i++) {
        const k = kayaks[i];
        k.position.y = 0.15 + Math.sin(clock * 1.3 + i * 2) * 0.12;
        k.rotation.z = Math.sin(clock * 1.1 + i) * 0.08;
      }
      if (boardDirty || (last && bannerAge() > 4 && bannerAge() < 4 + d + 1e-6)) {
        boardDirty = false;
        paintBoard();
      }
    },
    settle(sec) {
      const n = Math.ceil(sec / (1 / 60));
      for (let i = 0; i < n; i++) step(1 / 60);
    },
    swingAt(err) {
      if (mode !== "bat") return null;
      if (phase !== "windup" && phase !== "pitch") return null;
      // Put the press exactly where it would give this error.
      const releaseClock = phase === "windup" ? clock - phaseT + WINDUP : clock - phaseT;
      const at = releaseClock + pitch.flight + err - SWING_LAG;
      // The swing must be "now or later"; step the clock up to it.
      if (at > clock) step(at - clock);
      return doSwing(at);
    },
    debug() {
      return { mode, phase, phaseT, homers, outs, last, pitch, outcome, save: { ...save }, fans: nFans, boxes: boxes.length };
    },
    dispose() {
      audio.dispose();
      group.removeFromParent();
      for (const g of geos) g.dispose();
      for (const mt of mats) mt.dispose();
      for (const t of texs) t.dispose();
      fanBody.dispose();
      fanHead.dispose();
    },
  };
  return self;
}
