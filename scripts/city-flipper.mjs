#!/usr/bin/env node
/**
 * city-flipper: the Flipper portal on /city's south beach. Dev server on 5184.
 *
 *     node scripts/city-flipper.mjs <outDir> [views|picker|ride|all5]...
 *
 * The ride is stepped with `__cityFlipper.sim(input, seconds)` (30 Hz, no
 * drawing), since SwiftShader draws under a frame a second; only the photos
 * wait for a frame. `ride` transforms, swims, breaches, flips and climbs off
 * and fails if any of it does not happen. `all5` photographs every animal.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-flipper";
const ONLY = process.argv.slice(3);
const want = (k) => !ONLY.length || ONLY.includes(k);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const phone = ONLY.includes("phone");
const page = await browser.newPage(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(600000);
let fails = 0;
page.on("pageerror", (e) => { fails++; console.log("pageerror", String(e).slice(0, 400)); });
page.on("console", (m) => { if (m.type() === "error" && /flipper|shader|THREE|WebGL/i.test(m.text())) { fails++; console.log("console", m.text().slice(0, 400)); } });
await page.goto("http://127.0.0.1:5184/city?spawn=flipper&holiday=off", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityFlipper && !!window.__cityDebug?.snapshot && !!window.__cityLandmarks, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay?.(true));
const snap = async (name, wait = 2500) => {
  await page.evaluate(() => window.__cityFlipper.snapCam());
  await page.waitForTimeout(wait);
  const url = await page.evaluate(() => window.__cityDebug.snapshot());
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64"));
  console.log("→", name);
};
const F = (fn, ...arg) => page.evaluate(([fn, arg]) => window.__cityFlipper[fn](...arg), [fn, arg]);
const shot = (s) => page.evaluate((s) => window.__cityLandmarks.shot(s), s);
const check = (ok, label) => { console.log(ok ? "ok  " : "FAIL", label); if (!ok) fails++; };
const st = await F("state");
const P = await page.evaluate(() => window.__cityFlipper.portal.toArray());
console.log("portal", P, "spot", JSON.stringify(await page.evaluate(() => window.__cityFlipper.spot)));

if (want("views")) {
  await shot({ eye: [P[0] - 14, 6, P[2] - 22], look: [P[0], 3, P[2]], fov: 55 });
  await snap("portal-beach", 4000);
  await shot({ eye: [P[0] + 6, 3, P[2] + 14], look: [P[0], 3, P[2]], fov: 55 });
  await snap("portal-from-sea");
  await shot(null);
  await snap("spawn");
  const u = await F("ui");
  check(u.near, "spawn is near the portal");
}

if (want("picker") || want("ride") || want("all5")) {
  // Walk into the ring: the picker opens by itself.
  await page.evaluate(([x, y, z]) => window.__cityWarp(x, 0.5, z), P);
  await page.waitForTimeout(3000);
  const u = await F("ui");
  check(u.picking, "stepping into the ring opens the picker");
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `${OUT}/picker.png` });
  console.log("→ picker");
}

if (want("ride")) {
  await page.click('[data-flipper-pick="dolphin"]');
  await page.waitForTimeout(500);
  let u = await F("ui");
  check(u.phase === "transform" && !u.picking, "picking starts the transformation");
  await F("sim", {}, 0.7);
  await snap("transform-rise", 2500);
  await F("sim", {}, 0.8);
  await snap("transform-flash", 2500);
  await F("sim", {}, 1.0);
  await snap("transform-leap", 2500);
  await F("sim", {}, 1.2);
  u = await F("ui");
  check(u.phase === "ride", "the leap lands in the sea and the ride starts");
  await F("sim", { fwd: true }, 2);
  await snap("ride-chase", 3000);
  u = await F("ui");
  check(u.speed > 40, `swimming fast (${u.speed} mph)`);
  // Dive deep, then let go: a breach.
  await F("sim", { back: true }, 1.6);
  await F("sim", {}, 0.35);
  u = await F("ui");
  console.log("after release", JSON.stringify(u));
  await snap("breach", 3000);
  check(u.air, "letting go from a dive breaches");
  await F("sim", { steer: 1 }, 0.5);
  await F("sim", {}, 2.5);
  u = await F("ui");
  console.log("landed", JSON.stringify(u));
  check(!u.air && u.lastAir > 2, `landed after big air (${u.lastAir} m)`);
  // Turn round and swim flat out at the beach: it must turn away, never beach itself.
  await F("sim", { steer: 1 }, 1.7);
  let minDepth = Infinity;
  for (let i = 0; i < 20; i++) {
    await F("sim", { fwd: true }, 1);
    const s = (await F("state")).rider;
    minDepth = Math.min(minDepth, await F("depth", s.x, s.z));
  }
  const p = await F("player");
  console.log("after 20 s at the shore", p.map((v) => v.toFixed(1)).join(","), "shallowest", minDepth.toFixed(2));
  check(minDepth >= 2, "never ran aground");
  await snap("at-the-shore", 3000);
  await F("leave");
  await page.waitForTimeout(2000);
  u = await F("ui");
  check(u.phase === "idle", "E climbs off");
  await snap("climbed-off", 3000);
}

if (want("all5")) {
  for (const k of ["orca", "shark", "swordfish", "otter", "dolphin"]) {
    await page.evaluate(() => window.__cityFlipper.go());
    await page.waitForTimeout(800);
    await F("choose", k);
    await F("sim", {}, 3.6);
    await F("sim", { fwd: true }, 1.2);
    await snap(`animal-${k}`, 3500);
    await F("leave");
    await page.waitForTimeout(1500);
  }
}
console.log(fails ? `${fails} FAIL` : "all ok");
await browser.close();
process.exit(fails ? 1 : 0);
