#!/usr/bin/env node
/**
 * city-ballpark: photograph the Vibe Ballpark and play a Home Run Derby.
 * Dev server on 5184.
 *
 *     node scripts/city-ballpark.mjs <outDir> [views|derby|phone]...
 *
 * Frames come through `__cityDebug.snapshot()` (page.screenshot() is blank
 * under SwiftShader). A pitch crosses the plate between two SwiftShader
 * frames, so the derby is driven with `__cityBallpark.swingAt(err)` and
 * `settle(sec)`, which step the game without drawing.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-ballpark";
const ONLY = process.argv.slice(3);
const want = (k) => !ONLY.length || ONLY.includes(k);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const phone = ONLY.includes("phone");
const page = await browser.newPage(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(600000);
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
page.on("console", (m) => { if (m.type() === "error" && /ballpark|shader|THREE|WebGL/i.test(m.text())) { errors++; console.log("console", m.text().slice(0, 400)); } });
await page.goto("http://127.0.0.1:5184/city?spawn=ballpark&holiday=off", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityBallpark && !!window.__cityDebug?.snapshot && !!window.__cityLandmarks, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay?.(true));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (s) => page.evaluate((s) => window.__cityLandmarks.shot(s), s);
const A = [40, -275];
const GY = 2.8;
const at = (x, y, z) => [A[0] + x, y + GY, A[1] + z];
const bp = (fn, ...a) => page.evaluate(([fn, a]) => window.__cityBallpark[fn](...a), [fn, a]);

if (want("views") || phone) {
  await shot(null);
  await page.waitForTimeout(2000);
  await snap("spawn");
}
if (want("views")) {
  const views = [
    ["aerial", { eye: at(-40, 90, 150), look: at(0, 0, -5), fov: 50 }],
    ["from-city", { eye: [40, 12, -150], look: at(0, 4, 40), fov: 55 }],
    ["behind-plate", { eye: at(0, 9, 62), look: at(0, 2, -20), fov: 60 }],
    ["cove", { eye: at(95, 14, -40), look: at(10, 3, -10), fov: 55 }],
    ["outfield", { eye: at(-5, 4, -40), look: at(0, 4, 50), fov: 65 }],
  ];
  for (const [name, v] of views) {
    await shot(v);
    await page.waitForTimeout(2500);
    await snap(name);
  }
  await shot(null);
}
if (want("derby") || phone) {
  await bp("plate");
  await page.waitForTimeout(2500);
  console.log("near", JSON.stringify(await bp("ui")));
  await bp("act");
  await page.waitForTimeout(3000);
  await bp("settle", 2.0);
  await page.waitForTimeout(2000);
  await snap("derby-windup");
  // A slightly early swing: pulled to right, into the cove.
  let o = null;
  for (let tries = 0; tries < 6 && !o; tries++) {
    o = await bp("swingAt", -0.03);
    if (!o) await bp("settle", 0.5);
  }
  console.log("swing", JSON.stringify(o));
  await bp("settle", 0.5);
  await page.waitForTimeout(2500);
  await snap("derby-contact");
  await bp("settle", 1.6);
  await page.waitForTimeout(2500);
  await snap("derby-flight");
  await bp("settle", 2.5);
  await page.waitForTimeout(2500);
  await snap("derby-result");
  console.log("ui", JSON.stringify(await bp("ui")));
  // Play the rest of the round with a spread of timings.
  const errs = [0.01, 0.2, -0.07, 0.04, 0.12, -0.02, 0.09, 0.3, 0, -0.1, 0.06, 0.14, 0.2, 0.2, 0.2, 0.2];
  for (const e of errs) {
    const u = await bp("ui");
    if (u.mode !== "bat") break;
    await bp("settle", 2.0);
    let r = null;
    for (let tries = 0; tries < 8 && r === null; tries++) {
      const d = await bp("debug");
      if (d.phase === "windup" || d.phase === "pitch") r = (await bp("swingAt", e)) ?? "whiff";
      else await bp("settle", 0.4);
    }
    await bp("settle", 6);
    const d = await bp("debug");
    console.log("pitch", e, d.last?.verdict, d.last?.feet, "HR", d.homers, "outs", d.outs);
  }
  await bp("settle", 4);
  await page.waitForTimeout(2500);
  console.log("end", JSON.stringify(await bp("ui")));
  await snap("derby-end");
}
console.log("errors", errors);
await browser.close();
process.exit(errors ? 1 : 0);
