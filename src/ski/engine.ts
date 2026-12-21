/**
 * Snowline: the game loop. Input, the fixed-step physics, the events
 * (Giant Slalom, Downhill, Big Air Park, Free Ride), the lift, the camera,
 * the bots, the ghost of your best run and the HUD feed.
 *
 * The page (src/pages/Ski.tsx) owns menus and phone controls and talks to
 * this through the returned `SkiGame`. `window.__ski` is the script hook.
 */
import * as THREE from "three";
import { loadCharacterRig, type CharacterRig } from "@/lib/characterRig";
import { findCharacter } from "@/lib/characters";
import {
  EVENTS, FINISH_Z, GATES, GATE_PENALTY, LIFT_BOARD, LIFT_SPEED, SPLITS, Z_MAX, Z_MIN,
  centerX, halfWidth, heightAt, liftLength, medalFor, normalAt, offPiste, type EventKey, type LiftPoint,
} from "./layout";
import { NO_INPUT, makeSkier, speedOf, step, steerToward, type Input, type Skier } from "./physics";
import { buildMountain } from "./scene";
import { SKIES, buildSky, type SkyKey } from "./sky";
import { buildFx } from "./fx";
import { makeAudio } from "./audio";

export interface SkiResult {
  event: EventKey;
  title: string;
  value: number;
  display: string;
  medal: 0 | 1 | 2 | 3;
  best: boolean;
  lines: string[];
}

export interface SkiHud {
  event: EventKey;
  phase: "ready" | "run" | "done" | "free" | "lift";
  speed: number;
  time: number | null;
  penalty: number;
  gate: [number, number] | null;
  score: number;
  combo: number;
  toast: { text: string; tone: "good" | "bad" | "info" | "trick"; id: number } | null;
  prompt: string;
  results: SkiResult | null;
  bestDisplay: string | null;
  progress: number;
  ghostProgress: number | null;
  air: boolean;
  tucked: boolean;
  crashed: boolean;
  sky: SkyKey;
  liftLeft: number | null;
  fps: number;
}

export interface SkiGame {
  dispose(): void;
  setStick(x: number, y: number): void;
  hold(b: "tuck" | "brake" | "jump" | "grab", down: boolean): void;
  press(a: "use" | "restart" | "skip"): void;
  start(e: EventKey): void;
  setSky(k: SkyKey): void;
  setMuted(m: boolean): void;
  setPaused(p: boolean): void;
}

interface Opts {
  charId: string;
  sky?: SkyKey;
  event?: EventKey;
  onHud?: (h: SkiHud) => void;
  onReady?: () => void;
}

const BEST_KEY = "ski.best";
const GHOST_KEY = (e: EventKey) => `ski.ghost.${e}`;
const SPLIT_KEY = "ski.splits";
const GHOST_HZ = 10;

const readJSON = <T,>(k: string, d: T): T => {
  try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; }
};
const writeJSON = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or private */ } };
const fmtTime = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, "0")}`;
const wrap = (a: number) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const dampA = (a: number, b: number, k: number, dt: number) => a + wrap(b - a) * (1 - Math.exp(-k * dt));

/** A skier made of primitives: the ghost, the bots, and a stand-in while a body loads. */
function makeFigure(jacket: string, pants: string, opacity = 1): THREE.Group {
  const g = new THREE.Group();
  const transparent = opacity < 1;
  const mat = (c: string, e = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, transparent, opacity, emissive: c, emissiveIntensity: e, depthWrite: !transparent });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = !transparent;
    g.add(mesh);
    return mesh;
  };
  const j = mat(jacket, transparent ? 0.6 : 0);
  const p = mat(pants, transparent ? 0.4 : 0);
  add(new THREE.CapsuleGeometry(0.24, 0.42, 3, 8), j, 0, 1.18, 0);
  add(new THREE.SphereGeometry(0.17, 10, 8), mat("#f1c7a5", transparent ? 0.3 : 0), 0, 1.68, 0);
  add(new THREE.SphereGeometry(0.18, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), j, 0, 1.72, 0);
  add(new THREE.BoxGeometry(0.26, 0.08, 0.06), mat("#ff9a1f", transparent ? 0.5 : 0.2), 0, 1.7, 0.15);
  for (const s of [-1, 1]) {
    add(new THREE.CapsuleGeometry(0.1, 0.55, 3, 6), p, s * 0.13, 0.5, 0);
    add(new THREE.BoxGeometry(0.1, 0.04, 1.75), mat("#ffffff", transparent ? 0.5 : 0), s * 0.15, 0.03, 0.12);
  }
  return g;
}

export function createSki(mount: HTMLElement, opts: Opts): SkiGame {
  const phone = typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches ?? false) && Math.min(window.innerWidth, window.innerHeight) < 900;
  const webdriver = typeof navigator !== "undefined" && navigator.webdriver;
  const q = new URLSearchParams(window.location.search);

  // ---- Renderer ------------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({ antialias: !phone, powerPreference: "high-performance", preserveDrawingBuffer: webdriver });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, phone ? 1.6 : 2));
  renderer.setSize(mount.clientWidth, mount.clientHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const canvas = renderer.domElement;
  canvas.style.display = "block";
  canvas.style.touchAction = "none";
  mount.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, mount.clientWidth / Math.max(1, mount.clientHeight), 0.2, 9000);

  const sky = buildSky(phone ? 1024 : 2048);
  scene.add(sky.dome, sky.stars, sky.hemi, sky.sun, sky.sun.target);
  const mountain = buildMountain({ phone, shadows: true });
  scene.add(mountain.group);
  const fx = buildFx(phone);
  scene.add(fx.group);
  const audio = makeAudio();

  let skyKey: SkyKey = opts.sky ?? (q.get("sky") as SkyKey) ?? "bluebird";
  if (!SKIES[skyKey]) skyKey = "bluebird";
  const applySky = () => {
    const look = SKIES[skyKey];
    sky.apply(look, scene, renderer);
    mountain.setLamps(look.lamps);
    mountain.setSnowTint(look.snow);
  };
  applySky();

  // ---- The player ------------------------------------------------------------
  const body = new THREE.Group();   // at the feet, yawed to the heading
  const pose = new THREE.Group();   // leans, tucks, flips about the hips
  pose.position.y = 0.95;
  const inner = new THREE.Group();
  inner.position.y = -0.95;
  pose.add(inner);
  body.add(pose);
  scene.add(body);
  const standIn = makeFigure("#ff3b6b", "#1d2b4f");
  standIn.children.forEach((c) => { if (Math.abs(c.position.z - 0.12) < 0.01 && c.position.y < 0.1) c.visible = false; });
  inner.add(standIn);
  let rig: CharacterRig | null = null;
  let disposed = false;
  const spec = findCharacter(opts.charId);
  loadCharacterRig({ url: spec.url, id: spec.id }, { height: 1.75, center: false, castShadow: true })
    .then((r) => {
      if (disposed) { r.dispose(); return; }
      rig = r;
      inner.remove(standIn);
      inner.add(r.object);
    })
    .catch(() => { /* keep the stand-in rather than lose the mountain */ });
  // Skis and poles, in the jacket's accent.
  const gear = (c: string) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, metalness: 0.1 });
  const skiGeo = new THREE.BoxGeometry(0.11, 0.045, 1.8);
  {
    // Turn the tips up.
    const p = skiGeo.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getZ(i) > 0.7) p.setY(i, p.getY(i) + 0.09);
    skiGeo.computeVertexNormals();
  }
  const skiMeshes: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(skiGeo, gear("#ff2d55"));
    m.position.set(s * 0.15, 0.03, 0.12);
    m.castShadow = true;
    inner.add(m);
    skiMeshes.push(m);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.2, 5), gear("#1d2b4f"));
    pole.position.set(s * 0.42, 0.62, -0.25);
    pole.rotation.x = -0.45;
    pole.castShadow = true;
    inner.add(pole);
  }

  // ---- Ghost and bots -----------------------------------------------------------
  const ghost = makeFigure("#7af0ff", "#2b6cff", 0.42);
  ghost.visible = false;
  scene.add(ghost);
  const BOT_COLORS: [string, string][] = [["#ffdd33", "#222"], ["#13c28a", "#173b2d"], ["#ff7a1a", "#333"], ["#9b4dff", "#1f1636"], ["#2c6bff", "#111"], ["#e8213b", "#eee"], ["#ffffff", "#2c3e66"]];
  const bots = BOT_COLORS.map(([j, p], i) => {
    const fig = makeFigure(j, p);
    scene.add(fig);
    const z = 60 + i * 210;
    const lane = (i % 2 ? 1 : -1) * (6 + (i * 5) % 14);
    return { fig, s: makeSkier(centerX(z) + lane, z), lane, ph: i * 1.9, acc: 0, tuck: i % 3 === 0 };
  });

  // ---- State ---------------------------------------------------------------------
  let event: EventKey = opts.event ?? "free";
  let phase: SkiHud["phase"] = "free";
  let s: Skier = makeSkier(centerX(-20), -20);
  let runT = 0;
  let gateI = 0;
  let missed = 0;
  let splitI = 0;
  let splitTimes: number[] = [];
  let score = 0;
  let combo = 0;
  let tricks: string[] = [];
  let results: SkiResult | null = null;
  let toast: SkiHud["toast"] = null;
  let toastT = 0;
  let toastId = 0;
  let cheer = 0;
  let shake = 0;
  let liftS = 0;
  const LIFT_L = liftLength();
  let rec: number[] = [];
  let recT = 0;
  let ghostData: number[] | null = null;
  let autopilot = q.has("shot") || q.get("auto") === "1";
  let paused = false;
  let simTime = 0;

  const say = (text: string, tone: "good" | "bad" | "info" | "trick" = "info", secs = 2.2) => {
    toast = { text, tone, id: ++toastId };
    toastT = secs;
  };

  // ---- Input -------------------------------------------------------------------
  const keys = new Set<string>();
  const stick = { x: 0, y: 0 };
  const held = { tuck: false, brake: false, jump: false, grab: false };
  let wasJump = false;
  const onKey = (e: KeyboardEvent, down: boolean) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
    const k = e.key.toLowerCase();
    if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) e.preventDefault();
    if (down) {
      audio.resume();
      if (!keys.has(k)) {
        if (k === "e" || k === "enter") api.press("use");
        if (k === "r") api.press("restart");
      }
      keys.add(k);
    } else keys.delete(k);
  };
  const kd = (e: KeyboardEvent) => onKey(e, true);
  const ku = (e: KeyboardEvent) => onKey(e, false);
  window.addEventListener("keydown", kd);
  window.addEventListener("keyup", ku);
  const wake = () => audio.resume();
  window.addEventListener("pointerdown", wake);

  const readInput = (): Input => {
    const pads = navigator.getGamepads?.() ?? [];
    let gx = 0, gy = 0, gj = false, gg = false, gb = false, gt = false;
    for (const p of pads) {
      if (!p) continue;
      if (Math.abs(p.axes[0]) > 0.15) gx = p.axes[0];
      if (Math.abs(p.axes[1]) > 0.15) gy = -p.axes[1];
      gj = gj || !!p.buttons[0]?.pressed;
      gg = gg || !!p.buttons[2]?.pressed || !!p.buttons[5]?.pressed;
      gb = gb || !!p.buttons[1]?.pressed || (p.buttons[6]?.value ?? 0) > 0.4;
      gt = gt || (p.buttons[7]?.value ?? 0) > 0.4;
    }
    const left = keys.has("a") || keys.has("arrowleft");
    const right = keys.has("d") || keys.has("arrowright");
    const up = keys.has("w") || keys.has("arrowup");
    const down = keys.has("s") || keys.has("arrowdown");
    let steer = (right ? 1 : 0) - (left ? 1 : 0) + stick.x + gx;
    steer = Math.max(-1, Math.min(1, steer));
    const sy = stick.y + gy;
    const tuck = up || held.tuck || sy > 0.45 || gt;
    const brake = down || held.brake || sy < -0.55 || gb;
    const pitch = (up || sy > 0.45 ? 1 : 0) - (down || sy < -0.45 ? 1 : 0);
    return {
      steer,
      tuck,
      brake,
      jump: keys.has(" ") || held.jump || gj,
      grab: keys.has("shift") || keys.has("j") || keys.has("g") || held.grab || gg,
      pitch,
    };
  };

  // ---- Events --------------------------------------------------------------------
  const bests = () => readJSON<Record<string, number>>(BEST_KEY, {});
  const bestDisplay = (e: EventKey): string | null => {
    const b = bests()[e];
    if (b === undefined) return null;
    return EVENTS[e].scored ? `${b.toLocaleString()} pts` : fmtTime(b);
  };

  const place = (x: number, z: number, heading = 0) => {
    s = makeSkier(x, z, heading);
    fx.breakTrack();
  };

  const start = (e: EventKey) => {
    event = e;
    const ev = EVENTS[e];
    place(centerX(ev.startZ) + ev.startDx, ev.startZ, 0);
    phase = e === "free" ? "free" : "ready";
    runT = 0; gateI = 0; missed = 0; splitI = 0; splitTimes = []; score = 0; combo = 0; tricks = [];
    results = null;
    rec = []; recT = 0;
    ghostData = e === "free" ? null : readJSON<number[] | null>(GHOST_KEY(e), null);
    ghost.visible = false;
    mountain.setNextGate(e === "slalom" ? 0 : -1);
    mountain.riderChair.visible = false;
    fx.clearTracks();
    camSnap = true;
    if (e === "free") say("Free Ride. The whole mountain is yours. The lift is at the bottom, right of the lodge.", "info", 4);
    else say(`${ev.name}. Push off when you are ready, the clock starts at the wand.`, "info", 3.5);
    mountain.board([ev.name.toUpperCase(), bestDisplay(e) ? `Best ${bestDisplay(e)}` : "Snowline"], "#ffdd33");
  };

  const finish = () => {
    const ev = EVENTS[event];
    phase = "done";
    const total = runT + missed * GATE_PENALTY;
    const value = ev.scored ? Math.round(score) : Math.round(total * 100) / 100;
    const b = bests();
    const prev = b[event];
    const better = prev === undefined || (ev.scored ? value > prev : value < prev);
    if (better) {
      b[event] = value;
      writeJSON(BEST_KEY, b);
      if (!ev.scored || value > 0) writeJSON(GHOST_KEY(event), rec);
      if (event === "downhill") writeJSON(SPLIT_KEY, splitTimes);
    }
    const lines: string[] = [];
    if (event === "slalom") {
      lines.push(`${GATES.length - missed} of ${GATES.length} gates`);
      if (missed) lines.push(`Run ${fmtTime(runT)} + ${missed * GATE_PENALTY} s for missed gates`);
    }
    if (event === "downhill") lines.push(`Top speed ${Math.round(s.topSpeed * 3.6)} km/h`);
    if (event === "park") {
      lines.push(tricks.length ? tricks.slice(0, 6).join(" · ") : "No tricks landed. Hold Space before a lip, spin with A and D in the air");
      lines.push(`In ${fmtTime(runT)}`);
    }
    if (prev !== undefined && !better) lines.push(`Your best: ${ev.scored ? `${prev.toLocaleString()} pts` : fmtTime(prev)}`);
    const medal = medalFor(ev, value);
    results = {
      event, title: ev.name, value, display: ev.scored ? `${value.toLocaleString()} pts` : fmtTime(value), medal, best: better, lines,
    };
    cheer = 1;
    audio.cheer();
    mountain.board([results.display, better ? "NEW PERSONAL BEST" : ["", "BRONZE", "SILVER", "GOLD"][medal] || ev.name.toUpperCase()], medal === 3 ? "#ffd84a" : "#ffffff");
  };

  // ---- Fixed-step simulation -------------------------------------------------------
  const STEP = 1 / 120;
  let acc = 0;
  const hitTree = (x: number, z: number, speed: number) => {
    const t = mountain.treeHit(x, z, 0.35);
    if (!t) return null;
    if (speed > 5) return "Tree!";
    // Slow: lean on it and slide round.
    const dx = x - t.x, dz = z - t.z, d = Math.hypot(dx, dz) || 1;
    s.x = t.x + (dx / d) * (0.8 * t.s + 0.36);
    s.z = t.z + (dz / d) * (0.8 * t.s + 0.36);
    return null;
  };
  const nrm = { x: 0, y: 1, z: 0 };
  let prevZ = 0, prevX = 0;

  const simulate = (dt: number, inp: Input) => {
    prevZ = s.z; prevX = s.x;
    const grounded0 = s.grounded;
    step(s, inp, dt, hitTree, wasJump);
    wasJump = inp.jump;
    if (phase === "ready" || phase === "run") recordAndJudge(dt);
    if (s.wiped) {
      say(s.wiped === "Tree!" ? "Tree! Stay on the groomers" : `Wipeout. ${s.wiped}`, "bad", 2);
      shake = 0.9;
      audio.thump(14);
      if (event === "park") combo = 0;
      fx.spray(s.x, s.y + 0.3, s.z, s.vx * 0.3, 2, s.vz * 0.3, 40, 4);
      fx.breakTrack();
    }
    if (!grounded0 && s.grounded && s.crashed <= 0) {
      audio.thump(s.impact);
      shake = Math.max(shake, Math.min(0.6, s.impact * 0.03));
      fx.spray(s.x, s.y + 0.1, s.z, s.vx * 0.2, 1.5, s.vz * 0.2, Math.min(40, 8 + s.impact * 2), 2.5);
      if (s.landed) {
        const mult = event === "park" ? 1 + combo * 0.25 : 1;
        const pts = Math.round(s.landed.points * mult);
        if (s.landed.name !== "Air" || s.landed.points > 60) {
          say(`${s.landed.name}${s.landedSoft ? " · clean" : ""}  +${pts}${mult > 1 ? `  x${mult.toFixed(2)}` : ""}`, "trick", 2.2);
        }
        if (event === "park" && phase === "run") {
          score += pts + (s.landedSoft ? 50 : 0);
          combo++;
          if (s.landed.name !== "Air") tricks.push(s.landed.name);
        }
      }
    }
    if (!s.grounded && grounded0 && speedOf(s) > 8) audio.whoosh();
  };

  const recordAndJudge = (dt: number) => {
    const ev = EVENTS[event];
    if (phase === "ready") {
      if (s.z > ev.startZ + 3) { phase = "run"; runT = 0; say("Go!", "good", 1); audio.ding(true); }
      else return;
    }
    runT += dt;
    recT += dt;
    if (recT >= 1 / GHOST_HZ) {
      recT -= 1 / GHOST_HZ;
      rec.push(Math.round(s.x * 100) / 100, Math.round(s.y * 100) / 100, Math.round(s.z * 100) / 100, Math.round(s.heading * 100) / 100);
    }
    if (event === "slalom" && gateI < GATES.length) {
      const g = GATES[gateI];
      if (prevZ < g.z && s.z >= g.z) {
        const t = (g.z - prevZ) / (s.z - prevZ || 1);
        const x = prevX + (s.x - prevX) * t;
        if (Math.abs(x - g.x) <= g.half) { audio.ding(true); }
        else { missed++; audio.ding(false); say(`Missed gate ${gateI + 1}  +${GATE_PENALTY} s`, "bad", 1.6); }
        gateI++;
        mountain.setNextGate(gateI);
      }
    }
    if (event === "downhill" && splitI < SPLITS.length && prevZ < SPLITS[splitI] && s.z >= SPLITS[splitI]) {
      splitTimes.push(runT);
      const best = readJSON<number[]>(SPLIT_KEY, []);
      const ref = best[splitI];
      if (ref !== undefined) {
        const d = runT - ref;
        say(`Split ${splitI + 1}  ${d < 0 ? "−" : "+"}${Math.abs(d).toFixed(2)}`, d < 0 ? "good" : "bad", 2);
      } else say(`Split ${splitI + 1}  ${fmtTime(runT)}`, "info", 1.8);
      splitI++;
    }
    if (s.z >= ev.finishZ) finish();
  };

  // ---- The lift --------------------------------------------------------------------
  const lp: LiftPoint = { x: 0, y: 0, z: 0 };
  const lp2: LiftPoint = { x: 0, y: 0, z: 0 };
  const nearLift = () => Math.hypot(s.x - LIFT_BOARD.x, s.z - LIFT_BOARD.z) < LIFT_BOARD.r && speedOf(s) < 4 && s.crashed <= 0;
  const board = () => {
    phase = "lift";
    event = "free";
    results = null;
    liftS = 0;
    mountain.riderChair.visible = true;
    fx.breakTrack();
    say("Sit back and enjoy the view. Skip if you are in a hurry.", "info", 3);
  };
  const unload = () => {
    mountain.riderChair.visible = false;
    place(centerX(-8) + 6, -8, -0.2);
    phase = "free";
    camSnap = true;
    say("Top of the mountain. Pick a line.", "info", 2.5);
  };

  // ---- Camera ------------------------------------------------------------------------
  const camPos = new THREE.Vector3();
  const look = new THREE.Vector3();
  let camYaw = 0;
  let camSnap = true;
  let fov = 62;
  const placeCamera = (dt: number) => {
    const sp = speedOf(s);
    if (phase === "lift") {
      lp2.x = lp.x; lp2.y = lp.y; lp2.z = lp.z;
      mountain.chairAt(Math.min(LIFT_L, liftS + 4), lp2);
      const dirYaw = Math.atan2(lp2.x - lp.x, lp2.z - lp.z);
      camYaw = dampA(camYaw, dirYaw, 3, dt);
      const want = new THREE.Vector3(body.position.x - Math.sin(camYaw) * 7, body.position.y + 3, body.position.z - Math.cos(camYaw) * 7);
      camPos.lerp(want, camSnap ? 1 : 1 - Math.exp(-4 * dt));
      look.set(body.position.x + Math.sin(camYaw) * 12, body.position.y + 2, body.position.z + Math.cos(camYaw) * 12);
    } else {
      const travel = sp > 2.5 ? Math.atan2(s.vx, s.vz) : s.heading;
      camYaw = camSnap ? travel : dampA(camYaw, travel, s.grounded ? 4.5 : 1.8, dt);
      const dist = 5.4 + Math.min(3.5, sp * 0.075) + (s.grounded ? 0 : 1.2);
      const h = 2.0 + (s.grounded ? 0 : 0.8) + (s.crashed > 0 ? 1.2 : 0);
      const want = new THREE.Vector3(s.x - Math.sin(camYaw) * dist, s.y + h, s.z - Math.cos(camYaw) * dist);
      const floor = heightAt(want.x, want.z) + 1.1;
      if (want.y < floor) want.y = floor;
      if (camSnap) camPos.copy(want);
      else {
        const k = 1 - Math.exp(-7 * dt);
        camPos.x += (want.x - camPos.x) * k;
        camPos.z += (want.z - camPos.z) * k;
        camPos.y += (want.y - camPos.y) * (1 - Math.exp(-5 * dt));
        if (camPos.y < floor) camPos.y = floor;
      }
      const ahead = 6 + sp * 0.12;
      look.set(s.x + Math.sin(camYaw) * ahead, s.y + 0.9, s.z + Math.cos(camYaw) * ahead);
      const lookFloor = heightAt(look.x, look.z) + 0.6;
      if (look.y < lookFloor) look.y = lookFloor;
    }
    camSnap = false;
    camera.position.copy(camPos);
    if (shake > 0) {
      camera.position.x += (Math.random() - 0.5) * shake * 0.5;
      camera.position.y += (Math.random() - 0.5) * shake * 0.5;
      shake = Math.max(0, shake - dt * 2.2);
    }
    camera.lookAt(look);
    camera.rotateZ(s.grounded && phase !== "lift" ? -s.edge * 0.05 : 0);
    const wantFov = 60 + Math.min(20, sp * 0.5) + (s.tucked > 0.5 ? 3 : 0);
    fov += (wantFov - fov) * (1 - Math.exp(-3 * dt));
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); }
  };

  // ---- Per-frame -----------------------------------------------------------------------
  const clock = { t: 0 };
  const poseSkier = (dt: number) => {
    if (phase === "lift") {
      mountain.chairAt(liftS, lp);
      mountain.chairAt(Math.min(LIFT_L, liftS + 2), lp2);
      const yaw = Math.atan2(lp2.x - lp.x, lp2.z - lp.z);
      mountain.riderChair.position.set(lp.x + 3, lp.y, lp.z);
      mountain.riderChair.rotation.set(0, Math.atan2(-(lp2.x - lp.x), -(lp2.z - lp.z)), 0);
      body.position.set(lp.x + 3, lp.y - 2.95, lp.z);
      body.rotation.set(0, yaw, 0);
      pose.rotation.set(-0.9, 0, 0, "XZY");
      inner.position.y = -0.95 + 0.35;
      return;
    }
    body.position.set(s.x, s.y, s.z);
    body.rotation.set(0, s.heading, 0);
    let rx = 0, rz = 0;
    let drop = 0;
    if (s.crashed > 0) {
      const t = 1.6 - s.crashed;
      rx = -1.35 + Math.sin(t * 9) * 0.25 * s.crashed;
      rz = Math.sin(t * 6) * 0.6 * s.crashed;
      drop = 0.7;
    } else if (s.grounded) {
      rz = s.edge * 0.55;
      rx = 0.12 + s.tucked * 0.55 + s.crouch * 0.35;
      drop = s.tucked * 0.32 + s.crouch * 0.28;
    } else {
      rx = 0.15 + s.flip + (s.grabbing ? 0.35 : 0) + s.crouch * 0.2;
      rz = s.edge * 0.3;
      drop = s.grabbing ? 0.35 : 0.12;
    }
    pose.rotation.set(rx, 0, rz, "XZY");
    inner.position.y += ((-0.95 - drop) - inner.position.y) * (1 - Math.exp(-12 * dt));
    // Skis roll onto their edges.
    for (const m of skiMeshes) m.rotation.z = s.grounded ? -s.edge * 0.5 : 0;
  };

  const updateBots = (dt: number) => {
    const show = event === "free" || event === "park";
    for (const b of bots) {
      b.fig.visible = show;
      if (!show) continue;
      b.acc += dt;
      while (b.acc >= 1 / 30) {
        b.acc -= 1 / 30;
        const look = b.s.z + Math.max(18, speedOf(b.s) * 1.4);
        const tx = centerX(look) + b.lane + Math.sin(look / 23 + b.ph) * 8;
        const steer = steerToward(b.s, tx, look, 0.9);
        step(b.s, { ...NO_INPUT, steer, tuck: b.tuck && Math.abs(steer) < 0.3, brake: speedOf(b.s) > 24 }, 1 / 30);
        if (b.s.z > FINISH_Z + 40 || b.s.crashed > 0) {
          const z = -5 + Math.random() * 30;
          b.s = makeSkier(centerX(z) + b.lane, z);
        }
      }
      b.fig.position.set(b.s.x, b.s.y, b.s.z);
      b.fig.rotation.set(0.1 + b.s.tucked * 0.4, b.s.heading, b.s.edge * 0.5, "YXZ");
    }
  };

  const updateGhost = () => {
    if (!ghostData || (phase !== "run" && phase !== "done")) { ghost.visible = false; return; }
    const f = runT * GHOST_HZ;
    const i = Math.floor(f);
    const n = ghostData.length / 4;
    if (i >= n - 1) { ghost.visible = phase === "run"; if (n > 0 && phase === "run") { const k = (n - 1) * 4; ghost.position.set(ghostData[k], ghostData[k + 1], ghostData[k + 2]); } return; }
    const t = f - i;
    const a = i * 4, b = a + 4;
    ghost.visible = true;
    ghost.position.set(
      ghostData[a] + (ghostData[b] - ghostData[a]) * t,
      ghostData[a + 1] + (ghostData[b + 1] - ghostData[a + 1]) * t,
      ghostData[a + 2] + (ghostData[b + 2] - ghostData[a + 2]) * t,
    );
    ghost.rotation.y = ghostData[a + 3] + wrap(ghostData[b + 3] - ghostData[a + 3]) * t;
  };

  let hudT = 0;
  let fps = 60, frames = 0, fpsT = 0;
  const pushHud = () => {
    const ev = EVENTS[event];
    const ghostProg = ghost.visible ? ghost.position.z : null;
    const prog = (z: number) => {
      const from = ev.startZ, to = Number.isFinite(ev.finishZ) ? ev.finishZ : FINISH_Z;
      return Math.max(0, Math.min(1, (z - from) / (to - from)));
    };
    let prompt = "";
    if (phase === "lift") prompt = "E · Skip to the top";
    else if (nearLift()) prompt = "E · Ride the lift";
    else if (phase === "ready") prompt = "W · Push off";
    else if (phase === "done") prompt = "R · Again   ·   E at the lift";
    opts.onHud?.({
      event, phase,
      speed: Math.round(speedOf(s) * 3.6),
      time: phase === "run" || phase === "done" ? runT + (event === "slalom" ? missed * GATE_PENALTY : 0) : null,
      penalty: missed * GATE_PENALTY,
      gate: event === "slalom" ? [Math.min(gateI, GATES.length), GATES.length] : null,
      score: Math.round(score),
      combo,
      toast,
      prompt,
      results,
      bestDisplay: event === "free" ? null : bestDisplay(event),
      progress: prog(s.z),
      ghostProgress: ghostProg === null ? null : prog(ghostProg),
      air: !s.grounded,
      tucked: s.tucked > 0.5,
      crashed: s.crashed > 0,
      sky: skyKey,
      liftLeft: phase === "lift" ? Math.max(0, Math.round((LIFT_L - liftS) / LIFT_SPEED)) : null,
      fps,
    });
  };

  const advance = (dt: number) => {
    clock.t += dt;
    simTime += dt;
    let inp = readInput();
    if (autopilot && phase !== "lift") inp = autoInput();
    if (phase === "lift") {
      liftS += LIFT_SPEED * dt;
      if (liftS >= LIFT_L) unload();
    } else {
      acc += dt;
      let n = 0;
      while (acc >= STEP && n < 24) { simulate(STEP, inp); acc -= STEP; n++; }
      if (n === 24) acc = 0;
      // Out of bounds: back to the nearest groomed snow.
      if (offPiste(s.x, s.z) > 150 || s.z > Z_MAX - 15 || s.z < Z_MIN + 10) {
        const z = Math.max(-20, Math.min(1600, s.z));
        place(centerX(z), z, 0);
        say("Out of bounds. Back to the piste.", "bad", 2);
      }
    }
    // Tracks and spray from the feet.
    if (s.grounded && s.crashed <= 0 && phase !== "lift") {
      const sp = speedOf(s);
      const cx = Math.cos(s.heading), sx = -Math.sin(s.heading);
      if (sp > 1.5) {
        const depth = Math.min(1, Math.abs(s.edge) * 0.8 + s.skid * 0.1);
        fx.track(0, s.x + cx * 0.15, s.z + sx * 0.15, 0.06 + s.skid * 0.03, depth);
        fx.track(1, s.x - cx * 0.15, s.z - sx * 0.15, 0.06 + s.skid * 0.03, depth);
      }
      const spray = s.skid * 0.9 + Math.max(0, Math.abs(s.edge) - 0.35) * sp * 0.12;
      if (spray > 0.6) {
        normalAt(s.x, s.z, nrm);
        // Snow flies off the outside of the turn.
        const side = s.edge >= 0 ? 1 : -1;
        const ox = Math.cos(s.heading) * side, oz = -Math.sin(s.heading) * side;
        fx.spray(s.x + ox * 0.4, s.y + 0.05, s.z + oz * 0.4, s.vx * 0.35 + ox * 2.5, 1.4, s.vz * 0.35 + oz * 2.5, Math.min(6, Math.round(spray * dt * 60 * 0.5)), 1.6);
      }
    } else if (phase !== "lift") fx.breakTrack();
    audio.tick(phase === "lift" ? 3 : speedOf(s), Math.abs(s.edge), s.skid, s.grounded && phase !== "lift");

    poseSkier(dt);
    rig?.setLocomotion(0);
    rig?.update(dt);
    updateBots(dt);
    updateGhost();
    cheer = Math.max(0, cheer - dt * 0.25);
    mountain.update(clock.t, dt, cheer);
    placeCamera(dt);
    sky.follow(body.position);
    fx.update(dt, camera.position, SKIES[skyKey].snowing, -1.5);
    if (toast && (toastT -= dt) <= 0) toast = null;
    hudT -= dt;
    if (hudT <= 0) { hudT = 0.1; pushHud(); }
  };

  // The bot's brain, borrowed for `?auto=1`, the hub card clip and the tests.
  const autoInput = (): Input => {
    let tx: number, tz: number;
    if (event === "slalom" && gateI < GATES.length) {
      const g = GATES[gateI];
      const lead = Math.max(6, speedOf(s) * 0.5);
      if (g.z - s.z > lead) { tx = g.x; tz = g.z; } else { const nx = GATES[gateI + 1]; tx = nx ? nx.x : centerX(g.z + 40); tz = nx ? nx.z : g.z + 40; }
    } else {
      tz = s.z + Math.max(20, speedOf(s) * 1.3);
      tx = centerX(tz) + (event === "park" ? 13 : event === "downhill" ? 0 : Math.sin(tz / 40) * halfWidth(tz) * 0.35);
    }
    const steer = steerToward(s, tx, tz);
    // Pop off the park's kickers, and spin a 360 on the big ones.
    const nearLip = event === "park" && [1075, 1150, 1230, 1298].some((z) => s.z > z - 8 && s.z < z - 0.4);
    const spin = !s.grounded && Math.abs(s.spin) < Math.PI * 2 - 0.4 && s.air > 0.2 && event === "park";
    return { ...NO_INPUT, steer: spin ? 1 : steer, tuck: event !== "park" && Math.abs(steer) < 0.35 && s.grounded, jump: nearLip, pitch: 0 };
  };

  let raf = 0;
  let last = performance.now();
  const loop = () => {
    raf = requestAnimationFrame(loop);
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    frames++;
    fpsT += dt;
    if (fpsT > 1) { fps = Math.round(frames / fpsT); frames = 0; fpsT = 0; }
    if (paused) return;
    advance(dt);
    renderer.render(scene, camera);
  };

  const onResize = () => {
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    camera.aspect = mount.clientWidth / Math.max(1, mount.clientHeight);
    camera.updateProjectionMatrix();
  };
  window.addEventListener("resize", onResize);

  const api: SkiGame = {
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("resize", onResize);
      audio.dispose();
      rig?.dispose();
      mountain.dispose();
      sky.dispose();
      fx.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((x) => x?.dispose());
      });
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      delete (window as unknown as { __ski?: unknown }).__ski;
    },
    setStick(x, y) { stick.x = x; stick.y = y; },
    hold(b, down) { held[b] = down; audio.resume(); },
    press(a) {
      audio.resume();
      if (a === "use") {
        if (phase === "lift") unload();
        else if (nearLift()) board();
      } else if (a === "restart") {
        start(event);
      } else if (a === "skip" && phase === "lift") unload();
    },
    start(e) { start(e); },
    setSky(k) { skyKey = k; applySky(); pushHud(); },
    setMuted(m) { audio.setMuted(m); },
    setPaused(p) { paused = p; last = performance.now(); },
  };

  start(event);
  placeCamera(0.016);
  advance(0.016);
  renderer.render(scene, camera);
  loop();
  opts.onReady?.();

  // ---- Script hook -----------------------------------------------------------------------
  (window as unknown as { __ski?: unknown }).__ski = {
    state: () => ({ event, phase, x: s.x, y: s.y, z: s.z, speed: speedOf(s), heading: s.heading, edge: s.edge, grounded: s.grounded, crashed: s.crashed, runT, gateI, missed, score, combo, results, rigLoaded: !!rig, simTime }),
    /** Step the game for `seconds` without drawing (autopilot optional). SwiftShader's only way to ski. */
    settle(seconds: number, auto = false) {
      const was = autopilot;
      autopilot = auto || was;
      const p = paused;
      paused = true;
      for (let t = 0; t < seconds; t += 1 / 30) advance(1 / 30);
      autopilot = was;
      paused = p;
      last = performance.now();
    },
    hold(k: string, down: boolean) { if (down) keys.add(k); else keys.delete(k); },
    autopilot(on: boolean) { autopilot = on; },
    start: (e: EventKey) => start(e),
    place(x: number, z: number, heading = 0) { place(x, z, heading); camSnap = true; },
    sky: (k: SkyKey) => api.setSky(k),
    liftNow() { place(LIFT_BOARD.x, LIFT_BOARD.z); board(); },
    liftSeek(sm: number) { liftS = sm; },
    snapshot(quality = 0.88) { renderer.render(scene, camera); return canvas.toDataURL("image/jpeg", quality); },
    info: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geos: renderer.info.memory.geometries, tex: renderer.info.memory.textures }),
  };

  return api;
}
