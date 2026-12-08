#!/usr/bin/env node
/**
 * city-pier: photograph Vibe Pier (the Sunset Wheel, the carousel, the
 * booths), by day, at sunset and at night, ride both rides and play each
 * game. Dev server on 5184.
 *
 *     node scripts/city-pier.mjs <outDir> [views|play|ride|phone]
 *
 * Frames come through `__cityDebug.snapshot()` (page.screenshot() is blank
 * under SwiftShader). The pier runs on its own clock, so `__cityPier.settle(s)`
 * stands in for waiting.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-pier";
const modes = process.argv.slice(3);
const want = (m) => modes.length === 0 || modes.includes(m);
const phone = modes.includes("phone");
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(600000);
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
page.on("console", (m) => { if (m.type() === "error" && /pier|shader|THREE|WebGL/i.test(m.text())) { errors++; console.log("console", m.text().slice(0, 400)); } });
await page.goto("http://127.0.0.1:5184/city?spawn=pier&holiday=off", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityPier && !!window.__cityDebug?.snapshot && !!window.__cityLandmarks, null, { polling: 1000 });
await page.waitForTimeout(8000);
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (s) => page.evaluate((s) => window.__cityLandmarks.shot(s), s);
const Z = -60;
const views = [
  ["beach", { eye: [-150, 6, Z + 40], look: [-300, 14, Z], fov: 55 }],
  ["boardwalk", { eye: [-200, 4, Z + 2], look: [-260, 2.5, Z - 6], fov: 62 }],
  ["head", { eye: [-292, 6, Z + 30], look: [-325, 12, Z], fov: 60 }],
  ["aerial", { eye: [-200, 70, Z + 90], look: [-280, 0, Z], fov: 50 }],
];
if (want("views") || phone) {
  for (const sky of ["sunset", "day", "night"]) {
    await page.evaluate((n) => window.__citySky(n), sky);
    await page.waitForTimeout(3000);
    for (const [name, v] of views) {
      if (sky !== "sunset" && name === "aerial") continue;
      await shot(v);
      await page.waitForTimeout(2500);
      await snap(`${sky}-${name}`);
    }
  }
  await page.evaluate(() => window.__citySky("sunset"));
}
if (want("play")) {
  await shot(null);
  for (const [id, x] of [["rings", -222], ["bottles", -246], ["ducks", -270]]) {
    await page.evaluate(([x, z]) => window.__cityPier.warpTo(x, z), [x, Z - 10 + 4.5 + 1.4]);
    await page.waitForTimeout(3000);
    console.log(id, "near", JSON.stringify(await page.evaluate(() => window.__cityPier.ui().near)));
    await page.evaluate(() => window.__cityPier.act());
    for (let i = 0; i < 3 && id !== "ducks"; i++) {
      await page.waitForTimeout(400);
      await page.evaluate(() => window.__cityPier.act());
      await page.evaluate(() => window.__cityPier.settle(1.2));
      console.log("  game", JSON.stringify(await page.evaluate(() => window.__cityPier.ui().game)));
    }
    if (id === "ducks") await page.evaluate(() => window.__cityPier.settle(1.0));
    await shot({ eye: [x + 1.5, 3.2, Z - 10 + 4.5 + 5], look: [x, 2, Z - 10 + 1.5], fov: 55 });
    await page.waitForTimeout(2500);
    await snap(`play-${id}`);
  }
  console.log("paid", JSON.stringify(await page.evaluate(() => window.__cityPier.debug())));
}
if (want("ride")) {
  await shot(null);
  await page.evaluate(() => window.__cityPier.warpTo(-325, -60));
  await page.waitForTimeout(3000);
  console.log("wheel gate", JSON.stringify(await page.evaluate(() => window.__cityPier.ui().near)));
  await page.evaluate(() => window.__cityPier.act());
  await page.evaluate(() => window.__cityPier.settle(36));
  await page.waitForTimeout(3000);
  console.log("at top", JSON.stringify(await page.evaluate(() => ({ ui: window.__cityPier.ui().riding, p: window.__cityDebug?.player?.() }))));
  await snap("ride-wheel-top");
  await shot({ eye: [-318, 30, -45], look: [-330, 34, -60], fov: 55 });
  await page.waitForTimeout(2500);
  await snap("ride-wheel-top-outside");
  await shot(null);
  await page.evaluate(() => window.__cityPier.hop());
  await page.evaluate(() => window.__cityPier.warpTo(-301.5, -47));
  await page.waitForTimeout(3000);
  console.log("carousel gate", JSON.stringify(await page.evaluate(() => window.__cityPier.ui().near)));
  await page.evaluate(() => window.__cityPier.act());
  await page.evaluate(() => window.__cityPier.settle(4));
  await page.waitForTimeout(4000);
  await shot({ eye: [-298, 4, -38], look: [-312, 1.8, -44], fov: 55 });
  await page.waitForTimeout(2500);
  await snap("ride-carousel");
  await page.evaluate(() => window.__cityPier.settle(50));
  await page.waitForTimeout(2000);
  console.log("after carousel", JSON.stringify(await page.evaluate(() => window.__cityPier.ui().riding)));
}
console.log("errors", errors);
await browser.close();
process.exit(errors ? 1 : 0);
