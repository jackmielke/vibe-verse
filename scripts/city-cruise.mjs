#!/usr/bin/env node
/**
 * city-cruise: photograph The World (the residence ship off the south shore)
 * and World Landing, stand on every deck and check nobody falls through,
 * ride the tender out and back and fly the helicopter tour. Dev server on 5184.
 *
 *     node scripts/city-cruise.mjs <outDir> [views|night|decks|ride|lounge|phone]
 *
 * Frames come through `__cityDebug.snapshot()` (page.screenshot() is blank
 * under SwiftShader). Rides are clocks, so `__cityCruise.skip(s)` stands in
 * for waiting.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-cruise";
const modes = process.argv.slice(3);
const want = (m) => modes.length === 0 || modes.includes(m);
const phone = modes.includes("phone");
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(900000);
let errors = 0;
let fails = 0;
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
page.on("console", (m) => { if (m.type() === "error" && /cruise|world|shader|THREE|WebGL/i.test(m.text())) { errors++; console.log("console", m.text().slice(0, 400)); } });
await page.goto(`http://127.0.0.1:${process.env.PORT ?? 5184}/city?spawn=${modes.join() === "lounge" ? "lounge" : "theworld"}&holiday=off`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityCruise && !!window.__cityDebug?.snapshot && !!window.__cityLandmarks, null, { polling: 1000 });
await page.waitForTimeout(8000);
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (s) => page.evaluate((s) => window.__cityLandmarks.shot(s), s);
const S = { x: 40, z: 440 };
const W = (lx, y, lz) => [S.x + lx, y, S.z + lz];
const views = [
  ["from-beach", { eye: [60, 4, 200], look: W(0, 18, 0), fov: 50 }],
  ["broadside", { eye: W(10, 12, 140), look: W(0, 18, 0), fov: 55 }],
  ["bow-quarter", { eye: W(150, 25, 70), look: W(20, 16, 0), fov: 55 }],
  ["stern-terraces", { eye: W(-150, 30, 40), look: W(-70, 20, 0), fov: 50 }],
  ["aerial", { eye: W(-60, 120, 150), look: W(0, 10, 0), fov: 50 }],
  ["sundeck", { eye: W(-56, 38.5, -11), look: W(-10, 36, 2), fov: 65 }],
  ["lounge", { eye: W(39.5, 36.8, -6), look: W(52, 36, 4), fov: 70 }],
  ["bridge", { eye: W(59, 36.8, 9), look: W(71, 36.5, -4), fov: 70 }],
  ["helipad", { eye: W(106, 24, -22), look: W(80, 15, 0), fov: 60 }],
  ["bow-front", { eye: W(150, 20, -30), look: W(60, 22, 0), fov: 55 }],
  ["grand-stair", { eye: W(-122, 5, 4), look: W(-100, 8, 0), fov: 60 }],
  ["landing", { eye: [66, 4, 190], look: [60, 2, 240], fov: 60 }],
];
if (want("views") || phone) {
  await page.evaluate(() => window.__citySky("day"));
  await page.waitForTimeout(3000);
  for (const [name, v] of views) {
    await shot(v);
    await page.waitForTimeout(2500);
    await snap(`day-${name}`);
  }
}
if (want("night")) {
  await page.evaluate(() => window.__citySky("night"));
  await page.waitForTimeout(6000);
  for (const [name, v] of views.filter(([n]) => ["from-beach", "broadside", "stern-terraces", "sundeck", "lounge"].includes(n))) {
    await shot(v);
    await page.waitForTimeout(2500);
    await snap(`night-${name}`);
  }
  await page.evaluate(() => window.__citySky("day"));
}
if (want("decks")) {
  await shot(null);
  // Stand on every deck and stair landing; after a few frames nobody may have fallen.
  const spots = [
    ["platform", W(-110, 1.7, 0), 1.6],
    ["stair mid", W(-97.5, 8.5, 0), null],
    ["main deck stern", W(-94, 14.1, 8), 14],
    ["promenade", W(10, 14.1, 14), 14],
    ["foredeck", W(84, 14.1, 0), 14],
    ["terrace 1", W(-82, 17.6, 0), 17.5],
    ["terrace 3", W(-68, 24.6, -3), 24.5],
    ["terrace 5", W(-54, 31.6, 0), 31.5],
    ["sun deck", W(-20, 35.1, 8), 35],
    ["pool floor", W(-44, 34.1, 0), 34],
    ["lounge", W(46, 35.1, 0), 35],
    ["bridge", W(64, 35.1, 0), 35],
    ["wing", W(65, 35.1, -15), 35],
    ["landing", [60, 1.6, 240], 1.45],
  ];
  for (const [name, p, want] of spots) {
    await page.evaluate((p) => window.__cityDebug.teleport(p[0], p[1], p[2]), p);
    await page.waitForTimeout(4000);
    const at = await page.evaluate(() => window.__cityDebug.player());
    const ok = want === null ? at[1] > 1 : Math.abs(at[1] - want) < 0.25;
    if (!ok) fails++;
    console.log(ok ? "ok  " : "FELL", name, at.map((v) => v.toFixed(2)).join(","), JSON.stringify(await page.evaluate(() => window.__cityCruise.ui().deck)));
  }
}
if (want("ride")) {
  await shot(null);
  await page.evaluate(() => window.__cityCruise.go("landing"));
  await page.evaluate(() => window.__cityDebug.teleport(60, 1.6, 258));
  await page.waitForTimeout(4000);
  console.log("near", JSON.stringify(await page.evaluate(() => window.__cityCruise.ui().near)));
  await page.evaluate(() => window.__cityCruise.act());
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__cityCruise.skip(12));
  await page.waitForTimeout(4000);
  console.log("mid tender", JSON.stringify(await page.evaluate(() => ({ ui: window.__cityCruise.ui(), p: window.__cityDebug.player() }))));
  await snap("ride-tender");
  await page.evaluate(() => window.__cityCruise.skip(20));
  await page.waitForTimeout(5000);
  const p1 = await page.evaluate(() => window.__cityDebug.player());
  console.log("arrived", p1.map((v) => v.toFixed(2)).join(","), JSON.stringify(await page.evaluate(() => window.__cityCruise.ui().deck)));
  if (Math.abs(p1[1] - 1.6) > 0.3) fails++;
  await page.evaluate(() => window.__cityCruise.go("helipad"));
  await page.evaluate(() => window.__cityDebug.teleport(40 + 84, 14.1, 440 - 3));
  await page.waitForTimeout(4000);
  console.log("near", JSON.stringify(await page.evaluate(() => window.__cityCruise.ui().near)));
  await page.evaluate(() => window.__cityCruise.act());
  for (const t of [10, 18, 18]) {
    await page.evaluate((t) => window.__cityCruise.skip(t), t);
    await page.waitForTimeout(5000);
    console.log("heli", JSON.stringify(await page.evaluate(() => window.__cityCruise.debug().heli)));
    await snap(`ride-heli-${t}`);
  }
  await page.evaluate(() => window.__cityCruise.skip(60));
  await page.waitForTimeout(5000);
  const p2 = await page.evaluate(() => window.__cityDebug.player());
  console.log("landed", p2.map((v) => v.toFixed(2)).join(","));
  if (Math.abs(p2[1] - 14) > 0.3) fails++;
}
if (want("ride")) {
  // The helicopter's whole route, sampled, against every collision box in the city.
  const clear = await page.evaluate(async () => {
    const L = await import("/src/city/cruise/layout.ts");
    const boxes = window.__cityLiveMap?.boxes?.() ?? [];
    const pad = L.HELI_PATH[0];
    let worst = { gap: Infinity, t: 0, at: null };
    for (let t = 6; t < L.HELI_T - 6; t += 0.25) {
      const h = L.heliAt(t);
      for (const b of boxes) {
        // The rotor is about 6 m across from the hub.
        if (h.x < b.minX - 7 || h.x > b.maxX + 7 || h.z < b.minZ - 7 || h.z > b.maxZ + 7) continue;
        // Floating things (the Life Star, sky islands) well above the rotor do not count.
        if (b.base > h.y + 12) continue;
        // Near the pad it is climbing or settling on purpose; it only has to
        // clear the ship. Out on the tour it should keep well above the roofs.
        const nearPad = Math.hypot(h.x - pad[0], h.z - pad[2]) < 30;
        const gap = h.y - b.height - (nearPad ? 0 : 13);
        if (gap < worst.gap) worst = { gap, t, at: [Math.round(h.x), Math.round(h.y), Math.round(h.z)] };
      }
    }
    return { boxes: boxes.length, ...worst };
  });
  console.log("heli clearance", JSON.stringify(clear));
  if (clear.gap < 2) fails++;
}
if (want("lounge")) {
  // Through the lounge's doors into the real room (src/lounge), and back on deck.
  await page.evaluate(() => window.__cityCruise.go("lounge"));
  await page.waitForTimeout(3000);
  const near = await page.evaluate(() => window.__cityCruise.ui().near?.verb);
  const before = await page.evaluate(() => window.__cityDebug.player());
  console.log("near", near);
  if (!/lounge/i.test(near ?? "")) fails++;
  await page.evaluate(() => window.__cityCruise.act());
  await page.waitForSelector("[data-lounge=ready]", { timeout: 120000 });
  const url = await page.evaluate(() => window.__lounge.shot(2));
  writeFileSync(`${OUT}/lounge-inside.jpg`, Buffer.from(url.split(",")[1], "base64"));
  await page.keyboard.down("w");
  await page.waitForTimeout(2500);
  await page.keyboard.up("w");
  console.log("inside", JSON.stringify(await page.evaluate(() => window.__lounge.state().at)));
  await page.keyboard.press("Escape");
  await page.waitForSelector("[data-lounge]", { state: "detached" });
  await page.waitForTimeout(3000);
  const after = await page.evaluate(() => window.__cityDebug.player());
  const moved = Math.hypot(after[0] - before[0], after[2] - before[2]);
  console.log("back on deck, city moved us", moved.toFixed(2), "hook gone", await page.evaluate(() => !window.__lounge));
  if (moved > 1) fails++;
  await snap("lounge-back");
}
console.log("errors", errors, "fails", fails);
await browser.close();
process.exit(errors || fails ? 1 : 0);
