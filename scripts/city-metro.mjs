#!/usr/bin/env node
/**
 * city-metro: walk the Vibe Metro under Vibe City and photograph it. Rides
 * the Vibe Line from Plaza to Pier, the Ghost Line on to The Rock, sets the
 * clock, walks into The Hollow, sits in the chair, and photographs the
 * surface kiosks and the hatch. Prints `__cityMetro.ui()` along the way.
 *
 *     node scripts/city-metro.mjs <outDir> [quick]
 *
 * Needs a dev server (`npx vite --port 5184 --strictPort --host 127.0.0.1`).
 * Frames come through `__cityDebug.snapshot()` (page.screenshot() is blank
 * under SwiftShader). The trains run on the wall clock, so the script
 * `seek`s the metro clock instead of waiting for them.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-metro";
const QUICK = process.argv.includes("quick");
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(300000);
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
page.on("console", (m) => { if (m.type() === "error" && /metro|shader|THREE/i.test(m.text())) { errors++; console.log("console", m.text().slice(0, 300)); } });
await page.goto("http://127.0.0.1:5184/city?spawn=metro&holiday=off", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityMetro && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
const Y = -160;
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (s) => page.evaluate((s) => window.__cityLandmarks.shot(s), s);
const warp = (x, y, z) => page.evaluate(([x, y, z]) => window.__cityWarp(x, y, z), [x, y, z]);
const ui = async (label) => console.log(label, JSON.stringify(await page.evaluate(() => window.__cityMetro.ui())));
/** Seek the metro clock until `line` is boarding at stop `at`. */
const until = (line, at) => page.evaluate(([line, at]) => {
  for (let i = 0; i < 400; i++) {
    const s = window.__cityMetro.trains()[line];
    if (s.at === at && s.boarding && s.leavesIn > 8) return i;
    window.__cityMetro.seek(0.5);
  }
  return -1;
}, [line, at]);
const seek = (s) => page.evaluate((s) => window.__cityMetro.seek(s), s);

await page.evaluate(() => window.__cityMetro.spawn("metro"));
await page.waitForTimeout(4000);
await snap("01-concourse");
await until("vibe", 0);
await page.waitForTimeout(2500);
await shot({ eye: [22, Y + 2.2, 10], look: [-6, Y + 1.4, 1], fov: 62 });
await page.waitForTimeout(2500);
await snap("02-plaza-platform-train");
await shot(null);
// Board the Vibe Line.
await warp(4, Y + 0.4, 5);
await page.waitForTimeout(2500);
await until("vibe", 0);
await page.waitForTimeout(1200);
await ui("on-platform");
await page.evaluate(() => window.__cityMetro.act());
await seek(15);
await page.waitForTimeout(3000);
await ui("riding");
await snap("03-riding-vibe-line");
await seek(20);
await page.waitForFunction(() => !window.__cityMetro.ui().riding, null, { polling: 1000 });
await page.waitForTimeout(2000);
await ui("arrived-pier");
await snap("04-pier");
await shot({ eye: [-104, Y + 3, 6], look: [-150, Y + 1.2, 6], fov: 64 });
await page.waitForTimeout(2500);
await snap("05-pier-island");
await shot(null);
// The Ghost Line, from the far side of the island.
await warp(-126, Y + 0.4, 8);
await until("ghost", 0);
await shot({ eye: [-112, Y + 2.4, 7.5], look: [-140, Y + 1.4, 13], fov: 62 });
await page.waitForTimeout(2500);
await snap("06-ghost-train");
await shot(null);
await until("ghost", 0);
await page.waitForTimeout(1200);
await ui("ghost-boarding");
await page.evaluate(() => window.__cityMetro.act());
await seek(16);
await page.waitForTimeout(3000);
await snap("07-riding-ghost-line");
await seek(25);
await page.waitForFunction(() => !window.__cityMetro.ui().riding, null, { polling: 1000 });
await page.waitForTimeout(2000);
await ui("arrived-rock");
await snap("08-rock-station");
// The clock.
await warp(-252, Y + 0.4, 25.2);
await page.waitForTimeout(2500);
await ui("by-clock");
await page.evaluate(() => window.__cityMetro.act());
await page.waitForTimeout(5000);
await shot({ eye: [-252, Y + 2.2, 19], look: [-260, Y + 2, 30], fov: 60 });
await page.waitForTimeout(2500);
await snap("09-secret-wall-open");
// The Hollow.
const views = [
  ["10-hollow-wide", { eye: [-236, Y + 9, 34], look: [-266, Y + 3, 70], fov: 66 }],
  ["11-hollow-deck", { eye: [-260, Y + 4, 70], look: [-260, Y + 4.5, 94], fov: 62 }],
  ["12-hollow-waterfall", { eye: [-290, Y + 4, 50], look: [-318, Y + 6, 60], fov: 64 }],
  ["13-hollow-cruiser", { eye: [-252, Y + 3, 50], look: [-262, Y + 1, 58], fov: 58 }],
  ["14-hollow-suits", { eye: [-214, Y + 2.5, 40], look: [-196, Y + 2, 58], fov: 60 }],
];
for (const [name, v] of views) {
  await shot(v);
  await page.waitForTimeout(2500);
  await snap(name);
}
await shot(null);
await warp(-260, Y + 1.8, 86);
await page.waitForTimeout(2500);
await ui("by-chair");
await page.evaluate(() => window.__cityMetro.act());
await page.waitForTimeout(4000);
await ui("watching");
await snap("15-watching-city");
await page.evaluate(() => window.__cityMetro.act());
await page.waitForTimeout(3000);
await snap("16-watching-cam2");
// Up the lift to The Rock.
await warp(-310, Y + 0.4, 37);
await page.waitForTimeout(2500);
await ui("by-lift");
await page.evaluate(() => { for (let i = 0; i < 8; i++) window.__cityMetro.act(); });
await page.waitForTimeout(3000);
await ui("up-on-rock");
if (!QUICK) {
  for (const [name, v] of [
    ["17-hatch", { eye: [-330, 9, -282], look: [-336, 4.4, -289], fov: 55 }],
    ["18-plaza-kiosk", { eye: [16, 6, -4], look: [8, 2, 8], fov: 58 }],
    ["19-pier-kiosk", { eye: [-176, 6, -178], look: [-184, 2, -164], fov: 58 }],
  ]) {
    await shot(v);
    await page.waitForTimeout(3000);
    await snap(name);
  }
}
console.log("boxes", await page.evaluate(() => window.__cityMetro.boxes()), "hollowOpen", await page.evaluate(() => window.__cityMetro.hollowOpen()));
console.log(errors ? `${errors} errors` : "no errors");
await browser.close();
