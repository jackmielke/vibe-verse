#!/usr/bin/env node
/**
 * city-radio: photograph VIBE FM 88.8 off Vibe City's south-west beach, then
 * tune in at the desk and check the studio reacts (ON AIR, ticker, board).
 *
 *     node scripts/city-radio.mjs <outDir> [quick]
 *
 * Needs a dev server (`npx vite --port 5184 --strictPort --host 127.0.0.1`).
 * Frames come through `__cityDebug.snapshot()` (page.screenshot() is blank
 * under SwiftShader). `quick` skips the night shots.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-radio";
const QUICK = process.argv.includes("quick");
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(300000);
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
page.on("console", (m) => { if (m.type() === "error" && /radio|vibefm|shader|THREE/i.test(m.text())) { errors++; console.log("console", m.text().slice(0, 300)); } });
await page.goto("http://127.0.0.1:5184/city?spawn=radio&holiday=off", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityRadio && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay(true));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (v) => page.evaluate((v) => window.__cityShot(v ? () => v : null), v);
const C = [-240, 240];
const at = (x, y, z) => [C[0] + x, y, C[1] + z];
const views = [
  ["from-city", { eye: [-196, 9, 176], look: at(-6, 14, 0), fov: 50 }],
  ["aerial", { eye: at(45, 38, -45), look: at(-4, 4, 2), fov: 52 }],
  ["boardwalk", { eye: [-178, 3.4, 178], look: at(4, 4, -4), fov: 58 }],
  ["front", { eye: at(15, 3.8, -4), look: at(0, 4, 0), fov: 60 }],
  ["inside", { eye: at(3, 3.9, 3.5), look: at(-6, 3.6, -0.5), fov: 66 }],
  ["board", { eye: at(-1, 4.6, 0), look: at(-8, 5.0, 0), fov: 55 }],
  ["mast", { eye: at(10, 3, 20), look: at(-15, 30, 9), fov: 62 }],
];
await shot(null);
await page.evaluate(() => window.__cityRadio.spawn());
await page.waitForTimeout(3000);
await snap("spawn");
for (const [name, v] of views) {
  await shot(v);
  await page.waitForTimeout(2500);
  await snap(name);
}
await shot(null);
console.log("before", JSON.stringify(await page.evaluate(() => window.__cityRadio.debug())));
// Walk into the studio and up to the desk, then tune in.
const desk = await page.evaluate(() => window.__cityRadio.desk());
await page.evaluate(([x, y, z]) => window.__cityWarp(x, y, z), desk);
await page.waitForTimeout(4000);
const tune = page.getByRole("button", { name: /Tune VIBE FM/ });
console.log("tune button", await tune.count());
if (await tune.count()) await tune.first().click();
await page.waitForTimeout(12000);
console.log("fm", JSON.stringify(await page.evaluate(() => window.__vibefm)));
console.log("after", JSON.stringify(await page.evaluate(() => window.__cityRadio.debug())));
await shot(views[4][1]);
await page.waitForTimeout(2500);
await snap("inside-on-air");
// The board with a busy day on it, since the sandbox cannot fetch the real one.
await page.evaluate(() => window.__cityRadio.showToday({ day: "2026-12-04", visits: 1843, guests: 212, crashes: 977, explosions: 341, jetCrashes: 58, landings: 23, races: 146, wishes: 37, busiest: "city", worlds: [{ key: "city", n: 900 }], live: true }));
await shot(views[5][1]);
await page.waitForTimeout(2500);
await snap("board-live");
await shot(views[3][1]);
await page.waitForTimeout(2500);
await snap("front-on-air");
await shot(null);
// The car radio: the page says "in a car" the same way when you take the wheel.
await page.evaluate(() => window.dispatchEvent(new CustomEvent("vibefm:car", { detail: { on: true } })));
await page.waitForTimeout(6000);
console.log("car strip", await page.locator("text=88.8").count(), JSON.stringify(await page.evaluate(() => window.__vibefm?.caption)));
await page.evaluate(() => window.dispatchEvent(new CustomEvent("vibefm:car", { detail: { on: false } })));
if (!QUICK) {
  await page.evaluate(() => window.__cityDay(false));
  await page.waitForTimeout(6000);
  for (const [name, v] of [views[0], views[1], views[3]]) {
    await shot(v);
    await page.waitForTimeout(3000);
    await snap(`${name}-night`);
  }
}
console.log(errors ? `${errors} errors` : "no errors");
await browser.close();
