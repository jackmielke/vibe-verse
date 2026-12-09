#!/usr/bin/env node
/**
 * city-wilds: photograph The Wilds (the bridge, the Great Pyramid inside and
 * out, the Sphinx, the Watchers, Thunder Falls, the Spirit of Vibes) and play
 * the tomb: glyphs, braziers, the sealed door, the sarcophagus, the star shaft.
 * Dev server on 5184 (`npx vite --port 5184 --host 127.0.0.1`).
 *
 *     node scripts/city-wilds.mjs <outDir> [views|tomb|extras|phone]...
 *
 * Frames come through `__cityDebug.snapshot()` (page.screenshot() is blank
 * under SwiftShader). Exits non-zero on a page error or a failed step.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-wilds";
const ONLY = process.argv.slice(3);
const want = (k) => !ONLY.length || ONLY.includes(k);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const phone = ONLY.includes("phone");
const page = await browser.newPage(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(600000);
let errors = 0;
let failed = 0;
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
page.on("console", (m) => { if (m.type() === "error" && /wilds|shader|THREE|WebGL/i.test(m.text())) { errors++; console.log("console", m.text().slice(0, 400)); } });
await page.goto("http://127.0.0.1:5184/city?spawn=wilds&holiday=off", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityWilds && !!window.__cityDebug?.snapshot && !!window.__cityLandmarks, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay?.(true));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (s) => page.evaluate((s) => window.__cityLandmarks.shot(s), s);
const W = () => page.evaluate(() => window.__cityWilds.debug());
const ui = () => page.evaluate(() => window.__cityWilds.ui());
const warp = (x, y, z) => page.evaluate(([x, y, z]) => window.__cityWarp(x, y, z), [x, y, z]);
const check = (ok, what) => { console.log(ok ? "ok  " : "FAIL", what); if (!ok) failed++; };
const P = [860, -60, 3];

if (want("views")) {
  await shot(null);
  await snap("spawn-trailhead");
  const views = [
    ["aerial", { eye: [330, 420, 520], look: [720, 0, -20], fov: 55 }],
    ["bridge-from-city", { eye: [150, 14, 192], look: [330, 14, 180], fov: 60 }],
    ["bridge-deck", { eye: [240, 12, 180], look: [400, 10, 180], fov: 60 }],
    ["statue", { eye: [262, 30, -40], look: [320, 30, -60], fov: 55 }],
    ["statue-close", { eye: [296, 44, -64], look: [320, 42, -62], fov: 60 }],
    ["safari-from-wilds", { eye: [600, 30, -100], look: [515, 3, -160], fov: 60 }],
    ["trail-to-pyramid", { eye: [520, 10, 40], look: [860, 40, -60], fov: 55 }],
    ["sphinx", { eye: [700, 12, -40], look: [740, 12, -60], fov: 55 }],
    ["pyramid", { eye: [690, 30, -140], look: [860, 45, -60], fov: 60 }],
    ["doorway", { eye: [760, 6, -54], look: [780, 5, -60], fov: 60 }],
    ["hall-of-glyphs", { eye: [784, 4.6, -60], look: [810, 3.8, -60], fov: 70 }],
    ["sun-chamber", { eye: [822, 9, -48], look: [856, 4, -60], fov: 72 }],
    ["colossus", { eye: [836, 8, -60], look: [888, 10, -60], fov: 70 }],
    ["sun-murals", { eye: [850, 5, -52], look: [850, 8, -79], fov: 75 }],
    ["sun-dais", { eye: [842, 4, -44], look: [856, 3, -60], fov: 70 }],
    ["gallery", { eye: [890, 6, -86], look: [860, 20, -86], fov: 72 }],
    ["kings-chamber", { eye: [850, 36, -64], look: [838, 32, -73], fov: 72 }],
    ["capstone-view", { eye: [860, 112, -50], look: [400, 0, 180], fov: 60 }],
    ["kings-treasure", { eye: [848, 35, -66], look: [826, 32, -76], fov: 72 }],
    ["oasis", { eye: [650, 12, 60], look: [690, 3, 42], fov: 60 }],
    ["dash-start", { eye: [690, 8, -20], look: [708, 4, -40], fov: 60 }],
    ["watchers", { eye: [590, 8, -300], look: [590, 8, -330], fov: 65 }],
    ["falls", { eye: [720, 14, 262], look: [784, 14, 250], fov: 60 }],
    ["jungle-aerial", { eye: [660, 90, 380], look: [820, 10, 220], fov: 55 }],
  ];
  for (const [name, v] of views) {
    await shot(v);
    await page.waitForTimeout(2500);
    await snap(name);
  }
  await shot(null);
}

if (want("tomb")) {
  await page.evaluate(() => window.__cityWilds.go("tomb"));
  await page.waitForTimeout(3000);
  let u = await ui();
  check(u.room === "Sun Chamber", `spawned in the Sun Chamber (${u.room})`);
  // The glyphs: stand at a panel and read it.
  await warp(P[0] - 64, P[2] + 0.3, P[1]);
  await page.waitForTimeout(1500);
  u = await ui();
  check(!!u.near && /glyph/i.test(u.near.verb), `a panel offers itself (${u.near?.verb})`);
  await page.evaluate(() => window.__cityWilds.act());
  await page.waitForTimeout(800);
  u = await ui();
  check(!!u.card && /Star/.test(u.card.text), "the panel's card opens");
  // Wrong order first, then right.
  await page.evaluate(() => window.__cityWilds.light("star"));
  const wrong = await page.evaluate(() => window.__cityWilds.light("moon"));
  check(wrong === "wrong", `a wrong brazier puts them out (${wrong})`);
  for (const s of ["star", "wave", "sun", "moon"]) await page.evaluate((s) => window.__cityWilds.light(s), s);
  let d = await W();
  check(d.solved === true, "four braziers in order solve it");
  await page.waitForTimeout(6000);
  await shot({ eye: [822, 9, -48], look: [880, 4, -80], fov: 72 });
  await page.waitForTimeout(2500);
  await snap("tomb-door-open");
  // Climb: warp to the top landing and walk into the King's Chamber.
  await warp(P[0] - 38, P[2] + 28.3, P[1] - 26);
  await page.waitForTimeout(2000);
  await warp(P[0] - 24, P[2] + 28.3, P[1] - 12);
  await page.waitForTimeout(2000);
  u = await ui();
  check(u.room === "King's Chamber", `in the King's Chamber (${u.room})`);
  check(!!u.near && /sarcophagus/i.test(u.near.verb), `the sarcophagus offers itself (${u.near?.verb})`);
  await page.evaluate(() => window.__cityWilds.act());
  await page.waitForTimeout(3000);
  await shot({ eye: [850, 36, -64], look: [838, 32, -73], fov: 72 });
  await page.waitForTimeout(2500);
  await snap("tomb-sarcophagus-open");
  await warp(P[0] - 22, P[2] + 28.3, P[1] - 1.5);
  await page.waitForTimeout(1500);
  u = await ui();
  check(!!u.near && /shaft/i.test(u.near.verb), `the star shaft offers itself (${u.near?.verb})`);
  await page.evaluate(() => window.__cityWilds.act());
  // SwiftShader frames are long; give the 3 s flight plenty of wall clock.
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(1500);
    if (!(await W()).flight) break;
  }
  const pos = (await W()).player;
  d = await W();
  console.log("after the shaft", JSON.stringify(pos), JSON.stringify(d.saved));
  check(!d.flight, "the flight ended");
  await shot({ eye: [878, 112, -40], look: [860, 105, -60], fov: 60 });
  await page.waitForTimeout(2500);
  await snap("tomb-on-the-capstone");
  await shot(null);
}

if (want("extras")) {
  // Jetpack sideways into the north-west face: the push-out must put us back on it.
  await page.evaluate(() => window.__cityWilds.go("pyramid"));
  await page.waitForTimeout(3000);
  const fx = P[0] - 40, fz = P[1] - 10;
  const face = P[2] + 102 * (1 - 40 / 80);
  await warp(fx, face - 4, fz);
  await page.waitForTimeout(2500);
  let pl = (await W()).player;
  console.log("after jetpacking into the face", JSON.stringify(pl));
  const m = Math.max(Math.abs(pl[0] - P[0]), Math.abs(pl[2] - P[1]));
  const surf = P[2] + 102 * (1 - m / 80);
  check(m >= 80 || pl[1] >= surf - 0.6, `pushed back onto the face (y ${pl[1]}, face ${surf.toFixed(1)})`);
  // A scarab: walk onto the Sphinx's.
  await page.evaluate(() => window.__cityWilds.resetScarabs());
  await warp(742 - 27, 4, -60);
  await page.waitForTimeout(3000);
  let u = await ui();
  check(!!u.scarabs && u.scarabs.found === 1, `picked up the Sphinx scarab (${JSON.stringify(u.scarabs)})`);
  await snap("scarab-found");
  // The Pyramid Dash: step on the start stone, then up to the capstone.
  await warp(708, 4, -40);
  await page.waitForTimeout(2500);
  await warp(712, 4, -40);
  await page.waitForTimeout(2500);
  u = await ui();
  check(!!u.dash, `the dash is running (${JSON.stringify(u.dash)})`);
  await warp(P[0], P[2] + 102.5, P[1]);
  await page.waitForTimeout(3000);
  const d = await W();
  check(d.dash.best != null, `the dash finished (${JSON.stringify(d.dash)})`);
  // Wrappy, once the sarcophagus has been opened (run "tomb" first).
  const before = await W();
  if (before.wrappy) {
    await warp(P[0] - 9, P[2] + 28.3, P[1] - 18.75);
    await page.waitForTimeout(3000);
    u = await ui();
    check(!!u.near && /wrappy/i.test(u.near.verb), `Wrappy offers a chat (${u.near?.verb})`);
    await shot({ eye: [846, 34, -76], look: [851, 32, -79], fov: 70 });
    await page.waitForTimeout(2500);
    await snap("wrappy");
    await shot(null);
  }
}

if (phone) {
  await page.evaluate(() => window.__cityWilds.go("pyramid"));
  await page.waitForTimeout(5000);
  await snap("phone-pyramid");
}

console.log(`errors: ${errors}, failed: ${failed}`);
await browser.close();
process.exit(errors || failed ? 1 : 0);
