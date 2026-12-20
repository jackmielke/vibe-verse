#!/usr/bin/env node
/**
 * city-marina: photograph Vibe Marina, the Mielke Way, the Vibe Spaceport and
 * Planet Nova, and fly the Starliner there. Dev server on 5184.
 *
 *     node scripts/city-marina.mjs <outDir> [views|boat|flight|nova]
 *
 * Frames come through `__cityDebug.snapshot()`. The flight is a pure function
 * of its clock, so `__citySpaceport.seek(t)` stands in for waiting.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-marina";
const modes = process.argv.slice(3);
const want = (m) => modes.length === 0 || modes.includes(m);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(600000);
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
page.on("console", (m) => { if (m.type() === "error" && /marina|spaceport|shader|THREE|WebGL/i.test(m.text())) { errors++; console.log("console", m.text().slice(0, 400)); } });
await page.goto("http://127.0.0.1:5184/city?spawn=marina&holiday=off", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__citySpaceport && !!window.__cityDebug?.snapshot && !!window.__cityLandmarks, null, { polling: 1000 });
await page.waitForTimeout(8000);
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (s) => page.evaluate((s) => window.__cityLandmarks.shot(s), s);
const views = [
  ["aerial", { eye: [120, 120, -160], look: [250, 0, -300], fov: 55 }],
  ["plaza", { eye: [176, 4, -192], look: [220, 3, -270], fov: 60 }],
  ["transom", { eye: [262, 3.2, -344], look: [262, 1.6, -333], fov: 50 }],
  ["mielke-side", { eye: [246, 5, -318], look: [262, 2.5, -327], fov: 50 }],
  ["mielke-quarter", { eye: [276, 9, -312], look: [262, 3, -330], fov: 55 }],
  ["club", { eye: [250, 8, -320], look: [275, 4, -365], fov: 60 }],
  ["lighthouse", { eye: [320, 8, -210], look: [298, 8, -240], fov: 55 }],
  ["spaceport", { eye: [300, 30, -330], look: [355, 6, -395], fov: 55 }],
  ["nova-far", { eye: [60, 260, -420], look: [60, 280, -660], fov: 55 }],
];
const sky = async (n) => { await page.evaluate((n) => window.__citySky?.(n), n); await page.waitForTimeout(2500); };
if (want("views")) {
  for (const s of ["day", "sunset", "night"]) {
    await sky(s);
    for (const [name, v] of views) {
      if (s !== "day" && !["aerial", "transom", "spaceport", "lighthouse"].includes(name)) continue;
      await shot(v);
      await page.waitForTimeout(2500);
      await snap(`${s}-${name}`);
    }
  }
  await sky("day");
}
if (want("boat")) {
  await shot(null);
  console.log("boats", JSON.stringify(await page.evaluate(() => window.__cityLandmarks.boat?.())));
}
if (want("flight")) {
  await shot(null);
  await page.evaluate(() => window.__citySpaceport.go("spaceport"));
  await page.waitForTimeout(3000);
  console.log("gate ui", JSON.stringify(await page.evaluate(() => window.__citySpaceport.ui())));
  for (const t of [3, 8, 14, 22, 29, 34]) {
    await page.evaluate((t) => window.__citySpaceport.seek(t), t);
    await page.waitForTimeout(4000);
    console.log("t", t, JSON.stringify(await page.evaluate(() => ({ s: window.__citySpaceport.state(), ui: window.__citySpaceport.ui() }))));
    await snap(`flight-${String(t).padStart(2, "0")}`);
  }
  await page.evaluate(() => window.__citySpaceport.seek(40));
  await page.waitForTimeout(5000);
  console.log("landed", JSON.stringify(await page.evaluate(() => ({ s: window.__citySpaceport.state(), p: window.__cityDebug?.player?.() }))));
}
if (want("nova")) {
  await shot(null);
  await page.evaluate(() => window.__citySpaceport.go("nova"));
  await page.waitForTimeout(3000);
  for (const [name, v] of [
    ["nova-plaza", { eye: [60, 305, -615], look: [60, 306, -660], fov: 62 }],
    ["nova-ship", { eye: [40, 310, -650], look: [60, 308, -636], fov: 55 }],
    ["nova-above", { eye: [180, 380, -560], look: [60, 290, -660], fov: 55 }],
  ]) {
    await shot(v);
    await page.waitForTimeout(3000);
    await snap(name);
  }
  console.log("nova player", JSON.stringify(await page.evaluate(() => ({ p: window.__cityDebug?.player?.(), ui: window.__citySpaceport.ui() }))));
}
console.log("errors", errors);
await browser.close();
process.exit(errors ? 1 : 0);
