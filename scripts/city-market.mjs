#!/usr/bin/env node
/**
 * city-market: photograph the Night Market by day and by night, put on the
 * gloves, clap, let lanterns go. Dev server on 5184.
 *
 *     node scripts/city-market.mjs <outDir> [phone]
 *
 * Frames come through `__cityDebug.snapshot()` (page.screenshot() is blank
 * under SwiftShader). `__cityMarket.night(true|false|null)` pins the look.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-market";
const phone = process.argv.includes("phone");
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(600000);
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
page.on("console", (m) => { if (m.type() === "error" && /market|shader|THREE|WebGL/i.test(m.text())) { errors++; console.log("console", m.text().slice(0, 400)); } });
await page.goto("http://127.0.0.1:5184/city?spawn=market&holiday=off", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityMarket && !!window.__cityDebug?.snapshot && !!window.__cityLandmarks, null, { polling: 1000 });
await page.waitForTimeout(8000);
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (s) => page.evaluate((s) => window.__cityLandmarks.shot(s), s);
const M = [-120, -40];
const at = (x, y, z) => [M[0] + x, y, M[1] + z];
const views = [
  ["street", { eye: at(0, 3.2, 26), look: at(0, 3, 0), fov: 60 }],
  ["aisle", { eye: at(0, 2.2, 10), look: at(0, 2, -8), fov: 65 }],
  ["aerial", { eye: at(-28, 30, 30), look: at(0, 0, -2), fov: 50 }],
];
for (const mode of ["day", "night"]) {
  await page.evaluate((n) => { window.__citySky(n ? "night" : "day"); window.__cityMarket.night(n); }, mode === "night");
  await page.waitForTimeout(3000);
  for (const [name, v] of views) {
    await shot(v);
    await page.waitForTimeout(2500);
    await snap(`${mode}-${name}`);
  }
}
// Night: walk to the glove stall, put them on, release lanterns, clap.
await shot(null);
const glove = await page.evaluate(() => {
  const g = { x: -120 - 8.5 + 1.2, z: -40 + 6 };
  window.__cityWarp(g.x, 0.5, g.z);
  return g;
});
await page.waitForTimeout(3000);
console.log("ui at gloves", JSON.stringify(await page.evaluate(() => window.__cityMarket.ui())));
await page.evaluate(() => window.__cityMarket.act());
await page.evaluate(() => window.__cityMarket.release(8));
await page.waitForTimeout(4000);
// The character GLB takes most of a minute under SwiftShader; the gloves find its hands when it lands.
for (let i = 0; i < 30 && !(await page.evaluate(() => window.__cityMarket.debug().handBones)); i++) await page.waitForTimeout(3000);
console.log("debug", JSON.stringify(await page.evaluate(() => window.__cityMarket.debug())));
await page.evaluate(() => window.__cityWarp(-120, 0.5, -36));
await page.waitForTimeout(4000);
await page.evaluate(() => window.__cityMarket.clap());
await page.waitForTimeout(300);
await shot({ eye: at(3.5, 2.4, 7), look: at(0, 1.4, 4), fov: 55 });
await page.waitForTimeout(2500);
await snap("night-gloves");
await shot({ eye: at(8, 2, 14), look: at(4, 14, -6), fov: 65 });
await page.waitForTimeout(2500);
await snap("night-lanterns");
await page.evaluate(() => { window.__citySky("day"); window.__cityMarket.night(false); window.__cityMarket.act(); });
await page.waitForTimeout(1000);
console.log("day gloves", JSON.stringify(await page.evaluate(() => window.__cityMarket.ui())));
console.log("errors", errors, "glove stall at", glove);
await browser.close();
process.exit(errors ? 1 : 0);
