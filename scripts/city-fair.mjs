#!/usr/bin/env node
/**
 * city-fair: photograph Vibe '64 (the World's Fair on The Wilds) by day and
 * night, ride the monorail and the Saucer Spire's lift, catch the puppet
 * show and walk Builders' Row. Dev server on 5184.
 *
 *     node scripts/city-fair.mjs <outDir> [views|ride|show|halls|phone]
 *
 * Frames come through `__cityDebug.snapshot()` (page.screenshot() is blank
 * under SwiftShader). The fair runs on the wall clock, so `__cityFair.freeze`
 * and `seek` stand in for waiting.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-fair";
const modes = process.argv.slice(3);
const want = (m) => modes.length === 0 || modes.includes(m);
const phone = modes.includes("phone");
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(600000);
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
page.on("console", (m) => { if (/\[fair\]/.test(m.text()) || (m.type() === "error" && /fair|shader|THREE|WebGL/i.test(m.text()))) { errors++; console.log("console", m.text().slice(0, 400)); } });
await page.goto("http://127.0.0.1:5184/city?spawn=fair&holiday=off", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityFair && !!window.__cityDebug?.snapshot && !!window.__cityLandmarks, null, { polling: 1000 });
await page.waitForTimeout(8000);
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (s) => page.evaluate((s) => window.__cityLandmarks.shot(s), s);
const C = [590, 252];
const Y = 2.6;
const views = [
  ["gate", { eye: [528, 6, 196], look: [574, 10, 240], fov: 60 }],
  ["orbitron", { eye: [C[0] + 30, 7, C[1] + 22], look: [C[0], 13, C[1]], fov: 60 }],
  ["aerial", { eye: [C[0] - 120, 90, C[1] - 110], look: [C[0], 0, C[1]], fov: 50 }],
  ["builders-row", { eye: [C[0] + 6, 5, C[1] - 16], look: [C[0], 4, C[1] - 42], fov: 70 }],
  ["space", { eye: [C[0] + 12, 6, C[1] - 6], look: [C[0] + 40, 6, C[1] + 22], fov: 62 }],
  ["theatre", { eye: [C[0], 4.5, C[1] + 20], look: [C[0], 6, C[1] + 40], fov: 55 }],
  ["spire", { eye: [C[0] - 18, 6, C[1] + 16], look: [C[0] - 42, 24, C[1] - 3], fov: 60 }],
  ["from-bridge", { eye: [420, 14, 180], look: [590, 10, 252], fov: 50 }],
];
if (want("views") || phone) {
  for (const sky of ["day", "night"]) {
    await page.evaluate((n) => window.__citySky(n), sky);
    await page.waitForTimeout(3000);
    for (const [name, v] of views) {
      if (sky === "night" && !["gate", "orbitron", "aerial", "builders-row"].includes(name)) continue;
      await shot(v);
      await page.waitForTimeout(2500);
      await snap(`${sky}-${name}`);
    }
  }
  await page.evaluate(() => window.__citySky("day"));
}
if (want("show")) {
  // Freeze on the raid: Inspector Stamp up and talking.
  const t = await page.evaluate(() => { const s = window.__cityFair.debug().show; const now = window.__cityFair.debug().clock; return now - s.t + 50; });
  await page.evaluate((t) => window.__cityFair.freeze(t), t);
  await page.evaluate(() => window.__cityFair.go("puppets"));
  await shot({ eye: [C[0] + 3, 4.4, C[1] + 28], look: [C[0], 5.4, C[1] + 40], fov: 45 });
  await page.waitForTimeout(6000);
  console.log("show ui", JSON.stringify(await page.evaluate(() => window.__cityFair.ui())));
  await snap("show-raid");
  await page.evaluate((t) => window.__cityFair.freeze(t - 40), t);
  await page.waitForTimeout(5000);
  await snap("show-open");
  await page.evaluate(() => window.__cityFair.freeze(null));
}
if (want("halls")) {
  for (const i of [1, 2, 3]) {
    const v = await page.evaluate((i) => {
      // Camera in the doorway of hall i, looking in.
      return i;
    }, i);
    void v;
  }
  await page.evaluate(() => window.__cityFair.go("pavilions"));
  await page.waitForTimeout(3000);
  await shot(null);
  await page.waitForTimeout(2500);
  await snap("halls-player");
}
if (want("ride")) {
  await shot(null);
  await page.evaluate(() => window.__cityFair.go("monorail"));
  await page.waitForTimeout(3000);
  console.log("kiosk", JSON.stringify(await page.evaluate(() => window.__cityFair.ui().near)));
  await page.evaluate(() => window.__cityFair.board("monorail"));
  await page.evaluate(() => window.__cityFair.seek(28));
  await page.waitForTimeout(5000);
  console.log("riding", JSON.stringify(await page.evaluate(() => ({ ui: window.__cityFair.ui().riding, d: window.__cityFair.debug() }))));
  await snap("ride-monorail");
  await page.evaluate(() => window.__cityFair.seek(60));
  await page.waitForTimeout(4000);
  console.log("after lap", JSON.stringify(await page.evaluate(() => window.__cityFair.ui().riding)));
  await page.evaluate(() => window.__cityFair.go("spire"));
  await page.waitForTimeout(2000);
  await page.evaluate(() => window.__cityFair.board("lift"));
  await page.evaluate(() => window.__cityFair.seek(8));
  await page.waitForTimeout(5000);
  console.log("deck", JSON.stringify(await page.evaluate(() => ({ ui: window.__cityFair.ui(), p: window.__cityDebug?.player?.() }))));
  await snap("spire-deck");
}
console.log("errors", errors);
await browser.close();
process.exit(errors ? 1 : 0);
