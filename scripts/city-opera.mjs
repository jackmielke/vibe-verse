#!/usr/bin/env node
/**
 * city-opera: photograph the Vibe Opera House off Vibe City's south shore and
 * check the Concert Hall's programme and seat.
 *
 *     node scripts/city-opera.mjs <outDir> [christmas]
 *
 * Needs a dev server (`npx vite --port 5184 --strictPort --host 127.0.0.1`).
 * Shoots the harbour view, the causeway and the hall through
 * `__cityDebug.snapshot()` (page.screenshot() is blank under SwiftShader),
 * by day and by night, then takes a seat and prints `__cityOpera.ui()`.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-opera";
const XMAS = process.argv[3] === "christmas";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(300000);
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
page.on("console", (m) => { if (m.type() === "error" && /opera|shader|THREE/i.test(m.text())) { errors++; console.log("console", m.text().slice(0, 300)); } });
await page.goto(`http://127.0.0.1:5184/city?spawn=opera${XMAS ? "&holiday=christmas" : "&holiday=off"}`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityOpera && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay(true));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (s) => page.evaluate((s) => window.__cityLandmarks.shot(s), s);
await page.evaluate(() => window.__cityOpera.spawn());
await page.waitForTimeout(3000);
console.log("ui", JSON.stringify(await page.evaluate(() => window.__cityOpera.ui())));
await snap("hall-back");
await page.keyboard.press("KeyE");
await page.waitForTimeout(2500);
console.log("seated", JSON.stringify(await page.evaluate(() => window.__cityOpera.ui())));
await snap("seat");
await page.keyboard.press("KeyE");
const views = [
  ["harbour", { eye: [30, 34, 345], look: [-60, 10, 258], fov: 50 }],
  ["causeway", { eye: [-60, 4.5, 196], look: [-60, 16, 262], fov: 60 }],
  ["from-city", { eye: [-20, 60, 120], look: [-60, 6, 255], fov: 50 }],
  ["side", { eye: [-150, 22, 270], look: [-60, 12, 262], fov: 50 }],
];
for (const [name, v] of views) {
  await shot(v);
  await page.waitForTimeout(2500);
  await snap(name);
}
await page.evaluate(() => window.__cityDay(false));
await page.waitForTimeout(6000);
await shot(views[0][1]);
await page.waitForTimeout(2500);
await snap("harbour-night");
console.log(errors ? `${errors} errors` : "no errors");
await browser.close();
