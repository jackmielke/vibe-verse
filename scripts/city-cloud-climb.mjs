#!/usr/bin/env node
/**
 * city-cloud-climb: start a Cloud Climb from the lawn trampoline, take two
 * rings by warp, touch the crown, and print the HUD line along the way.
 *
 *     node scripts/city-cloud-climb.mjs
 *
 * Needs a dev server on 5184. Exits non-zero if the run never starts or ends.
 */
import { chromium } from "playwright";
import { existsSync } from "node:fs";
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 900, height: 560 } });
page.setDefaultTimeout(400000);
let bad = 0;
page.on("pageerror", (e) => { bad++; console.log("pageerror", String(e).slice(0, 300)); });
await page.goto(`http://127.0.0.1:5184/city?spawn=island&holiday=off`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityClouds && !!window.__cityWarp, null, { polling: 1000 });
await page.waitForTimeout(8000);
const wait = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await page.evaluate(fn); if (v) return v; await page.waitForTimeout(400); } return null; };
const pad = await page.evaluate(() => window.__cityClouds.pad());
await page.evaluate((p) => window.__cityWarp(p[0], p[1] + 0.6, p[2]), pad);
const started = await wait(() => window.__cityClouds.hud(), 90000);
console.log("started:", started);
if (!started) bad++;
const rings = await page.evaluate(() => window.__cityClouds.rings());
for (const r of rings.slice(0, 2)) {
  await page.evaluate((r) => window.__cityWarp(r[0], r[1] - 0.8, r[2]), r);
  await page.waitForTimeout(2500);
  console.log("hud:", await page.evaluate(() => window.__cityClouds.hud()));
}
const crown = await page.evaluate(() => window.__cityClouds.crown());
await page.evaluate((c) => window.__cityWarp(c[0], c[1] - 1, c[2]), crown);
const ended = await wait(() => window.__cityClouds.hud() === null, 60000);
const best = await page.evaluate(() => localStorage.getItem("city.cloudClimbBest"));
console.log("ended:", !!ended, "best saved:", best);
if (!ended || !best) bad++;
await browser.close();
process.exit(bad ? 1 : 0);
