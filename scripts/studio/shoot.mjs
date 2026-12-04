#!/usr/bin/env node
/**
 * shoot — the studio's clean-capture recorder.
 *
 *   node scripts/studio/shoot.mjs <film.json> <out dir>                    # film every scene
 *   node scripts/studio/shoot.mjs <film.json> <out dir> --scenes gh-talk   # just some
 *   node scripts/studio/shoot.mjs <film.json> <out dir> --stills 0,4,8     # scout: a still per time per scene
 *   FPS=12 node scripts/studio/shoot.mjs ...                               # a fast draft take
 *
 * <film.json> is `npx vite-node scripts/studio/dump.mts <film> > film.json`.
 * Writes <out>/<scene>/00001.jpg..., <out>/<scene>/sheet.jpg and
 * <out>/report.json.
 *
 * What makes a take clean, in order:
 *
 *  1. The frozen clock (`scripts/film/clock.js`): time only moves when we move
 *     it, so a take is smooth at any draw speed and identical every run.
 *  2. Nothing but the world. Only the largest canvas is grabbed (a minimap or
 *     a 2D HUD canvas is never composited), the page's HTML is hidden, the
 *     player's own body is hidden by the scene (`player: false`).
 *  3. A rehearsal. Every scene is run through once at a coarse step before
 *     the take, so character GLBs have loaded, shaders have compiled and the
 *     Glitch Guard has settled. A body popping in half way through a line, or
 *     a frame of black while a program compiles, is the commonest ruined take.
 *     Then each take starts with a settle: the scene pinned at its first
 *     moment while the sky and lights ease into its look.
 *  4. Retakes. Each frame is measured (a 64-pixel luminance thumbnail) as it
 *     is grabbed. A frame that is blank, or jumps far more than the frames
 *     around it inside the same camera shot, is re-rendered at the same moment
 *     (the clock does not move) up to RETRIES times; the best attempt is kept.
 *     Then a second pass looks for one-frame flashes (a frame unlike both
 *     neighbours while the neighbours agree) and holds the previous frame over
 *     them. Every retake and hold is in report.json, so a take that needed
 *     many is visible rather than quietly patched.
 *  5. Camera moves are pure functions of the scene clock with eased ends
 *     (`src/studio/camera.ts`), so there is nothing to shake.
 *
 * Do not edit src/ while a take runs: Vite hot-reloads the page and the take
 * dies. Film from a copy of the repo on another SF_PORT if you need to work.
 */
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const film = JSON.parse(readFileSync(resolve(args[0]), "utf8"));
const OUT = resolve(args[1] ?? `/tmp/studio/${film.id}/frames`);
const opt = (k) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : null;
};
const only = opt("--scenes")?.split(",");
const stills = opt("--stills")?.split(",").map(Number);
const FPS = Number(process.env.FPS ?? film.show.fps ?? 24);
const [W, H] = film.show.frame;
const RETRIES = Number(process.env.RETRIES ?? 3);
const PORT = Number(process.env.SF_PORT ?? 5177);
const BASE = `http://127.0.0.1:${PORT}`;
mkdirSync(OUT, { recursive: true });

async function up(url, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      const r = await fetch(url);
      if (r.ok || r.status === 404) return true;
    } catch {
      /* not yet */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}
const server = (await up(BASE, 1500))
  ? null
  : spawn("npx", ["vite", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], { stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, BROWSER: "none" }, detached: true });
if (server && !(await up(BASE, 120000))) {
  console.error("dev server never came up");
  process.exit(1);
}

const exe = "/opt/pw-browsers/chromium";
const browser = await chromium.launch({
  ...(existsSync(exe) && statSync(exe).isFile() ? { executablePath: exe } : {}),
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox", "--disable-dev-shm-usage"],
});
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
await ctx.addInitScript(readFileSync(join(here, "../film/clock.js"), "utf8"));
// The grabber: the single biggest canvas, plus a 64x(64*H/W) luminance thumbnail to judge it by.
await ctx.addInitScript(() => {
  const out = document.createElement("canvas");
  const o = out.getContext("2d");
  const th = document.createElement("canvas");
  const t = th.getContext("2d", { willReadFrequently: true });
  window.__studio = {
    shoot(dt, width, quality) {
      window.__film.step(dt, 0, quality, 1);
      const cs = [...document.querySelectorAll("canvas")];
      let best = null;
      let area = 0;
      for (const c of cs) {
        const r = c.getBoundingClientRect();
        if (r.width * r.height > area) {
          area = r.width * r.height;
          best = c;
        }
      }
      if (!best) return null;
      const k = width / window.innerWidth;
      out.width = width;
      out.height = Math.round(window.innerHeight * k);
      o.fillStyle = "#000";
      o.fillRect(0, 0, out.width, out.height);
      const r = best.getBoundingClientRect();
      o.drawImage(best, r.left * k, r.top * k, r.width * k, r.height * k);
      th.width = 64;
      th.height = Math.max(1, Math.round((64 * out.height) / out.width));
      t.drawImage(out, 0, 0, th.width, th.height);
      const px = t.getImageData(0, 0, th.width, th.height).data;
      const lum = new Array(px.length / 4);
      for (let i = 0; i < lum.length; i++) lum[i] = Math.round(0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2]);
      return { url: out.toDataURL("image/jpeg", quality), lum };
    },
  };
});
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => {
  errors.push(e.message);
  console.error("PAGEERROR", e.message);
});
await page.goto(BASE + (process.env.ROUTE ?? "/city?fresh=1"), { waitUntil: "domcontentloaded", timeout: 120000 });
await page.waitForFunction(() => window.__cityStory && typeof window.__cityShot === "function", null, { timeout: 300000, polling: 1000 });
await page.addStyleTag({ content: "body *:not(canvas){visibility:hidden !important} canvas{visibility:visible !important}" });
await page.waitForTimeout(Number(process.env.WARMUP ?? 20000));
await page.mouse.click(W / 2, H / 2);
await page.evaluate(() => window.__film.freeze());

const shoot = (dt) => page.evaluate(([dt, w]) => window.__studio.shoot(dt, w, 0.92), [dt, W]);
const step = (n, dt) => page.evaluate(([n, dt]) => { for (let i = 0; i < n; i++) window.__film.step(dt, 0, 0.9, 1); }, [n, dt]);
await step(24, 1 / 24);

const stats = (lum) => {
  let s = 0;
  for (const v of lum) s += v;
  const m = s / lum.length;
  let q = 0;
  for (const v of lum) q += (v - m) ** 2;
  return { mean: m, std: Math.sqrt(q / lum.length) };
};
const diff = (a, b) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / a.length;
};
const median = (xs) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};
const save = (file, url) => writeFileSync(file, Buffer.from(url.split(",")[1], "base64"));

const report = { film: film.id, fps: FPS, size: [W, H], scenes: {}, errors };

for (const sc of film.scenes) {
  if (only && !only.includes(sc.id)) continue;
  const dir = join(OUT, sc.id);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const at = film.stage ?? undefined;
  const play = () => page.evaluate(([id, at]) => window.__cityStory.playCut(id, at), [sc.id, at]);

  // Rehearsal: run the scene through at a coarse step so every body, texture
  // and shader it needs is loaded before a frame is kept.
  console.log(`\n=== ${sc.id} (${sc.dur}s): rehearsal`);
  if (!(await play())) {
    console.error(`  no scene ${sc.id} on the page (is it in src/studio/films/index.ts?)`);
    continue;
  }
  await page.waitForTimeout(6000); // real time, for GLBs to arrive
  const rehearsal = Math.ceil(sc.dur / 0.5);
  for (let i = 0; i < rehearsal; i += 6) await step(Math.min(6, rehearsal - i), 0.5);
  await page.waitForTimeout(3000);
  await page.evaluate(() => window.__cityStory.skip());
  await step(4, 1 / 24);

  if (stills) {
    await play();
    await step(2, 1 / 24);
    for (const t of stills) {
      await page.evaluate((t) => window.__cityStory.seek(t), t);
      const s = await shoot(1 / 24);
      save(join(dir, `still-${String(t).replace(".", "_")}.jpg`), s.url);
      console.log(`  still ${sc.id} @ ${t}s`);
    }
    await page.evaluate(() => { window.__cityStory.seek(null); window.__cityStory.skip(); });
    continue;
  }

  // The take. Settle first: start the scene, pin its clock at 0 and let the
  // world run for SETTLE seconds (the sky eases to the scene's look, the key
  // light comes up), then start it again from the top. Without this the first
  // few frames of a take are a different exposure from the rest, which the
  // retake check sees as a jump it cannot fix (it is not a glitch on that
  // frame, it is the world still arriving).
  await play();
  await page.evaluate(() => window.__cityStory.seek(0));
  await step(Math.round(Number(process.env.SETTLE ?? 1.5) * 24), 1 / 24);
  await page.evaluate(() => window.__cityStory.seek(null));
  await play();
  // Frame f shows t = (f + 1) / FPS. Stop short of t = dur: on that frame the
  // scene has ended and the camera is already back on the player.
  const total = Math.ceil(sc.dur * FPS - 1e-6) - 1;
  const dt = 1 / FPS;
  const lums = [];
  const recent = [];
  let prevShot = -1;
  let retakes = 0;
  let unfixed = 0;
  const t0 = Date.now();
  for (let f = 0; f < total; f++) {
    const t = (f + 1) / FPS;
    const shotIdx = sc.shots.filter((a) => a <= t).length - 1;
    const boundary = shotIdx !== prevShot;
    if (boundary) recent.length = 0;
    prevShot = shotIdx;
    let s = await shoot(dt);
    if (!s) throw new Error("no canvas");
    let st = stats(s.lum);
    const prev = lums[lums.length - 1];
    const bad = (st2, d) => st2.std < 2.5 || (!boundary && prev && d > Math.max(10, 5 * median(recent) + 4));
    let d = prev ? diff(s.lum, prev) : 0;
    if (bad(st, d)) {
      // Same moment again: the clock does not move on a zero step.
      let best = { s, d, st };
      for (let r = 0; r < RETRIES; r++) {
        retakes++;
        const s2 = await shoot(0);
        const st2 = stats(s2.lum);
        const d2 = prev ? diff(s2.lum, prev) : 0;
        if (st2.std >= 2.5 && d2 < best.d) best = { s: s2, d: d2, st: st2 };
        if (!bad(st2, d2)) break;
      }
      if (bad(best.st, best.d)) unfixed++;
      s = best.s;
      st = best.st;
      d = best.d;
      console.log(`  retake at frame ${f + 1} (t=${t.toFixed(2)}): jump ${d.toFixed(1)} vs typical ${median(recent).toFixed(1)}${bad(st, d) ? " (kept: looks like real motion)" : " (fixed)"}`);
    }
    if (!boundary) recent.push(d);
    if (recent.length > 24) recent.shift();
    lums.push(s.lum);
    save(join(dir, `${String(f + 1).padStart(5, "0")}.jpg`), s.url);
    if ((f + 1) % 24 === 0) process.stdout.write(`\r  frame ${f + 1}/${total} (${((Date.now() - t0) / (f + 1) / 1000).toFixed(1)}s each)   `);
  }
  process.stdout.write("\n");
  await page.evaluate(() => window.__cityStory.skip());

  // Flash pass: a frame unlike both neighbours while they agree with each other.
  const held = [];
  for (let f = 1; f < lums.length - 1; f++) {
    const a = diff(lums[f - 1], lums[f]);
    const b = diff(lums[f], lums[f + 1]);
    const c = diff(lums[f - 1], lums[f + 1]);
    if (a > 8 && b > 8 && c < Math.min(a, b) * 0.35) {
      copyFileSync(join(dir, `${String(f).padStart(5, "0")}.jpg`), join(dir, `${String(f + 1).padStart(5, "0")}.jpg`));
      lums[f] = lums[f - 1];
      held.push(f + 1);
    }
  }
  const blank = lums.filter((l) => stats(l).std < 2.5).length;
  spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", join(dir, "%05d.jpg"), "-vf", `select='not(mod(n\\,${Math.max(1, Math.floor(total / 12))}))',scale=320:-2,tile=4x3`, "-frames:v", "1", join(dir, "sheet.jpg")]);
  report.scenes[sc.id] = { frames: total, retakes, unfixed, held, blank, secondsPerFrame: +((Date.now() - t0) / total / 1000).toFixed(2) };
  console.log(`  ${sc.id}: ${total} frames, ${retakes} retakes (${unfixed} kept as motion), ${held.length} flashes held, ${blank} blank. Sheet: ${join(dir, "sheet.jpg")}`);
  writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 1));
}

writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 1));
await browser.close();
if (server) process.kill(-server.pid);
