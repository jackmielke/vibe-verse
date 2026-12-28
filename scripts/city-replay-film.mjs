#!/usr/bin/env node
/**
 * city-replay-film: film the Build Replay frame by frame, smoothly.
 *
 * SwiftShader draws a frame every few seconds, so filming in real time gives
 * a clip where the water, traffic and sky jump seconds between frames while
 * the replay moves a fraction. Instead this takes over the page's clock: once
 * filming starts, performance.now, Date.now and requestAnimationFrame only
 * move when the script says so, and each step runs exactly one tick of the
 * city 1/FPS seconds later. Everything (replay, camera, water, cars, clouds)
 * then moves the same amount every frame, however slow the frame is to draw.
 *
 * Writes f0000.jpg... plus ui.json (the HUD's words per frame, for captions).
 * Stitch with ffmpeg, or scripts/city-replay-cut.py for captions.
 *
 *     node scripts/city-replay-film.mjs <outDir> [from=0] [to=end] [fps=24] [w=960] [h=540]
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const args = Object.fromEntries(process.argv.slice(3).map((a) => a.split("=")));
const OUT = process.argv[2] ?? "/tmp/city-replay-film";
const from = Number(args.from ?? 0), fps = Number(args.fps ?? 24);
const W = Number(args.w ?? 960), H = Number(args.h ?? 540);
const PORT = process.env.PORT ?? "5184";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.setDefaultTimeout(600000);
page.on("pageerror", (e) => console.log("pageerror", String(e).slice(0, 300)));
await page.addInitScript(() => {
  const realNow = performance.now.bind(performance);
  const realDate = Date.now.bind(Date);
  const realRaf = window.requestAnimationFrame.bind(window);
  const V = { on: false, t: 0, base: 0, queue: [], id: 1 };
  performance.now = () => (V.on ? V.t : realNow());
  Date.now = () => (V.on ? V.base + V.t : realDate());
  window.requestAnimationFrame = (cb) => {
    if (!V.on) return realRaf(cb);
    V.queue.push(cb);
    return 1e9 + V.id++;
  };
  window.__vclock = {
    start() { V.t = realNow(); V.base = realDate() - V.t; V.on = true; },
    step(dt) {
      V.t += dt * 1000;
      const q = V.queue;
      V.queue = [];
      for (const cb of q) { try { cb(V.t); } catch (e) { console.error(e); } }
      return q.length;
    },
  };
});
await page.goto(`http://127.0.0.1:${PORT}/city?spawn=replay&holiday=off`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityReplay && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__citySky?.(new URLSearchParams(location.search).get("sky") ?? "day"));
await page.evaluate(() => { window.__cityReplay.go(); });
await page.waitForTimeout(4000);
await page.evaluate((from) => { window.__cityReplay.play(); window.__cityReplay.film(null); if (from > 0) window.__cityReplay.seek(from); }, from);
// Let a couple of real frames land the camera, then take the clock.
await page.waitForTimeout(3000);
const total = await page.evaluate(() => window.__cityReplay.debug().total ?? 70);
const to = Number(args.to ?? total + 1.5);
await page.evaluate(() => window.__vclock.start());
// Prime: the first step only collects the loop's pending callback.
await page.evaluate((dt) => window.__vclock.step(dt), 1 / fps);
const n = Math.round((to - from) * fps);
const ui = [];
let last = "";
let redraws = 0;
const t0 = Date.now();
for (let i = 0; i < n; i++) {
  const ran = await page.evaluate((dt) => window.__vclock.step(dt), 1 / fps);
  // A frame identical to the last one is a render that did not land (a new
  // place's shaders still compiling): the clock is held, so wait and draw
  // the same moment again.
  let url = await page.evaluate(() => window.__cityDebug.snapshot(undefined, "image/jpeg"));
  for (let k = 0; k < 6 && url === last; k++) {
    await page.waitForTimeout(1500);
    url = await page.evaluate(() => window.__cityDebug.snapshot(undefined, "image/jpeg"));
    if (url !== last) redraws++;
  }
  last = url;
  writeFileSync(`${OUT}/f${String(i).padStart(4, "0")}.jpg`, Buffer.from(url.split(",")[1], "base64"));
  ui.push(await page.evaluate(() => window.__cityReplay.ui()));
  if (i % 24 === 0) {
    console.log(i, "/", n, ((Date.now() - t0) / 1000).toFixed(0) + "s", "ticks", ran, "redraws", redraws, JSON.stringify(ui[i].name ?? ""));
    writeFileSync(`${OUT}/ui.json`, JSON.stringify(ui));
  }
}
writeFileSync(`${OUT}/ui.json`, JSON.stringify(ui));
console.log("done", n, "frames,", redraws, "redrawn");
await browser.close();
