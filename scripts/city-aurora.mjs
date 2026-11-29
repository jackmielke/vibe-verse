#!/usr/bin/env node
/**
 * city-aurora: photograph Vibe City's Aurora sky from the views that judge it.
 *
 *     node scripts/city-aurora.mjs <outDir> [port=5184] [quality=high]
 *
 * Dev server on the port. Frames come from `__cityDebug.snapshot()`, because
 * page.screenshot() returns white for this canvas under SwiftShader. The
 * aurora is a ray march (src/city/aurora.ts), so each frame is slow here;
 * expect a few minutes.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-aurora";
const PORT = process.argv[3] ?? "5184";
const QUALITY = process.argv[4] ?? "high";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(400000);
page.on("pageerror", (e) => console.log("pageerror", String(e).slice(0, 400)));
page.on("console", (m) => { if (m.type() === "error" && /shader|WebGL|THREE/i.test(m.text())) console.log("console", m.text().slice(0, 600)); });
await page.goto(`http://127.0.0.1:${PORT}/city?spawn=hub&quality=${QUALITY}`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__citySky && !!window.__cityDebug?.snapshot && !!window.__cityLandmarks, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__citySky("aurora"));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (eye, look, fov = 60) => page.evaluate(([eye, look, fov]) => window.__cityLandmarks.shot({ eye, look, fov }), [eye, look, fov]);
const SHOTS = {
  // Over the north sea, the curtains and their reflection together.
  "north-sea": [[0, 14, -170], [0, 70, -900], 70],
  // From a street, between the towers.
  street: [[-21, 2.2, 70], [-21, 40, -200], 66],
  // Looking straight up into the near folds.
  overhead: [[0, 3, 0], [0, 200, -60], 85],
  // The skyline with the sky behind it.
  skyline: [[-150, 30, 150], [40, 60, -60], 60],
  // Up high, a plane's view, to see the layers separate.
  high: [[120, 160, 120], [-60, 200, -700], 70],
};
const only = process.argv.slice(5);
for (const [name, [eye, at, fov]] of Object.entries(SHOTS)) {
  if (only.length && !only.includes(name)) continue;
  await shot(eye, at, fov);
  await page.waitForTimeout(3000);
  await snap(name);
}
await browser.close();
