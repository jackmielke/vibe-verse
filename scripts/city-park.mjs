#!/usr/bin/env node
/**
 * city-park: photograph Vibe Park (the island, Hypernova, Sky Drop, Star
 * Swing) and ride Hypernova in the front seat. Dev server on 5184.
 *
 *     node scripts/city-park.mjs <outDir> [views|ride|watch|drop|swing|phone]
 *
 * Frames come through `__cityDebug.snapshot()` (page.screenshot() is blank
 * under SwiftShader). Every ride runs on the park's clock, and
 * `__cityPark.freeze(tau)` pins it, since a train crosses the loop between
 * two SwiftShader frames.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-park";
const modes = process.argv.slice(3);
const want = (m) => modes.length === 0 || modes.includes(m);
const phone = modes.includes("phone");
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(600000);
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
page.on("console", (m) => { if (m.type() === "error" && /park|shader|THREE|WebGL/i.test(m.text())) { errors++; console.log("console", m.text().slice(0, 400)); } });
await page.goto("http://127.0.0.1:5184/city?spawn=park&holiday=off", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityPark && !!window.__cityDebug?.snapshot && !!window.__cityLandmarks, null, { polling: 1000 });
await page.waitForTimeout(8000);
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (s) => page.evaluate((s) => window.__cityLandmarks.shot(s), s);
const freeze = (t, k) => page.evaluate(([t, k]) => window.__cityPark.freeze(t, k), [t, k]);
console.log("debug", JSON.stringify(await page.evaluate(() => window.__cityPark.debug())));
const X = 285, Z = 325, Y = 3;
const views = [
  ["aerial", { eye: [X - 150, 120, Z - 170], look: [X, 10, Z], fov: 50 }],
  ["from-bridge", { eye: [190, 12, 182], look: [X, 25, Z], fov: 60 }],
  ["gate", { eye: [198, Y + 4, 240], look: [198, Y + 6, 275], fov: 60 }],
  ["plaza", { eye: [X - 90, Y + 6, Z - 30], look: [X, Y + 20, Z], fov: 62 }],
  ["loop", { eye: [X + 40, Y + 8, Z + 10], look: [X + 72, Y + 14, Z + 28], fov: 60 }],
  ["drop-swing", { eye: [X - 30, Y + 10, Z + 10], look: [X - 72, Y + 20, Z + 20], fov: 62 }],
  ["lift", { eye: [X + 10, Y + 4, Z - 30], look: [X + 45, Y + 30, Z - 55], fov: 64 }],
];
if (want("views") || phone) {
  await freeze(40);
  for (const sky of phone ? ["day"] : ["day", "sunset", "night"]) {
    await page.evaluate((n) => window.__citySky(n), sky);
    await page.waitForTimeout(3000);
    for (const [name, v] of views) {
      if (sky !== "day" && !["aerial", "plaza", "loop"].includes(name)) continue;
      await shot(v);
      await page.waitForTimeout(2500);
      await snap(`${sky}-${name}`);
    }
  }
  await page.evaluate(() => window.__citySky("day"));
  await shot(null);
  await freeze(null);
}
if (want("ride") || want("watch")) {
  await shot(null);
  await page.evaluate(() => window.__cityPark.go("coaster"));
  await freeze(3);
  await page.waitForTimeout(3000);
  console.log("ui", JSON.stringify(await page.evaluate(() => window.__cityPark.ui())));
  await page.evaluate(() => window.__cityPark.act());
  await page.waitForTimeout(1500);
  console.log("riding", JSON.stringify(await page.evaluate(() => window.__cityPark.ui())));
  if (!want("ride")) await page.evaluate(() => window.__cityPark.view());
  const lap = await page.evaluate(() => window.__cityPark.debug());
  const stops = [["station", 4], ["lift", 19], ["crest", 28.6], ["drop", 34.6], ["loop-in", 38], ["loop-top", 39.4], ["turn", 42.6], ["roll", 44.4], ["camel", 47], ["helix", 55], ["brakes", 63]];
  for (const [name, t] of stops) {
    await freeze(t);
    await page.waitForTimeout(3500);
    await snap(`${want("ride") ? "pov" : "watch"}-${name}`);
  }
  if (want("ride") && want("watch")) {
    await page.evaluate(() => window.__cityPark.view());
    for (const [name, t] of [["loop", 39.4], ["roll", 44.4], ["helix", 55]]) {
      await freeze(t);
      await page.waitForTimeout(3500);
      await snap(`watch-${name}`);
    }
  }
  // Finish the lap: the next lap's start puts you back on the platform.
  await freeze(lap.lapTime + 2);
  await page.waitForTimeout(3000);
  console.log("after", JSON.stringify(await page.evaluate(() => window.__cityPark.ui())));
  await freeze(null);
}
for (const [mode, kind, times] of [["drop", "drop", [3, 24, 40.5, 42]], ["swing", "swing", [3, 22, 34]]]) {
  if (!want(mode)) continue;
  await page.evaluate((k) => window.__cityPark.go(k), kind);
  await freeze(2, kind);
  await page.waitForTimeout(3000);
  await page.evaluate(() => window.__cityPark.act());
  await page.waitForTimeout(1000);
  console.log(mode, JSON.stringify(await page.evaluate(() => window.__cityPark.ui())));
  for (const t of times) {
    await freeze(t, kind);
    await page.waitForTimeout(3500);
    await snap(`${mode}-${t}`);
  }
  await page.evaluate(() => window.__cityPark.hop());
  await freeze(null);
}
console.log("errors", errors);
await browser.close();
process.exit(errors ? 1 : 0);
