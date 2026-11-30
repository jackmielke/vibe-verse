#!/usr/bin/env node
/**
 * story-shot — photograph Story Mode's cutscenes at chosen moments.
 *
 *   node scripts/story-shot.mjs <outdir> lightsOut:1,8,12,18 generals:2,6,10
 *   node scripts/story-shot.mjs <outdir> --flow      # play the missions, report each step
 *
 * Boots /city on the frozen film clock (`film/clock.js`), then for each
 * `cut:times` plays that cut through `window.__cityStory.playCut`, pins its
 * clock at each time and grabs the canvas. Stills are cheap even under
 * SwiftShader (one frame each), so this is how a camera angle is checked
 * before anything is filmed.
 */
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const out = resolve(args[0] ?? "/tmp/story-shot");
mkdirSync(out, { recursive: true });
const PORT = Number(process.env.SF_PORT ?? 5177);
const BASE = `http://127.0.0.1:${PORT}`;
const W = Number(process.env.W ?? 960);
const H = Number(process.env.H ?? Math.round((W * 9) / 16));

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
await ctx.addInitScript(readFileSync(join(here, "film/clock.js"), "utf8"));
const page = await ctx.newPage();
page.on("pageerror", (e) => console.error("PAGEERROR", e.message));
page.on("console", (m) => {
  if (m.type() === "error" && /story|shader/i.test(m.text())) console.error("console:", m.text().slice(0, 300));
});
await page.goto(BASE + (process.env.ROUTE ?? "/city?fresh=1"), { waitUntil: "domcontentloaded", timeout: 120000 });
await page.waitForFunction(() => window.__cityStory && typeof window.__cityShot === "function", null, { timeout: 240000, polling: 1000 });
await page.waitForTimeout(Number(process.env.WARMUP ?? 25000));
await page.mouse.click(W / 2, H / 2);
await page.evaluate(() => window.__film.freeze());
const step = (n = 1, dt = 1 / 24) => page.evaluate(([n, dt, w]) => { let s; for (let i = 0; i < n; i++) s = window.__film.step(dt, i === n - 1 ? w : 0, 0.88, 1); return s; }, [n, dt, W]);
await step(24);

const filmIdx = args.indexOf("--film");
if (filmIdx >= 0) {
  // Film whole cuts frame by frame: <out>/<cut>/00001.jpg ... at FPS (default 12).
  const FPS = Number(process.env.FPS ?? 12);
  const ANCHORS = { clues: [-190, 0.4, 30], caught: [40, 0.3, -20], framed: [76, 0.2, 0], finale: [60, 0.3, 8] };
  for (const id of args[filmIdx + 1].split(",")) {
    const dir = join(out, id);
    mkdirSync(dir, { recursive: true });
    await page.evaluate(([id, at]) => window.__cityStory.playCut(id, at ?? undefined), [id, ANCHORS[id] ?? null]);
    const dur = await page.evaluate(() => window.__cityStory.state().cut?.t ?? 0) ;
    const t0 = Date.now();
    for (let f = 1; ; f++) {
      const st = await page.evaluate(() => window.__cityStory.state());
      if (!st.cut || st.cut.id !== id) break;
      const s = await page.evaluate(([dt, w]) => window.__film.step(dt, w, 0.9, 1), [1 / FPS, W]);
      writeFileSync(join(dir, String(f).padStart(5, "0") + ".jpg"), Buffer.from(s.url.split(",")[1], "base64"));
      if (f % 24 === 0) console.log(id, f, `${((Date.now() - t0) / f / 1000).toFixed(1)} s/frame`, st.cut.t.toFixed(1));
    }
    console.log("filmed", id);
  }
} else if (args.includes("--flow")) {
  const st = () => page.evaluate(() => ({ ...window.__cityStory.state(), ui: window.__cityStory.ui() }));
  await page.evaluate((m) => window.__cityStory.start(m), Number(process.env.START ?? 0));
  for (let k = 0; k < 60; k++) {
    await step(6);
    const s = await st();
    console.log(JSON.stringify({ mi: s.mi, si: s.si, step: s.step, cut: s.cut?.id, obj: s.ui.objective, sub: s.ui.sub, prompt: s.ui.prompt, dist: s.ui.dist }));
    if (s.step === "cut") await page.evaluate(() => window.__cityStory.skip());
    else if (s.ui.prompt || s.dialog) await page.evaluate(() => window.__cityStory.skip());
    else if (s.step === "talk" || s.step === "goto" || s.step === "collect") {
      // Walk there: warp next to the target the tracker points at.
      await page.evaluate(() => window.__cityStory.warpToObjective?.());
    } else if (s.step === "tag") await page.evaluate(() => window.__cityStory.tagAll());
    else if (s.step === "chase") await page.evaluate(() => { const m = window.__cityMayhem; const b = m.bads(); for (const x of b) m.hurtBad(x.id, 999); });
    else if (s.step === "escape") await page.evaluate(() => window.__cityMayhem.setHeat(0));
    if (s.mi < 0) break;
  }
} else {
  for (const spec of args.slice(1)) {
    const [id, ts] = spec.split(":");
    const times = (ts ?? "1").split(",").map(Number);
    const ANCHORS = { clues: [-190, 0.4, 30], caught: [40, 0.3, -20], framed: [76, 0.2, 0], finale: [60, 0.3, 8] };
    await page.evaluate(([id, at]) => window.__cityStory.playCut(id, at ?? undefined), [id, ANCHORS[id] ?? null]);
    await step(6);
    let prev = 0;
    for (const t of times) {
      // Run the cut's own clock up to the moment in coarse 1/6 s steps, so
      // cues fire in order and walkers arrive, then pin it there exactly.
      await page.evaluate(() => window.__cityStory.seek(null));
      const now = await page.evaluate(() => window.__cityStory.state().cut?.t ?? 0);
      const gap = process.env.FASTSEEK ? 0 : Math.max(0, Math.min(240, Math.floor((t - now) * 6)));
      if (gap) await step(gap, 1 / 6);
      await page.evaluate((t) => window.__cityStory.seek(t), t);
      const s = await step(2);
      const buf = Buffer.from(s.url.split(",")[1], "base64");
      const f = join(out, `${id}-${String(t).replace(".", "_")}.jpg`);
      writeFileSync(f, buf);
      const line = await page.evaluate(() => window.__cityStory.ui().cut?.line?.text ?? "");
      console.log(f, line.slice(0, 60));
      if (process.env.ACTORS) console.log(JSON.stringify(await page.evaluate((ids) => ids.map((i) => [i, window.__cityStory.actor(i)]), process.env.ACTORS.split(","))));
      prev = t;
    }
    await page.evaluate(() => window.__cityStory.skip());
  }
}
await browser.close();
if (server) process.kill(-server.pid);
