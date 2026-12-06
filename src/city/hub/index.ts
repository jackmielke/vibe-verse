/**
 * Dude Heaven: the entertainment hub in Vibe City.
 *
 * A five-level black building on block (6, 5), across the street from Vibe
 * Heights, that is all lit from inside by neon lines, lanterns and big
 * spotted mushroom lamps (Jack: "dark and moody... sensorial"). The Grand
 * Lobby has the directory, the video wall, the front desk, the Hall of Fame,
 * Fade Street Barbers and the VR lab; an elevator goes up to the bar and
 * stage, the gym, the game room and the courts on the roof.
 *
 * What you can do, all of it E (or the pill) and then Space or the big button:
 *
 *   - ride the elevator, or let the directory send you
 *   - order a drink at the bar (soft, GTA Junior), sit on a stool or in a booth
 *   - watch the house band, The Night Shift, or get up on stage and shred
 *   - drop the beat at the DJ booth
 *   - squat, press, curl, sprint: tap in the green, get visibly pumped
 *   - play 8-Ball (the real 8-Ball Club, in a cabinet) or ping pong against Spin
 *   - the rooftop shootout, or a full 3v3 of Vibe Hoops from the scorer's table
 *   - sit in a barber's chair, pick a cut and listen to them talk
 *   - suit up in the VR lab and run the orb arena under the street
 *
 * The building is `build.ts`, the games are pure state machines in
 * `games.ts`, the words are `data.ts`, the people are folk (`folk.ts`) and
 * the HUD is `HubHud.tsx`. Nothing here calls a model. Coins are capped at
 * 150 a day per device (localStorage `city.hub`).
 */
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";
import type { Bench } from "@/city/seats";
import { HELD_PHASE, cityBeats, createDancePose, resetDancePose, setArm, setLeg, DANCES } from "@/components/city/dances";
import { createDanceCrowd, type CrowdSpot, type DanceCrowd } from "@/components/city/danceCrowd";
import { buildProceduralPilot, type ProceduralPilot } from "@/components/city/proceduralPilot";
import { buildBand } from "@/city/concert/band";
import { createConcertMusic } from "@/city/concert/music";
import { SET_BARS, showAt, type ShowState } from "@/city/concert/show";
import { findHands } from "@/city/nightMarket";
import { createHubAudio } from "./audio";
import { buildHub } from "./build";
import { BARTENDER_LINES, BARBER_TALK, CUTS, DRINKS, HOUSE_BAND, HOUSE_ROSTER, type Cut, type Drink } from "./data";
import {
  ORB_REACH, PONG_TO, SET_REPS, chargeAt, idealPower, SWEET, newOrbRun, newPong, newShootout, newWorkout,
  orbCoins, pongBall, pongCoins, pressWorkout, rand, releaseShot, repCurve, setPump, shootoutCoins, startCharge, stepOrbRun, stepPong,
  stepShootout, stepWorkout, swingPong, workoutCoins, PUMP_DECAY, ballPath,
  type OrbRun, type Pong, type Shootout, type ShotResult, type Workout,
} from "./games";
import {
  BAG, BALLS_PER_SPOT, BARBER_CHAIRS, C, COIN_CAP, DANCE, DIRECTORY, DJ, FLOORS, GYM, HALF, HOLO, HOOP_E, LIFT_NAMES, LIFT_SPOT, ORDER, POD_R, POOL, POOL_TABLES,
  PONG, PONG_TABLES, RACK, REACH, RIM_Y, ROOF_Y, SCORER, SHOOT_SECONDS, SHOOT_SPOTS, SPAWN, STAGE, VR_PODS, VR_SECONDS, floorAt, floorByKey,
  inHolo, insideHub, onRoof, type FloorKey, type GymStation, type Lift,
} from "./layout";

export { HUB_RESERVE, HAVEN } from "./layout";
export { HUB_FOLK } from "./folk";

export type HubMode = "walk" | "lift" | "bar" | "barber" | "gym" | "shoot" | "pong" | "vr" | "stage";

export interface HubUi {
  near: { id: string; label: string; emoji: string } | null;
  mode: HubMode;
  floor: FloorKey | null;
  /** The elevator: which floor you are on, and whether the car is moving. */
  lift: { from: FloorKey; riding: FloorKey | null; t: number } | null;
  bar: { served: Drink | null; line: string } | null;
  barber: { phase: "menu" | "cutting" | "done"; cut: Cut | null; line: string; t: number } | null;
  gym: {
    lift: Lift; name: string; reps: number; target: number; clean: number; needle: number; zone: { c: number; half: number };
    last: Workout["last"]; done: boolean; dist: number; speed: number; goal: number; elapsed: number; coins: number; best: number;
  } | null;
  shoot: { spot: number; ball: number; score: number; made: number; clock: number; charge: number; ideal: number; sweet: number; done: boolean; last: ShotResult | null; money: boolean; coins: number; best: number } | null;
  pong: { you: number; them: number; call: string; done: boolean; to: number; rally: number; incoming: number; coins: number } | null;
  vr: { phase: "suit" | "run" | "done"; clock: number; score: number; hits: number; collected: number; buzz: number; coins: number; best: number } | null;
  stage: { song: string; soloing: boolean; inBreak: boolean; t: number } | null;
  nowPlaying: { band: string; title: string; inBreak: boolean } | null;
  pump: number;
  freshCut: boolean;
  drink: Drink | null;
}

export interface Hub {
  group: THREE.Group;
  boxes: WorldBox[];
  benches: Bench[];
  snowMaterials: THREE.Material[];
  textures: THREE.Texture[];
  /** Outside the front doors, facing in: "take me to Dude Heaven". */
  entrance: THREE.Vector3;
  /** `?spawn=hub`: just inside the doors. */
  spawn: THREE.Vector3;
  spawnYaw: number;
  /** Inside the walls (the chase camera comes in close, the weather stops). */
  indoors(p: THREE.Vector3): boolean;
  /** Anywhere the building owns: inside, the roof, the VR arena (the city's music stays out). */
  contains(p: THREE.Vector3): boolean;
  inHolo(p: THREE.Vector3): boolean;
  near(p: THREE.Vector3): HubUi["near"];
  /** E. Returns false if there was nothing to do. */
  act(p: THREE.Vector3): boolean;
  /** The game button (Space, a tap): down and up. */
  press(): void;
  release(): void;
  /** A choice from a menu: a floor, a drink, a cut. */
  pick(id: string): void;
  /** Leave whatever you are doing. */
  close(): void;
  /** Jump straight to a floor (the HUD's directory, scripts). */
  goFloor(k: FloorKey): void;
  ui(): HubUi;
  /** The held pose the city should play, or null. */
  pose(): string | null;
  /** Which way the body faces while held, or null. */
  facing(): number | null;
  /** 0..1: how pumped you are from the gym. The city widens your shoulders. */
  pump(): number;
  /** 0..1 camera shake (the haptic suit). */
  shake(): number;
  cameraShot(aspect: number): { eye: THREE.Vector3; look: THREE.Vector3; fov: number } | null;
  /**
   * Advance everything. Returns where the player's feet must be this frame
   * (held at a station, or sent somewhere), or null to leave them to physics.
   */
  update(dt: number, player: THREE.Vector3, o: { night: boolean; muted: boolean; yaw: number; hands: THREE.Object3D | null; handsVisible: boolean }): THREE.Vector3 | null;
  setMuted(m: boolean): void;
  dispose(): void;
}

export interface HubOpts {
  lowDetail?: boolean;
  /** Pay coins (already capped here). */
  earn?: (n: number, why: string) => void;
  /** Open one of the arcade's games over the city: "pool" or "hoops". */
  openGame?: (key: "pool" | "hoops") => void;
  /** A one-line note for the player (quiet toast). */
  say?: (text: string) => void;
}

const L = (lx: number, y: number, lz: number) => new THREE.Vector3(C.x + lx, y, C.z + lz);

/* ------------------------------------------------------------------ */
/* Coins and bests, per device                                         */
/* ------------------------------------------------------------------ */

const STORE = "city.hub";
interface Saved { day: string; coins: number; best: Record<string, number> }
function loadSaved(): Saved {
  const day = new Date().toISOString().slice(0, 10);
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || "{}") as Partial<Saved>;
    return { day, coins: s.day === day ? s.coins ?? 0 : 0, best: s.best ?? {} };
  } catch {
    return { day, coins: 0, best: {} };
  }
}
function save(s: Saved) {
  try { localStorage.setItem(STORE, JSON.stringify(s)); } catch { /* private mode */ }
}

/* ------------------------------------------------------------------ */
/* Where things are                                                    */
/* ------------------------------------------------------------------ */

type SpotKind = "lift" | "directory" | "chair" | "pod" | "order" | "dj" | "stage" | "gym" | "bag" | "pool" | "pong" | "rack" | "scorer";
interface Spot { id: string; kind: SpotKind; floor: FloorKey; x: number; z: number; y: number; r: number; label: string; emoji: string; idx: number }

function spots(): Spot[] {
  const out: Spot[] = [];
  const y = (k: FloorKey) => floorByKey(k).y;
  for (const f of FLOORS) out.push({ id: `lift-${f.key}`, kind: "lift", floor: f.key, x: LIFT_SPOT.x, z: LIFT_SPOT.z, y: f.y, r: 1.9, label: "Take the elevator", emoji: "🛗", idx: 0 });
  out.push({ id: "directory", kind: "directory", floor: "lobby", x: DIRECTORY.x, z: DIRECTORY.z - 1.0, y: y("lobby"), r: 1.5, label: "Directory: pick a floor", emoji: "🗺️", idx: 0 });
  BARBER_CHAIRS.forEach((c, i) => out.push({ id: `chair-${i}`, kind: "chair", floor: "lobby", x: c.x + 0.7, z: c.z, y: y("lobby"), r: 1.0, label: "Get a haircut", emoji: "💈", idx: i }));
  VR_PODS.forEach((p, i) => out.push({ id: `pod-${i}`, kind: "pod", floor: "lobby", x: p.x, z: p.z, y: y("lobby"), r: POD_R + 0.2, label: "Suit up for VR", emoji: "🥽", idx: i }));
  out.push({ id: "order", kind: "order", floor: "club", x: ORDER.x, z: ORDER.z, y: y("club"), r: 1.3, label: "Order a drink", emoji: "🥤", idx: 0 });
  out.push({ id: "dj", kind: "dj", floor: "club", x: DJ.x, z: DJ.z + 1.2, y: y("club"), r: 1.3, label: "Drop the beat", emoji: "📯", idx: 0 });
  out.push({ id: "stage", kind: "stage", floor: "club", x: (STAGE.x0 + STAGE.x1) / 2 - 1.2, z: -2, y: y("club") + STAGE.h, r: 3.8, label: "Shred a solo", emoji: "🎸", idx: 0 });
  GYM.forEach((g, i) => out.push({ id: g.id, kind: "gym", floor: "gym", x: g.x, z: g.z, y: y("gym") + (g.lift === "run" ? 0.17 : 0), r: g.lift === "run" ? 1.1 : 1.3, label: LIFT_NAMES[g.lift].name, emoji: LIFT_NAMES[g.lift].emoji, idx: i }));
  out.push({ id: "bag", kind: "bag", floor: "gym", x: BAG.x - 0.9, z: BAG.z - 0.6, y: y("gym"), r: 1.1, label: "Hit the bag", emoji: "🥊", idx: 0 });
  POOL_TABLES.forEach((t, i) => out.push({ id: `pool-${i}`, kind: "pool", floor: "games", x: t.x + POOL.w / 2 + 0.7, z: t.z, y: y("games"), r: 1.4, label: "Play 8-Ball", emoji: "🎱", idx: i }));
  PONG_TABLES.forEach((t, i) => out.push({ id: `pong-${i}`, kind: "pong", floor: "games", x: t.x - PONG.l / 2 - 0.8, z: t.z, y: y("games"), r: 1.3, label: "Play ping pong vs Spin", emoji: "🏓", idx: i }));
  out.push({ id: "rack", kind: "rack", floor: "roof", x: RACK.x, z: RACK.z - 0.9, y: y("roof"), r: 1.3, label: "Start the shootout", emoji: "🏀", idx: 0 });
  out.push({ id: "scorer", kind: "scorer", floor: "roof", x: SCORER.x, z: SCORER.z - 0.9, y: y("roof"), r: 1.3, label: "Play a 3v3 game", emoji: "🏆", idx: 0 });
  return out;
}

/* ------------------------------------------------------------------ */
/* The hub                                                             */
/* ------------------------------------------------------------------ */

export function buildDudeHeaven(opts: HubOpts = {}): Hub {
  const low = !!opts.lowDetail;
  const b = buildHub({ lowDetail: low });
  const group = new THREE.Group();
  group.name = "dude-heaven";
  group.add(b.shell, b.holo, ...Object.values(b.floors));
  const audio = createHubAudio();
  const r = rand(Date.now() & 0xffff);
  const SP = spots();
  const saved = loadSaved();
  let muted = false;

  const earn = (n: number, why: string) => {
    if (n <= 0) return 0;
    const left = Math.max(0, COIN_CAP - saved.coins);
    const pay = Math.min(left, n);
    if (pay <= 0) return 0;
    saved.coins += pay;
    save(saved);
    opts.earn?.(pay, why);
    return pay;
  };
  const best = (k: string, v: number) => {
    const was = saved.best[k] ?? 0;
    if (v > was) { saved.best[k] = v; save(saved); }
    return Math.max(was, v);
  };

  /* ---------------- the people who move ---------------- */
  // The house band, on the stage, half a set behind the Bowl.
  const OFF = (SET_BARS * 4) / 2;
  const band = buildBand(HOUSE_ROSTER);
  const clubY = floorByKey("club").y;
  const stageTop = clubY + STAGE.h;
  const bandSpot: Record<string, [number, number]> = {
    vocals: [STAGE.x0 + 1.6, -2], guitar: [STAGE.x0 + 2.4, -5.4], bass: [STAGE.x0 + 2.4, 1.4], keys: [STAGE.x1 - 1.6, 3.4], drums: [STAGE.x1 - 1.4, -2],
  };
  for (const m of band.members) {
    const [sx, sz] = bandSpot[m.role];
    m.group.position.copy(L(sx, stageTop + (m.role === "drums" ? 0.3 : 0), sz));
    m.group.rotation.y = -Math.PI / 2 + (m.role === "keys" ? -0.5 : m.role === "guitar" ? 0.2 : m.role === "bass" ? -0.2 : 0);
    b.floors.club.add(m.group);
  }
  const music = createConcertMusic({ offsetBeats: OFF });
  let lastShow: ShowState = showAt(cityBeats() + OFF);
  // The crowd on the dance floor, and the DJ behind the booth.
  const designs = ["pixel", "bumble", "chrome", "sable", "eddie", "phase", "cinder", "gilt", "bounty", "medic", "hexen", "monarch"];
  const cspots: CrowdSpot[] = [];
  {
    const n = low ? 6 : 11;
    const cx = (DANCE.x0 + DANCE.x1) / 2, cz = (DANCE.z0 + DANCE.z1) / 2;
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996, rr = 1.2 + Math.sqrt(i / n) * 4.2;
      const x = cx + Math.cos(a) * rr * 1.1, z = cz + Math.sin(a) * rr * 0.9;
      cspots.push({ x, z, y: 0.05, design: designs[i % designs.length], yaw: Math.atan2(STAGE.x0 - x, -2 - z) + (r() - 0.5) * 0.8, order: i % 5 });
    }
    cspots.push({ x: DJ.x, z: DJ.z - 0.75, y: 0.0, design: "vantablack", yaw: 0, order: 0 });
  }
  const crowd: DanceCrowd = createDanceCrowd({ spots: cspots, seed: 41, sway: 0.18, dances: DANCES });
  crowd.group.position.set(C.x, clubY, C.z);
  b.floors.club.add(crowd.group);
  // Spin, the ping pong hustler.
  const spin: ProceduralPilot = buildProceduralPilot(undefined, "voltaic");
  const spinPose = createDancePose();
  const gamesY = floorByKey("games").y;
  const spinHome = (i: number) => L(PONG_TABLES[i].x + PONG.l / 2 + 0.75, gamesY, PONG_TABLES[i].z);
  spin.group.position.copy(spinHome(0));
  spin.group.rotation.y = -Math.PI / 2;
  b.floors.games.add(spin.group);
  const paddleGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.015, 16);
  paddleGeo.rotateZ(Math.PI / 2);
  const paddleRed = new THREE.MeshStandardMaterial({ color: "#c81b2c", roughness: 0.6 });
  const paddleBlk = new THREE.MeshStandardMaterial({ color: "#16161a", roughness: 0.6 });
  const spinPaddle = new THREE.Mesh(paddleGeo, paddleRed);
  b.floors.games.add(spinPaddle);
  const myPaddle = new THREE.Mesh(paddleGeo, paddleBlk);
  myPaddle.visible = false;
  group.add(myPaddle);
  const pongBallMesh = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), new THREE.MeshBasicMaterial({ color: "#fff7e8", toneMapped: false }));
  pongBallMesh.visible = false;
  b.floors.games.add(pongBallMesh);

  /* ---------------- things you hold ---------------- */
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), b.ballMat);
  ball.visible = false;
  group.add(ball);
  const spotRing = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.035, 6, 32), new THREE.MeshBasicMaterial({ color: "#ff7a3d", toneMapped: false }));
  spotRing.rotation.x = Math.PI / 2;
  spotRing.visible = false;
  b.floors.roof.add(spotRing);
  const drinkGlass = new THREE.Group();
  {
    const glassM = new THREE.MeshStandardMaterial({ color: "#cfe6ff", transparent: true, opacity: 0.35, roughness: 0.05, metalness: 0.3 });
    const g = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.14, 12, 1, true), glassM);
    const liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.036, 0.1, 12), new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false }));
    liquid.position.y = -0.015;
    liquid.name = "liquid";
    const straw = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.2, 5), new THREE.MeshBasicMaterial({ color: "#ff4fd8", toneMapped: false }));
    straw.position.set(0.015, 0.06, 0);
    straw.rotation.z = 0.25;
    drinkGlass.add(g, liquid, straw);
    drinkGlass.visible = false;
    group.add(drinkGlass);
  }
  // A ring of sparkles round the head after a fresh cut.
  const sparkle = (() => {
    const n = 18;
    const pos = new Float32Array(n * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.09, map: b.glow, color: "#fff2b0", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    pts.visible = false;
    pts.frustumCulled = false;
    group.add(pts);
    return { pts, pos, n };
  })();
  // A cape while the barber works.
  const cape = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.0, 16, 1, true), new THREE.MeshStandardMaterial({ color: "#14141a", roughness: 0.8, side: THREE.DoubleSide }));
  cape.visible = false;
  group.add(cape);
  // The VR arena's orbs and drones.
  const orbMats = { blue: new THREE.MeshBasicMaterial({ color: "#53f3ff", toneMapped: false }), gold: new THREE.MeshBasicMaterial({ color: "#ffd65a", toneMapped: false }) };
  const orbGeo = new THREE.IcosahedronGeometry(0.32, 1);
  const orbMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < 7; i++) {
    const m = new THREE.Mesh(orbGeo, orbMats.blue);
    const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: b.glow, color: "#53f3ff", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    h.scale.setScalar(2.2);
    m.add(h);
    b.holo.add(m);
    orbMeshes.push(m);
  }
  const droneGeo = new THREE.OctahedronGeometry(0.5, 0);
  const droneMat = new THREE.MeshBasicMaterial({ color: "#ff2d4a", toneMapped: false, wireframe: false });
  const droneMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(droneGeo, droneMat);
    const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: b.glow, color: "#ff2d4a", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    h.scale.setScalar(3);
    m.add(h);
    b.holo.add(m);
    droneMeshes.push(m);
  }

  /* ---------------- state ---------------- */
  let mode: HubMode = "walk";
  let floorNow: FloorKey | null = null;
  let nearNow: Spot | null = null;
  let ride: { to: FloorKey; t: number } | null = null;
  let send: { pos: THREE.Vector3; yaw: number } | null = null;
  let hold: THREE.Vector3 | null = null;
  let face: number | null = null;
  let poseId: string | null = null;
  let bar: HubUi["bar"] = null;
  let drink: { d: Drink; until: number } | null = null;
  let barber: { chair: number; phase: "menu" | "cutting" | "done"; cut: Cut | null; t: number; line: string; talk: string[] } | null = null;
  let freshUntil = 0;
  let workout: { st: GymStation; w: Workout; coins: number; paid: boolean } | null = null;
  let shoot: { s: Shootout; last: ShotResult | null; coins: number; paid: boolean } | null = null;
  let pong: { table: number; p: Pong; coins: number; paid: boolean } | null = null;
  let vr: { pod: number; phase: "suit" | "run" | "done"; t: number; run: OrbRun | null; coins: number; paid: boolean } | null = null;
  let stage: { t: number } | null = null;
  let pumpV = 0;
  let shakeV = 0;
  let djCool = 0;
  let strobe = 0;
  let bagSwing = 0;
  let bagCool = 0;
  let time = 0;
  let tvT = 0, tvI = 0;
  let handsRoot: THREE.Object3D | null = null;
  let hands: { left: THREE.Object3D | null; right: THREE.Object3D | null } = { left: null, right: null };
  let handScan = 0;
  const handL = new THREE.Vector3(), handR = new THREE.Vector3();
  const playerPos = new THREE.Vector3();
  let playerYaw = 0;
  const tmp = new THREE.Vector3();
  const tmp2 = new THREE.Vector3();
  const tileCol = new THREE.Color();
  const colA = new THREE.Color(), colB = new THREE.Color();

  const now = () => performance.now() / 1000;
  const say = (t: string) => opts.say?.(t);
  const leave = () => {
    // Put the gear back and stand up.
    if (workout) {
      const gear = b.gym[workout.st.id];
      gear.objs.forEach((o, i) => { o.position.copy(gear.rest[i]); o.rotation.set(0, workout!.st.lift === "curl" ? Math.PI / 2 : 0, 0); });
    }
    if (barber) audio.clippers(false);
    cape.visible = false;
    ball.visible = false;
    spotRing.visible = false;
    myPaddle.visible = false;
    pongBallMesh.visible = false;
    if (vr && vr.phase !== "suit") {
      // Out of the arena, beside the pod.
      const pod = VR_PODS[vr.pod];
      send = { pos: L(pod.x - POD_R - 0.6, floorByKey("lobby").y + 0.02, pod.z), yaw: -Math.PI / 2 };
      b.holo.visible = false;
    }
    workout = null;
    shoot = null;
    pong = null;
    vr = null;
    barber = null;
    bar = null;
    stage = null;
    ride = null;
    hold = null;
    face = null;
    poseId = null;
    mode = "walk";
  };

  const nearOf = (p: THREE.Vector3): Spot | null => {
    if (!insideHub(p.x, p.y, p.z) && !onRoof(p.x, p.y, p.z)) return null;
    const fk = floorAt(p.y);
    let bestS: Spot | null = null, bd = Infinity;
    for (const s of SP) {
      if (s.floor !== fk) continue;
      if (Math.abs(p.y - s.y) > 1.3) continue;
      const d = Math.hypot(p.x - (C.x + s.x), p.z - (C.z + s.z));
      if (d < s.r && d < bd) { bd = d; bestS = s; }
    }
    return bestS;
  };

  const startRide = (to: FloorKey) => {
    const from = floorNow ?? "lobby";
    mode = "lift";
    if (to === from) { leave(); return; }
    ride = { to, t: 0 };
    hold = playerPos.clone();
    audio.play("chime");
  };

  const act = (p: THREE.Vector3): boolean => {
    if (mode === "lift" || mode === "bar") { leave(); return true; }
    if (mode === "barber") {
      if (barber?.phase !== "cutting") leave();
      return true;
    }
    if (mode !== "walk") return false;
    const s = nearOf(p);
    if (!s) return false;
    audio.play("step");
    switch (s.kind) {
      case "lift":
      case "directory":
        mode = "lift";
        ride = null;
        return true;
      case "order":
        mode = "bar";
        bar = { served: null, line: "What can I get you?" };
        return true;
      case "chair": {
        const ch = BARBER_CHAIRS[s.idx];
        mode = "barber";
        barber = { chair: s.idx, phase: "menu", cut: null, t: 0, line: "Have a seat. What are we doing today?", talk: BARBER_TALK[Math.floor(r() * BARBER_TALK.length)] };
        hold = L(ch.x, floorByKey("lobby").y + 0.5, ch.z);
        face = -Math.PI / 2;
        poseId = "rest-bench";
        return true;
      }
      case "pod": {
        const pod = VR_PODS[s.idx];
        mode = "vr";
        vr = { pod: s.idx, phase: "suit", t: 0, run: null, coins: 0, paid: false };
        hold = L(pod.x, floorByKey("lobby").y + 0.12, pod.z);
        face = Math.PI;
        poseId = "rest-vr";
        audio.play("whoosh");
        return true;
      }
      case "dj": {
        if (djCool > 0) return true;
        djCool = 6;
        strobe = 3;
        audio.play("horn");
        setTimeout(() => audio.play("cheer"), 500);
        return true;
      }
      case "stage": {
        if (lastShow.inBreak) { say("The band's between songs. Wait for the count in."); return true; }
        mode = "stage";
        stage = { t: 0 };
        hold = p.clone();
        hold.y = stageTop;
        face = -Math.PI / 2;
        poseId = "rest-shred";
        music.solo(4);
        audio.play("cheer");
        return true;
      }
      case "gym": {
        const st = GYM[s.idx];
        mode = "gym";
        workout = { st, w: newWorkout(st.lift), coins: 0, paid: false };
        hold = L(st.x, floorByKey("gym").y + (st.lift === "run" ? 0.17 : 0), st.z);
        face = st.yaw;
        poseId = st.lift === "squat" ? "rest-squat" : st.lift === "press" ? "rest-press" : st.lift === "curl" ? "rest-curl" : "rest-run";
        return true;
      }
      case "bag": {
        if (bagCool > 0) return true;
        bagCool = 0.5;
        bagSwing = 1;
        audio.play("thud");
        return true;
      }
      case "pool":
        opts.openGame?.("pool");
        return true;
      case "scorer":
        opts.openGame?.("hoops");
        return true;
      case "pong": {
        const t = PONG_TABLES[s.idx];
        mode = "pong";
        pong = { table: s.idx, p: newPong(), coins: 0, paid: false };
        hold = L(t.x - PONG.l / 2 - 0.55, gamesY, t.z);
        face = Math.PI / 2;
        poseId = "rest-paddle";
        spin.group.position.copy(spinHome(s.idx));
        return true;
      }
      case "rack": {
        mode = "shoot";
        shoot = { s: newShootout(SHOOT_SECONDS), last: null, coins: 0, paid: false };
        placeShooter();
        return true;
      }
    }
    return false;
  };

  const placeShooter = () => {
    if (!shoot) return;
    const sp = SHOOT_SPOTS[Math.min(SHOOT_SPOTS.length - 1, shoot.s.spot)];
    hold = L(sp.x, ROOF_Y, sp.z);
    face = Math.atan2(HOOP_E.x - sp.x, HOOP_E.z - sp.z);
    poseId = "rest-shoot";
    spotRing.position.copy(L(sp.x, ROOF_Y + 0.03, sp.z));
    spotRing.visible = true;
  };

  const press = () => {
    if (mode === "gym" && workout) {
      if (workout.w.done) { leave(); return; }
      const k = pressWorkout(workout.w);
      if (k === "clean") audio.play("clank");
      else if (k === "grind") audio.play("thud");
      else if (k === "miss") audio.play("step");
      else if (k === "step") audio.play("step");
      return;
    }
    if (mode === "shoot" && shoot) {
      if (shoot.s.done) { leave(); return; }
      startCharge(shoot.s);
      return;
    }
    if (mode === "pong" && pong) {
      if (pong.p.done) { leave(); return; }
      const k = swingPong(pong.p, r);
      if (k === "hit" || k === "smash") audio.play("pock");
      else if (k === "whiff") audio.play("whoosh");
      return;
    }
    if (mode === "vr" && vr?.phase === "done") { leave(); return; }
    if (mode === "stage") { leave(); return; }
  };
  const release = () => {
    if (mode === "shoot" && shoot && shoot.s.charging >= 0) {
      const res = releaseShot(shoot.s, r(), BALLS_PER_SPOT);
      if (res) audio.play("whoosh");
    }
  };

  const pick = (id: string) => {
    if (mode === "lift") {
      const f = FLOORS.find((x) => x.key === id);
      if (f) startRide(f.key);
      return;
    }
    if (mode === "bar") {
      const d = DRINKS.find((x) => x.id === id);
      if (!d) return;
      audio.play("pour");
      setTimeout(() => audio.play("clink"), 700);
      bar = { served: d, line: BARTENDER_LINES[Math.floor(r() * BARTENDER_LINES.length)] };
      drink = { d, until: now() + 120 };
      ((drinkGlass.getObjectByName("liquid") as THREE.Mesh).material as THREE.MeshBasicMaterial).color.set(d.color);
      return;
    }
    if (mode === "barber" && barber && barber.phase === "menu") {
      const c = CUTS.find((x) => x.id === id);
      if (!c) return;
      barber.cut = c;
      barber.phase = "cutting";
      barber.t = 0;
      barber.line = barber.talk[0];
      cape.visible = true;
      audio.clippers(c.id !== "towel");
      if (c.id === "towel") audio.play("spray");
    }
  };

  const goFloor = (k: FloorKey) => {
    leave();
    const f = floorByKey(k);
    send = { pos: L(LIFT_SPOT.x, f.y + 0.02, LIFT_SPOT.z - 0.4), yaw: Math.PI };
    audio.play("ding");
  };

  /* ---------------- the frame ---------------- */
  const update: Hub["update"] = (dt, player, o) => {
    time += dt;
    playerPos.copy(player);
    playerYaw = o.yaw;
    const inside = insideHub(player.x, player.y, player.z);
    const roof = onRoof(player.x, player.y, player.z);
    const holoIn = inHolo(player.x, player.y, player.z);
    floorNow = inside || roof ? floorAt(player.y) : null;
    const dist = Math.hypot(player.x - C.x, player.z - C.z);

    // Only the floor you are on is drawn inside; the lobby also from the street.
    const showFloor = ride ? ride.to : floorNow;
    for (const f of FLOORS) {
      const g = b.floors[f.key];
      if (f.key === "roof") g.visible = dist < 240;
      else if (f.key === "lobby") g.visible = showFloor === "lobby" || (!inside && !holoIn && dist < 45 && player.y < 6);
      else g.visible = showFloor === f.key;
    }
    b.holo.visible = !!vr && vr.phase !== "suit" || holoIn;

    // Ambient motion.
    b.promo.offset.x = (b.promo.offset.x + dt * 0.035) % 1;
    b.pole.offset.y = (b.pole.offset.y - dt * 0.6) % 1;
    b.halo.position.y += Math.sin(time * 1.3) * 0.002;
    b.halo.rotation.z += dt * 0.3;
    if (b.floors.lobby.visible) {
      for (let i = 0; i < b.podRings.length; i++) {
        const busy = vr && vr.pod === i && vr.phase === "suit";
        const ring = b.podRings[i];
        const base = floorByKey("lobby").y;
        const want = busy ? base + 0.25 + 2.55 * Math.max(0, 1 - vr!.t / 1.6) : base + 2.8 + Math.sin(time * 1.4 + i) * 0.08;
        ring.position.y += (want - ring.position.y) * Math.min(1, dt * (busy ? 12 : 3));
        ring.rotation.z += dt * (busy ? 4 : 0.6);
      }
      tvT -= dt;
      if (tvT <= 0) { tvT = 6; b.tv.paint(++tvI); }
    }
    if (b.floors.gym.visible) {
      for (let i = 0; i < b.belts.length; i++) {
        const st = GYM.filter((g) => g.lift === "run")[i];
        const sp = workout && workout.st.id === st?.id ? workout.w.speed : 0;
        b.belts[i].offset.x -= dt * sp * 0.5;
      }
      bagSwing = Math.max(0, bagSwing - dt * 1.2);
      bagCool = Math.max(0, bagCool - dt);
    }
    djCool = Math.max(0, djCool - dt);

    // The club: band, crowd, tiles, beams, neon, all on the music's clock.
    const beats = cityBeats();
    const st = showAt(beats + OFF);
    lastShow = st;
    const onClub = floorNow === "club";
    music.setLevel(onClub && !o.muted && !muted ? 1 : floorNow === "lobby" && !o.muted && !muted ? 0.0 : 0);
    if (b.floors.club.visible) {
      const soloing = music.soloing(beats);
      band.update(dt, beats + OFF, st, soloing);
      crowd.update(dt, tmp.copy(player).sub(crowd.group.position), true);
      const e = st.inBreak ? 0.2 : Math.max(st.energy, soloing ? 1 : 0);
      const pulse = Math.pow(1 - (beats % 1), 2);
      colA.set(st.song.colors[0]);
      colB.set(st.song.colors[1]);
      strobe = Math.max(0, strobe - dt);
      const flash = strobe > 0 && Math.floor(time * 12) % 2 === 0;
      // Tiles: rings out from the middle on the beat, checker in the chorus.
      const bar4 = Math.floor(beats) % 4;
      const cx = (DANCE.x0 + DANCE.x1) / 2, cz = (DANCE.z0 + DANCE.z1) / 2;
      for (let i = 0; i < b.tileCenters.length; i++) {
        const t = b.tileCenters[i];
        const d = Math.hypot(t.x - cx, t.z - cz);
        const wave = Math.max(0, 1 - Math.abs(d - (beats % 1) * 7) * 0.7);
        const chk = ((Math.round(t.x / DANCE.tile) + Math.round(t.z / DANCE.tile) + bar4) & 1) === 0;
        const k = flash ? 1 : Math.min(1, 0.08 + wave * e + (st.section === "chorus" && chk ? 0.45 * pulse : 0));
        tileCol.copy(chk ? colA : colB).multiplyScalar(k);
        b.tiles.setColorAt(i, tileCol);
      }
      if (b.tiles.instanceColor) b.tiles.instanceColor.needsUpdate = true;
      // Beams sweep, the LED wall breathes, the neon pulses.
      for (let i = 0; i < b.beams.length; i++) {
        const bm = b.beams[i];
        bm.rotation.z = -0.35 - 0.25 * Math.sin(beats * Math.PI * 0.5 + i);
        bm.rotation.x = 0.3 * Math.sin(beats * Math.PI * 0.25 + i * 1.7);
        const m = bm.material as THREE.MeshBasicMaterial;
        m.color.copy(i % 2 ? colA : colB);
        m.opacity = 0.05 + 0.13 * e * (0.5 + 0.5 * pulse) + (flash ? 0.2 : 0);
      }
      b.backdrop.color.copy(colA).lerp(colB, 0.5 + 0.5 * Math.sin(beats * Math.PI * 0.25)).multiplyScalar(0.4 + 0.6 * e * (0.6 + 0.4 * pulse));
      b.clubNeon[0].color.copy(colA).multiplyScalar(0.5 + 0.5 * pulse * e + (flash ? 0.5 : 0));
      b.clubNeon[1].color.copy(colB).multiplyScalar(0.6 + 0.4 * (1 - pulse) * e);
      b.disco.rotation.y += dt * 0.5;
    }

    // Spin bounces a ball on his paddle when nobody is playing him.
    if (b.floors.games.visible) {
      resetDancePose(spinPose);
      let swingV = 0.2 + 0.1 * Math.sin(time * 3);
      if (pong) {
        const t = PONG_TABLES[pong.table];
        const p = pong.p;
        // He slides to where the ball is going.
        const want = L(t.x + PONG.l / 2 + 0.75, gamesY, t.z + (p.toward === "them" ? p.z1 : p.z0) * 0.8);
        spin.group.position.lerp(want, Math.min(1, dt * 5));
        if (p.theirSwing >= 0) swingV = Math.sin(Math.min(1, p.theirSwing / 0.25) * Math.PI);
      } else {
        spin.group.position.lerp(spinHome(0), Math.min(1, dt * 2));
      }
      spinPose.rootY = -0.1;
      spinPose.torso.x = 0.2;
      setLeg(spinPose.legL, 1, 0.35, 0.26, 0.7);
      setLeg(spinPose.legR, -1, 0.35, 0.26, 0.7);
      setArm(spinPose.armR, -1, 0.5 + 1.3 * swingV, 0.5, 1.1 - 0.6 * swingV);
      setArm(spinPose.armL, 1, 0.7, 0.4, 1.4);
      spin.update(dt, { speed: 0, grounded: true, verticalVel: 0, yawRate: 0, thrusting: false, dance: { pose: spinPose, weight: 1 } });
      const sp = spin.group.position;
      spinPaddle.position.set(sp.x - 0.35 - 0.2 * swingV, sp.y + 1.0 + 0.15 * swingV, sp.z + 0.32 - 0.3 * swingV);
      spinPaddle.rotation.set(0, 0, 0.6 - swingV * 0.9);
    }

    // Hands, for anything held.
    handScan -= dt;
    if (o.hands !== handsRoot || handScan <= 0) {
      handsRoot = o.hands;
      hands = o.hands ? findHands(o.hands) : { left: null, right: null };
      handScan = 2;
    }
    const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw);
    const handsAt = () => {
      if (hands.left) hands.left.getWorldPosition(handL); else handL.set(player.x + fz * 0.38, player.y + 1.0, player.z - fx * 0.38);
      if (hands.right) hands.right.getWorldPosition(handR); else handR.set(player.x - fz * 0.38, player.y + 1.0, player.z + fx * 0.38);
    };
    handsAt();

    // Drink in the right hand.
    if (drink && now() > drink.until) drink = null;
    drinkGlass.visible = !!drink && o.handsVisible && mode !== "gym" && mode !== "shoot" && mode !== "pong" && mode !== "vr" && mode !== "stage";
    if (drinkGlass.visible) {
      drinkGlass.position.copy(handR).addScaledVector(tmp.set(fx, 0, fz), 0.04);
      drinkGlass.position.y += 0.05;
    }
    // Fresh cut sparkle.
    const fresh = now() < freshUntil;
    sparkle.pts.visible = fresh && o.handsVisible;
    if (sparkle.pts.visible) {
      for (let i = 0; i < sparkle.n; i++) {
        const a = (i / sparkle.n) * Math.PI * 2 + time * 1.2;
        sparkle.pos[i * 3] = player.x + Math.cos(a) * 0.32;
        sparkle.pos[i * 3 + 1] = player.y + 1.95 + Math.sin(time * 3 + i) * 0.05;
        sparkle.pos[i * 3 + 2] = player.z + Math.sin(a) * 0.32;
      }
      (sparkle.pts.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
    pumpV = Math.max(0, pumpV - dt * PUMP_DECAY);
    shakeV = Math.max(0, shakeV - dt * 3);

    /* ---------- the elevator ---------- */
    if (mode === "lift" && ride) {
      ride.t += dt;
      if (ride.t >= 1.6) {
        const f = floorByKey(ride.to);
        send = { pos: L(LIFT_SPOT.x, f.y + 0.02, LIFT_SPOT.z - 0.4), yaw: Math.PI };
        audio.play("ding");
        ride = null;
        hold = null;
        mode = "walk";
      }
    }

    /* ---------- the barber ---------- */
    if (mode === "barber" && barber) {
      barber.t += dt;
      if (barber.phase === "cutting") {
        const k = Math.min(barber.talk.length - 1, Math.floor(barber.t / 2.4));
        barber.line = barber.talk[k];
        cape.position.set(player.x, player.y + 1.05, player.z);
        if (barber.t > barber.talk.length * 2.4) {
          barber.phase = "done";
          audio.clippers(false);
          audio.play("chime");
          cape.visible = false;
          freshUntil = now() + 600;
        }
      }
    }

    /* ---------- the gym ---------- */
    if (mode === "gym" && workout) {
      const w = workout.w;
      const wasDone = w.done;
      stepWorkout(w, dt);
      HELD_PHASE.v = w.lift === "run" ? Math.max(0, w.motion) : w.lift === "squat" ? repCurve(w.motion) : repCurve(w.motion);
      // The gear follows the hands.
      const gear = b.gym[workout.st.id];
      if (w.lift === "squat" || w.lift === "press") {
        const bb = gear.objs[0];
        tmp.copy(handL).add(handR).multiplyScalar(0.5);
        if (!hands.left || !hands.right) {
          const v = HELD_PHASE.v;
          tmp.set(player.x, player.y + (w.lift === "squat" ? 1.5 - 0.48 * v : 1.5 + 0.62 * v), player.z).addScaledVector(tmp2.set(fx, 0, fz), w.lift === "squat" ? -0.12 : 0.05);
        }
        bb.position.copy(tmp);
        bb.rotation.set(0, o.yaw, 0);
      } else if (w.lift === "curl") {
        gear.objs[0].position.copy(handL);
        gear.objs[1].position.copy(handR);
        gear.objs[0].rotation.set(0, o.yaw, 0);
        gear.objs[1].rotation.set(0, o.yaw, 0);
      }
      if (w.done && !wasDone && !workout.paid) {
        workout.paid = true;
        pumpV = Math.min(1, pumpV + setPump(w));
        workout.coins = earn(workoutCoins(w), `${LIFT_NAMES[w.lift].name} set at Iron Temple`);
        const key = w.lift === "run" ? "sprint" : w.lift;
        if (w.lift === "run") {
          const t = Math.round(w.elapsed * 10) / 10;
          const was = saved.best.sprint ?? 0;
          if (!was || t < was) { saved.best.sprint = t; save(saved); }
        } else best(key, w.clean);
        audio.play("chime");
      }
    }

    /* ---------- the shootout ---------- */
    if (mode === "shoot" && shoot) {
      const s = shoot.s;
      const spotBefore = s.spot;
      const landed = stepShootout(s, dt, BALLS_PER_SPOT, SHOOT_SPOTS.length);
      if (landed) {
        shoot.last = landed;
        audio.play(landed.made ? (landed.kind === "swish" ? "swish" : "rim") : landed.kind === "rim-out" ? "rim" : "bounce");
        if (landed.made && landed.kind === "swish") setTimeout(() => audio.play("swish"), 60);
      }
      if (s.spot !== spotBefore && !s.done) placeShooter();
      // The ball: in the hands while charging, flying, or gone.
      const rim = L(HOOP_E.x, ROOF_Y + RIM_Y, HOOP_E.z);
      if (s.flight) {
        tmp.copy(handL).add(handR).multiplyScalar(0.5);
        const from = { x: player.x + fx * 0.25, y: player.y + 2.2, z: player.z + fz * 0.25 };
        ballPath(from, rim, s.flight.res, s.flight.t, tmp2);
        ball.position.copy(tmp2);
        ball.visible = true;
        HELD_PHASE.v = Math.min(1, s.flight.t * 4);
      } else if (!s.done) {
        const c = s.charging >= 0 ? chargeAt(s.charging) : 0;
        HELD_PHASE.v = 0;
        ball.position.set(player.x + fx * 0.3, player.y + 1.55 + c * 0.25, player.z + fz * 0.3);
        ball.visible = true;
      } else ball.visible = false;
      if (s.done && !shoot.paid) {
        shoot.paid = true;
        shoot.coins = earn(shootoutCoins(s), "Rooftop shootout");
        best("shootout", s.score);
        audio.play("cheer");
        spotRing.visible = false;
      }
    }

    /* ---------- ping pong ---------- */
    if (mode === "pong" && pong) {
      const p = pong.p;
      const t = PONG_TABLES[pong.table];
      const ev = stepPong(p, dt, r);
      for (const e of ev) {
        if (e === "hit-them" || e === "hit-you") audio.play("pock");
        else if (e === "bounce") audio.play("table");
        else if (e === "point-you") audio.play("chime");
        else if (e === "point-them") audio.play("bounce");
      }
      pongBall(p, PONG.l, PONG.h, tmp);
      pongBallMesh.position.copy(L(t.x + tmp.x, gamesY + tmp.y, t.z + tmp.z));
      pongBallMesh.visible = p.pause <= 0 || p.t > 0;
      HELD_PHASE.v = p.swing >= 0 ? Math.sin(Math.min(1, p.swing / 0.25) * Math.PI) : 0;
      myPaddle.visible = o.handsVisible;
      myPaddle.position.copy(handR).addScaledVector(tmp2.set(fx, 0, fz), 0.1);
      myPaddle.rotation.set(0, o.yaw + Math.PI / 2, 0.4 - HELD_PHASE.v);
      if (p.done && !pong.paid) {
        pong.paid = true;
        pong.coins = earn(pongCoins(p), p.you > p.them ? "Beat Spin at ping pong" : "Ping pong with Spin");
        if (p.you > p.them) best("pongWins", (saved.best.pongWins ?? 0) + 1);
        audio.play(p.you > p.them ? "cheer" : "step");
      }
    }

    /* ---------- the stage ---------- */
    if (mode === "stage" && stage) {
      stage.t += dt;
      if (stage.t > 8.5) leave();
    }

    /* ---------- VR ---------- */
    let out: THREE.Vector3 | null = null;
    if (mode === "vr" && vr) {
      vr.t += dt;
      if (vr.phase === "suit" && vr.t >= 1.7) {
        vr.phase = "run";
        vr.run = newOrbRun(VR_SECONDS, HOLO.half, r);
        hold = null;
        face = null;
        poseId = null;
        b.holo.visible = true;
        send = { pos: new THREE.Vector3(HOLO.x, HOLO.y + 0.05, HOLO.z + HOLO.half - 3), yaw: Math.PI };
        audio.play("whoosh");
      } else if (vr.run) {
        const run = vr.run;
        const ap = { x: player.x - HOLO.x, y: player.y - HOLO.y, z: player.z - HOLO.z };
        const ev = vr.phase === "run" ? stepOrbRun(run, dt, ap, HOLO.half, r) : [];
        for (const e of ev) {
          audio.play(e);
          const pattern = e === "zap" ? [180] : e === "gold" ? [30, 40, 30] : [18];
          try { navigator.vibrate?.(pattern); } catch { /* not every device */ }
          shakeV = Math.max(shakeV, e === "zap" ? 1 : e === "gold" ? 0.45 : 0.18);
        }
        for (let i = 0; i < orbMeshes.length; i++) {
          const ob = run.orbs[i];
          const m = orbMeshes[i];
          m.visible = !!ob && vr.phase === "run";
          if (!ob) continue;
          m.material = ob.gold ? orbMats.gold : orbMats.blue;
          ((m.children[0] as THREE.Sprite).material as THREE.SpriteMaterial).color.set(ob.gold ? "#ffd65a" : "#53f3ff");
          m.position.set(HOLO.x + ob.x, HOLO.y + ob.y + Math.sin(time * 2 + i) * 0.15, HOLO.z + ob.z);
          m.rotation.y += dt * 1.5;
          m.scale.setScalar(Math.min(1, ob.age * 4));
        }
        for (let i = 0; i < droneMeshes.length; i++) {
          const d = run.drones[i];
          const m = droneMeshes[i];
          m.visible = vr.phase === "run";
          m.position.set(HOLO.x + d.x, HOLO.y + 1.2 + Math.sin(time * 4 + i) * 0.2, HOLO.z + d.z);
          m.rotation.y += dt * 4;
          (m.material as THREE.MeshBasicMaterial).color.set(d.stun > 0 ? "#552233" : "#ff2d4a");
        }
        if (run.done && vr.phase === "run") {
          vr.phase = "done";
          vr.coins = earn(orbCoins(run), "VR orb run");
          best("vr", run.score);
          audio.play("cheer");
        }
        // Wandered out of the arena somehow: end it.
        if (!inHolo(player.x, player.y, player.z) && vr.t > 3) leave();
      }
    }
    void ORB_REACH;

    if (send) {
      out = send.pos.clone();
      face = mode === "walk" ? null : face;
      const yaw = send.yaw;
      send = null;
      sentYaw = yaw;
      return out;
    }
    sentYaw = null;
    return hold ? hold.clone() : null;
  };
  let sentYaw: number | null = null;

  const ui = (): HubUi => {
    const n = mode === "walk" ? nearOf(playerPos) : null;
    nearNow = n;
    const w = workout?.w;
    const s = shoot?.s;
    const pg = pong?.p;
    return {
      near: n ? { id: n.id, label: n.label, emoji: n.emoji } : null,
      mode,
      floor: floorNow,
      lift: mode === "lift" ? { from: floorNow ?? "lobby", riding: ride?.to ?? null, t: ride?.t ?? 0 } : null,
      bar: mode === "bar" ? bar : null,
      barber: barber ? { phase: barber.phase, cut: barber.cut, line: barber.line, t: barber.t } : null,
      gym: w && workout ? {
        lift: w.lift, name: LIFT_NAMES[w.lift].name, reps: w.reps, target: SET_REPS, clean: w.clean, needle: w.needle, zone: w.zone, last: w.last,
        done: w.done, dist: w.dist, speed: w.speed, goal: w.goal, elapsed: w.elapsed, coins: workout.coins,
        best: w.lift === "run" ? saved.best.sprint ?? 0 : saved.best[w.lift] ?? 0,
      } : null,
      shoot: s && shoot ? {
        spot: s.spot, ball: s.ball, score: s.score, made: s.made, clock: s.clock, charge: s.charging >= 0 ? chargeAt(s.charging) : -1,
        ideal: idealPower(Math.min(4, s.spot)), sweet: SWEET, done: s.done, last: shoot.last, money: s.ball === BALLS_PER_SPOT - 1, coins: shoot.coins,
        best: saved.best.shootout ?? 0,
      } : null,
      pong: pg && pong ? {
        you: pg.you, them: pg.them, call: pg.call, done: pg.done, to: PONG_TO, rally: pg.rally,
        incoming: pg.toward === "you" && pg.pause <= 0 && !pg.dead ? Math.min(1.2, pg.t) : -1, coins: pong.coins,
      } : null,
      vr: vr ? {
        phase: vr.phase, clock: vr.run?.clock ?? VR_SECONDS, score: vr.run?.score ?? 0, hits: vr.run?.hits ?? 0, collected: vr.run?.collected ?? 0,
        buzz: vr.run?.buzz ?? 0, coins: vr.coins, best: saved.best.vr ?? 0,
      } : null,
      stage: stage ? { song: lastShow.song.title, soloing: true, inBreak: lastShow.inBreak, t: stage.t } : null,
      nowPlaying: floorNow === "club" ? { band: HOUSE_BAND, title: lastShow.song.title, inBreak: lastShow.inBreak } : null,
      pump: pumpV,
      freshCut: now() < freshUntil,
      drink: drink?.d ?? null,
    };
  };

  const eye = new THREE.Vector3(), look = new THREE.Vector3();
  const cameraShot: Hub["cameraShot"] = (aspect) => {
    const p = playerPos;
    const narrow = aspect < 1;
    if (mode === "gym" && workout) {
      // From in front: you see the lift (and yourself in the mirror's place).
      const yaw = workout.st.yaw;
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      const d = narrow ? 4.4 : 3.3;
      eye.set(p.x + fx * d - fz * 0.8, p.y + 1.55, p.z + fz * d + fx * 0.8);
      look.set(p.x, p.y + 1.05, p.z);
      return { eye, look, fov: 52 };
    }
    if (mode === "barber" && barber) {
      // Over the shoulder toward the mirror, from the shop floor side.
      eye.set(p.x + (narrow ? 3.0 : 2.4), p.y + 1.5, p.z + (narrow ? 1.6 : 1.2));
      look.set(p.x - 0.8, p.y + 0.9, p.z);
      return { eye, look, fov: narrow ? 62 : 52 };
    }
    if (mode === "shoot" && shoot) {
      const rim = L(HOOP_E.x, ROOF_Y + RIM_Y, HOOP_E.z);
      tmp.copy(rim).sub(p).setY(0).normalize();
      const d = narrow ? 4.6 : 3.4;
      eye.copy(p).addScaledVector(tmp, -d);
      eye.y = p.y + 2.3;
      // Never outside the cage: slide the camera along it instead.
      const lim = HALF - 1.2;
      eye.x = C.x + THREE.MathUtils.clamp(eye.x - C.x, -lim, lim);
      eye.z = C.z + THREE.MathUtils.clamp(eye.z - C.z, -lim, lim);
      look.copy(rim).lerp(p, 0.25);
      look.y = ROOF_Y + 2.3;
      return { eye, look, fov: narrow ? 66 : 56 };
    }
    if (mode === "pong" && pong) {
      const t = PONG_TABLES[pong.table];
      eye.copy(L(t.x - PONG.l / 2 - (narrow ? 3.6 : 2.8), gamesY + 2.3, t.z + 0.4));
      look.copy(L(t.x + 0.3, gamesY + 0.8, t.z));
      return { eye, look, fov: narrow ? 70 : 58 };
    }
    if (mode === "stage" && stage) {
      eye.set(p.x - 6.5, p.y + 0.6, p.z + 1.8);
      look.set(p.x, p.y + 1.2, p.z);
      return { eye, look, fov: 50 };
    }
    return null;
  };

  const api: Hub = {
    group,
    boxes: b.boxes,
    benches: b.benches,
    snowMaterials: b.snowMaterials,
    textures: b.textures,
    entrance: L(0, 0.05, -HALF - 3.5),
    spawn: L(SPAWN.x, floorByKey("lobby").y + 0.05, SPAWN.z),
    spawnYaw: Math.PI,
    indoors: (p) => insideHub(p.x, p.y, p.z) || inHolo(p.x, p.y, p.z),
    contains: (p) => insideHub(p.x, p.y, p.z) || onRoof(p.x, p.y, p.z) || inHolo(p.x, p.y, p.z),
    inHolo: (p) => inHolo(p.x, p.y, p.z),
    near: (p) => {
      if (mode !== "walk") return null;
      const s = nearOf(p);
      return s ? { id: s.id, label: s.label, emoji: s.emoji } : null;
    },
    act,
    press,
    release,
    pick,
    close: leave,
    goFloor,
    ui,
    pose: () => poseId,
    facing: () => sentYaw ?? face,
    pump: () => pumpV,
    shake: () => shakeV,
    cameraShot,
    update,
    setMuted(m) {
      muted = m;
      audio.setMuted(m);
      music.setMuted(m);
    },
    dispose() {
      music.dispose();
      audio.dispose();
      band.dispose();
      crowd.dispose();
      spin.dispose();
      b.dispose();
      paddleGeo.dispose();
      paddleRed.dispose();
      paddleBlk.dispose();
      delete (window as unknown as Record<string, unknown>).__cityHub;
    },
  };

  // Dev hook for scripts and photographs.
  (window as unknown as Record<string, unknown>).__cityHub = {
    ui: () => api.ui(),
    near: () => api.near(playerPos),
    act: () => api.act(playerPos),
    press: () => api.press(),
    release: () => api.release(),
    pick: (id: string) => api.pick(id),
    close: () => api.close(),
    go: (k: FloorKey) => api.goFloor(k),
    /** Walk to a spot in building space (lx, lz from the centre) on a floor. */
    to: (k: FloorKey, lx: number, lz: number) => { api.close(); send = { pos: L(lx, floorByKey(k).y + 0.05, lz), yaw: 0 }; },
    holo: () => ({ x: HOLO.x, y: HOLO.y, z: HOLO.z }),
    /** Drop straight into the arena (checks its floor holds and the void net leaves you there). */
    toHolo: () => { b.holo.visible = true; send = { pos: new THREE.Vector3(HOLO.x, HOLO.y + 0.05, HOLO.z), yaw: 0 }; },
    floor: () => floorNow,
    group: () => group,
  };

  return api;
}

