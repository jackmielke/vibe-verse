/**
 * Defend London: the engine. Owns the renderer, the loop, input, the raiders,
 * every shell, bomb, parachute and puff, the searchlights, the balloons, the
 * AI gun crews, and the player's gun post or biplane.
 *
 * The page (`src/pages/DefendLondon.tsx`) draws the menus from `onHud` and
 * calls the small API at the bottom. Rules live in `rules.ts`, flight in
 * `flight.ts`, models in `models.ts`, the city in `world.ts`.
 *
 * `window.__london` is the test hook: `settle(s)` steps the simulation without
 * drawing (SwiftShader draws about one frame a second), `shot()` poses the
 * camera, `snapshot()` returns the frame as a data URL.
 */
import * as THREE from "three";
import { createFlock, blankPose, type PenguinPose } from "@/city/snow/penguins";
import { LondonAudio } from "./audio";
import { createModels, type ModelKind } from "./models";
import { forward, hurtPlane, newFlight, stepFlight, type Flight, type FlightInput } from "./flight";
import {
  apply, BOMB_CHILL, CITY_HP, crewSpread, fireInterval, GUN_DAMAGE, lead, LIT_BONUS, LULL, medal, offer,
  RAIDER, score as scoreFor, segHits, SHELL_DAMAGE, START_UPGRADES, totalRaiders, waveSchedule, waveSpec,
  WAVES_TO_WIN, type Medal, type RaiderKind, type UpgradeId, type Upgrades,
} from "./rules";
import { buildLondon, riverZ, RIVER_W } from "./world";

export type Phase = "title" | "siren" | "raid" | "upgrade" | "won" | "over";
export type Mode = "gun" | "plane";

export interface Hud {
  phase: Phase;
  wave: number;
  cleared: number;
  hp: number;
  score: number;
  mode: Mode;
  post: number;
  postName: string;
  left: number;
  banner: string | null;
  offer: UpgradeId[];
  medal: Medal;
  planeHp: number;
  scrambleIn: number;
  toast: string | null;
  upgrades: Upgrades;
  zoom: boolean;
}

interface Raider {
  id: number;
  kind: RaiderKind;
  group: THREE.Group;
  props: THREE.Object3D[];
  hp: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  roll: number;
  pitch: number;
  target: { x: number; z: number; name: string };
  bombT: number;
  near: boolean;
  passes: number;
  state: "fly" | "down" | "gone";
  downT: number;
  lit: boolean;
  gunT: number;
  loiter: number;
  /** Seconds since the last pass, so nobody circles forever. */
  passT: number;
}

interface Shell {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number;
  owner: "player" | "crew" | "plane" | "enemy";
}

interface Bomb { x: number; y: number; z: number; vx: number; vy: number; vz: number; whistled: boolean }
interface Chute { pose: PenguinPose; vy: number; t: number; sway: number; color: number }
interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; s0: number; s1: number; c: THREE.Color; glow: boolean }

const SHELL_SPEED = 330;
const MG_SPEED = 520;
const G = 9.8;

export interface LondonEngine {
  start(): void;
  setMode(m: Mode): void;
  setPost(i: number): void;
  pick(id: UpgradeId): void;
  continueEndless(): void;
  setFiring(on: boolean): void;
  setStick(x: number, y: number): void;
  setMuted(m: boolean): void;
  toggleZoom(): void;
  dispose(): void;
}

export function createLondon(container: HTMLElement, overlay: HTMLCanvasElement, onHud: (h: Hud) => void): LondonEngine {
  const low = matchMedia("(pointer: coarse)").matches || window.innerWidth < 700;
  const renderer = new THREE.WebGLRenderer({ antialias: !low, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 1.5 : 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  container.appendChild(renderer.domElement);
  renderer.domElement.style.display = "block";
  renderer.domElement.style.touchAction = "none";

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x101830, 0.0011);
  const camera = new THREE.PerspectiveCamera(70, 1, 0.5, 5000);
  const world = buildLondon({ low });
  scene.add(world.group);
  const models = createModels();
  const audio = new LondonAudio();
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);

  // ---- Shared effects: puffs (smoke and glow), tracers, bombs ---------------
  const dot = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.45, "rgba(255,255,255,0.55)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return keep(t);
  })();
  const PUFFS = 700;
  const quad = keep(new THREE.PlaneGeometry(1, 1));
  const smokeMesh = new THREE.InstancedMesh(quad, keep(new THREE.MeshBasicMaterial({ map: dot, transparent: true, depthWrite: false, opacity: 0.85 })), PUFFS);
  const glowMesh = new THREE.InstancedMesh(quad, keep(new THREE.MeshBasicMaterial({ map: dot, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })), PUFFS);
  for (const m of [smokeMesh, glowMesh]) {
    m.frustumCulled = false;
    m.count = 0;
    m.setColorAt(0, new THREE.Color());
    scene.add(m);
  }
  const puffs: Puff[] = [];
  const puff = (x: number, y: number, z: number, o: Partial<Puff> = {}) => {
    if (puffs.length >= PUFFS * 2 - 4) puffs.shift();
    puffs.push({ x, y, z, vx: 0, vy: 0, vz: 0, life: 0, max: 1, s0: 2, s1: 6, c: new THREE.Color(0x444444), glow: false, ...o });
  };
  const TRACERS = 400;
  const tracerMesh = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(0.25, 0.25, 1)), keep(new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })), TRACERS);
  tracerMesh.frustumCulled = false;
  tracerMesh.count = 0;
  tracerMesh.setColorAt(0, new THREE.Color());
  scene.add(tracerMesh);
  const BOMBS = 120;
  const bombMesh = new THREE.InstancedMesh(keep(new THREE.SphereGeometry(1.5, 12, 8)), keep(new THREE.MeshLambertMaterial({ color: 0xf4fbff, emissive: 0x8ab8d8, emissiveIntensity: 0.35 })), BOMBS);
  bombMesh.frustumCulled = false;
  bombMesh.count = 0;
  scene.add(bombMesh);
  const CHUTES = 80;
  const flock = createFlock(CHUTES);
  scene.add(flock.group);
  const canopyMesh = new THREE.InstancedMesh(keep(new THREE.SphereGeometry(2.2, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2)), keep(new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide })), CHUTES);
  canopyMesh.frustumCulled = false;
  canopyMesh.count = 0;
  canopyMesh.setColorAt(0, new THREE.Color());
  scene.add(canopyMesh);
  const chuteLines = new THREE.LineSegments(keep(new THREE.BufferGeometry()), keep(new THREE.LineBasicMaterial({ color: 0xd8dde4, transparent: true, opacity: 0.7 })));
  chuteLines.frustumCulled = false;
  scene.add(chuteLines);

  // ---- Guns at the posts and the batteries ---------------------------------
  const gunMat = keep(new THREE.MeshStandardMaterial({ color: 0x4a5040, roughness: 0.6, metalness: 0.4 }));
  const barrelGeo = keep(new THREE.CylinderGeometry(0.16, 0.2, 4.2, 8));
  barrelGeo.rotateX(Math.PI / 2);
  barrelGeo.translate(0, 0, 2.1);
  const baseGeo = keep(new THREE.CylinderGeometry(1.1, 1.4, 1.4, 10));
  const makeGun = (x: number, y: number, z: number) => {
    const root = new THREE.Group();
    root.position.set(x, y, z);
    root.add(new THREE.Mesh(baseGeo, gunMat));
    const yawG = new THREE.Group();
    yawG.position.y = 1;
    const pitchG = new THREE.Group();
    yawG.add(pitchG);
    for (const s of [-0.35, 0.35]) {
      const b = new THREE.Mesh(barrelGeo, gunMat);
      b.position.x = s;
      pitchG.add(b);
    }
    root.add(yawG);
    scene.add(root);
    return { root, yawG, pitchG, cool: Math.random(), aimYaw: 0, aimPitch: 0.6 };
  };
  const postGuns = world.posts.map((p) => makeGun(p.x, p.y - 1.4, p.z));
  const crewGuns = world.batteries.map((b) => makeGun(b.x, b.y - 1.4, b.z));
  // First-person barrels for the manned post.
  const fpGun = new THREE.Group();
  for (const s of [-0.5, 0.5]) {
    const b = new THREE.Mesh(barrelGeo, gunMat);
    b.position.set(s * 1.3, -0.75, 0);
    b.scale.set(0.45, 0.45, 0.55);
    fpGun.add(b);
  }
  // Camera looks down -z; the barrels are built along +z.
  fpGun.rotation.y = Math.PI;
  fpGun.position.z = -0.6;
  camera.add(fpGun);
  scene.add(camera);

  // ---- Searchlights ---------------------------------------------------------
  const beamGeo = keep(new THREE.CylinderGeometry(9, 0.6, 700, 20, 1, true));
  beamGeo.translate(0, 350, 0);
  beamGeo.rotateX(Math.PI / 2); // apex at the origin, pointing +z
  const beamMat = keep(new THREE.MeshBasicMaterial({ color: 0xcfe0ff, transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  const lights = world.searchlights.map((s, i) => {
    const m = new THREE.Mesh(beamGeo, beamMat);
    m.position.set(s.x, s.y, s.z);
    m.visible = false;
    scene.add(m);
    return { mesh: m, phase: i * 1.7, lock: -1, dir: new THREE.Vector3(0, 1, 0), scanT: 0 };
  });

  // ---- Barrage balloons -----------------------------------------------------
  const balloons: Array<{ group: THREE.Group; x: number; z: number; top: number; ph: number }> = [];
  const cableGeo = keep(new THREE.BufferGeometry());
  const cables = new THREE.LineSegments(cableGeo, keep(new THREE.LineBasicMaterial({ color: 0x6b7280, transparent: true, opacity: 0.6 })));
  cables.frustumCulled = false;
  scene.add(cables);
  const syncBalloons = (n: number) => {
    while (balloons.length < n) {
      const k = balloons.length;
      const a = k * 2.399 + 0.4;
      const rr = 140 + (k % 4) * 95;
      const x = Math.sin(a) * rr;
      let z = Math.cos(a) * rr;
      if (Math.abs(z - riverZ(x)) < RIVER_W) z += 60;
      const { group } = models.make("balloon");
      const top = 85 + (k % 3) * 14;
      group.position.set(x, top, z);
      scene.add(group);
      balloons.push({ group, x, z, top, ph: k });
    }
    const pts: number[] = [];
    for (const b of balloons) pts.push(b.x, 0, b.z, b.group.position.x, b.group.position.y - 3, b.group.position.z);
    cableGeo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  };

  // ---- The player's plane ---------------------------------------------------
  const player = models.make("player");
  {
    const skin = keep(new THREE.MeshStandardMaterial({ color: 0xe8b88a, roughness: 0.7 }));
    const leather = keep(new THREE.MeshStandardMaterial({ color: 0x5a3a20, roughness: 0.8 }));
    const head = new THREE.Mesh(keep(new THREE.SphereGeometry(0.32, 12, 10)), skin);
    head.position.set(0, 0.95, -0.3);
    const cap = new THREE.Mesh(keep(new THREE.SphereGeometry(0.34, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2)), leather);
    cap.position.set(0, 1.0, -0.3);
    const scarf = new THREE.Mesh(keep(new THREE.BoxGeometry(0.12, 0.08, 1.4)), keep(new THREE.MeshStandardMaterial({ color: 0xf2f2f2 })));
    scarf.position.set(0.15, 0.75, -1.0);
    scarf.name = "scarf";
    player.group.add(head, cap, scarf);
  }
  player.group.visible = false;
  scene.add(player.group);

  // ---- State ----------------------------------------------------------------
  let phase: Phase = "title";
  let mode: Mode = "gun";
  let post = 0;
  let wave = 0;
  let cleared = 0;
  let hp = CITY_HP;
  let score = 0;
  let upgrades: Upgrades = { ...START_UPGRADES };
  let phaseT = 0;
  let schedule: ReturnType<typeof waveSchedule> = [];
  let spawned = 0;
  let banner: string | null = null;
  let offerList: UpgradeId[] = [];
  let endless = false;
  let toast: string | null = null;
  let toastT = 0;
  let scrambleCool = 0;
  let zoom = false;
  const raiders: Raider[] = [];
  const shells: Shell[] = [];
  const bombs: Bomb[] = [];
  const chutes: Chute[] = [];
  let nextId = 1;
  let aimYaw = 0;
  let aimPitch = 0.45;
  let firing = false;
  let fireCool = 0;
  let flight: Flight | null = null;
  const stick = { x: 0, y: 0 };
  const keys = new Set<string>();
  let shotCam: { eye: THREE.Vector3; look: THREE.Vector3; fov: number } | null = null;
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();

  const say = (s: string, t = 3.5) => { toast = s; toastT = t; };

  const resetRound = () => {
    for (const r of raiders) scene.remove(r.group);
    raiders.length = 0;
    shells.length = 0;
    bombs.length = 0;
    chutes.length = 0;
    puffs.length = 0;
    world.thaw();
    hp = CITY_HP;
    score = 0;
    wave = 0;
    cleared = 0;
    upgrades = { ...START_UPGRADES };
    endless = false;
    syncBalloons(upgrades.balloons);
  };

  const nextWave = () => {
    wave++;
    const spec = waveSpec(wave);
    schedule = waveSchedule(spec);
    spawned = 0;
    phase = "siren";
    phaseT = 0;
    const bits: string[] = [];
    if (spec.zeppelins) bits.push(`${spec.zeppelins} zeppelin${spec.zeppelins > 1 ? "s" : ""}`);
    bits.push(`${spec.bombers} bombers`);
    if (spec.fighters) bits.push(`${spec.fighters} fighters`);
    banner = `AIR RAID! Wave ${wave}: ${bits.join(", ")}`;
    audio.siren();
    void totalRaiders;
  };

  const spawn = (kind: RaiderKind, bearing: number) => {
    const st = RAIDER[kind];
    const { group, props } = models.make(kind);
    const R = 820;
    const pos = new THREE.Vector3(Math.sin(bearing) * R, st.alt + (Math.random() - 0.5) * 20, Math.cos(bearing) * R);
    const pool = kind === "fighter" ? world.targets : world.targets.slice(0, kind === "zeppelin" ? 4 : 8);
    const target = pool[Math.floor(Math.random() * pool.length)];
    const yaw = Math.atan2(target.x - pos.x, target.z - pos.z);
    const r: Raider = {
      id: nextId++, kind, group, props, hp: st.hp, pos, vel: new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(st.speed),
      yaw, roll: 0, pitch: 0, target, bombT: 0, near: false, passes: 0, state: "fly", downT: 0, lit: false, gunT: 1 + Math.random() * 2,
      loiter: Math.random() * Math.PI * 2, passT: 0,
    };
    group.position.copy(pos);
    scene.add(group);
    raiders.push(r);
    return r;
  };

  const shootDown = (r: Raider, by: "player" | "crew" | "plane" | "cable") => {
    if (r.state !== "fly") return;
    r.state = "down";
    r.downT = 0;
    const pts = scoreFor(r.kind, r.lit, by === "player" || by === "plane");
    score += pts;
    audio.down(r.kind === "zeppelin");
    for (let k = 0; k < 14; k++) puff(r.pos.x, r.pos.y, r.pos.z, { vx: (Math.random() - 0.5) * 14, vy: (Math.random() - 0.5) * 14, vz: (Math.random() - 0.5) * 14, max: 0.6, s0: 3, s1: 10, c: new THREE.Color(0xffb04a), glow: true });
    // The crew bail out under their umbrellas.
    for (let k = 0; k < RAIDER[r.kind].crew; k++) {
      if (chutes.length >= CHUTES) break;
      const p = blankPose();
      p.x = r.pos.x + (Math.random() - 0.5) * 8;
      p.y = r.pos.y - 2 - k * 3;
      p.z = r.pos.z + (Math.random() - 0.5) * 8;
      p.scale = 1.6;
      p.color = [0x7fd0ff, 0xffffff, 0xff8a2a][k % 3];
      p.crown = r.kind === "zeppelin" && k === 0;
      chutes.push({ pose: p, vy: -3.2 - Math.random(), t: 0, sway: Math.random() * 6, color: [0xff5a5a, 0x5ab0ff, 0xffd34d, 0x7ce38b][Math.floor(Math.random() * 4)] });
    }
    if (by === "cable") say("A raider snagged a balloon cable!");
    else if (r.kind === "zeppelin") say(by === "crew" ? "The crews brought down a zeppelin!" : "ZEPPELIN DOWN! Its crew are floating home.");
  };

  const damage = (r: Raider, dmg: number, by: "player" | "crew" | "plane") => {
    if (r.state !== "fly") return;
    r.hp -= dmg * (r.lit ? LIT_BONUS : 1);
    if (by !== "crew") audio.hit();
    if (r.hp <= 0) shootDown(r, by);
  };

  const fireShell = (from: THREE.Vector3, dir: THREE.Vector3, speed: number, owner: Shell["owner"], inherit?: THREE.Vector3) => {
    shells.push({
      x: from.x, y: from.y, z: from.z,
      vx: dir.x * speed + (inherit?.x ?? 0), vy: dir.y * speed + (inherit?.y ?? 0), vz: dir.z * speed + (inherit?.z ?? 0),
      life: owner === "plane" || owner === "enemy" ? 1.4 : 2.6, owner,
    });
  };

  const aimDir = (yaw: number, pitch: number) => new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));

  // ---- Simulation -------------------------------------------------------------
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();

  const step = (dt: number, t: number) => {
    phaseT += dt;
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) toast = null; }
    scrambleCool = Math.max(0, scrambleCool - dt);
    world.update(dt, t);

    if (phase === "siren" && phaseT > 4) {
      phase = "raid";
      phaseT = 0;
      banner = null;
    }
    if (phase === "raid") {
      while (spawned < schedule.length && schedule[spawned].at <= phaseT) {
        spawn(schedule[spawned].kind, schedule[spawned].bearing);
        spawned++;
      }
      const alive = raiders.some((r) => r.state !== "gone");
      if (spawned >= schedule.length && !alive && phaseT > 3) {
        cleared++;
        audio.allClear();
        for (const r of raiders) scene.remove(r.group);
        raiders.length = 0;
        if (cleared === WAVES_TO_WIN && !endless) {
          phase = "won";
        } else {
          phase = "upgrade";
          offerList = offer(upgrades, hp, wave);
          if (!offerList.length) setTimeout(() => { if (phase === "upgrade") nextWave(); }, LULL * 1000);
        }
        phaseT = 0;
      }
    }
    if (hp <= 0 && phase !== "over") {
      hp = 0;
      phase = "over";
      phaseT = 0;
    }

    // Raiders.
    let nearest = Infinity;
    for (const r of raiders) {
      if (r.state === "gone") continue;
      const st = RAIDER[r.kind];
      for (const p of r.props) p.rotation.z += dt * 40;
      if (r.state === "fly") {
        let desiredYaw = r.yaw;
        let desiredPitch = 0;
        const altGoal = st.alt;
        if (r.kind === "fighter") {
          if (flight && mode === "plane" && flight.spiral <= 0) {
            const dx = flight.x - r.pos.x, dy = flight.y - r.pos.y, dz = flight.z - r.pos.z;
            desiredYaw = Math.atan2(dx, dz);
            desiredPitch = Math.atan2(dy, Math.hypot(dx, dz));
            const dist = Math.hypot(dx, dy, dz);
            r.gunT -= dt;
            const fwd = v1.set(Math.sin(r.yaw) * Math.cos(r.pitch), Math.sin(r.pitch), Math.cos(r.yaw) * Math.cos(r.pitch));
            const to = v2.set(dx, dy, dz).normalize();
            if (dist < 220 && fwd.dot(to) > 0.97 && r.gunT <= 0) {
              r.gunT = 0.09;
              const spread = v2.set(to.x + (Math.random() - 0.5) * 0.06, to.y + (Math.random() - 0.5) * 0.06, to.z + (Math.random() - 0.5) * 0.06).normalize();
              fireShell(r.pos, spread, MG_SPEED, "enemy", r.vel);
              if (Math.random() < 0.1) r.gunT = 1.2;
            }
          } else {
            // Loiter round a target, swooping, then go home.
            r.passT += dt;
            if (r.passT > 70) {
              desiredYaw = Math.atan2(r.pos.x, r.pos.z);
              if (Math.hypot(r.pos.x, r.pos.z) > 950) { r.state = "gone"; scene.remove(r.group); continue; }
            }
            r.loiter += dt * 0.35;
            const tx = r.target.x + Math.sin(r.loiter) * 160;
            const tz = r.target.z + Math.cos(r.loiter) * 160;
            if (r.passT <= 70) desiredYaw = Math.atan2(tx - r.pos.x, tz - r.pos.z);
            desiredPitch = Math.max(-0.3, Math.min(0.3, (altGoal + Math.sin(r.loiter * 2) * 25 - r.pos.y) * 0.02));
          }
        } else {
          const tx = r.target.x, tz = r.target.z;
          // Where would a bomb dropped now land?
          const fall = Math.sqrt((2 * Math.max(1, r.pos.y)) / G);
          const ix = r.pos.x + r.vel.x * fall, iz = r.pos.z + r.vel.z * fall;
          const miss = Math.hypot(ix - tx, iz - tz);
          r.passT += dt;
          const leaving = r.passes >= (r.kind === "zeppelin" ? 2 : 3);
          if (leaving) desiredYaw = Math.atan2(r.pos.x, r.pos.z);
          else desiredYaw = Math.atan2(tx - ix, tz - iz) * 0.0 + Math.atan2(tx - r.pos.x, tz - r.pos.z);
          if (!leaving && miss < 45) {
            r.near = true;
            r.bombT -= dt;
            if (r.bombT <= 0 && bombs.length < BOMBS) {
              r.bombT = st.bombEvery;
              bombs.push({ x: r.pos.x, y: r.pos.y - (r.kind === "zeppelin" ? 9 : 1.5), z: r.pos.z, vx: r.vel.x, vy: 0, vz: r.vel.z, whistled: false });
            }
          } else if ((r.near && miss > 90) || r.passT > 30) {
            r.passT = 0;
            r.near = false;
            r.passes++;
            const pool = world.targets;
            r.target = pool[Math.floor(Math.random() * pool.length)];
          }
          if (leaving && Math.hypot(r.pos.x, r.pos.z) > 950) {
            r.state = "gone";
            scene.remove(r.group);
            continue;
          }
          desiredPitch = Math.max(-0.15, Math.min(0.15, (altGoal - r.pos.y) * 0.01));
        }
        let dYaw = desiredYaw - r.yaw;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        const turn = r.kind === "zeppelin" ? 0.12 : r.kind === "bomber" ? 0.4 : 1.1;
        const yawStep = Math.max(-turn * dt, Math.min(turn * dt, dYaw));
        r.yaw += yawStep;
        r.roll += (-(yawStep / dt) * (r.kind === "zeppelin" ? 0.4 : 0.9) - r.roll) * Math.min(1, dt * 2);
        r.pitch += (desiredPitch - r.pitch) * Math.min(1, dt * 1.5);
        r.vel.set(Math.sin(r.yaw) * Math.cos(r.pitch), Math.sin(r.pitch), Math.cos(r.yaw) * Math.cos(r.pitch)).multiplyScalar(st.speed);
        r.pos.addScaledVector(r.vel, dt);
        // Barrage balloon cables.
        for (const b of balloons) {
          if (r.pos.y < b.top && Math.hypot(r.pos.x - b.x, r.pos.z - b.z) < st.radius * 0.5 + 1.5) {
            if (r.kind === "zeppelin") damage(r, 12, "crew");
            else shootDown(r, "cable");
          }
        }
        // Don't fly into the ground.
        const fl = world.floor(r.pos.x, r.pos.z) + 25;
        if (r.pos.y < fl) r.pos.y = fl;
        if (r.hp < st.hp * 0.5 && Math.random() < dt * 8) puff(r.pos.x, r.pos.y, r.pos.z, { vy: 2, max: 2.5, s0: 2, s1: 9, c: new THREE.Color(0x3a3a3a) });
      } else if (r.state === "down") {
        r.downT += dt;
        if (r.kind === "zeppelin") {
          r.vel.y = Math.max(-9, r.vel.y - dt * 2);
          r.vel.x *= 1 - dt * 0.3;
          r.vel.z *= 1 - dt * 0.3;
          r.pitch += (-0.35 - r.pitch) * dt * 0.4;
          r.group.scale.y = Math.max(0.35, 1 - r.downT * 0.06);
        } else {
          // The death spiral.
          r.yaw += dt * 2.6;
          r.roll += dt * 6;
          r.pitch += (-0.9 - r.pitch) * dt;
          const sp = RAIDER[r.kind].speed * 0.8;
          r.vel.set(Math.sin(r.yaw) * sp, -14 - r.downT * 6, Math.cos(r.yaw) * sp);
        }
        r.pos.addScaledVector(r.vel, dt);
        if (Math.random() < dt * 30) puff(r.pos.x, r.pos.y, r.pos.z, { vy: 1, max: 3, s0: 2.5, s1: 11, c: new THREE.Color(0x2c2c2c) });
        if (Math.random() < dt * 12) puff(r.pos.x, r.pos.y, r.pos.z, { max: 0.4, s0: 2, s1: 4, c: new THREE.Color(0xff8a2a), glow: true });
        const fl = world.floor(r.pos.x, r.pos.z);
        if (r.pos.y <= fl + 1) {
          r.state = "gone";
          scene.remove(r.group);
          const dist = camera.position.distanceTo(r.pos);
          audio.whumpf(dist);
          for (let k = 0; k < 18; k++) puff(r.pos.x, fl + 1, r.pos.z, { vx: (Math.random() - 0.5) * 12, vy: Math.random() * 8, vz: (Math.random() - 0.5) * 12, max: 2.5, s0: 4, s1: 14, c: new THREE.Color(0xe8f4ff) });
          continue;
        }
      }
      r.group.position.copy(r.pos);
      r.group.rotation.set(-r.pitch, r.yaw, r.roll, "YXZ");
      if (r.state === "fly") nearest = Math.min(nearest, camera.position.distanceTo(r.pos));
    }

    // Searchlights.
    const nLights = Math.min(lights.length, upgrades.lights);
    lights.forEach((L, i) => {
      L.mesh.visible = i < nLights;
      if (!L.mesh.visible) return;
      let locked = L.lock >= 0 ? raiders.find((r) => r.id === L.lock && r.state === "fly") : undefined;
      if (!locked) L.lock = -1;
      const goal = v1;
      if (locked) {
        goal.copy(locked.pos).sub(L.mesh.position).normalize();
      } else {
        const a = t * 0.18 + L.phase;
        goal.set(Math.sin(a) * 0.55, 1, Math.cos(a * 0.8) * 0.55).normalize();
        L.scanT -= dt;
        if (L.scanT <= 0) {
          L.scanT = 0.4;
          for (const r of raiders) {
            if (r.state !== "fly") continue;
            const d = v2.copy(r.pos).sub(L.mesh.position);
            const dist = d.length();
            if (dist > 700) continue;
            if (d.normalize().dot(L.dir) > 0.93) { L.lock = r.id; break; }
          }
        }
      }
      L.dir.lerp(goal, Math.min(1, dt * (locked ? 2.5 : 1))).normalize();
      L.mesh.lookAt(L.mesh.position.x + L.dir.x, L.mesh.position.y + L.dir.y, L.mesh.position.z + L.dir.z);
    });
    for (const r of raiders) r.lit = lights.some((L, i) => i < nLights && L.lock === r.id);

    // Balloons sway.
    for (const b of balloons) {
      b.group.position.x = b.x + Math.sin(t * 0.3 + b.ph) * 2;
      b.group.position.y = b.top + Math.sin(t * 0.5 + b.ph) * 1.2;
      b.group.rotation.y = 0.6 + Math.sin(t * 0.2 + b.ph) * 0.3;
    }

    // AI crews.
    const crewN = Math.min(crewGuns.length, upgrades.crews);
    crewGuns.forEach((g, i) => {
      g.root.visible = true;
      if (i >= crewN || phase !== "raid") return;
      g.cool -= dt;
      let best: Raider | null = null;
      let bd = 700;
      for (const r of raiders) {
        if (r.state !== "fly") continue;
        const d = g.root.position.distanceTo(r.pos);
        if (d < bd) { bd = d; best = r; }
      }
      if (!best) return;
      const from: [number, number, number] = [g.root.position.x, g.root.position.y + 1, g.root.position.z];
      const L = lead(from, [best.pos.x, best.pos.y, best.pos.z], [best.vel.x, best.vel.y, best.vel.z], SHELL_SPEED);
      const dir = v1.set(L[0] - from[0], L[1] - from[1], L[2] - from[2]).normalize();
      g.aimYaw = Math.atan2(dir.x, dir.z);
      g.aimPitch = Math.asin(dir.y);
      g.yawG.rotation.y = g.aimYaw;
      g.pitchG.rotation.x = -g.aimPitch;
      if (g.cool <= 0) {
        g.cool = 0.55 + Math.random() * 0.4;
        const sp = crewSpread(upgrades.aim);
        dir.x += (Math.random() - 0.5) * sp * 2;
        dir.y += (Math.random() - 0.5) * sp * 2;
        dir.z += (Math.random() - 0.5) * sp * 2;
        dir.normalize();
        fireShell(v2.set(from[0], from[1], from[2]).addScaledVector(dir, 4), dir, SHELL_SPEED, "crew");
        puff(from[0] + dir.x * 4.5, from[1] + dir.y * 4.5, from[2] + dir.z * 4.5, { max: 0.12, s0: 2, s1: 3, c: new THREE.Color(0xffc46a), glow: true });
      }
    });

    // The player's gun.
    fireCool -= dt;
    const pg = postGuns[post];
    postGuns.forEach((g, i) => { g.root.visible = !(mode === "gun" && i === post && !shotCam); });
    if (mode === "gun") {
      const kx = (keys.has("ArrowRight") || keys.has("d") ? -1 : 0) + (keys.has("ArrowLeft") || keys.has("a") ? 1 : 0);
      const ky = (keys.has("ArrowUp") || keys.has("w") ? 1 : 0) + (keys.has("ArrowDown") || keys.has("s") ? -1 : 0);
      aimYaw += (kx + -stick.x) * dt * (zoom ? 0.5 : 1.3);
      aimPitch = Math.max(0.02, Math.min(1.45, aimPitch + (ky + -stick.y) * dt * (zoom ? 0.4 : 1.0)));
      pg.yawG.rotation.y = aimYaw;
      pg.pitchG.rotation.x = -aimPitch;
      if ((firing || keys.has(" ")) && fireCool <= 0 && phase !== "title") {
        fireCool = fireInterval(upgrades.rapid);
        const dir = aimDir(aimYaw, aimPitch);
        const side = (Math.random() < 0.5 ? -1 : 1) * 0.5;
        const from = v2.set(pg.root.position.x, pg.root.position.y + 2.2, pg.root.position.z)
          .add(new THREE.Vector3(Math.cos(aimYaw) * side, 0, -Math.sin(aimYaw) * side)).addScaledVector(dir, 3);
        fireShell(from, dir, SHELL_SPEED, "player");
        audio.gun();
        puff(from.x + dir.x * 2, from.y + dir.y * 2, from.z + dir.z * 2, { max: 0.1, s0: 1.5, s1: 3, c: new THREE.Color(0xffd27a), glow: true });
        fpGun.position.z = -0.3;
      }
      fpGun.position.z += (-0.6 - fpGun.position.z) * Math.min(1, dt * 12);
    }

    // The plane.
    if (mode === "plane" && flight) {
      const kx = (keys.has("ArrowRight") || keys.has("d") ? 1 : 0) - (keys.has("ArrowLeft") || keys.has("a") ? 1 : 0);
      const ky = (keys.has("ArrowUp") || keys.has("w") ? 1 : 0) - (keys.has("ArrowDown") || keys.has("s") ? 1 : 0);
      const inp: FlightInput = {
        roll: Math.max(-1, Math.min(1, kx + stick.x)),
        pitch: Math.max(-1, Math.min(1, ky - stick.y)),
        throttle: (keys.has("Shift") ? 1 : 0) - (keys.has("Control") ? 1 : 0),
      };
      const ev = stepFlight(flight, inp, dt, world.floor);
      if (ev === "bump") say("Ouch! Mind the rooftops.", 1.6);
      if (ev === "bail") {
        say("You bailed out! A barge crew fished you out of the Thames.");
        setModeInner("gun");
        scrambleCool = 8;
      } else {
        const [fx, fy, fz] = forward(flight);
        const pv = v1.set(fx, fy, fz).multiplyScalar(flight.speed);
        if ((firing || keys.has(" ")) && fireCool <= 0 && flight.spiral <= 0) {
          fireCool = 0.07;
          const side = (Math.random() < 0.5 ? -1 : 1) * 0.6;
          const from = v2.set(flight.x, flight.y + 0.4, flight.z).addScaledVector(new THREE.Vector3(fx, fy, fz), 3)
            .add(new THREE.Vector3(Math.cos(flight.yaw) * side, 0, -Math.sin(flight.yaw) * side));
          const dir = new THREE.Vector3(fx + (Math.random() - 0.5) * 0.01, fy + (Math.random() - 0.5) * 0.01, fz).normalize();
          fireShell(from, dir, MG_SPEED, "plane", pv);
          audio.mg();
        }
        if (flight.spiral > 0 && Math.random() < dt * 30) puff(flight.x, flight.y, flight.z, { vy: 1, max: 2.5, s0: 1.5, s1: 8, c: new THREE.Color(0x2c2c2c) });
        player.group.position.set(flight.x, flight.y, flight.z);
        player.group.rotation.set(-flight.pitch, flight.yaw, flight.roll, "YXZ");
        for (const p of player.props) p.rotation.z += dt * 50;
        const sc = player.group.getObjectByName("scarf");
        if (sc) sc.rotation.y = Math.sin(t * 9) * 0.25;
      }
    }

    // Shells.
    for (let i = shells.length - 1; i >= 0; i--) {
      const s = shells[i];
      const ox = s.x, oy = s.y, oz = s.z;
      s.vy -= G * 0.25 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.life -= dt;
      let dead = s.life <= 0 || s.y < 0;
      if (s.owner === "enemy") {
        if (flight && mode === "plane" && segHits(ox, oy, oz, s.x, s.y, s.z, flight.x, flight.y, flight.z, 3)) {
          hurtPlane(flight, 0.35);
          if (flight.spiral > 0 && flight.hp <= 0) say("You're hit! Death spiral!", 2.5);
          dead = true;
        }
      } else {
        for (const r of raiders) {
          if (r.state !== "fly") continue;
          const st = RAIDER[r.kind];
          const pad = s.owner === "player" ? 4 : s.owner === "crew" ? 2 : 1;
          if (segHits(ox, oy, oz, s.x, s.y, s.z, r.pos.x, r.pos.y, r.pos.z, st.radius + pad)) {
            damage(r, s.owner === "plane" ? GUN_DAMAGE : SHELL_DAMAGE, s.owner);
            dead = true;
            if (s.owner !== "plane") {
              puff(s.x, s.y, s.z, { max: 1.6, s0: 3, s1: 9, c: new THREE.Color(0x2a2a2a) });
              puff(s.x, s.y, s.z, { max: 0.18, s0: 3, s1: 7, c: new THREE.Color(0xffa040), glow: true });
              audio.flak(camera.position.distanceTo(r.pos));
            } else puff(s.x, s.y, s.z, { max: 0.12, s0: 0.8, s1: 2, c: new THREE.Color(0xffe08a), glow: true });
            break;
          }
        }
        if (!dead && s.life <= 0 && (s.owner === "player" || s.owner === "crew")) {
          // Timed fuse: a burst where the shell ran out.
          puff(s.x, s.y, s.z, { max: 1.6, s0: 2.5, s1: 8, c: new THREE.Color(0x303030) });
          puff(s.x, s.y, s.z, { max: 0.15, s0: 2.5, s1: 5, c: new THREE.Color(0xff9a40), glow: true });
        }
      }
      if (dead) shells.splice(i, 1);
    }

    // Bombs.
    for (let i = bombs.length - 1; i >= 0; i--) {
      const b = bombs[i];
      b.vy -= G * dt;
      b.vx *= 1 - dt * 0.05;
      b.vz *= 1 - dt * 0.05;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      if (!b.whistled && b.y < 70 && camera.position.distanceTo(v1.set(b.x, b.y, b.z)) < 250) {
        b.whistled = true;
        audio.whistle();
      }
      const fl = world.floor(b.x, b.z);
      if (b.y <= fl + 1) {
        bombs.splice(i, 1);
        const inRiver = Math.abs(b.z - riverZ(b.x)) < RIVER_W / 2 && fl === 0;
        const idx = inRiver ? -1 : world.nearest(b.x, b.z, 10);
        if (inRiver) {
          for (let k = 0; k < 8; k++) puff(b.x, 1, b.z, { vy: 6 + Math.random() * 8, vx: (Math.random() - 0.5) * 4, vz: (Math.random() - 0.5) * 4, max: 1.2, s0: 2, s1: 6, c: new THREE.Color(0xa8c8e8) });
        } else {
          let chill = 1;
          if (idx >= 0) {
            const bd = world.buildings[idx];
            if (!bd.frozen) chill = bd.landmark ? BOMB_CHILL + 2 : BOMB_CHILL;
            world.freeze(idx);
            if (bd.landmark && !toast) say(`They froze ${bd.landmark}!`, 2.5);
          }
          hp -= chill;
          for (let k = 0; k < 14; k++) puff(b.x, fl + 1.5, b.z, { vx: (Math.random() - 0.5) * 16, vy: Math.random() * 10, vz: (Math.random() - 0.5) * 16, max: 2.2, s0: 4, s1: 12, c: new THREE.Color(0xf0f8ff) });
          puff(b.x, fl + 2, b.z, { max: 0.5, s0: 10, s1: 24, c: new THREE.Color(0x7fd0ff), glow: true });
        }
        audio.whumpf(camera.position.distanceTo(v1.set(b.x, b.y, b.z)));
      }
    }

    // Parachutes.
    for (let i = chutes.length - 1; i >= 0; i--) {
      const c = chutes[i];
      c.t += dt;
      c.pose.y += c.vy * dt;
      c.pose.x += Math.sin(c.t * 0.9 + c.sway) * dt * 1.5;
      c.pose.yaw += dt * 0.3;
      c.pose.throwT = 0;
      c.pose.walk = 0.4;
      c.pose.phase += dt * 3;
      const fl = world.floor(c.pose.x, c.pose.z);
      if (c.pose.y <= fl) {
        c.pose.y = fl;
        if (c.t > 0 && c.vy !== 0) { c.vy = 0; c.t = -2.5; }
        if (c.t >= 0 && c.vy === 0) chutes.splice(i, 1);
      }
    }

    // Puffs.
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i];
      p.life += dt;
      if (p.life >= p.max) { puffs.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.vx *= 1 - dt * 1.5; p.vy *= 1 - dt * 1.5; p.vz *= 1 - dt * 1.5;
    }

    audio.ambience(Number.isFinite(nearest) ? Math.max(0, 1 - nearest / 700) : 0, mode === "plane" && flight ? flight.speed : 0);
  };

  // ---- Drawing ----------------------------------------------------------------
  const M4 = new THREE.Matrix4();
  const Qc = new THREE.Quaternion();
  const S3 = new THREE.Vector3();
  const P3 = new THREE.Vector3();
  const tmpC = new THREE.Color();
  const draw = () => {
    // Camera.
    if (shotCam) {
      camera.position.copy(shotCam.eye);
      camera.lookAt(shotCam.look);
      camera.fov = shotCam.fov;
      fpGun.visible = false;
    } else if (mode === "gun") {
      const pg = world.posts[post];
      camera.position.set(pg.x, pg.y + 1.6, pg.z);
      const d = aimDir(aimYaw, aimPitch);
      camera.lookAt(pg.x + d.x, pg.y + 1.6 + d.y, pg.z + d.z);
      camera.fov = zoom ? 28 : 70;
      fpGun.visible = !zoom;
    } else if (flight) {
      const [fx, fy, fz] = forward(flight);
      const want = P3.set(flight.x - fx * 16, flight.y - fy * 16 + 4.5, flight.z - fz * 16);
      const fl = world.floor(want.x, want.z) + 2;
      if (want.y < fl) want.y = fl;
      const lookAt = S3.set(flight.x + fx * 20, flight.y + fy * 20 + 1.5, flight.z + fz * 20);
      if (camPos.distanceTo(want) > 60) { camPos.copy(want); camLook.copy(lookAt); }
      camPos.lerp(want, 0.18);
      camLook.lerp(lookAt, 0.3);
      camera.position.copy(camPos);
      camera.lookAt(camLook);
      camera.fov = 72;
      fpGun.visible = false;
    }
    camera.updateProjectionMatrix();
    player.group.visible = mode === "plane" && !!flight;

    // Puffs, billboarded.
    Qc.copy(camera.quaternion);
    let ns = 0, ng = 0;
    for (const p of puffs) {
      const k = p.life / p.max;
      const s = p.s0 + (p.s1 - p.s0) * Math.sqrt(k);
      M4.compose(P3.set(p.x, p.y, p.z), Qc, S3.set(s, s, s));
      const fade = 1 - k;
      if (p.glow) {
        if (ng >= PUFFS) continue;
        glowMesh.setMatrixAt(ng, M4);
        glowMesh.setColorAt(ng, tmpC.copy(p.c).multiplyScalar(fade));
        ng++;
      } else {
        if (ns >= PUFFS) continue;
        smokeMesh.setMatrixAt(ns, M4);
        smokeMesh.setColorAt(ns, tmpC.copy(p.c).lerp(new THREE.Color(0x101830), k * 0.7));
        ns++;
      }
    }
    smokeMesh.count = ns;
    glowMesh.count = ng;
    for (const m of [smokeMesh, glowMesh]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    // Tracers along their velocity.
    let nt = 0;
    const zAxis = new THREE.Vector3(0, 0, 1);
    for (const s of shells) {
      if (nt >= TRACERS) break;
      const v = P3.set(s.vx, s.vy, s.vz);
      const len = s.owner === "plane" || s.owner === "enemy" ? 6 : 9;
      Qc.setFromUnitVectors(zAxis, v.normalize());
      M4.compose(S3.set(s.x, s.y, s.z), Qc, new THREE.Vector3(s.owner === "crew" ? 1.4 : 1.8, s.owner === "crew" ? 1.4 : 1.8, len));
      tracerMesh.setMatrixAt(nt, M4);
      tracerMesh.setColorAt(nt, tmpC.set(s.owner === "enemy" ? 0x8fe8ff : s.owner === "crew" ? 0xffb060 : 0xffe08a));
      nt++;
    }
    tracerMesh.count = nt;
    tracerMesh.instanceMatrix.needsUpdate = true;
    if (tracerMesh.instanceColor) tracerMesh.instanceColor.needsUpdate = true;
    // Bombs.
    bombs.forEach((b, i) => {
      M4.compose(P3.set(b.x, b.y, b.z), Qc.identity(), S3.set(1, 1, 1));
      bombMesh.setMatrixAt(i, M4);
    });
    bombMesh.count = bombs.length;
    bombMesh.instanceMatrix.needsUpdate = true;
    // Parachutes.
    flock.draw(chutes.map((c) => c.pose), chutes.length);
    const lines: number[] = [];
    chutes.forEach((c, i) => {
      const p = c.pose;
      const top = p.y + 6.5;
      M4.compose(P3.set(p.x, top, p.z), Qc.identity(), S3.set(1.3, c.vy === 0 ? 0.2 : 0.8, 1.3));
      canopyMesh.setMatrixAt(i, M4);
      canopyMesh.setColorAt(i, tmpC.set(c.color));
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2;
        lines.push(p.x, p.y + 1.6, p.z, p.x + Math.cos(a) * 2.7, top, p.z + Math.sin(a) * 2.7);
      }
    });
    canopyMesh.count = chutes.length;
    canopyMesh.instanceMatrix.needsUpdate = true;
    if (canopyMesh.instanceColor) canopyMesh.instanceColor.needsUpdate = true;
    chuteLines.geometry.setAttribute("position", new THREE.Float32BufferAttribute(lines, 3));
    renderer.render(scene, camera);
    drawOverlay();
  };

  // Lead markers and off-screen arrows, drawn on the 2D overlay.
  const og = overlay.getContext("2d");
  const drawOverlay = () => {
    if (!og) return;
    const w = overlay.width, h = overlay.height;
    og.clearRect(0, 0, w, h);
    if (phase === "title" || shotCam) return;
    const dpr = w / Math.max(1, overlay.clientWidth);
    const from: [number, number, number] = [camera.position.x, camera.position.y, camera.position.z];
    const speed = mode === "plane" ? MG_SPEED : SHELL_SPEED;
    for (const r of raiders) {
      if (r.state !== "fly") continue;
      const p = P3.copy(r.pos).project(camera);
      const behind = p.z > 1;
      if (!behind && Math.abs(p.x) < 1 && Math.abs(p.y) < 1) {
        const L = lead(from, [r.pos.x, r.pos.y, r.pos.z], [r.vel.x, r.vel.y, r.vel.z], speed);
        const lp = S3.set(L[0], L[1], L[2]).project(camera);
        const x = (lp.x * 0.5 + 0.5) * w, y = (-lp.y * 0.5 + 0.5) * h;
        const sx = (p.x * 0.5 + 0.5) * w, sy = (-p.y * 0.5 + 0.5) * h;
        og.strokeStyle = r.lit ? "rgba(255,240,150,0.95)" : "rgba(255,120,90,0.85)";
        og.lineWidth = 2 * dpr;
        const s = 7 * dpr;
        og.beginPath();
        og.moveTo(x, y - s); og.lineTo(x + s, y); og.lineTo(x, y + s); og.lineTo(x - s, y); og.closePath();
        og.stroke();
        og.setLineDash([3 * dpr, 4 * dpr]);
        og.beginPath();
        og.moveTo(sx, sy); og.lineTo(x, y);
        og.stroke();
        og.setLineDash([]);
        // A small health tick under zeppelins.
        if (r.kind === "zeppelin") {
          const f = Math.max(0, r.hp / RAIDER.zeppelin.hp);
          og.fillStyle = "rgba(0,0,0,0.5)";
          og.fillRect(sx - 22 * dpr, sy + 14 * dpr, 44 * dpr, 5 * dpr);
          og.fillStyle = "#ffd34d";
          og.fillRect(sx - 22 * dpr, sy + 14 * dpr, 44 * dpr * f, 5 * dpr);
        }
      } else {
        // An arrow at the edge pointing toward it.
        let ax = p.x, ay = p.y;
        if (behind) { ax = -ax; ay = -ay; }
        const m = Math.max(Math.abs(ax), Math.abs(ay)) || 1;
        ax /= m; ay /= m;
        const x = (ax * 0.46 + 0.5) * w, y = (-ay * 0.46 + 0.5) * h;
        const ang = Math.atan2(-ay, ax);
        og.save();
        og.translate(x, y);
        og.rotate(ang);
        og.fillStyle = r.kind === "zeppelin" ? "rgba(255,200,80,0.9)" : "rgba(255,120,90,0.7)";
        og.beginPath();
        og.moveTo(10 * dpr, 0); og.lineTo(-6 * dpr, 6 * dpr); og.lineTo(-6 * dpr, -6 * dpr); og.closePath();
        og.fill();
        og.restore();
      }
    }
    // Crosshair for the gun; a gunsight for the plane.
    og.strokeStyle = "rgba(255,255,255,0.8)";
    og.lineWidth = 1.5 * dpr;
    if (mode === "gun") {
      const cx = w / 2, cy = h / 2, s = 14 * dpr;
      og.beginPath();
      og.arc(cx, cy, s, 0, Math.PI * 2);
      og.moveTo(cx - s * 1.8, cy); og.lineTo(cx - s * 0.5, cy);
      og.moveTo(cx + s * 0.5, cy); og.lineTo(cx + s * 1.8, cy);
      og.moveTo(cx, cy - s * 1.8); og.lineTo(cx, cy - s * 0.5);
      og.moveTo(cx, cy + s * 0.5); og.lineTo(cx, cy + s * 1.8);
      og.stroke();
    } else if (flight) {
      const [fx, fy, fz] = forward(flight);
      const aim = P3.set(flight.x + fx * 200, flight.y + fy * 200, flight.z + fz * 200).project(camera);
      const x = (aim.x * 0.5 + 0.5) * w, y = (-aim.y * 0.5 + 0.5) * h;
      og.beginPath();
      og.arc(x, y, 12 * dpr, 0, Math.PI * 2);
      og.moveTo(x - 3 * dpr, y); og.lineTo(x + 3 * dpr, y);
      og.stroke();
    }
  };

  // ---- HUD feed ---------------------------------------------------------------
  let hudT = 0;
  let lastHud = "";
  const hud = (): Hud => ({
    phase, wave, cleared, hp: Math.max(0, Math.round(hp)), score, mode, post, postName: world.posts[post].name,
    left: raiders.filter((r) => r.state === "fly").length + (schedule.length - spawned),
    banner, offer: offerList, medal: medal(cleared, hp), planeHp: flight ? Math.max(0, Math.round(flight.hp)) : 0,
    scrambleIn: Math.ceil(scrambleCool), toast, upgrades, zoom,
  });
  const pushHud = (force = false) => {
    const h = hud();
    const s = JSON.stringify(h);
    if (force || s !== lastHud) {
      lastHud = s;
      onHud(h);
    }
  };

  // ---- Loop -------------------------------------------------------------------
  let raf = 0;
  let last = performance.now();
  let clock = 0;
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    clock += dt;
    if (phase === "title") {
      // A slow drift over the city behind the title.
      aimYaw += dt * 0.05;
      world.update(dt, clock);
      for (const b of balloons) b.group.position.y = b.top + Math.sin(clock * 0.5 + b.ph) * 1.2;
      lights.forEach((L, i) => {
        L.mesh.visible = i < 3;
        const a = clock * 0.18 + L.phase;
        L.dir.set(Math.sin(a) * 0.55, 1, Math.cos(a * 0.8) * 0.55).normalize();
        L.mesh.lookAt(L.mesh.position.x + L.dir.x, L.mesh.position.y + L.dir.y, L.mesh.position.z + L.dir.z);
      });
      if (!shotCam) {
        camera.position.set(Math.sin(clock * 0.04) * 380, 160, Math.cos(clock * 0.04) * 380);
        camera.lookAt(0, 30, 0);
        camera.fov = 55;
        camera.updateProjectionMatrix();
      }
      fpGun.visible = false;
      postGuns.forEach((g) => (g.root.visible = true));
      if (shotCam) draw();
      else { renderer.render(scene, camera); drawOverlay(); }
    } else {
      step(dt, clock);
      draw();
    }
    hudT -= dt;
    if (hudT <= 0) { hudT = 0.1; pushHud(); }
  };

  // ---- Input ------------------------------------------------------------------
  const el = renderer.domElement;
  let dragging = false;
  let lastX = 0, lastY = 0;
  const onDown = (e: PointerEvent) => {
    audio.unlock();
    if (phase === "title") return;
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    if (e.pointerType === "mouse" && e.button === 0) firing = true;
    if (e.pointerType === "mouse" && e.button === 2) zoom = !zoom;
    el.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (!dragging || mode !== "gun") return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    const k = (zoom ? 0.0012 : 0.0035) * (e.pointerType === "mouse" ? 1 : 1.2);
    aimYaw -= dx * k;
    aimPitch = Math.max(0.02, Math.min(1.45, aimPitch - dy * k));
  };
  const onUp = (e: PointerEvent) => {
    dragging = false;
    if (e.pointerType === "mouse") firing = false;
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (e.type === "keydown") {
      audio.unlock();
      if (k === " " || k.startsWith("Arrow")) e.preventDefault();
      keys.add(k);
      if (phase !== "title") {
        if (k === "1" || k === "2" || k === "3") { setModeInner("gun"); post = Number(k) - 1; }
        if (k === "f") setModeInner(mode === "plane" ? "gun" : "plane");
        if (k === "z") zoom = !zoom;
      }
    } else keys.delete(k);
  };
  const noMenu = (e: Event) => e.preventDefault();
  el.addEventListener("pointerdown", onDown);
  el.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  el.addEventListener("contextmenu", noMenu);
  window.addEventListener("keydown", onKey);
  window.addEventListener("keyup", onKey);
  const blur = () => { keys.clear(); firing = false; };
  window.addEventListener("blur", blur);

  const resize = () => {
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = w + "px";
    renderer.domElement.style.height = h + "px";
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    overlay.width = Math.round(w * dpr);
    overlay.height = Math.round(h * dpr);
  };
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();
  syncBalloons(START_UPGRADES.balloons);

  function setModeInner(m: Mode) {
    if (m === "plane") {
      if (phase === "title" || scrambleCool > 0) return;
      const a = world.airfield;
      flight = newFlight(a.x - 60, 3, a.z, a.yaw);
      flight.pitch = 0.22;
      camPos.set(a.x - 80, 8, a.z);
      camLook.set(a.x, 6, a.z);
      say("Scramble! Climb out and find the raiders.", 2.5);
    } else {
      flight = null;
    }
    mode = m;
    zoom = false;
  }

  raf = requestAnimationFrame(loop);

  const api: LondonEngine = {
    start() {
      audio.unlock();
      resetRound();
      setModeInner("gun");
      post = 0;
      nextWave();
      // Face where the raid is coming from.
      aimYaw = waveSpec(1).from;
      aimPitch = 0.3;
      pushHud(true);
    },
    setMode: (m) => { setModeInner(m); pushHud(true); },
    setPost(i) { setModeInner("gun"); post = Math.max(0, Math.min(world.posts.length - 1, i)); pushHud(true); },
    pick(id) {
      if (phase !== "upgrade") return;
      const res = apply(upgrades, hp, id);
      upgrades = res.u;
      hp = res.hp;
      syncBalloons(upgrades.balloons);
      say(`${id === "repair" ? "The city warms up." : "Upgrade ready."} Wave ${wave + 1} incoming.`, 2.5);
      offerList = [];
      nextWave();
      pushHud(true);
    },
    continueEndless() {
      if (phase !== "won") return;
      endless = true;
      phase = "upgrade";
      offerList = offer(upgrades, hp, wave);
      pushHud(true);
    },
    setFiring(on) { firing = on; },
    setStick(x, y) { stick.x = x; stick.y = y; },
    setMuted(m) { audio.setMuted(m); },
    toggleZoom() { zoom = !zoom; pushHud(true); },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      el.removeEventListener("contextmenu", noMenu);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("blur", blur);
      world.dispose();
      models.dispose();
      flock.dispose();
      trash.forEach((t) => t.dispose());
      audio.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      el.remove();
      delete (window as unknown as { __london?: unknown }).__london;
    },
  };

  // ---- Test hook ----------------------------------------------------------------
  (window as unknown as { __london: unknown }).__london = {
    state: () => ({ ...hud(), raiders: raiders.map((r) => ({ kind: r.kind, state: r.state, hp: r.hp, lit: r.lit, y: Math.round(r.pos.y) })), bombs: bombs.length, chutes: chutes.length, frozen: world.buildings.filter((b) => b.frozen).length, flight }),
    start: () => api.start(),
    settle(seconds: number) {
      const n = Math.round(seconds * 30);
      for (let i = 0; i < n; i++) { clock += 1 / 30; step(1 / 30, clock); }
      pushHud(true);
    },
    mode: (m: Mode) => api.setMode(m),
    post: (i: number) => api.setPost(i),
    aim(yaw: number, pitch: number) { aimYaw = yaw; aimPitch = pitch; },
    aimAt(i = 0) {
      const r = raiders.filter((q) => q.state === "fly")[i];
      if (!r) return false;
      const pg = world.posts[post];
      const L = lead([pg.x, pg.y + 2.2, pg.z], [r.pos.x, r.pos.y, r.pos.z], [r.vel.x, r.vel.y, r.vel.z], SHELL_SPEED);
      aimYaw = Math.atan2(L[0] - pg.x, L[2] - pg.z);
      aimPitch = Math.atan2(L[1] - pg.y - 2.2, Math.hypot(L[0] - pg.x, L[2] - pg.z));
      return true;
    },
    fire: (on: boolean) => { firing = on; },
    stick: (x: number, y: number) => api.setStick(x, y),
    pick: (i = 0) => offerList[i] && api.pick(offerList[i]),
    spawn: (kind: RaiderKind, bearing = 0) => { spawn(kind, bearing); },
    downAll: () => raiders.forEach((r) => shootDown(r, "player")),
    hurtCity: (n: number) => { hp -= n; },
    shot(o: { eye: [number, number, number]; look: [number, number, number]; fov?: number } | null) {
      shotCam = o ? { eye: new THREE.Vector3(...o.eye), look: new THREE.Vector3(...o.look), fov: o.fov ?? 60 } : null;
    },
    snapshot() {
      draw();
      return renderer.domElement.toDataURL("image/jpeg", 0.85);
    },
    world: () => ({ posts: world.posts, targets: world.targets, airfield: world.airfield, buildings: world.buildings.length }),
  };

  pushHud(true);
  return api;
}
