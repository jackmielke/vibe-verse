/**
 * Glitch Guard: the thing that keeps Vibe City smooth when you look at a lot.
 *
 * Measured on the day it was written (`node scripts/city-census.mjs`), one
 * frame of the plaza cost 4,100 draw calls, 4 million triangles, 31 live point
 * lights and 3,000 shadow casters, and swinging the camera round compiled a
 * dozen new shaders on the spot. Every one of those is a different kind of
 * stutter, so the guard has a lever for each:
 *
 * - **Tiny far things are not drawn.** A mesh whose bounding sphere covers
 *   less than a pixel or two on screen costs a whole draw call and contributes
 *   nothing a player can see. `Frustum.prototype.intersectsObject` is wrapped
 *   while the city renders (and only then), so this rides three's own frustum
 *   test, applies to the shadow pass for free, and never touches anybody's
 *   `visible` flag. Raycasts do not use the frustum, so a culled crate can
 *   still be shot. A little hysteresis keeps an object on the threshold from
 *   blinking, which would be a glitch of its own.
 * - **Only the nearest point lights are live.** Three shades every lit pixel
 *   against every point light in the scene, wherever it is. The guard keeps a
 *   fixed number on (layer 0) and parks the rest on no layer. Fixed matters:
 *   the light COUNT is part of every shader's key, so a count that changes is
 *   a recompile of all 160 programs, which is the worst hitch there is.
 *   Auto mode therefore never changes the budget; only a player's own choice
 *   does, once.
 * - **The sun's shadow is redrawn on a cadence**, every frame at the top tier
 *   down to every sixth at the bottom. The sun does not move; only cars and
 *   people do, and at 60 fps a shadow one frame behind is invisible.
 * - **Resolution follows the frame rate.** Fill rate is what a phone runs out
 *   of first, and the pixel ratio is the one lever that costs nothing to pull.
 * - **Shaders are compiled before they are needed**, once the world has loaded,
 *   instead of the first time the camera happens to swing past a material.
 *
 * Auto mode watches real frame times and steps down when the frame rate sags
 * or hitches pile up, and back up after a long smooth stretch, remembering
 * which tiers failed so it does not flap. A player can pin any tier instead.
 */
import * as THREE from "three";

export type GuardMode = "auto" | "high" | "balanced" | "low" | "lowest";

export interface Tier {
  key: Exclude<GuardMode, "auto">;
  label: string;
  emoji: string;
  /** Upper bound on the pixel ratio (still never above the device's own). */
  dpr: number;
  /** Meshes smaller than this many pixels (radius) on screen are not drawn. */
  cullPx: number;
  /**
   * The same, for casting into the sun's shadow. A shadow is softer and less
   * looked-at than the thing casting it, so the bar is higher.
   */
  shadowCullPx: number;
  /** Point lights live at once. */
  lights: number;
  /** Redraw the sun's shadow map every Nth frame. */
  shadowEvery: number;
  shadowRes: number;
}

export const TIERS: Tier[] = [
  /*
   * Nov 29, Jack: "the character is way more glitchy now... less reso". Two
   * levers were too eager. A shadow redrawn every 2nd or 3rd frame lags the
   * body casting it, so anything moving up and down (a jump, the jetpack)
   * stutters against its own shadow; and Balanced already dropped a retina
   * screen to 1.5x. Now every tier but the last redraws the shadow every
   * frame, and resolution only starts to fall at Low.
   */
  { key: "high", label: "High", emoji: "💎", dpr: 2, cullPx: 0.6, shadowCullPx: 2, lights: 12, shadowEvery: 1, shadowRes: 2048 },
  { key: "balanced", label: "Balanced", emoji: "⚖️", dpr: 2, cullPx: 1.2, shadowCullPx: 3.5, lights: 8, shadowEvery: 1, shadowRes: 2048 },
  { key: "low", label: "Low", emoji: "🪶", dpr: 1.5, cullPx: 2.2, shadowCullPx: 5, lights: 5, shadowEvery: 1, shadowRes: 1024 },
  { key: "lowest", label: "Lowest", emoji: "🐢", dpr: 1, cullPx: 3.5, shadowCullPx: 7, lights: 3, shadowEvery: 2, shadowRes: 1024 },
];

export const GUARD_MODES: Array<{ mode: GuardMode; label: string; emoji: string; hint: string }> = [
  { mode: "auto", label: "Auto", emoji: "🛡️", hint: "Watches your frame rate and adjusts" },
  ...TIERS.map((t) => ({
    mode: t.key,
    label: t.label,
    emoji: t.emoji,
    hint:
      t.key === "high"
        ? "Sharpest, every light, needs a strong GPU"
        : t.key === "balanced"
          ? "Most laptops and new phones"
          : t.key === "low"
            ? "Older phones, busy scenes"
            : "Smoothest, softest picture",
  })),
];

const STORE = "city.quality";

export function loadGuardMode(): GuardMode {
  try {
    const q = new URLSearchParams(window.location.search).get("quality");
    if (q && GUARD_MODES.some((m) => m.mode === q)) return q as GuardMode;
    const v = localStorage.getItem(STORE);
    if (v && GUARD_MODES.some((m) => m.mode === v)) return v as GuardMode;
  } catch {
    /* private window */
  }
  return "auto";
}

export function saveGuardMode(mode: GuardMode) {
  try {
    localStorage.setItem(STORE, mode);
  } catch {
    /* private window */
  }
}

/* -------------------------------------------------------------------------- */
/* Pure decisions, so they can be tested without a GPU.                       */
/* -------------------------------------------------------------------------- */

export interface FrameWindow {
  /** Mean frame time over the window, ms. */
  mean: number;
  /** Frames over 150 ms (a visible freeze) in the window. */
  hitches: number;
  /** Seconds of samples in the window. */
  span: number;
}

export function summarize(samples: number[]): FrameWindow {
  if (!samples.length) return { mean: 0, hitches: 0, span: 0 };
  let sum = 0;
  let hitches = 0;
  for (const s of samples) {
    sum += s;
    if (s > 150) hitches++;
  }
  return { mean: sum / samples.length, hitches, span: sum / 1000 };
}

/**
 * Which way to step, given the last couple of seconds. -1 is down (cheaper),
 * +1 up, 0 stay. A sagging average or a run of freezes steps down; only a long
 * clean stretch near the refresh rate steps up.
 */
export function decide(w: FrameWindow, smoothFor: number): -1 | 0 | 1 {
  if (w.span < 2) return 0;
  // Under 35 fps for the whole window, or a freeze every half second. A
  // single GLB arriving or a shader compiling is not a reason to blur the
  // whole city, which is what the first version did.
  if (w.mean > 1000 / 35 || w.hitches >= 5) return -1;
  if (w.mean < 1000 / 50 && w.hitches === 0 && smoothFor >= 6) return 1;
  return 0;
}

/** Is a sphere of radius r at squared distance d2 big enough to draw? */
export function bigEnough(r: number, d2: number, k: number, px: number): boolean {
  // projected radius in px = r * k / d  ->  compare squares, no sqrt.
  return r * r * k * k >= px * px * d2;
}

/**
 * Up high the whole district is in view at once, and that is where Jack's
 * laptop froze (Dec 4: "it only tends to glitch whenever I'm looking at all
 * this stuff"). Measured at 80 m over the plaza: 3,870 draw calls and 4.6
 * million triangles a frame, against about 2,200 calls on the ground.
 *
 * - `cull` multiplies the size bar. From 80 m a prop two pixels across is a
 *   speck nobody can pick out, so the bar rises with the camera's height, up
 *   to 2.5x at 120 m.
 * - `shadowEvery`: once the player is well clear of the ground, their own
 *   shadow is twenty metres below them, so a sun shadow redrawn every third
 *   frame cannot stutter against the body (the Nov 29 problem). On the ground
 *   or a rooftop the tier's cadence stands.
 */
export function altitudeRelief(cameraY: number, airborne: number): { cull: number; shadowCull: number; shadowEvery: number } {
  const lift = Math.min(1.5, Math.max(0, (cameraY - 30) / 60));
  const high = airborne > 20;
  return { cull: 1 + lift, shadowCull: (1 + lift) * (high ? 1.5 : 1), shadowEvery: high ? 3 : 1 };
}

/* -------------------------------------------------------------------------- */

type Cullable = THREE.Object3D & {
  geometry?: THREE.BufferGeometry;
  boundingSphere?: THREE.Sphere | null;
  computeBoundingSphere?: () => void;
  __ggOut?: boolean;
};

export interface GlitchGuard {
  readonly mode: GuardMode;
  readonly tier: Tier;
  setMode(mode: GuardMode): void;
  /** Call once per frame with the real frame time in ms. */
  sample(ms: number): void;
  /** Wrap the city's render: begin before `renderer.render`, end after. */
  begin(camera: THREE.PerspectiveCamera, viewHeight: number): void;
  end(): void;
  /** Caps the pixel ratio from outside (the phone flyover backdrop draws at 1x). */
  setDprCap(cap: number): void;
  /**
   * How far the player is above whatever is under them, metres. High up, the
   * cull and the shadow relax (see `altitudeRelief`).
   */
  setAltitude(metres: number): void;
  /** Pause the auto stepping (VR, a cabinet open, the tab hidden). */
  setPaused(p: boolean): void;
  /**
   * Compile every material now rather than on first sight. Resolves once the
   * GPU says every program is linked (or after 20 s), which is what the
   * loading screen waits on (src/city/warmReveal.ts).
   */
  warm(): Promise<void>;
  /**
   * The GPU gave up (the WebGL context was lost, usually a phone out of
   * memory). Drop straight to the bottom tier, and to its light budget, since
   * every shader is being rebuilt anyway.
   */
  panic(): void;
  onChange(fn: (tier: Tier, why: "auto" | "manual") => void): () => void;
  stats(): {
    mode: GuardMode;
    tier: string;
    fps: number;
    hitches: number;
    culled: number;
    lightsLive: number;
    lightsTotal: number;
    dpr: number;
    steps: number;
  };
  dispose(): void;
}

export function createGlitchGuard(opts: {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  sun: THREE.DirectionalLight;
  /** Start auto mode here; phones start a tier down. */
  autoStart?: Tier["key"];
  mode?: GuardMode;
}): GlitchGuard {
  const { renderer, scene, sun } = opts;
  let mode: GuardMode = opts.mode ?? "auto";
  const tierIndex = (k: Tier["key"]) => TIERS.findIndex((t) => t.key === k);
  let ti = mode === "auto" ? tierIndex(opts.autoStart ?? "high") : tierIndex(mode);
  /**
   * The light budget is decided once, from the starting tier, and changed only
   * when a player picks a tier. See the header: a change is a full recompile.
   */
  // Auto mode cannot lower it later without a recompile, so it starts from the
  // tier below where it starts: a little conservative, once, instead of a
  // freeze mid-game.
  let lightBudget = mode === "auto" ? TIERS[Math.min(ti + 1, TIERS.length - 1)].lights : TIERS[ti].lights;
  let dprCap = Infinity;
  /*
   * Under a test browser the frame rate is SwiftShader's, a frame or two a
   * second, and every capture script in the repo would come out at the bottom
   * tier. Scripts that want to watch it step pass `?guardauto`.
   */
  const autoSteps = !navigator.webdriver || new URLSearchParams(window.location.search).has("guardauto");
  let paused = false;
  const listeners = new Set<(tier: Tier, why: "auto" | "manual") => void>();

  // ---- frame monitor ------------------------------------------------------
  const samples: number[] = [];
  let sampleSum = 0;
  let sinceChange = 0;
  let smoothFor = 0;
  let steps = 0;
  /** When each tier last failed (ms), and how long to stay away from it. */
  const failedAt = TIERS.map(() => -Infinity);
  const failHold = TIERS.map(() => 30000);
  let lastFps = 60;
  let lastHitches = 0;

  // ---- render-time state --------------------------------------------------
  const camPos = new THREE.Vector3();
  let k = 600;
  let cullOn = false;
  let shadowPass = false;
  let culledThisFrame = 0;
  let culledLast = 0;
  let frame = 0;
  let airborne = 0;
  let relief = altitudeRelief(0, 0);

  const applyDpr = () => {
    if (renderer.xr.isPresenting) return;
    const want = Math.min(window.devicePixelRatio || 1, TIERS[ti].dpr, dprCap);
    if (Math.abs(renderer.getPixelRatio() - want) > 0.01) renderer.setPixelRatio(want);
  };

  const applyShadowRes = () => {
    const res = TIERS[ti].shadowRes;
    if (sun.shadow.mapSize.x === res) return;
    sun.shadow.mapSize.set(res, res);
    // The map is reallocated at the new size on the next shadow pass.
    sun.shadow.map?.dispose();
    (sun.shadow as unknown as { map: THREE.WebGLRenderTarget | null }).map = null;
    renderer.shadowMap.needsUpdate = true;
  };

  const apply = (why: "auto" | "manual") => {
    applyDpr();
    applyShadowRes();
    sinceChange = 0;
    smoothFor = 0;
    samples.length = 0;
    sampleSum = 0;
    listeners.forEach((fn) => fn(TIERS[ti], why));
  };

  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  applyDpr();
  applyShadowRes();

  // ---- the size cull -------------------------------------------------------
  const proto = THREE.Frustum.prototype;
  const original = proto.intersectsObject;
  const sphere = new THREE.Sphere();
  proto.intersectsObject = function (this: THREE.Frustum, object: THREE.Object3D) {
    if (!cullOn) return original.call(this, object);
    const o = object as Cullable;
    if (o.boundingSphere !== undefined) {
      if (o.boundingSphere === null) o.computeBoundingSphere?.();
      sphere.copy(o.boundingSphere!).applyMatrix4(o.matrixWorld);
    } else {
      const g = o.geometry!;
      if (g.boundingSphere === null) g.computeBoundingSphere();
      sphere.copy(g.boundingSphere!).applyMatrix4(o.matrixWorld);
    }
    if (!this.intersectsSphere(sphere)) return false;
    // Only plain meshes. Points and lines often carry bounds that were computed
    // once at the origin and never again, and an instanced mesh is one draw
    // call for a whole fleet, so neither is worth the risk.
    if (!(o as THREE.Mesh).isMesh || (o as THREE.InstancedMesh).isInstancedMesh || o.userData.alwaysDraw) return true;
    const d2 = sphere.center.distanceToSquared(camPos);
    if (shadowPass) {
      // No hysteresis needed here: a shadow that pops is far softer than a mesh.
      const keep = bigEnough(sphere.radius, d2, k, TIERS[ti].shadowCullPx * relief.shadowCull);
      if (!keep) culledThisFrame++;
      return keep;
    }
    // Hysteresis: once out, it has to grow a quarter bigger to come back.
    const px = TIERS[ti].cullPx * relief.cull * (o.__ggOut ? 1.25 : 1);
    const keep = bigEnough(sphere.radius, d2, k, px);
    o.__ggOut = !keep;
    if (!keep) culledThisFrame++;
    return keep;
  };

  // Know when three is drawing the shadow map rather than the view.
  const shadowMap = renderer.shadowMap as unknown as { render: (...a: unknown[]) => void };
  const shadowRender = shadowMap.render;
  shadowMap.render = function (...a: unknown[]) {
    shadowPass = true;
    try {
      shadowRender.apply(this, a);
    } finally {
      shadowPass = false;
    }
  };

  // ---- the light budget ----------------------------------------------------
  let lights: THREE.Light[] = [];
  let lightsLive = 0;
  let lightClock = 0;
  let lightListClock = 0;
  const shown = (o: THREE.Object3D) => {
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
    return true;
  };
  const refreshLightList = () => {
    lights = [];
    scene.traverse((o) => {
      const l = o as THREE.PointLight & THREE.SpotLight;
      if (l.isPointLight || l.isSpotLight) lights.push(l);
    });
  };
  const lp = new THREE.Vector3();
  // A light that swaps in or out of the budget fades instead of popping (Kai,
  // Dec 20: "the lighting is really glitchy" walking through the park). The
  // count of live lights must never change, or every shader recompiles, so a
  // swap is a pair: the leaving light dims to nothing, and in the same frame it
  // goes dark the joining one comes on at nothing and brightens.
  const FADE = 0.35;
  interface LightFade { base: number; f: number; wrote: number; leaving: boolean }
  const fades = new Map<THREE.Light, LightFade>();
  let joining: THREE.Light[] = [];
  const baseOf = (l: THREE.Light) => fades.get(l)?.base ?? l.intensity;
  const settleFade = (l: THREE.Light) => {
    const st = fades.get(l);
    if (!st) return;
    l.intensity = st.base;
    fades.delete(l);
  };
  const budgetLights = (hard = false) => {
    const ranked: Array<[THREE.Light, number]> = [];
    for (const l of lights) {
      if (!shown(l)) continue;
      l.getWorldPosition(lp);
      const range = (l as THREE.PointLight).distance || 60;
      // How far the camera is outside the light's reach. Zero-intensity lights
      // (a jetpack at rest, a flash between bangs) are pure cost and go last.
      let score = Math.max(0, lp.distanceTo(camPos) - range);
      if (baseOf(l) <= 0) score += 1e6;
      // Keep what is already on unless something is clearly closer.
      if (l.layers.isEnabled(0)) score -= 12;
      ranked.push([l, score]);
    }
    ranked.sort((a, b) => a[1] - b[1]);
    const want = new Set(ranked.slice(0, lightBudget).map(([l]) => l));
    if (hard) {
      joining = [];
      lightsLive = 0;
      for (const l of lights) {
        settleFade(l);
        if (want.has(l)) {
          l.layers.enable(0);
          lightsLive++;
        } else l.layers.disable(0);
      }
      return;
    }
    // Live now, worst first, and wanted but dark, best first.
    const live = ranked.filter(([l]) => l.layers.isEnabled(0)).map(([l]) => l);
    for (const l of lights) if (l.layers.isEnabled(0) && !shown(l)) live.push(l);
    const leavers = live.filter((l) => !want.has(l)).reverse();
    let joiners = ranked.filter(([l]) => want.has(l) && !l.layers.isEnabled(0)).map(([l]) => l);
    // A changed budget (or the first pass) changes the count anyway: do it now.
    let count = live.length;
    while (count < lightBudget && joiners.length) {
      joiners.shift()!.layers.enable(0);
      count++;
    }
    while (count > lightBudget && leavers.length) {
      const l = leavers.shift()!;
      settleFade(l);
      l.layers.disable(0);
      count--;
    }
    for (const l of live) {
      const st = fades.get(l);
      if (st && st.leaving && want.has(l)) st.leaving = false;
    }
    // Pair each joiner with a leaver; a leaver nobody replaces stays on.
    const pairs = Math.min(leavers.length, joiners.length);
    for (let i = 0; i < pairs; i++) {
      const l = leavers[i];
      const st = fades.get(l) ?? { base: l.intensity, f: 1, wrote: l.intensity, leaving: true };
      st.leaving = true;
      fades.set(l, st);
    }
    joiners = joiners.slice(0, pairs);
    joining = joiners;
    lightsLive = count;
  };
  let fadeAt = performance.now();
  const tickFades = () => {
    const now = performance.now();
    const dt = Math.min(0.25, (now - fadeAt) / 1000);
    fadeAt = now;
    if (!fades.size) return;
    for (const [l, st] of [...fades]) {
      // Somebody else set the light (a flicker, a flash): that is the new full.
      if (Math.abs(l.intensity - st.wrote) > 1e-4) st.base = l.intensity;
      if (st.leaving) {
        st.f -= dt / FADE;
        if (st.f <= 0) {
          settleFade(l);
          l.layers.disable(0);
          while (joining.length) {
            const j = joining.shift()!;
            if (j.layers.isEnabled(0) || !shown(j)) continue;
            fades.set(j, { base: j.intensity, f: 0, wrote: 0, leaving: false });
            j.intensity = 0;
            j.layers.enable(0);
            break;
          }
          continue;
        }
      } else st.f = Math.min(1, st.f + dt / FADE);
      const v = st.base * st.f;
      l.intensity = v;
      st.wrote = v;
      if (!st.leaving && st.f >= 1) fades.delete(l);
    }
  };

  // ---- shader warm-up ------------------------------------------------------
  const bornAt = performance.now();
  let warmedAt = -Infinity;
  let warming: Promise<void> | null = null;
  let disposed = false;
  const warm = (): Promise<void> => {
    if (disposed) return Promise.resolve();
    if (warming) return warming;
    let finish!: () => void;
    warming = new Promise<void>((r) => (finish = r));
    const pending = warming;
    warmedAt = performance.now();
    // Same light set the next frame will use, or the warm-up compiles the
    // wrong variant of every shader.
    refreshLightList();
    budgetLights(true);
    const done = () => {
      warming = null;
      warmedAt = performance.now();
      finish();
    };
    try {
      /* three's own compileAsync polls `currentProgram.isReady()` for every
         material it compiled, and throws from a timer (so nothing can catch
         it, and `warming` stays true for good) if one of them was disposed in
         between: a spark sprite from a crash, say. So this is the same poll
         with that case counted as ready. */
      const mats = renderer.compile(scene, opts.camera) as unknown as Set<THREE.Material> | undefined;
      const props = (renderer as unknown as { properties?: { get(m: THREE.Material): { currentProgram?: { isReady(): boolean } } } }).properties;
      if (!mats || typeof mats.forEach !== "function" || !props) done();
      else {
        const started = performance.now();
        const check = () => {
          if (disposed) return done();
          mats.forEach((m) => {
            const prog = props.get(m)?.currentProgram;
            if (!prog || prog.isReady()) mats.delete(m);
          });
          if (mats.size === 0 || performance.now() - started > 20000) done();
          else setTimeout(check, 16);
        };
        setTimeout(check, 16);
      }
    } catch (err) {
      console.warn("[GlitchGuard] warm-up failed", err);
      done();
    }
    return pending;
  };

  const step = (dir: -1 | 1) => {
    const next = ti - dir; // TIERS run from best (0) to cheapest
    if (next < 0 || next >= TIERS.length) return false;
    if (dir === -1) {
      const now = performance.now();
      // Failing again soon after coming back doubles the time we stay away.
      failHold[ti] = now - failedAt[ti] < failHold[ti] * 2 ? Math.min(failHold[ti] * 2, 240000) : 30000;
      failedAt[ti] = now;
    } else if (performance.now() - failedAt[next] < failHold[next]) return false;
    ti = next;
    steps++;
    apply("auto");
    return true;
  };

  return {
    get mode() {
      return mode;
    },
    get tier() {
      return TIERS[ti];
    },
    setMode(m) {
      mode = m;
      if (m !== "auto") {
        ti = tierIndex(m);
        if (lightBudget !== TIERS[ti].lights) lightBudget = TIERS[ti].lights;
      }
      apply("manual");
      budgetLights(true);
      void warm();
    },
    sample(ms) {
      if (paused || document.hidden || ms <= 0) return;
      // A frame that long is one freeze, however long; capping keeps a single
      // return from a background tab from reading as seconds of lag.
      ms = Math.min(ms, 1500);
      samples.push(ms);
      sampleSum += ms;
      while (sampleSum > 2500 && samples.length > 1) sampleSum -= samples.shift()!;
      sinceChange += ms / 1000;
      const w = summarize(samples);
      lastFps = w.mean ? 1000 / w.mean : 60;
      lastHitches = w.hitches;
      if (w.mean < 1000 / 50 && w.hitches === 0) smoothFor += ms / 1000;
      else smoothFor = 0;
      // Let a change settle before judging it.
      // Loading (models, textures, the shader warm-up) is all hitches and says
      // nothing about how the device copes, so the first 20 s are not judged,
      // nor the 3 s after any warm-up.
      if (mode !== "auto" || sinceChange < 5 || !autoSteps) return;
      if (performance.now() - bornAt < 20000 || performance.now() - warmedAt < 3000) return;
      const d = decide(w, smoothFor);
      if (d !== 0) step(d);
    },
    begin(camera, viewHeight) {
      frame++;
      camPos.copy(camera.position);
      camera.getWorldPosition(camPos);
      k = viewHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
      relief = altitudeRelief(camPos.y, airborne);
      culledThisFrame = 0;
      cullOn = true;
      lightListClock -= 1;
      if (lightListClock <= 0) {
        refreshLightList();
        lightListClock = 120;
      }
      if (++lightClock >= 8) {
        lightClock = 0;
        budgetLights();
      }
      tickFades();
      const every = Math.max(TIERS[ti].shadowEvery, relief.shadowEvery);
      renderer.shadowMap.needsUpdate = renderer.shadowMap.needsUpdate || frame % every === 0;
    },
    end() {
      cullOn = false;
      culledLast = culledThisFrame;
    },
    setAltitude(metres) {
      airborne = Number.isFinite(metres) ? metres : 0;
    },
    setDprCap(cap) {
      if (cap === dprCap) return;
      dprCap = cap;
      applyDpr();
    },
    setPaused(p) {
      paused = p;
      if (p) {
        samples.length = 0;
        sampleSum = 0;
        smoothFor = 0;
      }
    },
    warm,
    panic() {
      ti = TIERS.length - 1;
      lightBudget = TIERS[ti].lights;
      failedAt.fill(performance.now());
      failHold.fill(240000);
      steps++;
      apply("auto");
    },
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    stats() {
      return {
        mode,
        tier: TIERS[ti].key,
        fps: Math.round(lastFps),
        hitches: lastHitches,
        culled: culledLast,
        lightsLive,
        lightsTotal: lights.length,
        dpr: +renderer.getPixelRatio().toFixed(2),
        steps,
      };
    },
    dispose() {
      disposed = true;
      proto.intersectsObject = original;
      shadowMap.render = shadowRender;
      for (const l of lights) {
        settleFade(l);
        l.layers.enable(0);
      }
      renderer.shadowMap.autoUpdate = true;
      listeners.clear();
    },
  };
}
