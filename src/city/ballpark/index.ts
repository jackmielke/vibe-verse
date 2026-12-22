/**
 * The Vibe Ballpark: a little bayside ballpark on its own island off Vibe
 * City's north shore, and a Home Run Derby you can step into.
 *
 * Walk the causeway, through the gate behind home plate, into the batter's
 * box, and press E. Robo-Ace, the pitching machine on the mound, winds up and
 * throws heaters, changeups, sliders and curves. Put the contact ring where
 * the ball will cross (mouse, WASD or arrows, a drag on a phone), hold Space,
 * the mouse or the Swing button to load up, and let go to swing: a full load
 * hits it further but shrinks the ring and the timing window. Take balls,
 * swing at strikes (a strike taken is an out). Five outs. A homer to left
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
  FIELD_Y,
  LIFT,
  SKY_LIFT,
  skyLiftAt,
  skyLiftPoints,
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
  LOAD_TIME,
  PITCH_NAMES,
  REACH,
  STANDS,
  SWING_LAG,
  UPPER,
  WINDUP,
  ZONE,
  ZONE_MID,
  atPlate,
  contact,
  inZone,
  standsOuter,
  sweetFor,
  upperOuter,
  fenceAt,
  fenceHeightAt,
  flightEnd,
  flightPos,
  fly,
  bearingOf,
  FLY_DT,
  type Flight,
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
import { CROUCH, SIT, STAND, batPose, makeFigures, pitchPose, readyPose, runPose, type Pose } from "./figures";
import { FIELD_SPOTS, GAME_EVERY, GAME_PITCH_FLIGHT, PITCH_CYCLE, TEAMS, baseAt, gameAt, gameFor, gameSlot, liveGame, nextGameIn, type GameNow, type PA } from "./game";

const [CX, CZ] = BALLPARK_AT;

export interface BallparkHost {
  /** Pay coins into the city jar (one toast, at the end of a round). */
  earn(n: number, why: string): void;
}

export interface BallparkUi {
  /** Close enough to the plate to step in. */
  near: boolean;
  /** Standing on a Sky Lift pad: which way it would take you. */
  lift: "up" | "down" | null;
  /** Riding the Sky Lift. */
  riding: boolean;
  mode: "walk" | "bat" | "done";
  homers: number;
  outs: number;
  /** The last swing's result, for the banner. */
  last: { verdict: Verdict | "whiff" | "take" | "looking"; feet: number } | null;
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
  /** Holding the swing: how loaded it is, 0..1. */
  loading: boolean;
  power: number;
  /** The pitch in the air (or just thrown), by name, once Robo-Ace lets it go. */
  pitch: string | null;
  /** On the island at all (the HUD shows the game score there). */
  inside: boolean;
  /** By the front rail of the stands: E sits you down. */
  seat: boolean;
  /** Sitting in the stands. */
  seated: boolean;
  /** The team game on now (or just finished), for the HUD; null between games. */
  game: { away: string; home: string; awayCss: string; homeCss: string; score: [number, number]; inning: number; half: 0 | 1; outs: number; stage: string; play: string | null } | null;
  /** Minutes to the next game's first pitch. */
  nextGame: number;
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
  /** E down. Steps into the box, loads a swing, goes again, or sits you down / stands you up. True when it did something. */
  act(p: THREE.Vector3): boolean;
  batting(): boolean;
  /** Riding the Sky Lift (City holds you on it). */
  lifting(): boolean;
  /** Where the Sky Lift has you this frame, and which way you face. */
  liftPose(): { x: number; y: number; z: number; yaw: number } | null;
  /** Dev: start a Sky Lift ride without standing on the pad. */
  ride(dir: "up" | "down"): void;
  /** Where you stand and which way you face while batting. */
  stance(): { x: number; y: number; z: number; yaw: number } | null;
  /** Sitting in the stands: where (world) and facing which way. Null when not. */
  seated(): { x: number; y: number; z: number; yaw: number } | null;
  /** Take the nearest empty seat (when by the stands). True if it did. */
  sit(p: THREE.Vector3): boolean;
  /** Get up from your seat. Returns where to stand. */
  standUp(): THREE.Vector3 | null;
  /** Dev: shift the game clock so a game is on (seconds into it), or back (null). */
  gameAt(sec: number | null): void;
  /** 0 loaded, 1 follow-through: drives the `rest-bat` pose. */
  swingPhase(): number;
  /** E up: lets a loaded swing go. */
  actUp(): void;
  /** A tap: a swing with no load. */
  swing(): void;
  /** Start loading the swing (Space, mouse or the button going down). */
  press(): void;
  /** Let go: swing with whatever load has built up. */
  release(): void;
  /** Aim the contact ring at a point on screen (NDC, -1..1, y up). */
  aimAtNdc(nx: number, ny: number): void;
  /** Move the ring by a drag, in CSS pixels (y down). */
  aimBy(dx: number, dy: number): void;
  /** Move the ring by a stick or keys (-1..1 each, y up) for dt seconds. */
  nudge(x: number, y: number, dt: number): void;
  /** Dev: put the ring at plate coordinates (x across, y above the field). */
  setAim(x: number, y: number): void;
  /** Another round, after one ends. */
  again(): void;
  /** Out of the box (or off the lift). Returns where to stand. */
  leave(): THREE.Vector3 | null;
  cameraShot(aspect: number): { eye: THREE.Vector3; look: THREE.Vector3; fov: number } | null;
  ui(): BallparkUi;
  update(dt: number, player: THREE.Vector3, o: { night: boolean; muted: boolean }): void;
  /** Dev: step the game without drawing, in small slices. */
  settle(sec: number): void;
  /**
   * Dev: swing with this timing error (seconds, negative is early) on the
   * pitch in flight, the ring `aim` metres off where it crosses, at `power`.
   */
  swingAt(err: number, aim?: [number, number], power?: number): Outcome | null;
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

const PLAY_NAMES: Record<string, string> = {
  strikeout: "Strike three!",
  walk: "Ball four, take your base",
  groundout: "Grounder, out at first",
  flyout: "Fly ball, caught",
  single: "Base hit!",
  double: "Double into the gap!",
  triple: "Triple!",
  homer: "HOME RUN!",
};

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
  group.position.set(CX, LIFT, CZ);
  const boxes: WorldBox[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const mat = <M extends THREE.Material>(m: M) => (mats.push(m), m);
  const geo = <G extends THREE.BufferGeometry>(g: G) => (geos.push(g), g);
  const tex = <T extends THREE.Texture>(t: T) => (texs.push(t), t);
  const rand = rng(1958);

  const collide = (x0: number, x1: number, z0: number, z1: number, base: number, top: number) => {
    boxes.push({ minX: CX + Math.min(x0, x1), maxX: CX + Math.max(x0, x1), minZ: CZ + Math.min(z0, z1), maxZ: CZ + Math.max(z0, z1), base: base + LIFT, height: top + LIFT });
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
  const FWN = low ? 1024 : 2048;
  const toPx = (v: number) => ((v / BALLPARK_R + 1) / 2) * FWN;
  const m = FWN / (2 * BALLPARK_R);
  const fieldTex = tex(
    canvasTex(FWN, FWN, (x) => {
      const r = rng(11);
      // Concourse concrete everywhere, then the grass inside the fence.
      x.fillStyle = "#b9b4a8";
      x.fillRect(0, 0, FWN, FWN);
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
      for (let i = 0; i < FWN * 8; i++) {
        x.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.05)";
        x.fillRect(r() * FWN, r() * FWN, 1.2, 1.2);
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
    // The island floats: a stone rim, then a rough cone of rock and earth
    // tapering to a point far below, like the other sky islands.
    const rim = new THREE.CylinderGeometry(BALLPARK_R, BALLPARK_R - 1.5, 3.2, low ? 44 : 80, 1, true);
    rim.translate(0, GY - 1.6, 0);
    group.add(new THREE.Mesh(geo(rim), cliffMat));
    const DEPTH = 46;
    const cone = new THREE.CylinderGeometry(BALLPARK_R - 1.5, 3, DEPTH, low ? 36 : 64, low ? 6 : 10, false);
    {
      const cp = cone.attributes.position as THREE.BufferAttribute;
      const rr = rng(77);
      const jit = new Map<string, number>();
      for (let i = 0; i < cp.count; i++) {
        const x = cp.getX(i);
        const y = cp.getY(i);
        const z = cp.getZ(i);
        if (y > DEPTH / 2 - 0.01) continue; // keep the top edge flush with the rim
        const key = `${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`;
        let j = jit.get(key);
        if (j === undefined) jit.set(key, (j = 0.82 + rr() * 0.32));
        cp.setXYZ(i, x * j, y, z * j);
      }
      cone.computeVertexNormals();
    }
    cone.translate(0, GY - 3.2 - DEPTH / 2, 0);
    const earthMat = mat(new THREE.MeshStandardMaterial({ color: 0x7a5636, roughness: 1, flatShading: true }));
    const under = new THREE.Mesh(geo(cone), earthMat);
    under.userData.alwaysDraw = true;
    group.add(under);
    // Collision: the disc in strips.
    for (let z = -BALLPARK_R; z < BALLPARK_R; z += 2) {
      const mid = z < 0 && z + 2 > 0 ? 0 : Math.min(Math.abs(z), Math.abs(z + 2));
      const hw = Math.sqrt(Math.max(0, BALLPARK_R * BALLPARK_R - mid * mid));
      if (hw > 0.5) collide(-hw, hw, z, z + 2, GY - 1.5, GY);
    }
    // A rail round the rim, so nobody strolls off into the cove.
    const segs = low ? 48 : 72;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const mx = Math.cos((a0 + a1) / 2) * (BALLPARK_R - 0.4);
      const mz = Math.sin((a0 + a1) / 2) * (BALLPARK_R - 0.4);
      // Leave the gate's mouth open for the Sky Lift.
      if (mz > BALLPARK_R - 6 && Math.abs(mx - CAUSE_X) < CAUSE_HALF + 1) continue;
      const len = 2 * Math.PI * BALLPARK_R / segs;
      turned(metalMat, 0x2b2f38, mx, mz, len, 0.1, GY + 0.95, GY + 1.05, -(a0 + a1) / 2 + Math.PI / 2);
      rod(metalMat, 0x2b2f38, V(mx, GY, mz), V(mx, GY + 1, mz), 0.04, 5);
      collide(mx - 0.6, mx + 0.6, mz - 0.6, mz + 0.6, GY, GY + 1.1);
    }
  }

  // ---- The Sky Lift: a beam from Vibe Hill's summit up to the gate ------------------
  // Pads glow; the path is a soft tube of light. Everything here is in the
  // island's frame, so the hill pad is written relative to the island.
  const liftPts = skyLiftPoints();
  const toLocal = (p: [number, number, number]) => V(p[0] - CX, p[1] - LIFT, p[2] - CZ);
  const liftBeamMat = mat(
    new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
  );
  {
    const curve = new THREE.CubicBezierCurve3(...(liftPts.map(toLocal) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3]));
    const beam = new THREE.Mesh(geo(new THREE.TubeGeometry(curve, low ? 48 : 96, 0.9, 10, false)), liftBeamMat);
    beam.frustumCulled = false;
    beam.renderOrder = 5;
    group.add(beam);
    const core = new THREE.Mesh(geo(new THREE.TubeGeometry(curve, low ? 48 : 96, 0.22, 6, false)), mat(new THREE.MeshBasicMaterial({ color: 0xe8fbff, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending })));
    core.frustumCulled = false;
    group.add(core);
    // The hill pad: a stone disc with a glowing ring, and a sign post.
    const g = toLocal([SKY_LIFT.ground.x, SKY_LIFT.ground.y, SKY_LIFT.ground.z]);
    put(paintMat, new THREE.CylinderGeometry(SKY_LIFT.padR + 0.6, SKY_LIFT.padR + 0.9, 0.3, 28).translate(g.x, g.y + 0.15, g.z), 0xd9d4c7);
    put(glowMat, new THREE.TorusGeometry(SKY_LIFT.padR, 0.12, 6, 40).rotateX(Math.PI / 2).translate(g.x, g.y + 0.34, g.z), 0x9fe8ff);
    put(glowMat, new THREE.CircleGeometry(1.2, 20).rotateX(-Math.PI / 2).translate(g.x, g.y + 0.32, g.z), 0xffd43b);
    rod(metalMat, 0x2b2f38, V(g.x + SKY_LIFT.padR + 1.4, g.y, g.z), V(g.x + SKY_LIFT.padR + 1.4, g.y + 3.6, g.z), 0.08, 6);
    // The dock at the gate.
    const t = SKY_LIFT.top;
    put(glowMat, new THREE.TorusGeometry(SKY_LIFT.padR, 0.12, 6, 40).rotateX(Math.PI / 2).translate(t.x, GY + 0.06, t.z), 0x9fe8ff);
    put(glowMat, new THREE.CircleGeometry(1.2, 20).rotateX(-Math.PI / 2).translate(t.x, GY + 0.04, t.z), 0xffd43b);
  }
  // A sign on the hill: "SKY LIFT TO THE VIBE BALLPARK".
  {
    const g = toLocal([SKY_LIFT.ground.x, SKY_LIFT.ground.y, SKY_LIFT.ground.z]);
    const signTex = tex(
      canvasTex(512, 192, (x) => {
        x.fillStyle = "#0d1526";
        x.fillRect(0, 0, 512, 192);
        x.strokeStyle = "#9fe8ff";
        x.lineWidth = 8;
        x.strokeRect(6, 6, 500, 180);
        x.textAlign = "center";
        x.fillStyle = "#9fe8ff";
        x.font = "900 54px 'Arial Black', Impact, sans-serif";
        x.fillText("SKY LIFT", 256, 78);
        x.fillStyle = "#ffd43b";
        x.font = "800 34px Arial, sans-serif";
        x.fillText("to the Vibe Ballpark ⚾", 256, 140);
      }),
    );
    const sign = new THREE.Mesh(geo(new THREE.PlaneGeometry(2.8, 1.05)), mat(new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide })));
    sign.position.set(g.x + SKY_LIFT.padR + 1.4, g.y + 3.9, g.z);
    sign.rotation.y = Math.PI / 2;
    group.add(sign);
  }

  // ---- The stands: tiers round the plate, a gap behind it for the gate ----------------
  const crowdSpots: Array<{ x: number; y: number; z: number; yaw: number }> = [];
  const seatSpots: Array<{ x: number; y: number; z: number; yaw: number }> = [];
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
            const a = a0 + ((a1 - a0) * (j + 0.5)) / n;
            const [fx, fz] = fromPlate(a * s, r - 0.15);
            const spot = { x: fx, y: top, z: fz, yaw: Math.atan2(PLATE.x - fx, PLATE.z - fz) };
            if (rand() < (low ? 0.55 : 0.32)) {
              // An empty seat: somewhere for you to sit.
              if (k >= 1 && k <= 5) seatSpots.push(spot);
              continue;
            }
            crowdSpots.push(spot);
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

  // ---- The upper deck, its concourse, and the canopy roof ------------------------------
  {
    const segs = low ? 10 : 18;
    const outer = upperOuter();
    const deckY = GY + UPPER.y0;
    const deckTop = deckY + UPPER.rise * UPPER.tiers;
    const facing = (x: number, z: number) => Math.atan2(PLATE.x - x, PLATE.z - z);
    const LIME = 0xe8e0cc;
    for (const s of [1, -1]) {
      for (let i = 0; i < segs; i++) {
        const a0 = UPPER.from + ((UPPER.to - UPPER.from) * i) / segs;
        const a1 = UPPER.from + ((UPPER.to - UPPER.from) * (i + 1)) / segs;
        const am = (a0 + a1) / 2;
        // The concourse slab, and the LED ribbon board on its face.
        {
          const r = (UPPER.r0 + outer) / 2;
          const [mx, mz] = fromPlate(am * s, r);
          turned(paintMat, 0xcfc8b8, mx, mz, outer * (a1 - a0) + 0.1, outer - UPPER.r0 + 0.4, deckY - 0.8, deckY, facing(mx, mz));
          const [fx, fz] = fromPlate(am * s, UPPER.r0 - 0.25);
          turned(glowMat, i % 3 === 1 ? 0xffd43b : i % 2 ? 0x2bc4d9 : 0xff8a2a, fx, fz, UPPER.r0 * (a1 - a0) + 0.04, 0.12, deckY - 0.75, deckY - 0.05, facing(fx, fz));
        }
        // The seats.
        for (let k = 0; k < UPPER.tiers; k++) {
          const r = UPPER.r0 + UPPER.depth * (k + 0.5);
          const [mx, mz] = fromPlate(am * s, r);
          const w = r * (a1 - a0) + 0.06;
          const top = deckY + UPPER.rise * (k + 1);
          turned(paintMat, k % 2 ? NAVY : 0x22335a, mx, mz, w, UPPER.depth, deckY, top, facing(mx, mz));
          const [bx, bz] = fromPlate(am * s, r + UPPER.depth * 0.4);
          turned(paintMat, 0x1f7a8c, bx, bz, w, 0.12, top, top + 0.45, facing(bx, bz));
          const n = Math.max(1, Math.round(w / 1.2));
          for (let j = 0; j < n; j++) {
            if (rand() < (low ? 0.65 : 0.42)) continue;
            const a = a0 + ((a1 - a0) * (j + 0.5)) / n;
            const [qx, qz] = fromPlate(a * s, r - 0.2);
            crowdSpots.push({ x: qx, y: top, z: qz, yaw: facing(qx, qz) });
          }
        }
        // The front rail of the deck.
        {
          const [mx, mz] = fromPlate(am * s, UPPER.r0 + 0.05);
          turned(metalMat, 0x2b2f38, mx, mz, UPPER.r0 * (a1 - a0) + 0.05, 0.08, deckY, deckY + 1.0, facing(mx, mz));
        }
        // The limestone facade at the back, with a pilaster per bay.
        {
          const [mx, mz] = fromPlate(am * s, outer + 0.35);
          turned(paintMat, LIME, mx, mz, (outer + 0.35) * (a1 - a0) + 0.08, 0.7, GY, deckTop + 1.4, facing(mx, mz));
          const [px, pz] = fromPlate(a0 * s, outer + 0.7);
          turned(paintMat, 0xcdbf9f, px, pz, 0.9, 0.5, GY, deckTop + 1.9, facing(px, pz));
          // Concourse arches, dark, in the facade's face (seen from outside).
          const [ox, oz] = fromPlate(am * s, outer + 0.72);
          turned(paintMat, 0x2a2f3a, ox, oz, (outer + 0.7) * (a1 - a0) * 0.55, 0.06, GY + 0.4, GY + 4.6, facing(ox, oz));
        }
        // Columns from the lower bowl's back up to the slab.
        if (i % 2 === 0) {
          const [cx, cz] = fromPlate(a0 * s, standsOuter() + 0.5);
          rod(metalMat, 0x5a6270, V(cx, GY, cz), V(cx, deckY - 0.8, cz), 0.28, 8);
          collide(cx - 0.35, cx + 0.35, cz - 0.35, cz + 0.35, GY, deckY - 0.8);
        }
        // The canopy: a white roof on struts, a light strip on its lip.
        {
          const r = (UPPER.roofIn + UPPER.roofOut) / 2;
          const [mx, mz] = fromPlate(am * s, r);
          turned(paintMat, 0xf3f5f7, mx, mz, UPPER.roofOut * (a1 - a0) + 0.1, UPPER.roofOut - UPPER.roofIn, GY + UPPER.roof, GY + UPPER.roof + 0.45, facing(mx, mz));
          const [lx, lz] = fromPlate(am * s, UPPER.roofIn + 0.05);
          turned(glowMat, 0xfff1c4, lx, lz, UPPER.roofIn * (a1 - a0) + 0.04, 0.14, GY + UPPER.roof - 0.18, GY + UPPER.roof + 0.05, facing(lx, lz));
          if (i % 2 === 0) {
            const [sx, sz] = fromPlate(a0 * s, outer - 0.1);
            rod(metalMat, 0xd5d9de, V(sx, deckTop, sz), V(sx, GY + UPPER.roof, sz), 0.2, 6);
            // A strut out to the lip.
            const [tx, tz] = fromPlate(a0 * s, UPPER.roofIn + 1);
            rod(metalMat, 0xd5d9de, V(sx, deckTop + 1.6, sz), V(tx, GY + UPPER.roof, tz), 0.12, 6);
          }
          // Flags along the back of the roof.
          if (i % 2 === 1 && !low) {
            const [gx, gz] = fromPlate(am * s, UPPER.roofOut - 0.6);
            rod(metalMat, 0xe8e8e8, V(gx, GY + UPPER.roof + 0.45, gz), V(gx, GY + UPPER.roof + 4.6, gz), 0.06, 5);
            const fy = facing(gx, gz) + Math.PI / 2;
            turned(paintMat, [ORANGE, 0x1f7a8c, 0xffd43b, 0xf6f3ea][i % 4], gx + Math.cos(fy) * 0.7 * s, gz - Math.sin(fy) * 0.7 * s, 1.4, 0.04, GY + UPPER.roof + 3.6, GY + UPPER.roof + 4.5, fy);
          }
          // Light banks on the roof, every few bays (emissive, no real lights).
          if (i % 3 === 1) {
            const [bx, bz] = fromPlate(am * s, UPPER.roofIn + 2.2);
            const yaw = facing(bx, bz);
            turned(metalMat, 0x2b2f38, bx, bz, 4.4, 0.4, GY + UPPER.roof + 0.45, GY + UPPER.roof + 3.4, yaw);
            for (let q = 0; q < 4; q++) {
              for (let j = 0; j < 2; j++) {
                const off = (q - 1.5) * 1.0;
                const lx2 = bx + Math.cos(yaw) * off + Math.sin(yaw) * 0.28;
                const lz2 = bz - Math.sin(yaw) * off + Math.cos(yaw) * 0.28;
                put(lampMat, new THREE.SphereGeometry(0.36, 10, 8).translate(lx2, GY + UPPER.roof + 1.4 + j * 1.1, lz2), 0xfff6dc);
              }
            }
          }
        }
      }
      // Collision: the facade, and the deck as a shelf (free underneath).
      for (let a = UPPER.from; a <= UPPER.to + 1e-6; a += 0.035) {
        const [fx, fz] = fromPlate(a * s, outer + 0.35);
        collide(fx - 0.5, fx + 0.5, fz - 0.5, fz + 0.5, GY, deckTop + 1.4);
        for (const r of [UPPER.r0 + 0.6, (UPPER.r0 + outer) / 2, outer - 0.8]) {
          const [qx, qz] = fromPlate(a * s, r);
          collide(qx - 0.55, qx + 0.55, qz - 0.55, qz + 0.55, deckY - 0.8, r < UPPER.r0 + 1 ? deckY + 1.0 : deckTop);
        }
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
    // The two down the lines; the rest of the light is on the canopy roof.
    const towers: Array<[number, number]> = [fromPlate(0.86, 40), fromPlate(-0.86, 40)];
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
      k.position.set(kx, 0.2 - LIFT, kz);
      k.rotation.y = a + i;
      kayaks.push(k);
      group.add(k);
    }
  }

  // ---- Robo-Ace, the pitching robot ---------------------------------------------------
  // Jointed (hips, waist, shoulders, an elbow) so he can really pitch: set,
  // leg kick, stride, the arm down and back and over the top, follow-through.
  // The pose is `pitchPose` from figures.ts, the same one the team games'
  // pitchers throw with. Faces the plate (south, +z).
  const robo = new THREE.Group();
  robo.position.set(MOUND.x, GY + 0.25, MOUND.z);
  const roboRoot = new THREE.Group();
  robo.add(roboRoot);
  const roboTorso = new THREE.Group();
  roboTorso.position.y = 0.9;
  roboRoot.add(roboTorso);
  const roboLegs: THREE.Group[] = [];
  const roboArms: THREE.Group[] = [];
  const roboFore: THREE.Group[] = [];
  const roboHand = new THREE.Object3D();
  {
    const shell = mat(new THREE.MeshStandardMaterial({ color: 0xe9edf2, roughness: 0.35, metalness: 0.4 }));
    const trim = mat(new THREE.MeshStandardMaterial({ color: ORANGE, roughness: 0.45 }));
    const visor = mat(new THREE.MeshBasicMaterial({ color: 0x5ff0ff }));
    const legG = geo(new THREE.CylinderGeometry(0.15, 0.12, 0.9, 8).translate(0, -0.45, 0));
    const footG = geo(new THREE.BoxGeometry(0.22, 0.1, 0.36).translate(0, -0.88, 0.06));
    for (const sd of [1, -1]) {
      const hip = new THREE.Group();
      hip.position.set(sd * 0.22, 0.9, 0);
      hip.add(new THREE.Mesh(legG, shell), new THREE.Mesh(footG, trim));
      roboRoot.add(hip);
      roboLegs.push(hip);
    }
    const body = new THREE.Mesh(geo(new THREE.CapsuleGeometry(0.42, 0.6, 6, 12)), shell);
    body.position.y = 0.55;
    roboTorso.add(body);
    const belt = new THREE.Mesh(geo(new THREE.TorusGeometry(0.43, 0.06, 6, 16).rotateX(Math.PI / 2)), trim);
    belt.position.y = 0.3;
    roboTorso.add(belt);
    const head = new THREE.Mesh(geo(new THREE.SphereGeometry(0.32, 16, 12)), shell);
    head.position.y = 1.35;
    roboTorso.add(head);
    const eye = new THREE.Mesh(geo(new THREE.BoxGeometry(0.42, 0.1, 0.06)), visor);
    eye.position.set(0, 1.38, 0.29);
    roboTorso.add(eye);
    const cap = new THREE.Mesh(geo(new THREE.SphereGeometry(0.33, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2)), trim);
    cap.position.y = 1.4;
    roboTorso.add(cap);
    const brim = new THREE.Mesh(geo(new THREE.BoxGeometry(0.4, 0.04, 0.3)), trim);
    brim.position.set(0, 1.43, 0.36);
    roboTorso.add(brim);
    // Arms from the shoulders: upper arm, an elbow, forearm, hand (the right
    // one holds the ball until release; the left wears a mitt).
    const upperG = geo(new THREE.CylinderGeometry(0.1, 0.09, 0.45, 8).translate(0, -0.225, 0));
    const foreG = geo(new THREE.CylinderGeometry(0.085, 0.08, 0.42, 8).translate(0, -0.21, 0));
    const handG = geo(new THREE.SphereGeometry(0.13, 10, 8).translate(0, -0.5, 0));
    const mittG = geo(new THREE.SphereGeometry(0.17, 10, 8).scale(1, 1.1, 0.6).translate(0, -0.52, 0));
    for (const sd of [1, -1]) {
      const sh = new THREE.Group();
      sh.position.set(sd * 0.52, 0.92, 0);
      sh.add(new THREE.Mesh(upperG, shell));
      const el = new THREE.Group();
      el.position.y = -0.45;
      el.add(new THREE.Mesh(foreG, shell));
      el.add(new THREE.Mesh(sd > 0 ? mittG : handG, sd > 0 ? mat(new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.8 })) : trim));
      sh.add(el);
      roboTorso.add(sh);
      roboArms.push(sh);
      roboFore.push(el);
      if (sd < 0) {
        roboHand.position.y = -0.55;
        el.add(roboHand);
      }
    }
  }
  group.add(robo);
  collide(MOUND.x - 0.6, MOUND.x + 0.6, MOUND.z - 0.6, MOUND.z + 0.6, GY, GY + 2.6);
  /** Pose Robo-Ace (u as `pitchPose`: windup 0..1, release at 1, follow-through after). */
  const poseRobo = (u: number) => {
    const p = pitchPose(u);
    roboRoot.position.set(0, p.bob, p.stride * 0.5);
    roboLegs[0].rotation.x = -p.legL;
    roboLegs[1].rotation.x = -p.legR;
    roboTorso.rotation.set(p.lean, p.twist, 0, "YXZ");
    const arms: Array<[number, number, number]> = [
      [p.armL, p.rollL, 1],
      [p.armR, p.rollR, -1],
    ];
    for (let i = 0; i < 2; i++) {
      const [ang, roll, sd] = arms[i];
      roboArms[i].rotation.set(-ang, 0, sd * roll, "XYZ");
      // The throwing elbow folds while the ball is cocked behind and snaps straight through release.
      const fold = i === 1 ? Math.max(0, 1 - Math.abs(u - 0.82) / 0.22) : 0;
      roboFore[i].rotation.x = -(0.3 + 1.25 * fold);
    }
  };
  poseRobo(0);
  const handLocal = (out: THREE.Vector3) => {
    robo.updateWorldMatrix(true, true);
    roboHand.getWorldPosition(out);
    return group.worldToLocal(out);
  };

  // ---- Ballplayers for the team games (five instanced meshes for all of them) ----------
  // 0..8 the fielding side (0 pitcher, 1 catcher, 2 1B, 3 2B, 4 SS, 5 3B, 6 LF, 7 CF, 8 RF),
  // 9 the batter, 10..12 runners.
  const NFIG = 13;
  const figs = makeFigures(NFIG);
  for (const m of figs.meshes) group.add(m);
  const gameBat = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.04, 0.022, 0.86, 8).translate(0, 0.43, 0)), mat(new THREE.MeshStandardMaterial({ color: 0xd9a86c, roughness: 0.55 })));
  gameBat.visible = false;
  group.add(gameBat);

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
    ring.position.set(x, 0.25 - LIFT, z);
    ring.visible = true;
    drops.visible = true;
    for (let i = 0; i < DROPS; i++) {
      const a = rand() * Math.PI * 2;
      const s = 1 + rand() * 3;
      dropPos.set([x, 0.3 - LIFT, z], i * 3);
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

  // ---- The strike zone and the contact ring (drawn over everything) ------------------
  const overlay = <M extends THREE.Material>(m: M): M => {
    m.depthTest = false;
    m.depthWrite = false;
    m.transparent = true;
    return m;
  };
  const zoneMat = mat(overlay(new THREE.LineBasicMaterial({ color: 0xffffff, opacity: 0.5 })));
  const zone = new THREE.LineLoop(
    geo(
      new THREE.BufferGeometry().setFromPoints([
        V(PLATE.x - ZONE.x, GY + ZONE.y0, PLATE.z),
        V(PLATE.x + ZONE.x, GY + ZONE.y0, PLATE.z),
        V(PLATE.x + ZONE.x, GY + ZONE.y1, PLATE.z),
        V(PLATE.x - ZONE.x, GY + ZONE.y1, PLATE.z),
      ]),
    ),
    zoneMat,
  );
  zone.renderOrder = 20;
  zone.frustumCulled = false;
  zone.visible = false;
  group.add(zone);
  const aimG = new THREE.Group();
  const ringFill = mat(overlay(new THREE.MeshBasicMaterial({ color: 0xff8a2a, opacity: 0.9, side: THREE.DoubleSide })));
  const reachMat = mat(overlay(new THREE.MeshBasicMaterial({ color: 0xffffff, opacity: 0.28, side: THREE.DoubleSide })));
  const coreMat = mat(overlay(new THREE.MeshBasicMaterial({ color: 0xfff1c4, opacity: 0.85, side: THREE.DoubleSide })));
  const sweetRing = new THREE.Mesh(geo(new THREE.RingGeometry(0.8, 1, 40)), ringFill);
  const reachRing = new THREE.Mesh(geo(new THREE.RingGeometry(0.94, 1, 40)), reachMat);
  const core = new THREE.Mesh(geo(new THREE.CircleGeometry(0.025, 14)), coreMat);
  for (const m of [sweetRing, reachRing, core]) {
    m.renderOrder = 21;
    m.frustumCulled = false;
    aimG.add(m);
  }
  aimG.visible = false;
  group.add(aimG);

  // ---- Fireworks over centre field on every homer --------------------------------------
  const FW_N = low ? 96 : 192;
  const fwPos = new Float32Array(FW_N * 3);
  const fwVel = new Float32Array(FW_N * 3);
  const fwCol = new Float32Array(FW_N * 3);
  const fwGeo = geo(new THREE.BufferGeometry());
  fwGeo.setAttribute("position", new THREE.BufferAttribute(fwPos, 3));
  fwGeo.setAttribute("color", new THREE.BufferAttribute(fwCol, 3));
  const fwMat = mat(new THREE.PointsMaterial({ size: 1.6, vertexColors: true, map: dot ?? undefined, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  const fireworks = new THREE.Points(fwGeo, fwMat);
  fireworks.frustumCulled = false;
  fireworks.visible = false;
  group.add(fireworks);
  let fwT = -1;
  const FW_COLORS = [0xffd43b, 0xff8a2a, 0x5ff0ff, 0xff5fa2, 0xffffff, 0x7dff7a];
  const launchFireworks = (big: boolean) => {
    fwT = 0;
    fireworks.visible = true;
    const bursts = big ? 4 : 3;
    const c = new THREE.Color();
    for (let i = 0; i < FW_N; i++) {
      const b = i % bursts;
      const bx = (b - (bursts - 1) / 2) * 16 + (rand() - 0.5) * 3;
      const by = GY + 34 + (b % 2) * 7;
      const bz = -60 - (b % 2) * 8;
      fwPos.set([bx, by, bz], i * 3);
      const u = rand() * 2 - 1;
      const th = rand() * Math.PI * 2;
      const sp = 7 + rand() * 5;
      const k = Math.sqrt(1 - u * u);
      fwVel.set([k * Math.cos(th) * sp, u * sp + 2, k * Math.sin(th) * sp], i * 3);
      c.setHex(FW_COLORS[(b + Math.floor(clock * 7)) % FW_COLORS.length]);
      fwCol.set([c.r, c.g, c.b], i * 3);
    }
    (fwGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  };

  // ---- Audio --------------------------------------------------------------------------
  const audio = createBallparkAudio();

  // ---- The game -----------------------------------------------------------------------
  const save = loadSave();
  // The team game on now (null between games), and the scoreboard's last subject.
  let gameNow: GameNow | null = null;
  let boardKey = "";
  /** Dev: pretend the clock says this many seconds more (to stand in a game on demand). */
  let gameShift = 0;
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
  let releasedAt = -99;
  const releasePos = new THREE.Vector3(MOUND.x, GY + 1.9, MOUND.z);
  // Seconds into the batted ball's flight while it carries on after the verdict, and whether it has splashed.
  let flightT = -1;
  let splashed = false;
  // The Sky Lift: direction, and progress 0 (hill) .. 1 (gate).
  let liftDir: "up" | "down" | null = null;
  let liftU = 0;
  let liftPad: "up" | "down" | null = null;
  const padAt = (p: THREE.Vector3): "up" | "down" | null => {
    const g = SKY_LIFT.ground;
    if (Math.hypot(p.x - g.x, p.z - g.z) < SKY_LIFT.padR + 0.6 && Math.abs(p.y - g.y) < 3) return "up";
    const t = SKY_LIFT.top;
    if (Math.hypot(p.x - (CX + t.x), p.z - (CZ + t.z)) < SKY_LIFT.padR + 0.6 && Math.abs(p.y - FIELD_Y) < 3) return "down";
    return null;
  };
  const startLift = (dir: "up" | "down") => {
    liftDir = dir;
    liftU = dir === "up" ? 0 : 1;
    audio.wake();
    audio.whoosh();
  };
  // The contact ring, in plate coordinates (x across, y above the field).
  let aimX = 0;
  let aimY = ZONE_MID;
  // Holding the swing: the clock time it went down, and the load of the last swing.
  let loadAt: number | null = null;
  let swingPower = 0;
  const clampAim = () => {
    aimX = Math.max(-0.95, Math.min(0.95, aimX));
    aimY = Math.max(0.05, Math.min(1.9, aimY));
  };
  const loadNow = () => (loadAt === null ? 0 : Math.min(1, Math.max(0, clock - loadAt) / LOAD_TIME));
  // The last camera, so a point on screen can be turned into a point at the plate.
  let lastFov = 50;
  let lastAspect = 16 / 9;
  const aimCam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 500);
  let near = false;
  let insideNow = false;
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
    if (mode === "walk" && gameNow) {
      // The team game: a line score.
      const g = gameNow;
      x.fillStyle = "#ffb15e";
      x.font = "900 46px 'Arial Black', Impact, sans-serif";
      const status = g.stage === "final" ? "FINAL" : g.stage === "pregame" ? "PLAY BALL SOON" : `${g.half === 0 ? "TOP" : "BOTTOM"} ${g.inning}   ·   ${Math.min(3, g.outs)} OUT${g.outs === 1 ? "" : "S"}`;
      x.fillText(status, 512, 70);
      for (let i = 0; i < 2; i++) {
        const t = TEAMS[i];
        const y = 190 + i * 150;
        x.textAlign = "left";
        x.fillStyle = t.css;
        x.font = "900 76px 'Arial Black', Impact, sans-serif";
        x.fillText(t.name.toUpperCase(), 60, y);
        x.textAlign = "right";
        x.fillStyle = "#fff6e8";
        x.font = "900 110px 'Arial Black', Impact, sans-serif";
        x.fillText(String(g.score[i]), 964, y);
        if (g.stage === "live" && g.half === i) {
          x.fillStyle = "#ffd43b";
          x.beginPath();
          x.arc(36, y, 14, 0, Math.PI * 2);
          x.fill();
        }
      }
      x.textAlign = "center";
      x.font = "700 34px Arial, sans-serif";
      x.fillStyle = "#9fb3d1";
      x.fillText("Sit in the stands to watch · the Home Run Derby is open between innings", 512, 470);
      boardTex.needsUpdate = true;
      return;
    }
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
      x.fillText(`RECORD: ${CHAMP_NAME} ${CHAMP}   ·   YOUR BEST: ${save.best}`, 512, 430);
      if (mode === "walk") {
        const mins = Math.max(1, Math.ceil(nextGameIn(Date.now() / 1000 + gameShift) / 60));
        x.font = "700 32px Arial, sans-serif";
        x.fillStyle = "#c9d6ea";
        x.fillText(`NEXT GAME: ${TEAMS[0].name.toUpperCase()} AT ${TEAMS[1].name.toUpperCase()} IN ${mins} MIN`, 512, 482);
      }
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
    flightT = -1;
    trail.visible = false;
    ball.visible = false;
  };
  const startRound = () => {
    seat = null;
    mode = "bat";
    aimX = 0;
    aimY = ZONE_MID;
    loadAt = null;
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

  /** Resolve a swing at clock time `at`, loaded to `power`. */
  const doSwing = (at: number, power = 0): Outcome | null => {
    if (mode !== "bat" || swungAt !== null) return null;
    if (phase !== "windup" && phase !== "pitch") return null;
    swungAt = at;
    swingT = 0;
    swingPower = power;
    audio.whoosh();
    // Pitch clock: seconds since release (negative during the windup).
    const tRelease = phase === "windup" ? at - (clock - phaseT) - WINDUP : at - (clock - phaseT);
    const err = tRelease + SWING_LAG - pitch.flight;
    hit = contact(err, [Math.random(), Math.random()], [aimX - pitch.loc[0], aimY - pitch.loc[1]], power);
    if (!hit) return null;
    outcome = judge(hit);
    return outcome;
  };

  const resolve = (v: Verdict | "whiff" | "take" | "looking", feet: number) => {
    last = { verdict: v, feet };
    bannerAt = clock;
    if (v === "homer" || v === "splash") {
      homers++;
      log.push({ verdict: v, feet });
      cheer = v === "splash" ? 3.2 : 2.6;
      launchFireworks(v === "splash" || feet >= PAY.moonFeet);
      audio.cheer(true);
      audio.organ(false);
    } else if (v !== "take") {
      outs++;
      log.push({ verdict: v === "whiff" || v === "looking" ? "out" : v, feet });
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
        dropPos[i * 3 + 1] = Math.max(-LIFT, dropPos[i * 3 + 1] + dropVel[i * 3 + 1] * dt);
        dropPos[i * 3 + 2] += dropVel[i * 3 + 2] * dt;
      }
      (dropGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      if (splashT > 1.6) {
        splashT = -1;
        ring.visible = false;
        drops.visible = false;
      }
    }
    if (fwT >= 0) {
      fwT += dt;
      for (let i = 0; i < FW_N; i++) {
        fwVel[i * 3] *= 1 - 0.9 * dt;
        fwVel[i * 3 + 2] *= 1 - 0.9 * dt;
        fwVel[i * 3 + 1] = fwVel[i * 3 + 1] * (1 - 0.9 * dt) - 3.2 * dt;
        fwPos[i * 3] += fwVel[i * 3] * dt;
        fwPos[i * 3 + 1] += fwVel[i * 3 + 1] * dt;
        fwPos[i * 3 + 2] += fwVel[i * 3 + 2] * dt;
      }
      (fwGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      fwMat.opacity = Math.max(0, 1 - Math.max(0, fwT - 0.6) / 1.8);
      if (fwT > 2.5) {
        fwT = -1;
        fireworks.visible = false;
      }
    }
    // Robo-Ace pitches: the windup, the release, the follow-through, and back to set.
    if (mode === "bat") {
      const u = phase === "windup" ? phaseT / WINDUP : 1 + (clock - releasedAt);
      poseRobo(Math.min(u, 3.2));
      // The ball sits in his hand until he lets it go.
      if (phase === "windup") {
        handLocal(ball.position);
        ball.visible = true;
      }
    }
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
        releasedAt = clock - phaseT;
        releasePos.copy(ball.position);
        ball.visible = true;
        audio.whoosh();
      }
    } else if (phase === "pitch") {
      const t = phaseT;
      if (hit && outcome && swungAt !== null) {
        // Contact happens when the bat reaches the zone.
        const tContact = swungAt + SWING_LAG - (clock - phaseT);
        if (t >= tContact) {
          phase = "flight";
          phaseT = t - tContact;
          splashed = false;
          trail.visible = true;
          trailN = 0;
          audio.crack(Math.min(1, hit.q * (0.85 + 0.25 * swingPower)));
        }
      }
      if (phase === "pitch") {
        const [px, py, pz] = pitchAt(pitch, t);
        // Out of Robo-Ace's hand, onto the pitch's line within a few frames.
        const [qx, qy, qz] = pitchAt(pitch, 0);
        const k = Math.max(0, 1 - t / 0.2);
        ball.position.set(px + (releasePos.x - qx) * k, GY + py + (releasePos.y - GY - qy) * k, pz + (releasePos.z - qz) * k);
        if (t > pitch.flight + 0.35) {
          ball.visible = false;
          resolve(swungAt !== null ? "whiff" : inZone(pitch) ? "looking" : "take", 0);
        }
      }
    }
    if (phase === "flight" && hit && outcome) {
      const t = phaseT;
      const f = outcome.flight;
      if (t >= outcome.t) {
        // Decided: the banner goes up, and the ball carries on (result phase).
        flightT = t;
        resolve(outcome.verdict, outcome.feet);
      }
      const [bx, by, bz] = flightPos(f, Math.min(t, flightEnd(f)));
      ball.position.set(bx, GY + by, bz);
      pushTrail(ball.position.x, ball.position.y, ball.position.z);
    }
    if (phase === "result") {
      const big = !!last && (last.verdict === "homer" || last.verdict === "splash");
      // A batted ball flies on to wherever it really comes down: the bleachers,
      // the cove, a bounce off the wall and a roll on the track.
      if (outcome && flightT >= 0) {
        flightT += dt;
        const f = outcome.flight;
        const end = flightEnd(f);
        const [bx, by, bz] = flightPos(f, Math.min(flightT, end));
        ball.position.set(bx, GY + by, bz);
        if (flightT < end + dt) pushTrail(ball.position.x, ball.position.y, ball.position.z);
        if (f.sea && flightT >= end && !splashed) {
          splashed = true;
          splashAt(bx, bz);
          audio.splash();
        }
      }
      const rest = outcome && flightT >= 0 ? Math.max(0, flightEnd(outcome.flight) - flightT) : 0;
      const hold = (big ? 2.0 : 1.1) + Math.min(big ? 5 : 2.5, rest);
      if (phaseT >= hold) {
        phase = "ready";
        phaseT = 0;
        flightT = -1;
        ball.visible = false;
        trail.visible = false;
      }
    }
  };

  const bannerAge = () => (last ? clock - bannerAt : 99);

  /**
   * Where the camera wants to be: low behind the plate while you bat, so the
   * zone is big enough to aim at, then up and back to follow a hit.
   */
  const camWant = () => {
    const wantEye = new THREE.Vector3(PLATE.x - 0.45, GY + 1.85, PLATE.z + 4.4);
    const wantLook = new THREE.Vector3(MOUND.x, GY + 1.15, MOUND.z);
    if (phase === "flight" || (phase === "result" && ball.visible)) {
      wantLook.copy(ball.position);
      wantLook.y = Math.max(GY + 1, wantLook.y);
      wantEye.set(PLATE.x - 0.6, GY + 5.5, PLATE.z + 10);
    }
    return { wantEye, wantLook };
  };
  const late = () => Math.max(0, Math.min(0.05, (performance.now() - wallAtUpdate) / 1000));
  const showAim = () => mode === "bat" && (phase === "ready" || phase === "windup" || phase === "pitch");

  // ---- Sitting in the stands ----------------------------------------------------------
  let seat: { x: number; y: number; z: number; yaw: number } | null = null;
  let nearStands = false;
  /** Standing on the field side of the lower bowl's front rail. */
  const byStands = (lx: number, lz: number) => {
    const { phi, r } = bearingOf(lx, lz);
    const a = Math.abs(phi);
    return a >= STANDS.from - 0.04 && a <= STANDS.to + 0.04 && r > STANDS.r0 - 4.5 && r < STANDS.r0 + 0.4;
  };
  const sitNear = (lx: number, lz: number) => {
    let best = seatSpots[0];
    let bd = Infinity;
    for (const sp of seatSpots) {
      // Nearest along the rail, a few rows up beats the front row.
      const d = Math.hypot(sp.x - lx, sp.z - lz) + (sp.y < GY + STANDS.rise * 2.5 ? 2 : 0);
      if (d < bd) {
        bd = d;
        best = sp;
      }
    }
    if (!best) return false;
    seat = best;
    audio.wake();
    return true;
  };

  // ---- The team game --------------------------------------------------------------------
  const SKINS = [0xf2c09a, 0xd9a07a, 0xa86f4c, 0x6e4630, 0xf7d8bf, 0xc68a62];
  let gameShown = false;
  let lookKey = "";
  let cheeredPA = -1;
  const flights = new Map<number, Flight>();
  const flightOf = (pa: PA): Flight | null => {
    if (!pa.hit) return null;
    let f = flights.get(pa.t0);
    if (!f) {
      f = fly(pa.hit, true);
      flights.set(pa.t0, f);
      if (flights.size > 6) flights.delete(flights.keys().next().value as number);
    }
    return f;
  };
  /** When a fly ball comes down to a glove (after its peak, under 2 m), or null. */
  const catchTime = (f: Flight) => {
    let peak = 0;
    for (let i = 1; i < f.n; i++) if (f.pts[i * 3 + 1] > f.pts[peak * 3 + 1]) peak = i;
    for (let i = peak; i < f.n; i++) if (f.pts[i * 3 + 1] < 2) return i * FLY_DT;
    return flightEnd(f);
  };
  /** When a grounder reaches a fielder's depth (or stops). */
  const reachTime = (f: Flight, r: number) => {
    for (let i = 0; i < f.n; i++) if (Math.hypot(f.pts[i * 3] - PLATE.x, f.pts[i * 3 + 2] - PLATE.z) >= r) return i * FLY_DT;
    return flightEnd(f);
  };
  const v2 = (a: [number, number], b: [number, number], t: number): [number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  /** A runner `s` metres along the base path from base `from`. */
  const alongBases = (from: number, s: number): [number, number] => {
    const leg = Math.min(3.999 - from, Math.max(0, s / BASE_GAP));
    const k = Math.floor(leg);
    return v2(baseAt(from + k), baseAt(from + k + 1), leg - k);
  };
  const faceTo = (fx: number, fz: number, tx: number, tz: number) => Math.atan2(tx - fx, tz - fz);
  const toPlate = (x: number, z: number) => faceTo(x, z, PLATE.x, PLATE.z);
  const hideGame = () => {
    if (!gameShown) return;
    gameShown = false;
    for (let i = 0; i < NFIG; i++) figs.hide(i);
    figs.commit();
    gameBat.visible = false;
    if (mode === "walk") {
      ball.visible = false;
      trail.visible = false;
    }
  };
  const tmpV = new THREE.Vector3();

  /** Draw the game at this moment. Pure in the clock: nothing here carries over between frames but the cheer. */
  const drawGame = (g: GameNow) => {
    gameShown = true;
    const fieldTeam = TEAMS[g.half === 0 ? 1 : 0];
    const batTeam = TEAMS[g.half === 0 ? 0 : 1];
    const key = `${g.half}`;
    if (key !== lookKey) {
      lookKey = key;
      for (let i = 0; i < NFIG; i++) {
        const t = i < 9 ? fieldTeam : batTeam;
        figs.look(i, { jersey: t.jersey, pants: t.pants, cap: t.cap, skin: SKINS[(i * 7 + g.half * 3) % SKINS.length] });
      }
    }
    const pa = g.stage === "live" ? g.pa : null;
    const T = clock;
    // The fielders, at their spots unless one is making the play.
    const f = pa ? flightOf(pa) : null;
    const inPlay = !!pa && g.pitch < 0;
    let ballAt: [number, number, number] | null = null;
    let holder = -1;
    for (let i = 0; i < 9; i++) {
      const [sx, sz] = FIELD_SPOTS[i];
      if (g.stage === "final") {
        figs.hide(i);
        continue;
      }
      if (i === 0) {
        // The pitcher: the same delivery as Robo-Ace.
        let u = 3;
        if (pa && g.pitch >= 0) u = g.tPitch < WINDUP ? g.tPitch / WINDUP : 1 + (g.tPitch - WINDUP);
        else if (pa && inPlay) u = 1 + GAME_PITCH_FLIGHT + g.tPlay;
        figs.set(0, sx, GY + 0.25, sz, 0, pitchPose(Math.min(3.2, u)));
        continue;
      }
      if (i === 1) {
        figs.set(1, sx, GY, sz, Math.PI, CROUCH);
        continue;
      }
      let x = sx;
      let z = sz;
      let pose: Pose = readyPose(T, i);
      let yaw = toPlate(sx, sz);
      if (pa && inPlay && f && i === pa.fielder) {
        // Chase it down.
        const t = g.tPlay;
        let target: [number, number];
        let arrive: number;
        if (pa.kind === "flyout") {
          arrive = catchTime(f);
          const p = flightPos(f, arrive);
          target = [p[0], p[2]];
        } else if (pa.kind === "groundout") {
          arrive = reachTime(f, Math.hypot(sx - PLATE.x, sz - PLATE.z) - 1);
          const p = flightPos(f, arrive);
          target = [p[0], p[2]];
        } else if (pa.kind === "homer") {
          arrive = 3;
          const { phi } = bearingOf(flightPos(f, 1.5)[0], flightPos(f, 1.5)[2]);
          const [dx, dz] = sprayDir(phi);
          const r = fenceAt(phi) - 2.5;
          target = [PLATE.x + dx * r, PLATE.z + dz * r];
        } else {
          const end = flightEnd(f);
          const p = flightPos(f, end);
          target = [p[0], p[2]];
          arrive = Math.max(end, Math.hypot(p[0] - sx, p[2] - sz) / 8);
        }
        const k = Math.min(1, t / Math.max(0.3, arrive));
        [x, z] = v2([sx, sz], target, k);
        const dist = Math.hypot(target[0] - sx, target[1] - sz);
        if (k < 1 && dist > 0.8) {
          pose = runPose(T * 11, 1);
          yaw = faceTo(sx, sz, target[0], target[1]);
        } else {
          pose = pa.kind === "homer" ? { ...STAND, armL: 2.6, armR: 0.1 } : { ...STAND, armL: 1.4, armR: 0.6 };
          yaw = pa.kind === "homer" ? toPlate(x, z) + Math.PI : toPlate(x, z);
          if (pa.kind !== "homer" && t >= arrive) holder = i;
        }
      } else if (pa && inPlay && i === 2 && pa.kind === "groundout") {
        // The first baseman covers the bag for the throw.
        const [bx, bz] = baseAt(1);
        const k = Math.min(1, g.tPlay / 1.4);
        [x, z] = v2([sx, sz], [bx - 0.6, bz - 0.4], k);
        pose = k < 1 ? runPose(T * 11, 0.8) : { ...STAND, armL: 1.6, rollL: 0.3 };
        yaw = k < 1 ? faceTo(sx, sz, bx, bz) : toPlate(x, z) - 0.6;
      }
      figs.set(i, x, GY, z, yaw, pose);
    }
    // The ball: in the pitcher's hand, to the catcher, then wherever it is hit.
    if (pa && g.pitch >= 0) {
      if (g.tPitch < WINDUP) {
        const h = figs.hand(0);
        ballAt = [h.x, h.y, h.z];
      } else if (g.tPitch < WINDUP + GAME_PITCH_FLIGHT + 0.25) {
        const u = Math.min(1, (g.tPitch - WINDUP) / GAME_PITCH_FLIGHT);
        const k = u * u * (3 - 2 * u) * 0.25 + u * 0.75;
        const z0 = MOUND.z + 0.9;
        ballAt = [PLATE.x + (MOUND.x - PLATE.x) * (1 - k), GY + 1.9 + (0.75 - 1.9) * k + Math.sin(u * Math.PI) * 0.2, z0 + (PLATE.z + 0.9 - z0) * k];
        if (u >= 1) ballAt = [PLATE.x, GY + 0.7, PLATE.z + 1.1];
      }
    } else if (pa && inPlay && f) {
      const t = g.tPlay;
      if (pa.kind === "flyout") {
        const tc = catchTime(f);
        if (t < tc) {
          const p = flightPos(f, t);
          ballAt = [p[0], GY + p[1], p[2]];
        } else holder = pa.fielder;
      } else if (pa.kind === "groundout") {
        const fd = pa.fielder;
        const tr = reachTime(f, Math.hypot(FIELD_SPOTS[fd][0] - PLATE.x, FIELD_SPOTS[fd][1] - PLATE.z) - 1);
        if (t < tr) {
          const p = flightPos(f, t);
          ballAt = [p[0], GY + p[1], p[2]];
        } else if (t < tr + 0.5) holder = fd;
        else {
          // The throw across to first.
          const h = figs.hand(fd);
          const [bx, bz] = baseAt(1);
          const d = Math.hypot(bx - h.x, bz - h.z);
          const u = Math.min(1, (t - tr - 0.5) / Math.max(0.3, d / 30));
          if (u < 1) ballAt = [h.x + (bx - 0.5 - h.x) * u, h.y + (GY + 1.3 - h.y) * u + Math.sin(u * Math.PI) * 1.2, h.z + (bz - h.z) * u];
          else holder = 2;
        }
      } else {
        const end = flightEnd(f);
        if (pa.kind === "homer" || t < end || holder < 0) {
          const p = flightPos(f, Math.min(t, end));
          ballAt = [p[0], GY + p[1], p[2]];
          if (pa.kind === "homer" && t > end + 1) ballAt = null;
        }
      }
    }
    if (holder >= 0 && !ballAt) {
      const h = figs.hand(holder, holder !== 2);
      ballAt = [h.x, h.y, h.z];
    }
    if (ballAt) {
      ball.visible = true;
      ball.position.set(ballAt[0], ballAt[1], ballAt[2]);
      if (inPlay && pa?.hit && g.tPlay < 6) {
        trail.visible = true;
        pushTrail(ballAt[0], ballAt[1], ballAt[2]);
      } else {
        trail.visible = false;
        trailN = 0;
      }
    } else {
      ball.visible = false;
      trail.visible = false;
      trailN = 0;
    }
    // The batter, and the runners.
    const lefty = !!pa?.lefty;
    const boxX = PLATE.x + (lefty ? 0.95 : -0.95);
    const boxYaw = lefty ? -Math.PI / 2 : Math.PI / 2;
    const runners: Array<number | null> = [null, null, null];
    gameBat.visible = false;
    if (!pa) {
      for (let i = 9; i < NFIG; i++) figs.hide(i);
    } else {
      const contactAt = WINDUP + GAME_PITCH_FLIGHT;
      const lastPitch = g.pitch === pa.pitches - 1;
      const swings = pa.kind !== "walk";
      let batter: { x: number; z: number; yaw: number; pose: Pose } | null = null;
      if (g.pitch >= 0 || pa.kind === "strikeout") {
        // In the box. He swings at the last pitch (and misses it, for a strikeout).
        let u = 0;
        if (g.pitch >= 0 && lastPitch && swings) u = Math.max(0, Math.min(1, (g.tPitch - contactAt + 0.14) / 0.3));
        if (g.pitch < 0) u = 1;
        batter = { x: boxX, z: PLATE.z + 0.15, yaw: boxYaw, pose: batPose(u, lefty) };
        if (pa.kind === "strikeout" && g.pitch < 0 && g.tPlay > 1.2) batter = null;
        if (batter) {
          // The bat, from the hands: up and back while set, swept round through the zone.
          const hl = figs.hand(9, true);
          const hr = figs.hand(9, false);
          gameBat.visible = true;
          gameBat.position.set((hl.x + hr.x) / 2, (hl.y + hr.y) / 2, (hl.z + hr.z) / 2);
          const yaw = boxYaw + batter.pose.twist;
          const dirLocal = tmpV.set(0, 0.85 - 0.8 * u, -0.5 + 1.5 * u).normalize();
          dirLocal.applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
          gameBat.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, dirLocal);
        }
      }
      // Who runs where.
      const moves = g.pitch < 0 ? pa.moves : [];
      const speed = pa.kind === "homer" ? 7 : 7.8;
      const moving = new Set<number>();
      const flyCatch = pa.kind === "flyout" && f ? catchTime(f) : 0;
      for (const m of moves) {
        const total = (m.to - m.from) * BASE_GAP;
        let sDone = Math.min(total, speed * g.tPlay);
        // Tagging up: wait for the catch.
        if (pa.kind === "flyout" && m.from === 3 && m.to === 4) sDone = Math.min(total, Math.max(0, speed * (g.tPlay - flyCatch)));
        const [x, z] = m.to === m.from ? baseAt(m.from) : alongBases(m.from, sDone);
        const arrived = sDone >= total - 0.01;
        if (m.from === 0) {
          // The batter becomes a runner (dropping the bat).
          const gone = (m.out && g.tPlay > total / speed + 1.2) || (m.to >= 4 && arrived && g.tPlay > total / speed + 1);
          if (!gone) {
            const yaw = arrived ? toPlate(x, z) : faceTo(x, z, ...baseAt(Math.min(4, Math.floor(sDone / BASE_GAP) + 1)));
            batter = { x, z, yaw, pose: arrived ? STAND : runPose(T * 12, 1) };
          } else batter = null;
          gameBat.visible = false;
        } else {
          moving.add(m.from);
          const gone = m.to >= 4 && arrived && g.tPlay > total / speed + 1;
          const slot = m.from - 1;
          if (!gone) {
            const yaw = arrived ? toPlate(x, z) : faceTo(x, z, ...baseAt(Math.min(4, m.from + Math.floor(sDone / BASE_GAP) + 1)));
            figs.set(10 + slot, x, GY, z, yaw, arrived ? STAND : runPose(T * 12 + slot, 1));
            runners[slot] = 1;
          }
        }
      }
      if (pa.kind === "flyout" && g.pitch < 0) {
        // On a fly ball the batter runs till it is caught, then jogs off.
        const t = g.tPlay;
        if (t < flyCatch + 1) {
          const [x, z] = alongBases(0, Math.min(BASE_GAP * 0.8, 7.8 * t));
          batter = { x, z, yaw: faceTo(x, z, ...baseAt(1)), pose: t < flyCatch ? runPose(T * 12, 1) : STAND };
        } else batter = null;
        gameBat.visible = false;
      }
      for (let b = 1; b <= 3; b++) {
        if (moving.has(b) || !pa.basesBefore[b - 1]) continue;
        const [bx, bz] = baseAt(b);
        // A lead off the bag while the pitcher is set.
        const [nx, nz] = baseAt(b + 1);
        const lead = g.pitch >= 0 ? 2.2 : 1;
        const d = Math.hypot(nx - bx, nz - bz);
        figs.set(10 + b - 1, bx + ((nx - bx) / d) * lead, GY, bz + ((nz - bz) / d) * lead, toPlate(bx, bz), { ...STAND, lean: 0.3, legL: 0.3, legR: -0.3, armL: 0.5, armR: 0.5, bob: -0.08 });
        runners[b - 1] = 1;
      }
      for (let b = 0; b < 3; b++) if (runners[b] === null) figs.hide(10 + b);
      if (batter) figs.set(9, batter.x, GY, batter.z, batter.yaw, batter.pose);
      else figs.hide(9);
      // The crowd goes up for a homer, and a little for a hit.
      if (g.pitch < 0 && pa.t0 !== cheeredPA && g.tPlay > 0) {
        cheeredPA = pa.t0;
        if (pa.hit) audio.crack(pa.kind === "homer" ? 1 : 0.7);
        if (pa.kind === "homer") {
          cheer = 3;
          audio.cheer(true);
          launchFireworks(false);
        } else if (pa.kind === "double" || pa.kind === "triple" || (pa.kind === "single" && pa.moves.some((m) => m.to >= 4))) {
          cheer = 1.4;
          audio.cheer(false);
        }
      }
    }
    figs.commit();
    // The scoreboard follows the game.
    const bk = `${g.stage}|${g.inning}|${g.half}|${g.outs}|${g.score.join("-")}`;
    if (bk !== boardKey) {
      boardKey = bk;
      boardDirty = true;
    }
  };

  const self: Ballpark = {
    group,
    boxes,
    entrance: new THREE.Vector3(SKY_LIFT.ground.x + SKY_LIFT.padR - 1.4, SKY_LIFT.ground.y + 0.4, SKY_LIFT.ground.z),
    spawn: new THREE.Vector3(CX + CAUSE_X, FIELD_Y + 0.3, CZ + BALLPARK_R - 9),
    spawnYaw: 0,
    snowMaterials: [paintMat],
    contains(p) {
      return nearBallpark(p.x - CX, p.z - CZ) && p.y > LIFT - 5 && p.y < LIFT + 80;
    },
    act(p) {
      if (liftDir) return true;
      // E is the swing now (Jack, Dec 22 2026: Space flew you up out of the
      // box). Down loads, up lets it go; after the last out it goes again.
      // Escape or the Leave button steps out.
      if (mode === "bat") {
        self.press();
        return true;
      }
      if (mode === "done") {
        startRound();
        return true;
      }
      if (seat) {
        self.standUp();
        return true;
      }
      const pad = padAt(p);
      if (pad) {
        startLift(pad);
        return true;
      }
      if (atPlate(p.x - CX, p.z - CZ)) {
        audio.wake();
        startRound();
        return true;
      }
      if (nearStands) return sitNear(p.x - CX, p.z - CZ);
      return false;
    },
    actUp() {
      if (mode === "bat") self.release();
    },
    seated() {
      if (!seat) return null;
      return { x: CX + seat.x, y: LIFT + seat.y, z: CZ + seat.z, yaw: seat.yaw };
    },
    sit(p) {
      if (mode !== "walk" || seat) return false;
      return sitNear(p.x - CX, p.z - CZ);
    },
    standUp() {
      if (!seat) return null;
      const { phi } = bearingOf(seat.x, seat.z);
      const [dx, dz] = sprayDir(phi);
      seat = null;
      return new THREE.Vector3(CX + PLATE.x + dx * (STANDS.r0 - 1.6), FIELD_Y + 0.3, CZ + PLATE.z + dz * (STANDS.r0 - 1.6));
    },
    gameAt(sec) {
      if (sec === null) {
        gameShift = 0;
        return;
      }
      const now = Date.now() / 1000;
      const { start } = gameSlot(now);
      gameShift = start + sec - now;
      // Land in this slot's game even past its end.
      const g = gameFor(gameSlot(now).seed);
      if (sec > g.length) gameShift = start + g.length - 1 - now;
      boardKey = "";
    },
    batting: () => mode !== "walk",
    lifting: () => liftDir !== null,
    liftPose() {
      if (!liftDir) return null;
      const [x, y, z] = skyLiftAt(liftU);
      const [ax, , az] = skyLiftAt(Math.min(1, liftU + 0.02));
      const [bx, , bz] = skyLiftAt(Math.max(0, liftU - 0.02));
      const dx = liftDir === "up" ? ax - bx : bx - ax;
      const dz = liftDir === "up" ? az - bz : bz - az;
      return { x, y: y + Math.sin(Math.min(1, liftU) * Math.PI) * 0.4, z, yaw: Math.atan2(dx, dz) };
    },
    ride(dir) {
      if (mode === "walk") startLift(dir);
    },
    stance() {
      if (mode === "walk") return null;
      return { x: CX + stanceAt.x, y: FIELD_Y + 0.02, z: CZ + stanceAt.z, yaw: STANCE_YAW };
    },
    swingPhase() {
      if (swingT < 0) return 0;
      return Math.min(1, swingT);
    },
    swing() {
      if (mode !== "bat") return;
      loadAt = null;
      doSwing(clock + late(), 0);
    },
    press() {
      if (mode !== "bat" || loadAt !== null) return;
      if (phase === "flight" || phase === "result" || swungAt !== null) return;
      audio.wake();
      loadAt = clock + late();
    },
    release() {
      if (loadAt === null) return;
      const at = clock + late();
      const power = Math.min(1, Math.max(0, at - loadAt) / LOAD_TIME);
      loadAt = null;
      if (mode === "bat" && (phase === "windup" || phase === "pitch")) doSwing(at, power);
    },
    aimAtNdc(nx, ny) {
      if (!showAim()) return;
      aimCam.fov = lastFov;
      aimCam.aspect = lastAspect;
      aimCam.updateProjectionMatrix();
      aimCam.position.copy(eye);
      aimCam.lookAt(look);
      aimCam.updateMatrixWorld(true);
      const dir = new THREE.Vector3(nx, ny, 0.5).unproject(aimCam).sub(aimCam.position).normalize();
      if (dir.z > -1e-3) return;
      const t = (PLATE.z - eye.z) / dir.z;
      aimX = eye.x + dir.x * t - PLATE.x;
      aimY = eye.y + dir.y * t - GY;
      clampAim();
    },
    aimBy(dx, dy) {
      if (!showAim()) return;
      aimX += dx * 0.0032;
      aimY -= dy * 0.0032;
      clampAim();
    },
    setAim(x, y) {
      aimX = x;
      aimY = y;
      clampAim();
    },
    nudge(x, y, dt) {
      if (!showAim() || (x === 0 && y === 0)) return;
      aimX += x * 1.4 * dt;
      aimY += y * 1.4 * dt;
      clampAim();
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
      return new THREE.Vector3(CX + PLATE.x - 3, FIELD_Y + 0.3, CZ + PLATE.z + 5);
    },
    cameraShot(aspect) {
      if (mode === "walk") return null;
      const { wantEye, wantLook } = camWant();
      let fov = aspect < 0.8 ? 64 : 48;
      if (phase === "flight" || (phase === "result" && ball.visible)) fov += 8;
      lastFov = fov;
      lastAspect = aspect;
      if (!camInit) {
        eye.copy(wantEye);
        look.copy(wantLook);
        camInit = true;
      }
      return {
        eye: new THREE.Vector3(CX + eye.x, LIFT + eye.y, CZ + eye.z),
        look: new THREE.Vector3(CX + look.x, LIFT + look.y, CZ + look.z),
        fov,
      };
    },
    ui() {
      return {
        near: mode === "walk" && near,
        lift: mode === "walk" && !liftDir ? liftPad : null,
        riding: liftDir !== null,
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
        loading: loadAt !== null,
        power: Math.round(loadNow() * 20) / 20,
        pitch: mode === "bat" && (phase === "pitch" || phase === "flight" || phase === "result") ? PITCH_NAMES[pitch.kind] : null,
        inside: insideNow,
        seat: nearStands,
        seated: !!seat,
        game: gameNow
          ? {
              away: TEAMS[0].name,
              home: TEAMS[1].name,
              awayCss: TEAMS[0].css,
              homeCss: TEAMS[1].css,
              score: gameNow.score,
              inning: gameNow.inning,
              half: gameNow.half,
              outs: gameNow.outs,
              stage: gameNow.stage,
              play: gameNow.stage === "live" && gameNow.pa && gameNow.pitch < 0 && gameNow.tPlay > 0.6 ? PLAY_NAMES[gameNow.pa.kind] : null,
            }
          : null,
        nextGame: Math.ceil(nextGameIn(Date.now() / 1000 + gameShift) / 60),
      };
    },
    update(dt, player, o) {
      wallAtUpdate = performance.now();
      night = o.night;
      const lx = player.x - CX;
      const lz = player.z - CZ;
      liftPad = padAt(player);
      if (liftDir) {
        liftU += ((liftDir === "up" ? 1 : -1) * Math.min(0.05, Math.max(0, dt))) / SKY_LIFT.time;
        liftBeamMat.opacity = 0.45;
        if (liftU >= 1 || liftU <= 0) {
          liftU = Math.max(0, Math.min(1, liftU));
          liftDir = null;
          liftBeamMat.opacity = 0.28;
        }
      }
      const onIsland = Math.abs(player.y - FIELD_Y) < 8;
      const inside = nearBallpark(lx, lz) && onIsland;
      insideNow = inside;
      near = inside && atPlate(lx, lz);
      audio.setMuted(o.muted);
      audio.setLevel(inside ? (mode === "walk" ? 0.35 : 0.8) : 0);
      // The tower lamps burn brighter after dark.
      (lampMat as THREE.MeshBasicMaterial).color.setScalar(night ? 1.25 : 0.9);
      const d = Math.min(0.05, Math.max(0, dt));
      step(d);
      nearStands = inside && mode === "walk" && !seat && !liftDir && Math.abs(player.y - FIELD_Y) < 1.5 && byStands(lx, lz);
      // The team game: only drawn while you are close enough to see it, and
      // never while you are the one at the plate.
      const watch = Math.hypot(lx, lz) < 260 && player.y > LIFT - 60;
      gameNow = watch ? liveGame(Date.now() / 1000 + gameShift) : null;
      robo.visible = mode !== "walk" || !gameNow || gameNow.stage === "final";
      if (gameNow && mode === "walk" && gameNow.stage !== "final") drawGame(gameNow);
      else {
        hideGame();
        if (gameNow && mode === "walk") {
          const bk = `final|${gameNow.score.join("-")}`;
          if (bk !== boardKey) {
            boardKey = bk;
            boardDirty = true;
          }
        }
      }
      if (!gameNow && mode === "walk") {
        const bk = `next|${Math.ceil(nextGameIn(Date.now() / 1000 + gameShift) / 60)}`;
        if (bk !== boardKey) {
          boardKey = bk;
          boardDirty = true;
        }
      }

      // Camera easing (local coordinates).
      if (mode !== "walk") {
        const { wantEye, wantLook } = camWant();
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
      // The zone and the ring: the ring tightens and turns gold as you load.
      const aiming = showAim();
      zone.visible = aiming;
      aimG.visible = aiming;
      if (aiming) {
        const pw = loadNow();
        const r = sweetFor(pw);
        aimG.position.set(PLATE.x + aimX, GY + aimY, PLATE.z + 0.05);
        sweetRing.scale.setScalar(r);
        reachRing.scale.setScalar(r + REACH);
        ringFill.color.setHex(pw >= 1 ? 0xffe066 : pw > 0 ? 0xffb347 : 0xff8a2a);
        ringFill.opacity = 0.75 + 0.25 * pw;
        zoneMat.opacity = phase === "pitch" ? 0.65 : 0.45;
      }
      // The kayakers bob in the cove.
      for (let i = 0; i < kayaks.length; i++) {
        const k = kayaks[i];
        k.position.y = 0.15 - LIFT + Math.sin(clock * 1.3 + i * 2) * 0.12;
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
      if (liftDir) {
        liftU += ((liftDir === "up" ? 1 : -1) * sec) / SKY_LIFT.time;
        if (liftU >= 1 || liftU <= 0) {
          liftU = Math.max(0, Math.min(1, liftU));
          liftDir = null;
        }
      }
    },
    swingAt(err, aim = [0, 0], power = 1) {
      if (mode !== "bat") return null;
      if (phase !== "windup" && phase !== "pitch") return null;
      // Put the press exactly where it would give this error.
      const releaseClock = phase === "windup" ? clock - phaseT + WINDUP : clock - phaseT;
      const at = releaseClock + pitch.flight + err - SWING_LAG;
      // The swing must be "now or later"; step the clock up to it.
      if (at > clock) step(at - clock);
      aimX = pitch.loc[0] + aim[0];
      aimY = pitch.loc[1] + aim[1];
      loadAt = null;
      return doSwing(at, power);
    },
    debug() {
      const g = gameNow;
      return {
        mode, phase, phaseT, homers, outs, last, pitch, inZone: inZone(pitch), aim: [aimX, aimY],
        outcome: outcome ? { verdict: outcome.verdict, feet: outcome.feet, t: outcome.t, land: outcome.land, flightEnd: flightEnd(outcome.flight) } : null,
        save: { ...save }, fans: nFans, seats: seatSpots.length, seated: !!seat, boxes: boxes.length,
        game: g ? { stage: g.stage, t: g.t, inning: g.inning, half: g.half, outs: g.outs, score: g.score, pa: g.pa?.kind ?? null, pitch: g.pitch, tPlay: g.tPlay, length: g.game.length, final: g.game.final } : null,
      };
    },
    dispose() {
      audio.dispose();
      group.removeFromParent();
      for (const g of geos) g.dispose();
      for (const mt of mats) mt.dispose();
      for (const t of texs) t.dispose();
      fanBody.dispose();
      fanHead.dispose();
      figs.dispose();
    },
  };
  return self;
}
