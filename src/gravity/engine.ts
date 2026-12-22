/**
 * Gravity Isles: the loop. Input, the fixed-step body (`physics.ts`), a
 * camera whose "up" turns with yours as you walk onto a wall or flip, your
 * character, gems, gates, sound and the HUD feed.
 *
 * The camera keeps a heading along the ground and carries it with the
 * smallest rotation every time up changes (`transport`), so walking over the
 * edge of the Cube Moon feels like walking over a hill rather than like the
 * world spinning round you.
 *
 * The page (src/pages/Gravity.tsx) owns the menus and the phone controls.
 * `window.__gravity` is the script hook.
 */
import * as THREE from "three";
import { loadCharacterRig, type CharacterRig } from "@/lib/characterRig";
import { findCharacter } from "@/lib/characters";
import { fieldDist, march, type V3 } from "./sdf";
import { GATE_REACH, ISLES, ISLE_ORDER, TOTAL_GEMS, nextIsle, type IsleKey } from "./isles";
import {
  NO_INPUT, RADIUS, STEP, alongSurface, gemsTouched, newBody, step, stepProp, transport, v3,
  type Body, type BodyEvent, type Input, type Prop,
} from "./physics";
import { buildScene } from "./scene";
import { makeGravityAudio } from "./audio";

export interface GravityHud {
  isle: IsleKey;
  found: number;
  of: number;
  total: number;
  totalOf: number;
  grounded: boolean;
  /** Flipside: which way is down. */
  sign: 1 | -1;
  canFlip: boolean;
  speed: number;
  /** How upside down you are compared with the sky, 0..1. */
  topsy: number;
  toast: { text: string; tone: "good" | "info" | "big"; id: number } | null;
  flash: number;
}

export interface GravityGame {
  dispose(): void;
  go(isle: IsleKey): void;
  setStick(x: number, y: number): void;
  look(dx: number, dy: number): void;
  hold(b: "jump" | "flip" | "down" | "boost" | "brake", down: boolean): void;
  setMuted(m: boolean): void;
  setPaused(p: boolean): void;
  resetGems(): void;
}

interface Opts {
  charId: string;
  isle: IsleKey;
  onHud?: (h: GravityHud) => void;
  onReady?: () => void;
}

const GEMS_KEY = "gravity.gems";
type Found = Record<IsleKey, number[]>;
const readFound = (): Found => {
  try {
    const v = JSON.parse(localStorage.getItem(GEMS_KEY) ?? "{}");
    return { stick: v.stick ?? [], flip: v.flip ?? [], float: v.float ?? [] };
  } catch { return { stick: [], flip: [], float: [] }; }
};
const writeFound = (f: Found) => { try { localStorage.setItem(GEMS_KEY, JSON.stringify(f)); } catch { /* private mode */ } };

const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);
const tv = (a: V3) => new THREE.Vector3(a[0], a[1], a[2]);
const arr = (v: THREE.Vector3): V3 => [v.x, v.y, v.z];

/** Rotate `v` about unit `axis` by `ang` (Rodrigues). */
function rotateAbout(v: V3, axis: V3, ang: number): V3 {
  const c = Math.cos(ang), s = Math.sin(ang);
  const kxv = v3.cross(axis, v);
  const kv = v3.dot(axis, v);
  return v3.add(v3.add(v3.scale(v, c), v3.scale(kxv, s)), v3.scale(axis, kv * (1 - c)));
}

export function createGravity(mount: HTMLElement, opts: Opts): GravityGame {
  const phone = (window.matchMedia?.("(pointer: coarse)").matches ?? false) && Math.min(window.innerWidth, window.innerHeight) < 900;
  const webdriver = typeof navigator !== "undefined" && navigator.webdriver;

  // ---- Renderer ---------------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({ antialias: !phone, powerPreference: "high-performance", preserveDrawingBuffer: webdriver });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, phone ? 1.5 : 1.75));
  renderer.setSize(mount.clientWidth, mount.clientHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const canvas = renderer.domElement;
  canvas.style.display = "block";
  canvas.style.touchAction = "none";
  mount.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(phone ? 72 : 62, mount.clientWidth / Math.max(1, mount.clientHeight), 0.1, 2000);
  // Light from below as well as above: half of every isle is somebody's floor.
  const hemi = new THREE.HemisphereLight("#ffffff", "#e2d4ff", 1.5);
  const sun = new THREE.DirectionalLight("#fff4e0", 1.6);
  sun.position.set(40, 80, 30);
  const under = new THREE.DirectionalLight("#ffe3f1", 0.9);
  under.position.set(-30, -70, -20);
  scene.add(hemi, sun, under);
  const world = buildScene();
  scene.add(world.root);
  const audio = makeGravityAudio();

  // ---- State --------------------------------------------------------------------
  let isleKey: IsleKey = opts.isle;
  let isle = ISLES[isleKey];
  let body: Body = newBody(isle);
  let found = readFound();
  const takenSet = () => new Set(found[isleKey]);
  let heading: V3 = [...isle.spawnFwd] as V3;
  let camUp: V3 = [...isle.spawnUp] as V3;
  let pitch = -0.28;
  let camDist = phone ? 7.2 : 6.4;
  let facing: V3 = [...isle.spawnFwd] as V3;
  let bodyUp: V3 = [...isle.spawnUp] as V3;
  let props: Prop[] = [];
  let flash = 0;
  let gateArmed = false;
  let toast: GravityHud["toast"] = null;
  let toastT = 0;
  let toastId = 0;
  const say = (text: string, tone: "good" | "info" | "big" = "info", secs = 2.4) => { toast = { text, tone, id: ++toastId }; toastT = secs; };

  // The player: a group at the feet, turned so its +y is your up and +z your facing.
  const holder = new THREE.Group();
  const inner = new THREE.Group();
  holder.add(inner);
  let rig: CharacterRig | null = null;
  let disposed = false;
  // A stand-in until the character arrives (and for good, if it fails).
  const standIn = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.9, 6, 12), new THREE.MeshStandardMaterial({ color: "#ffd23f", roughness: 0.5 }));
  standIn.position.y = 0.78;
  inner.add(standIn);
  const spec = findCharacter(opts.charId);
  loadCharacterRig({ url: spec.url, id: spec.id }, { height: 1.7, center: true, castShadow: false })
    .then((r) => {
      if (disposed) { r.dispose(); return; }
      rig = r;
      inner.remove(standIn);
      inner.add(r.object);
    })
    .catch(() => { /* keep the stand-in */ });
  // Blob shadow under you, on whatever "down" is.
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 24),
    new THREE.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.28, depthWrite: false }),
  );
  scene.add(blob);

  const isleGroup = () => world.isles[isleKey].group;
  const placeHolder = () => {
    const g = isleGroup();
    if (holder.parent !== g) g.add(holder);
    if (blob.parent !== g) g.add(blob);
  };

  const resetProps = () => {
    props = world.isles[isleKey].props.map((pp, i) => ({
      p: [...pp.p] as V3,
      v: [Math.sin(i * 2.3) * 0.6, Math.cos(i * 1.1) * 0.4, Math.sin(i * 0.7) * 0.6],
      r: pp.r,
      w: [0.3 + (i % 3) * 0.2, 0.2, 0.1 * (i % 4)],
    }));
  };

  const go = (k: IsleKey, quiet = false) => {
    isleKey = k;
    isle = ISLES[k];
    body = newBody(isle);
    heading = [...isle.spawnFwd] as V3;
    camUp = [...isle.spawnUp] as V3;
    facing = [...isle.spawnFwd] as V3;
    bodyUp = [...isle.spawnUp] as V3;
    pitch = isle.mode === "zero" ? -0.15 : -0.28;
    gateArmed = false;
    world.setSky(isle);
    const fog = new THREE.Color(isle.colors.fog);
    scene.fog = new THREE.Fog(fog, isle.mode === "zero" ? 70 : 80, isle.mode === "zero" ? 420 : 520);
    hemi.intensity = isle.mode === "zero" ? 1.2 : 1.6;
    placeHolder();
    resetProps();
    flash = 1;
    try { localStorage.setItem("gravity.isle", k); } catch { /* private mode */ }
    if (!quiet) {
      audio.warp();
      say(`${isle.emoji} ${isle.name}: ${isle.line}`, "big", 4.5);
    }
  };

  // ---- Input -------------------------------------------------------------------
  const keys = new Set<string>();
  let stick = { x: 0, y: 0 };
  const held = { jump: false, flip: false, down: false, boost: false, brake: false };
  let jumpQueued = false;
  let flipQueued = false;
  let yawVel = 0, pitchVel = 0;

  const onKey = (e: KeyboardEvent, down: boolean) => {
    const tgt = e.target as HTMLElement | null;
    if (tgt && (tgt.tagName === "INPUT" || tgt.tagName === "TEXTAREA" || tgt.isContentEditable)) return;
    const k = e.key.toLowerCase();
    if (["arrowleft", "arrowright", "arrowup", "arrowdown", " "].includes(k)) e.preventDefault();
    if (down) {
      audio.resume();
      if (k === " " && !e.repeat) jumpQueued = true;
      if ((k === "f" || k === "g") && !e.repeat) flipQueued = true;
      if (k === "r" && !e.repeat) { go(isleKey, true); say("Back to the start", "info", 1.4); }
      if (k === "tab" && !e.repeat) { e.preventDefault(); go(nextIsle(isleKey)); }
      keys.add(k);
    } else keys.delete(k);
  };
  const kd = (e: KeyboardEvent) => onKey(e, true);
  const ku = (e: KeyboardEvent) => onKey(e, false);
  window.addEventListener("keydown", kd);
  window.addEventListener("keyup", ku);
  const blur = () => keys.clear();
  window.addEventListener("blur", blur);

  // Drag to look (mouse or a finger on the canvas).
  let drag: { id: number; x: number; y: number } | null = null;
  const look = (dx: number, dy: number) => {
    yawVel += -dx * 0.0055;
    pitchVel += -dy * 0.0045;
  };
  const pd = (e: PointerEvent) => {
    audio.resume();
    if (drag) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  };
  const pm = (e: PointerEvent) => {
    if (!drag || drag.id !== e.pointerId) return;
    look(e.clientX - drag.x, e.clientY - drag.y);
    drag.x = e.clientX;
    drag.y = e.clientY;
  };
  const pu = (e: PointerEvent) => { if (drag?.id === e.pointerId) drag = null; };
  canvas.addEventListener("pointerdown", pd);
  canvas.addEventListener("pointermove", pm);
  canvas.addEventListener("pointerup", pu);
  canvas.addEventListener("pointercancel", pu);
  const wheel = (e: WheelEvent) => { camDist = THREE.MathUtils.clamp(camDist + e.deltaY * 0.004, 3.5, 12); };
  canvas.addEventListener("wheel", wheel, { passive: true });

  /** The camera's look direction and its own up, from heading, camUp and pitch. */
  const lookDir = (): V3 => v3.norm(v3.add(v3.scale(heading, Math.cos(pitch)), v3.scale(camUp, Math.sin(pitch))));
  const lookUp = (): V3 => v3.norm(v3.sub(v3.scale(camUp, Math.cos(pitch)), v3.scale(heading, Math.sin(pitch))));

  let scripted: Input | null = null;
  const readInput = (): Input => {
    if (scripted) return scripted;
    const kx = (keys.has("d") ? 1 : 0) - (keys.has("a") ? 1 : 0) + stick.x;
    const ky = (keys.has("w") ? 1 : 0) - (keys.has("s") ? 1 : 0) + stick.y;
    const zero = isle.mode === "zero";
    const inp: Input = {
      move: [THREE.MathUtils.clamp(kx, -1, 1), THREE.MathUtils.clamp(ky, -1, 1)],
      camFwd: zero ? lookDir() : heading,
      camUp: zero ? lookUp() : camUp,
      jump: jumpQueued,
      flip: flipQueued,
      sprint: keys.has("shift") || held.boost,
      rise: zero ? (keys.has(" ") || held.jump ? 1 : 0) - (keys.has("c") || keys.has("control") || held.down ? 1 : 0) : 0,
      brake: keys.has("x") || held.brake,
    };
    jumpQueued = false;
    flipQueued = false;
    return inp;
  };

  // ---- Events -> sound, toasts --------------------------------------------------
  const handle = (evs: BodyEvent[]) => {
    for (const e of evs) {
      if (e.k === "jump") audio.jump();
      else if (e.k === "land" && e.speed > 0.35) audio.land(Math.min(1, e.speed / 1.5));
      else if (e.k === "flip") audio.flip(e.sign);
      else if (e.k === "pad") { audio.pad(); say("Boing! Fall up onto it", "info", 1.6); }
      else if (e.k === "bump") audio.land(Math.min(1, e.speed / 10));
      else if (e.k === "lost") { go(isleKey, true); audio.warp(); say("Whoops! Gravity lost you. Back to the start", "info", 2.2); }
    }
  };

  const takeGems = () => {
    const got = gemsTouched(isle, body.p, takenSet());
    if (!got.length) return;
    found = { ...found, [isleKey]: [...found[isleKey], ...got] };
    writeFound(found);
    const n = found[isleKey].length, of = isle.gems.length;
    const total = ISLE_ORDER.reduce((s, k) => s + found[k].length, 0);
    if (total === TOTAL_GEMS) { audio.fanfare(); say("💎 All 18 gravity gems! You are the Gravity Master", "big", 5); }
    else if (n === of) { audio.fanfare(); say(`💎 All ${of} on ${isle.name}! The gate takes you on`, "big", 4); }
    else { audio.gem(n); say(`💎 ${n} of ${of} on ${isle.name}`, "good", 1.8); }
  };

  // ---- Simulation -----------------------------------------------------------------
  const tick = (inp: Input) => {
    handle(step(isle, body, inp, STEP));
    takeGems();
    if (isle.mode === "zero") {
      for (const pr of props) if (stepProp(isle, pr, body, STEP)) audio.boop();
    }
    // The gate: arm it once you have walked away from it, then walk in.
    const gc = isle.gate.c;
    const dg = v3.len(v3.sub(body.p, gc));
    if (dg > GATE_REACH + 2) gateArmed = true;
    if (gateArmed && dg < GATE_REACH) go(nextIsle(isleKey));
  };

  let acc = 0;
  const simulate = (dt: number) => {
    acc += dt;
    let n = 0;
    while (acc >= STEP && n < 6) {
      acc -= STEP;
      n++;
      tick(readInput());
    }
    if (n === 6) acc = 0;
  };

  // ---- Camera and visuals -------------------------------------------------------------
  const turnUpToward = (target: V3, maxAng: number) => {
    const c = THREE.MathUtils.clamp(v3.dot(camUp, target), -1, 1);
    const ang = Math.acos(c);
    if (ang < 1e-4) return;
    let axis = v3.cross(camUp, target);
    if (v3.len(axis) < 1e-4) axis = v3.cross(heading, camUp); // a half turn: tumble forward
    axis = v3.norm(axis);
    const a = Math.min(ang, maxAng);
    camUp = v3.norm(rotateAbout(camUp, axis, a));
    heading = rotateAbout(heading, axis, a);
    heading = alongSurface(heading, camUp, lookDir());
  };

  const updateCamera = (dt: number) => {
    // Look.
    const kyaw = (keys.has("arrowleft") || keys.has("q") ? 1 : 0) - (keys.has("arrowright") || keys.has("e") ? 1 : 0);
    const kpitch = (keys.has("arrowup") ? 1 : 0) - (keys.has("arrowdown") ? 1 : 0);
    const yaw = yawVel + kyaw * 2.2 * dt;
    pitch = THREE.MathUtils.clamp(pitch + pitchVel + kpitch * 1.4 * dt, -1.25, 1.1);
    yawVel = 0;
    pitchVel = 0;
    if (yaw) heading = v3.norm(rotateAbout(heading, camUp, yaw));

    // Up follows yours, quickly on a wall, in a swoop on a flip.
    if (isle.mode !== "zero") turnUpToward(body.up, (isle.mode === "flip" ? 3.2 : 4.5) * dt);

    // Auto follow: when walking, ease the heading toward where you go.
    if (isle.mode !== "zero" && body.grounded && !drag && Math.abs(stick.x) < 0.05) {
      const vt = alongSurface(body.v, camUp, heading);
      const sp = v3.len(v3.sub(body.v, v3.scale(camUp, v3.dot(body.v, camUp))));
      const side = v3.dot(vt, v3.cross(heading, camUp));
      if (sp > 2 && v3.dot(vt, heading) > -0.2 && Math.abs(side) > 0.02) heading = v3.norm(rotateAbout(heading, camUp, -side * dt * 0.8));
    }

    const center = tv(body.p);
    const pivot = center.clone().addScaledVector(tv(camUp), 0.9);
    const dir = lookDir();
    // Keep the camera out of walls: march back from the pivot.
    const back: V3 = [-dir[0], -dir[1], -dir[2]];
    const hit = march(isle.field, arr(pivot), back, camDist);
    const d = hit === null ? camDist : Math.max(0.6, hit - 0.35);
    const want = pivot.clone().addScaledVector(tv(back), d);
    const off = tv(isle.at);
    camera.position.copy(want).add(off);
    camera.up.copy(tv(lookUp()));
    camera.lookAt(pivot.clone().add(off));
  };

  const visuals = (dt: number, t: number) => {
    // Your body: up eases toward gravity's up, facing toward where you move.
    const targetUp = isle.mode === "zero" ? lookUp() : body.up;
    const before = bodyUp;
    const c = THREE.MathUtils.clamp(v3.dot(bodyUp, targetUp), -1, 1);
    const ang = Math.acos(c);
    if (ang > 1e-4) {
      let axis = v3.cross(bodyUp, targetUp);
      if (v3.len(axis) < 1e-4) axis = v3.cross(facing, bodyUp);
      axis = v3.norm(axis);
      const a = Math.min(ang, (isle.mode === "flip" ? 7 : 10) * dt);
      bodyUp = v3.norm(rotateAbout(bodyUp, axis, a));
    }
    facing = alongSurface(transport(facing, before, bodyUp), bodyUp, heading);
    const vt = v3.sub(body.v, v3.scale(bodyUp, v3.dot(body.v, bodyUp)));
    const sp = v3.len(vt);
    if (isle.mode === "zero") {
      const want = sp > 1 ? alongSurface(body.v, bodyUp, heading) : alongSurface(lookDir(), bodyUp, heading);
      facing = v3.norm(v3.add(facing, v3.scale(v3.sub(want, facing), damp(3, dt))));
    } else if (sp > 0.6) {
      const want = v3.scale(vt, 1 / sp);
      facing = v3.norm(v3.add(facing, v3.scale(v3.sub(want, facing), damp(12, dt))));
    }
    facing = alongSurface(facing, bodyUp, heading);
    const up3 = tv(bodyUp), fw3 = tv(facing), rt3 = new THREE.Vector3().crossVectors(up3, fw3).normalize();
    holder.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(rt3, up3, fw3));
    holder.position.copy(tv(body.p)).addScaledVector(up3, -RADIUS);
    // A little zero-g tumble.
    if (isle.mode === "zero") inner.rotation.set(Math.sin(t * 0.7) * 0.25, 0, Math.sin(t * 0.5) * 0.2);
    else inner.rotation.set(0, 0, 0);
    if (rig) {
      rig.setLocomotion(isle.mode === "zero" ? 0 : body.grounded ? THREE.MathUtils.clamp(sp / 6.5, 0, 1) : 0.15);
      if (rig.mixer) rig.mixer.update(dt * (body.grounded && sp > 7 ? 1.4 : 1));
      else rig.update(dt);
    } else {
      standIn.position.y = 0.78 + (body.grounded ? Math.abs(Math.sin(t * 9)) * Math.min(1, sp / 6) * 0.08 : 0);
    }

    // The blob shadow, on whatever is under you.
    if (isle.mode !== "zero") {
      const down: V3 = [-body.up[0], -body.up[1], -body.up[2]];
      const h = march(isle.field, body.p, down, 14);
      if (h !== null) {
        blob.visible = true;
        const at = v3.add(body.p, v3.scale(down, h - 0.03));
        blob.position.set(at[0], at[1], at[2]);
        blob.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tv(body.up));
        const k = 1 - Math.min(1, (h - RADIUS) / 10);
        blob.scale.setScalar(0.6 + k * 0.6);
        (blob.material as THREE.MeshBasicMaterial).opacity = 0.32 * k;
      } else blob.visible = false;
    } else blob.visible = false;

    // Gems already found go dim and small.
    const view = world.isles[isleKey];
    const taken = takenSet();
    view.gems.forEach((g, i) => { g.visible = !taken.has(i); });
    for (const k of ISLE_ORDER) world.isles[k].update(t, dt);
    // Floatside's herd.
    if (isle.mode === "zero") {
      props.forEach((pr, i) => {
        const o = view.props[i].obj;
        o.position.set(pr.p[0], pr.p[1], pr.p[2]);
        o.rotation.x += pr.w[0] * dt;
        o.rotation.y += pr.w[1] * dt;
        o.rotation.z += pr.w[2] * dt;
      });
    }
    // The sky dome follows the camera.
    world.sky.position.copy(camera.position);
    const stars = world.isles.float.group.getObjectByName("stars");
    if (stars) stars.visible = isle.mode === "zero";
  };

  // ---- HUD -------------------------------------------------------------------------------
  let hudT = 0;
  const pushHud = () => {
    const camWorldUp = lookUp();
    opts.onHud?.({
      isle: isleKey,
      found: found[isleKey].length,
      of: isle.gems.length,
      total: ISLE_ORDER.reduce((s, k) => s + found[k].length, 0),
      totalOf: TOTAL_GEMS,
      grounded: body.grounded,
      sign: body.sign,
      canFlip: isle.mode === "flip" && (body.grounded || !body.airFlip),
      speed: Math.round(v3.len(body.v) * 3.6),
      topsy: (1 - camWorldUp[1]) / 2,
      toast,
      flash,
    });
  };

  // ---- The frame -----------------------------------------------------------------------------
  let last = performance.now();
  let raf = 0;
  let paused = false;
  let ready = false;
  let renderT = 0;
  let clock = 0;
  go(isleKey, true);
  say(`${isle.emoji} ${isle.name}: ${isle.line}`, "big", 5);

  const frame = (dt: number) => {
    clock += dt;
    simulate(dt);
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) toast = null; }
    flash = Math.max(0, flash - dt * 1.6);
    updateCamera(dt);
    visuals(dt, clock);
    renderer.render(scene, camera);
    hudT += dt;
    if (hudT > 0.1) { hudT = 0; pushHud(); }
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
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  };
  window.addEventListener("resize", onResize);
  const ro = new ResizeObserver(onResize);
  ro.observe(mount);

  // ---- Script hook ---------------------------------------------------------------------------
  const hook = {
    state: () => ({ isle: isleKey, p: [...body.p], v: [...body.v], up: [...body.up], camUp: [...camUp], heading: [...heading], grounded: body.grounded, sign: body.sign, found, dist: fieldDist(isle.field, ...body.p) }),
    go: (k: IsleKey) => go(k),
    /** Stand somewhere (isle coordinates) and let up settle at once. */
    place: (p: V3, hd?: V3) => {
      body.p = [...p] as V3;
      body.v = [0, 0, 0];
      for (let i = 0; i < 30; i++) tick(NO_INPUT);
      camUp = [...body.up] as V3;
      bodyUp = [...body.up] as V3;
      if (hd) heading = alongSurface(hd, camUp, heading);
      else heading = alongSurface(heading, camUp, [0, 0, -1]);
      facing = [...heading] as V3;
    },
    /** Step the body without drawing: `move` [x, y] for `s` seconds, heading carried along. */
    sim: (inp: Partial<Input>, s: number) => {
      for (let i = 0; i < s * 60; i++) {
        const before = body.up;
        tick({ ...NO_INPUT, camFwd: isle.mode === "zero" ? lookDir() : heading, camUp: isle.mode === "zero" ? lookUp() : camUp, ...inp });
        if (isle.mode !== "zero") {
          heading = alongSurface(transport(heading, before, body.up, v3.cross(heading, before)), body.up, heading);
          camUp = [...body.up] as V3;
        }
        inp = { ...inp, jump: false, flip: false };
      }
      bodyUp = [...body.up] as V3;
      facing = [...heading] as V3;
      return hook.state();
    },
    look: (yaw: number, p: number) => { heading = v3.norm(rotateAbout(heading, camUp, yaw)); pitch = p; },
    flip: () => { flipQueued = true; },
    jump: () => { jumpQueued = true; },
    resetGems: () => { found = { stick: [], flip: [], float: [] }; writeFound(found); },
    /** Draw one frame now (the loop may be starved under SwiftShader) and return a JPEG. */
    snapshot: (quality = 0.88) => {
      updateCamera(0);
      visuals(1 / 60, clock);
      renderer.render(scene, camera);
      return canvas.toDataURL("image/jpeg", quality);
    },
    pause: (p: boolean) => { paused = p; },
  };
  (window as unknown as { __gravity?: unknown }).__gravity = hook;

  return {
    go: (k) => go(k),
    setStick: (x, y) => { stick = { x, y }; },
    look,
    hold: (b, down) => {
      held[b] = down;
      if (down) audio.resume();
      if (b === "jump" && down) jumpQueued = true;
      if (b === "flip" && down) flipQueued = true;
    },
    setMuted: (m) => audio.setMuted(m),
    setPaused: (p) => { paused = p; if (!p) last = performance.now(); },
    resetGems: hook.resetGems,
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("blur", blur);
      window.removeEventListener("resize", onResize);
      ro.disconnect();
      canvas.removeEventListener("pointerdown", pd);
      canvas.removeEventListener("pointermove", pm);
      canvas.removeEventListener("pointerup", pu);
      canvas.removeEventListener("pointercancel", pu);
      canvas.removeEventListener("wheel", wheel);
      audio.dispose();
      rig?.dispose();
      standIn.geometry.dispose();
      (standIn.material as THREE.Material).dispose();
      blob.geometry.dispose();
      (blob.material as THREE.Material).dispose();
      world.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      delete (window as unknown as { __gravity?: unknown }).__gravity;
    },
  };
}
