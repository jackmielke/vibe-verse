/**
 * Building blocks for the clip library's plans (see README.md beside this).
 *
 * A plan is what `scripts/world-film.mjs` films: a route, a setup run in real
 * time, then a take on the frozen clock where `input(t, i)` runs once per
 * frame (i < 0 is the preroll). `city()` is the Vibe City flavour: boot,
 * pick a sky, warp, run `before`, optionally simulate a while without
 * drawing, then hand the camera a path (a JS function body of `t`, seconds
 * since the take began, run in the page) or leave the game's own camera on
 * (`own: true`).
 */
export const FPS = Number(process.env.FILM_FPS ?? 24);
export const W = Number(process.env.FILM_W ?? 1280);
export const H = Number(process.env.FILM_H ?? 720);
export const PRE = 12;

export const DEFAULTS = {
  viewport: [W, H],
  width: W,
  outWidth: W,
  fps: FPS,
  seconds: 4,
  warmup: 12000,
  preroll: 24,
  sub: 1,
  crf: 20,
};

export function city({
  route = "/city?fresh=1",
  sky = "day",
  seconds = 4,
  path,
  before,
  input,
  warp,
  storage,
  sim = 0,
  warmup = 25000,
  own = false,
  settle = 3000,
}) {
  return {
    route,
    storage,
    warmup,
    fps: FPS,
    viewport: [W, H],
    width: W,
    outWidth: W,
    crf: 20,
    preroll: PRE,
    seconds,
    async setup(t) {
      await t.page.waitForFunction(() => typeof window.__cityShot === "function", null, { timeout: 300000, polling: 1000 });
      await t.eval(() => { window.__gta = {}; window.__clip = window.__gta; });
      if (sky) await t.eval((s) => window.__citySky?.(s), sky);
      if (warp) {
        await t.eval((p) => window.__cityWarp?.(p[0], p[1], p[2]), warp);
        await t.wait(settle);
      }
      if (before) await before(t);
      if (sim) await simulate(t, sim);
      if (!own && path) {
        await t.eval((src) => {
          const f = new Function("t", src);
          let t0 = null;
          window.__shotReset = () => { t0 = null; };
          window.__cityShot((now) => {
            if (t0 === null) t0 = now;
            return { player: false, ...f(now - t0) };
          });
        }, path);
      }
    },
    async input(t, i) {
      if (i === -PRE) await t.eval(() => window.__shotReset?.());
      if (input) await input(t, i);
    },
  };
}

/** Let the city run `ms` of real time without drawing (fast in software GL). */
export async function simulate(t, ms) {
  await t.eval(() => window.__cityCrash?.render(false));
  await t.wait(ms);
  await t.eval(() => window.__cityCrash?.render(true));
}

/** A key event straight to window (some handlers ignore page.keyboard focus). */
export const key = (code, down = true) => (t) =>
  t.eval(([code, down]) => window.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { code, key: code.replace("Key", "").toLowerCase(), bubbles: true })), [code, down]);
export const tap = async (t, code) => { await key(code, true)(t); await key(code, false)(t); };

/* ---------- camera paths (JS bodies of t, seconds since the take began) ---------- */
const S = "const s = t;";

/** Slow orbit round a fixed point. */
export const orbit = (cx, cy, cz, r, h, a0 = 0, speed = 0.08, lookY = cy, fov = 50) =>
  `${S} const a = ${a0} + s * ${speed};
   return { eye: [${cx} + Math.sin(a) * ${r}, ${cy} + ${h}, ${cz} + Math.cos(a) * ${r}], look: [${cx}, ${lookY}, ${cz}], fov: ${fov}, fog: 1 };`;

/** Orbit round wherever the player is (follows them), player drawn. */
export const orbitPlayer = (r = 6, h = 2.2, a0 = 0, speed = 0.12, lookUp = 1.1, fov = 50) =>
  `${S} const p = (window.__cityPos().kart || window.__cityPos().p); const a = ${a0} + s * ${speed};
   return { player: true, eye: [p[0] + Math.sin(a) * ${r}, p[1] + ${h}, p[2] + Math.cos(a) * ${r}], look: [p[0], p[1] + ${lookUp}, p[2]], fov: ${fov}, fog: 1 };`;

/** Straight dolly from one point to another, looking at a target that may move too. */
export const dolly = (from, to, lookFrom, lookTo, secs = 4, fov = 50) =>
  `${S} const k = Math.min(1, s / ${secs}), e = k * k * (3 - 2 * k);
   const L = (a, b) => a + (b - a) * e;
   return { eye: [L(${from[0]}, ${to[0]}), L(${from[1]}, ${to[1]}), L(${from[2]}, ${to[2]})],
            look: [L(${lookFrom[0]}, ${lookTo[0]}), L(${lookFrom[1]}, ${lookTo[1]}), L(${lookFrom[2]}, ${lookTo[2]})], fov: ${fov}, fog: 1 };`;

/** Follow any moving point given as a JS expression returning [x, y, z] (and optional yaw as p[3]). */
export const chase = (expr, { back = 8, up = 3, side = 3, ahead = 4, fov = 56, player = true } = {}) =>
  `${S} const p = (${expr}) || [0, 0, 0]; const yaw = p[3] ?? 0; const fx = Math.sin(yaw), fz = Math.cos(yaw);
   return { player: ${player}, eye: [p[0] - fx * ${back} + fz * ${side}, p[1] + ${up}, p[2] - fz * ${back} - fx * ${side}],
            look: [p[0] + fx * ${ahead}, p[1] + 0.8, p[2] + fz * ${ahead}], fov: ${fov}, fog: 1 };`;

/** Orbit round any moving point expression. */
export const orbitExpr = (expr, r = 8, h = 3, a0 = 0, speed = 0.12, lookUp = 1, fov = 52) =>
  `${S} const p = (${expr}) || [0, 0, 0]; const a = ${a0} + s * ${speed};
   return { player: true, eye: [p[0] + Math.sin(a) * ${r}, p[1] + ${h}, p[2] + Math.cos(a) * ${r}], look: [p[0], p[1] + ${lookUp}, p[2]], fov: ${fov}, fog: 1 };`;

/**
 * A plain world (not /city): open a route, run `setup`, hold keys / drag.
 * `ready` is a JS expression polled until truthy (a hook appearing).
 */
export function world({ route, ready, setup, input, seconds = 4, warmup = 12000, preroll = 24, sub = 1, storage, crop }) {
  return {
    route, storage, warmup, preroll, sub, seconds, crop,
    fps: FPS, viewport: [W, H], width: W, outWidth: W, crf: 20,
    async setup(t) {
      if (ready) await t.page.waitForFunction(ready, null, { timeout: 240000, polling: 1000 });
      if (setup) await setup(t);
    },
    input,
  };
}

/**
 * A still view made to move: eases the eye `push` of the way toward the look
 * point and slides it `slide` metres sideways over the take. The scripts in
 * scripts/city-*.mjs are full of good (eye, look) pairs; this films them.
 */
export const drift = (eye, look, fov = 55, { push = 0.12, slide = 2, rise = 0, secs = 4, player = true } = {}) => {
  const [ex, ey, ez] = eye, [lx, ly, lz] = look;
  const dx = lx - ex, dz = lz - ez, n = Math.hypot(dx, dz) || 1;
  const sx = -dz / n, sz = dx / n; // sideways
  return `${S} const k = Math.min(1, s / ${secs}), e = k * (2 - k) * 0.5 + k * 0.5;
   return { player: ${player}, eye: [${ex} + ${dx * push} * e + ${sx * slide} * e, ${ey} + ${(ly - ey) * push * 0.5 + rise} * e, ${ez} + ${dz * push} * e + ${sz * slide} * e],
            look: [${lx} + ${sx * slide * 0.3} * e, ${ly}, ${lz} + ${sz * slide * 0.3} * e], fov: ${fov}, fog: 1 };`;
};

/** `city()` around one drifting view, with an optional `before` (spawn, act...). */
export const view = (eye, look, fov = 55, o = {}) =>
  city({ sky: o.sky ?? "day", route: o.route, warp: o.warp ?? [eye[0], Math.max(1, eye[1] - 2), eye[2]], before: o.before, input: o.input, seconds: o.seconds ?? 4, sim: o.sim ?? 0, settle: o.settle,
    path: drift(eye, look, fov, { push: o.push ?? 0.12, slide: o.slide ?? 2, rise: o.rise ?? 0, secs: o.seconds ?? 4, player: o.player ?? false }) });
