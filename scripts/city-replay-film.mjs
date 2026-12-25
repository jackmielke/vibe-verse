#!/usr/bin/env node
/**
 * city-replay-film: film the Build Replay frame by frame. The replay is held
 * on `__cityReplay.film(dt)`, so every frame is exactly 1/FPS of replay time
 * whatever SwiftShader manages, sparkles included. Stitch with ffmpeg.
 *
 *     node scripts/city-replay-film.mjs <outDir> [from=2] [to=20] [fps=12] [w=960] [h=540]
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const args = Object.fromEntries(process.argv.slice(3).map((a) => a.split("=")));
const OUT = process.argv[2] ?? "/tmp/city-replay-film";
const from = Number(args.from ?? 2), to = Number(args.to ?? 20), fps = Number(args.fps ?? 12);
const W = Number(args.w ?? 960), H = Number(args.h ?? 540);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.setDefaultTimeout(600000);
page.on("pageerror", (e) => console.log("pageerror", String(e).slice(0, 300)));
await page.goto("http://127.0.0.1:5184/city?spawn=replay&holiday=off", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityReplay && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__citySky?.(new URLSearchParams(location.search).get("sky") ?? "day"));
await page.evaluate(() => { window.__cityReplay.go(); });
await page.waitForTimeout(2000);
await page.evaluate((from) => { window.__cityReplay.play(); window.__cityReplay.film(0); window.__cityReplay.seek(from); }, from);
await page.waitForTimeout(3000);
const n = Math.round((to - from) * fps);
const t0 = Date.now();
for (let i = 0; i < n; i++) {
  await page.evaluate((dt) => new Promise((res) => { window.__cityReplay.film(dt); requestAnimationFrame(() => res(null)); }), 1 / fps);
  // snapshot() renders and reads back in one go (a plain toDataURL of this
  // canvas is black: it does not keep its drawing buffer).
  const url = await page.evaluate(() => window.__cityDebug.snapshot());
  writeFileSync(`${OUT}/f${String(i).padStart(4, "0")}.png`, Buffer.from(url.split(",")[1], "base64"));
  if (i % 20 === 0) console.log(i, "/", n, ((Date.now() - t0) / 1000).toFixed(0) + "s", JSON.stringify(await page.evaluate(() => window.__cityReplay.ui().name)));
}
await browser.close();
