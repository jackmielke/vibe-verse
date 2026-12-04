#!/usr/bin/env node
/**
 * city-isles-shot: photograph the four sky islands, the Cloud Bounce Kingdom
 * and Placida from fixed cameras, for judging how they read.
 *
 *     node scripts/city-isles-shot.mjs <outDir> [only,names]
 *
 * Needs a dev server on 5184. Frames come through `__cityDebug.snapshot()`.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-isles";
const ONLY = process.argv[3] ? process.argv[3].split(",") : null;
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1100, height: 640 } });
page.setDefaultTimeout(400000);
page.on("pageerror", (e) => console.log("pageerror", String(e).slice(0, 300)));
await page.goto(`http://127.0.0.1:5184/city?spawn=island&holiday=off`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityLandmarks && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay?.(true));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const views = [
  ["lone-tree", { eye: [-110, 70, 160], look: [-140, 56, 130], fov: 55 }],
  ["crystal", { eye: [-200, 105, 20], look: [-240, 88, -20], fov: 55 }],
  ["shrine", { eye: [-115, 130, -150], look: [-140, 116, -180], fov: 55 }],
  ["grove", { eye: [62, 92, -205], look: [40, 81, -230], fov: 55 }],
  ["placida", { eye: [200, 70, -315], look: [140, 5, -400], fov: 50 }],
  ["lone-tree-close", { eye: [-128, 57.5, 140], look: [-140, 55.5, 128], fov: 60 }],
  ["grove-fall", { eye: [70, 75, -195], look: [47, 72, -220], fov: 60 }],
  ["crown", { eye: [338, 344, -22], look: [328, 340, -36], fov: 60 }],
  ["climb", { eye: [375, 290, 30], look: [330, 300, -30], fov: 60 }],
];
for (const [name, v] of views) {
  if (ONLY && !ONLY.includes(name)) continue;
  await page.evaluate((v) => window.__cityLandmarks.shot(v), v);
  await page.waitForTimeout(6000);
  await snap(name);
}
await browser.close();
