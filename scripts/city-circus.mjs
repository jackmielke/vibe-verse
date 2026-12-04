#!/usr/bin/env node
/**
 * city-circus: photograph the Vibe Circus, run its tricks, ride the lion and
 * play Balloon Blades. Dev server on 5184.
 *
 *     node scripts/city-circus.mjs <outDir> [views|tricks|ride|knife|phone]...
 *
 * Frames come through `__cityDebug.snapshot()` (page.screenshot() is blank
 * under SwiftShader). The show runs on `dt`, so `__cityCircus.settle(sec)`
 * steps it without drawing; SwiftShader alone would take minutes per trick.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-circus";
const ONLY = process.argv.slice(3);
const want = (k) => !ONLY.length || ONLY.includes(k);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const phone = ONLY.includes("phone");
const page = await browser.newPage(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(600000);
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
page.on("console", (m) => { if (m.type() === "error" && /circus|shader|THREE|WebGL/i.test(m.text())) { errors++; console.log("console", m.text().slice(0, 400)); } });
await page.goto("http://127.0.0.1:5184/city?spawn=circus&holiday=off", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityCircus && !!window.__cityDebug?.snapshot && !!window.__cityLandmarks, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay?.(true));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (s) => page.evaluate((s) => window.__cityLandmarks.shot(s), s);
const A = [285, 100];
const GY = 2.8;
// Heights below were picked for a lawn at 1.6; shift them with the lawn.
const at = (x, y, z) => [A[0] + x, y + GY - 1.6, A[1] + z];
const ui = async (label) => console.log(label, JSON.stringify(await page.evaluate(() => window.__cityCircus.ui())));
const settle = (s) => page.evaluate((s) => window.__cityCircus.settle(s), s);
const beasts = async () => page.evaluate(() => window.__cityCircus.beasts());
const T = [12, 0];
const tAt = (x, y, z) => at(T[0] + x, y, T[1] + z);

if (want("views")) {
  await shot(null);
  await snap("spawn");
  const views = [
    ["aerial", { eye: at(-95, 60, 70), look: at(4, 2, 0), fov: 50 }],
    ["approach", { eye: at(-100, 6, 14), look: at(-30, 7, 0), fov: 55 }],
    ["arch", { eye: at(-58, 3.6, 3), look: at(-40, 6, -1), fov: 60 }],
    ["midway", { eye: at(-42, 4, 8), look: at(-6, 4, -3), fov: 60 }],
    ["tent-door", { eye: at(-20, 3.2, 3), look: at(4, 4, 0), fov: 60 }],
    ["inside-wide", { eye: tAt(-17, 6.5, 6), look: tAt(1, 3, -1), fov: 70 }],
    ["ring", { eye: tAt(-6, 4.5, 9), look: tAt(0, 1.5, 0), fov: 60 }],
    ["booth", { eye: at(-24, 3.4, -2), look: at(-24, 3.2, -20), fov: 58 }],
    ["backlot", { eye: at(58, 12, -2), look: at(30, 4, 0), fov: 55 }],
  ];
  for (const [name, v] of views) {
    await shot(v);
    await page.waitForTimeout(2500);
    await snap(name);
  }
  await page.evaluate(() => window.__cityNight?.(true));
  await shot({ eye: at(-60, 14, 40), look: at(6, 6, 0), fov: 55 });
  await page.waitForTimeout(3000);
  await snap("night");
  await shot({ eye: tAt(-17, 6.5, 6), look: tAt(1, 3, -1), fov: 70 });
  await page.waitForTimeout(2500);
  await snap("inside-night");
  await page.evaluate(() => window.__cityDay?.(true));
  await shot(null);
}

if (want("tricks")) {
  // Stand inside the tent so the show is "on".
  await page.evaluate(([x, y, z]) => window.__cityWarp(x, y, z), tAt(-9, 2, 1));
  await page.waitForTimeout(2000);
  await page.evaluate(() => window.__cityCircus.trick("hoop"));
  // Step until the lion is in the air near the fire hoop.
  let best = null;
  for (let i = 0; i < 400; i++) {
    await settle(1 / 30);
    const l = (await beasts())[0];
    const dx = l.x - (A[0] + T[0] - 4.8);
    const dz = l.z - (A[1] + T[1]);
    if (l.y > GY + 0.9 && Math.hypot(dx, dz) < 1.2) { best = l; break; }
  }
  console.log("leap", JSON.stringify(best));
  await shot({ eye: tAt(-8, 3.2, 7.5), look: tAt(-4.8, 2.6, 0), fov: 50 });
  await page.waitForTimeout(2500);
  await snap("trick-fire-hoop");
  await settle(6);
  await page.evaluate(() => window.__cityCircus.trick("drum"));
  for (let i = 0; i < 300; i++) {
    await settle(1 / 15);
    const e = (await beasts())[1];
    if (e.y > GY + 0.7 && e.step === "hold") break;
  }
  await settle(0.8);
  await shot({ eye: tAt(-7, 4, -6), look: tAt(0, 3, 0), fov: 55 });
  await page.waitForTimeout(2500);
  await snap("trick-drum");
  await settle(5);
  await page.evaluate(() => window.__cityCircus.trick("spray"));
  await settle(2.2);
  await shot({ eye: tAt(-6, 3.5, 3), look: tAt(1, 3, 9), fov: 60 });
  await page.waitForTimeout(2500);
  await snap("trick-spray");
  await settle(4);
  await page.evaluate(() => window.__cityCircus.trick("roar"));
  await settle(1.5);
  await shot({ eye: tAt(-1, 2.2, -6.5), look: tAt(0, 1.5, 0), fov: 55 });
  await page.waitForTimeout(2500);
  await snap("trick-roar");
  await page.evaluate(() => window.__cityCircus.ovation());
  await settle(0.6);
  await shot({ eye: tAt(-17, 6.5, 6), look: tAt(1, 4, -1), fov: 70 });
  await page.waitForTimeout(2500);
  await snap("ovation");
  await ui("after-tricks");
  await shot(null);
}

if (want("ride")) {
  await settle(6);
  const l = (await beasts())[0];
  await page.evaluate(([x, z, y]) => window.__cityWarp(x + 1.5, y, z), [l.x, l.z, GY + 0.4]);
  await page.waitForTimeout(2500);
  await ui("by-lion");
  await page.evaluate(() => window.__cityCircus.mount("lion"));
  await page.waitForTimeout(4000);
  await ui("riding");
  await page.evaluate(() => window.__cityCircus.rideSim(1.2, { throttle: 1, steer: 0.3, jump: false, run: false }));
  await page.waitForTimeout(4000);
  await snap("ride-lion");
  await shot({ eye: tAt(-6, 3, 6), look: [l.x, GY + 0.9, l.z], fov: 55 });
  await page.waitForTimeout(500);
  const b = (await beasts())[0];
  await shot({ eye: [b.x - 4, GY + 1.8, b.z + 4], look: [b.x, GY + 0.8, b.z], fov: 50 });
  await page.waitForTimeout(3000);
  await snap("ride-lion-side");
  await shot(null);
  // Climb off, onto Peanut.
  await page.keyboard.press("KeyF");
  await page.waitForTimeout(2000);
  await page.evaluate(() => window.__cityCircus.mount("elephant"));
  await page.waitForTimeout(4000);
  await page.evaluate(() => window.__cityCircus.rideSim(1.0, { throttle: 1, steer: 0, jump: false, run: false }));
  await page.waitForTimeout(4000);
  await snap("ride-elephant");
  const e = (await beasts())[1];
  await shot({ eye: [e.x - 6, GY + 2.9, e.z - 5], look: [e.x, GY + 1.6, e.z], fov: 50 });
  await page.waitForTimeout(3000);
  await snap("ride-elephant-side");
  await shot(null);
  await page.keyboard.press("KeyF");
  await page.waitForTimeout(1500);
  await ui("off");
}

if (want("knife") || phone) {
  await page.evaluate(([x, y, z]) => window.__cityWarp(x, y, z), at(-24, 2, -9.6));
  await page.waitForTimeout(2500);
  await ui("at-counter");
  await page.keyboard.press("KeyE");
  await page.waitForTimeout(3500);
  await ui("knife");
  await snap("knife-start");
  // Throw at a few balloons, through the same API a tap uses.
  for (let k = 0; k < 6; k++) {
    const bl = (await page.evaluate(() => window.__cityCircus.balloons())).filter((b) => !b.popped);
    const eye = await page.evaluate(() => window.__cityCircus.eye());
    const t = bl[(k * 5) % bl.length];
    await page.evaluate(([e, t, miss]) => {
      const THREEv = { x: t.x - e[0] + miss, y: t.y - e[1], z: t.z - e[2] };
      const n = Math.hypot(THREEv.x, THREEv.y, THREEv.z);
      window.__cityCircus.throwRay(e, [THREEv.x / n, THREEv.y / n, THREEv.z / n]);
    }, [eye, t, k === 3 ? 0.9 : 0]);
    await page.evaluate(() => window.__cityCircus.settle(0.25));
  }
  // One in flight for the photo.
  {
    const bl = (await page.evaluate(() => window.__cityCircus.balloons())).filter((b) => !b.popped);
    const eye = await page.evaluate(() => window.__cityCircus.eye());
    const t = bl[0];
    await page.evaluate(([e, t]) => {
      const v = { x: t.x - e[0], y: t.y - e[1], z: t.z - e[2] };
      const n = Math.hypot(v.x, v.y, v.z);
      window.__cityCircus.throwRay(e, [v.x / n, v.y / n, v.z / n]);
    }, [eye, t]);
    await page.evaluate(() => window.__cityCircus.settle(0.12));
  }
  await page.waitForTimeout(3000);
  await snap(phone ? "phone-knife" : "knife-throw");
  // The HUD is HTML: page.screenshot shows it (over a blank canvas).
  await page.screenshot({ path: `${OUT}/${phone ? "phone" : "desk"}-knife-hud.png` });
  console.log("knife", JSON.stringify(await page.evaluate(() => window.__cityCircus.knife())));
  // Empty the rack and see the result card.
  for (let k = 0; k < 15; k++) {
    await page.evaluate(() => window.__cityCircus.throwRay(null, null));
    await page.evaluate(() => window.__cityCircus.settle(0.2));
  }
  await page.evaluate(() => window.__cityCircus.settle(2));
  await page.waitForTimeout(2500);
  await ui("knife-done");
  await snap(phone ? "phone-knife-done" : "knife-done");
  await page.screenshot({ path: `${OUT}/${phone ? "phone" : "desk"}-knife-done-hud.png` });
}
console.log("errors", errors);
await browser.close();
