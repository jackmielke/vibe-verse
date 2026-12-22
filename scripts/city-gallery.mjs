#!/usr/bin/env node
/**
 * city-gallery: photograph the Vibe Gallery (across from the Vibe Cinema)
 * and check every frame loaded its picture and the closer look opens.
 *
 *     node scripts/city-gallery.mjs <outDir>
 *
 * Needs a dev server (`npx vite --port 5184 --strictPort --host 127.0.0.1`).
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-gallery";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(300000);
page.on("pageerror", (e) => console.log("pageerror", String(e).slice(0, 400)));
page.on("console", (m) => { if (m.type() === "error") console.log("console", m.text().slice(0, 300)); });
await page.goto("http://127.0.0.1:5184/city?spawn=gallery", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityGallery && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay(true));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (s) => page.evaluate((s) => window.__cityLandmarks.shot(s), s);
await page.evaluate(() => window.__cityGallery.spawn());
for (let i = 0; i < 20; i++) {
  const h = await page.evaluate(() => window.__cityGallery.hang());
  const n = h.filter((x) => x && x.loaded).length;
  console.log("loaded", n, "of", h.filter(Boolean).length);
  if (n === h.filter(Boolean).length) break;
  await page.waitForTimeout(3000);
}
console.log("near", await page.evaluate(() => window.__cityGallery.near()));
const pill = await page.evaluate(() => document.querySelector("[data-gallery-pill]")?.textContent);
console.log("pill", pill);
const steps = [
  ["north-wall", { eye: [120, 2.4, 158.8], look: [120, 3, 147], fov: 70 }],
  ["west-wall", { eye: [126, 2.4, 153], look: [107, 3, 158], fov: 70 }],
  ["south-half", { eye: [131, 2.4, 170.5], look: [112, 3, 164], fov: 70 }],
  ["comic-wall", { eye: [120, 2.4, 169], look: [120, 2.6, 160], fov: 70 }],
  ["balcony-west", { eye: [130, 7.8, 164], look: [108, 7.6, 158], fov: 75 }],
  ["balcony-north", { eye: [128, 7.6, 170.5], look: [118, 6.5, 148], fov: 75 }],
  ["atrium", { eye: [110, 7.8, 170.6], look: [128, 3.5, 152], fov: 80 }],
  ["stairs", { eye: [124, 2.2, 160], look: [132, 3.2, 151], fov: 75 }],
  ["front", { eye: [150, 4, 176], look: [133, 4, 160], fov: 60 }],
  ["street", { eye: [146, 3, 147], look: [125, 4, 162], fov: 70 }],
];
for (const [name, s] of steps) { await shot(s); await page.waitForTimeout(2500); await snap(name); }
await page.evaluate(() => window.__cityDay(false));
await shot({ eye: [150, 4, 176], look: [133, 4, 160], fov: 60 });
await page.waitForTimeout(2500);
await snap("front-night");
await shot(null);
await page.evaluate(() => window.__cityGallery.look("vibe-life-01"));
await page.waitForTimeout(1500);
await page.screenshot({ path: `${OUT}/closer-look-comic.png` });
await page.evaluate(() => window.__cityGallery.close());
await page.keyboard.press("KeyE");
await page.waitForTimeout(800);
console.log("open after E", await page.evaluate(() => window.__cityGallery.open()));
await page.screenshot({ path: `${OUT}/closer-look.png` });
await page.keyboard.press("ArrowRight");
await page.waitForTimeout(500);
await page.screenshot({ path: `${OUT}/closer-look-next.png` });
await page.keyboard.press("Escape");
console.log("open after Esc", await page.evaluate(() => window.__cityGallery.open()));
await browser.close();
