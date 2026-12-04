#!/usr/bin/env node
/**
 * city-heights: photograph Vibe Heights (the apartment tower in /city) and
 * ride its elevator: lobby to the Sky Deck and back, then a show home tour
 * and back down. Dev server on 5184.
 *
 *     node scripts/city-heights.mjs <outDir> [views|ride|home|night]...
 *
 * City frames come through `__cityDebug.snapshot()` and the home's through
 * `__apt.snapshot()` (page.screenshot() is blank under SwiftShader).
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-heights";
const ONLY = process.argv.slice(3);
const want = (k) => !ONLY.length || ONLY.includes(k);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(600000);
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
page.on("console", (m) => { if (m.type() === "error" && /heights|shader|THREE|WebGL|apartment/i.test(m.text())) { errors++; console.log("console", m.text().slice(0, 400)); } });
await page.goto("http://127.0.0.1:5184/city?spawn=heights&holiday=off&returning", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityHeights && !!window.__cityDebug?.snapshot && !!window.__cityLandmarks, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay?.(true));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (s) => page.evaluate((s) => window.__cityShot(s ? () => s : null), s);
const C = [40, 40];
const at = (x, y, z) => [C[0] + x, y, C[1] + z];
const state = async (label) => console.log(label, JSON.stringify(await page.evaluate(() => window.__cityHeights.state())));
const warp = (x, y, z) => page.evaluate(([x, y, z]) => window.__cityWarp(x, y, z), [x, y, z]);

if (want("views")) {
  const views = [
    ["aerial", { eye: at(110, 80, -150), look: at(0, 60, 0), fov: 50 }],
    ["street", { eye: at(-14, 2, -26), look: at(0, 20, -8), fov: 62 }],
    ["entrance", { eye: at(-2, 2.2, -22), look: at(0, 3.5, -10), fov: 60 }],
    ["lobby", { eye: at(-9, 3.2, -8.5), look: at(2, 2.2, 8), fov: 68 }],
    ["elevators", { eye: at(0, 2.0, 2), look: at(0, 2.0, 12), fov: 64 }],
    ["desk", { eye: at(1, 2.0, -5), look: at(9, 1.6, 1), fov: 60 }],
    ["lounge", { eye: at(-2, 2.4, 6), look: at(-9, 1.6, -1), fov: 62 }],
    ["deck", { eye: at(6, 150, -9), look: at(-2, 146, 4), fov: 66 }],
    ["crown", { eye: at(-40, 150, -60), look: at(0, 135, 0), fov: 50 }],
  ];
  for (const [name, v] of views) {
    await shot(v);
    await page.waitForTimeout(2500);
    await snap(name);
  }
  await shot(null);
}

if (want("night")) {
  await page.evaluate(() => window.__cityNight?.(true));
  for (const [name, v] of [
    ["night-aerial", { eye: at(-120, 100, -150), look: at(0, 60, 0), fov: 50 }],
    ["night-street", { eye: at(-14, 2, -40), look: at(0, 18, -8), fov: 62 }],
    ["night-lobby", { eye: at(-9, 3.2, -8.5), look: at(2, 2.2, 8), fov: 68 }],
  ]) {
    await shot(v);
    await page.waitForTimeout(3000);
    await snap(name);
  }
  await shot(null);
  await page.evaluate(() => window.__cityDay?.(true));
}

if (want("ride")) {
  await warp(...at(-3.2, 0.5, 9.8));
  await page.waitForTimeout(3000);
  console.log("near", JSON.stringify(await page.evaluate(() => window.__cityHeights.near())));
  await page.evaluate(() => window.__cityHeights.open("lift"));
  await page.waitForTimeout(1500);
  await state("panel");
  await page.evaluate(() => window.__cityHeights.go("deck"));
  await page.waitForTimeout(1200);
  await state("riding");
  await page.waitForTimeout(6000);
  await state("after");
  const pos = await page.evaluate(() => window.__cityDebug.camPose());
  console.log("player after deck ride", pos.px ?? "", JSON.stringify(pos).slice(0, 200));
  await page.waitForTimeout(3000);
  await snap("arrived-deck");
  await page.evaluate(() => window.__cityHeights.go("lobby"));
  await page.waitForTimeout(8000);
  await state("back");
  await snap("arrived-lobby");
}

if (want("home")) {
  await warp(...at(3.2, 0.5, 9.8));
  await page.waitForTimeout(2500);
  for (const tier of ["penthouse", "studio"]) {
    await page.evaluate((t) => window.__cityHeights.go(t), tier);
    await page.waitForTimeout(5000);
    await page.waitForFunction(() => !!window.__apt?.snapshot, null, { polling: 500, timeout: 120000 });
    await page.waitForTimeout(6000);
    await state(`home-${tier}`);
    for (const [name, m, v] of [["arrive", null, null], ["walk", "walk", [0.5, 0.25, 4.2]], ["dollhouse", "decorate", [0.6, 0.92, tier === "penthouse" ? 19 : 11]]]) {
      if (m) await page.evaluate(([m, v]) => { window.__apt.mode(m); window.__apt.view(...v); }, [m, v]);
      await page.waitForTimeout(2500);
      const url = await page.evaluate(() => window.__apt.snapshot(1280, 760));
      writeFileSync(`${OUT}/home-${tier}-${name}.jpg`, Buffer.from(url.split(",")[1], "base64"));
      console.log("→", `home-${tier}-${name}`);
    }
    await page.evaluate(() => window.__cityHeights.leave());
    await page.waitForTimeout(9000);
    await state(`left-${tier}`);
  }
  await snap("after-home");
}

console.log("errors", errors);
await browser.close();
process.exit(errors ? 1 : 0);
