/**
 * The Snow War: Vibe City's live event, and the opening battle of Vibe Life
 * Season 2.
 *
 * Every twenty minutes (./schedule.ts) the Admiral's rogue Frostwing squad
 * marches down the parade street (z = -20) from an Ice Fortress at the east
 * junction, with snowball blasters, to freeze the city's builds. The street
 * fills with snow, the crew throws up three snow forts across it, and a
 * depot of snowmobiles rolls out by the plaza. Everybody in the city gets the
 * same war at the same time.
 *
 * - **Win** by knocking the Ice Fortress down with snowballs (and paint).
 * - **Hold** if a fort is still standing when the seven minutes run out.
 * - **Lose** if every fort freezes and a Frostwing reaches the plaza.
 *
 * Nobody gets hurt (GTA Junior): a blaster hit freezes you in a block of ice
 * for a moment and it thaws with a pop; a Frostwing hit twice flops on its
 * belly and waddles home to try again.
 *
 * ## Multiplayer without a host
 *
 * There is no referee. The clock is the wall clock, the layout and every
 * penguin's lane and temper come from a seed (the war's start time), and the
 * snowballs that decide things are the ones already broadcast as arcs by
 * ./snow/snowPlay.ts. So every client runs its own copy of the war from the
 * same inputs, and they agree closely enough that two people on two laptops
 * see the same fort freeze. A late arrival fast-forwards the battle so far
 * (`fastForward`) rather than starting it again.
 *
 * Draw cost: one flock (InstancedMesh per part) for the whole squad and the
 * Admiral, one InstancedMesh each for fort blocks, fortress blocks, visors,
 * helmets and blasters, one Points cloud of snowfall, and a few meshes per
 * snowmobile. No lights.
 */
import * as THREE from "three";
import { aimAt, createSnowballs, type Ball } from "../snow/snowballs";
import { blankPose, createFlock, type PenguinPose } from "../snow/penguins";
import {
  BATTLE_S, FIELD, WAVES, fortSide, forceOffset, inField, outcomeOf, rng, warClock,
  type Outcome, type WarClock,
} from "./schedule";
import { buildSnowmobile, LIVERIES, RIDER_Y, stepSnowmobile, type SledRide, type SnowmobileMesh } from "./snowmobile";

export interface Caption { who: "ADMIRAL" | "VIBEY" | "INSPECTOR" | "FROSTWING"; text: string; at: number }

export interface SnowWarHud {
  phase: WarClock["phase"];
  /** Which war this is (its start in ms), so a "Not now" can stick to it. */
  id: number;
  left: number;
  untilNext: number;
  wave: number;
  waveName: string;
  /** Frost on each crew fort, east to west, 0..1 (1 is frozen solid). */
  forts: number[];
  /** 0..1 */
  fortress: number;
  /** Frostwing you knocked down this war. */
  kos: number;
  /** Frostwing out on the street right now. */
  squad: number;
  outcome: Outcome | null;
  caption: Caption | null;
  nearSled: boolean;
  riding: boolean;
  inField: boolean;
  /** Seconds you have left in a block of ice. */
  frozen: number;
  /** Coins paid for this war, once it is over. */
  paid: number;
  /** Whole seconds since the war was decided, or -1. */
  endedAgo: number;
}

export interface SnowWar {
  group: THREE.Group;
  update(dt: number, ctx: { me: THREE.Vector3; nowMs: number; peers: number }): void;
  /** Things a thrown snowball can auto-aim at. */
  aim(out: Array<{ x: number; y: number; z: number; vx?: number; vz?: number }>): void;
  /** A snowball (anybody's) reached (b.x, b.y, b.z). True stops it. */
  hit(b: Ball, mine: boolean): boolean;
  /** For the city's guns: paint and water thaw forts, anything knocks a Frostwing down. */
  shotTargets(): Array<{ x: number; y: number; z: number; hit(kind: string): void }>;
  /** The street is snowed in and the war (or its run-up, or its end) is on. */
  active(): boolean;
  inZone(p: THREE.Vector3): boolean;
  /** A parked snowmobile within reach. */
  near(p: THREE.Vector3): boolean;
  board(p: THREE.Vector3): { x: number; y: number; z: number; yaw: number } | null;
  riding(): boolean;
  ride(dt: number, input: { throttle: number; steer: number; hop: boolean }): { x: number; y: number; z: number; yaw: number; speed: number; bumped: number };
  dismount(): { x: number; y: number; z: number } | null;
  frozen(): number;
  /** Walk into a fort wall and it pushes you back out. */
  pushOut(p: THREE.Vector3): void;
  hud(): SnowWarHud;
  seek(what: string | null): void;
  /** Scripts: the Frostwing stop aiming at you, so a camera can get close. */
  peace(on: boolean): void;
  /** Knock this much off the Ice Fortress, as if somebody had thrown it. For scripts. */
  hurtFortress(n: number): void;
  debug(): Record<string, unknown>;
  dispose(): void;
}

const SNOW = 0xd9e7f6;
const ICE = 0xbfe9ff;
const FROST_SCARF = 0x6fd3ff;
const UNIT_HP = 2;
/** Frost one blaster shot leaves on a fort: about 280 to freeze one solid. */
const FROST_HIT = 0.0036;
const RESPAWN_S = 9;
const SHOT_SPEED = 23;
const PLAYER_RANGE = 24;
const LINES = {
  warn: [
    { at: 2, who: "ADMIRAL", text: "Citizens of Vibe City. Your builds are too loud, too bright and far too many. The Frostwing will freeze them. For your own good." },
    { at: 15, who: "VIBEY", text: "Not today! Grab a snowball (Z), everybody. The snowmobiles are by the plaza!" },
    { at: 52, who: "INSPECTOR", text: "I have built three forts. They are approved. Mostly." },
    { at: 95, who: "VIBEY", text: "Here they come. Knock that Ice Fortress down and they go home!" },
  ],
  battle: [
    { at: 0.5, who: "ADMIRAL", text: "Frostwing! Salute. And fire." },
    { at: 140, who: "VIBEY", text: "More of them! Hold the forts!" },
    { at: 280, who: "ADMIRAL", text: "Enough. I will see to this myself." },
  ],
} as const;

interface Unit {
  i: number;
  out: boolean;
  hp: number;
  x: number;
  z: number;
  lane: number;
  yaw: number;
  walk: number;
  phase: number;
  down: number;
  downT: number;
  flinch: number;
  throwT: number;
  cool: number;
  shots: number;
  koAt: number;
  pace: number;
  hold: number;
}

interface Box { minX: number; maxX: number; minZ: number; maxZ: number; maxY: number }

export function createSnowWar(o: {
  scene: THREE.Scene;
  lowDetail: boolean;
  groundAt: (x: number, z: number, y: number) => number;
  blocked: (x: number, z: number, y: number) => boolean;
  /** A blaster got you; `dir` is the way the shot was travelling. */
  onSplat: (dir: THREE.Vector3) => void;
  earn: (n: number, why: string) => void;
  toast: (title: string, description?: string) => void;
  /** The street is closed to traffic (true) or open again. */
  closeStreet: (closed: boolean) => void;
  sound?: (k: "throw" | "splat" | "honk" | "freeze" | "thaw" | "crash" | "cheer" | "horn" | "engine") => void;
  /** ?snowwar on the URL: null, "", "battle", "wave2", "wave3", "wrap", "warning". */
  force?: string | null;
}): SnowWar {
  const group = new THREE.Group();
  group.name = "snow-war";
  group.visible = false;
  o.scene.add(group);
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);
  const MAX_UNITS = o.lowDetail ? 12 : 16;
  const Z = FIELD.z;

  let offsetMs = o.force !== undefined && o.force !== null ? forceOffset(Date.now(), o.force || null) : 0;

  // ---- Materials ----------------------------------------------------------------------
  const snowMat = keep(new THREE.MeshStandardMaterial({ color: SNOW, roughness: 0.92, emissive: 0x1a2a3a, emissiveIntensity: 0.12 }));
  const iceMat = keep(new THREE.MeshStandardMaterial({ color: ICE, roughness: 0.12, metalness: 0.15, emissive: 0x215a86, emissiveIntensity: 0.35, transparent: true, opacity: 0.9 }));
  const shellMat = keep(new THREE.MeshStandardMaterial({ color: 0xd8f3ff, roughness: 0.05, metalness: 0.2, emissive: 0x2f7bb0, emissiveIntensity: 0.3, transparent: true, opacity: 0.55, depthWrite: false }));
  for (const m of [snowMat, iceMat, shellMat]) m.userData.noSnow = true;

  // ---- The snowed-in street ---------------------------------------------------------
  const field = new THREE.Group();
  group.add(field);
  const len = FIELD.x1 - FIELD.x0 + 6;
  const width = FIELD.half * 2 + 1.2;
  const groundGeo = keep(new THREE.PlaneGeometry(len, width, o.lowDetail ? 64 : 128, 10).rotateX(-Math.PI / 2));
  {
    const pos = groundGeo.attributes.position as THREE.BufferAttribute;
    const cols = new Float32Array(pos.count * 3);
    const r = rng(7);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const edge = Math.max(0, Math.abs(z) / (width / 2) - 0.6) / 0.4;
      const h = 0.05 + edge * edge * 0.45 + Math.sin(x * 0.37) * Math.cos(z * 1.3) * 0.03 + r() * 0.025;
      pos.setY(i, h);
      const b = 0.93 + r() * 0.07;
      cols[i * 3] = b * 0.96;
      cols[i * 3 + 1] = b * 0.98;
      cols[i * 3 + 2] = b;
    }
    groundGeo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    groundGeo.computeVertexNormals();
  }
  const groundMat = keep(new THREE.MeshStandardMaterial({ color: 0xf1f5fa, vertexColors: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  groundMat.userData.noSnow = true;
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.position.set((FIELD.x0 + FIELD.x1) / 2, 0, Z);
  ground.receiveShadow = true;
  field.add(ground);

  // Snowfall over the street.
  const flakeN = o.lowDetail ? 450 : 1100;
  const flakeGeo = keep(new THREE.BufferGeometry());
  const flakePos = new Float32Array(flakeN * 3);
  {
    const r = rng(11);
    for (let i = 0; i < flakeN; i++) {
      flakePos[i * 3] = FIELD.x0 + r() * (FIELD.x1 - FIELD.x0);
      flakePos[i * 3 + 1] = r() * 22;
      flakePos[i * 3 + 2] = Z + (r() - 0.5) * 30;
    }
  }
  flakeGeo.setAttribute("position", new THREE.BufferAttribute(flakePos, 3));
  const flakeTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const x = c.getContext("2d")!;
    const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.5, "rgba(255,255,255,0.7)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 32, 32);
    return keep(new THREE.CanvasTexture(c));
  })();
  const flakeMat = keep(new THREE.PointsMaterial({ size: 0.28, map: flakeTex, transparent: true, depthWrite: false, color: 0xffffff }));
  const flakes = new THREE.Points(flakeGeo, flakeMat);
  flakes.frustumCulled = false;
  field.add(flakes);

  // ---- Signs: the arch over the street and the depot board ---------------------
  const signTex = (lines: Array<[string, string, number]>, w = 1024, h = 256, bg = "#0b2440") => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const x = c.getContext("2d")!;
    const g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, bg);
    g.addColorStop(1, "#06121f");
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
    x.strokeStyle = "#9fe3ff";
    x.lineWidth = 8;
    x.strokeRect(10, 10, w - 20, h - 20);
    // Little snowflakes in the corners.
    x.fillStyle = "rgba(190,235,255,0.5)";
    for (let i = 0; i < 26; i++) {
      x.beginPath();
      x.arc(((i * 137) % (w - 40)) + 20, ((i * 71) % (h - 40)) + 20, 2 + (i % 3), 0, Math.PI * 2);
      x.fill();
    }
    x.textAlign = "center";
    x.textBaseline = "middle";
    for (const [text, color, y] of lines) {
      const size = y < 0.5 ? Math.round(h * 0.42) : Math.round(h * 0.18);
      x.font = `900 ${size}px "Arial Black", Impact, system-ui, sans-serif`;
      x.fillStyle = color;
      x.shadowColor = "rgba(80,200,255,0.9)";
      x.shadowBlur = 18;
      x.fillText(text, w / 2, h * y);
    }
    const t = keep(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  {
    // The arch, just west of the first fort, over the whole street.
    const ax = 20;
    const postGeo = keep(new THREE.CylinderGeometry(0.45, 0.6, 7.2, 10));
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, iceMat);
      post.position.set(ax, 3.6, Z + s * (FIELD.half + 0.4));
      post.castShadow = true;
      field.add(post);
      const cap = new THREE.Mesh(keep(new THREE.ConeGeometry(0.75, 1.3, 10)), iceMat);
      cap.position.set(ax, 7.8, Z + s * (FIELD.half + 0.4));
      field.add(cap);
    }
    const tex = signTex([["SNOW WAR", "#ffffff", 0.42], ["FROSTWING  vs  VIBE CITY", "#9fe3ff", 0.82]]);
    const board = new THREE.Mesh(keep(new THREE.BoxGeometry(0.3, 2.4, FIELD.half * 2 + 0.4)), [
      keep(new THREE.MeshBasicMaterial({ map: tex })),
      keep(new THREE.MeshBasicMaterial({ map: tex })),
      iceMat, iceMat, iceMat, iceMat,
    ]);
    // BoxGeometry's +x/-x faces carry the map; the street runs along x so
    // both faces read from up and down the street.
    board.position.set(ax, 6.3, Z);
    field.add(board);
  }
  {
    const tex = signTex([["SNOWMOBILES", "#ffffff", 0.4], ["walk up and press E", "#ffe38a", 0.8]], 512, 192, "#3a0b2a");
    const sign = new THREE.Mesh(keep(new THREE.PlaneGeometry(3.2, 1.2)), keep(new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })));
    sign.position.set(FIELD.depotX - 6, 2.6, Z + FIELD.half + 0.2);
    sign.rotation.y = Math.PI;
    field.add(sign);
    const pole = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6)), snowMat);
    pole.position.set(FIELD.depotX - 6, 1.3, Z + FIELD.half + 0.25);
    field.add(pole);
  }

  // ---- Crew forts ------------------------------------------------------------------------
  const fortBoxes: Box[][] = [];
  const blockGeo = keep(new THREE.BoxGeometry(1, 1, 1));
  const fortBlocks: THREE.Matrix4[] = [];
  const fortBlockFort: number[] = [];
  const mtx = new THREE.Matrix4();
  const qq = new THREE.Quaternion();
  const vv = new THREE.Vector3();
  const ss = new THREE.Vector3();
  const eul = new THREE.Euler();
  FIELD.forts.forEach((fx, fi) => {
    const side = fortSide(fi);
    const boxes: Box[] = [];
    const r = rng(100 + fi);
    // The front wall: an arc across one side of the street, bowed east.
    const n = 7;
    const zIn = Z + side * (FIELD.half - 0.3);
    const zOut = Z + side * (FIELD.half - 7.2);
    for (let row = 0; row < 3; row++) {
      for (let k = 0; k < n; k++) {
        if (row === 2 && k % 2 === 1) continue;
        const f = (k + (row === 1 ? 0.5 : 0)) / (n - 1);
        if (f > 1.02) continue;
        const z = zIn + (zOut - zIn) * f;
        const bow = Math.sin(f * Math.PI) * 0.9;
        const x = fx + bow;
        const y = 0.35 + row * 0.62;
        ss.set(0.7 + r() * 0.08, 0.62, 1.05 + r() * 0.1);
        qq.setFromEuler(eul.set((r() - 0.5) * 0.06, (r() - 0.5) * 0.12 + (f - 0.5) * 0.5 * side, (r() - 0.5) * 0.06));
        fortBlocks.push(new THREE.Matrix4().compose(vv.set(x, y, z), qq, ss));
        fortBlockFort.push(fi);
      }
    }
    boxes.push({ minX: fx - 0.5, maxX: fx + 1.4, minZ: Math.min(zIn, zOut) - 0.5, maxZ: Math.max(zIn, zOut) + 0.5, maxY: 1.9 });
    // Two short return walls back toward the plaza.
    for (const zEnd of [zIn, zOut]) {
      for (let row = 0; row < 2; row++) {
        for (let k = 1; k <= 2; k++) {
          const x = fx - k * 1.0 - 0.1;
          ss.set(1.0, 0.62, 0.68);
          qq.setFromEuler(eul.set(0, (r() - 0.5) * 0.1, 0));
          fortBlocks.push(new THREE.Matrix4().compose(vv.set(x, 0.35 + row * 0.62, zEnd), qq, ss));
          fortBlockFort.push(fi);
        }
      }
      boxes.push({ minX: fx - 2.7, maxX: fx - 0.3, minZ: zEnd - 0.45, maxZ: zEnd + 0.45, maxY: 1.3 });
    }
    fortBoxes.push(boxes);
  });
  const fortMesh = new THREE.InstancedMesh(blockGeo, snowMat, fortBlocks.length);
  fortBlocks.forEach((m, i) => fortMesh.setMatrixAt(i, m));
  fortMesh.castShadow = true;
  fortMesh.receiveShadow = true;
  field.add(fortMesh);
  // The ice that creeps up a fort as the Frostwing freeze it.
  const shells = FIELD.forts.map((fx, fi) => {
    const side = fortSide(fi);
    const zIn = Z + side * (FIELD.half - 0.3);
    const zOut = Z + side * (FIELD.half - 7.2);
    const m = new THREE.Mesh(keep(new THREE.BoxGeometry(2.0, 2.2, Math.abs(zIn - zOut) + 1.4)), shellMat);
    m.position.set(fx + 0.4, 0, (zIn + zOut) / 2);
    m.scale.y = 0.001;
    m.visible = false;
    field.add(m);
    return m;
  });
  // A crew flag on each fort.
  const flagTex = (() => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 160;
    const x = c.getContext("2d")!;
    const bands = ["#ff3b5c", "#ff9f1c", "#ffe14d", "#34d399", "#22c3ee", "#8b5cf6"];
    bands.forEach((b, i) => {
      x.fillStyle = b;
      x.fillRect(0, (i * 160) / 6, 256, 160 / 6 + 1);
    });
    x.fillStyle = "rgba(0,0,0,0.25)";
    x.fillRect(0, 54, 256, 52);
    x.fillStyle = "#fff";
    x.font = "900 40px 'Arial Black', Impact, sans-serif";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText("VIBE CREW", 128, 82);
    const t = keep(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const flagGeo = keep(new THREE.PlaneGeometry(1.6, 1.0, 8, 1));
  const flagMat = keep(new THREE.MeshStandardMaterial({ map: flagTex, side: THREE.DoubleSide, roughness: 0.8 }));
  flagMat.userData.noSnow = true;
  const poleMat = keep(new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.8 }));
  const flags = FIELD.forts.map((fx, fi) => {
    const side = fortSide(fi);
    const pz = Z + side * (FIELD.half - 0.6);
    const pole = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.05, 0.05, 4, 6)), poleMat);
    pole.position.set(fx - 1.2, 2, pz);
    field.add(pole);
    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.set(fx - 1.2 - 0.8, 3.45, pz);
    field.add(flag);
    return flag;
  });

  // ---- The Ice Fortress ----------------------------------------------------------------
  const FX = FIELD.fortressX;
  const fortressBlocks: Array<{ m: THREE.Matrix4; base: THREE.Vector3; rank: number; spin: THREE.Vector3; fly: THREE.Vector3 }> = [];
  const fortressBoxes: Box[] = [];
  const GATE = 1.4;
  const KEEP_TOP = 3.9;
  {
    const r = rng(300);
    for (const s of [-1, 1]) {
      const z0 = Z + s * GATE;
      const z1 = Z + s * (FIELD.half + 0.2);
      const n = 5;
      for (let row = 0; row < 4; row++) {
        for (let k = 0; k < n; k++) {
          if (row === 3 && k % 2 === 1) continue;
          const f = (k + 0.5 + (row % 2 ? 0.25 : 0)) / n;
          const z = z0 + (z1 - z0) * Math.min(0.98, f);
          const base = new THREE.Vector3(FX, 0.45 + row * 0.85, z);
          ss.set(1.2, 0.85, 0.95);
          qq.setFromEuler(eul.set(0, (r() - 0.5) * 0.08, 0));
          fortressBlocks.push({
            m: new THREE.Matrix4().compose(base, qq, ss),
            base,
            rank: r() + row * 0.6,
            spin: new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(4),
            fly: new THREE.Vector3(2 + r() * 5, 3 + r() * 5, (r() - 0.5) * 6 + s * 2),
          });
        }
      }
      fortressBoxes.push({ minX: FX - 0.7, maxX: FX + 0.7, minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1), maxY: 3.4 });
    }
    // The keep: a lintel over the gate where the Admiral stands.
    for (let k = -1; k <= 1; k++) {
      const base = new THREE.Vector3(FX + 0.5, KEEP_TOP - 0.35, Z + k * 1.05);
      fortressBlocks.push({
        m: new THREE.Matrix4().compose(base, qq.identity(), ss.set(2.2, 0.7, 1.05)),
        base,
        rank: 9 + k,
        spin: new THREE.Vector3(1, 0.5, -1),
        fly: new THREE.Vector3(3, 6, k * 3),
      });
    }
    fortressBoxes.push({ minX: FX - 0.6, maxX: FX + 1.6, minZ: Z - 1.6, maxZ: Z + 1.6, maxY: KEEP_TOP + 0.1 });
  }
  // Blocks fall in order of rank as the fortress takes damage, top rows last.
  const fallOrder = fortressBlocks.map((_, i) => i).sort((a, b) => fortressBlocks[a].rank - fortressBlocks[b].rank);
  const fortressMesh = new THREE.InstancedMesh(blockGeo, iceMat, fortressBlocks.length);
  fortressMesh.castShadow = true;
  fortressMesh.receiveShadow = true;
  field.add(fortressMesh);
  const towers = [-1, 1].map((s) => {
    const t = new THREE.Group();
    const body = new THREE.Mesh(keep(new THREE.CylinderGeometry(1.25, 1.5, 6, 12)), iceMat);
    body.position.y = 3;
    body.castShadow = true;
    t.add(body);
    const roof = new THREE.Mesh(keep(new THREE.ConeGeometry(1.6, 2.2, 12)), iceMat);
    roof.position.y = 7.1;
    t.add(roof);
    // A Frostwing banner: ice blue, a white snowflake.
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 192;
    const x = c.getContext("2d")!;
    x.fillStyle = "#1c4f7a";
    x.fillRect(0, 0, 128, 192);
    x.strokeStyle = "#e9f8ff";
    x.lineWidth = 7;
    x.translate(64, 84);
    for (let i = 0; i < 6; i++) {
      x.rotate(Math.PI / 3);
      x.beginPath();
      x.moveTo(0, 0);
      x.lineTo(0, -40);
      x.moveTo(0, -24);
      x.lineTo(-10, -34);
      x.moveTo(0, -24);
      x.lineTo(10, -34);
      x.stroke();
    }
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.fillStyle = "#e9f8ff";
    x.font = "900 22px 'Arial Black', sans-serif";
    x.textAlign = "center";
    x.fillText("FROSTWING", 64, 170);
    const tex = keep(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    const ban = new THREE.Mesh(keep(new THREE.PlaneGeometry(1.4, 2.1)), keep(new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })));
    ban.position.set(-1.52, 3.8, 0);
    ban.rotation.y = -Math.PI / 2;
    t.add(ban);
    t.position.set(FX + 0.4, 0, Z + s * (FIELD.half + 0.9));
    field.add(t);
    return t;
  });

  // ---- The Frostwing and the Admiral ----------------------------------------------
  const flock = createFlock(MAX_UNITS + 1);
  group.add(flock.group);
  const poses: PenguinPose[] = Array.from({ length: MAX_UNITS + 1 }, () => blankPose());
  const ADM = MAX_UNITS;
  const gearMat = keep(new THREE.MeshStandardMaterial({ color: 0xf3f8ff, roughness: 0.35, metalness: 0.2 }));
  const gearBlue = keep(new THREE.MeshStandardMaterial({ color: 0x3fb8ff, roughness: 0.25, metalness: 0.35, emissive: 0x0b4a7a, emissiveIntensity: 0.5 }));
  const visorMat = keep(new THREE.MeshStandardMaterial({ color: 0x0c2a44, roughness: 0.05, metalness: 0.7, emissive: 0x1e6fb0, emissiveIntensity: 0.6 }));
  for (const m of [gearMat, gearBlue, visorMat]) m.userData.noSnow = true;
  const gear: Array<{ mesh: THREE.InstancedMesh; local: THREE.Matrix4 }> = [];
  const addGear = (geo: THREE.BufferGeometry, mat: THREE.Material, local: THREE.Matrix4) => {
    const mesh = new THREE.InstancedMesh(keep(geo), mat, MAX_UNITS);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    group.add(mesh);
    gear.push({ mesh, local });
  };
  const L = (p: [number, number, number], s: [number, number, number] = [1, 1, 1], r: [number, number, number] = [0, 0, 0]) =>
    new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s));
  // Helmet, visor, blaster (body, barrel, frost tank on the back).
  const helm = new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  addGear(helm, gearMat, L([0, 1.08, 0.0], [0.27, 0.22, 0.27]));
  addGear(new THREE.BoxGeometry(0.4, 0.09, 0.12), visorMat, L([0, 1.08, 0.2], [1, 1, 1], [-0.12, 0, 0]));
  addGear(new THREE.BoxGeometry(0.14, 0.15, 0.5), gearMat, L([0.24, 0.66, 0.32]));
  addGear(new THREE.CylinderGeometry(0.05, 0.06, 0.32, 8).rotateX(Math.PI / 2), gearBlue, L([0.24, 0.69, 0.66]));
  addGear(new THREE.CylinderGeometry(0.11, 0.11, 0.42, 10), gearBlue, L([0, 0.72, -0.36]));
  // The Admiral's coat, bicorne hat and epaulettes, as plain meshes.
  const admiral = new THREE.Group();
  {
    const coatMat = keep(new THREE.MeshStandardMaterial({ color: 0xf4f6fb, roughness: 0.55 }));
    const navy = keep(new THREE.MeshStandardMaterial({ color: 0x14213d, roughness: 0.5 }));
    const gold = keep(new THREE.MeshStandardMaterial({ color: 0xffcf4a, roughness: 0.3, metalness: 0.8, emissive: 0x5a3c00, emissiveIntensity: 0.4 }));
    for (const m of [coatMat, navy, gold]) m.userData.noSnow = true;
    const coat = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.31, 0.46, 0.72, 16, 1, true)), coatMat);
    coat.position.y = 0.48;
    admiral.add(coat);
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(keep(new THREE.SphereGeometry(0.03, 8, 6)), gold);
      b.position.set(0, 0.68 - i * 0.16, 0.36 + i * 0.03);
      admiral.add(b);
    }
    for (const s of [-1, 1]) {
      const ep = new THREE.Mesh(keep(new THREE.BoxGeometry(0.16, 0.05, 0.14)), gold);
      ep.position.set(s * 0.3, 0.86, 0);
      admiral.add(ep);
    }
    const hat = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.28, 0.28, 0.62, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2)), navy);
    hat.scale.set(1, 0.75, 0.5);
    hat.position.set(0, 1.22, 0);
    admiral.add(hat);
    const trim = new THREE.Mesh(keep(new THREE.BoxGeometry(0.64, 0.04, 0.05)), gold);
    trim.position.set(0, 1.23, 0.0);
    admiral.add(trim);
    const frost = new THREE.Mesh(keep(new THREE.ConeGeometry(0.03, 0.08, 6).rotateX(Math.PI / 2)), keep(new THREE.MeshBasicMaterial({ color: 0xffffff })));
    frost.position.set(0, 0.995, 0.41);
    admiral.add(frost);
  }
  group.add(admiral);

  // Shots from the Frostwing (and the Admiral) fly in their own pool.
  const shots = createSnowballs();
  group.add(shots.group);

  // The block of ice you stand in when a blaster gets you.
  const iceBlock = new THREE.Mesh(keep(new THREE.BoxGeometry(1.1, 2.1, 1.1)), shellMat);
  iceBlock.visible = false;
  group.add(iceBlock);

  // ---- Snowmobiles ---------------------------------------------------------------------
  const SLEDS = o.lowDetail ? 3 : 5;
  const depot = (i: number) => ({ x: FIELD.depotX - i * 3.2, z: Z - FIELD.half + 1.6, yaw: Math.PI / 2 });
  const sleds: Array<{ mesh: SnowmobileMesh; s: SledRide; track: number }> = [];
  for (let i = 0; i < SLEDS; i++) {
    const mesh = buildSnowmobile(LIVERIES[i % LIVERIES.length], i + 1);
    const d = depot(i);
    group.add(mesh.group);
    sleds.push({ mesh, s: { x: d.x, y: 0, z: d.z, yaw: d.yaw, speed: 0, vy: 0, bank: 0, air: false }, track: 0 });
  }
  let rideIdx = -1;
  // Snow spray behind a moving sled.
  const SPRAY = 90;
  const sprayGeo = keep(new THREE.BufferGeometry());
  const sprayPos = new Float32Array(SPRAY * 3).fill(-999);
  const sprayVel = new Float32Array(SPRAY * 3);
  const sprayAge = new Float32Array(SPRAY).fill(9);
  sprayGeo.setAttribute("position", new THREE.BufferAttribute(sprayPos, 3));
  const spray = new THREE.Points(sprayGeo, keep(new THREE.PointsMaterial({ size: 0.4, map: flakeTex, transparent: true, depthWrite: false, opacity: 0.85 })));
  spray.frustumCulled = false;
  group.add(spray);
  let sprayNext = 0;

  // ---- War state -------------------------------------------------------------------------
  let wid = -1;
  let units: Unit[] = [];
  let frost = [0, 0, 0];
  let fortressHp = 1;
  let fortressMax = 1;
  let outcome: Outcome | null = null;
  let outcomeAt = 0;
  let peaceful = false;
  let plazaLost = false;
  let kos = 0;
  let fortressHits = 0;
  let paid = 0;
  let caption: Caption | null = null;
  let saidWarn = 0;
  let saidBattle = 0;
  let halfSaid = false;
  let frozenS = 0;
  let clock: WarClock = warClock(Date.now(), offsetMs);
  let rise = 0;
  let closed = false;
  let lastTime = 0;
  let collapseT = -1;
  let admTalk = 0;
  let admFlinch = 0;
  let admCool = 3;
  const me = new THREE.Vector3();
  let peers = 0;

  const say = (who: Caption["who"], text: string) => {
    caption = { who, text, at: performance.now() };
    if (who === "ADMIRAL") admTalk = Math.min(6, 1.2 + text.length * 0.055);
  };

  const reset = (id: number) => {
    wid = id;
    const r = rng(id);
    units = Array.from({ length: MAX_UNITS }, (_, i) => ({
      i, out: false, hp: UNIT_HP, x: FX - 1, z: Z, lane: Z + (r() - 0.5) * (FIELD.half * 2 - 2.4),
      yaw: -Math.PI / 2, walk: 0, phase: r() * 6, down: 0, downT: 0, flinch: 0, throwT: 0,
      cool: 1 + r() * 2, shots: 0, koAt: -99, pace: 2.1 + r() * 0.9, hold: 8 + r() * 6,
    }));
    frost = [0, 0, 0];
    fortressMax = 60 + Math.min(4, peers) * 20;
    fortressHp = fortressMax;
    outcome = null;
    plazaLost = false;
    kos = 0;
    fortressHits = 0;
    paid = 0;
    saidWarn = 0;
    saidBattle = 0;
    halfSaid = false;
    collapseT = -1;
    shellsShown = [false, false, false];
    if (rideIdx < 0) parkAll();
  };
  let shellsShown = [false, false, false];
  const parkAll = () => {
    sleds.forEach((sl, i) => {
      const d = depot(i);
      Object.assign(sl.s, { x: d.x, y: 0, z: d.z, yaw: d.yaw, speed: 0, vy: 0, bank: 0, air: false });
    });
  };

  /** Pseudo-random per unit and shot, the same on every client. */
  const hash = (a: number, b: number) => {
    let h = (a * 374761393 + b * 668265263 + wid) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };

  /** How many units this many seconds into the battle may be out. */
  const quota = (bt: number) => {
    let q = 0;
    for (const w of WAVES) if (bt >= w.at) q = w.count;
    return Math.min(q, MAX_UNITS);
  };
  const waveStartFor = (i: number) => {
    for (const w of WAVES) if (i < Math.min(w.count, MAX_UNITS)) return w.at;
    return 1e9;
  };

  const fortTarget = () => {
    for (let f = 0; f < frost.length; f++) if (frost[f] < 1) return f;
    return -1;
  };
  const standing = () => frost.filter((f) => f < 1).length;

  const v3 = new THREE.Vector3();
  const v3b = new THREE.Vector3();

  const fire = (u: Unit, tx: number, ty: number, tz: number, ff: boolean, fortIdx: number) => {
    u.throwT = 0.001;
    u.shots++;
    if (ff) {
      if (fortIdx >= 0) frost[fortIdx] = Math.min(1, frost[fortIdx] + FROST_HIT * 0.8);
      return;
    }
    v3.set(u.x - 0.3, 0.75, u.z + 0.24);
    const gy = Math.max(0, o.groundAt(u.x, u.z, 1));
    v3.y += gy;
    const v = aimAt(v3, v3b.set(tx, ty, tz), SHOT_SPEED);
    if (!v) return;
    v.x += (hash(u.i, u.shots) - 0.5) * 1.2;
    v.z += (hash(u.shots, u.i) - 0.5) * 1.2;
    shots.throwBall(v3, v, fortIdx >= 0 ? "fw:fort:" + fortIdx : "fw:me", 9);
  };

  const knock = (u: Unit, by: number, mine: boolean) => {
    if (!u.out || u.downT > 0) return false;
    u.hp -= by;
    shots.puff(u.x, Math.max(0, o.groundAt(u.x, u.z, 1)) + 0.7, u.z, 0.8);
    if (u.hp <= 0) {
      u.downT = 2.6;
      u.koAt = clock.battleT;
      if (mine) {
        kos++;
        o.sound?.("honk");
      }
    } else u.flinch = 1;
    return true;
  };

  const hitFortress = (n: number, mine: boolean) => {
    if (clock.phase !== "battle" || fortressHp <= 0 || outcome) return;
    fortressHp = Math.max(0, fortressHp - n);
    if (mine) fortressHits++;
    if (!halfSaid && fortressHp < fortressMax / 2) {
      halfSaid = true;
      say("ADMIRAL", "That was a load-bearing wall.");
    }
    if (fortressHp <= 0) {
      collapseT = 0;
      o.sound?.("crash");
      end("victory");
    }
  };

  const end = (out: Outcome) => {
    if (outcome) return;
    outcome = out;
    outcomeAt = performance.now();
    if (out === "victory") {
      say("VIBEY", "The Ice Fortress is down! Vibe City stays loud!");
      o.sound?.("cheer");
    } else if (out === "frozen") {
      say("ADMIRAL", "Frozen solid. Lovely and quiet. Until next time.");
      o.sound?.("freeze");
    } else {
      say("VIBEY", "They're pulling back! The forts held!");
      o.sound?.("cheer");
    }
  };

  const payOut = () => {
    if (paid || wid < 0) return;
    if (kos === 0 && fortressHits === 0) return;
    const key = "city.snowWarPaid";
    try {
      if (localStorage.getItem(key) === String(wid)) return;
      localStorage.setItem(key, String(wid));
    } catch { /* private mode: pay anyway */ }
    const bonus = outcome === "victory" ? 20 : outcome === "held" ? 10 : 3;
    const n = Math.min(15, kos) + Math.min(10, Math.floor(fortressHits / 4)) + bonus;
    paid = n;
    o.earn(n, outcome === "victory" ? "Snow War won! The Ice Fortress fell." : outcome === "held" ? "Snow War: the forts held." : "Snow War: thanks for fighting.");
  };

  /** One step of the battle. `ff` is a fast-forward: no shots fly, frost lands at once. */
  const simulate = (dt: number, bt: number, ff: boolean) => {
    const q = outcome ? 0 : quota(bt);
    const tgt = fortTarget();
    const retreat = !!outcome || bt >= BATTLE_S;
    for (const u of units) {
      if (!u.out) {
        if (retreat || u.i >= q) continue;
        const start = waveStartFor(u.i) + (u.i % 8) * 0.7;
        if (bt < start) continue;
        if (u.koAt > -50 && bt - u.koAt < RESPAWN_S) continue;
        if (bt > BATTLE_S - 20 && u.koAt > -50) continue;
        Object.assign(u, { out: true, hp: UNIT_HP, x: FX - 1.2, z: Z + (hash(u.i, 7) - 0.5) * 2, down: 0, downT: 0, flinch: 0 });
      }
      u.cool -= dt;
      u.throwT = u.throwT > 0 ? u.throwT + dt / 0.45 : 0;
      if (u.throwT >= 1) u.throwT = 0;
      u.flinch = Math.max(0, u.flinch - dt * 3);
      if (u.downT > 0) {
        u.downT -= dt;
        u.down = Math.min(1, u.down + dt * 5);
        u.walk = 0;
        if (u.downT <= 0) {
          // Poof: off home to the fortress, to try again later.
          if (!ff) shots.puff(u.x, 0.5, u.z, 1.2);
          u.out = false;
          u.down = 0;
        }
        continue;
      }
      u.down = Math.max(0, u.down - dt * 3);
      if (outcome === "victory") {
        // Flat out in the snow, all of them.
        u.downT = 2 + hash(u.i, 99) * 2;
        u.koAt = bt + 999;
        continue;
      }
      let goalX: number;
      let goalZ = u.lane;
      let fortIdx = -1;
      if (retreat) goalX = FX + 2;
      else if (tgt >= 0) {
        fortIdx = tgt;
        goalX = FIELD.forts[tgt] + u.hold;
      } else goalX = FIELD.lineX - 4;
      // Keep clear of fort walls still standing between here and there.
      for (let f = 0; f < FIELD.forts.length; f++) {
        const fx = FIELD.forts[f];
        if (Math.abs(u.x - fx) < 3.5 && frost[f] < 1) {
          const side = fortSide(f);
          goalZ = Z - side * (FIELD.half - 2.2);
        }
      }
      const dx = goalX - u.x;
      const step = Math.min(Math.abs(dx), u.pace * dt);
      const moving = Math.abs(dx) > 0.3;
      if (moving) u.x += Math.sign(dx) * step;
      u.z += (goalZ - u.z) * Math.min(1, dt * 0.8);
      u.walk += ((moving ? 1 : 0) - u.walk) * Math.min(1, dt * 5);
      u.phase += (moving ? step / 0.18 : dt * 0.5);
      const want = retreat ? Math.PI / 2 : -Math.PI / 2;
      u.yaw += (want - u.yaw) * Math.min(1, dt * 4);
      if (!retreat && tgt < 0 && u.x < FIELD.lineX) {
        plazaLost = true;
        end("frozen");
      }
      if (retreat) {
        if (u.x > FX + 1) u.out = false;
        continue;
      }
      if (u.cool <= 0) {
        u.cool = 1.8 + hash(u.i, u.shots) * 1.4;
        const dme = Math.hypot(me.x - u.x, me.z - u.z);
        const meAhead = me.x < u.x + 2 && Math.abs(me.y - o.groundAt(u.x, u.z, 1)) < 6;
        if (!ff && !peaceful && dme < PLAYER_RANGE && meAhead && hash(u.shots, u.i + 50) < 0.55) {
          fire(u, me.x, me.y + 1.0, me.z, ff, -1);
        } else if (fortIdx >= 0 && Math.abs(dx) < 1) {
          const fz = Z + fortSide(fortIdx) * (FIELD.half - 3.7);
          fire(u, FIELD.forts[fortIdx] + 0.3, 1.2, fz, ff, fortIdx);
        } else if (tgt < 0 && !ff) {
          // No forts left: they fire at the plaza as they go.
          fire(u, u.x - 12, 0.3, u.z, ff, -1);
        }
      }
    }
    if (!outcome && standing() === 0 && plazaLost) end("frozen");
    // The Admiral, from wave 3, lobs triples at you.
    admCool -= dt;
    if (!ff && !peaceful && !outcome && bt >= WAVES[2].at && bt < BATTLE_S && admCool <= 0) {
      admCool = 2.6;
      const d = Math.hypot(me.x - FX, me.z - Z);
      if (d < 42 && me.x < FX) {
        for (let k = -1; k <= 1; k++) {
          v3.set(FX - 0.4, KEEP_TOP + 1.2, Z);
          const v = aimAt(v3, v3b.set(me.x, me.y + 1, me.z + k * 1.4), 27);
          if (v) shots.throwBall(v3, v, "fw:me", 9);
        }
        admTalk = Math.max(admTalk, 0.4);
        o.sound?.("throw");
      }
    }
  };

  const fastForward = (bt: number) => {
    const step = 0.25;
    for (let t = 0; t < bt; t += step) simulate(step, t, true);
  };

  // ---- Shots landing -----------------------------------------------------------------------
  const shotHit = (b: Ball): boolean => {
    if (b.owner.startsWith("fw:fort:")) {
      const f = Number(b.owner.slice(8));
      for (const bx of fortBoxes[f] ?? []) {
        if (b.x > bx.minX - 0.2 && b.x < bx.maxX + 0.2 && b.z > bx.minZ - 0.2 && b.z < bx.maxZ + 0.2 && b.y < bx.maxY + 0.3) {
          if (frost[f] < 1) {
            frost[f] = Math.min(1, frost[f] + FROST_HIT);
            if (frost[f] >= 1) {
              o.sound?.("freeze");
              say("VIBEY", f < 2 ? "We lost a fort! Fall back to the next one!" : "The last fort's frozen! Don't let them reach the plaza!");
            }
          }
          shots.puff(b.x, b.y, b.z, 0.7);
          return true;
        }
      }
    }
    // You.
    if (frozenS <= 0) {
      const dx = b.x - me.x;
      const dz = b.z - me.z;
      const dy = b.y - me.y;
      if (dx * dx + dz * dz < 0.6 * 0.6 && dy > -0.2 && dy < 2.0) {
        frozenS = rideIdx >= 0 ? 0.9 : 1.6;
        if (rideIdx >= 0) sleds[rideIdx].s.speed *= 0.35;
        shots.puff(b.x, b.y, b.z, 1.1);
        o.sound?.("freeze");
        o.onSplat(new THREE.Vector3(b.vx, 0, b.vz).normalize());
        return true;
      }
    }
    // Walls of the crew forts stop shots aimed at you too.
    for (const fb of fortBoxes) for (const bx of fb) {
      if (b.x > bx.minX && b.x < bx.maxX && b.z > bx.minZ && b.z < bx.maxZ && b.y < bx.maxY) {
        shots.puff(b.x, b.y, b.z, 0.6);
        return true;
      }
    }
    return false;
  };

  // ---- Drawing ------------------------------------------------------------------------------
  const base = new THREE.Matrix4();
  const tmp = new THREE.Matrix4();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const drawUnits = (time: number) => {
    let n = 0;
    for (const u of units) {
      const P = poses[u.i];
      if (!u.out) {
        P.y = -999;
        for (const g of gear) g.mesh.setMatrixAt(u.i, zero);
        continue;
      }
      n++;
      const gy = Math.max(0, o.groundAt(u.x, u.z, 1)) + 0.05;
      P.x = u.x;
      P.y = gy;
      P.z = u.z;
      P.yaw = u.yaw + Math.sin(time * 1.3 + u.i) * 0.08 * (1 - u.walk);
      P.walk = u.walk;
      P.phase = u.phase;
      P.down = Math.max(u.down, u.flinch * 0.35);
      P.throwT = 0;
      P.color = FROST_SCARF;
      P.crown = false;
      P.scale = 1.05;
      // Gear rides the body exactly as the flock composes it.
      const roll = Math.sin(P.phase) * 0.14 * P.walk;
      const hop = Math.abs(Math.sin(P.phase)) * 0.05 * P.walk;
      eul.set(P.down * 1.35, P.yaw, roll * (1 - P.down), "YXZ");
      qq.setFromEuler(eul);
      vv.set(P.x, P.y + hop + P.down * 0.32, P.z);
      ss.setScalar(P.scale);
      base.compose(vv, qq, ss);
      // The blaster kicks back when it fires.
      const kick = u.throwT > 0 ? Math.sin(u.throwT * Math.PI) * 0.12 : 0;
      gear.forEach((g, gi) => {
        tmp.copy(g.local);
        if ((gi === 2 || gi === 3) && kick) tmp.premultiply(new THREE.Matrix4().makeTranslation(0, 0, -kick));
        g.mesh.setMatrixAt(u.i, tmp.premultiply(base));
      });
    }
    // The Admiral on the keep.
    const A = poses[ADM];
    const showAdm = collapseT < 0 || collapseT < 4;
    if (showAdm) {
      A.x = FX + 0.7;
      A.z = Z;
      A.y = collapseT >= 0 ? Math.max(0.05, KEEP_TOP - collapseT * collapseT * 4) : KEEP_TOP;
      A.yaw = -Math.PI / 2 + Math.sin(time * 0.6) * 0.25;
      A.walk = 0;
      A.down = collapseT >= 0 ? Math.min(1, collapseT * 1.5) : admFlinch * 0.3;
      A.throwT = 0;
      A.color = 0xffffff;
      A.crown = false;
      A.scale = 1.6;
      A.talk = admTalk > 0 ? Math.abs(Math.sin(time * 13)) * 0.9 : 0;
      A.nod = admTalk > 0 ? Math.sin(time * 3) * 0.08 : 0;
      admiral.visible = true;
      admiral.position.set(A.x, A.y + A.down * 0.32 * A.scale, A.z);
      admiral.rotation.set(0, 0, 0);
      admiral.rotation.order = "YXZ";
      admiral.rotation.y = A.yaw;
      admiral.rotation.x = A.down * 1.35;
      admiral.scale.setScalar(A.scale);
    } else {
      A.y = -999;
      admiral.visible = false;
    }
    for (const g of gear) {
      g.mesh.count = MAX_UNITS;
      g.mesh.instanceMatrix.needsUpdate = true;
    }
    flock.draw(poses, MAX_UNITS + 1);
    return n;
  };

  const drawFortress = (dt: number) => {
    const frac = fortressHp / fortressMax;
    const gone = Math.round((1 - frac) * fallOrder.length * 0.75);
    fallOrder.forEach((bi, k) => {
      const fb = fortressBlocks[bi];
      if (collapseT >= 0) {
        // Shatter: every block flies apart and sinks into the snow.
        const t = collapseT;
        vv.copy(fb.base).addScaledVector(fb.fly, t * 0.8);
        vv.y = Math.max(-1.2, fb.base.y + fb.fly.y * t - 9 * t * t);
        qq.setFromEuler(eul.set(fb.spin.x * t, fb.spin.y * t, fb.spin.z * t));
        ss.set(1.2, 0.85, 0.95).multiplyScalar(Math.max(0.01, 1 - t * 0.25));
        mtx.compose(vv, qq, ss);
        fortressMesh.setMatrixAt(bi, mtx);
      } else if (k < gone) {
        // Knocked loose: tipped over at the foot of the wall.
        vv.set(fb.base.x - 1.1 - (k % 3) * 0.3, 0.3, fb.base.z + ((k * 7) % 5 - 2) * 0.2);
        qq.setFromEuler(eul.set(0.4 + (k % 4) * 0.2, k, 0.6));
        ss.set(1.0, 0.6, 0.8);
        mtx.compose(vv, qq, ss);
        fortressMesh.setMatrixAt(bi, mtx);
      } else fortressMesh.setMatrixAt(bi, fb.m);
    });
    fortressMesh.instanceMatrix.needsUpdate = true;
    towers.forEach((t, i) => {
      const s = i === 0 ? -1 : 1;
      if (collapseT >= 0) {
        t.rotation.x = Math.min(Math.PI / 2.1, collapseT * collapseT * 0.8) * -s;
        t.position.y = -Math.min(2.5, collapseT * 0.6);
      } else {
        t.rotation.x = (1 - frac) * 0.08 * -s;
        t.position.y = 0;
      }
    });
    if (collapseT >= 0) collapseT += dt;
  };

  const drawSleds = (dt: number) => {
    for (let i = 0; i < sleds.length; i++) {
      const sl = sleds[i];
      const visible = group.visible || i === rideIdx;
      sl.mesh.group.visible = visible;
      if (!visible) continue;
      if (i !== rideIdx) {
        // Parked: settle onto whatever is under it.
        sl.s.y = Math.max(0, o.groundAt(sl.s.x, sl.s.z, sl.s.y + 0.6));
        sl.s.bank *= 0.9;
      }
      sl.mesh.group.position.set(sl.s.x, sl.s.y, sl.s.z);
      sl.mesh.group.rotation.set(0, 0, 0);
      sl.mesh.group.rotation.order = "YXZ";
      sl.mesh.group.rotation.y = sl.s.yaw;
      sl.mesh.group.rotation.z = -sl.s.bank;
      sl.mesh.group.rotation.x = sl.s.air ? -Math.max(-0.25, Math.min(0.3, sl.s.vy * 0.04)) : 0;
      sl.track += sl.s.speed * dt * 0.6;
      sl.mesh.setTrack(sl.track);
    }
  };

  const stepSpray = (dt: number) => {
    const sl = rideIdx >= 0 ? sleds[rideIdx] : null;
    if (sl && Math.abs(sl.s.speed) > 3 && !sl.s.air) {
      sprayNext -= dt * Math.abs(sl.s.speed) * 3;
      while (sprayNext < 0) {
        sprayNext += 1;
        let k = 0;
        for (let i = 0; i < SPRAY; i++) if (sprayAge[i] > sprayAge[k]) k = i;
        const back = -1.4;
        sprayPos[k * 3] = sl.s.x + Math.sin(sl.s.yaw) * back + (Math.random() - 0.5) * 0.5;
        sprayPos[k * 3 + 1] = sl.s.y + 0.2;
        sprayPos[k * 3 + 2] = sl.s.z + Math.cos(sl.s.yaw) * back + (Math.random() - 0.5) * 0.5;
        sprayVel[k * 3] = -Math.sin(sl.s.yaw) * 2 + (Math.random() - 0.5) * 2;
        sprayVel[k * 3 + 1] = 2 + Math.random() * 2.5;
        sprayVel[k * 3 + 2] = -Math.cos(sl.s.yaw) * 2 + (Math.random() - 0.5) * 2;
        sprayAge[k] = 0;
      }
    }
    for (let i = 0; i < SPRAY; i++) {
      if (sprayAge[i] > 1) {
        sprayPos[i * 3 + 1] = -999;
        continue;
      }
      sprayAge[i] += dt;
      sprayVel[i * 3 + 1] -= 9 * dt;
      sprayPos[i * 3] += sprayVel[i * 3] * dt;
      sprayPos[i * 3 + 1] += sprayVel[i * 3 + 1] * dt;
      sprayPos[i * 3 + 2] += sprayVel[i * 3 + 2] * dt;
    }
    (sprayGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  };

  const api: SnowWar = {
    group,
    update(dt, ctx) {
      me.copy(ctx.me);
      peers = ctx.peers;
      const now = ctx.nowMs;
      const time = now / 1000;
      clock = warClock(now, offsetMs);
      const on = clock.phase !== "quiet";
      if (clock.id !== wid) {
        reset(clock.id);
        if (clock.phase === "battle" && clock.battleT > 2) fastForward(clock.battleT);
        if (clock.phase === "wrap") {
          fastForward(BATTLE_S);
          if (!outcome) end(outcomeOf(fortressHp, standing(), plazaLost));
        }
      }
      // The street snows in over twelve seconds and thaws over the last ten.
      const want = clock.phase === "quiet" ? 0 : clock.phase === "wrap" && clock.left < 10 ? clock.left / 10 : 1;
      rise += (want - rise) * Math.min(1, dt * (want > rise ? 0.35 : 1));
      if (!on && rise < 0.01) rise = 0;
      group.visible = rise > 0.005;
      if (group.visible !== closed) {
        closed = group.visible;
        o.closeStreet(closed);
      }
      frozenS = Math.max(0, frozenS - dt);
      iceBlock.visible = frozenS > 0 && group.visible;
      if (iceBlock.visible) {
        iceBlock.position.set(me.x, me.y + 0.95, me.z);
        const k = Math.min(1, frozenS * 3);
        iceBlock.scale.set(k, k, k);
        if (frozenS < dt * 1.5) o.sound?.("thaw");
      }
      drawSleds(dt);
      stepSpray(dt);
      if (!group.visible) {
        // Between wars: if you rode off on one, it is yours till you get off.
        if (rideIdx < 0 && clock.phase === "quiet") parkAll();
        lastTime = time;
        return;
      }
      ground.position.y = -0.55 * (1 - rise);
      field.scale.y = 1;
      // Forts and the fortress grow out of the snow as the warning runs.
      const build = clock.phase === "warning" ? Math.min(1, clock.t / 30) : clock.phase === "wrap" ? Math.max(0, Math.min(1, clock.left / 8)) : 1;
      fortMesh.position.y = -1.95 * (1 - build);
      fortressMesh.position.y = -3.8 * (1 - build);
      towers.forEach((t) => (t.scale.y = Math.max(0.02, build)));
      flags.forEach((f, i) => {
        f.visible = build > 0.6;
        f.rotation.y = Math.sin(time * 2.2 + i) * 0.18;
      });

      // Snowfall.
      const fall = dt * 1.6;
      for (let i = 0; i < flakeN; i++) {
        let y = flakePos[i * 3 + 1] - fall * (0.7 + (i % 5) * 0.12);
        if (y < 0) y += 22;
        flakePos[i * 3 + 1] = y;
        flakePos[i * 3] += Math.sin(time * 0.7 + i) * dt * 0.3;
      }
      (flakeGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      flakeMat.opacity = Math.min(1, rise);

      // Lines.
      if (clock.phase === "warning") {
        while (saidWarn < LINES.warn.length && clock.t >= LINES.warn[saidWarn].at) {
          const l = LINES.warn[saidWarn++];
          if (clock.t - l.at < 8) say(l.who, l.text);
        }
      }
      if (clock.phase === "battle") {
        while (saidBattle < LINES.battle.length && clock.t >= LINES.battle[saidBattle].at) {
          const l = LINES.battle[saidBattle++];
          if (clock.t - l.at < 8 && !outcome) {
            say(l.who, l.text);
            if (l.at > 1) o.sound?.("horn");
          }
        }
        if (saidBattle === 1 && clock.t < 2) o.sound?.("horn");
        simulate(Math.min(dt, 0.1), clock.battleT, false);
        if (!outcome && clock.left < 0.5) end(outcomeOf(fortressHp, standing(), plazaLost));
      }
      if (clock.phase === "wrap") {
        if (!outcome) end(outcomeOf(fortressHp, standing(), plazaLost));
        simulate(Math.min(dt, 0.1), clock.battleT, false);
        payOut();
      }
      admTalk = Math.max(0, admTalk - dt);
      admFlinch = Math.max(0, admFlinch - dt * 2);

      shots.update(Math.min(dt, 0.1), o.groundAt, shotHit);
      drawUnits(time);
      drawFortress(Math.min(dt, 0.1));
      // Frost shells.
      frost.forEach((f, i) => {
        const sh = shells[i];
        const k = clock.phase === "warning" ? 0 : f;
        sh.visible = k > 0.02 && build > 0.2;
        sh.scale.y = Math.max(0.001, k);
        sh.position.y = (2.2 * k) / 2 + fortMesh.position.y;
        if (k >= 1 && !shellsShown[i]) shellsShown[i] = true;
      });
      lastTime = time;
      void lastTime;
    },
    aim(out) {
      if (!group.visible) return;
      for (const u of units) if (u.out && u.downT <= 0) out.push({ x: u.x, y: Math.max(0, o.groundAt(u.x, u.z, 1)) + 0.6, z: u.z, vx: u.walk * -u.pace });
      if (clock.phase === "battle" && fortressHp > 0) {
        out.push({ x: FX - 0.2, y: 1.6, z: Z + 2.6 });
        out.push({ x: FX - 0.2, y: 1.6, z: Z - 2.6 });
        out.push({ x: FX + 0.7, y: KEEP_TOP + 1.2, z: Z });
      }
    },
    hit(b, mine) {
      if (!group.visible) return false;
      for (const u of units) {
        if (!u.out || u.downT > 0) continue;
        const gy = Math.max(0, o.groundAt(u.x, u.z, 1));
        const dx = b.x - u.x;
        const dz = b.z - u.z;
        if (dx * dx + dz * dz < 0.55 * 0.55 && b.y > gy - 0.1 && b.y < gy + 1.35) return knock(u, 1, mine);
      }
      // The Admiral.
      if (collapseT < 0) {
        const dx = b.x - (FX + 0.7);
        const dz = b.z - Z;
        const dy = b.y - KEEP_TOP;
        if (dx * dx + dz * dz < 0.85 * 0.85 && dy > -0.2 && dy < 2.2) {
          admFlinch = 1;
          shots.puff(b.x, b.y, b.z, 0.9);
          if (mine && Math.random() < 0.35 && !outcome) say("ADMIRAL", ["Unacceptable.", "That was my good coat.", "You will regret that, eventually.", "Frostwing! Did you see that?"][Math.floor(Math.random() * 4)]);
          hitFortress(1, mine);
          return true;
        }
      }
      // The fortress walls.
      if (fortressHp > 0 && fortressMesh.position.y > -1) {
        for (const bx of fortressBoxes) {
          if (b.x > bx.minX - 0.15 && b.x < bx.maxX + 0.15 && b.z > bx.minZ && b.z < bx.maxZ && b.y < bx.maxY) {
            shots.puff(b.x, b.y, b.z, 0.9);
            hitFortress(1, mine);
            return true;
          }
        }
      }
      // Crew forts stop a ball (cover works both ways).
      for (const fb of fortBoxes) for (const bx of fb) {
        if (b.x > bx.minX && b.x < bx.maxX && b.z > bx.minZ && b.z < bx.maxZ && b.y < bx.maxY + fortMesh.position.y) return true;
      }
      return false;
    },
    shotTargets() {
      const out: Array<{ x: number; y: number; z: number; hit(kind: string): void }> = [];
      if (!group.visible || clock.phase !== "battle") return out;
      for (const u of units) {
        if (!u.out || u.downT > 0) continue;
        if (Math.hypot(u.x - me.x, u.z - me.z) > 45) continue;
        out.push({ x: u.x, y: 0, z: u.z, hit: () => knock(u, UNIT_HP, true) });
      }
      frost.forEach((f, i) => {
        if (f <= 0) return;
        const fz = Z + fortSide(i) * (FIELD.half - 3.7);
        out.push({
          x: FIELD.forts[i], y: 0.3, z: fz,
          hit: (kind) => {
            // Paint and water thaw the ice (the crew's whole trick in the show).
            const k = kind === "paint" || kind === "water" ? 0.12 : 0.04;
            frost[i] = Math.max(0, frost[i] - k);
            shots.puff(FIELD.forts[i], 1, fz, 1);
            if (frost[i] < 1 && shellsShown[i]) {
              shellsShown[i] = false;
              say("VIBEY", "The fort's thawing out! Keep it coming!");
              o.sound?.("thaw");
            }
          },
        });
      });
      if (fortressHp > 0) out.push({ x: FX - 0.5, y: 0.5, z: Z, hit: (kind) => hitFortress(kind === "paint" ? 2 : 1, true) });
      return out;
    },
    active: () => group.visible,
    inZone: (p) => group.visible && inField(p.x, p.z, 4) && p.y < 12,
    near(p) {
      if (rideIdx >= 0) return false;
      return sleds.some((sl) => sl.mesh.group.visible && Math.hypot(sl.s.x - p.x, sl.s.z - p.z) < 2.6 && Math.abs(sl.s.y - p.y) < 1.5);
    },
    board(p) {
      if (rideIdx >= 0) return null;
      let best = -1;
      let bd = 2.6;
      sleds.forEach((sl, i) => {
        const d = Math.hypot(sl.s.x - p.x, sl.s.z - p.z);
        if (sl.mesh.group.visible && d < bd && Math.abs(sl.s.y - p.y) < 1.5) {
          bd = d;
          best = i;
        }
      });
      if (best < 0) return null;
      rideIdx = best;
      const s = sleds[best].s;
      s.speed = 0;
      o.sound?.("engine");
      return { x: s.x, y: s.y + RIDER_Y, z: s.z, yaw: s.yaw };
    },
    riding: () => rideIdx >= 0,
    ride(dt, input) {
      const sl = sleds[rideIdx];
      if (!sl) return { x: me.x, y: me.y, z: me.z, yaw: 0, speed: 0, bumped: 0 };
      const thaw = frozenS > 0 ? { throttle: 0, steer: 0, hop: false } : input;
      const r = stepSnowmobile(sl.s, thaw, Math.min(dt, 0.1), o.groundAt, o.blocked);
      if (r.bumped > 6) o.sound?.("crash");
      return { x: sl.s.x, y: sl.s.y + RIDER_Y, z: sl.s.z, yaw: sl.s.yaw, speed: sl.s.speed, bumped: r.bumped };
    },
    dismount() {
      const sl = sleds[rideIdx];
      rideIdx = -1;
      if (!sl) return null;
      sl.s.speed = 0;
      const side = sl.s.yaw + Math.PI / 2;
      return { x: sl.s.x + Math.sin(side) * 1.3, y: sl.s.y + 0.1, z: sl.s.z + Math.cos(side) * 1.3 };
    },
    frozen: () => frozenS,
    pushOut(p) {
      if (!group.visible || fortMesh.position.y < -1) return;
      for (const fb of fortBoxes) for (const bx of fb) {
        if (p.y > bx.maxY - 0.2) continue;
        if (p.x > bx.minX - 0.3 && p.x < bx.maxX + 0.3 && p.z > bx.minZ - 0.3 && p.z < bx.maxZ + 0.3) {
          const l = p.x - (bx.minX - 0.3);
          const r = bx.maxX + 0.3 - p.x;
          const n = p.z - (bx.minZ - 0.3);
          const s = bx.maxZ + 0.3 - p.z;
          const m = Math.min(l, r, n, s);
          if (m === l) p.x = bx.minX - 0.3;
          else if (m === r) p.x = bx.maxX + 0.3;
          else if (m === n) p.z = bx.minZ - 0.3;
          else p.z = bx.maxZ + 0.3;
        }
      }
      if (fortressHp > 0 && collapseT < 0) {
        for (const bx of fortressBoxes.slice(0, 2)) {
          if (p.y < bx.maxY && p.x > bx.minX - 0.3 && p.x < bx.maxX + 0.3 && p.z > bx.minZ && p.z < bx.maxZ) p.x = p.x < FX ? bx.minX - 0.3 : bx.maxX + 0.3;
        }
      }
    },
    hud() {
      const cap = caption && performance.now() - caption.at < 7000 ? caption : null;
      return {
        phase: clock.phase,
        id: clock.id,
        left: clock.left,
        untilNext: clock.untilNext,
        wave: clock.wave,
        waveName: clock.wave >= 0 ? WAVES[clock.wave].name : "",
        forts: frost.slice(),
        fortress: fortressHp / fortressMax,
        kos,
        squad: units.filter((u) => u.out && u.downT <= 0).length,
        outcome,
        caption: cap,
        nearSled: api.near(me),
        riding: rideIdx >= 0,
        inField: inField(me.x, me.z, 6),
        frozen: frozenS,
        paid,
        endedAgo: outcome ? Math.floor((performance.now() - outcomeAt) / 1000) : -1,
      };
    },
    seek(what) {
      offsetMs = forceOffset(Date.now(), what);
      wid = -1;
      // A script wants a frame now, not after the snow has eased in.
      rise = 1;
    },
    hurtFortress: (n) => hitFortress(n, true),
    peace: (on) => {
      peaceful = on;
    },
    debug: () => ({
      clock,
      offsetMs,
      units: units.filter((u) => u.out).map((u) => ({ i: u.i, x: +u.x.toFixed(1), z: +u.z.toFixed(1), hp: u.hp, down: u.downT > 0 })),
      frost: frost.map((f) => +f.toFixed(2)),
      fortressHp,
      fortressMax,
      outcome,
      kos,
      fortressHits,
      riding: rideIdx,
      peers,
      sleds: sleds.map((s) => ({ x: +s.s.x.toFixed(1), z: +s.s.z.toFixed(1), speed: +s.s.speed.toFixed(1) })),
    }),
    dispose() {
      if (closed) o.closeStreet(false);
      o.scene.remove(group);
      flock.dispose();
      shots.dispose();
      for (const t of trash) t.dispose();
      group.traverse((c) => {
        const m = c as THREE.Mesh;
        if (m.isMesh) m.geometry?.dispose();
      });
    },
  };
  return api;
}
