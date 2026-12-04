#!/usr/bin/env node
/**
 * city-placida-hunt: play The Missing Hands on Placida from start to finish.
 * Resets the hunt, walks onto each piece in order (by warp), reads the clue
 * after each, steps into the workshop, and photographs the mended clock.
 *
 *     node scripts/city-placida-hunt.mjs <outDir>
 *
 * Needs a dev server on 5184. Exits non-zero if any step does not advance.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-placida-hunt";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1100, height: 640 } });
page.setDefaultTimeout(400000);
let bad = 0;
page.on("pageerror", (e) => { bad++; console.log("pageerror", String(e).slice(0, 300)); });
await page.goto(`http://127.0.0.1:5184/city?spawn=placida&holiday=off`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityPlacida?.hunt && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay?.(true));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
await page.evaluate(() => window.__cityPlacida.hunt(0));
const wait = async (pred, ms = 60000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await page.evaluate(pred)) return true; await page.waitForTimeout(500); } return false; };
// A look at the first piece from a few metres off.
{
  const p = await page.evaluate(() => window.__cityPlacida.piece());
  await page.evaluate((p) => window.__cityLandmarks.shot({ eye: [p[0] + 5, p[1] + 2.5, p[2] + 5], look: p, fov: 55 }), p);
  await page.waitForTimeout(5000);
  await snap("piece-1");
  await page.evaluate(() => window.__cityLandmarks.shot(null));
}
for (let i = 0; i < 5; i++) {
  const p = await page.evaluate(() => window.__cityPlacida.piece());
  if (!p) { console.log("no piece at step", i); bad++; break; }
  await page.evaluate((p) => window.__cityWarp(p[0], p[1] - 0.6, p[2]), p);
  const ok = await wait(() => window.__cityPlacida.hunt() > 0 && true, 1);
  const moved = await wait(new Function(`return window.__cityPlacida.hunt() === ${i + 1}`), 60000);
  const ui = await page.evaluate(() => window.__cityPlacida.ui());
  console.log(`step ${i + 1}:`, moved ? "ok" : "STUCK", "|", ui.toast.slice(0, 140));
  if (!moved) { bad++; break; }
  void ok;
}
const w = await page.evaluate(() => window.__cityPlacida.workshop());
await page.evaluate((w) => window.__cityWarp(w[0], w[1], w[2]), w);
const mended = await wait(() => window.__cityPlacida.hunt() === 6, 60000);
console.log("mended:", mended, "|", (await page.evaluate(() => window.__cityPlacida.ui())).toast);
if (!mended) bad++;
// The clock face on the piazza side of the tower: (140, 5+15.5, -400-15+3).
await page.evaluate(() => window.__cityLandmarks.shot({ eye: [140, 18, -386], look: [140, 20.5, -397], fov: 40 }));
await page.waitForTimeout(6000);
await snap("clock-mended");
await browser.close();
process.exit(bad ? 1 : 0);
