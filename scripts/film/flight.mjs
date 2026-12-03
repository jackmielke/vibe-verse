/**
 * Short films of Vibe City places, for watching rather than for selling:
 * The Deep Blue, Ghost Line, Here Be Dragons and Placida.
 *
 *   SF_PORT=5184 FILM_PLANS=scripts/film/flight.mjs node scripts/world-film.mjs <key...> --keep --out /tmp/flight
 *
 * Same recorder and frozen clock as plans.mjs, at 12 fps and 1280x544
 * (2.35:1). Each key is one shot; the edit happens afterwards. Paths are
 * function bodies of `t` (seconds since the shot began) and run in the page,
 * so they can follow anything a dev hook can find (`window.__citySea.where`).
 */
import { DEFAULTS } from "./plans.mjs";

export { DEFAULTS };

const FPS = Number(process.env.FILM_FPS ?? 24);
const W = Number(process.env.FILM_W ?? 1280);
const H = Number(process.env.FILM_H ?? 544);

function shot({ route = "/city?fresh=1", sky = "day", seconds = 6, path, before, input, warp, storage, warmup = 30000 }) {
  return {
    route,
    storage,
    warmup,
    fps: FPS,
    viewport: [W, H],
    width: W,
    outWidth: W,
    crf: 16,
    preroll: 12,
    seconds,
    async setup(t) {
      await t.page.waitForFunction(() => typeof window.__cityShot === "function", null, { timeout: 180000 });
      if (sky) await t.eval((s) => window.__citySky?.(s), sky);
      if (warp) await t.eval((p) => window.__cityWarp?.(p[0], p[1], p[2]), warp);
      if (before) await before(t);
      if (warp) await t.wait(6000);
      await t.eval((src) => {
        const f = new Function("t", src);
        let t0 = null;
        window.__shotReset = () => { t0 = null; };
        window.__cityShot((now) => {
          if (t0 === null) t0 = now;
          return { player: false, ...f(now - t0) };
        });
      }, path);
    },
    async input(t, i) {
      if (i === -12) await t.eval(() => window.__shotReset?.());
      if (input) await input(t, i);
    },
  };
}

const A = { x: 360, z: 700 };
const T = { x: 92, z: 700 };

export const PLANS = {
  /* ---------------- The Deep Blue ---------------- */
  // Down the carrier's flank and through the surface.
  "deep-01-carrier": shot({
    sky: "day", seconds: 8, warp: [240, 1, 640],
    path: `const k = Math.min(1, t / 8), e = k * k * (3 - 2 * k);
      return { eye: [262 - e * 6, 34 - e * 42, 690 - e * 70], look: [214 + e * 36, 24 - e * 34, 660 - e * 60], fov: 52, fog: 1 };`,
  }),
  // The Vibe Nautilus at its pen.
  "deep-02-pen": shot({
    sky: "day", seconds: 7, warp: [246, -4, 590],
    path: `const a = -2.4 + t * 0.07, r = 22 - t * 0.6;
      return { eye: [252 + Math.sin(a) * r, -5 + t * 0.2, 600 + Math.cos(a) * r], look: [252, -3, 600], fov: 55, fog: 1 };`,
  }),
  // The blue whale, alongside.
  "deep-03-whale": shot({
    sky: "day", seconds: 8,
    before: (t) => t.eval(() => { const w = window.__citySea.state().blue; window.__cityWarp(w[0], 1, w[2]); }),
    path: `const w = window.__citySea.state().blue; const a = 0.6 + t * 0.07;
      return { eye: [w[0] + Math.sin(a) * 30, Math.min(w[1] + 2, -3), w[2] + Math.cos(a) * 30], look: [w[0], w[1] - 2, w[2]], fov: 50, fog: 1 };`,
  }),
  // In through the Grand Gate.
  "deep-04-gate": shot({
    sky: "day", seconds: 8, warp: [A.x - 150, -16, A.z],
    path: `const k = t / 8;
      return { eye: [${A.x} - 175 + k * 70, -16 - k * 14, ${A.z} + 8 - k * 6], look: [${A.x} - 60, -42, ${A.z}], fov: 62, fog: 1 };`,
  }),
  // Over the rings of Atlantis to the temple.
  "deep-05-atlantis": shot({
    sky: "day", seconds: 9, warp: [A.x - 60, -22, A.z + 60],
    path: `const a = -0.8 + t * 0.06, r = 95 - t * 3;
      return { eye: [${A.x} + Math.sin(a) * r, -22 - t * 0.8, ${A.z} + Math.cos(a) * r], look: [${A.x}, -46, ${A.z}], fov: 62, fog: 1 };`,
  }),
  // Barnacle Bottom.
  "deep-06-town": shot({
    sky: "day", seconds: 8, warp: [T.x - 30, -10, T.z - 36],
    path: `const a = -2.3 + t * 0.08, r = 46;
      return { eye: [${T.x} + Math.sin(a) * r, -11 - t * 0.3, ${T.z} + Math.cos(a) * r], look: [${T.x} + 4, -19, ${T.z} + 10], fov: 62, fog: 1 };`,
  }),
  // Inside the Bubble Dome, looking out.
  "deep-07-dome": shot({
    sky: "day", seconds: 7, warp: [T.x + 10, -21, T.z + 30],
    before: (t) => t.eval(() => window.__cityAbyss?.spawn("dome")),
    path: `const a = 1.2 + t * 0.12;
      return { eye: [${T.x + 10} + Math.sin(a) * 7, -19.5, ${T.z + 30} + Math.cos(a) * 7], look: [${T.x + 10} - Math.sin(a) * 20, -17, ${T.z + 30} - Math.cos(a) * 20], fov: 64, fog: 1 };`,
  }),
  // The whale shark from below, up into the light.
  "deep-08-shark": shot({
    sky: "day", seconds: 8,
    before: (t) => t.eval(() => { const w = window.__citySea.state().whaleShark; window.__cityWarp(w[0], 1, w[2]); }),
    path: `const w = window.__citySea.state().whaleShark; const a = 2 + t * 0.07;
      return { eye: [w[0] + Math.sin(a) * 16, -9 + t * 0.6, w[2] + Math.cos(a) * 16], look: [w[0], w[1] + 1, w[2]], fov: 58, fog: 1 };`,
  }),
};

const Y = -160; // the metro's floor
const P = (x, y, z) => [140 + x, y, -400 + z]; // Placida-local
const pj = (a) => JSON.stringify(a);

/** Seek a metro line until `ok(train)` holds, a second at a time. */
const metroSeek = (line, okSrc) => (t) => t.eval(([line, okSrc]) => {
  const ok = new Function("tr", okSrc);
  for (let i = 0; i < 140 && !ok(window.__cityMetro.trains()[line]); i++) window.__cityMetro.seek(1);
  return window.__cityMetro.trains()[line];
}, [line, okSrc]);

/** Put the dragon `c` seconds into its 12-minute cycle. */
const dragonAt = (c) => (t) => t.eval((c) => {
  const now = Date.now() / 1000;
  window.__cityDragon.seek(Math.floor(now / 720) * 720 + 720 + c);
}, c);

Object.assign(PLANS, {
  /* ---------------- Ghost Line ---------------- */
  "ghost-01-kiosk": shot({
    sky: "night", seconds: 7, warp: [10, 1, 2],
    path: `const k = t / 7;
      return { eye: [22 - k * 8, 7 - k * 3.5, -10 + k * 10], look: [8, 2.2, 8], fov: 55, fog: 0.5 };`,
  }),
  "ghost-02-vibe-train": shot({
    sky: "night", seconds: 9, warp: [6, Y + 1, 8],
    before: metroSeek("vibe", "return tr.at === null && tr.next === 0 && tr.progress > 0.62 && tr.progress < 0.72"),
    path: `return { eye: [22 - t * 0.6, ${Y} + 2.2, 10], look: [-6, ${Y} + 1.4, 1 + t * 0.2], fov: 62, fog: 0.5 };`,
  }),
  "ghost-03-ghost-arrives": shot({
    sky: "night", seconds: 10, warp: [-110, Y + 1, 7],
    storage: { "city.metro.hollow": "0" },
    before: metroSeek("ghost", "return tr.at === null && tr.next === 0 && tr.progress > 0.55 && tr.progress < 0.65"),
    path: `return { eye: [-104 - t * 0.5, ${Y} + 3 - t * 0.08, 6], look: [-150, ${Y} + 1.2, 6 + t * 0.4], fov: 64, fog: 0.5 };`,
  }),
  "ghost-04-boards": shot({
    sky: "night", seconds: 6, warp: [-110, Y + 1, 7],
    path: `return { eye: [-112 + t * 0.3, ${Y} + 2.4, 7.5], look: [-140, ${Y} + 1.4, 13], fov: 50 - t * 1.2, fog: 0.5 };`,
  }),
  "ghost-05-rock": shot({
    sky: "night", seconds: 7, warp: [-250, Y + 1, 20],
    path: `return { eye: [-250 - t * 0.3, ${Y} + 2.2 + t * 0.05, 18 + t * 0.2], look: [-260, ${Y} + 2, 30], fov: 60, fog: 0.5 };`,
  }),
  "ghost-06-hollow": shot({
    sky: "night", seconds: 9, warp: [-250, Y + 1, 40], storage: { "city.metro.hollow": "1" },
    path: `const k = t / 9;
      return { eye: [-236 - k * 8, ${Y} + 9 - k * 3, 34 + k * 8], look: [-266, ${Y} + 3, 70], fov: 66, fog: 0.5 };`,
  }),
  "ghost-07-waterfall": shot({
    sky: "night", seconds: 7, warp: [-280, Y + 1, 50], storage: { "city.metro.hollow": "1" },
    path: `return { eye: [-288 - t * 0.6, ${Y} + 3.6 + t * 0.15, 48 + t * 0.4], look: [-318, ${Y} + 6, 60], fov: 64, fog: 0.5 };`,
  }),
  "ghost-08-cruiser": shot({
    sky: "night", seconds: 8, warp: [-255, Y + 1, 52], storage: { "city.metro.hollow": "1" },
    path: `const a = 2.6 + t * 0.12;
      return { eye: [-262 + Math.sin(a) * 11, ${Y} + 2.6, 58 + Math.cos(a) * 11], look: [-262, ${Y} + 1, 58], fov: 58, fog: 0.5 };`,
  }),
  "ghost-09-deck": shot({
    sky: "night", seconds: 7, warp: [-260, Y + 1, 70], storage: { "city.metro.hollow": "1" },
    path: `return { eye: [-260 + 1.5 - t * 0.3, ${Y} + 4.2, 83 + t * 0.7], look: [-260, ${Y} + 4.6, 94], fov: 52, fog: 0.5 };`,
  }),
  "ghost-10-suits": shot({
    sky: "night", seconds: 6, warp: [-212, Y + 1, 42], storage: { "city.metro.hollow": "1" },
    path: `return { eye: [-214 + t * 0.8, ${Y} + 2.5, 40], look: [-196, ${Y} + 2, 58], fov: 60, fog: 0.5 };`,
  }),
  "ghost-11-hatch": shot({
    sky: "night", seconds: 10, warp: [-334, 5, -287],
    path: `const k = t / 10, e = k * k * (3 - 2 * k);
      return { eye: [-332 + e * 30, 8 + e * 55, -284 + e * 30], look: [-336 + e * 300, 4 + e * 26, -289 + e * 280], fov: 55, fog: 1 };`,
  }),

  /* ---------------- Here Be Dragons ---------------- */
  "dragon-01-perch": shot({
    sky: "sunset", seconds: 9, warp: [300, 128, -40],
    before: dragonAt(-6),
    path: `const p = window.__cityDragon.pos(); const a = 0.4 + t * 0.05;
      return { eye: [302 + Math.sin(a) * 26, 134 + t * 0.6, -44 + Math.cos(a) * 26], look: [p[0], p[1] + 1, p[2]], fov: 52, fog: 1 };`,
  }),
  "dragon-02-flight": shot({
    sky: "sunset", seconds: 9,
    before: (t) => dragonAt(7)(t).then(() => t.eval(() => { const p = window.__cityDragon.pos(); window.__cityWarp(p[0], 1, p[2]); })),
    path: `const p = window.__cityDragon.pos();
      return { eye: [p[0] + 26 - t, p[1] + 4, p[2] - 30 + t * 3], look: [p[0], p[1], p[2] + 8], fov: 55, fog: 2 };`,
  }),
  "dragon-03-over-city": shot({
    sky: "sunset", seconds: 8,
    before: (t) => dragonAt(14)(t).then(() => t.eval(() => { const p = window.__cityDragon.pos(); window.__cityWarp(p[0], 1, p[2]); })),
    path: `const p = window.__cityDragon.pos();
      return { eye: [p[0] - 60, p[1] - 30, p[2] + 70], look: [p[0], p[1], p[2]], fov: 40, fog: 2 };`,
  }),
  "dragon-04-landing": shot({
    sky: "sunset", seconds: 10, warp: [205, 17, 640],
    before: dragonAt(21),
    path: `const p = window.__cityDragon.pos();
      return { eye: [206, 19.5, 632 - t * 0.5], look: [p[0], p[1] + 1, p[2]], fov: 50, fog: 1 };`,
  }),
  "dragon-05-jets": shot({
    sky: "sunset", seconds: 10, warp: [200, 17, 640],
    before: (t) => t.eval(() => window.__cityJets.airshow()),
    path: `const s = window.__cityJets.show(0); const p = s.pos, f = s.fwd;
      return { eye: [p[0] - f[0] * 40 + 8, p[1] - f[1] * 40 + 6, p[2] - f[2] * 40], look: [p[0] + f[0] * 30, p[1] + f[1] * 30, p[2] + f[2] * 30], fov: 55, fog: 2 };`,
  }),
  "dragon-06-deck": shot({
    sky: "sunset", seconds: 10, warp: [200, 17, 640],
    before: dragonAt(60),
    path: `const a = -0.6 + t * 0.05;
      return { eye: [180 + Math.sin(a) * 28, 22 + t * 0.4, 600 + Math.cos(a) * 28], look: [180, 21, 600], fov: 50, fog: 1 };`,
  }),
  "dragon-07-wide": shot({
    sky: "sunset", seconds: 10, warp: [200, 17, 640],
    before: (t) => dragonAt(60)(t).then(() => t.eval(() => window.__cityJets.airshow())),
    path: `return { eye: [320 - t * 3, 30 + t * 1.5, 560 - t * 2], look: [200, 22, 650], fov: 50, fog: 1 };`,
  }),

  /* ---------------- Placida ---------------- */
  "placida-01-boat": shot({
    sky: "day", seconds: 10, warp: P(0, 6, 40),
    before: (t) => t.eval(() => window.__cityPlacida.seekBoat(0)),
    path: `const b = window.__cityPlacida.boatAt();
      return { eye: [b[0] + 10, 5, b[2] + 16], look: [140, 12, -400], fov: 50, fog: 1 };`,
  }),
  "placida-02-aerial": shot({
    sky: "day", seconds: 10, warp: P(0, 6, 0),
    path: `const a = 0.6 + t * 0.04;
      return { eye: [140 + Math.sin(a) * 100, 70 - t * 2, -400 + Math.cos(a) * 100], look: ${pj(P(0, 5, 0))}, fov: 48, fog: 1 };`,
  }),
  "placida-03-arch": shot({
    sky: "day", seconds: 8, warp: P(0, 6, 40),
    path: `return { eye: [140, 7.4, -400 + 52 - t * 2.6], look: ${pj(P(0, 8, 0))}, fov: 60, fog: 1 };`,
  }),
  "placida-04-piazza": shot({
    sky: "day", seconds: 9, warp: P(4, 6, 10),
    path: `const a = 0.2 + t * 0.05;
      return { eye: [140 + 4 + Math.sin(a) * 4, 7.2, -400 + 13 + Math.cos(a) * 2], look: ${pj(P(0, 10, -14))}, fov: 62, fog: 1 };`,
  }),
  "placida-05-camera": shot({
    sky: "day", seconds: 7, warp: P(-6, 6, 4),
    path: `return { eye: [140 - 6 + t * 0.4, 7, -400 + 6], look: [140 + 20, 8, -400 - 8], fov: 58 - t, fog: 1 };`,
  }),
  "placida-06-cafe": shot({
    sky: "day", seconds: 7, warp: P(-6, 6, 3),
    path: `return { eye: [140 - 6 - t * 0.3, 7, -400 + 3], look: [140 - 20, 6, -400], fov: 60, fog: 1 };`,
  }),
  "placida-07-workshop": shot({
    sky: "day", seconds: 8, warp: P(0, 6, -16),
    path: `return { eye: [140 - 3.5 + t * 0.15, 6.6, -400 - 12], look: [140 + 4.9, 5.4, -400 - 14.5], fov: 70 - t * 2, fog: 1 };`,
  }),
  "placida-08-leave": shot({
    sky: "sunset", seconds: 10, warp: P(0, 6, 40),
    path: `const k = t / 10;
      return { eye: [140, 6 + k * 40, -400 + 60 + k * 120], look: ${pj(P(0, 10, 0))}, fov: 50, fog: 1 };`,
  }),
});
