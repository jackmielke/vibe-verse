#!/usr/bin/env node
/**
 * city-cinema: photograph the two-storey Vibe Cinema on Vibe City's
 * south-east corner and check both screens actually play.
 *
 *     node scripts/city-cinema.mjs <outDir> [quick]
 *
 * Needs a dev server (`npx vite --port 5184 --strictPort --host 127.0.0.1`).
 * Drops into Screen 1 (the Kai Mielke Theater) with ?spawn=cinema, takes a
 * seat and waits for the projector, then does the same upstairs on Screen 2,
 * then shoots the lobby, the stairs, the balcony and the front (day and
 * night) through `__cityDebug.snapshot()`. `quick` skips the projector waits.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-cinema";
const QUICK = process.argv[3] === "quick";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(300000);
page.on("pageerror", (e) => console.log("pageerror", String(e).slice(0, 400)));
page.on("console", (m) => { if (m.type() === "error" && /cinema|video|film|shader|program/i.test(m.text())) console.log("console", m.text().slice(0, 300)); });
await page.goto("http://127.0.0.1:5184/city?spawn=cinema", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityCinema && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay(true));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (s) => page.evaluate((s) => window.__cityLandmarks.shot(s), s);

for (const floor of [1, 2]) {
  await page.evaluate((f) => window.__cityCinema.spawn(f), floor);
  await page.waitForTimeout(3000);
  console.log("ui", floor, JSON.stringify(await page.evaluate(() => window.__cityCinema.ui())));
  await page.keyboard.press("KeyE");
  await page.waitForTimeout(1500);
  for (let i = 0; i < (QUICK ? 2 : 12); i++) {
    const d = await page.evaluate(() => window.__cityCinema.debug());
    console.log("projector", JSON.stringify(d));
    if (d && d.onScreen === "film" && !d.paused && d.time > 0.5) break;
    await page.waitForTimeout(5000);
  }
  await snap(`seat-screen${floor}`);
  await page.keyboard.press("KeyE");
  const y = floor === 2 ? 9.4 : 0;
  await shot({ eye: [157.5, y + 4.2, 151.5], look: [172, y + 3.6, 162], fov: 72 });
  await page.waitForTimeout(2500);
  await snap(`screen${floor}`);
  await shot({ eye: [170, y + 2.2, 158], look: [157, y + 3.5, 163], fov: 72 });
  await page.waitForTimeout(2500);
  await snap(`screen${floor}-back`);
}
await page.evaluate(() => window.__cityCinema.spawn(1));
await page.waitForTimeout(1500);
// The lobby: from the doors, and up at the balcony and chandelier.
await shot({ eye: [148.0, 1.7, 160], look: [156, 3.6, 158], fov: 75 });
await page.waitForTimeout(2500);
await snap("lobby-doors");
await shot({ eye: [149.0, 1.6, 171.8], look: [152, 8, 154], fov: 78 });
await page.waitForTimeout(2500);
await snap("lobby-stairs");
await shot({ eye: [148.4, 2.0, 165], look: [155, 4.5, 150], fov: 75 });
await page.waitForTimeout(2500);
await snap("lobby-kai-wall");
await shot({ eye: [148.2, 11.2, 156.0], look: [155.5, 11, 149], fov: 75 });
await page.waitForTimeout(2500);
await snap("balcony");
await shot({ eye: [150, 11.0, 149.0], look: [151, 6, 168], fov: 75 });
await page.waitForTimeout(2500);
await snap("balcony-view");
await shot({ eye: [112, 8, 186], look: [147, 9, 158], fov: 55 });
await page.waitForTimeout(2500);
await snap("front");
await page.evaluate(() => window.__cityDay(false));
await page.waitForTimeout(2000);
await snap("front-night");
await shot({ eye: [60, 70, 260], look: [160, 0, 160], fov: 50 });
await page.evaluate(() => window.__cityDay(true));
await page.waitForTimeout(2500);
await snap("aerial");
await browser.close();
