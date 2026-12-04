#!/usr/bin/env node
/**
 * city-zoo: photograph the Vibe Safari and ride the jeep. Dev server on 5184.
 *
 *     node scripts/city-zoo.mjs <outDir> [views|ride|golden|feed]...
 *
 * Frames come through `__cityDebug.snapshot()` (page.screenshot() is blank
 * under SwiftShader). `?golden` stands the Golden Giraffe out whatever the clock.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-zoo";
const ONLY = process.argv.slice(3);
const want = (k) => !ONLY.length || ONLY.includes(k);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(400000);
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
page.on("console", (m) => { if (m.type() === "error" && /zoo|shader|THREE|WebGL/i.test(m.text())) { errors++; console.log("console", m.text().slice(0, 400)); } });
await page.goto("http://127.0.0.1:5184/city?spawn=zoo&golden&holiday=off", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityZoo && !!window.__cityDebug?.snapshot && !!window.__cityLandmarks, null, { polling: 1000 });
await page.waitForTimeout(10000);
await page.evaluate(() => window.__cityDay?.(true));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (s) => page.evaluate((s) => window.__cityLandmarks.shot(s), s);
const A = [300, -160];
// y is above the island's turf (GY = 3.4), not above the sea.
const at = (x, y, z) => [A[0] + x, y + 1.8, A[1] + z];
const sea = (x, y, z) => [A[0] + x, y, A[1] + z];
const ui = async (label) => console.log(label, JSON.stringify(await page.evaluate(() => window.__cityZoo.ui())));

if (want("views")) {
  const views = [
    ["shore", { eye: sea(-62, 2.2, -72), look: sea(-30, 2.5, -40), fov: 55 }],
    ["shore2", { eye: sea(80, 3.5, 30), look: sea(40, 3, 10), fov: 55 }],
    ["aerial", { eye: at(-110, 70, 70), look: at(0, 0, -5), fov: 50 }],
    ["gate", { eye: at(-92, 4.5, 20), look: at(-60, 5, 20), fov: 55 }],
    ["giraffes", { eye: at(-46, 5, -16), look: at(-28, 3.5, -34), fov: 55 }],
    ["waterhole", { eye: at(-18, 6, -50), look: at(4, 1.5, -30), fov: 55 }],
    ["lions", { eye: at(56, 6, 4), look: at(36, 3, -6), fov: 50 }],
    ["plains", { eye: at(46, 5, 46), look: at(16, 1.5, 32), fov: 58 }],
    ["zebras", { eye: at(-30, 4, 54), look: at(-6, 1, 36), fov: 55 }],
  ];
  await shot(null);
  await snap("spawn");
  for (const [name, v] of views) {
    await shot(v);
    await page.waitForTimeout(3000);
    await snap(name);
  }
  await shot(null);
}
if (want("golden")) {
  const g = await page.evaluate(() => window.__cityZoo.golden());
  console.log("golden", JSON.stringify(g));
  const [x, , z] = g.at;
  await shot({ eye: [x + 9, 4, z + 9], look: [x, 3, z], fov: 50 });
  await page.waitForTimeout(3000);
  await snap("golden");
  await shot(null);
}
if (want("ride")) {
  await page.evaluate(() => window.__cityZoo.resetLog());
  const j = await page.evaluate(() => window.__cityZoo.jeep());
  await page.evaluate(([x, z]) => window.__cityWarp(x + 300 - 2, 2.2, z - 160), [j.mine.x, j.mine.z]);
  await page.waitForTimeout(3000);
  await ui("at-jeep");
  await page.keyboard.press("KeyE");
  await page.waitForTimeout(4000);
  await ui("riding");
  await snap("ride-start");
  for (const [u, name] of [[0.12, "ride-giraffes"], [0.28, "ride-waterhole"], [0.45, "ride-lions"], [0.75, "ride-zebras"]]) {
    await page.evaluate((u) => window.__cityZoo.seekRide(u), u);
    await page.waitForTimeout(5000);
    await page.keyboard.press("KeyE");
    await page.waitForTimeout(2500);
    await ui(name);
    await snap(name);
  }
  console.log("log", JSON.stringify(await page.evaluate(() => window.__cityZoo.log())));
  await page.evaluate(() => window.__cityZoo.seekRide(0.995));
  await page.waitForTimeout(15000);
  await ui("after");
  console.log("pos", JSON.stringify(await page.evaluate(() => window.__cityPos?.())));
}
if (want("feed")) {
  // Up the tower and feed a giraffe.
  await page.evaluate(([x, y, z]) => window.__cityWarp(x, y, z), at(-34, 6.2, -14));
  await page.waitForTimeout(3000);
  await ui("tower");
  await page.keyboard.press("KeyE");
  await page.waitForTimeout(20000);
  await shot({ eye: at(-30, 7.5, -8), look: at(-34, 5, -18), fov: 55 });
  await page.waitForTimeout(3000);
  await snap("feed");
  await shot(null);
}
console.log("errors", errors);
await browser.close();
