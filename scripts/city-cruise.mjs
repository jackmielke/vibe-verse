#!/usr/bin/env node
/**
 * city-cruise: photograph The World (the residence ship off the south shore)
 * and World Landing, stand on every deck and check nobody falls through,
 * ride the tender out and back, fly the helicopter off the bow and land it,
 * and walk the rooms inside (Galley, Atrium, Cove, Spa). Dev server on 5184.
 *
 *     node scripts/city-cruise.mjs <outDir> [views|night|decks|ride|inside|lounge|phone]
 *     (lounge map also opens the table map there and travels by it)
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
  // The helicopter is yours: E on the pad takes the controls, fly off the bow,
  // turn round and set her down again.
  await page.evaluate(() => window.__cityCruise.go("helipad"));
  await page.evaluate(() => window.__cityDebug.teleport(40 + 84, 14.1, 440 - 3));
  await page.waitForTimeout(4000);
  console.log("near", JSON.stringify(await page.evaluate(() => window.__cityCruise.ui().near)));
  await page.evaluate(() => window.__cityCruise.act());
  await page.waitForTimeout(3000);
  const h0 = await page.evaluate(() => window.__cityCruise.heli());
  console.log("took off?", JSON.stringify(h0));
  if (!h0.flying) fails++;
  await page.evaluate(() => window.__cityCruise.heliSim({ flap: true }, 3));
  await page.evaluate(() => window.__cityCruise.heliSim({ flap: true, throttle: 1 }, 4));
  await page.waitForTimeout(4000);
  const h1 = await page.evaluate(() => window.__cityCruise.heli());
  console.log("flying", JSON.stringify(h1.flight));
  await snap("heli-flying");
  if (!h1.flight || h1.flight.y < 20) fails++;
  await page.evaluate(() => window.__cityCruise.land());
  await page.waitForTimeout(6000);
  const h2 = await page.evaluate(() => window.__cityCruise.heli());
  console.log("parked", JSON.stringify(h2));
  if (h2.flying) fails++;
}
if (want("inside")) {
  // Walk in off the promenade and stand in every room.
  await page.evaluate(() => window.__citySky("day"));
  await shot(null);
  const rooms = [
    ["galley", -38, 0, [-44, 0], [-30, 0]],
    ["atrium", -17, 0, [-28, -2], [-6, 2]],
    ["cove", 8, 0, [-2, 5], [18, -7]],
    ["spa", 30, 0, [22, 6], [39, -6]],
  ];
  await page.evaluate((p) => window.__cityDebug.teleport(p[0], p[1], p[2]), W(-38, 14.1, 14));
  await page.waitForTimeout(4000);
  for (const [name, x, z, eye, look] of rooms) {
    await page.evaluate((p) => window.__cityDebug.teleport(p[0], p[1], p[2]), W(x, 14.1, z));
    await page.waitForTimeout(4000);
    const at = await page.evaluate(() => window.__cityDebug.player());
    const ui = await page.evaluate(() => window.__cityCruise.ui());
    const ok = Math.abs(at[1] - 14) < 0.25 && (ui.deck ?? "").includes("The ");
    if (!ok) fails++;
    console.log(ok ? "ok  " : "BAD ", name, at.map((v) => v.toFixed(2)).join(","), JSON.stringify(ui.deck));
    await shot({ eye: W(eye[0], 15.9, eye[1]), look: W(look[0], 14.9, look[1]), fov: 70 });
    await page.waitForTimeout(3000);
    await snap(`inside-${name}`);
  }
  await shot({ eye: W(-17, 15.5, 22), look: W(-17, 15, 12), fov: 60 });
  await page.waitForTimeout(3000);
  await snap("inside-doors");
  await shot(null);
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
  // Escape shuts the map and leaves you in the room; "Go there" on it lands you in the city.
  if (modes.includes("map")) {
    await page.evaluate(() => window.__lounge.desk(true)); await page.waitForFunction(() => window.__lounge.state().desk.open && window.__lounge.state().desk.ready, null, { timeout: 60000 });
    await page.getByRole("button", { name: "Close the map" }).waitFor({ timeout: 30000 }); await page.keyboard.press("Escape"); await page.waitForTimeout(1500);
    const still = await page.evaluate(() => !!window.__lounge && !window.__lounge.state().desk.open); console.log("escape shuts only the map", still); if (!still) fails++;
    await page.evaluate(() => window.__lounge.desk(true)); const field = page.getByRole("combobox"); await field.waitFor({ timeout: 30000 }); await field.fill("pyramid"); await field.press("Enter");
    await page.getByRole("button", { name: "Go there" }).dispatchEvent("click", {}, { timeout: 60000 }); await page.waitForSelector("[data-lounge]", { state: "detached", timeout: 60000 }); await page.waitForTimeout(6000);
    const at = await page.evaluate(() => window.__cityDebug.player().slice(0, 3).map(Math.round)); console.log("landed", at.join(" "), page.url()); if (Math.hypot(at[0] - 860, at[2] + 60) > 160) fails++;
    await browser.close(); process.exit(fails ? 1 : 0);
  }
  console.log("inside", JSON.stringify(await page.evaluate(() => window.__lounge.state().at)));
  // Out by the door ("door" as a second mode) or Escape: either way the city walks you out onto the open deck.
  if (modes.includes("door")) await page.evaluate(() => { window.__lounge.go(5.3, -3.72, Math.PI); window.__lounge.settle(0.1); window.__lounge.act(); window.__lounge.settle(3.7); });
  else await page.keyboard.press("Escape");
  await page.waitForSelector("[data-lounge]", { state: "detached", timeout: 60000 });
  const deck = await page.waitForFunction(() => { const [x, , z] = window.__cityDebug.player(); return x < 74.5 && z < 435 && !document.querySelector("[data-daylight]"); }, null, { timeout: 90000 }).then(() => true, () => false);
  const after = await page.evaluate(() => window.__cityDebug.player());
  console.log("out on deck", deck, after.slice(0, 3).map((v) => v.toFixed(1)).join(" "), "hook gone", await page.evaluate(() => !window.__lounge));
  if (!deck || Math.abs(after[1] - before[1]) > 0.3) fails++;
  await page.waitForTimeout(1500);
  await snap("lounge-back");
}
console.log("errors", errors, "fails", fails);
await browser.close();
process.exit(errors || fails ? 1 : 0);
