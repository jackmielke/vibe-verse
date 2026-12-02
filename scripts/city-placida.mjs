#!/usr/bin/env node
/**
 * city-placida: photograph Placida, the island village off Vibe City's north
 * shore, then ring the bell, read the notice and doodle in the hidden room,
 * printing `__cityPlacida.ui()` after each.
 *
 *     node scripts/city-placida.mjs <outDir> [quick]
 *
 * Needs a dev server (`npx vite --port 5184 --strictPort --host 127.0.0.1`).
 * Frames come through `__cityDebug.snapshot()` (page.screenshot() is blank
 * under SwiftShader). `quick` skips the night shots.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-placida";
const QUICK = process.argv.includes("quick");
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(400000);
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
page.on("console", (m) => { if (m.type() === "error" && /placida|shader|THREE/i.test(m.text())) { errors++; console.log("console", m.text().slice(0, 300)); } });
await page.goto(`http://127.0.0.1:5184/city?spawn=placida&holiday=off`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityPlacida && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay(true));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (s) => page.evaluate((s) => window.__cityLandmarks.shot(s), s);
const V = [140, -400];
const at = (x, y, z) => [V[0] + x, y, V[1] + z];
const views = [
  ["aerial", { eye: at(60, 70, 85), look: at(0, 5, 0), fov: 50 }],
  ["approach", { eye: [140, 6, -250], look: at(0, 10, 20), fov: 50 }],
  ["arch", { eye: at(0, 7.5, 50), look: at(0, 8, 20), fov: 60 }],
  ["piazza", { eye: at(4, 7.2, 13), look: at(0, 10, -14), fov: 62 }],
  ["houses", { eye: at(-6, 7, 6), look: at(20, 8, -8), fov: 62 }],
  ["cafe", { eye: at(-6, 7, 3), look: at(-20, 6, 0), fov: 60 }],
  ["back-door", { eye: at(4, 7, -30), look: at(0, 6, -20), fov: 60 }],
];
await shot(null);
await page.evaluate(() => window.__cityPlacida.spawn());
await page.waitForTimeout(3000);
await snap("spawn");
for (const [name, v] of views) {
  await shot(v);
  await page.waitForTimeout(2500);
  await snap(name);
}
await shot(null);
const warp = (x, y, z) => page.evaluate(([x, y, z]) => window.__cityWarp(x, y, z), [x, y, z]);
const ui = async (label) => console.log(label, JSON.stringify(await page.evaluate(() => window.__cityPlacida.ui())));
// The bell: stand at the foot of the tower on the piazza side.
await warp(...at(0, 5.5, -8.3));
await page.waitForTimeout(3000);
await ui("by-bell");
await page.evaluate(() => window.__cityPlacida.act());
await page.waitForTimeout(3000);
await ui("rang");
await snap("bell");
// The notice board.
await warp(...at(-7, 5.5, 10));
await page.waitForTimeout(3000);
await page.evaluate(() => window.__cityPlacida.act());
await page.waitForTimeout(1500);
await ui("notice");
// The hidden workshop.
await page.evaluate(() => { const w = window.__cityPlacida.workshop(); window.__cityWarp(w[0], w[1] + 0.3, w[2]); });
await page.waitForTimeout(4000);
await ui("workshop");
await page.evaluate(() => window.__cityPlacida.act());
await page.waitForTimeout(1500);
await ui("doodle");
await snap("workshop");
await shot({ eye: at(-3.5, 6.6, -12), look: at(4.9, 5.4, -14.5), fov: 70 });
await page.waitForTimeout(2500);
await snap("workshop-wall");
await shot(null);
// The boat at the city dock.
const e = await page.evaluate(() => window.__cityPlacida.entrance());
await warp(e[0], e[1] + 0.3, e[2]);
await page.evaluate(() => window.__cityPlacida.seekBoat(0));
await page.waitForTimeout(4000);
await ui("dock");
await shot({ eye: [146, 6, -205], look: [140, 2, -262], fov: 55 });
await page.waitForTimeout(2500);
await snap("dock");
await shot(null);
if (!QUICK) {
  await page.evaluate(() => window.__cityDay(false));
  await shot({ eye: at(60, 40, 75), look: at(0, 6, 0), fov: 50 });
  await page.waitForTimeout(5000);
  await snap("night");
}
console.log("errors", errors);
await browser.close();
process.exit(errors ? 1 : 0);
