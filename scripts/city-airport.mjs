#!/usr/bin/env node
/**
 * city-airport: photograph Vibe Airport off Vibe City's north-west shore,
 * walk through security, buy a duty-free item, then fly Vibe Air somewhere
 * by seeking the flight clock (the flight is a pure function of it), and
 * check that you step out at the destination.
 *
 *     node scripts/city-airport.mjs <outDir> [quick] [dest=0]
 *
 * Needs a dev server (`npx vite --port 5184 --strictPort --host 127.0.0.1`).
 * Frames come through `__cityDebug.snapshot()` (page.screenshot() is blank
 * under SwiftShader). `quick` skips the flight photos.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-airport";
const QUICK = process.argv.includes("quick");
const DEST = Number((process.argv.find((a) => a.startsWith("dest=")) ?? "dest=0").slice(5));
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(300000);
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
page.on("console", (m) => { if (m.type() === "error" && /airport|shader|THREE/i.test(m.text())) { errors++; console.log("console", m.text().slice(0, 300)); } });
await page.goto(`http://127.0.0.1:5184/city?spawn=airport&holiday=off&shoptest`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityAirport && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay(true));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (s) => page.evaluate((s) => window.__cityLandmarks.shot(s), s);
const GY = 42;
const views = [
  ["aerial", { eye: [-10, 150, -240], look: [-135, 20, -465], fov: 55 }],
  ["from-city", { eye: [-100, 9, -170], look: [-112, 34, -400], fov: 58 }],
  ["lift-foot", { eye: [-90, 4.5, -332], look: [-100, 22, -362], fov: 62 }],
  ["underside", { eye: [-20, 14, -330], look: [-136, 26, -466], fov: 55 }],
  ["forecourt", { eye: [-108, GY + 5, -362], look: [-96, GY + 5, -420], fov: 60 }],
  ["checkin-hall", { eye: [-108, GY + 3.2, -423], look: [-92, GY + 3.8, -438], fov: 66 }],
  ["security", { eye: [-110, GY + 4.5, -440], look: [-90, GY + 1.2, -455], fov: 66 }],
  ["duty-free", { eye: [-97, GY + 3, -462], look: [-84, GY + 1.5, -472], fov: 64 }],
  ["gate-1", { eye: [-100, GY + 3.2, -497], look: [-125, GY + 3, -482], fov: 64 }],
  ["apron", { eye: [-172, GY + 12, -420], look: [-128, GY + 3, -500], fov: 58 }],
  ["runway", { eye: [-188, GY + 22, -350], look: [-188, GY, -520], fov: 58 }],
  ["tower", { eye: [-50, GY + 20, -360], look: [-74, GY + 30, -398], fov: 55 }],
];
await shot(null);
await page.waitForTimeout(3000);
await snap("spawn");
for (const [name, v] of views) {
  await shot(v);
  await page.waitForTimeout(2500);
  await snap(name);
}
// The shuttle: on final, leaving, climbing out north over open sea. It never
// goes near the carrier (that is the jets' airspace).
for (const [name, t, v] of [
  ["shuttle-landing", 20, { eye: [-150, GY + 14, -600], look: [-188, GY + 10, -760], fov: 55 }],
  ["shuttle-climbout", 62, { eye: [-150, GY + 20, -600], look: [-170, 90, -820], fov: 55 }],
  ["carrier-deck-clear", 80, { eye: [250, 45, 760], look: [192, 16, 680], fov: 55 }],
  ["shuttle-leaving", 52, { eye: [-140, GY + 6, -600], look: [-188, GY + 10, -560], fov: 60 }],
]) {
  await page.evaluate((t) => window.__cityAirport.shuttle(t), t);
  await shot(v);
  await page.waitForTimeout(2500);
  await snap(name);
}
await page.evaluate(() => window.__cityAirport.shuttle(null));
await shot(null);
const warp = (x, y, z) => page.evaluate(([x, y, z]) => window.__cityWarp(x, y, z), [x, y, z]);
const ui = async (label) => console.log(label, JSON.stringify(await page.evaluate(() => window.__cityAirport.ui())));
await ui("spawn");
// Ride the Sky Lift up from the causeway: step off the pad, step on, wait.
const liftState = () => page.evaluate(() => window.__cityAirport.state().lift);
await page.evaluate(() => window.__cityWarp(-100, 2.5, -345));
await page.waitForTimeout(3000);
await page.evaluate(() => window.__cityWarp(-100, 2.5, -358));
let ride = null;
for (let i = 0; i < 60 && !ride; i++) { await page.waitForTimeout(1000); ride = await liftState(); }
console.log("lift started", JSON.stringify(ride));
await page.waitForTimeout(4000);
await snap("lift-ride");
for (let i = 0; i < 180 && (await liftState()); i++) await page.waitForTimeout(1000);
console.log("after lift up", JSON.stringify(await page.evaluate(() => window.__cityAirport.player())));
// Walk through the scanner: stand just south of it, then just north.
await warp(-91, GY + 0.2, -454);
await page.waitForTimeout(1500);
await warp(-91, GY + 0.2, -458);
await page.waitForTimeout(2500);
await ui("after-scan");
// Duty free.
console.log("shop near", await page.evaluate(() => { window.__cityShops.warp("duty-free"); return true; }));
await page.waitForTimeout(1500);
console.log("near", await page.evaluate(() => window.__cityShops.near()));
await page.evaluate(() => window.__cityShops.give(100));
console.log("buy choco", await page.evaluate(() => window.__cityShops.buy("duty-free", "df-choco")));
// Gate 1.
await warp(-106.5, GY + 0.2, -484);
await page.waitForTimeout(2000);
await ui("at-gate");
if (!QUICK) {
  await page.evaluate((d) => window.__cityAirport.book(d, false), DEST);
  await page.waitForTimeout(1000);
  const st = await page.evaluate(() => window.__cityAirport.state());
  console.log("flight", JSON.stringify(st.flight));
  const tEnd = st.flight.tEnd;
  const frames = [
    ["f1-boarding", 1.5],
    ["f2-pushback", 5],
    ["f3-taxi", 13],
    ["f4-lineup", 20.5],
    ["f5-takeoff", 26],
    ["f6-rotate", 30.5],
    ["f7-climb", 34],
    ["f8-window", 30 + (tEnd - 33.2) * 0.52],
    ["f9-descend", tEnd - 5],
    ["f10-fade", tEnd - 1.2],
  ];
  for (const [name, t] of frames) {
    await page.evaluate((t) => window.__cityAirport.seek(t), t);
    await page.waitForTimeout(2500);
    await ui(name);
    await snap(name);
  }
  await page.evaluate(() => window.__cityAirport.skip());
  await page.waitForTimeout(4000);
  const p = await page.evaluate(() => window.__cityAirport.player());
  console.log("after arrival", JSON.stringify(await page.evaluate(() => window.__cityAirport.state())), JSON.stringify(p));
  await snap("f11-arrived");
}
console.log(errors ? `${errors} errors` : "no errors");
await browser.close();
