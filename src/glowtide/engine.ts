/**
 * Glowtide: the loop. Input, the fixed-step ride, the director that cuts
 * between cameras (chase, a low side shot with slow motion on every big
 * breach, a look back through the ring on a streak, a skim along the water),
 * bloom, sound and the HUD feed.
 *
 * The page (src/pages/Glowtide.tsx) owns the menus and the phone controls.
 * `window.__glowtide` is the script hook.
 */
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { loadCharacterRig, type CharacterRig } from "@/lib/characterRig";
import { findCharacter } from "@/lib/characters";
import {
  applyDancePose, bindGltfDanceSkeleton, createDancePose, evalDance, findDance, setArm, type DanceSkeleton,
} from "@/components/city/dances";
import { waveH, type Ring, type RingKind } from "./course";
import { MOUNTS, SWIM_Y, autopilot, type Input, type MountKey } from "./physics";
import { finalScore, newGame, rankFor, stepGame, LOOKAHEAD, type Game, type GameMode } from "./game";
import { buildWorld, FOG_COLOR } from "./world";
import { buildCreature, type Creature } from "./creature";
import { makeAudio } from "./audio";

export type CamMode = "director" | "chase";

export interface TideResult {
  score: number;
  best: boolean;
  bestScore: number;
  rank: string;
  next: number | null;
  rings: number;
  streak: number;
  tricks: number;
  dist: number;
}

export interface TideHud {
  mode: GameMode;
  mount: MountKey;
  time: number | null;
  score: number;
  streak: number;
  speed: number;
  meter: number;
  boosting: boolean;
  air: boolean;
  under: boolean;
  nextKind: RingKind;
  cam: CamMode;
  shot: string;
  toast: { text: string; tone: "good" | "bad" | "trick" | "info"; id: number } | null;
  result: TideResult | null;
}

export interface TideGame {
  dispose(): void;
  start(mode: GameMode, mount: MountKey): void;
  setStick(x: number, y: number): void;
  hold(b: "boost" | "dive", down: boolean): void;
  jump(): void;
  setCam(m: CamMode): void;
  setMuted(m: boolean): void;
  setPaused(p: boolean): void;
}

interface Opts {
  charId: string;
  mount: MountKey;
  mode: GameMode;
  onHud?: (h: TideHud) => void;
  onReady?: () => void;
}

const BEST_KEY = "glowtide.best";
const readBest = () => { try { return Number(localStorage.getItem(BEST_KEY) ?? 0) || 0; } catch { return 0; } };
const writeBest = (v: number) => { try { localStorage.setItem(BEST_KEY, String(v)); } catch { /* private mode */ } };
const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);
const STEP = 1 / 60;

export function createGlowtide(mount: HTMLElement, opts: Opts): TideGame {
  const phone = (window.matchMedia?.("(pointer: coarse)").matches ?? false) && Math.min(window.innerWidth, window.innerHeight) < 900;
  const webdriver = typeof navigator !== "undefined" && navigator.webdriver;
  const q = new URLSearchParams(window.location.search);

  // ---- Renderer and post -------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: webdriver });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, phone ? 1.5 : 1.75));
  renderer.setSize(mount.clientWidth, mount.clientHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  const canvas = renderer.domElement;
  canvas.style.display = "block";
  canvas.style.touchAction = "none";
  mount.appendChild(canvas);

  const scene = new THREE.Scene();
  scene.background = FOG_COLOR.clone();
  scene.fog = new THREE.FogExp2(FOG_COLOR, 0.0021);
  const camera = new THREE.PerspectiveCamera(68, mount.clientWidth / Math.max(1, mount.clientHeight), 0.3, 6000);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(mount.clientWidth / 2, mount.clientHeight / 2), phone ? 0.75 : 0.85, 0.6, 0.7);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const world = buildWorld({ phone });
  scene.add(world.group);
  const audio = makeAudio();

  // ---- The ride ---------------------------------------------------------------------
  let mountKey: MountKey = (q.get("mount") as MountKey) in MOUNTS ? (q.get("mount") as MountKey) : opts.mount;
  let mode: GameMode = q.get("mode") === "free" ? "free" : q.get("mode") === "air" ? "air" : opts.mode;
  let game: Game = newGame(MOUNTS[mountKey], mode);
  const holder = new THREE.Group();   // position + yaw
  const tilt = new THREE.Group();     // pitch, roll, tricks, about the body's middle
  holder.add(tilt);
  scene.add(holder);
  let creature: Creature = buildCreature(mountKey);
  tilt.add(creature.group);

  // Your character, astride.
  const seat = new THREE.Group();
  let rig: CharacterRig | null = null;
  let skeleton: DanceSkeleton | null = null;
  const pose = createDancePose();
  const rideDef = findDance("rest-ride");
  let disposed = false;
  const attachSeat = () => { creature.saddle.add(seat); seat.position.set(0, -0.32, 0); };
  attachSeat();
  const spec = findCharacter(opts.charId);
  loadCharacterRig({ url: spec.url, id: spec.id }, { height: 1.7, center: false, castShadow: false })
    .then((r) => {
      if (disposed) { r.dispose(); return; }
      rig = r;
      seat.add(r.object);
      if (r.mixer || r.clips.length) skeleton = bindGltfDanceSkeleton(r.object);
      else r.setLocomotion(0);
    })
    .catch(() => { /* ride without a body rather than not at all */ });

  // ---- Input -----------------------------------------------------------------------------
  const keys = new Set<string>();
  /** Keys pressed since leaving the water: only these flip, so a held boost does not. */
  const airKeys = new Set<string>();
  let stick = { x: 0, y: 0 };
  const held = { boost: false, dive: false };
  let jumpQueued = false;
  let autopilotOn = q.has("shot") || q.get("auto") === "1";
  let camMode: CamMode = (() => { try { return (localStorage.getItem("glowtide.cam") as CamMode) || "director"; } catch { return "director"; } })();
  if (camMode !== "chase" && camMode !== "director") camMode = "director";

  const onKey = (e: KeyboardEvent, down: boolean) => {
    const tgt = e.target as HTMLElement | null;
    if (tgt && (tgt.tagName === "INPUT" || tgt.tagName === "TEXTAREA" || tgt.isContentEditable)) return;
    const k = e.key.toLowerCase();
    if (["arrowleft", "arrowright", "arrowup", "arrowdown", " "].includes(k)) e.preventDefault();
    if (down) {
      audio.resume();
      if (k === " " && !keys.has(" ")) jumpQueued = true;
      if (k === "v" && !e.repeat) setCam(camMode === "director" ? "chase" : "director");
      if (k === "r" && !e.repeat) start(mode, mountKey);
      autopilotOn = autopilotOn && !["a", "d", "w", "s", " ", "arrowleft", "arrowright"].includes(k);
      if (game.rider.air && !e.repeat) airKeys.add(k);
      keys.add(k);
    } else { keys.delete(k); airKeys.delete(k); }
  };
  const kd = (e: KeyboardEvent) => onKey(e, true);
  const ku = (e: KeyboardEvent) => onKey(e, false);
  window.addEventListener("keydown", kd);
  window.addEventListener("keyup", ku);
  const blur = () => keys.clear();
  window.addEventListener("blur", blur);
  const wake = () => audio.resume();
  canvas.addEventListener("pointerdown", wake);

  const readInput = (): Input => {
    const r = game.rider;
    if (autopilotOn && mode === "air") return { steer: Math.sin(game.t * 0.15) * 0.15, pitch: 0, boost: r.meter > 0.3 && !r.air, dive: false, jump: false };
    if (autopilotOn) return autopilot(r, game.course.ring(game.next), game.course.ring(game.next + 1));
    const left = keys.has("a") || keys.has("arrowleft");
    const right = keys.has("d") || keys.has("arrowright");
    if (!r.air) airKeys.clear();
    const up = keys.has("w") || keys.has("arrowup");
    const down = keys.has("s") || keys.has("arrowdown");
    const flipF = airKeys.has("w") || airKeys.has("arrowup");
    const flipB = airKeys.has("s") || airKeys.has("arrowdown");
    const steer = (right ? 1 : 0) - (left ? 1 : 0) + stick.x;
    const inp: Input = {
      steer: Math.max(-1, Math.min(1, -steer)),
      // In the air, W/up is a front flip and S/down a back flip.
      pitch: (flipF ? 1 : 0) - (flipB ? 1 : 0) + stick.y,
      boost: keys.has("shift") || (up && !r.air) || held.boost || (stick.y > 0.6 && !r.air),
      dive: (down && !r.air) || keys.has("control") || held.dive || (stick.y < -0.6 && !r.air),
      jump: jumpQueued,
    };
    jumpQueued = false;
    return inp;
  };

  // ---- Toasts and HUD ---------------------------------------------------------------------
  let toast: TideHud["toast"] = null;
  let toastT = 0;
  let toastId = 0;
  const say = (text: string, tone: "good" | "bad" | "trick" | "info" = "info", secs = 1.6) => {
    toast = { text, tone, id: ++toastId };
    toastT = secs;
  };
  let result: TideResult | null = null;
  let hudT = 0;
  const pushHud = () => {
    const r = game.rider;
    const surf = waveH(r.x, r.z, game.t);
    opts.onHud?.({
      mode, mount: mountKey,
      time: mode === "run" || mode === "air" ? game.timeLeft : null,
      score: finalScore(game),
      streak: game.streak,
      speed: Math.round(r.speed * 3.6),
      meter: r.meter,
      boosting: r.boosting,
      air: r.air,
      under: r.y < surf - 1.6,
      nextKind: game.course.ring(game.next).kind,
      cam: camMode,
      shot: shot.kind,
      toast,
      result,
    });
  };

  // ---- The director --------------------------------------------------------------------
  type ShotKind = "chase" | "breach" | "ringback" | "skim";
  const shot = { kind: "chase" as ShotKind, t: 0, pos: new THREE.Vector3(), side: 1, ring: null as Ring | null, landT: -1 };
  let lastCut = 0;
  let nextSkim = 14;
  let timeScale = 1;
  let shake = 0;
  let fov = 68;
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  const look = new THREE.Vector3();
  const want = new THREE.Vector3();
  let snapCam = true;

  const cut = (kind: ShotKind) => {
    shot.kind = kind;
    shot.t = 0;
    shot.landT = -1;
    lastCut = game.t;
    snapCam = true;
  };

  const setCam = (m: CamMode) => {
    camMode = m;
    try { localStorage.setItem("glowtide.cam", m); } catch { /* private mode */ }
    if (m === "chase" && shot.kind !== "chase") cut("chase");
    say(m === "director" ? "🎬 Director cameras" : "🎥 Chase camera", "info", 1.4);
  };

  const fwdOf = (h: number) => new THREE.Vector3(Math.sin(h), 0, Math.cos(h));

  const updateCamera = (dt: number) => {
    const r = game.rider;
    const f = fwdOf(r.h);
    const side = new THREE.Vector3(f.z, 0, -f.x);
    const len = MOUNTS[mountKey].length;
    shot.t += dt;
    const p = new THREE.Vector3(r.x, r.y, r.z);

    if (shot.kind === "breach") {
      // A locked-off camera low on the water beside the arc, slow motion at the top.
      if (snapCam) {
        const ahead = Math.max(10, r.speed * 0.75);
        shot.pos.copy(p).addScaledVector(f, ahead).addScaledVector(side, shot.side * (13 + len * 0.6));
        shot.pos.y = waveH(shot.pos.x, shot.pos.z, game.t) + 1.6;
      }
      want.copy(shot.pos);
      look.copy(p).y += 1.2;
      if (!r.air && shot.landT < 0) shot.landT = shot.t;
      if (shot.landT >= 0 && shot.t - shot.landT > 0.7) cut("chase");
      if (shot.t > 5) cut("chase");
    } else if (shot.kind === "ringback" && shot.ring) {
      // From beyond the ring, looking back at you coming through it.
      const ring = shot.ring;
      if (snapCam) {
        shot.pos.set(ring.x + ring.nx * 16 + ring.nz * 5 * shot.side, Math.max(ring.y + 2.5, 2.5), ring.z + ring.nz * 16 - ring.nx * 5 * shot.side);
      }
      want.copy(shot.pos);
      look.copy(p).y += 1.4;
      const past = (r.x - ring.x) * ring.nx + (r.z - ring.z) * ring.nz;
      if (past > 9 || shot.t > 3.5) cut("chase");
    } else if (shot.kind === "skim") {
      // Riding alongside, right on the water.
      want.copy(p).addScaledVector(side, shot.side * (5 + len * 0.45)).addScaledVector(f, 2.5);
      want.y = waveH(want.x, want.z, game.t) + 0.9;
      look.copy(p).addScaledVector(f, 6).y += 1.4;
      if (shot.t > 3.6 || r.air) cut("chase");
    } else {
      const back = 8.5 + len * 0.45 + (r.boosting ? 2.5 : 0);
      const up = 3.4 + len * 0.12 + (r.air ? 1.5 : 0);
      want.copy(p).addScaledVector(f, -back);
      want.y = Math.max(r.y, waveH(r.x, r.z, game.t) + SWIM_Y) + up;
      look.copy(p).addScaledVector(f, 9);
      look.y = Math.max(r.y, -1) + 1.6;
    }

    const kpos = shot.kind === "chase" ? 5.5 : shot.kind === "skim" ? 9 : 40;
    if (snapCam) { camPos.copy(want); camLook.copy(look); snapCam = false; }
    else {
      camPos.lerp(want, damp(kpos, dt));
      camLook.lerp(look, damp(shot.kind === "chase" ? 8 : 12, dt));
    }
    // Never under the sea.
    const floor = waveH(camPos.x, camPos.z, game.t) + 0.7;
    if (camPos.y < floor) camPos.y = floor;
    camera.position.copy(camPos);
    if (shake > 0) {
      shake = Math.max(0, shake - dt * 2.5);
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake;
    }
    camera.up.set(0, 1, 0);
    camera.lookAt(camLook);
    if (shot.kind === "chase") camera.rotateZ(-r.roll * 0.25);
    const targetFov = shot.kind === "breach" ? 50 : shot.kind === "ringback" ? 58 : shot.kind === "skim" ? 74 : 66 + (r.speed - 26) * 0.55 + (r.boosting ? 8 : 0);
    fov += (targetFov - fov) * damp(4, dt);
    camera.fov = fov;
    camera.updateProjectionMatrix();
  };

  // ---- Events -----------------------------------------------------------------------------------
  const handle = (ev: ReturnType<typeof stepGame>) => {
    const r = game.rider;
    for (const e of ev) {
      if (e.k === "breach" || e.k === "hop") {
        const surf = waveH(r.x, r.z, game.t);
        world.splash(r.x, surf, r.z, e.k === "breach" ? 140 : 50, e.k === "breach" ? e.power : 9);
        audio.splash(e.k === "breach" ? e.power : 7);
        if (e.k === "breach") { audio.call(); say(e.power > 17 ? "BREACH!" : "Breach", "good", 1.1); }
        const big = e.k === "breach" ? e.power > 14 : false;
        if (camMode === "director" && big && game.t - lastCut > 1.2) { shot.side = Math.random() < 0.5 ? 1 : -1; cut("breach"); }
      } else if (e.k === "dive") {
        world.splash(r.x, waveH(r.x, r.z, game.t), r.z, 30, 6);
        audio.splash(4);
      } else if (e.k === "land") {
        const surf = waveH(r.x, r.z, game.t);
        world.splash(r.x, surf, r.z, e.clean ? 90 : 160, e.clean ? 10 : 15, e.clean ? undefined : new THREE.Color("#ff7ad9"));
        audio.splash(e.clean ? 9 : 14);
        shake = e.clean ? 0.5 : 1.1;
        if (!e.clean) say("Belly flop!", "bad", 1.3);
      } else if (e.k === "trick") {
        say(`${e.text}  +${e.points}`, "trick", 1.8);
      } else if (e.k === "ring") {
        world.flashRing(e.ring);
        audio.ring(e.streak, e.ring.kind);
        if (e.streak >= 3 && e.streak % 5 === 0) say(`${e.streak} in a row!`, "good", 1.4);
        // Every so often, cut to the next ring looking back at you.
        if (camMode === "director" && shot.kind === "chase" && game.t - lastCut > 6 && e.streak >= 4 && e.streak % 4 === 0) {
          const nr = game.course.ring(game.next);
          if (nr.kind === "surface") { shot.ring = nr; shot.side = Math.random() < 0.5 ? 1 : -1; cut("ringback"); }
        }
      } else if (e.k === "miss" && mode !== "air") {
        audio.miss();
        if (game.streak === 0 && e.ring.kind !== "surface") say(e.ring.kind === "air" ? "Dive deep, let go to breach" : "Hold S to dive", "info", 2);
      } else if (e.k === "spark") {
        audio.spark();
      } else if (e.k === "over") {
        const score = finalScore(game);
        const prev = readBest();
        const best = score > prev;
        if (best) writeBest(score);
        const rk = rankFor(score);
        result = {
          score, best, bestScore: Math.max(prev, score), rank: rk.name, next: rk.next,
          rings: game.rings, streak: game.bestStreak, tricks: game.trickScore, dist: Math.round(game.rider.dist),
        };
      }
    }
  };

  // ---- Start / restart --------------------------------------------------------------------------
  const start = (m: GameMode, mk: MountKey) => {
    mode = m;
    if (mk !== mountKey) {
      mountKey = mk;
      creature.saddle.remove(seat);
      tilt.remove(creature.group);
      creature.dispose();
      creature = buildCreature(mk);
      tilt.add(creature.group);
      attachSeat();
    }
    game = newGame(MOUNTS[mountKey], mode, 7 + Math.floor(Math.random() * 1000));
    result = null;
    world.trail.forEach((v) => v.set(0, 0, 0, 0));
    cut("chase");
    say(mode === "run" ? "Swim through the rings to keep the clock alive" : mode === "air" ? "Big Air: boost up the face, fly off the crest" : "Free swim. Go anywhere.", "info", 2.6);
  };
  start(mode, mountKey);
  if (q.get("seed")) game = newGame(MOUNTS[mountKey], mode, Number(q.get("seed")) || 7);

  // ---- The frame -------------------------------------------------------------------------------------
  let acc = 0;
  let last = performance.now();
  let raf = 0;
  let paused = false;
  let ready = false;
  let renderT = 0;
  const upcoming: Ring[] = [];

  const visuals = (dt: number) => {
    const r = game.rider;
    const surf = waveH(r.x, r.z, game.t);
    holder.position.set(r.x, r.y, r.z);
    holder.rotation.set(0, r.h + r.spin, 0);
    const pitch = r.air || r.rising ? Math.atan2(r.vy, Math.max(8, r.speed)) * 0.9 : Math.atan2(r.vy, Math.max(8, r.speed)) * 0.6;
    tilt.rotation.set(-pitch + r.flip, 0, r.roll, "YXZ");
    const beat = r.air ? 0.25 : r.boosting ? 1.5 : 1;
    creature.update(game.t, beat, r.y < surf - 1.6 ? 1.7 : r.boosting ? 1.4 : 1);
    if (!r.air && r.y > surf - 1.4) {
      const tail = fwdOf(r.h).multiplyScalar(creature.tailZ);
      world.wake(r.x + tail.x, surf, r.z + tail.z, r.h, r.speed, dt);
    } else if (!r.air) {
      // Deep: the trail still glows above you, dimmer.
      world.wake(r.x, surf, r.z, r.h, 0, dt);
      world.trail[0].w *= 0.6;
    }

    // The rider.
    seat.rotation.set(r.boosting ? 0.18 : 0.05, 0, -r.roll * 0.4);
    if (rig) {
      rig.mixer?.update(dt);
      if (!rig.mixer) rig.update(dt);
      if (skeleton && rideDef) {
        evalDance(rideDef, pose, performance.now());
        if (r.air) {
          setArm(pose.armL, 1, 0.2, 2.3, 0.3);
          setArm(pose.armR, -1, 0.2, 2.3, 0.3);
        }
        applyDancePose(skeleton, pose, 1, dt);
      }
    }

    upcoming.length = 0;
    for (let i = game.next; i < game.next + LOOKAHEAD; i++) upcoming.push(game.course.ring(i));
    world.update({
      t: game.t, dt, cam: camera, player: holder.position, heading: r.h, speed: r.speed,
      rings: mode === "air" ? [] : upcoming, sparks: mode === "air" ? [] : [...game.sparks.values()], boost: r.boosting ? 1 : 0, streaks: shot.kind === "chase",
    });
    audio.tick(r.speed, r.y < surf - 1.6, r.air, r.boosting);

    // A skim shot now and then, in director mode.
    if (camMode === "director" && shot.kind === "chase" && !r.air && game.t > nextSkim && game.t - lastCut > 5) {
      nextSkim = game.t + 16 + Math.random() * 12;
      shot.side = Math.random() < 0.5 ? 1 : -1;
      cut("skim");
    }
  };

  const simulate = (dt: number) => {
    acc += dt;
    let n = 0;
    while (acc >= STEP && n < 8) {
      acc -= STEP;
      n++;
      if (game.over) continue;
      handle(stepGame(game, readInput(), STEP));
    }
    if (n === 8) acc = 0;
  };

  const frame = (realDt: number) => {
    // Slow motion on the top of a big breach.
    const r = game.rider;
    const wantScale = shot.kind === "breach" && r.air && Math.abs(r.vy) < 9 ? 0.38 : 1;
    timeScale += (wantScale - timeScale) * damp(wantScale < 1 ? 10 : 6, realDt);
    const dt = realDt * timeScale;
    simulate(dt);
    if (toastT > 0) { toastT -= realDt; if (toastT <= 0) toast = null; }
    visuals(dt);
    updateCamera(dt);
    bloom.strength = (phone ? 0.75 : 0.85) + (r.boosting ? 0.2 : 0) + (wantScale < 1 ? 0.15 : 0);
    composer.render();
    hudT += realDt;
    if (hudT > 0.1 || toastT > 1.5) { hudT = 0; pushHud(); }
  };

  const loop = () => {
    raf = requestAnimationFrame(loop);
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (paused) return;
    frame(dt);
    renderT += dt;
    if (!ready && renderT > 0.15) { ready = true; opts.onReady?.(); }
  };
  raf = requestAnimationFrame(loop);

  const onResize = () => {
    const w = mount.clientWidth;
    const h = mount.clientHeight;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    bloom.setSize(w / 2, h / 2);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  };
  window.addEventListener("resize", onResize);
  const ro = new ResizeObserver(onResize);
  ro.observe(mount);

  // ---- Script hook -------------------------------------------------------------------------------------
  const hook = {
    state: () => ({ t: game.t, next: game.next, rings: game.rings, score: finalScore(game), over: game.over, rider: { ...game.rider }, shot: shot.kind, cam: camMode, rig: !!rig, skeleton: skeleton?.bound ?? 0 }),
    /** Step the ride without drawing (the autopilot drives when `auto`), then draw one frame. */
    settle(seconds: number, auto = true) {
      const was = autopilotOn;
      autopilotOn = auto;
      const n = Math.round(seconds / STEP);
      for (let i = 0; i < n; i++) {
        if (!game.over) handle(stepGame(game, readInput(), STEP));
        if (i % 4 === 0) visuals(STEP * 4);
        updateCamera(STEP);
      }
      autopilotOn = was;
      frame(0.001);
      if (!ready) { ready = true; opts.onReady?.(); }
      return this.state();
    },
    /** Force a shot: chase, breach, ringback or skim. */
    shot(kind: ShotKind) {
      if (kind === "ringback") shot.ring = game.course.ring(game.next);
      cut(kind);
      updateCamera(0.016);
      frame(0.001);
    },
    auto(on: boolean) { autopilotOn = on; },
    /** Put the camera at an offset from the rider (rider's frame: x right, y up, z ahead) and draw. */
    inspect(dx: number, dy: number, dz: number) {
      const r = game.rider;
      const f = fwdOf(r.h);
      const sd = new THREE.Vector3(-f.z, 0, f.x);
      camera.position.set(r.x, r.y, r.z).addScaledVector(sd, dx).addScaledVector(f, dz);
      camera.position.y += dy;
      camera.lookAt(r.x, r.y + 1, r.z);
      camera.fov = 50;
      camera.updateProjectionMatrix();
      composer.render();
      return canvas.toDataURL("image/jpeg", 0.9);
    },
    pause(p: boolean) { paused = p; },
    snapshot(quality = 0.88) { composer.render(); return canvas.toDataURL("image/jpeg", quality); },
  };
  (window as unknown as { __glowtide?: unknown }).__glowtide = hook;

  const setPaused = (p: boolean) => { paused = p; last = performance.now(); };
  const onVis = () => { if (document.hidden) setPaused(true); else setPaused(false); };
  document.addEventListener("visibilitychange", onVis);

  return {
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("blur", blur);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVis);
      canvas.removeEventListener("pointerdown", wake);
      ro.disconnect();
      audio.dispose();
      rig?.dispose();
      creature.dispose();
      world.dispose();
      composer.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      delete (window as unknown as { __glowtide?: unknown }).__glowtide;
    },
    start,
    setStick(x, y) { stick = { x, y }; if (x || y) autopilotOn = false; },
    hold(b, down) { held[b] = down; if (down) autopilotOn = false; audio.resume(); },
    jump() { jumpQueued = true; autopilotOn = false; audio.resume(); },
    setCam,
    setMuted(m) { audio.setMuted(m); },
    setPaused,
  };
}
