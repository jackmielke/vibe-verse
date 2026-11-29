/**
 * The trailer's shot list: cinematic takes of the whole Vibe Verse, for the
 * hype reels rather than the cards.
 *
 *   FILM_PLANS=scripts/film/trailer.mjs node scripts/world-film.mjs <key...> --hd --out /tmp/trailer
 *
 * Same recorder and frozen clock as `plans.mjs`. Vibe City takes drive the
 * camera through the DEV-only `__cityShot(t => ({ eye, look, fov }))`, a path
 * that is a pure function of the page clock, so a move is the same move
 * however slowly SwiftShader draws it. Everything else reuses the card plans
 * with longer takes.
 */
import { PLANS as CARDS, DEFAULTS } from "./plans.mjs";

export { DEFAULTS };

/** A Vibe City take: boot, pick the sky, then hand the camera a path. */
function city({ route = "/city?fresh=1", sky = "sunset", seconds = 5, path, before, input, warmup = 30000 }) {
  return {
    route,
    warmup,
    preroll: 24,
    seconds,
    async setup(t) {
      await t.page.waitForFunction(() => typeof window.__cityShot === "function", null, { timeout: 180000 });
      if (sky) await t.eval((s) => window.__citySky?.(s), sky);
      if (before) await before(t);
      // The path is shipped as source; `t0` is fixed at the first frame it sees.
      await t.eval((src) => {
        const f = new Function("t", src);
        let t0 = null;
        // Real time runs until the recorder freezes the clock, so the path
        // restarts on the first preroll step (see input below).
        window.__shotReset = () => { t0 = null; };
        window.__cityShot((now) => {
          if (t0 === null) t0 = now;
          return f(now - t0);
        });
      }, path);
    },
    async input(t, i) {
      if (i === -24) await t.eval(() => window.__shotReset?.());
      if (input) await input(t, i);
    },
  };
}

/* Paths are function bodies of `t` (seconds since the take began). */
const PATHS = {
  // A high slow orbit round downtown.
  drone: `const a = 2.2 + t * 0.06, r = 250;
    return { eye: [Math.sin(a) * r, 120 + t * 2, Math.cos(a) * r], look: [Math.sin(a + 0.4) * 25, 30, Math.cos(a + 0.4) * 25], fov: 48, fog: 4 };`,
  // Low over the water toward the skyline.
  sea: `const x = -260 + t * 9;
    return { eye: [x, 14 + t * 1.2, 230], look: [x * 0.3 + 20, 40, 0], fov: 55, fog: 1 };`,
  // Round the Space Needle at deck height.
  needle: `const a = t * 0.11 + 0.6, cx = 80, cz = -40;
    return { eye: [cx + Math.sin(a) * 70, 62 - t * 1.5, cz + Math.cos(a) * 70], look: [cx, 48, cz], fov: 50, fog: 1 };`,
  // Along the bridge toward The Rock.
  bridge: `const x = -200 - t * 14;
    return { eye: [x, 30 - t * 1.5, -112], look: [x - 120, 18, -140], fov: 52, fog: 1 };`,
  // Vibe Island lawn, drifting in from the sky edge.
  island: `const a = 2.05 + t * 0.04, r = 72 - t * 1.5;
    return { eye: [292 + Math.sin(a) * r, 170 - t, -52 + Math.cos(a) * r * 0.6], look: [290, 132, -52], fov: 52, fog: 0.6 };`,
  // Cape Vibe from the walkway, rocket on the pad.
  cape: `const a = -0.9 + t * 0.07;
    return { eye: [352 + Math.sin(a) * 120, 150 + t, 76 + Math.cos(a) * 120], look: [352, 160, 76], fov: 50, fog: 1 };`,
  // Beside the parade street, the balloons coming past.
  parade: `return { eye: [-20 + t * 3, 9, -4], look: [-10 + t * 3, 14, -20], fov: 55, fog: 0.5 };`,
  // Orbit the Wizard's lawn while wishes land.
  wish: `const a = 1.95 + t * 0.03, r = 58 - t * 1.0;
    return { eye: [292 + Math.sin(a) * r, 160 - t * 0.6, -52 + Math.cos(a) * r * 0.6], look: [290, 133, -52], fov: 50, fog: 0.5 };`,
};

/** Things the Wizard grants on camera, a beat apart (relative to the lawn). */
const WISHES = [
  { op: "add", thing: { id: "arch", name: "rainbow arch", at: [0, 0, 0], yaw: 90, parts: [
    ...["#ff4d6d", "#ff9f1c", "#ffd23f", "#3ddc97", "#4cc9f0", "#9b5de5"].map((c, i) => ({ s: "ring", p: [0, 0, 0], size: [24 - i * 2.2, 1, 24 - i * 2.2], r: [90, 0, 0], c, e: 1.2 })),
  ], fx: "sparkles" } },
  { op: "add", thing: { id: "duck", name: "giant rubber duck", at: [-4, 0, 11], yaw: 90, scale: 2, parts: [
    { s: "sphere", p: [0, 2.2, 0], size: [5, 4, 6], c: "#ffd23f" },
    { s: "sphere", p: [0, 5, 1.8], size: [3, 3, 3], c: "#ffd23f" },
    { s: "cone", p: [0, 5, 3.6], size: [1.2, 0.8, 1.6], r: [90, 0, 0], c: "#ff9f1c" },
  ], a: { k: "bob", sp: 0.5, amt: 0.4 } } },
  { op: "add", thing: { id: "crystal", name: "floating crystal", at: [2, 9, -14], scale: 1.6, parts: [
    { s: "gem", p: [0, 0, 0], size: [3, 5, 3], c: "#9b5de5", e: 2.2 },
    { s: "ring", p: [0, 0, 0], size: [6, 6, 0.3], r: [90, 0, 0], c: "#4cc9f0", e: 2, a: { k: "spin", sp: 0.4 } },
  ], a: { k: "hover", sp: 0.3, amt: 0.6 }, fx: "fireflies" } },
  { op: "add", thing: { id: "sign", name: "sign", at: [0, 15, 0], yaw: 90, parts: [
    { s: "text", t: "MADE BY WISHING", size: [16, 4, 0.4], c: "#7b2cbf", e: 0.6 },
  ] } },
];

export const PLANS = {
  "t-drone": city({ sky: "sunset", seconds: 6, path: PATHS.drone }),
  "t-aurora": city({ sky: "aurora", seconds: 6, path: PATHS.drone.replace("2.2 +", "4.4 +") }),
  "t-sea": city({ sky: "sunset", seconds: 6, path: PATHS.sea }),
  "t-needle": city({ sky: "night", seconds: 6, path: PATHS.needle }),
  "t-bridge": city({ sky: "sunset", seconds: 6, path: PATHS.bridge }),
  "t-island-snow": city({
    route: "/city?fresh=1&christmas",
    sky: "day",
    seconds: 6,
    path: PATHS.island,
    before: (t) => t.eval(() => window.__citySnow?.(0.7)),
  }),
  "t-cape": city({ sky: "sunset", seconds: 6, path: PATHS.cape }),
  /* Big Steel lifting off: the launch camera owns the shot. */
  "t-launch": {
    route: "/city?fresh=1&spawn=hub",
    warmup: 30000,
    preroll: 12,
    seconds: 7,
    async setup(t) {
      await t.page.waitForFunction(() => !!window.__cityLaunch, null, { timeout: 180000 });
      await t.eval(() => window.__citySky?.("sunset"));
      await t.eval(() => { window.__cityLaunch.launch(false); window.__cityLaunch.seek(12.5); });
    },
  },
  "t-parade": city({
    route: "/city?fresh=1&christmas&parade",
    sky: "sunset",
    seconds: 6,
    path: PATHS.parade,
    before: (t) => t.eval(() => window.__cityHoliday?.seekTo?.("balloon", 1, 0, false)),
  }),
  "t-wish": city({
    route: "/city?fresh=1&wizard=local&spawn=island",
    sky: "sunset",
    seconds: 8,
    path: PATHS.wish,
    async before(t) {
      await t.page.waitForFunction(() => !!window.__wizard, null, { timeout: 120000 });
    },
    async input(t, i) {
      const k = [6, 48, 96, 140].indexOf(i);
      if (k >= 0) {
        await t.eval(([op]) => window.__wizard.apply([op], { x: 290, y: 126, z: -52, yaw: 0 }), [WISHES[k]]);
      }
    },
  }),

  /* The other worlds: the card plans, longer. */
  "t-magician": { ...CARDS.magician, seconds: 6 },
  "t-summit": { ...CARDS.summit, seconds: 6 },
  "t-palmas": { ...CARDS["san-palmas"], seconds: 6 },
  "t-rainbow": { ...CARDS["rainbow-road"], seconds: 6 },
  "t-kart": { ...CARDS.kart, seconds: 6 },
  "t-cannon": { ...CARDS["cannon-run"], seconds: 6 },
  "t-hoops": { ...CARDS.hoops, seconds: 5 },
  "t-cup": { ...CARDS["vibe-cup"], seconds: 5 },
  "t-oni": { ...CARDS.oni, seconds: 5 },
  "t-dropzero": { ...CARDS["drop-zero"], seconds: 5 },
  "t-fogcity": { ...CARDS.fogcity, seconds: 5 },
  "t-mars": { ...CARDS.mars, seconds: 5 },
  "t-trek": { ...CARDS.trek, seconds: 5 },
};
