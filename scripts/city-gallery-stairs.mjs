#!/usr/bin/env node
/**
 * city-gallery-stairs: walk up the Vibe Gallery's staircase with the W key
 * and fail if the player does not end up on the balcony.
 *
 *     node scripts/city-gallery-stairs.mjs <outDir>
 *
 * Needs a dev server on 5184, like city-gallery.mjs.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-gallery";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 640, height: 400 } });
page.setDefaultTimeout(120000);
page.on("pageerror", (e) => console.log("pageerror", String(e).slice(0, 400)));
await page.goto("http://127.0.0.1:5184/city?spawn=gallery&quality=lowest", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityGallery && !!window.__cityDebug?.snapshot, null, { polling: 500 });
await page.waitForTimeout(5000);
const at = () => page.evaluate(() => window.__cityLiveMap?.me?.() ?? null);
await page.evaluate(() => { window.__cityGallery.spawn(); window.__cityDebug.teleport(131.45, 1.2, 158.6); });
await page.waitForTimeout(1500);
console.log("start", JSON.stringify(await at()));
let top = -1;
await page.keyboard.down("KeyW");
for (let i = 0; i < 40; i++) {
  await page.waitForTimeout(1000);
  const y = await page.evaluate(() => window.__cityLiveMap.me().y);
  top = Math.max(top, y);
  if (y > 5.9) break;
}
await page.keyboard.up("KeyW");
await page.waitForTimeout(1500);
console.log("end", JSON.stringify(await at()), "top", top);
const url = await page.evaluate(() => window.__cityDebug.snapshot());
writeFileSync(`${OUT}/climbed.png`, Buffer.from(url.split(",")[1], "base64"));
await browser.close();
if (!(top > 5.9)) { console.log("FAIL: did not reach the balcony"); process.exit(1); }
console.log("ok: on the balcony");
