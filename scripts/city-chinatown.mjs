#!/usr/bin/env node
/**
 * city-chinatown: photograph Vibe City's Chinatown (src/city/chinatown) and
 * exercise it: the gate, the lantern avenue, the alley, the square, the dim
 * sum hall, the dragon dance (pinned with `seek`, since the dance is a pure
 * function of time), a dim sum order and a fortune cookie. Dev server on 5184.
 *
 *     node scripts/city-chinatown.mjs <outDir> [views|night|dance|play|phone]...
 *
 * Frames come through `__cityDebug.snapshot()` (page.screenshot() is blank
 * under SwiftShader).
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-chinatown";
const ONLY = process.argv.slice(3);
const want = (k) => !ONLY.length || ONLY.includes(k);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const phone = ONLY.includes("phone");
const page = await browser.newPage(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(600000);
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
page.on("console", (m) => { if (m.type() === "error" && /chinatown|shader|THREE|WebGL/i.test(m.text())) { errors++; console.log("console", m.text().slice(0, 400)); } });
await page.goto("http://127.0.0.1:5184/city?spawn=chinatown&holiday=off&returning", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityChinatown && !!window.__cityDebug?.snapshot && !!window.__cityShot, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay?.(true));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (s) => page.evaluate((s) => window.__cityShot(s ? () => s : null), s);
const state = async (label) => console.log(label, JSON.stringify(await page.evaluate(() => window.__cityChinatown.state())));
const warp = (x, y, z) => page.evaluate(([x, y, z]) => window.__cityWarp(x, y, z), [x, y, z]);
await page.evaluate(() => window.__cityChinatown.seek(-1));
await state("start");

const VIEWS = [
  ["aerial", { eye: [-10, 70, 20], look: [-60, 4, -40], fov: 55 }],
  ["gate", { eye: [-60, 1.8, -12], look: [-60, 6, -30], fov: 62 }],
  ["avenue", { eye: [-58, 2.0, -29.5], look: [-61, 4.5, -52], fov: 66 }],
  ["pagodas", { eye: [-60, 6, -14], look: [-60, 13, -32], fov: 60 }],
  ["alley", { eye: [-79, 1.8, -29.5], look: [-79, 3, -48], fov: 66 }],
  ["cookies", { eye: [-78.2, 1.9, -37.5], look: [-82, 1.4, -40.5], fov: 62 }],
  ["square", { eye: [-29.5, 3.2, -27.5], look: [-37, 1, -35], fov: 66 }],
  ["hall", { eye: [-50.6, 2.2, -44.8], look: [-43, 1.2, -37], fov: 72 }],
  ["hall-door", { eye: [-56, 1.8, -40], look: [-46, 1.6, -40], fov: 60 }],
];
if (want("views")) {
  for (const [name, v] of VIEWS) { await shot(v); await page.waitForTimeout(2500); await snap(name); }
  await shot(null);
}
if (want("night")) {
  await page.evaluate(() => window.__citySky?.set?.("night") ?? window.__cityDay?.(false));
  await page.waitForTimeout(4000);
  for (const [name, v] of [VIEWS[1], VIEWS[2], VIEWS[4], VIEWS[0]]) { await shot(v); await page.waitForTimeout(3000); await snap("night-" + name); }
  await shot(null);
  await page.evaluate(() => window.__cityDay?.(true));
}
if (want("dance")) {
  for (const t of [3, 9, 15, 24]) {
    await page.evaluate((t) => window.__cityChinatown.seek(t), t);
    await shot({ eye: [-53, 4, -24], look: [-60, 2, -40], fov: 62 });
    await page.waitForTimeout(2500);
    await snap(`dance-${t}`);
  }
  await page.evaluate(() => window.__cityChinatown.seek(9));
  await shot({ eye: [-57, 2.6, -36], look: [-60, 2.2, -45], fov: 58 }); await page.waitForTimeout(2500); await snap("dance-close");
  await shot(null);
  await page.evaluate(() => window.__cityChinatown.seek(-1));
  await shot({ eye: [-33, 2.4, -32], look: [-36, 1.2, -37], fov: 60 }); await page.waitForTimeout(2500); await snap("dragon-rack");
  await shot(null);
}
if (want("play")) {
  await page.evaluate(() => window.__cityChinatown.seek(null));
  await warp(-44.9, 0.3, -40);
  await page.waitForTimeout(3000);
  console.log("near order", JSON.stringify(await page.evaluate(() => window.__cityChinatown.near())));
  await page.evaluate(() => window.__cityChinatown.act());
  await state("menu");
  for (const d of ["hargow", "bao", "eggtart"]) await page.evaluate((d) => window.__cityChinatown.order(d), d);
  await state("after three dishes");
  await page.waitForTimeout(1500);
  await snap("hall-order");
  await page.evaluate(() => window.__cityChinatown.close());
  await warp(-80.2, 0.3, -40.5);
  await page.waitForTimeout(3000);
  console.log("near cookie", JSON.stringify(await page.evaluate(() => window.__cityChinatown.near())));
  await page.evaluate(() => window.__cityChinatown.act());
  await page.waitForTimeout(1200);
  await state("fortune");
  await page.evaluate(() => window.__cityChinatown.close());
  await warp(-32.9, 0.3, -31);
  await page.waitForTimeout(3000);
  console.log("near drum", JSON.stringify(await page.evaluate(() => window.__cityChinatown.near())));
  await page.evaluate(() => window.__cityChinatown.act());
  await state("drummed");
}
if (phone) {
  await shot(VIEWS[1][1]); await page.waitForTimeout(3000); await snap("phone-gate");
  await shot(VIEWS[2][1]); await page.waitForTimeout(3000); await snap("phone-avenue");
  await shot(null);
}
console.log("errors", errors);
await browser.close();
