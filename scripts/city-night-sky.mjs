#!/usr/bin/env node
/**
 * city-night-sky: photograph /city's real night sky (src/city/nightSky).
 *
 *     node scripts/city-night-sky.mjs <outDir> [isoTime]
 *
 * Dev server on 5184. Pins the SF clock to a night (default Dec 22 2026,
 * 9 PM Pacific), prints where the Moon, planets and ISS are, and shoots the
 * east (Moon, Orion rising), the south-west (Saturn), the comet over the
 * sea, the north (Polaris, the Dipper) with names, and a fireball plus an
 * ISS pass. Frames come from `__cityDebug.snapshot()`: page.screenshot() is
 * white under SwiftShader.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-night-sky";
const AT = process.argv[3] ? Date.parse(process.argv[3]) : Date.UTC(2026, 11, 23, 5, 0);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(300000);
let bad = 0;
page.on("pageerror", (e) => { bad++; console.log("pageerror", String(e).slice(0, 400)); });
page.on("console", (m) => { if (m.type() === "error" && /shader|WebGL|THREE|program/i.test(m.text())) { bad++; console.log("console", m.text().slice(0, 600)); } });
await page.goto("http://127.0.0.1:5184/city?spawn=hub", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__citySkyClock && !!window.__cityDebug?.snapshot && !!window.__cityLandmarks && !!window.__cityNightSky, null, { polling: 1000 });
await page.waitForTimeout(5000);
await page.evaluate((t) => { window.__citySkyClock.at(t, 0); window.__cityNightSky.at(t); }, AT);
await page.waitForTimeout(3000);
console.log("sky", JSON.stringify(await page.evaluate(() => window.__cityNightSky.state()), null, 1));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const EYE = [60, 35, 60];
// A view toward altitude/azimuth (degrees), from the plaza side.
const toward = (alt, az, fov = 70) => {
  const a = (alt * Math.PI) / 180, z = (az * Math.PI) / 180;
  const d = [Math.cos(a) * Math.sin(z), Math.sin(a), -Math.cos(a) * Math.cos(z)];
  return page.evaluate(([eye, look, fov]) => window.__cityLandmarks.shot({ eye, look, fov }), [EYE, EYE.map((v, i) => v + d[i] * 1000), fov]);
};
const view = async (name, alt, az, reveal = null, fov = 70) => {
  await page.evaluate((r) => window.__cityNightSky.reveal(r), reveal);
  await toward(alt, az, fov);
  await page.waitForTimeout(3500);
  await snap(name);
};
const st = await page.evaluate(() => window.__cityNightSky.state());
await view("east-moon", Math.max(15, st.moon.alt - 15), st.moon.az, 0);
await view("east-moon-named", Math.max(15, st.moon.alt - 15), st.moon.az, 1);
await view("southwest-saturn", st.planets.Saturn.alt, st.planets.Saturn.az, 1);
await view("west-comet", 22, 292, 0);
await view("north-polaris", 35, 0, 1);
await view("zenith", 75, 180, 0, 90);
await page.evaluate(() => window.__cityNightSky.iss());
await page.waitForTimeout(1500);
const iss = (await page.evaluate(() => window.__cityNightSky.state())).iss;
console.log("iss", JSON.stringify(iss));
if (iss) await view("iss", iss.alt, iss.az, 1);
await page.evaluate(() => window.__cityNightSky.reveal(0));
await toward(45, 120);
await page.waitForTimeout(1500);
for (let i = 0; i < 3; i++) await page.evaluate((i) => window.__cityNightSky.meteor(i === 0, 0.55), i);
await page.waitForTimeout(2500);
await snap("fireballs");
await browser.close();
if (bad) { console.log("errors:", bad); process.exit(1); }
