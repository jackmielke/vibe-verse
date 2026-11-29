#!/usr/bin/env node
/**
 * city-cinema: photograph the Vibe Cinema on Vibe City's south-east corner
 * and check the film actually plays.
 *
 *     node scripts/city-cinema.mjs <outDir>
 *
 * Needs a dev server (`npx vite --port 5184 --strictPort --host 127.0.0.1`).
 * Shoots the front (day and night) and the lobby through
 * `__cityDebug.snapshot()`, then drops into the seats with ?spawn=cinema,
 * takes a seat, waits for the projector and prints `__cityCinema.debug()`.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-cinema";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(300000);
page.on("pageerror", (e) => console.log("pageerror", String(e).slice(0, 400)));
page.on("console", (m) => { if (m.type() === "error" && /cinema|video|film/i.test(m.text())) console.log("console", m.text().slice(0, 300)); });
await page.goto("http://127.0.0.1:5184/city?spawn=cinema", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityCinema && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay(true));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (s) => page.evaluate((s) => window.__cityLandmarks.shot(s), s);
await page.evaluate(() => window.__cityCinema.spawn());
await page.waitForTimeout(3000);
console.log("ui", JSON.stringify(await page.evaluate(() => window.__cityCinema.ui())));
await page.keyboard.press("KeyE");
await page.waitForTimeout(1500);
for (let i = 0; i < 12; i++) {
  const d = await page.evaluate(() => window.__cityCinema.debug());
  console.log("projector", JSON.stringify(d));
  if (d && d.onScreen === "film" && !d.paused && d.time > 0.5) break;
  await page.waitForTimeout(5000);
}
console.log("ui", JSON.stringify(await page.evaluate(() => window.__cityCinema.ui())));
await snap("seat");
await page.keyboard.press("KeyE");
await shot({ eye: [157.5, 4.2, 152], look: [172, 4, 162], fov: 70 });
await page.waitForTimeout(2500);
await snap("auditorium");
await shot({ eye: [148.2, 2.4, 170.5], look: [155, 2.2, 152], fov: 70 });
await page.waitForTimeout(2500);
await snap("lobby");
await shot({ eye: [118, 9, 180], look: [147, 6, 158], fov: 55 });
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
