#!/usr/bin/env node
/**
 * city-ballpark: photograph the Vibe Ballpark and play a Home Run Derby.
 * Dev server on 5184.
 *
 *     node scripts/city-ballpark.mjs <outDir> [views|lift|derby|keys|pitcher|game|seat|phone]...
 *
 * `keys` plays with the real keyboard (E down loads, E up swings, Space must
 * not lift you out of the box), `pitcher` photographs Robo-Ace's delivery,
 * `game` stands in a Column Killers at Vibe Signs game (`gameAt`), `seat`
 * sits you in the stands.
 *
 * Frames come through `__cityDebug.snapshot()` (page.screenshot() is blank
 * under SwiftShader). A pitch crosses the plate between two SwiftShader
 * frames, so the derby is driven with `__cityBallpark.swingAt(err, aim, power)` and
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
const A = [-420, 330];
const GY = 60.8; // the field's height in the world: the island floats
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
    ["from-city", { eye: [10, 30, 250], look: at(0, -10, 0), fov: 50 }],
    ["from-hill", { eye: [-300, 36, 150], look: at(0, -6, 0), fov: 60 }],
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
if (want("lift")) {
  await bp("hill");
  await page.waitForTimeout(3000);
  console.log("at hill pad", JSON.stringify(await bp("ui")));
  await shot({ eye: [-292, 40, 178], look: at(0, 0, 0), fov: 62 });
  await page.waitForTimeout(2500);
  await snap("lift-pad");
  await shot(null);
  await bp("act");
  for (const [name, sec] of [["lift-ride", 4.5], ["lift-arrive", 6]]) {
    await bp("settle", sec);
    await page.waitForTimeout(3000);
    await snap(name);
    console.log(name, JSON.stringify(await bp("ui")));
  }
  await page.waitForTimeout(3000);
  console.log("after", JSON.stringify(await page.evaluate(() => window.__cityLiveMap?.me?.() ?? null)));
}
if (want("derby") || phone) {
  await bp("plate");
  await page.waitForTimeout(2500);
  console.log("near", JSON.stringify(await bp("ui")));
  await bp("act");
  await page.waitForTimeout(3000);
  await bp("settle", 2.0);
  await page.waitForTimeout(2000);
  await bp("setAim", 0.1, 0.95);
  await page.waitForTimeout(2000);
  await snap("derby-windup");
  // Into the pitch: the ball most of the way to the plate, the ring loaded
  // and on it. Snapped straight away: the game keeps running between frames.
  for (let i = 0; i < 200; i++) {
    const d = await bp("debug");
    if (d.phase === "pitch" && d.phaseT > d.pitch.flight * 0.6) break;
    if (d.phase === "windup" && d.phaseT > 0.6) await bp("press");
    if (d.phase === "pitch") await bp("setAim", d.pitch.loc[0] + 0.03, d.pitch.loc[1] + 0.02);
    await bp("settle", 0.04);
  }
  await snap("derby-pitch");
  console.log("pitch", JSON.stringify((await bp("debug")).pitch), JSON.stringify(await bp("ui")));
  // A slightly early, fully loaded swing with the ring on the ball: pulled to right, into the cove.
  let o = null;
  for (let tries = 0; tries < 6 && !o; tries++) {
    o = await bp("swingAt", -0.03, [0, 0], 1);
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
  // [timing error, ring offset, load]
  const errs = [
    [0.01, [0, -0.04], 1],
    [0.2, [0, 0], 1],
    [-0.02, [0.05, 0], 1],
    [0.0, [0, 0.15], 1],
    [0.03, [0, 0], 0],
    [0.0, [0.3, 0], 1],
    [-0.01, [0, -0.06], 0.8],
    [0.3, [0, 0], 1],
    [0.0, [0, 0], 1],
    [0.2, [0, 0], 1],
    [0.2, [0, 0], 1],
    [0.2, [0, 0], 1],
    [0.2, [0, 0], 1],
    [0.2, [0, 0], 1],
  ];
  for (const [e, aim, pw] of errs) {
    const u = await bp("ui");
    if (u.mode !== "bat") break;
    await bp("settle", 2.0);
    let r = null;
    for (let tries = 0; tries < 8 && r === null; tries++) {
      const d = await bp("debug");
      if (d.phase === "windup" || d.phase === "pitch") r = (await bp("swingAt", e, aim, pw)) ?? "whiff";
      else await bp("settle", 0.4);
    }
    for (let i = 0; i < 60; i++) {
      const q = await bp("debug");
      if (q.mode !== "bat" || q.phase === "ready") break;
      await bp("settle", 0.25);
    }
    const d = await bp("debug");
    console.log("pitch", d.pitch.kind, e, JSON.stringify(aim), pw, d.last?.verdict, d.last?.feet, "HR", d.homers, "outs", d.outs);
  }
  await bp("settle", 4);
  await page.waitForTimeout(2500);
  console.log("end", JSON.stringify(await bp("ui")));
  await snap("derby-end");
  // Fireworks: another round, one homer, photographed from the stands as it lands.
  await bp("again");
  let fw = null;
  for (let tries = 0; tries < 20 && !(fw && (fw.verdict === "homer" || fw.verdict === "splash")); tries++) {
    await bp("settle", 0.4);
    const d = await bp("debug");
    if (d.phase === "windup" || d.phase === "pitch") fw = await bp("swingAt", 0.0, [0, -0.04], 1);
    if (fw && fw.verdict !== "homer" && fw.verdict !== "splash") { await bp("settle", 4); fw = null; }
  }
  for (let i = 0; i < 60; i++) {
    const d = await bp("debug");
    if (d.phase === "result") break;
    await bp("settle", 0.1);
  }
  await bp("settle", 0.5);
  await shot({ eye: at(-30, 20, 60), look: at(-5, 30, -60), fov: 65 });
  await snap("derby-fireworks");
  await shot(null);
}
if (want("keys")) {
  await bp("plate");
  await page.waitForTimeout(2500);
  await page.keyboard.press("KeyE");
  await page.waitForTimeout(1500);
  const y0 = await page.evaluate(() => window.__cityLiveMap?.me?.()?.y ?? null);
  console.log("in the box", JSON.stringify((await bp("ui")).mode));
  // Space does nothing at the plate now.
  await page.keyboard.down("Space");
  await page.waitForTimeout(4000);
  await page.keyboard.up("Space");
  const d0 = await bp("debug");
  console.log("after Space", JSON.stringify({ mode: d0.mode, swung: d0.last }), "y", y0, await page.evaluate(() => window.__cityLiveMap?.me?.()?.y ?? null));
  // E down loads, E up swings (whatever the result: the point is that it swung).
  for (let i = 0; i < 80; i++) {
    const d = await bp("debug");
    if (d.phase === "windup") break;
    await bp("settle", 0.1);
  }
  await page.keyboard.down("KeyE");
  await page.waitForTimeout(300);
  const loading = (await bp("ui")).loading;
  await page.keyboard.up("KeyE");
  await bp("settle", 3);
  const d1 = await bp("debug");
  console.log("E swing", JSON.stringify({ loading, last: d1.last, outs: d1.outs, homers: d1.homers }));
  if (!loading || !d1.last || d1.last.verdict === "take" || d1.last.verdict === "looking") { errors++; console.log("E did not swing"); }
  await page.keyboard.press("Escape");
  await page.waitForTimeout(1500);
  console.log("left", (await bp("ui")).mode);
}
if (want("pitcher")) {
  await bp("plate");
  await page.waitForTimeout(2000);
  await bp("act");
  await shot({ eye: at(7, 2.6, 22), look: at(0, 1.8, 17.6), fov: 45 });
  for (let i = 0; i < 80; i++) {
    const d = await bp("debug");
    if (d.phase === "windup") break;
    await bp("settle", 0.05);
  }
  for (const [name, dt] of [["pitcher-1-set", 0.05], ["pitcher-2-kick", 0.65], ["pitcher-3-cock", 0.55], ["pitcher-4-release", 0.42], ["pitcher-5-follow", 0.35]]) {
    await bp("settle", dt);
    await page.waitForTimeout(2200);
    await snap(name);
  }
  await shot(null);
  await bp("leave");
}
if (want("game")) {
  await bp("go");
  await page.waitForTimeout(2000);
  // Find a plate appearance with the ball in play, and one with a homer, from the dev clock.
  for (const [name, sec, v] of [
    ["game-pregame", 4, { eye: at(-30, 22, 75), look: at(0, 0, 0), fov: 60 }],
    ["game-pitch", 40, { eye: at(-6, 4, 48), look: at(0, 1.5, 18), fov: 55 }],
    ["game-wide", 75, { eye: at(-40, 30, 75), look: at(0, 0, -10), fov: 62 }],
    ["game-play", 120, { eye: at(-25, 18, 60), look: at(0, 0, 0), fov: 62 }],
    ["game-later", 260, { eye: at(30, 24, 70), look: at(0, 0, -5), fov: 62 }],
  ]) {
    await bp("gameAt", sec);
    await shot(v);
    await page.waitForTimeout(3500);
    const d = await bp("debug");
    console.log(name, JSON.stringify(d.game), JSON.stringify((await bp("ui")).game));
    await snap(name);
  }
  await bp("gameAt", 100000);
  await page.waitForTimeout(2000);
  console.log("final", JSON.stringify((await bp("debug")).game));
  await bp("gameAt", null);
  await shot(null);
}
if (want("seat")) {
  await bp("stands");
  await page.waitForTimeout(2500);
  console.log("by the stands", JSON.stringify(await bp("ui")));
  await bp("gameAt", 60);
  await bp("act");
  await page.waitForTimeout(4000);
  console.log("seated", JSON.stringify(await bp("seated")), JSON.stringify((await bp("ui")).seated));
  await snap("seat-view");
  await shot({ eye: at(-26, 9, 22), look: at(-19, 3, 28), fov: 55 });
  await page.waitForTimeout(2500);
  await snap("seat-from-field");
  await shot(null);
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(1500);
  await page.keyboard.up("KeyW");
  console.log("stood", JSON.stringify(await bp("seated")));
  await bp("gameAt", null);
}
console.log("errors", errors);
await browser.close();
process.exit(errors ? 1 : 0);
