#!/usr/bin/env node
/**
 * city-hill — photographs Vibe Hill (the cable cars, the Painted Ladies, the
 * Crooked Street), rides a car and runs the Crooked Street Dash by warping
 * through its hairpins. Frames come through `__cityDebug.snapshot()`
 * (page.screenshot() is blank under SwiftShader).
 *
 *     node scripts/city-hill.mjs <outDir> [views|ride|dash|night|all]
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-hill";
const MODE = process.argv[3] ?? "all";
const SKY = process.env.SKY ?? "day";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: Number(process.env.W ?? 1280), height: Number(process.env.H ?? 760) } });
let bad = 0;
const page = await ctx.newPage();
page.setDefaultTimeout(400000);
page.on("pageerror", (e) => { bad++; console.log("pageerror", String(e.stack ?? e).slice(0, 700)); });
page.on("console", (m) => { if (m.type() === "error" && /hill|cable|shader|THREE/i.test(m.text())) { bad++; console.log("console", m.text().slice(0, 300)); } });
await page.route("**/functions/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
await page.goto(`http://127.0.0.1:5184/city?net=off&holiday=off&sky=${SKY}&spawn=hill`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityHill && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (s) => page.evaluate((s) => window.__cityLandmarks.shot(s), s);
const hill = (fn, ...a) => page.evaluate(([fn, a]) => window.__cityHill[fn](...a), [fn, a]);
const settle = (ms = 2500) => page.waitForTimeout(ms);
const all = MODE === "all";

if (all || MODE === "views" || MODE === "night") {
  const tag = MODE === "night" ? "night-" : "";
  // Put car 0 mid-climb for the photos.
  await hill("freeze", true);
  let cars = await hill("cars");
  for (let k = 0; k < 60 && !(cars[0].v > 3 && cars[0].x < -230 && cars[0].x > -270); k++) {
    await hill("freeze", false); await hill("seek", 3); await hill("freeze", true); cars = await hill("cars");
  }
  console.log("cars", JSON.stringify(cars.map((c) => ({ x: c.x.toFixed(1), y: c.y.toFixed(1), at: c.at, v: c.v.toFixed(1) }))));
  const c = cars[0];
  await page.evaluate(([x, y, z]) => window.__cityWarp(x, y, z), [-186, 1, 120]);
  await settle(4000);
  await shot({ eye: [-150, 70, 210], look: [-262, 14, 128], fov: 55 }); await settle(); await snap(`${tag}01-aerial`);
  await shot({ eye: [-178, 6, 137], look: [-260, 22, 140], fov: 60 }); await settle(); await snap(`${tag}02-up-the-street`);
  await shot({ eye: [c.x + 9, c.y + 4.5, c.z - 8], look: [c.x - 1, c.y + 1.5, c.z], fov: 50 }); await settle(); await snap(`${tag}03-cable-car`);
  await shot({ eye: [-250, 50, 70], look: [-255, 12, 100], fov: 55 }); await settle(); await snap(`${tag}04-crooked-street`);
  await shot({ eye: [-306, 34.5, 118], look: [-200, 8, 112], fov: 62 }); await settle(); await snap(`${tag}05-summit-view`);
  await shot({ eye: [-330, 45, 60], look: [-262, 15, 135], fov: 55 }); await settle(); await snap(`${tag}06-from-the-bay`);
  await shot(null);
  await hill("freeze", false);
}

if (all || MODE === "ride") {
  await hill("go", "cablecar");
  await settle(3000);
  const r0 = await page.evaluate(() => ({ riding: window.__cityHill.riding(), ride: window.__cityHill.ride(), ui: window.__cityHill.ui() }));
  console.log("boarded", JSON.stringify(r0));
  if (!r0.riding) { bad++; console.log("FAIL: did not board"); }
  await snap("10-aboard-own-camera");
  // Ride: jump the clock along (the car runs on the wall clock).
  for (let k = 0; k < 8; k++) {
    await hill("seek", 4);
    await settle(2500);
    const st = await page.evaluate(() => ({ riding: window.__cityHill.riding(), car: window.__cityHill.cars(), me: window.__cityLiveMap?.me?.() }));
    const i = Number((await hill("ride"))?.split(":")[1] ?? 0);
    console.log(`t+${(k + 1) * 4}s riding=${st.riding} car x=${st.car[i].x.toFixed(1)} y=${st.car[i].y.toFixed(1)} me=${JSON.stringify(st.me)}`);
  }
  await snap("11-riding-up-the-hill");
  if (!(await hill("riding"))) { bad++; console.log("FAIL: fell off the car"); }
  await hill("act");
  await settle(1500);
  console.log("after hop off riding=", await hill("riding"));
}

if (all || MODE === "dash") {
  await hill("go", "crooked");
  await settle(3000);
  console.log("at gate ui", JSON.stringify(await hill("ui")));
  await hill("act");
  // Wait out the countdown (dt is capped per frame, so it can take a while here).
  await page.waitForFunction(() => window.__cityHill.ui().dash?.phase === "run", null, { timeout: 300000, polling: 500 });
  const path = await hill("path");
  for (const p of path) {
    await page.evaluate(([x, y, z]) => window.__cityWarp(x, y, z), [p.x, p.y, p.z]);
    await settle(900);
  }
  await settle(2000);
  const d = await hill("ui");
  console.log("dash result", JSON.stringify(d.dash));
  // Warping is faster than any real run, so the Dash refuses to pay for it:
  // a "too fast" refusal with every hairpin passed is the pass here.
  if (d.dash?.passed !== d.dash?.total || !(d.dash?.phase === "done" || /impossibly fast/.test(d.dash?.msg ?? ""))) { bad++; console.log("FAIL: dash did not finish"); }
  await snap("20-dash-finish");
  await page.screenshot({ path: `${OUT}/21-dash-hud.png` });
}

console.log(bad ? `FAIL ${bad}` : "ok");
await browser.close();
process.exit(bad ? 1 : 0);
