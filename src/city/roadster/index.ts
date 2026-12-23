/**
 * The Volt Roadster: a flying electric sports car for Vibe City.
 *
 * It waits on a turntable at the Volt Skyport (block 8, 2, the north-east
 * corner of the district). Get in (E or F) and it is a very quick car;
 * hold Space and the wheels swing out flat, their hubs light up as
 * thrusters, and it lifts off. Let go of everything and it hovers; Space
 * climbs, C sinks, W and S push and brake, A and D turn and it banks into
 * the turn. Come down gently anywhere and the wheels unfold and you drive
 * off. `physics.ts` is how it moves, and is pure.
 *
 * Two games, both ending with a landing on the Skyport's charging pad:
 *
 *  - **Skyway**: fourteen rings down the street canyons, timed. Fly through
 *    the first ring (over the Skyport's street) to start the clock.
 *  - **Sky Courier**: four rooftops, picked from the district's own landing
 *    pads; land on each in turn (a beam marks the next one).
 *
 * The player is locked to the car the way the jets lock them to a cockpit:
 * `update` returns where their feet go and `cameraShot` takes the camera.
 * No lights and no shaders of our own.
 */
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { solid, signTexture } from "../landmarks/common";
import { trustAudioContext } from "@/lib/audioSafety";
import { buildRoadsterModel, PAINTS } from "./model";
import {
  forwardSpeed,
  groundSpeed,
  groundUnder,
  idleInput,
  parked,
  stepRoadster,
  type Mode,
  type RoadsterInput,
  type RoadsterState,
  type RoadsterWorld,
} from "./physics";
import { courierRoute, GIVE_UP_S, HOP, LOOP, PAD, PAY, payToday, REACH, RING_R, SKYWAY, TURNTABLE, COURIER_R } from "./layout";
import { buildStuntBeach } from "./beach";
import { startHop, startLoop, stepStunt, stuntGate, type Stunt, type StuntKind } from "./stunt";
import { throughRing } from "../jets/rings";

export type { RoadsterInput } from "./physics";
export { SKYPORT_RESERVE } from "./layout";

export type Game = "skyway" | "courier";

export interface RoadsterUi {
  /** Standing by the car, out of it. */
  near: boolean;
  inCar: boolean;
  mode: Mode;
  mph: number;
  /** Feet above whatever is underneath. */
  ft: number;
  /** 0..100. */
  battery: number;
  boosting: boolean;
  charging: boolean;
  paint: string;
  run: { game: Game; step: number; total: number; time: number; best: number | null; landing: boolean } | null;
  /** The next thing to fly to: metres away, and its bearing relative to the car's nose (radians, + is right). */
  target: { dist: number; rel: number; up: number; label?: string } | null;
  /** A stunt in progress. */
  stunt: StuntKind | null;
  /** Something to say at the top of the instruments. */
  note: string | null;
  /** The last run: shown for a few seconds after it ends. */
  result: { game: Game; time: number; record: boolean; pay: number } | null;
}

export type RoadsterEvent =
  | { type: "board" }
  | { type: "exit" }
  | { type: "liftoff" }
  | { type: "touchdown" }
  | { type: "bump" }
  | { type: "splash" }
  | { type: "flat" }
  | { type: "stunt"; kind: StuntKind; phase: "start" | "land" | "bail" }
  | { type: "run"; game: Game; phase: "start" }
  | { type: "run"; game: Game; phase: "step"; n: number; total: number }
  | { type: "run"; game: Game; phase: "done"; time: number; best: number; record: boolean; pay: number }
  | { type: "run"; game: Game; phase: "off" };

export interface Roadster {
  group: THREE.Group;
  boxes: WorldBox[];
  /** Where to stand for "take me to the flying car". */
  entrance: THREE.Vector3;
  spawnYaw: number;
  update(dt: number, ctx: { player: THREE.Vector3; input: RoadsterInput }): THREE.Vector3 | null;
  /** E / F: get in when near, get out when in (in the air it lands first). */
  act(player: THREE.Vector3): boolean;
  driving(): boolean;
  near(player: THREE.Vector3): boolean;
  ui(player: THREE.Vector3): RoadsterUi;
  /** `first`: from the driver's seat, stunts too. */
  cameraShot(first?: boolean): { eye: THREE.Vector3; look: THREE.Vector3; fov: number; up: THREE.Vector3 } | null;
  events(): RoadsterEvent[];
  /** Where to put someone who just got out. */
  exitPoint(): THREE.Vector3 | null;
  /** Start a Sky Courier run (or call one off). */
  toggleCourier(): void;
  /** Next paint on the turntable (only while standing by it). */
  nextPaint(): void;
  /** Out of the car wherever it is, and the car back on its turntable. */
  stow(): void;
  dev: {
    state(): RoadsterState;
    place(x: number, y: number, z: number, yaw?: number, mode?: Mode): void;
    board(): void;
    rings(): Array<[number, number, number]>;
    route(): Array<[number, number, number]>;
    passRing(i: number): void;
    land(): void;
    snapCam(): void;
    /** Put the car at a stunt's run-in, lined up, at this speed (m/s). */
    runUp(kind: StuntKind, speed: number): void;
    stunt(): Stunt | null;
    /** What the car sees at (x, z): the floor under y, a wall at y, water. */
    probe(x: number, z: number, y?: number): { floor: number; blocked: boolean; wet: boolean };
  };
  dispose(): void;
}

export interface RoadsterOptions {
  world: RoadsterWorld;
  pads: Array<{ x: number; z: number; y: number }>;
  lowDetail?: boolean;
  muted: () => boolean;
}

const BEST_KEY = "city.roadster.best.v1";
const PAID_KEY = "city.roadster.paid.v1";
const PAINT_KEY = "city.roadster.paint.v1";

function readJson<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeJson(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage blocked */
  }
}

export function sameUi(a: RoadsterUi | null, b: RoadsterUi): boolean {
  if (!a) return false;
  return (
    a.near === b.near && a.inCar === b.inCar && a.mode === b.mode && Math.abs(a.mph - b.mph) < 2 && Math.abs(a.ft - b.ft) < 4 &&
    a.battery === b.battery && a.boosting === b.boosting && a.charging === b.charging && a.paint === b.paint && a.note === b.note &&
    (a.run?.step ?? -1) === (b.run?.step ?? -1) && (a.run?.landing ?? false) === (b.run?.landing ?? false) &&
    Math.abs((a.run?.time ?? 0) - (b.run?.time ?? 0)) < 0.1 && (a.run?.game ?? "") === (b.run?.game ?? "") &&
    (a.target === null) === (b.target === null) && Math.abs((a.target?.dist ?? 0) - (b.target?.dist ?? 0)) < 3 &&
    Math.abs((a.target?.rel ?? 0) - (b.target?.rel ?? 0)) < 0.06 && Math.abs((a.target?.up ?? 0) - (b.target?.up ?? 0)) < 3 &&
    (a.result?.time ?? 0) === (b.result?.time ?? 0) && a.stunt === b.stunt && a.target?.label === b.target?.label
  );
}

export function buildRoadster(opts: RoadsterOptions): Roadster {
  const { world } = opts;
  const group = new THREE.Group();
  group.name = "roadster/skyport";
  const boxes: WorldBox[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    group.add(o);
    geos.push(g);
    return o;
  };

  // ---- The Skyport ----------------------------------------------------------
  const white = new THREE.MeshStandardMaterial({ color: 0xf2f4f7, roughness: 0.35, metalness: 0.1, side: THREE.DoubleSide });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2f38, roughness: 0.3, metalness: 0.3 });
  const glow = new THREE.MeshBasicMaterial({ color: 0x4de8ff, toneMapped: false });
  mats.push(white, dark, glow);
  // Polished showroom floor, a kerb's height so the car drives straight off it.
  mesh(new THREE.BoxGeometry(16, 0.12, 14), dark, 155, 0.06, -85).receiveShadow = true;
  solid(boxes, 155, -85, 16, 14, 0, 0.12);
  // The turntable.
  const table = mesh(new THREE.CylinderGeometry(TURNTABLE.r, TURNTABLE.r, 0.1, 40), white, TURNTABLE.x, 0.17, TURNTABLE.z);
  table.receiveShadow = true;
  const tableRing = mesh(new THREE.TorusGeometry(TURNTABLE.r - 0.15, 0.05, 6, 64), glow, TURNTABLE.x, 0.23, TURNTABLE.z);
  tableRing.rotation.x = Math.PI / 2;
  // A curved white backdrop behind the turntable, open to the sky so the car
  // can lift straight off it. The sign sits on its face.
  {
    const wallGeo = new THREE.CylinderGeometry(13, 13, 6.5, 32, 1, true, Math.PI * 0.78, Math.PI * 0.44);
    const wall = mesh(wallGeo, white, TURNTABLE.x, 3.25, TURNTABLE.z + 6.5);
    wall.castShadow = true;
    const capGeo = new THREE.TorusGeometry(13, 0.05, 4, 32, Math.PI * 0.44);
    const cap = mesh(capGeo, glow, TURNTABLE.x, 6.5, TURNTABLE.z + 6.5);
    cap.rotation.set(Math.PI / 2, 0, -Math.PI * 0.72);
    // Collision: a few boxes along the arc.
    for (let i = 0; i < 6; i++) {
      const a = Math.PI * 0.78 + (i + 0.5) / 6 * Math.PI * 0.44;
      solid(boxes, TURNTABLE.x + Math.sin(a) * 13, TURNTABLE.z + 6.5 + Math.cos(a) * 13, 2.2, 2.2, 0, 6.5);
    }
  }
  // The sign, on the backdrop's face over the car.
  const signTex = signTexture(
    [
      { text: "VOLT SKYPORT", size: 92, color: "#ffffff", font: "800" },
      { text: "drive it  ·  fly it  ·  land it", size: 40, color: "#7ff0ff" },
    ],
    "#0d1117",
    1024,
    256,
    "#4de8ff",
  );
  texs.push(signTex);
  const signMat = new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false });
  mats.push(signMat);
  mesh(new THREE.PlaneGeometry(8, 2), signMat, TURNTABLE.x, 4.4, TURNTABLE.z - 5.3);
  // The charging pad: where both games end.
  const padTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 512;
    const x = c.getContext("2d")!;
    x.fillStyle = "#0e1116";
    x.beginPath();
    x.arc(256, 256, 254, 0, Math.PI * 2);
    x.fill();
    x.strokeStyle = "#4de8ff";
    x.lineWidth = 16;
    x.beginPath();
    x.arc(256, 256, 236, 0, Math.PI * 2);
    x.stroke();
    x.lineWidth = 4;
    x.beginPath();
    x.arc(256, 256, 200, 0, Math.PI * 2);
    x.stroke();
    // A lightning bolt, for "charge".
    x.fillStyle = "#ffffff";
    x.beginPath();
    x.moveTo(280, 90);
    x.lineTo(170, 280);
    x.lineTo(250, 280);
    x.lineTo(222, 422);
    x.lineTo(342, 222);
    x.lineTo(262, 222);
    x.closePath();
    x.fill();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  })();
  texs.push(padTex);
  const padMat = new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.5, transparent: true, alphaTest: 0.5 });
  mats.push(padMat);
  const pad = mesh(new THREE.CircleGeometry(PAD.r, 48), padMat, PAD.x, 0.05, PAD.z);
  pad.rotation.x = -Math.PI / 2;
  pad.receiveShadow = true;
  // A soft column of light over the pad, only while a run is on its last leg.
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0x4de8ff,
    transparent: true,
    opacity: 0.18,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  mats.push(beamMat);
  const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true);
  beamGeo.translate(0, 0.5, 0);
  geos.push(beamGeo);
  const padBeam = new THREE.Mesh(beamGeo, beamMat);
  padBeam.scale.set(PAD.r * 0.8, 90, PAD.r * 0.8);
  padBeam.position.set(PAD.x, 0, PAD.z);
  padBeam.visible = false;
  padBeam.userData.alwaysDraw = true;
  group.add(padBeam);
  // Two charger posts by the pad.
  for (const [dx, dz] of [[-6.4, -2], [6.4, 2]]) {
    mesh(new THREE.BoxGeometry(0.5, 1.6, 0.5), white, PAD.x + dx, 0.8, PAD.z + dz);
    mesh(new THREE.BoxGeometry(0.52, 0.06, 0.52), glow, PAD.x + dx, 1.3, PAD.z + dz);
    solid(boxes, PAD.x + dx, PAD.z + dz, 0.5, 0.5, 0, 1.6);
  }

  // ---- The car ---------------------------------------------------------------
  const model = buildRoadsterModel(opts.lowDetail);
  group.add(model.group);
  let paintIx = Math.max(0, Math.min(PAINTS.length - 1, readJson<number>(PAINT_KEY, 0) | 0));
  model.setPaint(paintIx);
  const homeYaw = Math.PI * 0.75;
  const home = () => parked(TURNTABLE.x, 0.22, TURNTABLE.z, homeYaw);
  let s: RoadsterState = home();
  let onTable = true;
  let inCar = false;
  let awayFor = 0;
  let exitAt: THREE.Vector3 | null = null;
  let autoLand = false;
  let t = 0;
  const events: RoadsterEvent[] = [];
  let lastInput: RoadsterInput = idleInput();

  // ---- The stunt beach (Volt Loop, Car Hop) and the signs that find the car ----
  const beach = buildStuntBeach(world.floor);
  group.add(beach.group);
  boxes.push(...beach.boxes);
  let stunt: Stunt | null = null;
  let slowNoteUntil = 0;
  const stuntEye = new THREE.Vector3();
  const stuntLook = new THREE.Vector3();
  let stuntCamFresh = true;
  const startStunt = (kind: StuntKind, speed: number) => {
    stunt = kind === "loop" ? startLoop(speed, s.pos.x, beach.loopBase, s.pos.z) : startHop(speed, s.pos.x, beach.hopBase);
    stunt.yaw = Math.atan2(Math.sin(s.yaw), Math.cos(s.yaw));
    stuntCamFresh = true;
    events.push({ type: "stunt", kind, phase: "start" });
  };
  const applyStunt = (st: Stunt, dt: number) => {
    s.pos.x = st.pos.x;
    s.pos.y = st.pos.y;
    s.pos.z = st.pos.z;
    s.yaw = st.yaw;
    s.pitch = st.pitch;
    s.roll = st.roll;
    s.fold = st.fold;
    s.thrust = st.thrust;
    s.mode = st.phase === "drop" || st.phase === "fly" ? "air" : "drive";
    if (st.phase === "climb" || st.phase === "ramp") s.spin += (st.v / 0.36) * dt;
  };
  /** Back to the ordinary car, on its wheels or (bail) in the air. */
  const endStunt = (how: "land" | "bail") => {
    if (!stunt) return;
    const st = stunt;
    stunt = null;
    const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw);
    if (how === "land") {
      // After the loop the car faces south (+z), the way it drifts.
      const sp = st.kind === "loop" ? Math.max(2, st.vel.z) : Math.hypot(st.vel.x, st.vel.z) * 0.85;
      s.mode = "drive";
      s.vel.x = fx * sp;
      s.vel.z = fz * sp;
      s.vel.y = 0;
      s.pitch = 0;
      s.roll = 0;
      s.bumpAge = 0;
    } else {
      s.mode = "air";
      s.fold = 1;
      s.vel.x = st.vel.x;
      s.vel.y = Math.max(-4, st.vel.y);
      s.vel.z = st.vel.z;
    }
    // Hand the lens back from wherever the stunt camera left it.
    camOff.set(shot.eye.x - s.pos.x, shot.eye.y - s.pos.y, shot.eye.z - s.pos.z);
    camFresh = false;
    events.push({ type: "stunt", kind: st.kind, phase: how });
  };

  // ---- Skyway rings ---------------------------------------------------------
  const ringsGroup = new THREE.Group();
  ringsGroup.visible = false;
  group.add(ringsGroup);
  const ringGeo = new THREE.TorusGeometry(RING_R, 0.42, 8, 48);
  geos.push(ringGeo);
  const ringGold = new THREE.MeshBasicMaterial({ color: 0x4de8ff, toneMapped: false });
  const ringSoon = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, toneMapped: false });
  const ringIdle = new THREE.MeshBasicMaterial({ color: 0x9fe3ff, transparent: true, opacity: 0.22, depthWrite: false });
  const ringDone = new THREE.MeshBasicMaterial({ color: 0x5cff8a, transparent: true, opacity: 0.18, depthWrite: false });
  mats.push(ringGold, ringSoon, ringIdle, ringDone);
  const course = SKYWAY.map((r, i) => {
    const pos = new THREE.Vector3(r.x, r.y, r.z);
    const a = SKYWAY[Math.max(0, i - 1)];
    const b = SKYWAY[Math.min(SKYWAY.length - 1, i + 1)];
    const dir = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z);
    // The first ring faces along the leg out of it.
    if (i === 0) dir.set(b.x - r.x, b.y - r.y, b.z - r.z);
    dir.y *= 0.5;
    dir.normalize();
    const m = new THREE.Mesh(ringGeo, ringIdle);
    m.position.copy(pos);
    m.lookAt(pos.clone().add(dir));
    m.userData.alwaysDraw = true;
    ringsGroup.add(m);
    return { pos, dir, mesh: m };
  });
  const startTex = signTexture([{ text: "SKYWAY", size: 110, color: "#4de8ff", font: "800" }, { text: "fly through to start", size: 44 }], "rgba(10,16,24,0.85)", 1024, 256, "#4de8ff");
  texs.push(startTex);
  const startSignMat = new THREE.SpriteMaterial({ map: startTex, toneMapped: false, depthWrite: false });
  mats.push(startSignMat);
  const startSign = new THREE.Sprite(startSignMat);
  startSign.scale.set(14, 3.5, 1);
  startSign.position.copy(course[0].pos).add(new THREE.Vector3(0, RING_R + 3.2, 0));
  ringsGroup.add(startSign);

  // ---- Courier beacon ------------------------------------------------------
  const beacon = new THREE.Mesh(beamGeo, beamMat);
  beacon.visible = false;
  beacon.userData.alwaysDraw = true;
  group.add(beacon);
  const ringMarkGeo = new THREE.RingGeometry(COURIER_R - 0.6, COURIER_R, 40);
  ringMarkGeo.rotateX(-Math.PI / 2);
  geos.push(ringMarkGeo);
  const beaconMark = new THREE.Mesh(ringMarkGeo, ringGold);
  beaconMark.visible = false;
  group.add(beaconMark);

  // ---- Runs -----------------------------------------------------------------
  const best: Record<Game, number | null> = { skyway: null, courier: null, ...readJson<Record<string, number | null>>(BEST_KEY, {}) };
  interface Run {
    game: Game;
    next: number;
    time: number;
    since: number;
    stops: Array<{ x: number; y: number; z: number }>;
  }
  let run: Run | null = null;
  let result: { game: Game; time: number; record: boolean; pay: number; at: number } | null = null;
  const total = (r: Run) => (r.game === "skyway" ? course.length : r.stops.length);
  const landing = (r: Run) => r.next >= total(r);

  const paintRings = () => {
    course.forEach((c, i) => {
      if (!run || run.game !== "skyway") c.mesh.material = i === 0 ? ringGold : ringIdle;
      else c.mesh.material = i === run.next ? ringGold : i === run.next + 1 ? ringSoon : i < run.next ? ringDone : ringIdle;
    });
    startSign.visible = !run;
    padBeam.visible = !!run && landing(run);
    const stop = run && run.game === "courier" && !landing(run) ? run.stops[run.next] : null;
    beacon.visible = beaconMark.visible = !!stop;
    if (stop) {
      beacon.position.set(stop.x, stop.y, stop.z);
      beacon.scale.set(COURIER_R * 0.7, 70, COURIER_R * 0.7);
      beaconMark.position.set(stop.x, stop.y + 0.08, stop.z);
    }
  };
  paintRings();

  const endRun = (done: boolean) => {
    if (!run) return;
    const r = run;
    run = null;
    if (!done) {
      events.push({ type: "run", game: r.game, phase: "off" });
      paintRings();
      return;
    }
    const prev = best[r.game];
    const record = prev === null || r.time < prev;
    if (record) {
      best[r.game] = r.time;
      writeJson(BEST_KEY, best);
    }
    const rules = PAY[r.game];
    const ask = r.time > rules.slowerThan ? 0 : record ? rules.record : rules.finish;
    const day = new Date().toISOString().slice(0, 10);
    const paid = readJson<{ d: string; n: number }>(PAID_KEY, { d: day, n: 0 });
    const already = paid.d === day ? paid.n : 0;
    const pay = payToday(ask, already);
    if (pay) writeJson(PAID_KEY, { d: day, n: already + pay });
    result = { game: r.game, time: r.time, record, pay, at: t };
    events.push({ type: "run", game: r.game, phase: "done", time: r.time, best: best[r.game] ?? r.time, record, pay });
    paintRings();
  };
  const startRun = (game: Game, stops: Run["stops"] = []) => {
    run = { game, next: game === "skyway" ? 1 : 0, time: 0, since: 0, stops };
    result = null;
    events.push({ type: "run", game, phase: "start" });
    paintRings();
  };

  const startCourier = () => {
    let seed = (Date.now() % 100000) + 1;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const stops = courierRoute(opts.pads, rand).map((p) => ({ x: p.x, y: p.y, z: p.z }));
    if (stops.length) startRun("courier", stops);
  };

  // ---- Sound: a motor whine and the thrusters' rush ------------------------------
  let ac: AudioContext | null = null;
  let whine: OscillatorNode | null = null;
  let whine2: OscillatorNode | null = null;
  let whineGain: GainNode | null = null;
  let rushGain: GainNode | null = null;
  let rushFilter: BiquadFilterNode | null = null;
  const startAudio = () => {
    if (ac) return;
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ac = new Ctx();
      // The whine moves with speed; a held tone is the point, not a stuck one.
      trustAudioContext(ac);
      const out = ac.createGain();
      out.gain.value = 0.9;
      out.connect(ac.destination);
      whine = ac.createOscillator();
      whine.type = "triangle";
      whine2 = ac.createOscillator();
      whine2.type = "sine";
      whineGain = ac.createGain();
      whineGain.gain.value = 0;
      whine.connect(whineGain);
      whine2.connect(whineGain);
      whineGain.connect(out);
      whine.start();
      whine2.start();
      const len = ac.sampleRate * 2;
      const buf = ac.createBuffer(1, len, ac.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const src = ac.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      rushFilter = ac.createBiquadFilter();
      rushFilter.type = "bandpass";
      rushFilter.Q.value = 0.7;
      rushFilter.frequency.value = 700;
      rushGain = ac.createGain();
      rushGain.gain.value = 0;
      src.connect(rushFilter).connect(rushGain).connect(out);
      src.start();
    } catch {
      ac = null;
    }
  };
  const updateAudio = (dt: number) => {
    if (!ac || !whine || !whine2 || !whineGain || !rushGain || !rushFilter) return;
    if (inCar && ac.state === "suspended") void ac.resume();
    const on = inCar && !opts.muted();
    const sp = groundSpeed(s);
    const k = Math.min(1, dt * 5);
    const f = 140 + sp * 13 + s.thrust * 60;
    whine.frequency.value += (f - whine.frequency.value) * k;
    whine2.frequency.value += (f * 1.5 - whine2.frequency.value) * k;
    whineGain.gain.value += ((on ? 0.012 + Math.min(0.03, sp * 0.0006) : 0) - whineGain.gain.value) * k;
    const air = s.mode === "drive" ? 0 : 1;
    rushGain.gain.value += ((on ? air * (0.03 + s.thrust * 0.07) + (lastInput.boost && inCar ? 0.03 : 0) : 0) - rushGain.gain.value) * k;
    rushFilter.frequency.value += (500 + s.thrust * 900 - rushFilter.frequency.value) * k;
  };

  // ---- Camera ------------------------------------------------------------------
  const shot = { eye: new THREE.Vector3(), look: new THREE.Vector3(), fov: 62, up: new THREE.Vector3(0, 1, 0) };
  let camFresh = true;
  let lastDt = 1 / 60;
  /** The lens relative to the car, smoothed, so a fast car never outruns it. */
  const camOff = new THREE.Vector3();
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();

  const feet = new THREE.Vector3();
  const carPos = () => feet.set(s.pos.x, s.pos.y, s.pos.z);

  const placeModel = () => {
    model.group.position.set(s.pos.x, s.pos.y + (s.mode === "drive" ? 0 : Math.sin(t * 2.3) * 0.06 * s.fold), s.pos.z);
    model.group.rotation.set(0, s.yaw, 0);
    model.body.rotation.set(s.pitch, 0, -s.roll, "YXZ");
    model.pose(s.fold, s.thrust, s.spin, s.wheelSteer, inCar ? lastInput.boost : 0, t);
  };

  const nearCar = (p: THREE.Vector3) => !inCar && Math.hypot(p.x - s.pos.x, p.z - s.pos.z) < REACH && Math.abs(p.y - s.pos.y) < 2.5;

  const getOut = () => {
    inCar = false;
    autoLand = false;
    lastInput = idleInput();
    const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw);
    const rx = -fz, rz = fx;
    // Driver's side first, then the other, then behind.
    for (const [ox, oz] of [[-rx * 2.1, -rz * 2.1], [rx * 2.1, rz * 2.1], [-fx * 3.4, -fz * 3.4]]) {
      const x = s.pos.x + ox, z = s.pos.z + oz;
      const y = groundUnder(world, x, z, s.pos.y + 1);
      if (!world.blocked(x, z, y + 0.9) && Math.abs(y - s.pos.y) < 1.6) {
        exitAt = new THREE.Vector3(x, y, z);
        break;
      }
    }
    exitAt ??= new THREE.Vector3(s.pos.x, s.pos.y + 1.3, s.pos.z);
    s.vel.x = s.vel.z = s.vel.y = 0;
    if (run) endRun(false);
    events.push({ type: "exit" });
  };

  const api: Roadster = {
    group,
    boxes,
    entrance: new THREE.Vector3(TURNTABLE.x + 4, 0.15, TURNTABLE.z + 6.5),
    spawnYaw: Math.atan2(4, 6.5),
    update(dt, ctx) {
      t += dt;
      lastDt = dt;
      beach.paintRunway();
      if (inCar) {
        lastInput = { ...ctx.input };
        // E in the air lands you first; E while rolling fast brakes first.
        if (autoLand) lastInput = { throttle: s.mode === "drive" && forwardSpeed(s) > 0.5 ? -1 : 0, steer: 0, lift: 0, sink: 1, boost: 0 };
        const prev = tmpA.set(s.pos.x, s.pos.y, s.pos.z);
        if (stunt) {
          // A stunt owns the car. Space on the way down flies you out of it.
          if (stunt.phase === "drop" && lastInput.lift > 0.5 && stunt.t > 0.35 && s.battery > 0.05) endStunt("bail");
          else {
            const r = stepStunt(stunt, dt, world.floor);
            applyStunt(stunt, dt);
            if (r === "land") endStunt("land");
          }
        } else {
          for (const ev of stepRoadster(s, lastInput, world, dt)) {
            if (ev === "liftoff") events.push({ type: "liftoff" });
            else if (ev === "touchdown") events.push({ type: "touchdown" });
            else if (ev === "bump") events.push({ type: "bump" });
            else if (ev === "splashdown") events.push({ type: "splash" });
            else if (ev === "flat") events.push({ type: "flat" });
          }
          if (s.mode === "drive" && !autoLand) {
            const g = stuntGate(prev, s.pos, s.yaw, forwardSpeed(s));
            if (g?.fast) startStunt(g.kind, forwardSpeed(s));
            else if (g) slowNoteUntil = t + 3.5;
          }
        }
        if (autoLand && s.mode === "drive" && groundSpeed(s) < 1.5) getOut();
        // Lost: fell out of the world. Back to the showroom.
        if (s.pos.y < -20 || Math.abs(s.pos.x) > 3000 || Math.abs(s.pos.z) > 3000) {
          s = home();
          onTable = true;
          camFresh = true;
        }
        onTable = false;
        const cur = tmpB.set(s.pos.x, s.pos.y, s.pos.z);
        // Charging on the pad.
        const onPad = s.mode === "drive" && Math.hypot(s.pos.x - PAD.x, s.pos.z - PAD.z) < PAD.r && s.pos.y < 1;
        if (onPad) s.battery = Math.min(1, s.battery + dt * 0.25);
        // The runs.
        if (run) {
          run.time += dt;
          run.since += dt;
          if (run.since > GIVE_UP_S) endRun(false);
        }
        if (run && !landing(run)) {
          if (run.game === "skyway") {
            const c = course[run.next];
            if (throughRing(prev, cur, c.pos, c.dir, RING_R)) {
              run.next++;
              run.since = 0;
              events.push({ type: "run", game: "skyway", phase: "step", n: run.next, total: course.length });
              paintRings();
            }
          } else {
            const p = run.stops[run.next];
            if (s.mode === "drive" && Math.hypot(s.pos.x - p.x, s.pos.z - p.z) < COURIER_R && Math.abs(s.pos.y - p.y) < 2) {
              run.next++;
              run.since = 0;
              events.push({ type: "run", game: "courier", phase: "step", n: run.next, total: run.stops.length });
              paintRings();
            }
          }
        } else if (run && landing(run)) {
          if (onPad) endRun(true);
        } else if (!run && s.mode !== "drive") {
          const c = course[0];
          if (throughRing(prev, cur, c.pos, c.dir, RING_R)) startRun("skyway");
        }
      } else {
        lastInput = idleInput();
        // Parked: settle the wheels down and the thrusters off.
        if (s.mode !== "drive") {
          stepRoadster(s, { throttle: 0, steer: 0, lift: 0, sink: 1, boost: 0 }, world, dt);
        } else {
          s.fold = Math.max(0, s.fold - dt / 0.7);
          s.thrust *= Math.exp(-dt * 4);
          s.pitch *= Math.exp(-dt * 4);
          s.roll *= Math.exp(-dt * 4);
        }
        if (onTable) s.yaw += dt * 0.22;
        // Left far away for a while: the Skyport fetches it home.
        const far = Math.hypot(ctx.player.x - s.pos.x, ctx.player.z - s.pos.z) > 220 && Math.hypot(ctx.player.x - TURNTABLE.x, ctx.player.z - TURNTABLE.z) > 60;
        awayFor = !onTable && far ? awayFor + dt : 0;
        if (awayFor > 45) {
          s = home();
          onTable = true;
          awayFor = 0;
        }
      }
      if (result && t - result.at > 9) result = null;
      placeModel();
      ringsGroup.visible = inCar;
      beach.beacon.visible = !inCar;
      updateAudio(dt);
      return inCar ? carPos() : null;
    },
    act(player) {
      if (inCar && stunt) return true;
      if (inCar) {
        if (s.mode === "drive" && groundSpeed(s) < 12) getOut();
        else if (s.mode === "drive") {
          // Rolling fast: brake to a stop first, then out.
          autoLand = true;
        } else autoLand = !autoLand;
        return true;
      }
      if (!nearCar(player)) return false;
      inCar = true;
      onTable = false;
      autoLand = false;
      exitAt = null;
      camFresh = true;
      startAudio();
      events.push({ type: "board" });
      return true;
    },
    driving: () => inCar,
    near: (p) => nearCar(p),
    ui(player) {
      const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw);
      let target: RoadsterUi["target"] = null;
      let tp: { x: number; y: number; z: number } | null = null;
      if (inCar) {
        if (run && landing(run)) tp = { x: PAD.x, y: 0, z: PAD.z };
        else if (run && run.game === "skyway") tp = course[run.next].pos;
        else if (run) tp = run.stops[run.next];
        else if (s.mode !== "drive") tp = course[0].pos;
      }
      let label: string | undefined;
      // On the road with nothing on: point at the stunt beach until you are on it.
      if (inCar && !tp && !stunt && s.mode === "drive" && !(Math.abs(s.pos.x - HOP.x) < 14 && s.pos.z < HOP.z + 45 && s.pos.z > LOOP.z0 - 12)) {
        tp = { x: HOP.x, y: s.pos.y, z: HOP.z + 30 };
        label = "Volt Loop and Car Hop";
      }
      if (tp) {
        const dx = tp.x - s.pos.x, dz = tp.z - s.pos.z;
        const ang = Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
        target = { dist: Math.round(Math.hypot(dx, dz)), rel: ang, up: Math.round(tp.y - s.pos.y), label };
      }
      const ground = inCar ? groundUnder(world, s.pos.x, s.pos.z, s.pos.y) : s.pos.y;
      let note: string | null = null;
      if (inCar) {
        const lane = Math.abs(s.pos.x - LOOP.x) < 4 && Math.abs(Math.atan2(Math.sin(s.yaw), Math.cos(s.yaw))) < 0.6;
        if (stunt?.kind === "loop") note = stunt.phase === "climb" ? "VOLT LOOP!" : stunt.phase === "hang" ? "Hanging on by suction..." : "Rolling upright. Hold Space to fly out";
        else if (stunt?.kind === "hop") note = "CAR HOP!";
        else if (t < slowNoteUntil) note = "Too slow! Hit it at 30+ mph";
        else if (autoLand) note = s.mode === "drive" ? "Stopping" : "Landing";
        else if (s.battery <= 0) note = "Battery flat: thrusters gliding you down";
        else if (s.battery < 0.15 && s.mode !== "drive") note = "Battery low: land to recharge";
        else if (run && landing(run)) note = "Land on the Skyport pad to stop the clock";
        else if (run?.game === "courier") note = "Land inside the beam on the rooftop";
        else if (s.mode === "drive" && lane && s.pos.z > HOP.z && s.pos.z < HOP.z + 45) note = "Car Hop ahead: floor it, 30+ mph";
        else if (s.mode === "drive" && lane && s.pos.z > LOOP.z0 && s.pos.z < LOOP.z0 + 60 && s.pos.z < HOP.cars[HOP.cars.length - 1]) note = "Volt Loop ahead: floor it, 30+ mph";
      }
      return {
        near: nearCar(player),
        inCar,
        mode: s.mode,
        mph: Math.round(Math.abs(inCar ? Math.hypot(groundSpeed(s), s.mode === "drive" ? 0 : s.vel.y * 0.3) : 0) * 2.237),
        ft: Math.max(0, Math.round((s.pos.y - ground) * 3.28)),
        battery: Math.round(s.battery * 100),
        boosting: inCar && lastInput.boost > 0.5 && s.battery > 0.02,
        charging: inCar && s.mode === "drive" && Math.hypot(s.pos.x - PAD.x, s.pos.z - PAD.z) < PAD.r && s.battery < 1,
        paint: PAINTS[paintIx].name,
        run: run ? { game: run.game, step: run.next, total: total(run), time: run.time, best: best[run.game], landing: landing(run) } : null,
        target,
        note,
        result: result ? { game: result.game, time: result.time, record: result.record, pay: result.pay } : null,
        stunt: stunt?.kind ?? null,
      };
    },
    cameraShot(first) {
      if (!inCar) return null;
      if (first) {
        // Out of the top of the windscreen: the glass is a dark shell with no inside.
        model.body.updateWorldMatrix(true, false);
        shot.eye.set(0, 1.42, -0.75);
        model.body.localToWorld(shot.eye);
        shot.look.set(0, 0.9, -12);
        model.body.localToWorld(shot.look);
        shot.up.set(0, 1, 0).transformDirection(model.body.matrixWorld);
        shot.fov = 68 + Math.min(12, groundSpeed(s) * 0.14);
        stuntCamFresh = camFresh = true;
        return shot;
      }
      if (stunt) {
        // A grandstand view from the side of the lane, so the whole arc reads.
        const want = stunt.kind === "loop"
          ? tmpA.set(LOOP.x + 26, beach.loopBase + LOOP.r + 2.5, LOOP.z0 + 7)
          : tmpA.set(HOP.x + 17, beach.hopBase + 3.5, HOP.cars[2] + 3);
        const look = tmpB.set(s.pos.x, s.pos.y + 0.8, s.pos.z);
        if (stuntCamFresh) {
          stuntEye.copy(shot.eye);
          stuntLook.copy(look);
          stuntCamFresh = false;
        }
        const k = 1 - Math.exp(-Math.min(0.1, lastDt) * 3.5);
        stuntEye.lerp(want, k);
        stuntLook.lerp(look, 1 - Math.exp(-Math.min(0.1, lastDt) * 10));
        shot.eye.copy(stuntEye);
        shot.look.copy(stuntLook);
        shot.fov += (52 - shot.fov) * k;
        shot.up.set(0, 1, 0);
        return shot;
      }
      const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw);
      const sp = groundSpeed(s);
      const air = s.mode !== "drive";
      const back = 7.2 + Math.min(5, sp * 0.06) + (air ? 1.5 : 0);
      const up = air ? 2.6 + Math.max(-1.5, Math.min(2, -s.vel.y * 0.12)) : 2.1;
      const want = tmpA.set(s.pos.x - fx * back, s.pos.y + up, s.pos.z - fz * back);
      // Do not put the lens inside a wall: pull in until it is clear.
      for (let i = 0; i < 6 && world.blocked(want.x, want.z, want.y); i++) {
        want.x += (s.pos.x - want.x) * 0.35;
        want.z += (s.pos.z - want.z) * 0.35;
        want.y += 0.4;
      }
      const floor = groundUnder(world, want.x, want.z, want.y) + 0.6;
      if (want.y < floor) want.y = floor;
      want.x -= s.pos.x;
      want.y -= s.pos.y;
      want.z -= s.pos.z;
      if (camFresh) {
        camOff.copy(want);
        camFresh = false;
      } else camOff.lerp(want, 1 - Math.exp(-Math.min(0.1, lastDt) * 6));
      shot.eye.set(s.pos.x + camOff.x, s.pos.y + camOff.y, s.pos.z + camOff.z);
      // A little shake on a bump.
      if (s.bumpAge < 0.4) {
        const k = (0.4 - s.bumpAge) * 0.5;
        shot.eye.x += (Math.random() - 0.5) * k;
        shot.eye.y += (Math.random() - 0.5) * k;
      }
      shot.look.set(s.pos.x + fx * 4, s.pos.y + 1.0 + (air ? s.vel.y * 0.08 : 0), s.pos.z + fz * 4);
      shot.fov = 60 + Math.min(16, sp * 0.18) + (lastInput.boost && inCar ? 5 : 0);
      // Lean the horizon a touch with the bank.
      shot.up.set(Math.cos(s.yaw) * s.roll * 0.25, 1, -Math.sin(s.yaw) * s.roll * 0.25).normalize();
      return shot;
    },
    events() {
      return events.splice(0);
    },
    exitPoint() {
      const e = exitAt;
      exitAt = null;
      return e;
    },
    toggleCourier() {
      if (!inCar) return;
      if (run?.game === "courier") endRun(false);
      else {
        if (run) endRun(false);
        startCourier();
      }
    },
    stow() {
      if (!inCar) return;
      inCar = false;
      autoLand = false;
      lastInput = idleInput();
      if (run) endRun(false);
      s = home();
      onTable = true;
      awayFor = 0;
    },
    nextPaint() {
      paintIx = (paintIx + 1) % PAINTS.length;
      model.setPaint(paintIx);
      writeJson(PAINT_KEY, paintIx);
    },
    dev: {
      state: () => s,
      place(x, y, z, yaw = s.yaw, mode = s.mode) {
        s.pos.x = x;
        s.pos.y = y;
        s.pos.z = z;
        s.yaw = yaw;
        s.mode = mode;
        s.fold = mode === "drive" ? 0 : 1;
        s.vel.x = s.vel.y = s.vel.z = 0;
        onTable = false;
        camFresh = true;
      },
      board() {
        if (!inCar) {
          inCar = true;
          onTable = false;
          camFresh = true;
          events.push({ type: "board" });
        }
      },
      rings: () => course.map((c) => c.pos.toArray() as [number, number, number]),
      route: () => (run?.stops ?? []).map((p) => [p.x, p.y, p.z] as [number, number, number]),
      passRing(i) {
        if (!run || run.game !== "skyway") startRun("skyway");
        if (run) {
          run.next = Math.max(run.next, i + 1);
          paintRings();
        }
      },
      snapCam() {
        camFresh = true;
      },
      runUp(kind, speed) {
        const z = kind === "loop" ? LOOP.z0 + 8 : HOP.z + 8;
        api.dev.place(LOOP.x, world.floor(LOOP.x, z, 30), z, 0, "drive");
        s.vel.x = 0;
        s.vel.z = -speed;
      },
      stunt: () => stunt,
      probe: (x, z, y = 60) => ({ floor: world.floor(x, z, y), blocked: world.blocked(x, z, Math.max(0.5, world.floor(x, z, y) + 0.9)), wet: world.wet(x, z) }),
      land() {
        const p = run?.stops[run.next];
        if (run && run.game === "courier" && p && !landing(run)) api.dev.place(p.x, p.y, p.z, s.yaw, "drive");
        else api.dev.place(PAD.x, 0.05, PAD.z, s.yaw, "drive");
      },
    },
    dispose() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((x) => x.dispose());
      model.dispose();
      beach.dispose();
      try {
        whine?.stop();
        whine2?.stop();
        void ac?.close();
      } catch {
        /* already closed */
      }
      ac = null;
    },
  };
  placeModel();
  return api;
}
