#!/usr/bin/env node
/**
 * city-hub: photograph Dude Heaven (src/city/hub) floor by floor and play a
 * bit of everything: the elevator, the bar, a barber's chair, a set at the
 * squat rack, the rooftop shootout, ping pong, the VR arena, and the secret
 * (the cops chill out at the curb). Dev server on 5184.
 *
 *     node scripts/city-hub.mjs <outDir> [views|night|play|cops|phone]...
 *
 * Frames come through `__cityDebug.snapshot()` (page.screenshot() is blank
 * under SwiftShader).
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-hub";
const ONLY = process.argv.slice(3);
const want = (k) => !ONLY.length || ONLY.includes(k);
const PICK = (process.env.VIEWS ?? "").split(",").filter(Boolean);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const phone = ONLY.includes("phone");
const page = await browser.newPage(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(600000);
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
page.on("console", (m) => { if (m.type() === "error" && /hub|shader|THREE|WebGL/i.test(m.text())) { errors++; console.log("console", m.text().slice(0, 400)); } });
await page.goto("http://127.0.0.1:5184/city?spawn=dudeheaven&holiday=off&returning", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityHub && !!window.__cityDebug?.snapshot && !!window.__cityShot, null, { polling: 1000 });
await page.waitForTimeout(8000);
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (s) => page.evaluate((s) => window.__cityShot(s ? () => s : null), s);
const ui = async (label) => console.log(label, JSON.stringify(await page.evaluate(() => window.__cityHub.ui())));
const hub = (fn, ...a) => page.evaluate(([fn, a]) => window.__cityHub[fn](...a), [fn, a]);
const settle = (ms = 3000) => page.waitForTimeout(ms);
const X = 80, Z = 40;
const W = (lx, y, lz) => [X + lx, y, Z + lz];

const VIEWS = [
  ["outside", null, { eye: W(-26, 6, -38), look: W(0, 12, 0), fov: 58 }],
  ["front", null, { eye: W(0, 2.2, -24), look: W(0, 6, -12), fov: 64 }],
  ["aerial", null, { eye: W(-40, 60, -40), look: W(0, 20, 0), fov: 50 }],
  ["lobby", "lobby", { eye: W(-9, 3.4, -11.5), look: W(4, 2.4, 6), fov: 72 }],
  ["lobby-back", "lobby", { eye: W(6, 3, 0), look: W(-6, 2, -11), fov: 72 }],
  ["barber", "lobby", { eye: W(-4, 2.2, 2.5), look: W(-11, 1.3, 8), fov: 70 }],
  ["vr-lab", "lobby", { eye: W(3.5, 2.4, 2), look: W(9, 1, 8), fov: 70 }],
  ["club", "club", { eye: W(-3, 11.6, 10), look: W(4, 9.2, -6), fov: 74 }],
  ["stage", "club", { eye: W(-2, 10.5, -2), look: W(10, 10, -2), fov: 66 }],
  ["bar", "club", { eye: W(-4, 10.4, 6), look: W(-11, 9.2, -6), fov: 70 }],
  ["gym", "gym", { eye: W(-11, 18.6, -11), look: W(6, 16, 6), fov: 76 }],
  ["games", "games", { eye: W(-11, 23.8, 11), look: W(3, 21, -4), fov: 76 }],
  ["roof", "roof", { eye: W(14, 34, 20), look: W(0, 26, -2), fov: 62 }],
];
if (want("views") || want("night")) {
  const night = !want("views");
  if (night) { await page.evaluate(() => window.__citySky?.set?.("night") ?? window.__cityDay?.(false)); await settle(4000); }
  else await page.evaluate(() => window.__cityDay?.(true));
  for (const [name, floor, v] of VIEWS) {
    if (PICK.length && !PICK.includes(name)) continue;
    if (floor) { await hub("go", floor); await settle(1500); }
    await shot(v);
    await settle(3000);
    await snap((night ? "night-" : "") + name);
  }
  await shot(null);
}
const stationAt = async (floor, lx, lz) => { await hub("to", floor, lx, lz); await settle(2500); const n = await hub("near"); console.log("near", floor, lx, lz, JSON.stringify(n)); return n && (await hub("act")); };
if (want("play")) {
  await hub("go", "lobby"); await settle(2000);
  if (await stationAt("lobby", 0, 6.6)) { await ui("lift panel"); await snap("play-lift"); await hub("pick", "club"); await settle(12000); await ui("after ride"); console.log("floor", await hub("floor")); }
  await hub("close");
  if (await stationAt("club", -9.3, -3)) { await hub("pick", "float"); await settle(1500); await ui("bar"); await snap("play-bar"); }
  await hub("close");
  if (await stationAt("gym", -9.6, -7.7)) {
    for (let i = 0; i < 14; i++) { await hub("press"); await settle(900); }
    await ui("gym"); await snap("play-gym");
  }
  await hub("close");
  if (await stationAt("games", 4.2, -6.4)) {
    for (let i = 0; i < 10; i++) { await settle(900); await hub("press"); }
    await ui("pong"); await snap("play-pong");
  }
  await hub("close");
  if (await stationAt("roof", 6, 1.2)) {
    for (let i = 0; i < 3; i++) { await hub("press"); await settle(700); await hub("release"); await settle(4000); }
    await ui("shoot"); await snap("play-shoot");
  }
  await hub("close");
  if (await stationAt("lobby", -9.6, 7)) { await hub("pick", "fade"); await settle(4000); await ui("barber"); await snap("play-barber"); }
  await hub("close");
  if (await stationAt("lobby", 6, 6)) { await settle(15000); await ui("vr"); await snap("play-vr"); await hub("close"); await settle(3000); }
}
if (want("holo")) {
  await hub("toHolo"); await settle(4000);
  for (let i = 0; i < 4; i++) { await settle(5000); console.log("holo pos", JSON.stringify(await page.evaluate(() => window.__cityPlayer?.() ?? window.__cityDebug?.player?.()))); }
  await snap("holo");
  await hub("go", "lobby"); await settle(3000);
}
if (want("cops")) {
  await hub("close");
  await page.evaluate(() => window.__cityWarp(80, 0.3, 21));
  await page.evaluate(() => window.__cityMayhem?.setHeat?.(0));
  for (let i = 0; i < 8; i++) {
    await settle(8000);
    const d = await page.evaluate(() => window.__cityMayhem?.debug?.());
    console.log("cops", d?.heat?.toFixed?.(2), JSON.stringify(d?.cops));
  }
  await shot({ eye: [56, 3.2, 18.5], look: [65, 1.2, 23.5], fov: 58 });
  await settle(3000); await snap("cops-wide");
  await shot({ eye: [61.2, 1.7, 25.4], look: [64.2, 1.2, 24], fov: 55 });
  await settle(3000); await snap("cops-chill");
  await shot(null);
}
console.log("errors", errors);
await browser.close();
