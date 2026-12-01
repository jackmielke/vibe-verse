#!/usr/bin/env node
/**
 * city-ashram: photograph the Vibe Ashram off Vibe City's south-east shore,
 * then join the yoga class, sit under the Bodhi tree, strike the bowl and
 * float a candle, printing `__cityAshram.ui()` after each.
 *
 *     node scripts/city-ashram.mjs <outDir> [quick] [christmas]
 *
 * Needs a dev server (`npx vite --port 5184 --strictPort --host 127.0.0.1`).
 * Frames come through `__cityDebug.snapshot()` (page.screenshot() is blank
 * under SwiftShader). `quick` skips the night shots.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-ashram";
const QUICK = process.argv.includes("quick");
const XMAS = process.argv.includes("christmas");
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(300000);
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
page.on("console", (m) => { if (m.type() === "error" && /ashram|shader|THREE/i.test(m.text())) { errors++; console.log("console", m.text().slice(0, 300)); } });
await page.goto(`http://127.0.0.1:5184/city?spawn=ashram${XMAS ? "&holiday=christmas" : "&holiday=off"}`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityAshram && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay(true));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (s) => page.evaluate((s) => window.__cityLandmarks.shot(s), s);
const A = [140, 252];
const at = (x, y, z) => [A[0] + x, y, A[1] + z];
const views = [
  ["aerial", { eye: at(-55, 48, -70), look: at(0, 2, 2), fov: 50 }],
  ["causeway", { eye: at(0, 3.6, -62), look: at(0, 4, -30), fov: 58 }],
  ["pool", { eye: at(0, 3.4, -31), look: at(0, 3, 14), fov: 60 }],
  ["hall", { eye: at(7, 4.4, 1), look: at(0, 4, 18), fov: 62 }],
  ["inside", { eye: at(-10, 4.6, 9), look: at(2, 3.2, 22), fov: 64 }],
  ["bodhi", { eye: at(9, 3.4, -14), look: at(21, 5, -4), fov: 60 }],
  ["zen", { eye: at(-12, 4.2, 6), look: at(-21, 2, -4), fov: 58 }],
  ["deck", { eye: at(-6, 4.4, 24), look: at(6, 3, 36), fov: 60 }],
];
await shot(null);
await page.evaluate(() => window.__cityAshram.spawn());
await page.waitForTimeout(3000);
await snap("spawn");
for (const [name, v] of views) {
  await shot(v);
  await page.waitForTimeout(2500);
  await snap(name);
}
await shot(null);
const warp = (x, y, z) => page.evaluate(([x, y, z]) => window.__cityWarp(x, y, z), [x, y, z]);
const ui = async (label) => console.log(label, JSON.stringify(await page.evaluate(() => window.__cityAshram.ui())));
// The class: walk onto a free mat (row 0, column 1) and press E.
await warp(...at(-2.5, 3.2, 12));
await page.waitForTimeout(2500);
await ui("on-mat");
await page.evaluate(() => window.__cityAshram.act());
await page.waitForTimeout(6000);
await ui("yoga");
console.log("pose", await page.evaluate(() => window.__cityAshram.pose()));
await snap("yoga-1");
await page.waitForTimeout(12000);
console.log("pose", await page.evaluate(() => window.__cityAshram.pose()));
await snap("yoga-2");
await page.evaluate(() => window.__cityAshram.act());
await page.waitForTimeout(1500);
// A cushion under the Bodhi tree (index 1 is free).
const a1 = (1 / 6) * Math.PI * 2 + Math.PI / 6;
await warp(...at(21 + Math.cos(a1) * 4.4, 3, -4 + Math.sin(a1) * 4.4));
await page.waitForTimeout(2500);
await ui("by-cushion");
await page.evaluate(() => window.__cityAshram.act());
await page.waitForTimeout(8000);
await ui("sitting");
await snap("meditate");
await page.evaluate(() => window.__cityAshram.act());
await page.waitForTimeout(1500);
// The bowl, and a candle on the pool.
await warp(...at(-6.6, 2.6, 2.2));
await page.waitForTimeout(2000);
await ui("by-bowl");
await page.evaluate(() => window.__cityAshram.act());
await warp(...at(4.6, 2.6, -10));
await page.waitForTimeout(2000);
await ui("by-pool");
await page.evaluate(() => window.__cityAshram.act());
await page.waitForTimeout(1000);
await ui("candle");
console.log("sound", JSON.stringify(await page.evaluate(() => window.__cityAshram.sound())));
if (!QUICK) {
  await page.evaluate(() => window.__cityDay(false));
  await page.waitForTimeout(6000);
  for (const [name, v] of [views[0], views[2], views[4]]) {
    await shot(v);
    await page.waitForTimeout(3000);
    await snap(`${name}-night`);
  }
}
console.log(errors ? `${errors} errors` : "no errors");
await browser.close();
