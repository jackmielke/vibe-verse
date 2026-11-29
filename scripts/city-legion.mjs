#!/usr/bin/env node
/**
 * city-legion: hatch the Red Legion against the Brown Militia by the Penguin
 * Shop and photograph the fight at a few moments, stepping it with
 * `__cityShops.settle(s)` (SwiftShader is far too slow to wait for).
 *
 *     node scripts/city-legion.mjs <outDir>
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-legion";
mkdirSync(OUT, { recursive: true });
const exe = "/opt/pw-browsers/chromium";
const browser = await chromium.launch({ ...(existsSync(exe) ? { executablePath: exe } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(300000);
page.on("pageerror", (e) => console.log("pageerror", String(e).slice(0, 400)));
await page.route("**/functions/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
await page.goto("http://127.0.0.1:5184/city?spawn=hub", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityShops && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => { window.__cityDay?.(true); window.__cityShops.warp("penguins"); });
await page.waitForTimeout(2500);
await page.keyboard.press("KeyE");
await page.waitForTimeout(2000);
await page.screenshot({ path: `${OUT}/0-shop.png` });
await page.keyboard.press("Escape");
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name, JSON.stringify(await page.evaluate(() => window.__cityShops.war()))); };
await page.evaluate(() => {
  for (let i = 0; i < 4; i++) { window.__cityShops.hatchAt(3, 132 + i * 1.6, 186); window.__cityShops.hatchAt(4, 132 + i * 1.6, 180); }
});
await page.evaluate(() => window.__cityLandmarks.shot({ eye: [144, 3.2, 192], look: [134, 0.6, 183], fov: 55 }));
await page.evaluate(() => window.__cityShops.settle(1.6));
await page.waitForTimeout(2500);
await snap("1-hatched");
await page.evaluate(() => window.__cityShops.settle(1.2));
await page.waitForTimeout(2500);
await snap("2-clash");
await page.evaluate(() => window.__cityLandmarks.shot({ eye: [139, 1.8, 186], look: [134, 0.8, 183], fov: 50 }));
await page.evaluate(() => window.__cityShops.settle(1.5));
await page.waitForTimeout(2500);
await snap("3-close");
await page.evaluate(() => window.__cityLandmarks.shot({ eye: [144, 3.2, 192], look: [134, 0.6, 183], fov: 55 }));
await page.evaluate(() => window.__cityShops.settle(25));
await page.waitForTimeout(2500);
await snap("4-after");
await browser.close();
